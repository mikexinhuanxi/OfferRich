import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile } from "node:fs/promises";

const floating = await readFile(new URL("../content/floating-ui.js", import.meta.url), "utf8");
const model = await readFile(new URL("../company-bookmarks.js", import.meta.url), "utf8");
const clone = (value) => JSON.parse(JSON.stringify(value));

function setup() {
  const store = {
    offerCompanyBookmarks: [{ id: "a", company: "甲公司", location: "北京", phase: "archived", stage: "interview", createdAt: 100, updatedAt: 100 }],
    offerCompanyBookmarkGroups: [
      { id: "bank", name: "银行", color: "blue", collapsed: true, bookmarkIds: ["a"] },
      { id: "tech", name: "互联网", color: "purple", collapsed: false, bookmarkIds: [] }
    ]
  };
  const nodes = Object.fromEntries(["company", "position", "status", "company-type", "application-type", "url", "note", "group", "save", "cancel", "count", "list"].map((key) => [key, { value: "", innerHTML: "", disabled: false }]));
  const writes = []; const messages = [];
  let failSave = false;
  const chrome = { runtime: {}, storage: { local: {
    get(keys, callback) { callback(clone(Object.fromEntries(keys.map((key) => [key, store[key]])))); },
    set(values, callback) {
      writes.push(clone(values));
      if (failSave) chrome.runtime.lastError = { message: "存储失败" };
      else Object.assign(store, clone(values));
      callback(); delete chrome.runtime.lastError;
    }
  } } };
  const context = vm.createContext({ chrome, console, Date, URL, Math, setMessage(text, error) { messages.push({ text, error }); },
    root: { querySelector(selector) { return nodes[selector.match(/data-bm-([^\]]+)/)[1]]; }, querySelectorAll() { return Object.values(nodes); } }
  });
  vm.runInContext(model, context);
  vm.runInContext(`const { STAGE_OPTIONS: BOOKMARK_STAGE_OPTIONS, COMPANY_TYPE_OPTIONS: BOOKMARK_COMPANY_TYPE_OPTIONS, APPLICATION_TYPE_OPTIONS: BOOKMARK_APPLICATION_TYPE_OPTIONS, filterBookmarks, findSameBookmark, loadBookmarks, loadBookmarkGroups, assignBookmarkGroup, saveBookmarkBoardState, upsertBookmark, urlHost } = OfferCompanyBookmarks;
    let bookmarks = []; let bookmarkGroups = []; let bookmarkSaving = false; let editingBookmarkId = ""; let bookmarkSearch = ""; let bookmarkStatusFilter = "";
    const escapeHtml = value => String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");`, context);
  vm.runInContext(floating.slice(floating.indexOf("function bookmarkStageBadge("), floating.indexOf("async function deleteBookmark(")), context);
  return { context, store, nodes, writes, messages, failSave() { failSave = true; } };
}

test("浮窗编辑回显分组，改组后同时保存记录和归属且保留未编辑字段", async () => {
  const { context, nodes, store, writes } = setup();
  await context.refreshBookmarks();
  context.editBookmark("a");
  assert.equal(nodes.group.value, "bank");
  nodes.group.value = "tech"; nodes.company.value = "新公司";
  await context.saveBookmarkFromForm();
  assert.equal(writes.length, 1);
  assert.deepEqual(Object.keys(writes[0]).sort(), ["offerCompanyBookmarkGroups", "offerCompanyBookmarks"]);
  const saved = store.offerCompanyBookmarks[0];
  assert.equal(saved.company, "新公司"); assert.equal(saved.location, "北京");
  assert.equal(saved.phase, "archived"); assert.equal(saved.stage, "interview");
  assert.deepEqual(store.offerCompanyBookmarkGroups.map((group) => group.bookmarkIds), [[], ["a"]]);
  assert.equal(store.offerCompanyBookmarkGroups[0].collapsed, true);
  assert.match(nodes.list.innerHTML, /分组：互联网/);
});

test("浮窗新增可直接选组，保存期间重复点击只新增一次", async () => {
  const { context, nodes, store, writes } = setup();
  await context.refreshBookmarks(); context.setBookmarkForm({ company: "乙公司" }); nodes.group.value = "tech";
  await Promise.all([context.saveBookmarkFromForm(), context.saveBookmarkFromForm()]);
  assert.equal(writes.length, 1); assert.equal(store.offerCompanyBookmarks.length, 2);
  const id = store.offerCompanyBookmarks.find((item) => item.company === "乙公司").id;
  assert.deepEqual(store.offerCompanyBookmarkGroups[1].bookmarkIds, [id]);
  assert.equal(nodes.group.value, ""); assert.equal(nodes.save.disabled, false);
});

