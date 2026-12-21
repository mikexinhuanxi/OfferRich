import * as pdfjs from './vendor/pdfjs/pdf.min.mjs';
import { fitDimensions, canvasBlob, makeJpegPdf } from './workbench-core.js';
pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
export function openPdf(data, password = '') {
  const assets = new URL('./vendor/pdfjs/', import.meta.url);
  return pdfjs.getDocument({
    data, password, cMapUrl: new URL('cmaps/', assets).href, cMapPacked: true,
    standardFontDataUrl: new URL('standard_fonts/', assets).href,
    wasmUrl: new URL('wasm/', assets).href, useWorkerFetch: true,
    enableXfa: false, isImageDecoderSupported: false, canvasMaxAreaInBytes: 64_000_000
  });
}
export async function renderPdfPage(pdf, number, { dpi, type, quality, signal, onRender = () => {} }, makeCanvas = () => document.createElement('canvas')) {
  signal?.throwIfAborted();
  const page = await pdf.getPage(number);
  let canvas;
  try {
    signal?.throwIfAborted();
    const physical = page.getViewport({ scale: 1 });
    const desired = page.getViewport({ scale: dpi / 72 });
    const size = fitDimensions(desired.width, desired.height);
    const viewport = page.getViewport({ scale: dpi / 72 * Math.min(size.width / desired.width, size.height / desired.height) });
    canvas = makeCanvas();
    canvas.width = size.width; canvas.height = size.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('当前浏览器无法创建 PDF 画布。');
    const render = page.render({ canvasContext: context, viewport, background: '#ffffff' });
    const cancel = () => render.cancel();
    signal?.addEventListener('abort', cancel, { once: true }); onRender(render);
    try { await render.promise; } finally { signal?.removeEventListener('abort', cancel); onRender(null); }
    signal?.throwIfAborted();
    return { blob: await canvasBlob(canvas, type, quality), ...size, pageWidth: physical.width, pageHeight: physical.height, limited: desired.width - size.width > 1 || desired.height - size.height > 1 };
  } finally {
    if (canvas) { canvas.width = 0; canvas.height = 0; }
    page.cleanup();
  }
}
export const PDF_COMPRESSION_PRESETS = Object.freeze({
  small: Object.freeze({ dpi: 96, quality: .55 }),
  balanced: Object.freeze({ dpi: 120, quality: .7 }),
  clear: Object.freeze({ dpi: 150, quality: .85 })
});
export async function compressPdf(pdf, original, { preset = 'balanced', signal, onProgress, onRender } = {}, render = renderPdfPage) {
  if (!Object.hasOwn(PDF_COMPRESSION_PRESETS, preset)) throw new Error('请选择有效的压缩强度。');
  const settings = PDF_COMPRESSION_PRESETS[preset];
  const result = await makeJpegPdf(pdf.numPages, async index => {
    try { return await render(pdf, index + 1, { ...settings, type: 'image/jpeg', signal, onRender }); }
    catch (error) { signal?.throwIfAborted(); throw new Error(`第 ${index + 1} 页：${error.message}`); }
  }, { signal, onProgress });
  signal?.throwIfAborted();
  // Never offer a larger rasterized replacement as a successful compression.
  const unchanged = result.blob.size >= original.size;
  return { ...result, blob: unchanged ? original : result.blob, sourceBytes: original.size, unchanged };
}
