(() => {
const MAX_BYTES = 10 * 1024 * 1024;
const busy = new Set();
let captureQueue = Promise.resolve(), lastCaptureAt = -Infinity;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const failure = (code, message) => Object.assign(new Error(message), { code });
const call = fn => new Promise((resolve, reject) => fn(value => {
  const error = chrome.runtime.lastError;
  error ? reject(new Error(error.message)) : resolve(value);
}));
function checkSender(sender) {
  if (!sender.tab?.id || sender.frameId !== 0 || !/^https?:\/\//i.test(sender.url || '')) throw new Error('请在普通网页浮窗中拖入图片或拖动浮窗扫描二维码。');
}
async function readImage(message) {
  const url = message.dataUrl || message.url;
  if (typeof url !== 'string') throw new Error('请拖入二维码图片。');
  if (message.dataUrl) {
    if (!/^data:image\/(?:png|jpeg|webp|gif|bmp);base64,/i.test(url) || url.length > MAX_BYTES * 1.4) throw new Error('请拖入10MB以内的普通图片。');
  } else {
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error('图片地址无效。');
  }
  const response = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(7000) });
  if (!response.ok || !/^image\/(png|jpeg|webp|gif|bmp)(?:;|$)/i.test(response.headers.get('content-type') || '')) throw new Error('无法读取该图片，请将二维码图片保存后拖入。');
  if (Number(response.headers.get('content-length')) > MAX_BYTES) throw new Error('图片不能超过10MB。');
  const reader = response.body.getReader();
  const chunks = []; let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) { await reader.cancel(); throw new Error('图片不能超过10MB。'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  return new Blob(chunks, { type: response.headers.get('content-type') });
}
async function decode(blob, rect) {
  const image = await createImageBitmap(blob);
  let canvas;
  try {
    if (!image.width || !image.height || image.width * image.height > (rect ? 40000000 : 20000000)) throw new Error('图片分辨率过大，请缩小后重试。');
    let x = 0, y = 0, width = image.width, height = image.height;
    if (rect) {
      const scaleX = image.width / rect.viewportWidth, scaleY = image.height / rect.viewportHeight;
      x = rect.x * scaleX; y = rect.y * scaleY; width = rect.width * scaleX; height = rect.height * scaleY;
    }
    const scale = Math.min(1, 1600 / Math.max(width, height));
    canvas = new OffscreenCanvas(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, x, y, width, height, 0, 0, canvas.width, canvas.height);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    return globalThis.OfferQr.scanPixels(pixels, canvas.width, canvas.height);
  } finally { image.close(); if (canvas) canvas.width = canvas.height = 0; }
}
async function captureImage({ rect, captureId }, sender) {
  if (!rect || ![rect.x, rect.y, rect.width, rect.height, rect.viewportWidth, rect.viewportHeight].every(Number.isFinite)
    || rect.x < 0 || rect.y < 0 || rect.width < 8 || rect.height < 8 || rect.viewportWidth < 1 || rect.viewportHeight < 1
    || rect.x + rect.width > rect.viewportWidth + 1 || rect.y + rect.height > rect.viewportHeight + 1) throw new Error('请让二维码完整显示在网页上，再拖入图片或拖动浮窗扫描。');
  const active = async () => (await call(done => chrome.tabs.query({ active: true, windowId: sender.tab.windowId }, done)))[0];
  const checkActive = async () => {
    const tab = await active();
    const window = await call(done => chrome.windows.get(sender.tab.windowId, done));
    if (tab?.id !== sender.tab.id || tab.url !== sender.url || !window.focused) throw new Error('请回到二维码所在网页后重试。');
    return tab;
  };
  // captureVisibleTab has an extension-wide quota, even across different tabs.
  // Recheck the page after waiting: never capture the newly active tab by mistake.
  const pending = captureQueue.catch(() => {}).then(async () => {
    for (let attempt = 0; attempt < 2; attempt++) {
      const wait = 600 - (Date.now() - lastCaptureAt);
      if (wait > 0) await pause(wait);
      await checkActive();
      lastCaptureAt = Date.now();
      try {
        const dataUrl = await call(done => chrome.tabs.captureVisibleTab(sender.tab.windowId, { format: 'png' }, done));
        return { dataUrl };
      } catch (error) {
        const message = error.message || '';
        if (/MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND|quota|too many|rate.?limit/i.test(message)) {
          if (!attempt) { await pause(1100); continue; }
          throw failure('QR_CAPTURE_RATE', '网页扫码过于频繁，请稍后再试。');
        }
        if (/activeTab|<all_urls>|permission.*required|not.*permission/i.test(message)) {
          throw failure('QR_CAPTURE_PERMISSION', '网页扫码尚未授权。点击下方「授权网页扫码」，允许后无需每次点击工具栏图标；也可在当前网页点击工具栏 OfferRich 图标临时授权。');
        }
        if (/policy|disabled|not allowed|prohibit/i.test(message)) throw failure('QR_CAPTURE_BLOCKED', '浏览器或网站限制了截图，请保存二维码图片后拖入浮窗识别。');
        throw failure('QR_CAPTURE_FAILED', '网页截图失败，请重试；仍失败时可保存二维码图片后拖入浮窗识别。');
      }
    }
  });
  captureQueue = pending.then(() => undefined, () => undefined);
  const { dataUrl } = await pending;
  // The screenshot is immutable now: restore the UI before image decoding.
  // Match this acknowledgement to one capture, never a later drag/scan.
  if (typeof captureId === 'string' && captureId.length <= 80) {
    await globalThis.OfferMessages.request('background', 'OFFER_QR_CAPTURE_READY', { captureId }, { tabId: sender.tab.id, frameId: 0, timeout: 1000 }).catch(() => {});
  }
  try { await checkActive(); }
  catch { throw new Error('页面已切换，请重新识别二维码。'); }
  const blob = await (await fetch(dataUrl)).blob();
  return decode(blob, rect);
}
async function run(message, sender, capture) {
  checkSender(sender);
  if (busy.has(sender.tab.id)) throw new Error('正在识别图片，请稍后再拖入。');
  busy.add(sender.tab.id);
  try { return capture ? await captureImage(message, sender) : await decode(await readImage(message)); }
  finally { busy.delete(sender.tab.id); }
}
globalThis.OfferMessages.listen({
  OFFER_QR_DROP_DECODE: (message, sender) => run(message, sender, false),
  OFFER_QR_DROP_CAPTURE: (message, sender) => run(message, sender, true),
  async OFFER_QR_CAPTURE_SETTINGS(_message, sender) {
    checkSender(sender);
    await call(done => chrome.tabs.create({ url: chrome.runtime.getURL(`qr-permission.html?tab=${sender.tab.id}`), windowId: sender.tab.windowId, active: true, openerTabId: sender.tab.id }, done));
    return {};
  },
  async OFFER_QR_DROP_OPEN({ urls }, sender) {
    checkSender(sender);
    if (!Array.isArray(urls) || !urls.length || urls.length > 12) throw new Error('二维码链接无效。');
    const links = urls.map(value => globalThis.OfferQr.linkFor(value));
    if (links.some(url => !url)) throw new Error('二维码链接无效。');
    const unique = [...new Set(links)];
    for (const [index, url] of unique.entries()) {
      await call(done => chrome.tabs.create({ url, active: index === 0, windowId: sender.tab.windowId, openerTabId: sender.tab.id }, done));
    }
    return { opened: unique.length };
  }
}, ['content']);
})();