test("选择未分组移除原归属，取消编辑和无分组新增默认未分组", async () => {
  const { context, nodes, store } = setup();
  await context.refreshBookmarks(); context.editBookmark("a"); context.resetBookmarkEditor();
  assert.equal(nodes.group.value, ""); assert.equal(nodes.company.value, "");
  context.editBookmark("a"); nodes.group.value = ""; await context.saveBookmarkFromForm();
  assert.deepEqual(store.offerCompanyBookmarkGroups.flatMap((group) => group.bookmarkIds), []);
  store.offerCompanyBookmarkGroups = [];
  await context.refreshBookmarks(); context.setBookmarkForm({ company: "乙公司" });
  await context.saveBookmarkFromForm();
  assert.equal(store.offerCompanyBookmarks.length, 2); assert.match(nodes.list.innerHTML, /分组：未分组/);
});

test("保存重新读取最新组和记录，保留浮窗停留期间的其他修改", async () => {
  const { context, nodes, store } = setup();
  await context.refreshBookmarks(); context.editBookmark("a"); nodes.group.value = "tech";
  store.offerCompanyBookmarkGroups[0].name = "新版银行";
  store.offerCompanyBookmarkGroups.push({ id: "new", name: "新组", color: "green", collapsed: false, bookmarkIds: ["b"] });
  store.offerCompanyBookmarks.push({ id: "b", company: "乙公司", stage: "offer" });
  await context.saveBookmarkFromForm();
  assert.equal(store.offerCompanyBookmarkGroups[0].name, "新版银行");
  assert.deepEqual(store.offerCompanyBookmarkGroups[2].bookmarkIds, ["b"]);
  assert.equal(store.offerCompanyBookmarks.find((item) => item.id === "b").stage, "offer");
});

test("保存失败保留原记录、分组、编辑值和编辑模式，并恢复按钮", async () => {
  const { context, nodes, store, messages, failSave } = setup();
  await context.refreshBookmarks(); context.editBookmark("a");
  const previous = clone(store); nodes.group.value = "tech"; nodes.company.value = "新公司"; failSave();
  await context.saveBookmarkFromForm();
  assert.deepEqual(store, previous); assert.equal(nodes.group.value, "tech"); assert.equal(nodes.company.value, "新公司");
  assert.equal(nodes.save.textContent, "保存修改"); assert.equal(nodes.save.disabled, false);
  assert.match(messages.at(-1).text, /保存失败.*存储失败/); assert.equal(messages.at(-1).error, true);
  assert.match(nodes.list.innerHTML, /分组：银行/);
});

test("已删组、已删记录和最新存储中的重复公司被拒绝，避免覆盖或复活", async () => {
  for (const scenario of ["group", "record", "duplicate"]) {
    const { context, nodes, store, writes, messages } = setup();
    await context.refreshBookmarks();
    if (scenario === "duplicate") context.setBookmarkForm({ company: "甲公司" });
    else context.editBookmark("a");
    if (scenario === "group") store.offerCompanyBookmarkGroups = [];
    if (scenario === "record") store.offerCompanyBookmarks = [];
    await context.saveBookmarkFromForm();
    assert.equal(writes.length, 0); assert.equal(messages.at(-1).error, true);
    assert.match(messages.at(-1).text, /不存在|已删除|已收藏过/);
    assert.equal(nodes.save.disabled, false);
  }
});

test("分组下拉按保存顺序列出并转义组名，重新打开刷新可见分组", async () => {
  const { context, store, nodes } = setup();
  store.offerCompanyBookmarkGroups[0].name = '<银行 & "组">';
  await context.refreshBookmarks(); context.editBookmark("a");
  assert.match(nodes.group.innerHTML, /&lt;银行 &amp; &quot;组&quot;&gt;/);
  assert.ok(nodes.group.innerHTML.indexOf('value="bank"') < nodes.group.innerHTML.indexOf('value="tech"'));
  assert.doesNotMatch(nodes.list.innerHTML, /<银行/);
  nodes.group.value = "tech"; store.offerCompanyBookmarkGroups[1].name = "科技";
  await context.refreshBookmarks(); assert.equal(nodes.group.value, "tech"); assert.match(nodes.group.innerHTML, /科技/);
  assert.match(floating, /<span>分组<\/span><select data-bm-group>/);
});
