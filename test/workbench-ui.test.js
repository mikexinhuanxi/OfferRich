import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import * as core from '../workbench-core.js';
import '../workbench-word-core.js';
const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const source = (await readFile(new URL('../workbench.js', import.meta.url), 'utf8')).replace(/^import[^\n]+\n/, '').replaceAll("await import('./workbench-pdf.js')", 'await loadPdfModule()').replaceAll("await import('./workbench-word.js')", 'await loadWordModule()');
class Element {
  constructor() { this.children = []; this.events = {}; this.dataset = {}; this.attributes = {}; this.classList = { toggle() {}, add() {}, remove() {} }; this.value = ''; }
  addEventListener(name, listener) { this.events[name] = listener; }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
  setAttribute(name, value) { this.attributes[name] = value; }
  removeAttribute(name) { delete this.attributes[name]; delete this[name]; }
  querySelectorAll() { return this.children.flatMap(row => row.children.filter(child => 'preview' in child.dataset)); }
  querySelector() { return this.children.find(child => !child.disabled && child.type === 'button'); }
  focus() { this.focused = true; }
  showModal() { this.open = true; }
  close() { this.open = false; this.events.close(); }
  click() {} remove() {}
}
function harness(compressImage = async () => ({ blob: new Blob(['result'], { type: 'image/jpeg' }), width: 80, height: 60 }), pdfModule = {}, wordModule = {}) {
  const elements = Object.fromEntries([...html.matchAll(/<[^>]*\bid="(wb-[^"]+)"[^>]*>/g)].map(match => [match[1], Object.assign(new Element(), { hidden: /\shidden(?:\s|>)/.test(match[0]) })]));
  elements['view-workbench'] = new Element();
  for (const [id, value] of Object.entries({ 'image-format': 'image/jpeg', quality: '80', 'max-edge': '8192', 'pdf-format': 'image/jpeg', dpi: '150', 'pdf-page-size': 'a4', 'pdf-image-quality': '0.9', 'pdf-compression': 'balanced' })) elements[`wb-${id}`].value = value;
  const tools = ['pdf', 'compress', 'image-pdf', 'word-pdf'].map(tool => Object.assign(new Element(), { dataset: { wbTool: tool } }));
  let liveUrls = 0, nextUrl = 0;
  const context = vm.createContext({ ...core, OfferWordCore: globalThis.OfferWordCore, loadWordModule: async () => wordModule, loadPdfModule: async () => pdfModule, compressImage, makeImagePdf: (files, options) => core.makeImagePdf(files, options, compressImage), document: { getElementById: id => elements[id], querySelectorAll: () => tools, createElement: () => new Element(), body: new Element() }, window: new Element(), AbortController,
    URL: { createObjectURL() { liveUrls++; return `blob:${++nextUrl}`; }, revokeObjectURL() { liveUrls--; } },
    setTimeout(fn, ms) { return ms >= 60000 ? (fn(), 0) : setTimeout(fn, ms); } });
  vm.runInContext(source, context);
  return { elements, tools, context, liveUrls: () => liveUrls, get: name => elements[`wb-${name}`], run: code => vm.runInContext(code, context) };
}
function image(name = '简历.png') { const file = new Blob(['original'], { type: 'image/png' }); file.name = name; return file; }
function submit(h) { return h.get('form').events.submit({ preventDefault() {} }); }

test('放大预览跟随结果、键盘切换和缩放，首尾保留焦点，清空释放预览地址', async () => {
  const h = harness(), { get, context } = h;
  h.tools[1].events.click();
  get('enlarge').events.click();
  assert.ok(!get('viewer').open);
  context.setFiles([image('a.png'), image('b.png')]); await submit(h);
  get('enlarge').events.click();
  assert.equal(get('viewer').open, true);
  assert.equal(get('counter').textContent, '1 / 2');
  assert.equal(get('full-image').src, get('output').src);
  assert.equal(h.liveUrls(), 2);
  get('zoom').events.click();
  assert.equal(get('viewport').dataset.zoom, 'actual');
  assert.equal(get('zoom').textContent, '适应宽度');
  context.document.activeElement = get('next');
  get('next').events.click();
  assert.equal(get('prev').focused, true);
  assert.equal(get('next').disabled, true);
  assert.equal(get('counter').textContent, '2 / 2');
  assert.equal(get('viewer-title').textContent, get('preview-label').textContent);
  assert.match(get('viewer-title').textContent, /b_处理后/);
  assert.equal(h.liveUrls(), 2);
  const left = target => get('viewer').events.keydown({ key: 'ArrowLeft', target, preventDefault() {} });
  Object.assign(get('viewport'), { clientWidth: 300, scrollWidth: 550 });
  left(get('viewport'));
  assert.equal(get('counter').textContent, '2 / 2');
  left(get('prev'));
  assert.equal(get('counter').textContent, '1 / 2');
  let returned = false;
  context.document.activeElement = get('enlarge');
  get('enlarge').scrollIntoView = options => { returned = options.block === 'nearest'; };
  get('viewer').close();
  assert.equal(returned, true);
  assert.equal(get('full-image').src, undefined);
  get('enlarge').events.click();
  assert.equal(get('viewport').dataset.zoom, 'fit');
  get('clear').events.click();
  assert.equal(get('viewer').open, false);
  assert.equal(get('preview-info').textContent, '');
  assert.equal(h.liveUrls(), 0);
});

test('只有操作区可见且反馈越过窗口下沿才补滚，不影响其他页面', () => {
  const { context, get } = harness();
  context.window.innerHeight = 768;
  let rect = { top: 724, bottom: 764, height: 40 }, bottom = 817, count = 0;
  get('start').getBoundingClientRect = () => rect;
  get('status').getBoundingClientRect = () => ({ bottom });
  get('status').scrollIntoView = options => { count++; assert.equal(options.block, 'nearest'); };
  context.revealStatus();
  assert.equal(count, 1);
  bottom = 700; context.revealStatus();
  bottom = 900; rect = { height: 0 }; context.revealStatus();
  rect = { top: 790, bottom: 830, height: 40 }; context.revealStatus();
  assert.equal(count, 1);
});

test('工作台卡片进入、返回重进保留结果、预览及清空释放URL', async () => {
  const h = harness();
  assert.equal(h.get('home').hidden, false); assert.equal(h.get('detail').hidden, true);
  h.tools[1].events.click();
  assert.equal(h.get('home').hidden, true); assert.equal(h.get('detail').hidden, false);
  assert.equal(h.get('detail-title').textContent, '文件压缩'); assert.equal(h.get('detail-title').focused, true);
  h.context.setFiles([image(), image('<test>.png')]);
  await submit(h);
  assert.equal(h.run('results.length'), 2); assert.equal(h.get('settings').disabled, false); assert.equal(h.get('zip').disabled, false);
  assert.equal(h.liveUrls(), 2); h.context.selectResult(1); assert.equal(h.liveUrls(), 2);
  assert.match(h.get('preview-label').textContent, /_test_/);
  assert.match(h.get('status').textContent, /处理完成/);
  h.get('back').events.click(); assert.equal(h.get('detail').hidden, true); assert.equal(h.get('home').hidden, false); assert.equal(h.tools[1].focused, true);
  h.tools[1].events.click(); assert.equal(h.run('results.length'), 2); assert.equal(h.liveUrls(), 2);
  h.get('clear').events.click(); assert.equal(h.run('results.length'), 0); assert.equal(h.liveUrls(), 0); assert.equal(h.get('zip').disabled, true);
});
test('工作台处理时返回可重进当前工具，取消不追加迟到结果且可重试', async () => {
  let complete;
  const h = harness(() => new Promise(resolve => { complete = resolve; }));
  h.tools[1].events.click(); h.context.setFiles([image()]); const running = submit(h);
  assert.equal(h.get('settings').disabled, true); assert.equal(h.get('cancel').hidden, false);
  h.get('back').events.click(); assert.equal(h.get('home').hidden, false);
  assert.equal(h.tools[0].disabled, true); assert.equal(h.tools[1].disabled, false);
  h.tools[0].events.click(); assert.equal(h.get('detail').hidden, true); assert.equal(h.run('tool'), 'compress');
  h.tools[1].events.click(); assert.equal(h.get('detail').hidden, false); assert.equal(h.run('files.length'), 1);
  h.get('cancel').events.click(); complete({ blob: new Blob(['late'], { type: 'image/jpeg' }), width: 10, height: 10 }); await running;
  assert.equal(h.run('results.length'), 0); assert.match(h.get('status').textContent, /已取消/);
  assert.equal(h.get('cancel').disabled, false); assert.equal(h.get('settings').disabled, false);
  const next = submit(h); complete({ blob: new Blob(['retry'], { type: 'image/jpeg' }), width: 10, height: 10 }); await next;
  assert.equal(h.run('results.length'), 1); assert.match(h.get('status').textContent, /处理完成/);
});
test('工作台单图失败继续批次，PNG禁用质量，切换工具清除文件与结果', async () => {
  const h = harness(async file => { if (file.name === 'bad.png') throw new Error('bad input'); return { blob: new Blob(['ok'], { type: 'image/png' }), width: 1, height: 1 }; });
  h.tools[1].events.click(); h.get('image-format').value = 'image/png'; h.get('image-format').events.change();
  assert.equal(h.get('quality').disabled, true);
  h.context.setFiles([image('bad.png'), image('good.png')]); await submit(h);
  assert.equal(h.get('errors').children.length, 1); assert.equal(h.run('results.length'), 1); assert.match(h.get('status').textContent, /1 个失败/);
  h.get('back').events.click(); h.tools[0].events.click(); assert.equal(h.run('files.length'), 0); assert.equal(h.run('results.length'), 0); assert.equal(h.liveUrls(), 0);
  assert.equal(h.get('image-options').hidden, true); assert.equal(h.get('files').multiple, false);
});

test('图片转PDF按调整顺序合并，移除与重选清理结果，返回保留任务', async () => {
  const encoded = [];
  const h = harness(async (file, options) => { encoded.push([file.name, options]); return { blob: new Blob([file.name], { type: 'image/jpeg' }), width: 80, height: 60 }; });
  h.tools[2].events.click();
  assert.equal(h.get('detail-title').textContent, '图片转 PDF');
  assert.equal(h.get('files').multiple, true); assert.equal(h.get('zip').hidden, true);
  assert.equal(h.get('pdf-options').hidden, true); assert.equal(h.get('image-options').hidden, true); assert.equal(h.get('image-pdf-options').hidden, false);
  h.context.setFiles([image('first.png'), image('second.png'), image('third.png')]);
  assert.equal(h.get('image-order').children[0].children[1].disabled, true);
  h.get('image-order').children[1].children[1].events.click();
  h.get('image-order').children[2].children[3].events.click();
  await submit(h);
  assert.deepEqual(encoded.map(item => item[0]), ['second.png', 'first.png']);
  assert.ok(encoded.every(([, options]) => options.type === 'image/jpeg' && options.quality === .9));
  assert.equal(h.run('results.length'), 1); assert.equal(h.run('results[0].blob.type'), 'application/pdf');
  assert.equal(h.run('results[0].pageCount'), 2); assert.equal(h.run('results[0].name'), 'second_合并.pdf');
  assert.match(h.get('preview-label').textContent, /第 1 页图片预览/); assert.match(h.get('preview-info').textContent, /2 页/); assert.equal(h.liveUrls(), 1);
  h.get('back').events.click(); h.tools[2].events.click(); assert.equal(h.run('results.length'), 1);
  h.get('image-order').children[0].children[2].events.click();
  assert.equal(h.run('results.length'), 0); assert.equal(h.liveUrls(), 0);
  h.context.setFiles([image('replacement.png')]); assert.equal(h.get('image-order').children.length, 1);
  h.get('image-order').children[0].children[3].events.click(); assert.equal(h.run('files.length'), 0);
  await submit(h); assert.match(h.get('status').textContent, /请先选择/);
  h.context.setFiles([image()]); h.get('clear').events.click(); assert.equal(h.get('image-order').children.length, 0);
  h.get('back').events.click(); h.tools[0].events.click(); assert.equal(h.get('zip').hidden, false);
});

test('图片转PDF取消与损坏图片不产生缺页PDF，支持重试', async () => {
  let complete;
  const h = harness(() => new Promise(resolve => { complete = resolve; }));
  h.tools[2].events.click(); h.context.setFiles([image()]);
  const running = submit(h); assert.equal(h.get('settings').disabled, true);
  h.get('cancel').events.click(); complete({ blob: new Blob(['late'], { type: 'image/jpeg' }), width: 1, height: 1 }); await running;
  assert.equal(h.run('results.length'), 0); assert.equal(h.liveUrls(), 0); assert.match(h.get('status').textContent, /已取消，未生成 PDF/);
  const retry = submit(h); complete({ blob: new Blob(['retry'], { type: 'image/jpeg' }), width: 1, height: 1 }); await retry;
  assert.equal(h.run('results.length'), 1);
  const bad = harness(async file => { if (file.name === 'bad.png') throw new Error('图片损坏'); return { blob: new Blob(['ok'], { type: 'image/jpeg' }), width: 1, height: 1 }; });
  bad.tools[2].events.click(); bad.context.setFiles([image(), image('bad.png')]); await submit(bad);
  assert.equal(bad.run('results.length'), 0); assert.match(bad.get('status').textContent, /bad.png.*图片损坏.*未生成 PDF/);
  assert.equal(bad.get('settings').disabled, false);
});

function pdfFile() { const file = new Blob(['original PDF data'], { type: 'application/pdf' }); file.name = '证明.pdf'; return file; }
test('统一压缩自动识别重选类型，更新参数、密码与下载入口，清空后等待识别', async () => {
  const h = harness(); h.tools[1].events.click();
  assert.match(h.get('files').accept, /application\/pdf/); assert.match(h.get('files').accept, /image\/webp/);
  assert.equal(h.get('image-options').hidden, true); assert.equal(h.get('pdf-compress-options').hidden, true);
  h.context.setFiles([image()]); await submit(h);
  assert.equal(h.get('image-options').hidden, false); assert.equal(h.get('zip').hidden, false); assert.equal(h.liveUrls(), 2);
  const pdf = pdfFile(); pdf.name = '材料.PDF';
  h.context.setFiles([pdf]);
  assert.equal(h.run('compressionType'), 'pdf'); assert.equal(h.get('image-options').hidden, true);
  assert.equal(h.get('pdf-compress-options').hidden, false); assert.equal(h.get('pdf-password-options').hidden, false);
  assert.equal(h.get('zip').hidden, true); assert.equal(h.liveUrls(), 0); assert.equal(h.run('results.length'), 0);
  assert.match(h.get('file-info').textContent, /已识别：PDF/);
  h.get('password').value = 'temporary'; h.context.setFiles([image()]);
  assert.equal(h.run('compressionType'), 'image'); assert.equal(h.get('password').value, '');
  assert.equal(h.get('pdf-password-options').hidden, true); assert.equal(h.get('pdf-compress-options').hidden, true);
  assert.equal(h.get('image-options').hidden, false); assert.equal(h.get('zip').hidden, false);
  h.get('clear').events.click();
  assert.equal(h.run('compressionType'), null); assert.equal(h.get('image-options').hidden, true); assert.equal(h.get('zip').hidden, true);
  assert.equal(h.run('files.length'), 0); assert.equal(h.get('files').multiple, true);
});
test('统一压缩拒绝混选、多个PDF和不支持文件，保留当前有效任务与结果', async () => {
  const h = harness(); h.tools[1].events.click(); h.context.setFiles([image()]); await submit(h);
  for (const invalid of [[pdfFile(), image()], [pdfFile(), pdfFile()], [Object.assign(new Blob(['bad'], { type: 'image/gif' }), { name: 'bad.gif' })]]) {
    h.context.setFiles(invalid);
    assert.equal(h.run('compressionType'), 'image'); assert.equal(h.run('files.length'), 1);
    assert.equal(h.run('results.length'), 1); assert.equal(h.liveUrls(), 2);
    assert.match(h.get('status').textContent, /分开处理|仅支持/);
    assert.equal(h.get('image-options').hidden, false);
  }
});
test('工作台提供一个压缩卡片与包含Word转PDF的三个格式转换工具', () => {
  const entries = [...html.matchAll(/data-wb-tool="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(entries, ['compress', 'pdf', 'image-pdf', 'word-pdf']);
  assert.match(html, /id="wb-compress-group-title">文件压缩/);
  assert.match(html, /id="wb-convert-group-title">格式转换/);
});

function word(name = '简历.docx') { return Object.assign(new Blob(['DOCX']), { name }); }
test('Word预览保持本地任务，导出只请求打印，重选和切换释放隔离预览', async () => {
  let disposed = 0, printed = 0, received;
  const h = harness(undefined, {}, { async previewWord(file, container, options) { received = [file.name, options.name]; return { dispose() { disposed++; }, print() { printed++; } }; } });
  h.tools[3].events.click();
  assert.equal(h.get('detail-title').textContent, 'Word 转 PDF');
  assert.equal(h.get('files').multiple, false); assert.match(h.get('files').accept, /\.docx/);
  assert.equal(h.get('word-options').hidden, false); assert.equal(h.get('pdf-options').hidden, true);
  assert.equal(h.get('image-options').hidden, true); assert.equal(h.get('zip').hidden, true);
  assert.equal(h.get('start').textContent, '生成预览'); assert.equal(h.get('word-print').disabled, true);
  h.context.setFiles([word()]); await submit(h);
  assert.deepEqual(received, ['简历.docx', '简历']); assert.equal(h.get('word-print').disabled, false);
  assert.equal(h.get('word-preview').hidden, false); assert.equal(h.run('results.length'), 0);
  h.get('word-print').events.click(); h.get('word-print').events.click(); assert.equal(printed, 2);
  assert.match(h.get('status').textContent, /请求打开打印窗口.*另存为 PDF/);
  h.get('back').events.click(); h.tools[3].events.click(); assert.equal(disposed, 0);
  for (const input of [[word('旧版.doc')], [word('宏.docm')], [word(), word()]]) {
    h.context.setFiles(input); assert.equal(h.get('word-print').disabled, false); assert.equal(disposed, 0);
  }
  h.context.setFiles([word('替换.docx')]); assert.equal(disposed, 1); assert.equal(h.get('word-print').disabled, true);
  await submit(h); h.get('clear').events.click(); assert.equal(disposed, 2); assert.equal(h.get('word-preview').hidden, true);
  h.context.setFiles([word()]); await submit(h); h.get('back').events.click(); h.tools[0].events.click(); assert.equal(disposed, 3);
  assert.equal(h.get('word-options').hidden, true); assert.equal(h.get('word-print').hidden, true);
});
test('Word处理取消不接收迟到预览，失败可重试，页面关闭释放内容', async () => {
  let finish, disposed = 0;
  const h = harness(undefined, {}, { previewWord() { return new Promise(resolve => { finish = resolve; }); } });
  h.tools[3].events.click(); h.context.setFiles([word()]); const running = submit(h);
  await new Promise(resolve => setTimeout(resolve, 0));
  h.get('back').events.click(); h.tools[0].events.click(); assert.equal(h.run('tool'), 'word-pdf'); h.tools[3].events.click();
  h.get('cancel').events.click(); finish({ dispose() { disposed++; }, print() {} }); await running;
  assert.equal(disposed, 1); assert.equal(h.get('word-print').disabled, true); assert.match(h.get('status').textContent, /已取消/);
  const retry = submit(h); await new Promise(resolve => setTimeout(resolve, 0));
  finish({ dispose() { disposed++; }, print() {} }); await retry;
  h.context.window.events.pagehide(); assert.equal(disposed, 2);
  const bad = harness(undefined, {}, { async previewWord() { throw new Error('文档损坏'); } });
  bad.tools[3].events.click(); bad.context.setFiles([word()]); await submit(bad);
  assert.match(bad.get('status').textContent, /处理失败.*文档损坏/); assert.equal(bad.get('word-print').disabled, true); assert.equal(bad.get('settings').disabled, false);
});
test('PDF压缩入口校验PDF、传递密码和强度、显示大小对比并清理加载任务', async () => {
  const original = pdfFile(); let destroyed = 0, received;
  const h = harness(undefined, {
    openPdf(data, password) { received = [data.length, password]; return { promise: Promise.resolve({ numPages: 2 }), async destroy() { destroyed++; } }; },
    async compressPdf(pdf, file, options) {
      assert.equal(file, original); assert.equal(options.preset, 'small'); assert.equal(pdf.numPages, 2);
      options.onProgress(2, 2);
      return { blob: new Blob(['small'], { type: 'application/pdf' }), previewBlob: new Blob(['first image']), pageCount: 2, sourceBytes: original.size };
    }
  });
  h.tools[1].events.click();
  assert.equal(h.get('detail-title').textContent, '文件压缩'); assert.equal(h.get('start').textContent, '开始压缩');
  assert.equal(h.get('files').multiple, true); assert.equal(h.get('zip').hidden, true);
  assert.equal(h.get('pdf-compress-options').hidden, true); assert.equal(h.get('pdf-password-options').hidden, true);
  assert.equal(h.get('pdf-options').hidden, true); assert.equal(h.get('image-pdf-options').hidden, true);
  h.context.setFiles([image(), original]); assert.equal(h.run('files.length'), 0); assert.match(h.get('status').textContent, /分开处理/);
  h.context.setFiles([original]);
  assert.equal(h.get('pdf-compress-options').hidden, false); assert.equal(h.get('pdf-password-options').hidden, false); h.get('password').value = 'test-password'; h.get('pdf-compression').value = 'small';
  await submit(h);
  assert.deepEqual(received, [original.size, 'test-password']); assert.equal(destroyed, 1); assert.equal(h.get('password').value, '');
  assert.equal(h.run('results[0].name'), '证明_压缩.pdf'); assert.equal(h.run('results[0].blob.type'), 'application/pdf');
  assert.match(h.get('preview-info').textContent, /减少.*图片化 PDF/); assert.equal(h.get('original-wrap').hidden, true);
  assert.equal(h.get('progress').value, 2); assert.equal(h.liveUrls(), 1);
  h.get('back').events.click(); h.tools[1].events.click(); assert.equal(h.run('results.length'), 1);
  h.get('clear').events.click(); assert.equal(h.liveUrls(), 0);
});

test('PDF压缩未缩小时保留原文件且明确告知，密码错误可重试', async () => {
  const original = pdfFile(); let locked = true, destroyed = 0;
  const h = harness(undefined, {
    openPdf() { return { promise: locked ? Promise.reject(Object.assign(new Error('wrong password'), { name: 'PasswordException' })) : Promise.resolve({ numPages: 1 }), async destroy() { destroyed++; } }; },
    async compressPdf() { return { blob: original, previewBlob: new Blob(['attempt']), pageCount: 1, sourceBytes: original.size, unchanged: true }; }
  });
  h.tools[1].events.click(); h.context.setFiles([original]); h.get('password').value = 'wrong'; await submit(h);
  assert.match(h.get('status').textContent, /密码/); assert.equal(h.get('password').value, ''); assert.equal(h.run('results.length'), 0);
  locked = false; await submit(h);
  assert.equal(h.run('results[0].blob'), original); assert.equal(h.run('results[0].name'), original.name);
  assert.match(h.get('status').textContent, /未能缩小.*保留原文件/); assert.match(h.get('preview-info').textContent, /下载保留原文件/);
  assert.equal(destroyed, 2); assert.equal(h.get('settings').disabled, false);
});

test('PDF压缩取消当前渲染且不接受迟到结果，失败不产生部分PDF', async () => {
  let finish, cancelled = 0, destroyed = 0;
  const h = harness(undefined, {
    openPdf() { return { promise: Promise.resolve({ numPages: 1 }), async destroy() { destroyed++; } }; },
    compressPdf(pdf, file, options) { options.onRender({ cancel() { cancelled++; } }); return new Promise(resolve => { finish = resolve; }); }
  });
  h.tools[1].events.click(); h.context.setFiles([pdfFile()]); const running = submit(h);
  await new Promise(resolve => setTimeout(resolve, 0));
  h.get('back').events.click(); assert.equal(h.tools[0].disabled, true); h.tools[0].events.click(); assert.equal(h.run('tool'), 'compress');
  h.tools[1].events.click(); h.get('cancel').events.click(); assert.equal(cancelled, 1);
  finish({ blob: new Blob(['late']), previewBlob: new Blob(['image']), pageCount: 1 }); await running;
  assert.equal(h.run('results.length'), 0); assert.match(h.get('status').textContent, /已取消，未生成 PDF/); assert.ok(destroyed > 0);
  const bad = harness(undefined, { openPdf() { return { promise: Promise.resolve({ numPages: 2 }), async destroy() {} }; }, async compressPdf() { throw new Error('第 2 页：渲染失败'); } });
  bad.tools[1].events.click(); bad.context.setFiles([pdfFile()]); await submit(bad);
  assert.match(bad.get('status').textContent, /第 2 页.*未生成 PDF/); assert.equal(bad.run('results.length'), 0); assert.equal(bad.get('settings').disabled, false);
});

test('工作台从文件就绪到处理中、完成和清空，首页不展示文件名，下载提示与处理结果分开', async () => {
  let finish;
  const h = harness(() => new Promise(resolve => { finish = resolve; }));
  h.tools[1].events.click();
  assert.equal(h.get('task').hidden, true);
  assert.equal(h.get('progress').hidden, true);
  h.context.setFiles([image('不可出现在首页.png')]);
  assert.equal(h.get('status').dataset.tone, 'ready');
  assert.equal(h.get('action-compress').textContent, '继续处理');
  const running = submit(h);
  h.get('back').events.click();
  assert.equal(h.get('settings').attributes['aria-busy'], 'true');
  assert.equal(h.get('progress').hidden, false);
  assert.equal(h.get('task').dataset.tone, 'busy');
  assert.doesNotMatch(h.get('task').textContent, /不可出现在首页/);
  assert.equal(h.get('action-compress').textContent, '查看进度');
  finish({ blob: new Blob(['result']), width: 10, height: 10 }); await running;
  assert.equal(h.get('progress').hidden, true);
  assert.equal(h.get('settings').attributes['aria-busy'], 'false');
  assert.equal(h.get('task').dataset.tone, 'success');
  assert.match(h.get('task').textContent, /已完成.*清空/);
  assert.doesNotMatch(h.get('task').textContent, /不可出现在首页/);
  assert.equal(h.get('action-compress').textContent, '查看结果');
  h.tools[1].events.click();
  h.get('result-list').children[0].children[1].events.click();
  assert.match(h.get('download-status').textContent, /已发起下载/);
  assert.equal(h.get('status').dataset.tone, 'success');
  h.get('clear').events.click();
  assert.equal(h.get('status').dataset.tone, 'idle');
  assert.equal(h.get('download-status').textContent, '');
  assert.equal(h.get('task').hidden, true);
  assert.equal(h.get('action-compress').textContent, '打开工具');
});

test('图片全失败不提示处理完成，部分失败保留已生成的结果，换工具时清除旧提示', async () => {
  const h = harness(async file => {
    if (file.name.startsWith('bad')) throw new Error('bad');
    return { blob: new Blob(['result']), width: 1, height: 2 };
  });
  h.tools[1].events.click();
  await submit(h);
  assert.equal(h.get('files').focused, true);
  h.context.setFiles([image('bad-1.png'), image('bad-2.png')]); await submit(h);
  assert.equal(h.get('status').dataset.tone, 'error');
  assert.doesNotMatch(h.get('status').textContent, /处理完成|可下载/);
  assert.equal(h.get('errors').children.length, 2);
  assert.equal(h.get('zip').disabled, true);
  assert.equal(h.get('empty-title').textContent, '尚未生成结果');
  h.context.setFiles([image('bad.png'), image('ok.png')]); await submit(h);
  assert.equal(h.get('status').dataset.tone, 'warning');
  assert.match(h.get('status').textContent, /1 个可下载，1 个失败/);
  assert.equal(h.get('zip').disabled, false);
  h.get('back').events.click(); h.tools[3].events.click();
  assert.equal(h.get('task').hidden, true);
  assert.equal(h.get('errors').children.length, 0);
  assert.match(h.get('empty-note').textContent, /分页/);
});
