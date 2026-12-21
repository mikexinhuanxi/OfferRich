import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile } from "node:fs/promises";

const floating = await readFile(new URL("../content/floating-ui.js", import.meta.url), "utf8");
const model = await readFile(new URL("../company-bookmarks.js", import.meta.url), "utf8");
const notes = await readFile(new URL("../bookmark-notes.js", import.meta.url), "utf8");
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
  const timers = [];
  let controls = {};
  nodes.round = {
    hidden: true, set innerHTML(value) { controls = {}; },
    querySelector(selector) { return controls[selector] ||= {}; }, replaceChildren() { controls = {}; }
  };
  for (const key of ["search", "status-filter", "all"]) nodes[key] = { value: "" };
  const writes = []; const messages = [];
  let failSave = false;
  let storageChanged;
  const chrome = { runtime: {}, storage: { onChanged: { addListener(listener) { storageChanged = listener; } }, local: {
    get(keys, callback) { callback(clone(Object.fromEntries(keys.map((key) => [key, store[key]])))); },
    set(values, callback) {
      writes.push(clone(values));
      if (failSave) chrome.runtime.lastError = { message: "存储失败" };
      else Object.assign(store, clone(values));
      callback(); delete chrome.runtime.lastError;
    }
  } } };
  const context = vm.createContext({ chrome, console, Date, URL, Math, setTimeout(fn, ms) { timers.push({ fn, ms }); }, setMessage(text, error) { messages.push({ text, error }); },
    OfferAttachmentSchema: {}, OfferResumeSchema: { RESUME_SCHEMA: [] }, OfferFieldMatcher: {},
    panel: { querySelector(selector) { return nodes[selector.match(/data-bm-([^\]]+)/)[1]]; },
      querySelectorAll(selector) { return selector.startsWith(".bm-form ") ? Object.values(nodes) : []; } }
  });
  vm.runInContext(model, context);
  vm.runInContext(notes, context);
  vm.runInContext(floating.slice(floating.indexOf("const STORAGE_KEY ="), floating.indexOf("function loadProfile(")), context);
  vm.runInContext('root = panel; host = { style: { display: "block" } }; currentTab = "bookmarks";', context);
  vm.runInContext(floating.slice(floating.indexOf("function detectCompanyContext("), floating.indexOf("function disarmDelete(")), context);
  context.disarmDelete = () => {};
  vm.runInContext(floating.slice(floating.indexOf("async function handleBookmarkClick("), floating.indexOf("function bindEvents(")), context);
  vm.runInContext(floating.slice(floating.indexOf("globalThis.chrome?.storage?.onChanged?.addListener("), floating.indexOf("globalThis.OfferMessages.listen(")), context);
  return { context, store, nodes, writes, messages, storageChanged, timers, failSave(value = true) { failSave = value; } };
}

