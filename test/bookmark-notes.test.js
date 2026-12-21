import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile } from "node:fs/promises";
import { webcrypto } from "node:crypto";
import "../company-bookmarks.js";
import "../bookmark-notes.js";

const model = globalThis.OfferCompanyBookmarks;
const notes = globalThis.OfferBookmarkNotes;
const source = await readFile(new URL("../bookmark-notes.js", import.meta.url), "utf8");
const app = await readFile(new URL("../app.js", import.meta.url), "utf8");
const floating = await readFile(new URL("../content/floating-ui.js", import.meta.url), "utf8");
const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aM1sAAAAASUVORK5CYII=";
const file = (data = png, size = 68, type = "image/png") => ({ data, size, type });
const clone = value => JSON.parse(JSON.stringify(value));

function harness({ deferred = false } = {}) {
  const readers = [];
  class Reader {
    readAsDataURL(image) {
      readers.push(() => { if (image.error) this.onerror(); else { this.result = image.data; this.onload(); } });
      if (!deferred) queueMicrotask(readers.pop());
    }
  }
  const context = vm.createContext({ OfferCompanyBookmarks: model, URL, crypto: webcrypto, FileReader: Reader, Event, atob });
  vm.runInContext(source, context);
  const textarea = {
    value: "前文\n  后文  ", selectionStart: 3, selectionEnd: 3, isConnected: true, events: [],
    setRangeText(text, start, end) {
      this.value = this.value.slice(0, start) + text + this.value.slice(end);
      this.selectionStart = this.selectionEnd = start + text.length;
    },
    dispatchEvent(event) { this.events.push(event.type); }
  };
  return { api: context.OfferBookmarkNotes, textarea, readers };
}

test("备注原文在归一化、编辑、换阶段、存取及 CSV 中保留换行空格和超过300字的内容", async () => {
  const note = `  开头\r\n\t缩进  多空格\n\n${"长文本".repeat(400)}\n结尾  \n`;
  const noteImages = { image1: png };
  const record = model.normalizeBookmark({ id: "a", company: "公司", note, noteImages }, 100);
  assert.equal(record.note, note);
  assert.deepEqual(record.noteImages, noteImages);
  const updated = model.upsertBookmark([record], { ...record, stage: "interview" }, 200);
  assert.equal(updated[0].note, note);
  let stored;
  globalThis.chrome = { runtime: {}, storage: { local: {
    set(value, done) { stored = clone(value); done(); },
    get(_keys, done) { done(clone(stored)); }
  } } };
  try {
    await model.saveBookmarks(updated);
    const [loaded] = await model.loadBookmarks();
    assert.equal(loaded.note, note);
    assert.deepEqual(loaded.noteImages, noteImages);
    assert.ok(model.exportBookmarksCsv([loaded]).includes(`"${note}"`));
  } finally { delete globalThis.chrome; }
});

test("普通保存也检查本地空间错误，不把写入失败报告成成功", async () => {
  globalThis.chrome = { runtime: {}, storage: { local: { set(_value, done) {
    globalThis.chrome.runtime.lastError = { message: "QUOTA_BYTES quota exceeded" };
    done();
    delete globalThis.chrome.runtime.lastError;
  } } } };
  try { await assert.rejects(model.saveBookmarks([{ company: "公司" }]), /quota exceeded/); }
  finally { delete globalThis.chrome; }
});

