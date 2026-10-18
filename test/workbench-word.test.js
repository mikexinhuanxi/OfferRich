import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import '../workbench-word-core.js';
const { validateFile, inspectPackage, LIMITS } = globalThis.OfferWordCore;
const zipContext = vm.createContext({ setTimeout, clearTimeout, setImmediate, ArrayBuffer, Uint8Array });
vm.runInContext(await readFile(new URL('../vendor/word/jszip.min.js', import.meta.url), 'utf8'), zipContext);
const entry = (name, text = '<xml/>') => ({ name, text });
async function zipBytes(entries) {
  const zip = new zipContext.JSZip();
  for (const item of entries) zip.file(item.name, item.text);
  return zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
}
async function packageBytes(extra = []) {
  return zipBytes([entry('[Content_Types].xml'), entry('word/document.xml'), ...extra]);
}
test('Word校验单个DOCX、大小、旧DOC和宏格式，拒绝重命名/损坏/加密文件', async () => {
  assert.equal(validateFile([{ name: '简历.DOCX', size: 1 }]).name, '简历.DOCX');
  for (const files of [[], [{ name: 'a.docx', size: 1 }, { name: 'b.docx', size: 1 }], [{ name: 'a.docm', size: 1 }], [{ name: 'a.docx', size: 0 }], [{ name: 'a.docx', size: LIMITS.inputBytes + 1 }]]) assert.throws(() => validateFile(files));
  assert.throws(() => validateFile([{ name: 'a.doc', size: 1 }]), /另存为 .docx/);
  const bytes = await packageBytes(); assert.equal(inspectPackage(bytes).entries, 3);
  for (const bytes of [new ArrayBuffer(0), new TextEncoder().encode('encrypted or old DOC renamed to DOCX').buffer, await zipBytes([entry('image.png')])]) {
    assert.throws(() => inspectPackage(bytes), /无法读取/);
  }
  const encrypted = bytes.slice(0), view = new DataView(encrypted);
  const end = view.byteLength - 22, start = view.getUint32(end + 16, true);
  view.setUint16(start + 8, 1, true); assert.throws(() => inspectPackage(encrypted), /无法读取/);
});
test('DOCX解压前拒绝资源超限、路径穿越、宏和嵌入对象', async () => {
  for (const name of ['word/vbaProject.bin', 'word/embeddings/object.bin', '../outside.xml']) {
    const data = await packageBytes([entry(name)]);
    assert.throws(() => inspectPackage(data), /宏或嵌入对象|无法读取/);
  }
  const tooBig = await packageBytes(), view = new DataView(tooBig);
  const end = view.byteLength - 22, start = view.getUint32(end + 16, true);
  view.setUint32(start + 24, 90 * 1024 ** 2, true); assert.throws(() => inspectPackage(tooBig), /解压后过大/);
  const tooMany = await packageBytes(), count = new DataView(tooMany);
  count.setUint16(tooMany.byteLength - 12, 2001, true); assert.throws(() => inspectPackage(tooMany), /2000/);
});

const bridge = (await readFile(new URL('../workbench-word.js', import.meta.url), 'utf8')).replace('export function', 'function');
function harness() {
  const messages = [], frames = [], listeners = new Map(); let timer;
  const context = vm.createContext({ crypto: { randomUUID: () => 'job-1' }, DOMException,
    document: { createElement() { const events = {}, frame = { events, attributes: {}, title: '', contentWindow: { postMessage(...args) { messages.push(args); } }, setAttribute(name, value) { this.attributes[name] = value; }, addEventListener(name, fn) { events[name] = fn; }, remove() { this.removed = true; } }; frames.push(frame); return frame; } },
    window: { addEventListener(name, fn) { listeners.set(name, fn); }, removeEventListener(name) { listeners.delete(name); } },
    setTimeout(fn) { timer = fn; return 1; }, clearTimeout() { timer = null; }
  });
  vm.runInContext(bridge, context);
  const container = { replaceChildren(frame) { this.frame = frame; } };
  return { context, container, messages, frames, listeners, timeout: () => timer(), message(source, job = 'job-1', type = 'ready') { listeners.get('message')?.({ source, data: { channel: 'offerrich-word', job, type } }); } };
}
test('隔离预览只接收自身iframe与当前任务回复，成功后清监听，导出仅打印', async () => {
  const h = harness(), controller = new AbortController(), bytes = new ArrayBuffer(10);
  const running = h.context.previewWord({ async arrayBuffer() { return bytes; } }, h.container, { signal: controller.signal, name: '简历' });
  const frame = h.frames[0]; assert.equal(frame.attributes.sandbox, 'allow-scripts allow-modals');
  await frame.events.load(); assert.equal(h.messages[0][0].data, bytes); assert.equal(h.messages[0][2][0], bytes);
  h.message({}, 'job-1'); h.message(frame.contentWindow, 'old-job'); assert.equal(h.listeners.size, 1);
  h.message(frame.contentWindow); const preview = await running; assert.equal(h.listeners.size, 0);
  preview.print(); assert.equal(h.messages[1][0].type, 'print'); assert.equal(h.messages[1][0].job, 'job-1');
  preview.dispose(); assert.equal(frame.removed, true);
});
test('Word隔离预览取消、超时及错误都移除iframe和监听，不接收迟到数据', async () => {
  for (const action of ['abort', 'timeout', 'error']) {
    const h = harness(), controller = new AbortController(); let read;
    const running = h.context.previewWord({ arrayBuffer() { return new Promise(resolve => { read = resolve; }); } }, h.container, { signal: controller.signal });
    const frame = h.frames[0], loading = frame.events.load();
    if (action === 'abort') controller.abort(); else if (action === 'timeout') h.timeout(); else h.message(frame.contentWindow, 'job-1', 'error');
    await assert.rejects(running); assert.equal(frame.removed, true); assert.equal(h.listeners.size, 0);
    read(new ArrayBuffer(10)); await loading; assert.equal(h.messages.length, 0);
  }
});
test('Word脚本与许可证随扩展打包，沙箱禁止网络/嵌套框架/插件且禁用外部关系和HTML块', async () => {
  const manifest = JSON.parse(await readFile(new URL('../manifest.json', import.meta.url), 'utf8'));
  assert.deepEqual(manifest.sandbox.pages, ['workbench-word-preview.html']);
  const csp = manifest.content_security_policy.sandbox;
  assert.match(csp, /sandbox allow-scripts allow-modals;/); assert.doesNotMatch(csp, /allow-same-origin|unsafe-eval|https:/);
  for (const directive of ['connect-src', 'frame-src', 'object-src', 'form-action', 'base-uri']) assert.ok(csp.includes(`${directive} 'none'`));
  const source = await readFile(new URL('../workbench-word-preview.js', import.meta.url), 'utf8');
  assert.match(source, /renderAltChunks: false/); assert.match(source, /TargetMode/); assert.match(source, /rel\.remove\(\)/);
  assert.doesNotMatch(source, /chrome\.|fetch\(|localStorage|indexedDB/);
  for (const file of ['vendor/word/docx-preview.min.js', 'vendor/word/docx-preview.LICENSE', 'vendor/word/jszip.min.js', 'vendor/word/jszip.LICENSE']) assert.ok((await readFile(new URL(`../${file}`, import.meta.url))).length > 1000);
});