test("已收藏公司优先显示已结束或已归档，保留原阶段供编辑和恢复", async () => {
  const { context, store, nodes, writes } = setup();
  const record = store.offerCompanyBookmarks[0];
  for (const [phase, label] of [["ended", "已结束"], ["archived", "已归档"], ["active", "面试中"]]) {
    record.phase = phase;
    await context.refreshBookmarks();
    assert.deepEqual([...nodes.list.innerHTML.matchAll(/class="bm-status [^"]+">([^<]+)</g)].map(match => match[1]), [label]);
    context.editBookmark("a");
    assert.equal(nodes.status.value, "interview");
  }
  assert.equal(writes.length, 0);
});

test("浮窗满 90 天自动新增，变更分组互不影响，重复点击不增条，查看历史可返回并撤销", async () => {
  const { context, store, nodes, writes, timers } = setup();
  const original = store.offerCompanyBookmarks[0];
  Object.assign(original, { phase: "ended", stage: "interview", position: "开发", note: "旧备注", applicationType: "autumn_recruitment" });
  const before = clone(original);
  await context.refreshBookmarks();
  context.setBookmarkForm({ company: original.company, position: original.position });
  nodes.group.value = "tech";
  await Promise.all([context.saveBookmarkFromForm(), context.saveBookmarkFromForm()]);
  assert.equal(writes.length, 1);
  assert.equal(store.offerCompanyBookmarks.length, 2);
  const [old, fresh] = store.offerCompanyBookmarks;
  for (const key of Object.keys(before)) assert.deepEqual(old[key], before[key]);
  assert.equal(fresh.phase, "active");
  assert.equal(fresh.stage, "submitted");
  assert.equal(fresh.applicationType, "");
  assert.equal(fresh.note, "");
  assert.notEqual(fresh.id, old.id);
  assert.deepEqual(store.offerCompanyBookmarkGroups.map(group => group.bookmarkIds), [["a"], [fresh.id]]);
  assert.match(nodes.list.innerHTML, /查看 2 轮投递/);
  assert.equal(nodes.round.hidden, false);
  assert.equal(nodes.round.querySelector("[data-round-action]").textContent, "撤销");
  assert.ok(timers[0].ms <= 10000 && timers[0].ms > 0);
  await context.saveBookmarkFromForm();
  assert.equal(writes.length, 1);
  vm.runInContext('bookmarkSearch = "关键词"; bookmarkStatusFilter = "ended";', context);
  nodes.round.querySelector("[data-round-open]").onclick();
  assert.equal(nodes.all.hidden, false);
  assert.equal(nodes.count.textContent, "共 2 条");
  context.showBookmarkHistory(null);
  assert.equal(nodes.search.value, "关键词");
  assert.equal(nodes["status-filter"].value, "ended");
  store.offerCompanyBookmarks[0].note = "撤销时保留刚更新的旧备注";
  await nodes.round.querySelector("[data-round-action]").onclick();
  assert.equal(nodes.round.hidden, true);
  assert.equal(store.offerCompanyBookmarks.length, 1);
  assert.equal(store.offerCompanyBookmarks[0].note, "撤销时保留刚更新的旧备注");
  assert.deepEqual(store.offerCompanyBookmarkGroups.map(group => group.bookmarkIds), [["a"], []]);
});

test("修改过或已换组的新一轮不能撤销，撤销写入失败可重试", async () => {
  for (const change of ["note", "group", "failure"]) {
    const { context, store, nodes, messages, failSave } = setup();
    context.setBookmarkForm({ company: "甲公司" });
    await context.saveBookmarkFromForm();
    const fresh = store.offerCompanyBookmarks[1];
    if (change === "note") fresh.note = "其他页面补充";
    if (change === "group") store.offerCompanyBookmarkGroups[0].bookmarkIds.push(fresh.id);
    if (change === "failure") failSave();
    const snapshot = clone(store);
    await nodes.round.querySelector("[data-round-action]").onclick();
    assert.deepEqual(store, snapshot);
    assert.equal(messages.at(-1).error, true);
    if (change === "failure") {
      failSave(false);
      await nodes.round.querySelector("[data-round-action]").onclick();
      assert.equal(store.offerCompanyBookmarks.length, 1);
    }
  }
});

test("列表明确再次投递时只需保存一次，表单不复制旧备注和阶段，原记录被更新后重新确认", async () => {
  for (const changed of [false, true]) {
    const { context, store, nodes, messages, writes } = setup();
    Object.assign(store.offerCompanyBookmarks[0], { phase: "active", position: "产品", applicationType: "autumn_recruitment", note: "秋招复盘" });
    await context.refreshBookmarks();
    await context.handleBookmarkClick({ target: { closest: selector => selector === "[data-bm-again]" ? { dataset: { bmAgain: "a" } } : null } });
    assert.match(messages.at(-1).text, /秋招.*面试中.*进行中/);
    assert.equal(nodes.position.value, "产品");
    assert.equal(nodes.status.value, "submitted");
    assert.equal(nodes["application-type"].value, "");
    assert.equal(nodes.note.value, "");
    assert.equal(nodes.save.textContent, "保存新一轮");
    if (changed) store.offerCompanyBookmarks[0].stage = "offer";
    nodes["application-type"].value = "spring_recruitment";
    await context.saveBookmarkFromForm();
    if (changed) {
      assert.equal(writes.length, 0);
      assert.match(nodes.round.querySelector("p").textContent, /Offer/);
      await nodes.round.querySelector("[data-round-action]").onclick();
    }
    assert.equal(writes.length, 1);
    assert.equal(store.offerCompanyBookmarks[1].applicationType, "spring_recruitment");
    assert.equal(store.offerCompanyBookmarks[0].note, "秋招复盘");
    assert.equal(nodes.save.textContent, "收藏当前公司");
  }
});

test("浮窗保留刚收藏的关联时，秋招从设置页结束后改选春招不会覆盖秋招", async () => {
  const { context, store, nodes } = setup();
  context.setBookmarkForm({ company: "新公司", position: "运营", stage: "interview", applicationType: "autumn_recruitment" });
  nodes.note.value = "秋招复盘";
  await context.saveBookmarkFromForm();
  store.offerCompanyBookmarks[1].phase = "ended";
  const old = clone(store.offerCompanyBookmarks[1]);
  nodes["application-type"].value = "spring_recruitment";
  await context.saveBookmarkFromForm();
  assert.deepEqual(store.offerCompanyBookmarks[1], old);
  const fresh = store.offerCompanyBookmarks[2];
  assert.equal(fresh.applicationType, "spring_recruitment");
  assert.equal(fresh.phase, "active");
  assert.equal(fresh.stage, "submitted");
  assert.equal(fresh.note, "");
  assert.equal(nodes.round.querySelector("[data-round-action]").textContent, "撤销");
});

test("进行中或短期已结束的岗位先确认，取消无写入，确认后可逐轮编辑", async () => {
  for (const phase of ["ended", "archived", "active"]) {
    const { context, store, nodes, writes } = setup();
    Object.assign(store.offerCompanyBookmarks[0], { createdAt: Date.now() - 86400000, phase, note: "保留资料" });
    context.setBookmarkForm({ company: "甲公司" });
    nodes.note.value = "第二轮";
    await context.saveBookmarkFromForm();
    assert.equal(writes.length, 0);
    assert.equal(nodes.note.value, "第二轮");
    nodes.round.querySelector("[data-round-close]").onclick();
    assert.equal(writes.length, 0);
    await context.saveBookmarkFromForm();
    const confirm = nodes.round.querySelector("[data-round-action]");
    await Promise.all([confirm.onclick(), confirm.onclick()]);
    assert.equal(writes.length, 1);
    assert.equal(store.offerCompanyBookmarks[1].note, "第二轮");
    const newer = clone(store.offerCompanyBookmarks[1]);
    context.editBookmark("a");
    nodes.note.value = "第一轮新备注";
    await context.saveBookmarkFromForm();
    assert.deepEqual(store.offerCompanyBookmarks[1], newer);
    assert.equal(store.offerCompanyBookmarks[0].note, "第一轮新备注");
    assert.equal(store.offerCompanyBookmarks[0].phase, phase);
  }
});

test("另一个窗口抢先投递时旧确认失效，旧计时器不关闭新提示", async () => {
  const { context, store, nodes, timers } = setup();
  context.setBookmarkForm({ company: "甲公司" });
  await context.saveBookmarkFromForm();
  context.resetBookmarkEditor();
  context.setBookmarkForm({ company: "甲公司" });
  await context.saveBookmarkFromForm();
  timers[0].fn();
  assert.equal(nodes.round.hidden, false);
  store.offerCompanyBookmarks.push({ company: "甲公司", id: "external", createdAt: Date.now() + 1, phase: "active", stage: "offer" });
  await nodes.round.querySelector("[data-round-action]").onclick();
  assert.equal(store.offerCompanyBookmarks.length, 3);
  assert.match(nodes.round.querySelector("p").textContent, /Offer/);
});

test("只有已收藏公司的筛选提供结束和归档，阶段编辑仍只提供原阶段", () => {
  const { context } = setup();
  Object.assign(context, { FLOATING_UI_VERSION: "test", styles: () => "", statusCardBody: () => "" });
  vm.runInContext(floating.slice(floating.indexOf("const bookmarkOptions ="), floating.indexOf("document.documentElement.append(host)")), context);
  const html = context.panel.innerHTML;
  const stages = html.match(/<select data-bm-status>(.*?)<\/select>/)[1];
  const filter = html.match(/<select data-bm-status-filter[^>]*>(.*?)<\/select>/)[1];
  assert.match(stages, /value="interview">面试中/);
  assert.doesNotMatch(stages, /已结束|已归档/);
  assert.ok(filter.includes(stages));
  assert.match(filter, /value="ended">已结束/);
  assert.match(filter, /value="archived">已归档/);
});

test("已收藏公司的筛选与可见标签一致，搜索仍可组合，旧记录按原规则识别", async () => {
  const { context, store, nodes } = setup();
  store.offerCompanyBookmarks.push(
    { id: "b", company: "乙公司", stage: "interview" },
    { id: "c", company: "丙公司", stage: "interview", phase: "ended" },
    { id: "d", company: "历史记录", status: "rejected" }
  );
  await context.refreshBookmarks();
  for (const [filter, names] of [["interview", ["乙公司"]], ["ended", ["丙公司", "历史记录"]], ["archived", ["甲公司"]]]) {
    vm.runInContext(`bookmarkStatusFilter = "${filter}"; renderBookmarks();`, context);
    const companies = [...nodes.list.innerHTML.matchAll(/<strong>([^<]+)<\/strong>/g)].map(match => match[1]);
    assert.deepEqual(companies.sort(), names.sort());
  }
  vm.runInContext('bookmarkStatusFilter = "ended"; bookmarkSearch = "丙"; renderBookmarks();', context);
  assert.match(nodes.list.innerHTML, /丙公司/);
  assert.doesNotMatch(nodes.list.innerHTML, /历史记录|面试中/);
  assert.equal(nodes.count.textContent, "显示 1 条，共 4 条");
});

test("设置页本地标记结束、归档和恢复时，已打开的浮窗立即更新且不改草稿", async () => {
  const { context, store, nodes, storageChanged, writes } = setup();
  store.offerCompanyBookmarks[0].phase = "active";
  await context.refreshBookmarks();
  context.editBookmark("a");
  nodes.company.value = "未保存的名称";
  nodes.note.value = "未保存的备注";
  context.showBookmarkTab("saved");
  for (const [phase, label] of [["ended", "已结束"], ["archived", "已归档"], ["active", "面试中"]]) {
    const oldValue = clone(store.offerCompanyBookmarks);
    store.offerCompanyBookmarks[0].phase = phase;
    storageChanged({ offerCompanyBookmarks: { oldValue, newValue: clone(store.offerCompanyBookmarks) } }, "local");
    assert.ok(nodes.list.innerHTML.includes(">" + label + "</span>"), label);
    assert.equal(nodes.company.value, "未保存的名称");
    assert.equal(nodes.note.value, "未保存的备注");
  }
  storageChanged({ offerCompanyBookmarks: { oldValue: store.offerCompanyBookmarks } }, "local");
  assert.equal(nodes.count.textContent, "共 0 条");
  assert.equal(writes.length, 0);
});

test("打开浮窗期间较早的读取结果不会覆盖后到的状态变更", async () => {
  const { context, store, nodes, storageChanged } = setup();
  store.offerCompanyBookmarks[0].phase = "active";
  const pending = context.refreshBookmarks();
  storageChanged({ offerCompanyBookmarks: { newValue: [{ ...store.offerCompanyBookmarks[0], phase: "ended" }] } }, "local");
  await pending;
  assert.match(nodes.list.innerHTML, />已结束<\/span>/);
  assert.match(nodes.list.innerHTML, /分组：银行/);
});

test("个人同步仍能在更新标签时刷新未改动的输入，保留手填草稿", async () => {
  const { context, store, nodes, storageChanged } = setup();
  await context.refreshBookmarks();
  context.editBookmark("a");
  nodes.company.value = "手动修改";
  const oldValue = store.offerCompanyBookmarks;
  const newValue = [{ ...oldValue[0], company: "同步公司", stage: "offer", phase: "ended" }];
  storageChanged({ offerCompanyBookmarks: { oldValue, newValue }, offerPersonalSyncBaseline: { newValue: {} } }, "local");
  assert.equal(nodes.status.value, "offer");
  assert.equal(nodes.company.value, "手动修改");
  assert.match(nodes.list.innerHTML, /同步公司.*>已结束<\/span>/);
});

test("浮窗阶段更新持久记录时间和原阶段，失败重试或重复保存不制造历史", async () => {
  const { context, nodes, store, failSave } = setup();
  await context.refreshBookmarks(); context.editBookmark("a");
  nodes.status.value = "screening";
  failSave();
  await context.saveBookmarkFromForm();
  assert.equal(store.offerCompanyBookmarks[0].stage, "interview");
  assert.equal(store.offerCompanyBookmarks[0].history, undefined);
  failSave(false);
  const before = Date.now();
  await context.saveBookmarkFromForm();
  let saved = store.offerCompanyBookmarks[0];
  assert.equal(saved.history.length, 1);
  assert.equal(saved.history[0].from, "interview"); assert.equal(saved.history[0].to, "screening");
  assert.ok(saved.history[0].at >= before && saved.history[0].at <= Date.now());
  assert.equal(saved.historyStartedAt, saved.history[0].at); assert.equal(saved.createdAt, 100);
  await context.saveBookmarkFromForm();
  assert.equal(store.offerCompanyBookmarks[0].history.length, 1);
  nodes.status.value = "assessment";
  await context.saveBookmarkFromForm();
  saved = store.offerCompanyBookmarks[0];
  assert.equal(saved.history.length, 2);
  assert.equal(saved.history[1].from, "screening"); assert.equal(saved.history[1].to, "assessment");
});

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
  assert.equal(nodes.group.value, "tech"); assert.equal(nodes.save.disabled, false);
});

