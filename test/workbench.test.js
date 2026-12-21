import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { LIMITS, parsePages, fitDimensions, safeStem, validateImages, detectCompressionInput, compressImage, canvasBlob, crc32, makeZip, makeImagePdf } from '../workbench-core.js';
test('统一压缩按MIME识别，缺失或通用MIME时识别大小写扩展名并校验限制', () => {
  assert.equal(detectCompressionInput([{ name: '无扩展名', type: 'application/pdf', size: 10 }]), 'pdf');
  assert.equal(detectCompressionInput([{ name: '证明.PDF', type: '', size: 10 }]), 'pdf');
  assert.equal(detectCompressionInput([{ name: '证件.JPG', type: '', size: 10 }, { name: '截图.WebP', type: 'application/octet-stream', size: 10 }]), 'image');
  for (const files of [[], [{ name: 'a.pdf', size: 0 }], [{ name: 'a.pdf', size: LIMITS.inputBytes + 1 }], [{ name: 'a.png', size: LIMITS.imageBytes + 1 }], [{ name: 'a.pdf', size: 10 }, { name: 'a.png', size: 10 }], [{ name: 'a.pdf', size: 10 }, { name: 'b.pdf', size: 10 }], [{ name: 'a.gif', type: 'image/gif', size: 10 }], [{ name: '伪装.jpg', type: 'image/gif', size: 10 }]]) {
    assert.throws(() => detectCompressionInput(files));
  }
});