test("Markdown 预览保留空行缩进，支持标题列表引用代码粗体斜体和链接", () => {
  const html = notes.render("# 标题\n\n  原文  缩进\n- **加粗**\n- *斜体*\n1. 顺序\n> 引用\n```js\n<script>\n```\n[链接](https://example.com) `代码` ~~删除~~");
  assert.match(html, /<h1>标题<\/h1>/);
  assert.match(html, /note-line"><br>/);
  assert.match(html, />  原文  缩进<\/div>/);
  assert.match(html, /<ul><li><strong>加粗/);
  assert.match(html, /<em>斜体<\/em>/);
  assert.match(html, /<ol><li>顺序/);
  assert.match(html, /<blockquote>引用/);
  assert.match(html, /<pre><code>&lt;script&gt;<\/code>/);
  assert.match(html, /rel="noopener noreferrer"/);
  assert.match(html, /<code>代码<\/code>/);
  assert.match(html, /<del>删除<\/del>/);
});

test("预览始终转义 HTML，拒绝危险链接和自动加载远程图片，只显示本地图片", () => {
  const html = notes.render('<img src=x onerror="alert(1)">\n[x](javascript:alert)\n![外部](https://example.com/track.png)\n![本地](note-image:img1)\n![坏图](note-image:bad)', { img1: png, bad: 'data:image/svg+xml;base64,PHN2Zz4=' });
  assert.match(html, /&lt;img/);
  assert.doesNotMatch(html, /href="javascript:|src="https:|src="x"|src="data:image\/svg/);
  assert.equal((html.match(/<img /g) || []).length, 1);
  assert.match(html, /alt="本地"/);
  assert.doesNotMatch(notes.render('[凭据](https://user:pass@example.com)'), /<a /);
  assert.equal(notes.render('`![代码](note-image:img1)`', { img1: png }).includes('<img'), false);
});

test("图片在选区插入，前后文字逐字保留，多图保存后可重新编辑与预览", async () => {
  const { api, textarea } = harness();
  await api.pasteImages(textarea, [file(), file()]);
  const saved = api.read(textarea);
  assert.equal(saved.note.slice(0, 3), "前文\n");
  assert.ok(saved.note.endsWith("  后文  "));
  assert.equal(Object.keys(saved.noteImages).length, 2);
  assert.deepEqual(Object.values(saved.noteImages), [png, png]);
  assert.deepEqual(textarea.events, ["input"]);
  const reopened = { value: "", isConnected: true };
  api.reset(reopened, clone(saved));
  assert.deepEqual(clone(api.read(reopened)), clone(saved));
  assert.equal((api.render(saved.note, saved.noteImages).match(/<img /g) || []).length, 2);
  // Delete one Markdown image reference. Only its unreferenced data is removed on save.
  reopened.value = saved.note.replace(/!\[图片\]\(note-image:[^)]+\)\n/, "");
  assert.equal(Object.keys(api.read(reopened).noteImages).length, 1);
});

test("粘贴图片替换选区，未选中的空格与换行不受影响", async () => {
  const { api, textarea } = harness();
  textarea.value = "  前文\n选中\n后文  ";
  textarea.selectionStart = 5; textarea.selectionEnd = 7;
  await api.pasteImages(textarea, [file()]);
  assert.match(textarea.value, /^  前文\n!\[图片\]\(note-image:img_[^)]+\)\n后文  $/);
});

test("图片读取期间阻止保存和重复图片粘贴，修改文字后迟到结果不覆盖输入", async () => {
  const { api, textarea, readers } = harness({ deferred: true });
  const pending = api.pasteImages(textarea, [file()]);
  assert.throws(() => api.read(textarea), /正在读取/);
  await api.pasteImages(textarea, [file()]);
  assert.equal(readers.length, 1);
  textarea.value += "用户继续输入";
  readers.shift()();
  await pending;
  assert.equal(textarea.value, "前文\n  后文  用户继续输入");
  assert.deepEqual(clone(api.read(textarea).noteImages), {});
});

test("切换记录、清空或关闭编辑器后迟到图片不会写入另一条记录", async () => {
  for (const reset of [true, false]) {
    const { api, textarea, readers } = harness({ deferred: true });
    const pending = api.pasteImages(textarea, [file()]);
    if (reset) api.reset(textarea, { note: "另一条记录" });
    else textarea.isConnected = false;
    readers.shift()(); await pending;
    assert.equal(textarea.value, reset ? "另一条记录" : "前文\n  后文  ");
    assert.deepEqual(clone(api.read(textarea).noteImages), {});
  }
});

test("不支持、损坏、读取失败、单张超限和总量超限时不修改文字或已有图片", async () => {
  const oversized = file(png, notes.MAX_IMAGE_BYTES + 1);
  const many = Array.from({ length: 21 }, () => file());
  const twoMb = `data:image/png;base64,${Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.alloc(notes.MAX_IMAGE_BYTES - 8)]).toString("base64")}`;
  for (const files of [[oversized], [{ ...file(), error: true }], [file(png, 68, "image/svg+xml")], [file("data:image/png;base64,AAAA")], many, [file(twoMb, notes.MAX_IMAGE_BYTES), file(twoMb, notes.MAX_IMAGE_BYTES), file()]]) {
    const { api, textarea } = harness();
    await api.pasteImages(textarea, files);
    assert.equal(textarea.value, "前文\n  后文  ");
    assert.deepEqual(clone(api.read(textarea).noteImages), {});
  }
  const { api, textarea, readers } = harness({ deferred: true });
  const pending = api.pasteImages(textarea, [file()]);
  readers.shift()(); await pending;
  const after = api.read(textarea);
  await api.pasteImages(textarea, [oversized]);
  assert.deepEqual(clone(api.read(textarea)), clone(after));
});

