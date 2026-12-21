/**
 * 介绍页动效：主题色光斑跟随鼠标 + 浮动标签视差。
 * 仅在介绍页可见时监听指针、绘制画布。
 */
(() => {
  const canvas = document.getElementById("about-canvas");
  const view = document.getElementById("view-about");
  if (!canvas || !view) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const hero = canvas.closest(".about-hero") || canvas.parentElement;
  const floatItems = Array.from(document.querySelectorAll(".about-hero-figure [data-depth]"));

  // 与项目主题一致：--primary #3056d3 及其浅色族
  const BLOBS = [
    { fx: 0.20, fy: 0.26, r: 0.30, color: [199, 213, 255], alpha: 0.34, ease: 0.045 },
    { fx: 0.80, fy: 0.24, r: 0.26, color: [215, 226, 255], alpha: 0.32, ease: 0.028 },
    { fx: 0.62, fy: 0.84, r: 0.28, color: [226, 234, 255], alpha: 0.36, ease: 0.060 },
    { fx: 0.16, fy: 0.78, r: 0.22, color: [209, 221, 255], alpha: 0.26, ease: 0.020 },
  ];

  // 光斑从锚点向鼠标的牵引幅度：越小越分散，避免全部聚拢叠成实心色块
  const PULL = 0.26;
  // 光斑圆心限制在画布内缘，防止辉光被画布边界硬裁出割裂线
  const EDGE = 0.8;

  const mouse = { x: 0.5, y: 0.42, tx: 0.5, ty: 0.42 };
  const parallax = { x: 0, y: 0, tx: 0, ty: 0 };
  let width = 0;
  let height = 0;
  let frame = null;

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = hero.clientWidth;
    height = hero.clientHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  const onPointerMove = (event) => {
    const rect = hero.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    mouse.tx = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    mouse.ty = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
    parallax.tx = mouse.tx - 0.5;
    parallax.ty = mouse.ty - 0.5;
  };

  const onPointerLeave = () => {
    mouse.tx = 0.5;
    mouse.ty = 0.42;
    parallax.tx = 0;
    parallax.ty = 0;
  };

  const draw = () => {
    mouse.x += (mouse.tx - mouse.x) * 0.07;
    mouse.y += (mouse.ty - mouse.y) * 0.07;
    parallax.x += (parallax.tx - parallax.x) * 0.06;
    parallax.y += (parallax.ty - parallax.y) * 0.06;

    ctx.clearRect(0, 0, width, height);
    const base = Math.min(width, height);

    for (const blob of BLOBS) {
      // 每个光斑以不同惯性从自己的锚点向鼠标靠拢，形成流体般的跟随
      const radius = blob.r * base;
      const margin = radius * EDGE;
      const anchorX = blob.fx * width;
      const anchorY = blob.fy * height;
      const targetX = Math.min(width - margin, Math.max(margin, anchorX + (mouse.x - 0.5) * width * PULL));
      const targetY = Math.min(height - margin, Math.max(margin, anchorY + (mouse.y - 0.5) * height * PULL));
      blob.x = (blob.x ?? anchorX) + (targetX - (blob.x ?? anchorX)) * blob.ease;
      blob.y = (blob.y ?? anchorY) + (targetY - (blob.y ?? anchorY)) * blob.ease;
      const gradient = ctx.createRadialGradient(blob.x, blob.y, 0, blob.x, blob.y, radius);
      const [r, g, b] = blob.color;
      gradient.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${blob.alpha})`);
      gradient.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, ${(blob.alpha * 0.22).toFixed(3)})`);
      gradient.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
      ctx.fillStyle = gradient;
      ctx.fillRect(blob.x - radius, blob.y - radius, radius * 2, radius * 2);
    }

    // 浮动标签按各自深度反向视差
    for (const item of floatItems) {
      const depth = Number(item.dataset.depth) || 24;
      item.style.transform = `translate3d(${(-parallax.x * depth).toFixed(2)}px, ${(-parallax.y * depth).toFixed(2)}px, 0)`;
    }

    frame = requestAnimationFrame(draw);
  };

  const syncListeners = () => {
    if (!view.hidden && frame === null) {
      resize();
      window.addEventListener("resize", resize);
      hero.addEventListener("pointermove", onPointerMove);
      hero.addEventListener("pointerleave", onPointerLeave);
      frame = requestAnimationFrame(draw);
    } else if (view.hidden && frame !== null) {
      cancelAnimationFrame(frame);
      frame = null;
      window.removeEventListener("resize", resize);
      hero.removeEventListener("pointermove", onPointerMove);
      hero.removeEventListener("pointerleave", onPointerLeave);
      canvas.width = canvas.height = 0;
      for (const item of floatItems) item.style.transform = "";
    }
  };

  new MutationObserver(syncListeners).observe(view, { attributeFilter: ["hidden"] });
  syncListeners();
})();
