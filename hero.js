/* ==========================================================================
   Hero：手写 3D 神经网络场景
   没有 three.js —— 透视投影、深度排序、辉光精灵全部自己算
   ========================================================================== */
(function () {
  "use strict";

  const canvas = document.getElementById("stage");
  if (!canvas) return;
  const ctx = canvas.getContext("2d", { alpha: true });
  if (!ctx) return;

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------------------------------------------------------- 场景定义 */
  const LAYERS = [5, 8, 11, 8, 4];
  const GAP_X = 158;          // 层间距（世界坐标）
  const LAYER_COLORS = [
    [110, 231, 255],          // 输入层：青
    [120, 205, 255],
    [160, 150, 255],
    [190, 130, 250],
    [255, 150, 190],          // 输出层：暖粉
  ];

  const nodes = [];
  const layersX = [];
  const mid = (LAYERS.length - 1) / 2;

  LAYERS.forEach((count, li) => {
    const x = (li - mid) * GAP_X;
    layersX.push(x);
    const spread = 76;
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0 : (i / (count - 1)) * 2 - 1;
      nodes.push({
        layer: li,
        x,
        y: t * (spread + count * 5),
        z: (Math.random() - 0.5) * 54,
        phase: Math.random() * Math.PI * 2,
        r: 3.1 + Math.random() * 1.3,
        color: LAYER_COLORS[li],
      });
    }
  });

  // 只连相邻层，每个节点保留 2~3 条边，避免变成一坨毛线
  const edges = [];
  const byLayer = LAYERS.map(() => []);
  nodes.forEach((n, i) => byLayer[n.layer].push(i));
  for (let li = 0; li < byLayer.length - 1; li++) {
    const from = byLayer[li];
    const to = byLayer[li + 1];
    from.forEach((ai, k) => {
      const count = 2 + (k % 2);
      for (let c = 0; c < count; c++) {
        const bi = to[(k * 3 + c * 5 + li) % to.length];
        if (bi !== undefined) edges.push({ ai, bi, seed: Math.random() });
      }
    });
  }

  const pulses = [];
  const dust = Array.from({ length: 46 }, () => ({
    x: (Math.random() - 0.5) * 1500,
    y: (Math.random() - 0.5) * 900,
    z: (Math.random() - 0.5) * 700,
    r: 0.5 + Math.random() * 1.1,
    phase: Math.random() * Math.PI * 2,
  }));

  /* ------------------------------------------------------- 辉光精灵缓存 */
  function makeSprite(inner, outer) {
    const s = 128;
    const c = document.createElement("canvas");
    c.width = c.height = s;
    const g = c.getContext("2d");
    const grad = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    grad.addColorStop(0, `rgba(${inner},1)`);
    grad.addColorStop(0.25, `rgba(${outer},0.55)`);
    grad.addColorStop(1, `rgba(${outer},0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, s, s);
    return c;
  }
  const sprites = {
    cyan: makeSprite("110,231,255", "70,170,255"),
    violet: makeSprite("190,160,255", "139,92,246"),
    warm: makeSprite("255,190,210", "255,120,170"),
    white: makeSprite("255,255,255", "150,230,255"),
  };

  /* ------------------------------------------------------------- 尺寸 */
  let W = 0, H = 0, DPR = 1;
  function resize() {
    const rect = canvas.getBoundingClientRect();
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(1, rect.width);
    H = Math.max(1, rect.height);
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  resize();
  window.addEventListener("resize", resize, { passive: true });

  /* --------------------------------------------------------- 相机状态 */
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  window.addEventListener("pointermove", (e) => {
    pointer.tx = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.ty = (e.clientY / window.innerHeight) * 2 - 1;
  }, { passive: true });

  let scrollY = 0;
  window.addEventListener("scroll", () => { scrollY = window.scrollY; }, { passive: true });

  /* ----------------------------------------------------------- 投影 */
  const FOCAL = 950;
  const DIST = 900;

  function project(p, yaw, pitch) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const x1 = p.x * cy - p.z * sy;
    const z1 = p.x * sy + p.z * cy;
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const y2 = p.y * cp - z1 * sp;
    const z2 = p.y * sp + z1 * cp;
    const depth = z2 + DIST;
    if (depth < 40) return null;
    const s = FOCAL / depth;
    return { x: x1 * s, y: y2 * s, s, depth };
  }

  let t0 = performance.now();
  let running = true;

  function frame(now) {
    if (!running) return;
    const t = (now - t0) / 1000;
    const dt = Math.min(0.05, (now - (frame.last || now)) / 1000);
    frame.last = now;

    pointer.x += (pointer.tx - pointer.x) * 0.06;
    pointer.y += (pointer.ty - pointer.y) * 0.06;

    const yaw = Math.sin(t * 0.11) * 0.42 + pointer.x * 0.26;
    const pitch = -0.04 + Math.sin(t * 0.083) * 0.05 + pointer.y * 0.14;

    const wide = W > 900;
    const cx = W * (wide ? 0.70 : 0.5);
    const cy = H * (wide ? 0.5 : 0.58) + Math.sin(t * 0.4) * 4;
    const zoom = Math.min(1.10, Math.max(0.42, W / 1260));

    ctx.clearRect(0, 0, W, H);

    // 网络背后的一团光，把主体从背景里托起来
    const halo = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(W, H) * 0.42);
    halo.addColorStop(0, "rgba(60,120,210,0.16)");
    halo.addColorStop(0.45, "rgba(80,70,180,0.07)");
    halo.addColorStop(1, "rgba(5,6,10,0)");
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, W, H);

    // 背景尘埃
    ctx.globalCompositeOperation = "lighter";
    dust.forEach((d) => {
      const p = project({ x: d.x + Math.sin(t * 0.2 + d.phase) * 14, y: d.y, z: d.z }, yaw * 0.6, pitch * 0.6);
      if (!p) return;
      const a = Math.max(0, 0.5 - p.depth / 2600);
      ctx.globalAlpha = a * (0.5 + 0.5 * Math.sin(t + d.phase));
      ctx.fillStyle = "#7fd8ff";
      ctx.beginPath();
      ctx.arc(cx + p.x, cy + p.y, d.r * p.s * 1.6, 0, Math.PI * 2);
      ctx.fill();
    });

    // 计算节点位置（带呼吸浮动）
    const proj = nodes.map((n) => {
      const bob = Math.sin(t * 0.8 + n.phase) * 4;
      const wave = Math.sin(t * 1.1 + n.layer * 0.7) * 2.4;
      return project({ x: n.x + wave, y: n.y + bob, z: n.z }, yaw, pitch);
    });

    // 边：按深度从远到近
    const edgeList = edges
      .map((e) => {
        const pa = proj[e.ai];
        const pb = proj[e.bi];
        if (!pa || !pb) return null;
        return { pa, pb, depth: (pa.depth + pb.depth) / 2 };
      })
      .filter(Boolean)
      .sort((a, b) => b.depth - a.depth);

    edgeList.forEach((e) => {
      const s = (e.pa.s + e.pb.s) * 0.5;
      const alpha = Math.max(0.015, Math.min(0.16, 0.16 * (s * zoom)));
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = "rgb(96,196,255)";
      ctx.lineWidth = Math.max(0.4, 1.15 * s * zoom);
      ctx.beginPath();
      ctx.moveTo(cx + e.pa.x * zoom, cy + e.pa.y * zoom);
      ctx.lineTo(cx + e.pb.x * zoom, cy + e.pb.y * zoom);
      ctx.stroke();
    });

    // 脉冲：沿边流动的光点（带短拖尾，像彗星而不是雾团）
    if (!reduceMotion) {
      if (pulses.length < 18 && Math.random() < 0.26) {
        const e = edgeList[(Math.random() * edgeList.length) | 0];
        if (e && e.depth < DIST + 260) {
          pulses.push({ a: e.pa, b: e.pb, t: 0, speed: 0.5 + Math.random() * 0.85, hue: Math.random() });
        }
      }
      for (let i = pulses.length - 1; i >= 0; i--) {
        const p = pulses[i];
        p.t += p.speed * dt;
        if (p.t >= 1) { pulses.splice(i, 1); continue; }

        const at = (u) => ({
          x: (p.a.x + (p.b.x - p.a.x) * u) * zoom,
          y: (p.a.y + (p.b.y - p.a.y) * u) * zoom,
          s: (p.a.s + (p.b.s - p.a.s) * u) * zoom,
        });

        const now = at(p.t);
        const back = at(Math.max(0, p.t - 0.16));
        const env = Math.sin(Math.PI * p.t);
        const sprite = p.hue > 0.72 ? sprites.warm : p.hue > 0.4 ? sprites.violet : sprites.white;

        // 拖尾
        const trail = ctx.createLinearGradient(cx + back.x, cy + back.y, cx + now.x, cy + now.y);
        const rgb = p.hue > 0.72 ? "255,170,205" : p.hue > 0.4 ? "190,165,255" : "170,240,255";
        trail.addColorStop(0, `rgba(${rgb},0)`);
        trail.addColorStop(1, `rgba(${rgb},0.9)`);
        ctx.globalAlpha = env;
        ctx.strokeStyle = trail;
        ctx.lineWidth = Math.max(1, 2.2 * now.s);
        ctx.beginPath();
        ctx.moveTo(cx + back.x, cy + back.y);
        ctx.lineTo(cx + now.x, cy + now.y);
        ctx.stroke();

        // 光晕
        const halo = 26 * now.s;
        ctx.globalAlpha = 0.38 * env;
        ctx.drawImage(sprite, cx + now.x - halo / 2, cy + now.y - halo / 2, halo, halo);

        // 亮核
        ctx.globalAlpha = 0.95 * env;
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.arc(cx + now.x, cy + now.y, Math.max(1.1, 1.6 * now.s), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 节点：深度排序 + 辉光
    const sorted = nodes
      .map((n, i) => ({ n, p: proj[i] }))
      .filter((o) => o.p)
      .sort((a, b) => b.p.depth - a.p.depth);

    sorted.forEach(({ n, p }) => {
      const x = cx + p.x * zoom;
      const y = cy + p.y * zoom;
      const s = p.s * zoom;
      const sprite = n.color[0] > 240 ? sprites.warm : n.color[0] > 170 ? sprites.violet : sprites.cyan;
      const glow = 46 * s;
      const breathe = 0.78 + 0.22 * Math.sin(t * 1.6 + n.phase);

      ctx.globalAlpha = 0.5 * breathe * Math.min(1, s * 1.5);
      ctx.drawImage(sprite, x - glow / 2, y - glow / 2, glow, glow);

      ctx.globalAlpha = Math.min(1, 0.55 + s * 0.9) * breathe;
      ctx.fillStyle = `rgb(${n.color[0]},${n.color[1]},${n.color[2]})`;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(1.1, n.r * s * 1.35), 0, Math.PI * 2);
      ctx.fill();

      // 高光核
      ctx.globalAlpha = 0.9 * breathe;
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(x, y, Math.max(0.5, n.r * s * 0.45), 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";

    // 滚动时整体后撤、变暗
    const fade = Math.max(0, 1 - scrollY / (window.innerHeight * 0.85));
    canvas.style.opacity = (0.35 + 0.65 * fade).toFixed(3);

    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);

  // 不可见时暂停，省电
  const io = new IntersectionObserver(([entry]) => {
    const shouldRun = entry.isIntersecting;
    if (shouldRun && !running) {
      running = true;
      frame.last = performance.now();
      requestAnimationFrame(frame);
    } else if (!shouldRun) {
      running = false;
    }
  }, { threshold: 0 });
  io.observe(canvas.parentElement || canvas);

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      running = false;
    } else if (!running) {
      running = true;
      frame.last = performance.now();
      requestAnimationFrame(frame);
    }
  });
})();
