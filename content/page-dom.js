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
      if (isExtensionNode(node)) continue;
      if (node.shadowRoot) visit(node.shadowRoot, `${path}/shadow:${shadowIndex++}`);
      if (node.tagName === 'IFRAME' || node.tagName === 'FRAME') {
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
function event(element, type, kind = 'Event', init = {}) {
  const view = viewOf(element);
  const Constructor = view[kind] || globalThis[kind] || view.MouseEvent || globalThis.MouseEvent || view.Event || globalThis.Event;
  return new Constructor(type, { bubbles: true, composed: true, ...init, ...(kind === 'MouseEvent' ? { view } : {}) });
}
globalThis.OfferPageDom = Object.freeze({ snapshot, queryAll, rootOf, byId, viewOf, rect, visible, event, isExtensionNode });
})();