test("选择未分组移除原归属，取消编辑和无分组新增默认未分组", async () => {
  const { context, nodes, store } = setup();
  await context.refreshBookmarks(); context.editBookmark("a"); context.resetBookmarkEditor();
  assert.equal(nodes.group.value, ""); assert.equal(nodes.company.value, "");
  context.editBookmark("a"); nodes.group.value = ""; await context.saveBookmarkFromForm();
  assert.deepEqual(store.offerCompanyBookmarkGroups.flatMap((group) => group.bookmarkIds), []);
  store.offerCompanyBookmarkGroups = [];
  await context.refreshBookmarks(); context.resetBookmarkEditor(); context.setBookmarkForm({ company: "乙公司" });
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

test("已删组、已删记录和未确认的进行中重复岗位不写入，避免覆盖或复活", async () => {
  for (const scenario of ["group", "record", "duplicate"]) {
    const { context, nodes, store, writes, messages } = setup();
    await context.refreshBookmarks();
    if (scenario === "duplicate") {
      store.offerCompanyBookmarks[0].phase = "active";
      context.setBookmarkForm({ company: "甲公司" });
    }
    else context.editBookmark("a");
    if (scenario === "group") store.offerCompanyBookmarkGroups = [];
    if (scenario === "record") store.offerCompanyBookmarks = [];
    await context.saveBookmarkFromForm();
    assert.equal(writes.length, 0);
    if (scenario === "duplicate") assert.equal(nodes.round.querySelector("[data-round-action]").textContent, "再次投递");
    else assert.equal(messages.at(-1).error, true);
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

test("收藏后只改公司与资料会连续更新原记录，保留时间和分组", async () => {
  const { context, nodes, store, messages } = setup();
  await context.refreshBookmarks();
  context.setBookmarkForm({ company: "乙公司", position: "后端开发", url: "https://jobs.example/1" });
  nodes.group.value = "tech";
  await context.saveBookmarkFromForm();
  const original = clone(store.offerCompanyBookmarks.find((item) => item.company === "乙公司"));
  assert.equal(nodes.cancel.hidden, false);
  assert.equal(nodes.cancel.textContent, "新增收藏");
  // 模拟设置页在浮窗停留期间更改了未展示字段。
  Object.assign(store.offerCompanyBookmarks.find((item) => item.id === original.id), { location: "上海", phase: "ended" });
  nodes.company.value = "乙科技有限公司";
  nodes.note.value = "已联系HR";
  await context.saveBookmarkFromForm();
  nodes.company.value = "乙科技集团";
  await context.saveBookmarkFromForm();
  assert.equal(store.offerCompanyBookmarks.length, 2);
  const saved = store.offerCompanyBookmarks.find((item) => item.id === original.id);
  assert.equal(saved.company, "乙科技集团");
  assert.equal(saved.position, "后端开发");
  assert.equal(saved.note, "已联系HR");
  assert.equal(saved.createdAt, original.createdAt);
  assert.equal(saved.location, "上海");
  assert.equal(saved.phase, "ended");
  assert.deepEqual(store.offerCompanyBookmarkGroups[1].bookmarkIds, [original.id]);
  assert.equal(nodes.group.value, "tech");
  assert.match(messages.at(-1).text, /已更新/);
});

test("收藏后同公司换岗位新增记录，再改公司只更新新岗位且重复点击不增条目", async () => {
  const { context, nodes, store, writes, messages } = setup();
  await context.refreshBookmarks();
  context.setBookmarkForm({ company: "乙公司", position: "后端开发" });
  nodes.group.value = "tech";
  await context.saveBookmarkFromForm();
  const original = clone(store.offerCompanyBookmarks.find((item) => item.company === "乙公司"));
  nodes.position.value = "前端开发";
  await Promise.all([context.saveBookmarkFromForm(), context.saveBookmarkFromForm()]);
  assert.equal(writes.length, 2);
  assert.equal(store.offerCompanyBookmarks.length, 3);
  assert.deepEqual(store.offerCompanyBookmarks.find((item) => item.id === original.id), original);
  const secondId = store.offerCompanyBookmarks.find((item) => item.position === "前端开发").id;
  assert.notEqual(secondId, original.id);
  assert.deepEqual(store.offerCompanyBookmarkGroups[1].bookmarkIds, [original.id, secondId]);
  assert.match(messages.at(-1).text, /已收藏/);
  nodes.company.value = "乙集团";
  await context.saveBookmarkFromForm();
  await context.saveBookmarkFromForm();
  assert.equal(store.offerCompanyBookmarks.length, 3);
  assert.equal(store.offerCompanyBookmarks.find((item) => item.id === secondId).company, "乙集团");
  assert.equal(store.offerCompanyBookmarks.find((item) => item.id === original.id).company, "乙公司");
  assert.equal(nodes.count.textContent, "共 3 条");
});

test("岗位比较清理空白和大小写，未填岗位补为新岗位时可以另存", async () => {
  const { context, nodes, store } = setup();
  await context.refreshBookmarks();
  context.setBookmarkForm({ company: "乙公司", position: "Frontend Engineer" });
  await context.saveBookmarkFromForm();
  nodes.company.value = "乙集团";
  nodes.position.value = " frontend\n engineer ";
  await context.saveBookmarkFromForm();
  assert.equal(store.offerCompanyBookmarks.length, 2);
  nodes.position.value = "";
  await context.saveBookmarkFromForm();
  nodes.position.value = "后端开发";
  await context.saveBookmarkFromForm();
  assert.deepEqual(store.offerCompanyBookmarks.filter((item) => item.company === "乙集团").map((item) => item.position), ["frontend engineer", "", "后端开发"]);
});

test("列表显式编辑可直接改岗位，同公司其他岗位不冲突但相同岗位拒绝", async () => {
  const { context, nodes, store, writes, messages } = setup();
  store.offerCompanyBookmarks.push({ id: "b", company: "甲公司", position: "前端开发" });
  await context.refreshBookmarks();
  context.editBookmark("a");
  nodes.position.value = "后端开发";
  await context.saveBookmarkFromForm();
  assert.equal(store.offerCompanyBookmarks.length, 2);
  assert.equal(store.offerCompanyBookmarks.find((item) => item.id === "a").position, "后端开发");
  context.editBookmark("a");
  nodes.position.value = "前端开发";
  await context.saveBookmarkFromForm();
  assert.equal(writes.length, 1);
  assert.match(messages.at(-1).text, /相同岗位已收藏过/);
  assert.equal(nodes.save.textContent, "保存修改");
  assert.equal(store.offerCompanyBookmarks.find((item) => item.id === "a").position, "后端开发");
});

test("连续收藏的改名冲突和保存失败保留关联，重试仍只更新原记录", async () => {
  const { context, nodes, store, writes, messages, failSave } = setup();
  await context.refreshBookmarks();
  context.setBookmarkForm({ company: "乙公司" });
  await context.saveBookmarkFromForm();
  const original = clone(store.offerCompanyBookmarks.find((item) => item.company === "乙公司"));
  nodes.company.value = "甲公司";
  await context.saveBookmarkFromForm();
  assert.equal(writes.length, 1);
  assert.match(messages.at(-1).text, /相同岗位已收藏过/);
  nodes.company.value = "乙集团";
  failSave();
  await context.saveBookmarkFromForm();
  assert.deepEqual(store.offerCompanyBookmarks.find((item) => item.id === original.id), original);
  assert.equal(nodes.company.value, "乙集团");
  failSave(false);
  await context.saveBookmarkFromForm();
  assert.equal(store.offerCompanyBookmarks.length, 2);
  assert.equal(store.offerCompanyBookmarks.find((item) => item.id === original.id).company, "乙集团");
});

test("新增收藏和删除清理上次关联，外部删除后的改名不会复活旧记录", async () => {
  const { context, nodes, store, writes, messages } = setup();
  await context.refreshBookmarks();
  context.setBookmarkForm({ company: "乙公司", position: "开发" });
  await context.saveBookmarkFromForm();
  const id = store.offerCompanyBookmarks.find((item) => item.company === "乙公司").id;
  context.resetBookmarkEditor();
  context.setBookmarkForm({ company: "丙公司", position: "开发" });
  await context.saveBookmarkFromForm();
  assert.equal(store.offerCompanyBookmarks.length, 3);
  const thirdId = store.offerCompanyBookmarks.find((item) => item.company === "丙公司").id;
  await context.deleteBookmark(thirdId);
  assert.equal(nodes.company.value, "");
  assert.equal(nodes.cancel.hidden, true);
  context.setBookmarkForm({ company: "丁公司", position: "开发" });
  await context.saveBookmarkFromForm();
  assert.equal(store.offerCompanyBookmarks.find((item) => item.id === id).company, "乙公司");
  store.offerCompanyBookmarks = store.offerCompanyBookmarks.filter((item) => item.company !== "丁公司");
  nodes.company.value = "丁集团";
  const previousWrites = writes.length;
  await context.saveBookmarkFromForm();
  assert.equal(writes.length, previousWrites);
  assert.match(messages.at(-1).text, /已删除/);
  assert.equal(store.offerCompanyBookmarks.some((item) => item.company === "丁集团"), false);
});
