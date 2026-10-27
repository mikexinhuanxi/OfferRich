(() => {
if (globalThis.OfferQrDrop) return;
const MAX_BYTES = 10 * 1024 * 1024;
function imageUrl(value) {
  if (typeof value !== 'string') return '';
  if (/^data:image\/(png|jpeg|webp|gif|bmp);base64,/i.test(value)) return value.length <= MAX_BYTES * 1.4 ? value : '';
  try { const url = new URL(value); return ['http:', 'https:', 'blob:'].includes(url.protocol) && !url.username && !url.password ? url.href : ''; }
  catch { return ''; }
}
function droppedImage(transfer, source) {
  const files = Array.from(transfer.files || []);
  if (files.length) {
    if (files.length !== 1) throw new Error('请一次拖入一张二维码图片。');
    const file = files[0];
    if (!/^image\/(png|jpeg|webp|gif|bmp)$/i.test(file.type) && !(file.type === '' && /\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name))) throw new Error('请拖入PNG、JPG、WebP等二维码图片。');
    if (!file.size || file.size > MAX_BYTES) throw new Error('请拖入10MB以内的图片。');
    return { file, source };
  }
  if (source?.isConnected) return { url: imageUrl(source.currentSrc || source.src), source };
  const html = transfer.getData('text/html');
  if (html && html.length < 100000) {
    const template = document.createElement('template'); template.innerHTML = html;
    const url = imageUrl(template.content.querySelector('img')?.getAttribute('src'));
    if (url) return { url };
  }
  const url = imageUrl(transfer.getData('text/uri-list').split(/\r?\n/).find(line => line && !line.startsWith('#')));
  if (url) return { url };
  throw new Error('请把二维码图片拖入浮窗。');
}
function dataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader(); reader.onerror = () => reject(new Error('无法读取图片，请重新拖入。'));
    reader.onload = () => {
      let value = reader.result;
      // Files dragged from disk can lack a MIME type; infer only known raster extensions.
      if (!file.type) {
        const ext = file.name?.split('.').pop().toLowerCase();
        const mime = { png: 'png', jpg: 'jpeg', jpeg: 'jpeg', webp: 'webp', gif: 'gif', bmp: 'bmp' }[ext];
        if (mime) value = value.replace(/^data:[^;,]*/, `data:image/${mime}`);
      }
      resolve(value);
    };
    reader.readAsDataURL(file);
  });
}
function bind(root, host) {
  const overlay = root.querySelector('[data-qr-drop-hint]');
  const panel = root.querySelector('[data-qr-result]');
  const status = root.querySelector('[data-qr-status]');
  const list = root.querySelector('[data-qr-values]');
  const request = (type, payload) => globalThis.OfferMessages.request('content', type, payload);
  let source = null, depth = 0, sequence = 0, busy = false;
  function clearDrag() { depth = 0; overlay.hidden = true; }
  function reset() { sequence++; busy = false; source = null; clearDrag(); panel.hidden = true; list.replaceChildren(); status.textContent = ''; }
  function accepts(event) {
    const types = Array.from(event.dataTransfer?.types || []);
    return source || types.some(type => ['Files', 'text/uri-list'].includes(type));
  }
  function show(text) { panel.hidden = false; status.textContent = text; }
  function render(result) {
    list.replaceChildren();
    show(result.values.length ? `已识别 ${result.values.length} 项内容` : '未识别到二维码，请拖入更清晰的图片。');
    for (const value of result.values) {
      const item = document.createElement('div'); item.className = 'qr-value';
      const text = document.createElement('textarea'); text.readOnly = true; text.value = value; text.setAttribute('aria-label', '二维码内容');
      const actions = document.createElement('div'); actions.className = 'qr-actions';
      const url = globalThis.OfferQr.linkFor(value);
      if (url) {
        const link = document.createElement('a'); link.textContent = '打开链接'; link.href = url; link.target = '_blank'; link.rel = 'noopener noreferrer'; actions.append(link);
      }
      const copy = document.createElement('button'); copy.type = 'button'; copy.textContent = '复制';
      copy.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(value); copy.textContent = '已复制'; }
        catch { text.focus(); text.select(); status.textContent = '请在内容框中手动复制。'; }
      });
      actions.append(copy); item.append(text, actions); list.append(item);
    }
  }
  async function recognize(input) {
    const own = ++sequence; busy = true; list.replaceChildren(); show('正在识别二维码…');
    try {
      let result;
      try {
        let payload;
        if (input.file) payload = { dataUrl: await dataUrl(input.file) };
        else if (input.url.startsWith('blob:')) {
          const response = await fetch(input.url, { signal: AbortSignal.timeout(5000) });
          const blob = await response.blob();
          if (blob.size > MAX_BYTES) throw new Error('图片不能超过10MB。');
          payload = { dataUrl: await dataUrl(blob) };
        } else payload = input.url.startsWith('data:') ? { dataUrl: input.url } : { url: input.url };
        if (own !== sequence) return;
        result = await request('OFFER_QR_DROP_DECODE', payload);
      } catch (error) {
        // A page image may disallow fetching from its CDN. Read just its visible
        // rectangle locally; the user still only drags the image once.
        if (!input.source?.isConnected || own !== sequence || input.file) throw error;
        const rect = input.source.getBoundingClientRect();
        const visibility = host.style.getPropertyValue('visibility'), priority = host.style.getPropertyPriority('visibility');
        try {
          host.style.setProperty('visibility', 'hidden', 'important');
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          if (own !== sequence) return;
          result = await request('OFFER_QR_DROP_CAPTURE', { rect: { x: rect.left, y: rect.top, width: rect.width, height: rect.height, viewportWidth: window.innerWidth, viewportHeight: window.innerHeight } });
        } finally {
          if (visibility) host.style.setProperty('visibility', visibility, priority); else host.style.removeProperty('visibility');
        }
      }
      if (own !== sequence) return;
      render(result);
      const urls = [...new Set(result.values.map(value => globalThis.OfferQr.linkFor(value)).filter(Boolean))];
      if (urls.length) {
        try {
          await request('OFFER_QR_DROP_OPEN', { urls });
          if (own === sequence) show(`已识别内容，并打开 ${urls.length} 个链接`);
        } catch {
          if (own === sequence) show('已识别内容，自动打开失败，请点击下方链接打开。');
        }
      }
    } catch (error) { if (own === sequence) show(error.message || '识别失败，请重新拖入二维码图片。'); }
    finally { if (own === sequence) busy = false; }
  }
  document.addEventListener('dragstart', event => {
    if (!event.isTrusted) return;
    source = event.composedPath().find(node => node?.tagName === 'IMG' && !root.contains(node)) || null;
  }, true);
  document.addEventListener('dragend', () => { source = null; clearDrag(); }, true);
  root.addEventListener('dragenter', event => {
    if (!event.isTrusted || !accepts(event)) return;
    event.preventDefault(); event.stopPropagation(); depth++; overlay.hidden = false;
  }, true);
  root.addEventListener('dragover', event => {
    if (!event.isTrusted || !accepts(event)) return;
    event.preventDefault(); event.stopPropagation(); event.dataTransfer.dropEffect = 'copy'; overlay.hidden = false;
  }, true);
  root.addEventListener('dragleave', event => { if (event.isTrusted && --depth <= 0) clearDrag(); }, true);
  root.addEventListener('drop', event => {
    if (!event.isTrusted || !accepts(event)) return;
    event.preventDefault(); event.stopPropagation(); clearDrag();
    if (busy) { show('正在识别图片，请完成后再拖入。'); return; }
    try { const input = droppedImage(event.dataTransfer, source); source = null; void recognize(input); }
    catch (error) { show(error.message); }
  }, true);
  root.querySelector('[data-qr-dismiss]').addEventListener('click', reset);
  window.addEventListener('pagehide', reset);
  return { reset };
}
globalThis.OfferQrDrop = Object.freeze({ bind, droppedImage, imageUrl });
})();
