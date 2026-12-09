/* ==========================================================================
   实时训练实验室
   一个完全手写的两层 MLP（前向 + 反向 + 动量 SGD），跑在 Canvas 上
   ========================================================================== */
(function () {
  "use strict";

  const canvas = document.getElementById("lab-canvas");
  const lossCanvas = document.getElementById("loss-canvas");
  if (!canvas || !lossCanvas) return;

  const ctx = canvas.getContext("2d");
  const lctx = lossCanvas.getContext("2d");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const VW = 720, VH = 560;           // 逻辑坐标系
  const PAD = 26;                     // 绘图内边距
  const GRID = 72;                    // 决策边界采样分辨率
  const MAXH = 16;

  const dom = {
    epoch: document.getElementById("hud-epoch"),
    loss: document.getElementById("hud-loss"),
    acc: document.getElementById("hud-acc"),
    steps: document.getElementById("lab-steps"),
    lr: document.getElementById("lr"),
    lrVal: document.getElementById("lr-val"),
    hidden: document.getElementById("hidden"),
    hiddenVal: document.getElementById("hidden-val"),
    arch: document.getElementById("arch"),
    toggle: document.getElementById("lab-toggle"),
    reset: document.getElementById("lab-reset"),
    note: document.getElementById("act-note"),
  };

  const NOTES = {
    tanh: "tanh：能弯出漂亮的曲线。试试切成「线性」，边界会退化成一条直线。",
    relu: "ReLU：折线感更强，隐藏层足够宽时也能拟合弯曲边界。",
    linear: "线性：整个网络等价于一个线性分类器，边界永远是一条直线 —— 这就是为什么需要非线性。",
  };

  /* ------------------------------------------------------------ 状态 */
  const S = {
    dataset: "moons",
    act: "tanh",
    hidden: 8,
    lr: 0.35,
    running: true,
    pausedByUser: false,
    steps: 0,
    epoch: 0,
    loss: NaN,
    acc: 0,
    momentum: 0.9,
    batch: 40,
    data: [],
    dirty: true,
    seed: 1,
  };

  /* ------------------------------------------------------- 数据生成 */
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function gauss(rnd) {
    let u = 0, v = 0;
    while (u === 0) u = rnd();
    while (v === 0) v = rnd();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  function generate(kind, seed) {
    const rnd = mulberry32(seed);
    const pts = [];
    const N = 220;
    const noise = 0.085;

    if (kind === "moons") {
      // 经典双月：两段半圆互相交错，必须用曲线才能分开
      for (let i = 0; i < N; i++) {
        const cls = i % 2;
        const t = rnd() * Math.PI;
        let x, y;
        if (cls === 0) {
          x = Math.cos(t);
          y = Math.sin(t);
        } else {
          x = 1 - Math.cos(t);
          y = 0.5 - Math.sin(t);
        }
        pts.push({
          x: (x - 0.5) / 1.55 + gauss(rnd) * noise,
          y: (y - 0.25) / 1.55 + gauss(rnd) * noise,
          c: cls,
        });
      }
    } else if (kind === "circles") {
      for (let i = 0; i < N; i++) {
        const cls = i % 2;
        const t = rnd() * Math.PI * 2;
        const r = cls ? 0.4 + gauss(rnd) * 0.06 : 0.85 + gauss(rnd) * 0.05;
        pts.push({ x: r * Math.cos(t), y: r * Math.sin(t), c: cls });
      }
    } else if (kind === "spiral") {
      for (let i = 0; i < N; i++) {
        const cls = i % 2;
        const r = 0.05 + (i / N) * 0.92;
        const theta = r * 3.4 * Math.PI * 2 + cls * Math.PI;
        pts.push({
          x: r * Math.cos(theta) + gauss(rnd) * 0.04,
          y: r * Math.sin(theta) + gauss(rnd) * 0.04,
          c: cls,
        });
      }
    } else {
      for (let i = 0; i < N; i++) {
        const cls = i % 2;
        const sx = cls ? 1 : -1;
        const sy = i % 4 < 2 ? 1 : -1;
        pts.push({
          x: sx * 0.58 + gauss(rnd) * 0.09,
          y: sy * 0.58 + gauss(rnd) * 0.09,
          c: cls,
        });
      }
    }
    return pts.filter((p) => Math.abs(p.x) < 1 && Math.abs(p.y) < 1);
  }

  /* --------------------------------------------------------- 网络 */
  const net = {
    W1: new Float32Array(MAXH * 2), b1: new Float32Array(MAXH),
    W2: new Float32Array(MAXH * MAXH), b2: new Float32Array(MAXH),
    W3: new Float32Array(MAXH), b3: 0,
    M1: new Float32Array(MAXH * 2), M2: new Float32Array(MAXH * MAXH), M3: new Float32Array(MAXH),
  };

  const scratch = {
    h1: new Float32Array(MAXH),
    h2: new Float32Array(MAXH),
    a1: new Float32Array(MAXH),
    a2: new Float32Array(MAXH),
    g1: new Float32Array(MAXH),
    g2: new Float32Array(MAXH),
  };

  function actv(z) {
    if (S.act === "relu") return z > 0 ? z : 0;
    if (S.act === "linear") return z;
    return Math.tanh(z);
  }
  function actd(z) {
    if (S.act === "relu") return z > 0 ? 1 : 0;
    if (S.act === "linear") return 1;
    const y = Math.tanh(z);
    return 1 - y * y;
  }

  function initNet(rnd) {
    const h = S.hidden;
    const r = rnd || Math.random;
    const g1 = Math.sqrt(2 / 2), g2 = Math.sqrt(2 / h);
    for (let j = 0; j < h; j++) {
      net.W1[j * 2] = (r() * 2 - 1) * g1;
      net.W1[j * 2 + 1] = (r() * 2 - 1) * g1;
      net.b1[j] = 0;
      for (let k = 0; k < h; k++) net.W2[j * h + k] = (r() * 2 - 1) * g2;
      net.b2[j] = 0;
      net.W3[j] = (r() * 2 - 1) * g2;
    }
    net.b3 = 0;
    net.M1.fill(0); net.M2.fill(0); net.M3.fill(0);
  }

  function forward(x, y) {
    const h = S.hidden;
    const a1 = scratch.h1, a2 = scratch.h2;
    for (let j = 0; j < h; j++) a1[j] = actv(net.W1[j * 2] * x + net.W1[j * 2 + 1] * y + net.b1[j]);
    for (let k = 0; k < h; k++) {
      let s = net.b2[k];
      for (let j = 0; j < h; j++) s += net.W2[j * h + k] * a1[j];
      a2[k] = actv(s);
    }
    let out = net.b3;
    for (let k = 0; k < h; k++) out += net.W3[k] * a2[k];
    return 1 / (1 + Math.exp(-out));
  }

  /* 批内累积梯度用的缓冲区，全部预分配，避免每帧 GC */
  const buf = {
    z1: new Float32Array(MAXH), a1: new Float32Array(MAXH),
    z2: new Float32Array(MAXH), a2: new Float32Array(MAXH),
    d2: new Float32Array(MAXH),
    gW1: new Float32Array(MAXH * 2), gb1: new Float32Array(MAXH),
    gW2: new Float32Array(MAXH * MAXH), gb2: new Float32Array(MAXH),
    gW3: new Float32Array(MAXH),
    gb3: 0,
  };

  function trainBatch(batch) {
    const h = S.hidden;
    const { z1, a1, z2, a2, d2, gW1, gb1, gW2, gb2, gW3 } = buf;

    gW1.fill(0); gb1.fill(0); gW2.fill(0); gb2.fill(0); gW3.fill(0);
    buf.gb3 = 0;
    let loss = 0;

    for (let n = 0; n < batch.length; n++) {
      const { x, y, c } = batch[n];

      for (let j = 0; j < h; j++) {
        z1[j] = net.W1[j * 2] * x + net.W1[j * 2 + 1] * y + net.b1[j];
        a1[j] = actv(z1[j]);
      }
      for (let k = 0; k < h; k++) {
        let s = net.b2[k];
        for (let j = 0; j < h; j++) s += net.W2[j * h + k] * a1[j];
        z2[k] = s;
        a2[k] = actv(s);
      }
      let zo = net.b3;
      for (let k = 0; k < h; k++) zo += net.W3[k] * a2[k];
      const p = 1 / (1 + Math.exp(-zo));

      const eps = 1e-7;
      loss += -(c * Math.log(p + eps) + (1 - c) * Math.log(1 - p + eps));

      const d3 = p - c;
      buf.gb3 += d3;
      for (let k = 0; k < h; k++) gW3[k] += d3 * a2[k];

      // 隐藏层 2
      for (let k = 0; k < h; k++) {
        d2[k] = d3 * net.W3[k] * actd(z2[k]);
        gb2[k] += d2[k];
        for (let j = 0; j < h; j++) gW2[j * h + k] += d2[k] * a1[j];
      }
      // 隐藏层 1
      for (let j = 0; j < h; j++) {
        let sum = 0;
        for (let k = 0; k < h; k++) sum += net.W2[j * h + k] * d2[k];
        const dz = sum * actd(z1[j]);
        gb1[j] += dz;
        gW1[j * 2] += dz * x;
        gW1[j * 2 + 1] += dz * y;
      }
    }

    const n = Math.max(1, batch.length);
    const lr = S.lr / n;
    const mom = S.momentum;

    for (let j = 0; j < h; j++) {
      net.M1[j * 2] = mom * net.M1[j * 2] + gW1[j * 2];
      net.M1[j * 2 + 1] = mom * net.M1[j * 2 + 1] + gW1[j * 2 + 1];
      net.W1[j * 2] -= lr * net.M1[j * 2];
      net.W1[j * 2 + 1] -= lr * net.M1[j * 2 + 1];
      net.b1[j] -= lr * gb1[j];

      for (let k = 0; k < h; k++) {
        net.M2[j * h + k] = mom * net.M2[j * h + k] + gW2[j * h + k];
        net.W2[j * h + k] -= lr * net.M2[j * h + k];
      }
      net.b2[j] -= lr * gb2[j];

      net.M3[j] = mom * net.M3[j] + gW3[j];
      net.W3[j] -= lr * net.M3[j];
    }
    net.b3 -= lr * buf.gb3;

    return loss / n;
  }

  /* ------------------------------------------------------------ 绘制 */
  const sprites = (function () {
    function make(r, g, b) {
      const s = 48, c = document.createElement("canvas");
      c.width = c.height = s;
      const x = c.getContext("2d");
      const grad = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      grad.addColorStop(0, `rgba(${r},${g},${b},1)`);
      grad.addColorStop(0.35, `rgba(${r},${g},${b},0.45)`);
      grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
      x.fillStyle = grad;
      x.fillRect(0, 0, s, s);
      return c;
    }
    return { a: make(67, 229, 255), b: make(255, 184, 119) };
  })();

  const boundaryCanvas = document.createElement("canvas");
  boundaryCanvas.width = boundaryCanvas.height = GRID;
  const bctx = boundaryCanvas.getContext("2d");
  const bimg = bctx.createImageData(GRID, GRID);
  const probGrid = new Float32Array(GRID * GRID);
  const contour = [];

  function computeBoundary() {
    const d = bimg.data;
    for (let gy = 0; gy < GRID; gy++) {
      const y = 1 - (gy / (GRID - 1)) * 2;
      for (let gx = 0; gx < GRID; gx++) {
        const x = (gx / (GRID - 1)) * 2 - 1;
        const p = forward(x, y);
        probGrid[gy * GRID + gx] = p;
        const conf = Math.abs(p - 0.5) * 2;
        const idx = (gy * GRID + gx) * 4;
        let r, g, b;
        if (p < 0.5) { r = 22; g = 108; b = 148; }
        else { r = 138, g = 78, b = 30; }
        const mix = 0.7;
        // 靠近决策边界的地方更暗、更透明
        d[idx] = Math.round(8 + r * mix);
        d[idx + 1] = Math.round(12 + g * mix);
        d[idx + 2] = Math.round(20 + b * mix);
        d[idx + 3] = Math.round(16 + conf * 96);
      }
    }
    bctx.putImageData(bimg, 0, 0);

    // marching squares：把 p = 0.5 的等值线抽成线段
    contour.length = 0;
    const at = (gx, gy) => probGrid[gy * GRID + gx];
    for (let gy = 0; gy < GRID - 1; gy++) {
      for (let gx = 0; gx < GRID - 1; gx++) {
        const v00 = at(gx, gy), v10 = at(gx + 1, gy);
        const v11 = at(gx + 1, gy + 1), v01 = at(gx, gy + 1);
        const pts = [];
        if ((v00 - 0.5) * (v10 - 0.5) < 0) pts.push([gx + (0.5 - v00) / (v10 - v00), gy]);
        if ((v10 - 0.5) * (v11 - 0.5) < 0) pts.push([gx + 1, gy + (0.5 - v10) / (v11 - v10)]);
        if ((v01 - 0.5) * (v11 - 0.5) < 0) pts.push([gx + (0.5 - v01) / (v11 - v01), gy + 1]);
        if ((v00 - 0.5) * (v01 - 0.5) < 0) pts.push([gx, gy + (0.5 - v00) / (v01 - v00)]);
        if (pts.length >= 2) {
          const a = pts[0], b = pts[pts.length - 1];
          contour.push([a[0] / (GRID - 1), a[1] / (GRID - 1), b[0] / (GRID - 1), b[1] / (GRID - 1)]);
        }
      }
    }
    S.dirty = false;
  }

  function drawStage() {
    const w = VW, h = VH;
    ctx.clearRect(0, 0, w, h);

    // 底纹
    ctx.save();
    ctx.strokeStyle = "rgba(255,255,255,0.035)";
    ctx.lineWidth = 1;
    for (let i = 1; i < 8; i++) {
      const p = (i / 8) * w;
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(w, p); ctx.stroke();
    }
    ctx.restore();

    // 决策边界
    const inner = { x: PAD, y: PAD, w: w - PAD * 2, h: h - PAD * 2 };
    ctx.save();
    ctx.beginPath();
    ctx.rect(inner.x, inner.y, inner.w, inner.h);
    ctx.clip();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.globalAlpha = 0.95;
    ctx.drawImage(boundaryCanvas, inner.x, inner.y, inner.w, inner.h);
    ctx.restore();

    // 决策边界等值线（p = 0.5）
    if (contour.length) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(inner.x, inner.y, inner.w, inner.h);
      ctx.clip();
      ctx.strokeStyle = "rgba(236,250,255,0.78)";
      ctx.lineWidth = 1.5;
      ctx.shadowColor = "rgba(160,240,255,0.6)";
      ctx.shadowBlur = 7;
      ctx.beginPath();
      for (let i = 0; i < contour.length; i++) {
        const s = contour[i];
        ctx.moveTo(inner.x + s[0] * inner.w, inner.y + s[1] * inner.h);
        ctx.lineTo(inner.x + s[2] * inner.w, inner.y + s[3] * inner.h);
      }
      ctx.stroke();
      ctx.restore();
    }

    // 坐标轴框
    ctx.strokeStyle = "rgba(255,255,255,0.09)";
    ctx.lineWidth = 1;
    ctx.strokeRect(inner.x + 0.5, inner.y + 0.5, inner.w - 1, inner.h - 1);

    // 数据点
    ctx.save();
    ctx.beginPath();
    ctx.rect(inner.x, inner.y, inner.w, inner.h);
    ctx.clip();
    for (let i = 0; i < S.data.length; i++) {
      const p = S.data[i];
      const px = inner.x + ((p.x + 1) / 2) * inner.w;
      const py = inner.y + ((1 - p.y) / 2) * inner.h;
      const sp = p.c ? sprites.b : sprites.a;
      const size = 17;
      ctx.globalAlpha = 0.85;
      ctx.drawImage(sp, px - size / 2, py - size / 2, size, size);
      ctx.globalAlpha = 1;
      ctx.fillStyle = p.c ? "#ffcf9e" : "#b9f4ff";
      ctx.beginPath();
      ctx.arc(px, py, 2.15, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 边框刻度文字
    ctx.fillStyle = "rgba(255,255,255,0.24)";
    ctx.font = "9px ui-monospace, monospace";
    ctx.fillText("x₁", w - PAD - 18, h - 9);
    ctx.fillText("x₂", PAD + 6, h - 9);
  }

  /* --------------------------------------------------------- 损失曲线 */
  const history = [];
  function drawLoss() {
    const w = 440, h = 150;
    const pad = { l: 30, r: 8, t: 12, b: 16 };
    lctx.clearRect(0, 0, w, h);

    // 对数坐标：1e-3 ~ 5
    const loL = -3, hiL = Math.log10(5);
    const Y = (v) => {
      const l = Math.max(loL, Math.min(hiL, Math.log10(Math.max(v, 1e-3))));
      return h - pad.b - ((l - loL) / (hiL - loL)) * (h - pad.t - pad.b);
    };

    lctx.strokeStyle = "rgba(255,255,255,0.055)";
    lctx.fillStyle = "rgba(139,149,169,0.55)";
    lctx.font = "9px ui-monospace, monospace";
    lctx.textAlign = "left";
    lctx.textBaseline = "middle";
    [1, 0.1, 0.01, 0.001].forEach((tick) => {
      const y = Y(tick);
      lctx.beginPath(); lctx.moveTo(pad.l, y); lctx.lineTo(w - pad.r, y); lctx.stroke();
      lctx.fillText(tick >= 1 ? "1" : "1e" + Math.round(Math.log10(tick)), 4, y);
    });

    if (history.length < 2) return;

    const X = (i) => pad.l + (i / (history.length - 1)) * (w - pad.l - pad.r);

    // 面积
    const grad = lctx.createLinearGradient(0, pad.t, 0, h - pad.b);
    grad.addColorStop(0, "rgba(67,229,255,0.20)");
    grad.addColorStop(1, "rgba(67,229,255,0)");
    lctx.beginPath();
    lctx.moveTo(X(0), h - pad.b);
    history.forEach((v, i) => lctx.lineTo(X(i), Y(v)));
    lctx.lineTo(X(history.length - 1), h - pad.b);
    lctx.closePath();
    lctx.fillStyle = grad;
    lctx.fill();

    // 线
    lctx.beginPath();
    history.forEach((v, i) => (i ? lctx.lineTo(X(i), Y(v)) : lctx.moveTo(X(i), Y(v))));
    lctx.strokeStyle = "#43e5ff";
    lctx.lineWidth = 1.6;
    lctx.shadowColor = "rgba(67,229,255,0.8)";
    lctx.shadowBlur = 10;
    lctx.stroke();
    lctx.shadowBlur = 0;

    // 末点
    const lx = X(history.length - 1), ly = Y(history[history.length - 1]);
    lctx.fillStyle = "#fff";
    lctx.beginPath(); lctx.arc(lx, ly, 2.4, 0, Math.PI * 2); lctx.fill();
  }

  /* ------------------------------------------------------------ 统计 */
  function accuracy() {
    let ok = 0;
    for (let i = 0; i < S.data.length; i++) {
      const p = S.data[i];
      const pred = forward(p.x, p.y) > 0.5 ? 1 : 0;
      if (pred === p.c) ok++;
    }
    return ok / S.data.length;
  }

  function updateHud() {
    dom.epoch.textContent = S.epoch.toFixed(1);
    dom.loss.textContent = Number.isFinite(S.loss) ? S.loss.toFixed(3) : "–";
    dom.acc.textContent = (S.acc * 100).toFixed(1) + "%";
    dom.steps.textContent = S.steps + " steps";
    if (dom.arch) dom.arch.textContent = S.hidden + " → " + S.hidden;
  }

  /* ------------------------------------------------------------ 主循环 */
  let lastFrame = performance.now();
  let frameCount = 0;

  function loop(now) {
    if (!S.running) { lastFrame = now; requestAnimationFrame(loop); return; }
    const dt = Math.min(50, now - lastFrame);
    lastFrame = now;

    // 每帧跑 2 个 mini-batch
    let batchLoss = 0;
    const burst = dt > 26 ? 1 : 2;
    for (let b = 0; b < burst; b++) {
      const batch = [];
      for (let i = 0; i < S.batch; i++) batch.push(S.data[(Math.random() * S.data.length) | 0]);
      batchLoss = trainBatch(batch);
      S.steps++;
      S.epoch = (S.steps * S.batch) / S.data.length;
    }

    S.loss = Number.isFinite(S.loss) ? S.loss * 0.92 + batchLoss * 0.08 : batchLoss;
    if (S.steps % 4 === 0) history.push(S.loss);
    if (history.length > 260) history.shift();

    if (S.steps % 12 === 0) S.acc = accuracy();
    if (S.steps % 4 === 0) S.dirty = true;
    if (S.dirty) computeBoundary();

    drawStage();
    if (S.steps % 2 === 0) drawLoss();
    if (S.steps % 3 === 0) updateHud();

    requestAnimationFrame(loop);
  }

  /* ------------------------------------------------------------ 事件 */
  function restart(keepData) {
    if (!keepData) S.data = generate(S.dataset, S.seed);
    initNet();
    S.steps = 0; S.epoch = 0; S.loss = NaN; S.acc = 0;
    history.length = 0;
    S.dirty = true;
    computeBoundary();
    drawStage();
    drawLoss();
    updateHud();
  }

  document.querySelectorAll("[data-dataset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-dataset]").forEach((b) => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      S.dataset = btn.dataset.dataset;
      S.seed = (Math.random() * 1e6) | 0;
      S.data = generate(S.dataset, S.seed);
      restart(true);
    });
  });

  document.querySelectorAll("[data-act]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-act]").forEach((b) => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      S.act = btn.dataset.act;
      dom.note.textContent = NOTES[S.act];
      restart(true);
    });
  });

  function mapLr(v) {
    return Math.pow(10, -1.7 + (v / 100) * 1.55);
  }

  dom.lr.addEventListener("input", () => {
    S.lr = mapLr(+dom.lr.value);
    dom.lrVal.textContent = S.lr.toFixed(2);
  });

  dom.hidden.addEventListener("input", () => {
    S.hidden = 4 + Math.round((+dom.hidden.value / 100) * 12);
    dom.hiddenVal.textContent = S.hidden;
    restart(true);
  });

  dom.toggle.addEventListener("click", () => {
    S.running = !S.running;
    S.pausedByUser = !S.running;
    dom.toggle.textContent = S.running ? "暂停" : "继续";
    dom.toggle.classList.toggle("is-paused", !S.running);
    if (S.running) { lastFrame = performance.now(); }
  });

  dom.reset.addEventListener("click", () => restart(true));

  /* ------------------------------------------------------------ 启动 */
  function boot() {
    // 高 DPI
    [canvas, lossCanvas].forEach((c) => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = c === canvas ? VW : 440;
      const h = c === canvas ? VH : 150;
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
      const cx = c.getContext("2d");
      cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    });

    S.lr = mapLr(+dom.lr.value);
    dom.lrVal.textContent = S.lr.toFixed(2);
    S.hidden = 4 + Math.round((+dom.hidden.value / 100) * 12);
    dom.hiddenVal.textContent = S.hidden;

    S.data = generate(S.dataset, S.seed);
    S.running = !reduceMotion;
    dom.toggle.textContent = S.running ? "暂停" : "继续";
    restart(true);
    requestAnimationFrame(loop);
  }

  // 滚出视口就停，回来继续（除非用户自己按了暂停）
  const io = new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) {
      if (!S.pausedByUser) {
        S.running = true;
        lastFrame = performance.now();
        dom.toggle.textContent = "暂停";
      }
    } else if (S.running) {
      S.running = false;
      if (!S.pausedByUser) dom.toggle.textContent = "继续";
    }
  }, { threshold: 0 });
  io.observe(canvas);

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
