// Local file helpers shared by the workbench and its regression tests.
export const LIMITS = Object.freeze({ inputBytes: 100 * 1024 ** 2, imageBytes: 25 * 1024 ** 2, files: 30, pages: 200, pixels: 16_000_000, edge: 8192, outputBytes: 160 * 1024 ** 2 });
export function parsePages(text, total) {
  if (!Number.isSafeInteger(total) || total < 1) throw new Error('无法读取 PDF 页数。');
  const pages = new Set();
  const parts = String(text).trim().replaceAll('，', ',').split(',');
  if (!parts[0]) throw new Error('请填写页码，例如 1-3,5。');
  for (const part of parts) {
    const match = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!match) throw new Error('页码格式有误，请使用 1-3,5 这样的格式。');
    const start = Number(match[1]), end = Number(match[2] || match[1]);
    if (start < 1 || end < start || end > total) throw new Error(`页码应在 1–${total} 之间，范围从小到大填写。`);
    if (end - start + 1 > LIMITS.pages) throw new Error(`每次最多转换 ${LIMITS.pages} 页，请分批处理。`);
    for (let page = start; page <= end; page++) {
      pages.add(page);
      if (pages.size > LIMITS.pages) throw new Error(`每次最多转换 ${LIMITS.pages} 页，请分批处理。`);
    }
  }
  return [...pages].sort((a, b) => a - b);
}
export function fitDimensions(width, height, maxEdge = LIMITS.edge) {
  if (![width, height, maxEdge].every(n => Number.isFinite(n) && n > 0)) throw new Error('图片尺寸无效。');
  const scale = Math.min(1, maxEdge / Math.max(width, height), LIMITS.edge / Math.max(width, height), Math.sqrt(LIMITS.pixels / (width * height)));
  return { width: Math.max(1, Math.floor(width * scale)), height: Math.max(1, Math.floor(height * scale)) };
}
export function safeStem(name) {
  return String(name).replace(/\.[^.]+$/, '').replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g, '_').replace(/[. ]+$/g, '').slice(0, 90) || '文件';
}
export function formatBytes(bytes) {
  return bytes < 1024 ? `${bytes} B` : bytes < 1024 ** 2 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}
