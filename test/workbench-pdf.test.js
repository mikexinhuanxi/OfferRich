import test from 'node:test';
import assert from 'node:assert/strict';
import { getDocument, GlobalWorkerOptions } from '../vendor/pdfjs/pdf.min.mjs';
import { compressPdf, renderPdfPage, PDF_COMPRESSION_PRESETS } from '../workbench-pdf.js';
GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;

const image = (pageWidth = 600, pageHeight = 800) => ({ blob: new Blob(['encoded JPEG'], { type: 'image/jpeg' }), width: 60, height: 80, pageWidth, pageHeight });

test('PDF压缩逐页使用强度参数并保留混合页面显示尺寸，输出可被独立解析', async () => {
  const seen = [], progress = [], original = new Blob(['original'.repeat(1000)], { type: 'application/pdf' });
  const result = await compressPdf({ numPages: 2 }, original, { preset: 'small', onProgress: (...args) => progress.push(args) }, async (pdf, number, options) => {
    seen.push([number, options.dpi, options.quality, options.type]);
    return number === 1 ? image(800, 600) : { ...image(300, 900), limited: true };
  });
  assert.deepEqual(seen, [[1, 96, .55, 'image/jpeg'], [2, 96, .55, 'image/jpeg']]);
  assert.deepEqual(progress, [[1, 2], [2, 2]]); assert.equal(result.unchanged, false);
  assert.equal(result.sourceBytes, original.size); assert.equal(result.limited, true); assert.equal(result.pageCount, 2);
  const task = getDocument({ data: new Uint8Array(await result.blob.arrayBuffer()), verbosity: 0 });
  try {
    const pdf = await task.promise; assert.equal(pdf.numPages, 2);
    assert.deepEqual((await pdf.getPage(1)).view, [0, 0, 800, 600]);
    assert.deepEqual((await pdf.getPage(2)).view, [0, 0, 300, 900]);
  } finally { await task.destroy(); }
});

test('PDF压缩未缩小时逐字节保留原文件，其他强度对应清晰度与质量', async () => {
  const original = new Blob(['tiny PDF'], { type: 'application/pdf' });
  for (const preset of ['balanced', 'clear']) {
    const result = await compressPdf({ numPages: 1 }, original, { preset }, async (pdf, number, options) => {
      assert.equal(options.dpi, PDF_COMPRESSION_PRESETS[preset].dpi); assert.equal(options.quality, PDF_COMPRESSION_PRESETS[preset].quality);
      return image();
    });
    assert.equal(result.unchanged, true); assert.equal(result.blob, original);
    assert.equal(await result.blob.text(), 'tiny PDF');
  }
});

test('PDF压缩超页数先拒绝，坏页和取消不返回缺页结果，限制输出体积', async () => {
  const original = new Blob(['PDF']); let rendered = 0;
  const render = async () => { rendered++; return image(); };
  await assert.rejects(compressPdf({ numPages: 201 }, original, {}, render), /200 页/);
  await assert.rejects(compressPdf({ numPages: 0 }, original, {}, render), /200 页/);
  await assert.rejects(compressPdf({ numPages: 1 }, original, { preset: 'invalid' }, render), /强度/); assert.equal(rendered, 0);
  await assert.rejects(compressPdf({ numPages: 2 }, original, {}, async (pdf, number) => { if (number === 2) throw new Error('损坏'); return image(); }), /第 2 页：损坏/);
  const controller = new AbortController();
  await assert.rejects(compressPdf({ numPages: 2 }, original, { signal: controller.signal }, async () => { rendered++; controller.abort(); return image(); }), { name: 'AbortError' });
  assert.equal(rendered, 1);
  const huge = image(); Object.defineProperty(huge.blob, 'size', { value: 160 * 1024 ** 2 });
  await assert.rejects(compressPdf({ numPages: 1 }, original, {}, async () => huge), /160 MB/);
  await assert.rejects(compressPdf({ numPages: 1 }, original, {}, async () => image(Infinity, 1)), /页面尺寸/);
});

test('PDF渲染返回旋转后的物理尺寸，限制像素并在完成、失败与取消时释放画布和页面', async () => {
  let cleaned = 0, cancelled = 0; const calls = [], tasks = [];
  const controller = new AbortController();
  const page = {
    getViewport({ scale }) { return { width: 9000 * scale, height: 3000 * scale }; },
    render(options) { calls.push(options); return { promise: Promise.resolve(), cancel() { cancelled++; } }; },
    cleanup() { cleaned++; }
  };
  const canvas = { getContext() { return {}; }, toBlob(callback, type, quality) { assert.equal(type, 'image/jpeg'); assert.equal(quality, .7); callback(new Blob(['JPEG'], { type })); } };
  const result = await renderPdfPage({ async getPage() { return page; } }, 1, { dpi: 120, type: 'image/jpeg', quality: .7, signal: controller.signal, onRender: task => tasks.push(task) }, () => canvas);
  assert.deepEqual([result.pageWidth, result.pageHeight], [9000, 3000]);
  assert.ok(result.width <= 8192 && result.width * result.height <= 16_000_000); assert.equal(result.limited, true);
  assert.equal(calls[0].background, '#ffffff'); assert.equal(tasks.at(-1), null);
  assert.equal(canvas.width, 0); assert.equal(canvas.height, 0); assert.equal(cleaned, 1);
  const failedCanvas = { getContext() { return null; } };
  await assert.rejects(renderPdfPage({ async getPage() { return page; } }, 1, { dpi: 120 }, () => failedCanvas), /画布/);
  assert.equal(failedCanvas.width, 0); assert.equal(cleaned, 2);
  let rejectRender;
  page.render = () => ({ promise: new Promise((resolve, reject) => { rejectRender = reject; }), cancel() { cancelled++; rejectRender(new Error('cancelled')); } });
  const running = renderPdfPage({ async getPage() { return page; } }, 1, { dpi: 120, signal: controller.signal }, () => canvas);
  await new Promise(resolve => setTimeout(resolve, 0)); controller.abort();
  await assert.rejects(running, /cancelled/); assert.equal(cancelled, 1); assert.equal(cleaned, 3); assert.equal(canvas.width, 0);
});
