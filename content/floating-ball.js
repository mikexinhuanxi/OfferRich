(() => {
if (window.top !== window || !/^https?:$/.test(location.protocol)
  || ["chromewebstore.google.com", "microsoftedge.microsoft.com"].includes(location.hostname)
  || location.hostname === "chrome.google.com" && location.pathname.startsWith("/webstore")) return;
// Edge 的常驻小球可能比按需注入的浮窗早加载。复用已挂载的小球和事件，只补齐提醒接口。
function withReviewReminder(ball) {
  let pending = false;
  const message = "国聘待保存。请检查并补填，点击小球查看详情。";
  function setReviewPending(waiting) {
    if (!waiting && !pending) return;
    pending = waiting;
    const root = document.getElementById("offer-floating-ball")?.shadowRoot;
    const notice = root?.querySelector("[role=status]");
    if (!notice || root.querySelector("button")?.hasAttribute("aria-busy")) return;
    if (waiting) {
      notice.setAttribute("data-review", "");
      notice.textContent = message;
    } else if (notice.textContent === message) {
      notice.removeAttribute("data-review");
      notice.textContent = "";
    }
  }
  return Object.freeze({ ...ball, setReviewPending, setPanelVisible(visible) {
    ball.setPanelVisible(visible);
    if (!visible && pending) setReviewPending(true);
  } });
}
if (globalThis.OfferFloatingBall) {
  globalThis.OfferFloatingBall.mount();
  if (!globalThis.OfferFloatingBall.setReviewPending) globalThis.OfferFloatingBall = withReviewReminder(globalThis.OfferFloatingBall);
  return;
}
const SIZE = 48;
const MARGIN = 10;
const POSITION_KEY = "offerFloatingBallPosition";
let host, button, status;
let position = { side: "right", ratio: 0.65 };
const existingPanel = document.getElementById("offer-sequential-autofill-overlay");
let panelVisible = Boolean(existingPanel && existingPanel.style.display !== "none");
let drag = null;
let suppressClick = false;
let opening = false;

function place() {
  if (!host) return;
  const x = position.side === "left" ? MARGIN : Math.max(MARGIN, window.innerWidth - SIZE - MARGIN);
  const available = Math.max(0, window.innerHeight - SIZE - 2 * MARGIN);
  host.style.left = x + "px";
  host.style.top = MARGIN + available * position.ratio + "px";
  if (status) {
    status.style.left = position.side === "left" ? "0" : "auto";
    status.style.right = position.side === "right" ? "0" : "auto";
    status.style.top = position.ratio < 0.25 ? "58px" : "auto";
    status.style.bottom = position.ratio < 0.25 ? "auto" : "58px";
  }
}

function setPanelVisible(visible) {
  panelVisible = visible;
  if (host) host.style.display = visible ? "none" : "block";
}

async function openPanel() {
  if (suppressClick) { suppressClick = false; return; }
  if (opening) return;
  opening = true;
  button.setAttribute("aria-busy", "true");
  status.removeAttribute("data-review");
  status.textContent = "正在打开…";
  try {
    await globalThis.OfferMessages.request("content", "OFFER_FLOATING_BALL_OPEN");
    setPanelVisible(true);
    status.textContent = "";
  } catch (error) {
    status.textContent = error.message || "无法打开，请重新加载扩展并刷新网页。";
  } finally {
    opening = false;
    button.removeAttribute("aria-busy");
  }
}

function finishDrag(event, cancelled = false) {
  if (!drag || event.pointerId !== drag.id) return;
  suppressClick = !cancelled && drag.moved;
  if (drag.moved) {
    const rect = host.getBoundingClientRect();
    position.side = rect.left + SIZE / 2 < window.innerWidth / 2 ? "left" : "right";
    position.ratio = Math.max(0, Math.min(1, (rect.top - MARGIN) / Math.max(1, window.innerHeight - SIZE - 2 * MARGIN)));
    chrome.storage.local.set({ [POSITION_KEY]: position }, () => void chrome.runtime.lastError);
  }
  drag = null;
  place();
}

function mount() {
  if (host?.isConnected) return;
  host = document.createElement("div");
  host.id = "offer-floating-ball";
  host.setAttribute("data-offer-ui", "");
  host.style.cssText = "all:initial;position:fixed;z-index:2147483646;width:48px;height:48px";
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `<style>
    :host{font:13px/1.5 -apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif}
    button{box-sizing:border-box;width:48px;height:48px;border:1px solid #ffffffa8;border-radius:50%;background:linear-gradient(145deg,#426be8,#2647b5);color:white;box-shadow:0 4px 16px #2747b540;font:bold 25px/1 sans-serif;cursor:pointer;touch-action:none;user-select:none}
    button:hover{filter:brightness(1.1)}button:focus-visible{outline:3px solid #8cb4ff;outline-offset:3px}
    [role=status]{position:absolute;bottom:58px;right:0;min-width:180px;max-width:260px;background:white;color:#374151;border:1px solid #dce3f0;border-radius:10px;padding:10px;box-shadow:0 4px 16px #0002;overflow-wrap:anywhere}
    [role=status]:empty{display:none}
    [role=status][data-review]{background:#fff7e6;color:#6e390a;border-color:#dc9a49;font-weight:650;pointer-events:none}
  </style><button type="button" aria-label="打开 OfferRich 简历助手" title="OfferRich · 点击打开，拖动贴边">O</button><div role="status" aria-live="polite"></div>`;
  button = root.querySelector("button");
  status = root.querySelector("[role=status]");
  button.addEventListener("click", event => { if (event.detail === 0) suppressClick = false; void openPanel(); });
  button.addEventListener("pointerdown", event => {
    if (event.button !== 0 || !event.isPrimary) return;
    suppressClick = false;
    const rect = host.getBoundingClientRect();
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, left: rect.left, top: rect.top, moved: false };
    button.setPointerCapture(event.pointerId);
  });
  button.addEventListener("pointermove", event => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (Math.hypot(dx, dy) > 5) drag.moved = true;
    if (!drag.moved) return;
    host.style.left = Math.max(MARGIN, Math.min(window.innerWidth - SIZE - MARGIN, drag.left + dx)) + "px";
    host.style.top = Math.max(MARGIN, Math.min(window.innerHeight - SIZE - MARGIN, drag.top + dy)) + "px";
  });
  button.addEventListener("pointerup", event => finishDrag(event));
  button.addEventListener("pointercancel", event => finishDrag(event, true));
  button.addEventListener("lostpointercapture", event => finishDrag(event, true));
  document.documentElement.append(host);
  place();
  setPanelVisible(panelVisible);
}

globalThis.OfferFloatingBall = withReviewReminder({ mount, setPanelVisible });
mount();
chrome.storage.local.get([POSITION_KEY], stored => {
  if (chrome.runtime.lastError) return;
  const saved = stored[POSITION_KEY];
  if (saved && ["left", "right"].includes(saved.side) && Number.isFinite(saved.ratio)) {
    position = { side: saved.side, ratio: Math.max(0, Math.min(1, saved.ratio)) };
    if (!drag) place();
  }
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.offerFloatingBallEnabled?.newValue === false) host?.remove();
});
window.addEventListener("resize", place);
})();