test('工作台页码去重排序、中文逗号、边界与大范围拒绝', () => {
  assert.deepEqual(parsePages('5,1-3，2,10', 10), [1, 2, 3, 5, 10]);
  assert.deepEqual(parsePages('1-200', 1000), Array.from({ length: 200 }, (_, i) => i + 1));
  for (const value of ['', '0', '3-1', '1,', '1.5', '1001', '-1', '1-201', '1-200,205', '1-999999999999999999999999']) {
    assert.throws(() => parsePages(value, 1000));
  }
  assert.throws(() => parsePages('1', 0));
});
test('工作台限制像素与长边，保留比例、不放大小图且拒绝坏尺寸', () => {
  assert.deepEqual(fitDimensions(800, 600, 1920), { width: 800, height: 600 });
  assert.deepEqual(fitDimensions(4000, 3000, 1920), { width: 1920, height: 1440 });
  for (const [width, height] of [[8000, 8000], [30000, 100], [100, 30000], [1, 999999]]) {
    const size = fitDimensions(width, height);
    assert.ok(size.width <= LIMITS.edge && size.height <= LIMITS.edge);
    assert.ok(size.width * size.height <= LIMITS.pixels);
  }
  assert.throws(() => fitDimensions(0, 10)); assert.throws(() => fitDimensions(Infinity, 10));
});
test('工作台文件名移除路径、控制符和空名，保留中文', () => {
  assert.equal(safeStem('简历.pdf'), '简历');
  assert.equal(safeStem('../<简历>\u0000.pdf'), '..__简历__');
  assert.equal(safeStem('.pdf'), '文件');
  assert.ok(safeStem('a'.repeat(200) + '.png').length <= 90);
});
test('图片批次限制格式、数量、单张与总大小', () => {
  const image = { type: 'image/png', size: 1024 };
  validateImages([image]);
  for (const files of [[], Array(31).fill(image), [{ ...image, type: 'image/svg+xml' }], [{ ...image, type: 'image/gif' }], [{ ...image, size: 0 }], [{ ...image, size: LIMITS.imageBytes + 1 }], Array(5).fill({ ...image, size: LIMITS.imageBytes })]) assert.throws(() => validateImages(files));
});
test('图片压缩实际经过尺寸、白底、质量、编码，并释放 bitmap 与画布', async () => {
  const calls = []; let closed = false;
  const bitmap = { width: 4000, height: 2000, close() { closed = true; } };
  const canvas = { getContext() { return { fillRect(...args) { calls.push(['fill', ...args]); }, drawImage(...args) { calls.push(['draw', ...args.slice(1)]); } }; }, toBlob(callback, type, quality) { calls.push(['encode', type, quality]); callback(new Blob(['image'], { type })); } };
  const result = await compressImage({}, { type: 'image/jpeg', quality: .8, maxEdge: 1000 }, { decode: async () => bitmap, makeCanvas: () => canvas });
  assert.equal(result.blob.type, 'image/jpeg'); assert.equal(result.width, 1000); assert.equal(result.height, 500);
  assert.deepEqual(calls, [['fill', 0, 0, 1000, 500], ['draw', 0, 0, 1000, 500], ['encode', 'image/jpeg', .8]]);
  assert.equal(closed, true); assert.equal(canvas.width, 0); assert.equal(canvas.height, 0);
});
test('图片编码失败和超大原图仍释放资源，不静默降级输出格式', async () => {
  await assert.rejects(canvasBlob({ toBlob(cb) { cb(null); } }, 'image/jpeg', .8), /编码失败/);
  await assert.rejects(canvasBlob({ toBlob(cb) { cb(new Blob(['x'], { type: 'image/png' })); } }, 'image/webp', .8), /不支持/);
  let closed = 0;
  await assert.rejects(compressImage({}, { type: 'image/png', maxEdge: 1000 }, { decode: async () => ({ width: 10000, height: 10000, close() { closed++; } }) }), /像素/);
  assert.equal(closed, 1);
});
test('ZIP 文件包含正确 UTF-8 名称、CRC、偏移、目录与原始字节', async () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  const entries = [{ name: '简历_001.png', blob: new Blob(['first']) }, { name: '02_image.jpg', blob: new Blob(['second']) }];
  const progress = [];
  const blob = await makeZip(entries, { onProgress: (...args) => progress.push(args) });
  const data = new Uint8Array(await blob.arrayBuffer()), view = new DataView(data.buffer);
  assert.equal(blob.type, 'application/zip');
  const end = data.length - 22; assert.equal(view.getUint32(end, true), 0x06054b50);
  assert.equal(view.getUint16(end + 10, true), 2);
  let directory = view.getUint32(end + 16, true);
  for (const entry of entries) {
    assert.equal(view.getUint32(directory, true), 0x02014b50);
    assert.equal(view.getUint16(directory + 8, true), 0x800);
    const offset = view.getUint32(directory + 42, true), nameLength = view.getUint16(offset + 26, true), length = view.getUint32(offset + 18, true);
    assert.equal(new TextDecoder().decode(data.slice(offset + 30, offset + 30 + nameLength)), entry.name);
    const bytes = data.slice(offset + 30 + nameLength, offset + 30 + nameLength + length);
    assert.equal(view.getUint32(offset + 14, true), crc32(bytes));
    assert.deepEqual(bytes, new Uint8Array(await entry.blob.arrayBuffer()));
    directory += 46 + view.getUint16(directory + 28, true);
  }
  assert.equal(directory, end); assert.deepEqual(progress, [[1, 2], [2, 2]]);
});
test('ZIP 支持取消，拒绝空结果和超限结果', async () => {
  await assert.rejects(makeZip([]), /数量超限/);
  await assert.rejects(makeZip([{ name: 'x', blob: { size: LIMITS.outputBytes + 1 } }]), /160 MB/);
  const controller = new AbortController(); controller.abort();
  await assert.rejects(makeZip([{ name: 'x', blob: new Blob(['x']) }], { signal: controller.signal }), { name: 'AbortError' });
});
// A locally generated 2×1 RGB JPEG; PDF.js independently checks the document.
const jpeg = new Blob([Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAIDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDDooorgP1M/9k=', 'base64')], { type: 'image/jpeg' });

test('图片PDF可被PDF.js读取，页数、页面尺寸、JPEG原字节与xref偏移正确', async () => {
  const { getDocument, GlobalWorkerOptions } = await import('../vendor/pdfjs/pdf.min.mjs');
  GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
  const files = [{ name: '二.png', type: 'image/png', size: 1 }, { name: '一.webp', type: 'image/webp', size: 2 }];
  for (const [pageSize, expected] of [['a4', [595.28, 841.89]], ['a4-landscape', [841.89, 595.28]], ['image', [1.5, .75]]]) {
    const seen = [], progress = [];
    const result = await makeImagePdf(files, { pageSize, onProgress: (...args) => progress.push(args) }, async (file, options) => {
      seen.push(file.name); assert.equal(options.type, 'image/jpeg'); return { blob: jpeg, width: 2, height: 1 };
    });
    assert.deepEqual(seen, ['二.png', '一.webp']); assert.deepEqual(progress, [[1, 2], [2, 2]]);
    assert.equal(result.pageCount, 2); assert.equal(result.blob.type, 'application/pdf'); assert.equal(result.previewBlob, jpeg);
    const bytes = new Uint8Array(await result.blob.arrayBuffer()), text = Buffer.from(bytes).toString('latin1');
    const xref = Number(text.match(/startxref\n(\d+)/)[1]); assert.equal(text.slice(xref, xref + 4), 'xref');
    const entries = text.slice(xref).split('\n').slice(3, 11);
    entries.forEach((entry, index) => assert.ok(text.slice(Number(entry.slice(0, 10))).startsWith(`${index + 1} 0 obj\n`)));
    assert.ok(Buffer.from(bytes).includes(Buffer.from(await jpeg.arrayBuffer())));
    const task = getDocument({ data: bytes, verbosity: 0 });
    try {
      const pdf = await task.promise; assert.equal(pdf.numPages, 2);
      for (const number of [1, 2]) {
        const page = await pdf.getPage(number); const viewport = page.getViewport({ scale: 1 });
        assert.deepEqual([viewport.width, viewport.height], expected);
        const ops = await page.getOperatorList(); assert.ok(ops.fnArray.length > 0);
        page.cleanup();
      }
    } finally { await task.destroy(); }
  }
});

test('图片PDF限制输入、参数和输出大小，取消后不继续编码且不返回部分文件', async () => {
  const files = [{ name: 'a.png', type: 'image/png', size: 1 }, { name: 'b.png', type: 'image/png', size: 1 }];
  await assert.rejects(makeImagePdf([]), /请选择/);
  await assert.rejects(makeImagePdf(files, { pageSize: 'unknown' }), /参数/);
  await assert.rejects(makeImagePdf(files, { quality: 0 }), /参数/);
  const controller = new AbortController(); let encoded = 0;
  await assert.rejects(makeImagePdf(files, { signal: controller.signal }, async () => { encoded++; controller.abort(); return { blob: jpeg, width: 2, height: 1 }; }), { name: 'AbortError' });
  assert.equal(encoded, 1);
  await assert.rejects(makeImagePdf(files, {}, async file => { throw new Error('解码失败'); }), /a.png：解码失败/);
  const oversized = new Blob(['x'], { type: 'image/jpeg' }); Object.defineProperty(oversized, 'size', { value: LIMITS.outputBytes });
  await assert.rejects(makeImagePdf(files, {}, async () => ({ blob: oversized, width: 2, height: 1 })), /160 MB/);
});
test('本地工作台只加载打包资源，CSP 保留 JavaScript 限制且资源齐全', async () => {
  const [html, ui, pdf, manifest] = await Promise.all(['index.html', 'workbench.js', 'workbench-pdf.js', 'manifest.json'].map(path => readFile(new URL(`../${path}`, import.meta.url), 'utf8')));
  assert.match(html, /data-view-tab="workbench"/); assert.match(html, /id="view-workbench"/);
  assert.match(html, /type="module" src="\.\/workbench.js"/);
  assert.doesNotMatch(ui, /fetch\(|chrome\.storage|localStorage|OfferMessages|XMLHttpRequest/);
  assert.doesNotMatch(pdf, /https?:|eval\(|enableXfa:\s*true/);
  const policy = JSON.parse(manifest).content_security_policy.extension_pages;
  assert.match(policy, /'wasm-unsafe-eval'/); assert.doesNotMatch(policy, /(?:^|\s)'unsafe-eval'|https?:/);
  for (const path of ['vendor/pdfjs/pdf.min.mjs', 'vendor/pdfjs/pdf.worker.min.mjs', 'vendor/pdfjs/LICENSE', 'vendor/pdfjs/cmaps/UniGB-UTF16-H.bcmap', 'vendor/pdfjs/standard_fonts/LiberationSans-Regular.ttf', 'vendor/pdfjs/wasm/openjpeg.wasm', 'vendor/pdfjs/wasm/qcms_bg.wasm']) assert.ok((await readFile(new URL(`../${path}`, import.meta.url))).length > 0);
});
