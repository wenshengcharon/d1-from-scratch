/* ==========================================================================
   页面交互：导航、揭示动画、光标辉光、卡片、实验结果渲染
   不依赖任何库
   ========================================================================== */
(function () {
  "use strict";

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  /* ------------------------------------------------------- 滚动进度 & 导航 */
  const progress = $(".scroll-progress span");
  const nav = $(".nav");

  function onScroll() {
    const doc = document.documentElement;
    const max = doc.scrollHeight - window.innerHeight;
    const p = max > 0 ? doc.scrollTop / max : 0;
    if (progress) progress.style.width = (p * 100).toFixed(2) + "%";
    if (nav) nav.classList.toggle("is-stuck", doc.scrollTop > 40);
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  const navLinks = $$(".nav__links a");
  const sections = navLinks
    .map((a) => document.querySelector(a.getAttribute("href")))
    .filter(Boolean);

  if ("IntersectionObserver" in window && sections.length) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const id = "#" + entry.target.id;
        navLinks.forEach((a) => a.classList.toggle("is-active", a.getAttribute("href") === id));
      });
    }, { rootMargin: "-45% 0px -50% 0px", threshold: 0 });
    sections.forEach((s) => io.observe(s));
  }

  /* --------------------------------------------------------- 光标辉光 */
  const glow = $(".cursor-glow");
  if (glow && !reduceMotion && window.matchMedia("(pointer: fine)").matches) {
    let x = window.innerWidth / 2, y = window.innerHeight / 2;
    let tx = x, ty = y;
    window.addEventListener("pointermove", (e) => {
      tx = e.clientX; ty = e.clientY;
      glow.style.opacity = "1";
    }, { passive: true });
    (function follow() {
      x += (tx - x) * 0.12;
      y += (ty - y) * 0.12;
      glow.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      requestAnimationFrame(follow);
    })();
  }

  /* ------------------------------------------------------------ 揭示动画 */
  const reveals = $$(".reveal");
  if ("IntersectionObserver" in window && !reduceMotion) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-in");
          io.unobserve(entry.target);
        }
      });
    }, { rootMargin: "0px 0px -12% 0px", threshold: 0.08 });
    reveals.forEach((el) => io.observe(el));
  } else {
    reveals.forEach((el) => el.classList.add("is-in"));
  }

  /* ------------------------------------------------------------- 数字滚动 */
  function animateCount(el) {
    const target = Number(el.dataset.count || 0);
    const dur = 1200;
    const start = performance.now();
    const fmt = (n) => Math.round(n).toLocaleString("en-US");
    function tick(now) {
      const t = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - t, 3);
      el.textContent = fmt(target * eased);
      if (t < 1) requestAnimationFrame(tick);
    }
    if (reduceMotion) { el.textContent = fmt(target); return; }
    requestAnimationFrame(tick);
  }

  const counters = $$("[data-count]");
  if (counters.length && "IntersectionObserver" in window) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          animateCount(entry.target);
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.6 });
    counters.forEach((el) => io.observe(el));
  }

  /* --------------------------------------------------------- 模型卡片 */
  const CARD_VIZ = {
    mlp: `<svg viewBox="0 0 320 84" aria-hidden="true">
        ${[0, 1, 2].map((l) => {
          const cx = [58, 160, 262][l];
          const n = [4, 5, 3][l];
          return Array.from({ length: n }, (_, i) => {
            const cy = 42 + (i - (n - 1) / 2) * 15;
            return `<circle cx="${cx}" cy="${cy}" r="3.4" fill="#43e5ff" opacity="${0.45 + l * 0.2}"/>`;
          }).join("");
        }).join("")}
        ${[0, 1].map((l) => {
          const cx1 = [58, 160][l], cx2 = [160, 262][l];
          const n1 = [4, 5][l], n2 = [5, 3][l];
          return Array.from({ length: n1 * n2 }, (_, k) => {
            const i = Math.floor(k / n2), j = k % n2;
            const y1 = 42 + (i - (n1 - 1) / 2) * 15;
            const y2 = 42 + (j - (n2 - 1) / 2) * 15;
            return `<line x1="${cx1}" y1="${y1}" x2="${cx2}" y2="${y2}" stroke="#5f8ff0" stroke-width="0.5" opacity="0.22"/>`;
          }).join("");
        }).join("")}
      </svg>`,

    cnn: `<svg viewBox="0 0 320 84" aria-hidden="true">
        ${Array.from({ length: 64 }, (_, k) => {
          const i = k % 8, j = Math.floor(k / 8);
          const hi = i >= 2 && i <= 4 && j >= 2 && j <= 4;
          return `<rect x="${34 + i * 9}" y="${8 + j * 9}" width="8" height="8" rx="1.4"
            fill="${hi ? "#43e5ff" : "#7c8bb0"}" opacity="${hi ? 0.75 : 0.14}"/>`;
        }).join("")}
        <path d="M112 42h34" stroke="#43e5ff" stroke-width="1.2" opacity="0.55" stroke-dasharray="3 4"/>
        <path d="M146 34l8 8-8 8" fill="none" stroke="#43e5ff" stroke-width="1.2" opacity="0.7"/>
        ${Array.from({ length: 16 }, (_, k) => {
          const i = k % 4, j = Math.floor(k / 4);
          return `<rect x="${176 + i * 13}" y="${22 + j * 10}" width="11" height="8" rx="1.4" fill="#a78bfa" opacity="${0.2 + (k % 3) * 0.16}"/>`;
        }).join("")}
        <text x="196" y="78" fill="#5f6879" font-size="8" font-family="monospace">feature map</text>
        <text x="40" y="78" fill="#5f6879" font-size="8" font-family="monospace">28×28</text>
      </svg>`,

    resnet: `<svg viewBox="0 0 320 84" aria-hidden="true">
        <rect x="40" y="26" width="66" height="30" rx="6" fill="none" stroke="#7c8bb0" stroke-opacity="0.4"/>
        <text x="73" y="45" fill="#8b95a9" font-size="9" text-anchor="middle" font-family="monospace">3×3 conv</text>
        <rect x="126" y="26" width="66" height="30" rx="6" fill="none" stroke="#7c8bb0" stroke-opacity="0.4"/>
        <text x="159" y="45" fill="#8b95a9" font-size="9" text-anchor="middle" font-family="monospace">3×3 conv</text>
        <path d="M106 41h20" stroke="#43e5ff" stroke-width="1.2" opacity="0.6"/>
        <path d="M192 41h20" stroke="#43e5ff" stroke-width="1.2" opacity="0.6"/>
        <circle cx="228" cy="41" r="7" fill="none" stroke="#ffb877" stroke-width="1.4"/>
        <path d="M221 34v14M235 34v14" stroke="#ffb877" stroke-width="1.4"/>
        <path d="M73 26C73 2 159 2 159 26" fill="none" stroke="#a78bfa" stroke-width="1.4" stroke-dasharray="4 4" opacity="0.9"/>
        <text x="116" y="12" fill="#a78bfa" font-size="8" font-family="monospace">identity</text>
        <text x="248" y="45" fill="#8b95a9" font-size="9" font-family="monospace">relu</text>
      </svg>`,

    attention: `<svg viewBox="0 0 320 84" aria-hidden="true">
        <text x="24" y="50" fill="#8b95a9" font-size="9" font-family="monospace">Q</text>
        <text x="24" y="72" fill="#8b95a9" font-size="9" font-family="monospace">K</text>
        ${Array.from({ length: 16 }, (_, k) => {
          const i = k % 4, j = Math.floor(k / 4);
          const a = 0.08 + ((i * 7 + j * 3) % 9) / 12;
          return `<rect x="${52 + i * 13}" y="${10 + j * 13}" width="11" height="11" rx="2" fill="#43e5ff" opacity="${a.toFixed(2)}"/>`;
        }).join("")}
        <path d="M116 38h18" stroke="#8b95a9" stroke-width="1" opacity="0.5"/>
        <rect x="142" y="20" width="52" height="36" rx="7" fill="none" stroke="#a78bfa" stroke-opacity="0.7"/>
        <text x="168" y="42" fill="#a78bfa" font-size="9" text-anchor="middle" font-family="monospace">softmax</text>
        <path d="M202 38h18" stroke="#8b95a9" stroke-width="1" opacity="0.5"/>
        <rect x="228" y="24" width="64" height="28" rx="6" fill="rgba(67,229,255,0.08)" stroke="#43e5ff" stroke-opacity="0.5"/>
        <text x="260" y="42" fill="#a9ecff" font-size="9" text-anchor="middle" font-family="monospace">weighted V</text>
      </svg>`,
  };

  $$("[data-viz]").forEach((el) => {
    const svg = CARD_VIZ[el.dataset.viz];
    if (svg) el.innerHTML = svg;
  });

  $$(".card").forEach((card) => {
    const btn = $(".card__toggle", card);
    const code = $(".card__code", card);
    if (btn && code) {
      btn.addEventListener("click", () => {
        const open = btn.getAttribute("aria-expanded") === "true";
        btn.setAttribute("aria-expanded", String(!open));
        btn.textContent = open ? "查看实现" : "收起实现";
        code.hidden = open;
      });
    }

    if (!reduceMotion && window.matchMedia("(pointer: fine)").matches) {
      card.addEventListener("pointermove", (e) => {
        const r = card.getBoundingClientRect();
        const px = (e.clientX - r.left) / r.width;
        const py = (e.clientY - r.top) / r.height;
        card.style.setProperty("--mx", (px * 100).toFixed(1) + "%");
        card.style.setProperty("--my", (py * 100).toFixed(1) + "%");
        card.style.transform =
          `perspective(900px) rotateX(${((0.5 - py) * 3).toFixed(2)}deg) ` +
          `rotateY(${((px - 0.5) * 3).toFixed(2)}deg) translateY(-2px)`;
      });
      card.addEventListener("pointerleave", () => {
        card.style.transform = "";
      });
    }
  });

  /* ------------------------------------------------------------ 实验结果 */
  const root = $("#results-root");
  if (!root) return;

  const fmtPct = (v) => (v * 100).toFixed(1) + "%";

  function bestOf(arr) {
    let bi = 0;
    arr.forEach((v, i) => { if (v > arr[bi]) bi = i; });
    return { value: arr[bi], epoch: bi + 1 };
  }

  function renderConfusion(conf, labels) {
    const wrap = $("#confusion");
    if (!wrap || !conf) return;
    wrap.innerHTML = "";
    const maxRow = conf.map((row) => Math.max(...row));
    conf.forEach((row, i) => {
      row.forEach((v, j) => {
        const cell = document.createElement("div");
        cell.className = "confusion__cell";
        const ratio = v / Math.max(1, maxRow[i]);
        const isDiag = i === j;
        const color = isDiag ? "67,229,255" : "255,125,156";
        cell.style.background = `rgba(${color},${(0.05 + ratio * 0.85).toFixed(3)})`;
        if (!isDiag && ratio > 0.2) cell.classList.add("is-wrong");
        cell.title = `真实「${labels ? labels[i] : i}」→ 预测「${labels ? labels[j] : j}」：${v} 张`;
        wrap.appendChild(cell);
      });
    });
  }

  function renderSamples(samples) {
    const wrap = $("#samples");
    if (!wrap || !samples) return;
    wrap.innerHTML = "";
    samples.forEach((s) => {
      const div = document.createElement("div");
      div.className = "sample" + (s.true === s.pred ? "" : " is-wrong");
      div.innerHTML =
        `<img src="${s.img}" alt="${s.true}" width="56" height="56" loading="lazy">` +
        `<b>${s.pred}</b><i>${s.true === s.pred ? "预测正确" : "真实：" + s.true}</i>`;
      wrap.appendChild(div);
    });
  }

  function drawAccChart(mlp, cnn) {
    const canvas = $("#acc-chart");
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = canvas.parentElement.clientWidth - 44;
    const cssH = 300;
    canvas.width = Math.max(320, cssW) * dpr;
    canvas.height = cssH * dpr;
    canvas.style.width = Math.max(320, cssW) + "px";
    canvas.style.height = cssH + "px";

    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const W = Math.max(320, cssW), H = cssH;
    const pad = { l: 46, r: 26, t: 24, b: 34 };
    const iw = W - pad.l - pad.r;
    const ih = H - pad.t - pad.b;

    const series = [];
    if (mlp && mlp.testAcc) series.push({ data: mlp.testAcc, color: "#43e5ff", glow: "67,229,255" });
    if (cnn && cnn.testAcc) series.push({ data: cnn.testAcc, color: "#a78bfa", glow: "167,139,250" });

    const all = series.flatMap((s) => s.data);
    let lo = Math.min(...all), hi = Math.max(...all);
    lo = Math.max(0, Math.floor((lo - 0.03) * 20) / 20);
    hi = Math.min(1, Math.ceil((hi + 0.02) * 20) / 20);
    if (hi - lo < 0.1) hi = lo + 0.1;

    const maxLen = Math.max(...series.map((s) => s.data.length), 1);
    const X = (i) => pad.l + (maxLen === 1 ? iw / 2 : (i / (maxLen - 1)) * iw);
    const Y = (v) => pad.t + (1 - (v - lo) / (hi - lo)) * ih;

    // 网格 + y 轴
    ctx.font = "10px ui-monospace, SFMono-Regular, Consolas, monospace";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    const steps = 5;
    for (let k = 0; k <= steps; k++) {
      const v = lo + ((hi - lo) * k) / steps;
      const y = Y(v);
      ctx.strokeStyle = "rgba(255,255,255,0.055)";
      ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(W - pad.r, y); ctx.stroke();
      ctx.fillStyle = "rgba(139,149,169,0.75)";
      ctx.fillText((v * 100).toFixed(0) + "%", pad.l - 10, y);
    }

    // x 轴
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    const xStep = Math.max(1, Math.round(maxLen / 8));
    for (let i = 0; i < maxLen; i += xStep) {
      ctx.fillStyle = "rgba(139,149,169,0.6)";
      ctx.fillText(String(i + 1), X(i), H - pad.b + 10);
    }
    ctx.textAlign = "right";
    ctx.textBaseline = "bottom";
    ctx.fillStyle = "rgba(95,104,121,0.75)";
    ctx.fillText("epoch →", W - pad.r, pad.t - 6);

    series.forEach((s) => {
      const d = s.data;
      // 面积
      ctx.beginPath();
      ctx.moveTo(X(0), H - pad.b);
      d.forEach((v, i) => ctx.lineTo(X(i), Y(v)));
      ctx.lineTo(X(d.length - 1), H - pad.b);
      ctx.closePath();
      const g = ctx.createLinearGradient(0, pad.t, 0, H - pad.b);
      g.addColorStop(0, `rgba(${s.glow},0.16)`);
      g.addColorStop(1, `rgba(${s.glow},0)`);
      ctx.fillStyle = g;
      ctx.fill();

      // 折线
      ctx.beginPath();
      d.forEach((v, i) => (i ? ctx.lineTo(X(i), Y(v)) : ctx.moveTo(X(i), Y(v))));
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 2;
      ctx.shadowColor = `rgba(${s.glow},0.85)`;
      ctx.shadowBlur = 12;
      ctx.stroke();
      ctx.shadowBlur = 0;

      // 点
      d.forEach((v, i) => {
        ctx.beginPath();
        ctx.arc(X(i), Y(v), 2.8, 0, Math.PI * 2);
        ctx.fillStyle = "#06080e";
        ctx.fill();
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = s.color;
        ctx.stroke();
      });
    });
  }

  function fmtSci(v) {
    if (!Number.isFinite(v)) return "–";
    if (v >= 1e6) return (v / 1e6).toFixed(2) + "×10⁶";
    if (v >= 1e3) return (v / 1e3).toFixed(1) + "×10³";
    return v.toFixed(2);
  }

  function drawFailChart(raw, fixed) {
    const canvas = $("#fail-chart");
    if (!canvas || !raw || !raw.trainLoss || !raw.trainLoss.length) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = Math.max(320, canvas.parentElement.clientWidth - 44);
    const cssH = 230;
    canvas.width = cssW * dpr;
    canvas.height = cssH * dpr;
    canvas.style.width = cssW + "px";
    canvas.style.height = cssH + "px";

    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const W = cssW, H = cssH;
    const pad = { l: 48, r: 60, t: 16, b: 30 };
    const iw = W - pad.l - pad.r;
    const ih = H - pad.t - pad.b;

    const lo = -2, hi = 7; // log10(loss)：1e-2 ~ 1e7
    const rawData = raw.trainLoss;
    const fixData = fixed && fixed.trainLoss ? fixed.trainLoss : [];
    const n = Math.max(rawData.length, fixData.length);

    const X = (i) => pad.l + (n === 1 ? iw / 2 : (i / (n - 1)) * iw);
    const Y = (v) => {
      const l = Math.max(lo, Math.min(hi, Math.log10(Math.max(v, 1e-2))));
      return pad.t + (1 - (l - lo) / (hi - lo)) * ih;
    };

    ctx.font = "10px ui-monospace, SFMono-Regular, Consolas, monospace";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    [1e-2, 1e0, 1e2, 1e4, 1e6].forEach((tick) => {
      const y = Y(tick);
      ctx.strokeStyle = tick === 1 ? "rgba(255,255,255,0.11)" : "rgba(255,255,255,0.05)";
      ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(W - pad.r, y); ctx.stroke();
      const lab = tick >= 1e6 ? "1e6" : tick >= 1e4 ? "1e4" : tick >= 1e2 ? "1e2" : tick >= 1 ? "1" : "1e-2";
      ctx.fillStyle = "rgba(139,149,169,0.7)";
      ctx.fillText(lab, pad.l - 8, y);
    });

    // x 轴 epoch
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    for (let i = 0; i < n; i += Math.max(1, Math.round(n / 8))) {
      ctx.fillStyle = "rgba(139,149,169,0.55)";
      ctx.fillText(String(i + 1), X(i), H - pad.b + 9);
    }

    // 恒定 lr：发散曲线
    ctx.beginPath();
    rawData.forEach((v, i) => (i ? ctx.lineTo(X(i), Y(v)) : ctx.moveTo(X(i), Y(v))));
    ctx.strokeStyle = "#ff7d9c";
    ctx.lineWidth = 2;
    ctx.shadowColor = "rgba(255,125,156,0.75)";
    ctx.shadowBlur = 10;
    ctx.stroke();
    ctx.shadowBlur = 0;

    // 峰值标记
    let mi = 0;
    rawData.forEach((v, i) => { if (v > rawData[mi]) mi = i; });
    const mx = X(mi), my = Y(rawData[mi]);
    ctx.beginPath();
    ctx.arc(mx, my, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = "#ff7d9c";
    ctx.fill();
    ctx.strokeStyle = "rgba(255,125,156,0.5)";
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(mx, pad.t); ctx.lineTo(mx, H - pad.b); ctx.stroke();

    ctx.textAlign = "right";
    ctx.textBaseline = "bottom";
    ctx.fillStyle = "#ffb3c4";
    ctx.font = "10px ui-monospace, monospace";
    ctx.fillText(fmtSci(rawData[mi]), Math.min(W - 4, mx + 54), Math.max(pad.t + 12, my - 8));

    // 衰减后：收敛曲线
    if (fixData.length) {
      ctx.beginPath();
      fixData.forEach((v, i) => (i ? ctx.lineTo(X(i), Y(v)) : ctx.moveTo(X(i), Y(v))));
      ctx.strokeStyle = "#43e5ff";
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.shadowColor = "rgba(67,229,255,0.7)";
      ctx.shadowBlur = 10;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.shadowBlur = 0;
    }
  }

  function renderResults(data) {
    const mlp = data.mlp || {};
    const cnn = data.cnn || {};
    const labels = (mlp.labels || []).length ? mlp.labels : null;

    root.dataset.state = "ready";
    $("#results-loading").hidden = true;
    $(".results__body", root).hidden = false;

    const mlpBest = mlp.testAcc ? bestOf(mlp.testAcc) : null;
    const cnnBest = cnn.testAcc ? bestOf(cnn.testAcc) : null;

    const setMetric = (id, main, sub) => {
      const el = $("#" + id);
      if (el) el.textContent = main;
      const subEl = $("#" + id.replace("acc", "sub"));
      if (subEl && sub) subEl.textContent = sub;
    };

    if (mlpBest) {
      setMetric("m-mlp-acc", fmtPct(mlpBest.value), `第 ${mlpBest.epoch} 轮最佳 · 末轮 ${fmtPct(mlp.testAcc[mlp.testAcc.length - 1])}`);
    }
    if (cnnBest) {
      setMetric("m-cnn-acc", fmtPct(cnnBest.value), `第 ${cnnBest.epoch} 轮最佳 · ${cnn.epochs} 轮训练`);
    }
    const timeEl = $("#m-time");
    if (timeEl && mlp.seconds && mlp.seconds.length) {
      const avg = mlp.seconds.reduce((a, b) => a + b, 0) / mlp.seconds.length;
      timeEl.textContent = avg.toFixed(1) + " s";
    }

    drawAccChart(mlp, cnn);
    renderConfusion(mlp.confusion, labels);
    renderSamples(mlp.samples);

    const raw = data.mlpRaw;
    if (raw && raw.divergedAt) {
      const fe = $("#fail-epoch");
      if (fe) fe.textContent = raw.divergedAt;
      const fp = $("#fail-peak");
      if (fp) fp.textContent = fmtSci(Math.max(...raw.trainLoss));
      const ff = $("#fail-fixed");
      if (ff) ff.textContent = mlpBest ? fmtPct(mlpBest.value) : "–";
      drawFailChart(raw, mlp);
    }

    let resizeTimer;
    window.addEventListener("resize", () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        drawAccChart(mlp, cnn);
        if (data.mlpRaw) drawFailChart(data.mlpRaw, mlp);
      }, 180);
    });
  }

  fetch("assets/data/experiments.json", { cache: "no-cache" })
    .then((r) => {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    })
    .then(renderResults)
    .catch((err) => {
      root.dataset.state = "error";
      const box = $("#results-loading");
      if (box) {
        box.innerHTML =
          "实验数据还没生成（<code>site/assets/data/experiments.json</code>）。" +
          "在项目根目录跑一次 <code>_research/experiments.py</code>，或用 <code>start.bat</code> 起本地服务器再看。";
      }
      console.warn("[results]", err);
    });
})();