function mountHarness(options) {
  const { api, textarea } = harness();
  const listeners = new Map();
  const made = [];
  const root = { styles: [], querySelector() { return this.styles[0]; }, append(node) { this.styles.push(node); } };
  const createElement = tag => {
    const node = { tag, hidden: false, children: [], attributes: {}, handlers: {},
      classList: { toggle() {} },
      setAttribute(name, value) { this.attributes[name] = value; },
      append(...children) { this.children.push(...children); },
      addEventListener(name, callback) { this.handlers[name] = callback; },
      querySelectorAll() { return [createElement("button"), createElement("button")]; }
    };
    made.push(node); return node;
  };
  Object.assign(textarea, { ownerDocument: { createElement }, getRootNode: () => root, before() {}, focus() {}, addEventListener(name, callback) { listeners.set(name, callback); } });
  const dispatchEvent = textarea.dispatchEvent;
  textarea.dispatchEvent = function(event) {
    dispatchEvent.call(this, event);
    listeners.get(event.type)?.(event);
    return true;
  };
  api.mount(textarea, options);
  return { api, textarea, listeners, made, root };
}

test("编辑器直接使用原生文字粘贴，预览切换不改写文本，重复挂载不重复监听", () => {
  const { api, textarea, listeners, made, root } = mountHarness();
  const note = "  输入\n\n\t**粗体**  \n";
  api.reset(textarea, { note });
  listeners.get("paste")({ clipboardData: { items: [{ kind: "string", type: "text/plain" }], files: [] }, preventDefault() { assert.fail("文字粘贴不得拦截"); } });
  const buttons = made.filter(node => node.tag === "button");
  buttons[1].handlers.click();
  assert.equal(textarea.hidden, true);
  assert.equal(textarea.value, note);
  buttons[0].handlers.click();
  assert.equal(textarea.hidden, false);
  assert.equal(textarea.value, note);
  api.reset(textarea, { note: "新的备注" });
  assert.equal(made.find(node => node.className === "bookmark-note-preview").innerHTML, "");
  api.mount(textarea);
  assert.equal(listeners.size, 1);
  assert.equal(root.styles.length, 1);
});

test("详情编辑与预览同时可见，输入和清空实时更新安全预览且不改写原文", () => {
  const { api, textarea, made } = mountHarness({ layout: "split" });
  const preview = made.find(node => node.className === "bookmark-note-preview");
  api.reset(textarea);
  assert.equal(textarea.hidden, false);
  assert.equal(preview.hidden, false);
  assert.match(preview.innerHTML, /暂无备注/);
  assert.equal(preview.attributes.role, "region");
  assert.equal(preview.attributes.tabindex, "0");
  assert.equal(made.filter(node => node.tag === "button").length, 0);
  const note = "  原样保留\n\n# 标题\n**加粗**\n<script>alert(1)</script>  ";
  textarea.value = note;
  textarea.dispatchEvent(new Event("input"));
  assert.match(preview.innerHTML, /<h1>标题<\/h1>/);
  assert.match(preview.innerHTML, /<strong>加粗<\/strong>/);
  assert.match(preview.innerHTML, /&lt;script&gt;/);
  assert.doesNotMatch(preview.innerHTML, /<script>/);
  assert.equal(api.read(textarea).note, note);
  assert.equal(textarea.hidden, false);
  textarea.value = "";
  textarea.dispatchEvent(new Event("input"));
  assert.match(preview.innerHTML, /暂无备注/);
});

test("并排预览立即回显已有图片，重置为另一记录不会残留上一记录的预览", () => {
  const { api, textarea, made, listeners, root } = mountHarness({ layout: "split" });
  const preview = made.find(node => node.className === "bookmark-note-preview");
  api.reset(textarea, { note: "![本地](note-image:img1)", noteImages: { img1: png } });
  assert.match(preview.innerHTML, /<img /);
  assert.match(preview.innerHTML, /alt="本地"/);
  api.reset(textarea, { note: "## 另一条记录" });
  assert.equal(preview.innerHTML, "<h2>另一条记录</h2>");
  assert.equal(preview.hidden, false);
  assert.equal(textarea.hidden, false);
  assert.deepEqual(clone(api.read(textarea).noteImages), {});
  const nodeCount = made.length;
  api.mount(textarea, { layout: "split" });
  assert.equal(made.length, nodeCount);
  assert.equal(listeners.size, 2);
  assert.equal(root.styles.length, 1);
});

test("并排模式粘贴图片后直接同步预览，删除引用后预览和保存图片同步移除", async () => {
  const { api, textarea, made } = mountHarness({ layout: "split" });
  const preview = made.find(node => node.className === "bookmark-note-preview");
  api.reset(textarea, { note: "前文\n后文" });
  textarea.selectionStart = textarea.selectionEnd = 3;
  await api.pasteImages(textarea, [file()]);
  assert.match(preview.innerHTML, /<img /);
  assert.equal(textarea.hidden, false);
  assert.equal(Object.keys(api.read(textarea).noteImages).length, 1);
  assert.match(made.find(node => node.className === "note-status").textContent, /已同步预览/);
  textarea.value = textarea.value.replace(/!\[图片\]\(note-image:[^)]+\)/, "");
  textarea.dispatchEvent(new Event("input"));
  assert.doesNotMatch(preview.innerHTML, /<img /);
  assert.equal(Object.keys(api.read(textarea).noteImages).length, 0);
  assert.equal(textarea.value, "前文\n后文");
});

