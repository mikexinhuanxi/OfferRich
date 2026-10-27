(() => {
const MAX_BYTES = 10 * 1024 * 1024;
const busy = new Set();
const call = fn => new Promise((resolve, reject) => fn(value => {
  const error = chrome.runtime.lastError;
  error ? reject(new Error(error.message)) : resolve(value);
}));
function checkSender(sender) {
  if (!sender.tab?.id || sender.frameId !== 0 || !/^https?:\/\//i.test(sender.url || '')) throw new Error('请在普通网页浮窗中拖入二维码图片。');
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
async function captureImage({ rect }, sender) {
  if (!rect || ![rect.x, rect.y, rect.width, rect.height, rect.viewportWidth, rect.viewportHeight].every(Number.isFinite)
    || rect.x < 0 || rect.y < 0 || rect.width < 8 || rect.height < 8 || rect.viewportWidth < 1 || rect.viewportHeight < 1
    || rect.x + rect.width > rect.viewportWidth + 1 || rect.y + rect.height > rect.viewportHeight + 1) throw new Error('请让二维码图片完整显示在网页上后重新拖入。');
  const active = async () => (await call(done => chrome.tabs.query({ active: true, windowId: sender.tab.windowId }, done)))[0];
  const tab = await active();
  const window = await call(done => chrome.windows.get(sender.tab.windowId, done));
  if (tab?.id !== sender.tab.id || tab.url !== sender.url || !window.focused) throw new Error('请回到二维码所在网页后重新拖入。');
  let dataUrl;
  try { dataUrl = await call(done => chrome.tabs.captureVisibleTab(sender.tab.windowId, { format: 'png' }, done)); }
  catch { throw new Error('无法读取网页图片，请先点击工具栏的 OfferRich 图标，再重新拖入二维码。'); }
  const current = await active();
  if (current?.id !== tab.id || current.url !== tab.url) throw new Error('页面已切换，请重新拖入二维码。');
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