export function fileType(file) {
  const type = String(file.type || '').toLowerCase();
  if (type && type !== 'application/octet-stream') return type;
  return { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }[String(file.name).split('.').pop().toLowerCase()] || '';
}
export function detectCompressionInput(files) {
  if (!files.length) throw new Error('请选择一个 PDF 或一批 JPG / PNG / WebP 图片。');
  if (files.some(file => fileType(file) === 'application/pdf')) {
    if (files.length !== 1) throw new Error('每次请选择一个 PDF 或一批图片，请将 PDF 与图片分开处理。');
    if (!files[0].size || files[0].size > LIMITS.inputBytes) throw new Error('PDF 文件需大于 0 且不超过 100 MB。');
    return 'pdf';
  }
  validateImages(files);
  return 'image';
}
export function validateImages(files) {
  if (!files.length || files.length > LIMITS.files) throw new Error(`请选择 1–${LIMITS.files} 张图片。`);
  if (files.reduce((n, f) => n + f.size, 0) > LIMITS.inputBytes) throw new Error('一批文件总大小不能超过 100 MB。');
  for (const file of files) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(fileType(file))) throw new Error('仅支持 JPG、PNG 和 WebP 图片。');
    if (!file.size || file.size > LIMITS.imageBytes) throw new Error('单张图片需大于 0 且不超过 25 MB。');
  }
}
export function canvasBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    if (!blob) reject(new Error('图片编码失败，请降低尺寸后重试。'));
    else if (blob.type !== type) reject(new Error('当前浏览器不支持所选输出格式。'));
    else resolve(blob);
  }, type, quality));
}
export async function compressImage(file, { type, quality, maxEdge }, { decode = createImageBitmap, makeCanvas = () => document.createElement('canvas') } = {}) {
  const bitmap = await decode(file);
  let canvas;
  try {
    if (bitmap.width * bitmap.height > 80_000_000) throw new Error('原图超过 8000 万像素，请先缩小后重试。');
    const size = fitDimensions(bitmap.width, bitmap.height, maxEdge);
    canvas = makeCanvas();
    Object.assign(canvas, size);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('当前浏览器无法创建图片画布。');
    if (type === 'image/jpeg') { context.fillStyle = '#fff'; context.fillRect(0, 0, size.width, size.height); }
    context.drawImage(bitmap, 0, 0, size.width, size.height);
    return { blob: await canvasBlob(canvas, type, quality), ...size };
  } finally {
    bitmap.close();
    if (canvas) { canvas.width = 0; canvas.height = 0; }
  }
}
// Embed locally encoded RGB JPEGs in a PDF, one image per page. Byte offsets
// are counted from Blob sizes so binary image data never passes through text.
export async function makeImagePdf(files, { pageSize = 'a4', quality = .9, signal, onProgress = () => {} } = {}, encode = compressImage) {
  validateImages(files);
  if (!['a4', 'a4-landscape', 'image'].includes(pageSize) || !Number.isFinite(quality) || quality < .1 || quality > 1) throw new Error('PDF 参数无效。');
  return makeJpegPdf(files.length, async index => {
    const file = files[index];
    let image;
    try { image = await encode(file, { type: 'image/jpeg', quality, maxEdge: LIMITS.edge }); }
    catch (error) { signal?.throwIfAborted(); throw new Error(`${file.name}：${error.message}`); }
    const [pageWidth, pageHeight] = pageSize === 'image' ? [image.width * .75, image.height * .75] : pageSize === 'a4-landscape' ? [841.89, 595.28] : [595.28, 841.89];
    return { ...image, pageWidth, pageHeight, margin: pageSize === 'image' ? 0 : 24 };
  }, { signal, onProgress });
}
// The page provider lets PDF compression render and release one page at a time.
export async function makeJpegPdf(pageCount, getImage, { signal, onProgress = () => {} } = {}) {
  if (!Number.isSafeInteger(pageCount) || pageCount < 1 || pageCount > LIMITS.pages) throw new Error(`PDF 需为 1–${LIMITS.pages} 页，请先拆分较长文件。`);
  const parts = [], offsets = [0];
  let length = 0, previewBlob, limited = false;
  function append(part) {
    const blob = part instanceof Blob ? part : new Blob([part]);
    if (length + blob.size > LIMITS.outputBytes) throw new Error('PDF 超过 160 MB，请拆分文件或降低质量后重试。');
    parts.push(blob); length += blob.size;
  }
  function object(id, body) { offsets[id] = length; append(`${id} 0 obj\n${body}\nendobj\n`); }
  append('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, `<< /Type /Pages /Count ${pageCount} /Kids [${Array.from({ length: pageCount }, (_, i) => `${3 + i * 3} 0 R`).join(' ')}] >>`);
  for (let index = 0; index < pageCount; index++) {
    signal?.throwIfAborted();
    const image = await getImage(index);
    signal?.throwIfAborted();
    const { width, height, blob, pageWidth, pageHeight, margin = 0 } = image;
    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1 || blob.type !== 'image/jpeg') throw new Error('图片编码结果无效。');
    if (![pageWidth, pageHeight, margin].every(Number.isFinite) || margin < 0 || pageWidth <= margin * 2 || pageHeight <= margin * 2) throw new Error('PDF 页面尺寸无效。');
    limited ||= Boolean(image.limited);
    if (!index) previewBlob = blob;
    const scale = Math.min((pageWidth - margin * 2) / width, (pageHeight - margin * 2) / height);
    const w = width * scale, h = height * scale, x = (pageWidth - w) / 2, y = (pageHeight - h) / 2;
    const number = n => Number(n.toFixed(4));
    const id = 3 + index * 3;
    object(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /XObject << /Image ${id + 1} 0 R >> >> /Contents ${id + 2} 0 R >>`);
    offsets[id + 1] = length;
    append(`${id + 1} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${blob.size} >>\nstream\n`);
    append(blob); append('\nendstream\nendobj\n');
    const content = `q\n${[w, 0, 0, h, x, y].map(number).join(' ')} cm\n/Image Do\nQ\n`;
    object(id + 2, `<< /Length ${content.length} >>\nstream\n${content}endstream`);
    onProgress(index + 1, pageCount);
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  signal?.throwIfAborted();
  const xref = length, count = pageCount * 3 + 3;
  append(`xref\n0 ${count}\n0000000000 65535 f \n${offsets.slice(1).map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return { blob: new Blob(parts, { type: 'application/pdf' }), previewBlob, pageCount, limited };
}
const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
  for (let j = 0; j < 8; j++) i = i & 1 ? 0xedb88320 ^ (i >>> 1) : i >>> 1;
  return i >>> 0;
});
export function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
// Store already encoded images directly: a standard UTF-8 ZIP, no remote service.
export async function makeZip(entries, { signal, onProgress = () => {} } = {}) {
  if (!entries.length || entries.length > LIMITS.pages) throw new Error('没有可打包的结果或数量超限。');
  if (entries.reduce((sum, e) => sum + e.blob.size, 0) > LIMITS.outputBytes) throw new Error('结果超过 160 MB，请分批下载。');
  const local = [], central = [];
  let offset = 0, directoryBytes = 0;
  for (const [index, entry] of entries.entries()) {
    signal?.throwIfAborted();
    const data = new Uint8Array(await entry.blob.arrayBuffer());
    signal?.throwIfAborted();
    const name = new TextEncoder().encode(entry.name.replace(/[\\/]/g, '_'));
    const crc = crc32(data);
    const header = new Uint8Array(30 + name.length), h = new DataView(header.buffer);
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true);
    h.setUint16(12, 0x21, true); h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true); header.set(name, 30);
    const record = new Uint8Array(46 + name.length), c = new DataView(record.buffer);
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x800, true); c.setUint16(14, 0x21, true);
    c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, offset, true); record.set(name, 46);
    local.push(header, entry.blob); central.push(record);
    offset += header.length + data.length; directoryBytes += record.length;
    onProgress(index + 1, entries.length);
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  signal?.throwIfAborted();
  const end = new Uint8Array(22), e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, entries.length, true); e.setUint16(10, entries.length, true); e.setUint32(12, directoryBytes, true); e.setUint32(16, offset, true);
  return new Blob([...local, ...central, end], { type: 'application/zip' });
}