test("剪贴板图片事件同步接管，空图片提示失败，真实图片进入异步插入", async () => {
  const { api, textarea, listeners } = mountHarness();
  const paste = listeners.get("paste");
  let prevented = 0;
  const event = image => ({ clipboardData: { items: [{ kind: "file", type: "image/png", getAsFile: () => image }] }, preventDefault() { prevented++; }, stopPropagation() {} });
  paste(event(null));
  assert.equal(prevented, 1);
  assert.equal(Object.keys(api.read(textarea).noteImages).length, 0);
  paste(event(file()));
  assert.equal(prevented, 2);
  assert.throws(() => api.read(textarea), /正在读取/);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(Object.keys(api.read(textarea).noteImages).length, 1);
});

test("新增和编辑保存失败保留原记录及输入，图片读取中不提交", async () => {
  const record = model.normalizeBookmark({ id: "a", company: "公司", note: "旧备注" });
  const fields = Object.fromEntries(Object.entries({ company: "公司", position: "", location: "", stage: "interview", phase: "active", companyType: "", applicationType: "", url: "", note: "  新备注\n\n " }).map(([name, value]) => [name, { value }]));
  notes.reset(fields.note, { note: fields.note.value });
  const errors = [];
  let closes = 0;
  const common = { OfferBookmarkNotes: notes, bookmarks: [record], findSameBookmark: model.findSameBookmark, upsertBookmark: model.upsertBookmark,
    saveBookmarks: async () => { throw new Error("quota"); }, renderBookmarks() {}, setBookmarkMessage() {} };
  const context = vm.createContext({ ...common, closeBookmarkEditor() { closes++; }, setBookmarkEditorMessage(_form, message) { errors.push(message); } });
  vm.runInContext(app.slice(app.indexOf("async function saveBookmarkEdit("), app.indexOf("async function handleCardAction(")), context);
  await context.saveBookmarkEdit({ dataset: { editForm: "a" }, elements: fields });
  assert.equal(context.bookmarks[0].note, "旧备注");
  assert.equal(fields.note.value, "  新备注\n\n ");
  assert.equal(closes, 0); assert.match(errors.at(-1), /保存失败.*保留/);
  const create = vm.createContext({ ...common, ...Object.fromEntries(Object.entries(fields).map(([key, value]) => [`bookmark${key[0].toUpperCase()}${key.slice(1)}`, value])),
    loadBookmarks: async () => [record], planBookmarkAddition: model.planBookmarkAddition,
    bookmarkStatus: fields.stage, bookmarkCompanyType: fields.companyType, bookmarkApplicationType: fields.applicationType,
    bookmarkForm: { reset() { assert.fail("失败不得清空输入"); } }, closeBookmarkModal() { closes++; }, setModalMessage(message) { errors.push(message); }
  });
  create.bookmarkPosition.value = "新岗位";
  vm.runInContext(app.slice(app.indexOf("async function saveBookmarkFromForm("), app.indexOf("function openBookmarkModal(")), create);
  await create.saveBookmarkFromForm();
  assert.equal(create.bookmarks.length, 1); assert.equal(closes, 0);
  assert.equal(create.bookmarkNote.value, "  新备注\n\n ");
});

test("三个备注入口共用编辑器，浮窗列表使用预览且新模块在浮窗前注入", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const background = await readFile(new URL("../background.js", import.meta.url), "utf8");
  assert.match(html, /<textarea id="bookmark-note"/);
  assert.match(html, /src="\.\/bookmark-notes\.js"/);
  assert.match(app, /OfferBookmarkNotes\.mount\(bookmarkNote\)/);
  assert.match(app, /OfferBookmarkNotes\.reset\(note, bookmark\)/);
  assert.match(floating, /<textarea data-bm-note/);
  assert.match(floating, /OfferBookmarkNotes\.render\(bookmark\.note, bookmark\.noteImages\)/);
  assert.doesNotMatch(floating, /data-bm-note[^\n]*\.trim\(/);
  assert.ok(background.indexOf('"company-bookmarks.js"') < background.indexOf('"bookmark-notes.js"'));
  assert.ok(background.indexOf('"bookmark-notes.js"') < background.indexOf('"content/floating-ui.js"'));
});
