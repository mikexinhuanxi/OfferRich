(() => {
if (globalThis.OfferPageDom) return;
const OVERLAY = '#offer-rich-floating-host,#offer-sequential-autofill-overlay,[data-offer-ui]';
function isExtensionNode(node) {
  for (let current = node; current; current = current.getRootNode?.()?.host) {
    if (current.matches?.(OVERLAY) || current.closest?.(OVERLAY)) return true;
  }
  return false;
}
function snapshot(root = document) {
  const roots = []; const visited = new Set(); const blockedFrames = [];
  function visit(current, path) {
    if (!current || visited.has(current)) return;
    visited.add(current); roots.push({ root: current, path });
    let shadowIndex = 0; let frameIndex = 0;
    for (const node of current.querySelectorAll?.('*') || []) {
      // 只有可能进入下一层的节点才需要向上查找插件容器。
      const frame = node.tagName === 'IFRAME' || node.tagName === 'FRAME';
      if ((!frame && !node.shadowRoot) || isExtensionNode(node)) continue;
      if (node.shadowRoot) visit(node.shadowRoot, `${path}/shadow:${shadowIndex++}`);
      if (frame) {
        const childPath = `${path}/frame:${frameIndex++}`;
        try {
          if (node.contentDocument?.documentElement) visit(node.contentDocument, childPath);
          else blockedFrames.push(node);
        } catch { blockedFrames.push(node); }
      }
    }
  }
  visit(root, 'page');
  return { roots, blockedFrames };
}
function queryAll(selector, scan = snapshot()) {
  return [...new Set(scan.roots.flatMap(({ root }) => Array.from(root.querySelectorAll?.(selector) || [])))].filter(node => !isExtensionNode(node));
}
function rootOf(element) { return element.getRootNode?.() || element.ownerDocument || document; }
function byId(element, id) {
  const root = rootOf(element);
  return root.getElementById?.(id) || element.ownerDocument?.getElementById?.(id) || null;
}
function viewOf(element) { return element.ownerDocument?.defaultView || window; }
function rect(element) {
  const result = element.getBoundingClientRect();
  let left = result.left; let top = result.top; let width = result.width; let height = result.height;
  let view = viewOf(element);
  try {
    while (view.frameElement) {
      const frame = view.frameElement; const bounds = frame.getBoundingClientRect();
      const scaleX = frame.offsetWidth ? bounds.width / frame.offsetWidth : 1;
      const scaleY = frame.offsetHeight ? bounds.height / frame.offsetHeight : 1;
      left = bounds.left + (left + (frame.clientLeft || 0)) * scaleX;
      top = bounds.top + (top + (frame.clientTop || 0)) * scaleY;
      width *= scaleX; height *= scaleY;
      view = viewOf(frame);
    }
  } catch { /* cross-origin frame geometry is intentionally inaccessible */ }
  return { left, top, width, height, right: left + width, bottom: top + height };
}
function visible(element) {
  if (!element?.isConnected) return false;
  let current = element;
  while (current) {
    const view = viewOf(current); const style = view.getComputedStyle(current); const bounds = current.getBoundingClientRect();
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0 || !bounds.width || !bounds.height) return false;
    const root = rootOf(current);
    current = root.host || view.frameElement;
  }
  return true;
}
function inViewport(element) {
  if (!element?.isConnected) return false;
  try {
    // 分别检查控件所在窗口、裁切祖先和外层 iframe；只在完整可见时省略滚动。
    for (let current = element; current; current = viewOf(current).frameElement) {
      const view = viewOf(current);
      const bounds = current.getBoundingClientRect();
      const width = view.document?.documentElement?.clientWidth || view.innerWidth;
      const height = view.document?.documentElement?.clientHeight || view.innerHeight;
      const right = bounds.left + bounds.width; const bottom = bounds.top + bounds.height;
      if (!(width > 0 && height > 0 && bounds.width > 0 && bounds.height > 0)
        || bounds.left < 0 || bounds.top < 0 || right > width || bottom > height) return false;
      for (let parent = current.parentElement || rootOf(current).host; parent;
        parent = parent.parentElement || rootOf(parent).host) {
        const style = view.getComputedStyle(parent);
        const clipX = /^(auto|scroll|hidden|clip)$/.test(style.overflowX || style.overflow);
        const clipY = /^(auto|scroll|hidden|clip)$/.test(style.overflowY || style.overflow);
        if (!clipX && !clipY) continue;
        const clip = parent.getBoundingClientRect();
        const scaleX = parent.offsetWidth ? clip.width / parent.offsetWidth : 1;
        const scaleY = parent.offsetHeight ? clip.height / parent.offsetHeight : 1;
        const left = clip.left + (parent.clientLeft || 0) * scaleX;
        const top = clip.top + (parent.clientTop || 0) * scaleY;
        if (clipX && (!(parent.clientWidth > 0) || bounds.left < left || right > left + parent.clientWidth * scaleX)) return false;
        if (clipY && (!(parent.clientHeight > 0) || bounds.top < top || bottom > top + parent.clientHeight * scaleY)) return false;
      }
    }
    return true;
  } catch { return false; }
}
function event(element, type, kind = 'Event', init = {}) {
  const view = viewOf(element);
  const Constructor = view[kind] || globalThis[kind] || view.MouseEvent || globalThis.MouseEvent || view.Event || globalThis.Event;
  return new Constructor(type, { bubbles: true, composed: true, ...init, ...(kind === 'MouseEvent' ? { view } : {}) });
}
globalThis.OfferPageDom = Object.freeze({ snapshot, queryAll, rootOf, byId, viewOf, rect, visible, inViewport, event, isExtensionNode });
})();
