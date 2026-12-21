import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import "../company-bookmarks.js";
import "../bookmark-notes.js";

const {
  GROUPS_STORAGE_KEY, STORAGE_KEY, normalizeBookmarkGroups, nameBookmarkGroup,
  assignBookmarkGroup, reorderBookmarkGroups, groupBookmarks, loadBookmarkGroups, saveBookmarkGroups,
  normalizeBookmark, upsertBookmark, filterBookmarks, exportBookmarksCsv,
  GROUP_COLOR_OPTIONS, STAGE_OPTIONS, PHASE_OPTIONS, saveBookmarkBoardState
} = globalThis.OfferCompanyBookmarks;

const fixtures = () => [
  { id: "bank", name: "银行", color: "blue", collapsed: false, bookmarkIds: ["a", "b"] },
  { id: "tech", name: "互联网", color: "purple", collapsed: false, bookmarkIds: ["c"] }
];
const cards = () => [
  normalizeBookmark({ id: "a", company: "甲银行", stage: "submitted" }, 100),
  normalizeBookmark({ id: "b", company: "乙银行", stage: "interview" }, 200),
  normalizeBookmark({ id: "c", company: "丙科技", stage: "submitted" }, 300),
  normalizeBookmark({ id: "d", company: "丁公司", stage: "submitted" }, 400)
];

test("旧记录无分组数据仍完整归入未分组，异常分组数据安全归一化", () => {
  assert.deepEqual(normalizeBookmarkGroups(null), []);
  assert.deepEqual(groupBookmarks(cards(), null).map((group) => [group.name, group.cards.length]), [["未分组", 4]]);
  const normalized = normalizeBookmarkGroups([
    null, {}, { id: "one", name: "  银行\n企业  ", collapsed: "false", bookmarkIds: ["a", "a", null, 2] },
    { id: "one", name: "重复 ID" }, { id: "two", name: "银行 企业" },
    { id: "three", name: "科技", collapsed: true, bookmarkIds: ["a", "b"] }
  ]);
  assert.deepEqual(normalized, [
    { id: "one", name: "银行 企业", color: "blue", collapsed: false, bookmarkIds: ["a"] },
    { id: "three", name: "科技", color: "purple", collapsed: true, bookmarkIds: ["b"] }
  ]);
});

test("分组可创建和重命名，空白或重复名称被拒绝，归属和收起状态保留", () => {
  const original = fixtures();
  const created = nameBookmarkGroup(original, "  重点关注  ");
  assert.equal(created.length, 3);
  assert.equal(created[2].name, "重点关注");
  assert.equal(original.length, 2);
  const renamed = nameBookmarkGroup([{ ...original[0], collapsed: true }], "国有银行", "bank");
  assert.deepEqual(renamed[0], { ...original[0], name: "国有银行", collapsed: true });
  assert.throws(() => nameBookmarkGroup(original, " \n "), /填写分组名称/);
  assert.throws(() => nameBookmarkGroup(original, "银行"), /同名分组/);
  assert.throws(() => nameBookmarkGroup(original, "互联网", "bank"), /同名分组/);
  assert.throws(() => nameBookmarkGroup(original, "新组", "missing"), /不存在/);
  assert.equal(nameBookmarkGroup([], "长".repeat(60))[0].name.length, 40);
});

test("移动记录只有一个归属，可移回未分组，未知目标不会清空原分组", () => {
  const original = fixtures();
  const moved = assignBookmarkGroup(original, "a", "tech");
  assert.deepEqual(moved[0].bookmarkIds, ["b"]);
  assert.deepEqual(moved[1].bookmarkIds, ["c", "a"]);
  assert.deepEqual(original[0].bookmarkIds, ["a", "b"]);
  assert.deepEqual(assignBookmarkGroup(moved, "a").flatMap((group) => group.bookmarkIds), ["b", "c"]);
  assert.throws(() => assignBookmarkGroup(original, "a", "missing"), /不存在/);
});

test("删除组保留所有投递记录并回到未分组，已删除记录 ID 不生成空卡片", () => {
  const list = cards();
  const remaining = fixtures().filter((group) => group.id !== "bank");
  const grouped = groupBookmarks(list, remaining);
  assert.deepEqual(grouped[1].cards.map((card) => card.id), ["a", "b", "d"]);
  assert.equal(grouped.flatMap((group) => group.cards).length, list.length);
  const stale = groupBookmarks(list.filter((card) => card.id !== "a"), fixtures());
  assert.deepEqual(stale[0].cards.map((card) => card.id), ["b"]);
});

test("阶段、搜索和状态筛选后分组计数仍正确，折叠不影响导出范围", () => {
  const groups = fixtures().map((group) => ({ ...group, collapsed: true }));
  const visible = filterBookmarks(cards(), { phase: "active", stage: "submitted", query: "银行" });
  const grouped = groupBookmarks(visible, groups);
  assert.equal(grouped.length, 1);
  assert.equal(grouped[0].cards.length, 1);
  assert.equal(grouped[0].cards[0].id, "a");
  assert.match(exportBookmarksCsv(visible), /甲银行/);
  assert.doesNotMatch(exportBookmarksCsv(visible), /乙银行/);
});

test("浮窗更新、跨阶段拖动不丢失分组归属", () => {
  let list = cards();
  const groups = fixtures();
  // 浮窗仅传原有投递字段；分组不依赖记录的归一化字段。
  list = upsertBookmark(list, { id: "a", company: "甲银行", stage: "assessment", note: "准备笔试" }, 500);
  list = upsertBookmark(list, { ...list.find((item) => item.id === "a"), stage: "interview" }, 600);
  const bank = groupBookmarks(list, groups).find((group) => group.id === "bank");
  assert.deepEqual(bank.cards.map((card) => card.id), ["a", "b"]);
  assert.equal(bank.cards[0].stage, "interview");
});

test("分组名称、归属、折叠状态独立本地存取，不覆盖投递记录", async () => {
  const memory = new Map([[STORAGE_KEY, cards()]]);
  globalThis.chrome = { storage: { local: {
    get(keys, callback) { callback(Object.fromEntries(keys.map((key) => [key, memory.get(key)]))); },
    set(values, callback) { Object.entries(values).forEach(([key, value]) => memory.set(key, value)); callback(); }
  } } };
  try {
    assert.deepEqual(await loadBookmarkGroups(), []);
    const groups = fixtures().map((group) => ({ ...group, collapsed: true }));
    await saveBookmarkGroups(groups);
    assert.deepEqual(await loadBookmarkGroups(), groups);
    assert.equal(memory.get(STORAGE_KEY).length, 4);
    assert.ok(memory.has(GROUPS_STORAGE_KEY));
  } finally { delete globalThis.chrome; }
});

test("分组存储错误拒绝 Promise，不误报保存成功", async () => {
  globalThis.chrome = { runtime: {}, storage: { local: {
    get(keys, callback) { globalThis.chrome.runtime.lastError = { message: "读取失败" }; callback({}); delete globalThis.chrome.runtime.lastError; },
    set(values, callback) { globalThis.chrome.runtime.lastError = { message: "空间不足" }; callback(); delete globalThis.chrome.runtime.lastError; }
  } } };
  try {
    await assert.rejects(loadBookmarkGroups(), /读取失败/);
    await assert.rejects(saveBookmarkGroups(fixtures()), /空间不足/);
    await assert.rejects(saveBookmarkBoardState(cards(), fixtures()), /空间不足/);
  } finally { delete globalThis.chrome; }
});

const app = await readFile(new URL("../app.js", import.meta.url), "utf8");
function groupUiContext(groups, extra = {}) {
  const context = vm.createContext({
    OfferBookmarkNotes: globalThis.OfferBookmarkNotes, bookmarkGroups: groups, groupBookmarks, assignBookmarkGroup, reorderBookmarkGroups, nameBookmarkGroup,
    bookmarks: cards(), BOOKMARK_GROUP_COLOR_OPTIONS: GROUP_COLOR_OPTIONS,
    BOOKMARK_STAGE_OPTIONS: STAGE_OPTIONS, upsertBookmark,
    bookmarkGroupSaveQueue: Promise.resolve(true), bookmarkGroupsSaving: false,
    draggedGroupRecordId: "", draggedBookmarkGroupId: "", renamingBookmarkGroupId: "", suppressGroupCardClick: false, groupDragTarget: null,
    groupScope: null, groupScrollFrame: 0, groupScrollSpeed: 0, trackerUndo: [], groupSelection: new Set(), groupResults: [],
    loadBookmarks: async () => context.bookmarks, loadBookmarkGroups: async () => context.bookmarkGroups,
    moveDialog: { open: false }, directorySearch: {value:""}, currentGroupPanel: {innerHTML:"",querySelectorAll:()=>[]},
    bookmarkGroupManagerList: { querySelectorAll:()=>[], getBoundingClientRect:()=>({top:0,bottom:400,height:400}) },
    bookmarkGroupRecords: { querySelectorAll:()=>[] }, bookmarkGroupSearch:{value:""}, filterBookmarks,
    document: {querySelector:()=>({})},
    stageBadge: s=>s, renderCard: (card, mode="board") => `<article data-mode="${mode}">${card.company}</article>`,
    saveBookmarkGroups: async () => {}, saveBookmarkBoardState: async () => {}, renderBookmarks: () => {}, setBookmarkMessage: () => {},
    ...extra
  });
  vm.runInContext(app.slice(app.indexOf("function escapeHtml("), app.indexOf("function getOptions(")), context);
  vm.runInContext(app.slice(app.indexOf("function bookmarkGroupId("), app.indexOf("function renderBoardColumn(")), context);
  return context;
}

test("完整看板的分组支持计数、折叠与安全转义", () => {
  const context = groupUiContext([{ ...fixtures()[0], name: '<银行 "组">', collapsed: true }]);
  const collapsed = context.renderBookmarkGroups(groupBookmarks(cards().slice(0, 2), context.bookmarkGroups), "submitted");
  assert.match(collapsed, /aria-expanded="false"/);
  assert.match(collapsed, /<b>2<\/b>/);
  assert.match(collapsed, /&lt;银行 &quot;组&quot;&gt;/);
  assert.doesNotMatch(collapsed, /甲银行|<article/);
  assert.match(collapsed, /aria-controls="bookmark-group-submitted-0"/);
  context.bookmarkGroups[0].collapsed = false;
  const expanded = context.renderBookmarkGroups(groupBookmarks(cards(), context.bookmarkGroups), "submitted");
  assert.match(expanded, /aria-expanded="true"/);
  assert.match(expanded, /<article data-mode="board">甲银行<\/article>/);
  assert.equal(context.bookmarkGroupId("a"), "bank");
});

test("连续分组操作串行保存，失败保留原数据且后续重试仍可完成", async () => {
  const notices = [];
  let fail = true;
  const context = groupUiContext(fixtures(), {
    saveBookmarkGroups: async () => { if (fail) { fail = false; throw new Error("空间不足"); } },
    setBookmarkMessage: (text, error) => notices.push([text, error])
  });
  assert.equal(await context.moveBookmarkToGroup("a", "tech"), false);
  assert.equal(context.bookmarkGroupId("a"), "bank");
  assert.deepEqual(notices[0], ["分组保存失败：空间不足", true]);
  const first = context.moveBookmarkToGroup("a", "tech");
  const second = context.moveBookmarkToGroup("b", "tech");
  assert.equal(await first, true);
  assert.equal(await second, true);
  assert.equal(context.bookmarkGroupId("a"), "tech");
  assert.equal(context.bookmarkGroupId("b"), "tech");
  assert.equal(context.bookmarkGroupsSaving, false);
  // 同一记录快速移动两次时，第二次必须依据前一次保存后的归属判断。
  const toBank = context.moveBookmarkToGroup("a", "bank");
  const backToTech = context.moveBookmarkToGroup("a", "tech");
  await Promise.all([toBank, backToTech]);
  assert.equal(context.bookmarkGroupId("a"), "tech");
});

test("非扩展环境本地存储保留折叠状态，损坏数据安全回退", async () => {
  const memory = new Map();
  globalThis.localStorage = {
    getItem: (key) => memory.get(key),
    setItem: (key, value) => memory.set(key, value)
  };
  try {
    const groups = [{ ...fixtures()[0], collapsed: true }];
    await saveBookmarkGroups(groups);
    assert.deepEqual(await loadBookmarkGroups(), groups);
    memory.set(GROUPS_STORAGE_KEY, "broken JSON");
    assert.deepEqual(await loadBookmarkGroups(), []);
    globalThis.localStorage.setItem = () => { throw new Error("空间不足"); };
    await assert.rejects(saveBookmarkGroups(groups), /空间不足/);
  } finally { delete globalThis.localStorage; }
});

test("分组自动分配不同颜色，改名、移动、删除其他组后颜色保持稳定", () => {
  const first = nameBookmarkGroup([], "银行");
  const two = nameBookmarkGroup(first, "科技");
  assert.notEqual(two[0].color, two[1].color);
  const recolored = nameBookmarkGroup(two, "互联网", two[1].id, "rose");
  assert.equal(recolored[1].color, "rose");
  const moved = assignBookmarkGroup(recolored, "a", recolored[1].id);
  assert.equal(moved[1].color, "rose");
  const surviving = normalizeBookmarkGroups(moved.slice(1));
  assert.equal(surviving[0].color, "rose");
  assert.equal(nameBookmarkGroup(surviving, "重点科技", surviving[0].id)[0].color, "rose");
  assert.ok(GROUP_COLOR_OPTIONS.some((option) => option.value === normalizeBookmarkGroups([{ id: "old", name: "旧组", color: 'red" onmouseover="bad' }])[0].color));
});

function boardContext(groups, extra = {}) {
  const context = groupUiContext(groups, extra);
  vm.runInContext(app.slice(app.indexOf("function stageBadge("), app.indexOf("function stageSelectMarkup(")), context);
  vm.runInContext(app.slice(app.indexOf("function renderBoardColumn("), app.indexOf("function offerWheatMarkup(")), context);
  vm.runInContext(app.slice(app.indexOf("async function moveBookmarkToStage("), app.indexOf("async function saveBookmarkFromForm(")), context);
  vm.runInContext(app.slice(app.indexOf("function bookmarkDropTarget("), app.indexOf("function clearDragState(")), context);
  return context;
}

test("完整看板跳过各栏空分组，空阶段保留拖放位置", () => {
  const groups = fixtures().map(g => ({...g, collapsed:g.id==="tech"}));
  const context = boardContext(groups);
  for (const stage of STAGE_OPTIONS.filter(o=>o.value!=="offer")) {
    const markup = context.renderBoardColumn(stage, groupBookmarks(cards(), groups, {includeEmpty:true}));
    assert.ok(markup.includes(context.stageBadge(stage.value)));
    assert.ok(markup.includes(`data-drop-stage="${stage.value}"`));
    assert.equal(markup.includes('data-group-toggle="tech"'), stage.value === "submitted");
    assert.equal(markup.includes('data-group-color="blue"'), ["submitted","interview"].includes(stage.value));
    assert.equal(markup.includes("暂无职位"), !["submitted","interview"].includes(stage.value));
    assert.doesNotMatch(markup, /data-drop-group|暂无记录/);
  }
});

test("在任意阶段拖到其他组或未分组内都只改进度，银行记录始终保留银行归属", async () => {
  const saves = [];
  const context = boardContext(fixtures(), {
    saveBookmarkBoardState: async (records, groups) => saves.push({ records, groups })
  });
  assert.equal(await context.moveBookmarkToStage("d", "submitted", "bank"), true);
  assert.equal(context.bookmarkGroupId("d"), "");
  assert.equal(context.bookmarks.find((item) => item.id === "d").stage, "submitted");
  assert.equal(await context.moveBookmarkToStage("a", "offer", "tech"), true);
  assert.equal(context.bookmarkGroupId("a"), "bank");
  assert.equal(context.bookmarks.find((item) => item.id === "a").stage, "offer");
  assert.equal(context.bookmarks.find((item) => item.id === "a").history.at(-1).to, "offer");
  const offerHistorySize = context.bookmarks.find((item) => item.id === "a").history.length;
  assert.equal(await context.moveBookmarkToStage("a", "offer", ""), true);
  assert.equal(context.bookmarks.find((item) => item.id === "a").history.length, offerHistorySize);
  assert.equal(context.bookmarkGroupId("a"), "bank");
  // 阶段栏标题与空白仍支持原来的跨阶段拖动，保留原分组。
  assert.equal(await context.moveBookmarkToStage("d", "interview"), true);
  assert.equal(context.bookmarkGroupId("d"), "");
  assert.equal(saves.length, 2);
  assert.ok(saves.every((save) => save.groups === undefined));
  for (const option of STAGE_OPTIONS) {
    await context.moveBookmarkToStage("a", option.value, "tech");
    assert.equal(context.bookmarkGroupId("a"), "bank");
    assert.equal(context.bookmarks.find((item) => item.id === "a").stage, option.value);
  }
});

test("拖放失败或目标阶段不存在时保留原有阶段和分组，后续可重试", async () => {
  let fail = true;
  const context = boardContext(fixtures(), {
    saveBookmarkBoardState: async () => { if (fail) throw new Error("空间不足"); }
  });
  assert.equal(await context.moveBookmarkToStage("a", "offer", "tech"), false);
  assert.equal(context.bookmarkGroupId("a"), "bank");
  assert.equal(context.bookmarks.find((item) => item.id === "a").stage, "submitted");
  assert.equal(context.bookmarks.find((item) => item.id === "a").history.length, 0);
  fail = false;
  assert.equal(await context.moveBookmarkToStage("a", "missing"), false);
  assert.equal(context.bookmarks.find((item) => item.id === "a").stage, "submitted");
  assert.equal(await context.moveBookmarkToStage("a", "offer", "tech"), true);
  assert.equal(context.bookmarkGroupId("a"), "bank");
  assert.equal(context.bookmarks.find((item) => item.id === "a").history.length, 1);
});

test("扩展看板拖动只写记录，不写入或覆盖分组存储", async () => {
  let values;
  let count = 0;
  globalThis.chrome = { storage: { local: { set(next, callback) { count += 1; values = next; callback(); } } } };
  try {
    const records = upsertBookmark(cards(), { ...cards()[0], stage: "offer" });
    await saveBookmarkBoardState(records);
    assert.equal(count, 1);
    assert.equal(values[STORAGE_KEY].find((item) => item.id === "a").stage, "offer");
    assert.equal(Object.hasOwn(values, GROUPS_STORAGE_KEY), false);
  } finally { delete globalThis.chrome; }
});

test("拖放落到嵌套组标题、空组或未分组内都解析为所在阶段栏", () => {
  const context = boardContext(fixtures());
  const column = { dataset: { dropStage: "offer" } };
  const group = { dataset: { dropGroup: "tech" } };
  const target = { closest: (selector) => selector === "[data-drop-stage]" ? column : group };
  assert.equal(context.bookmarkDropTarget(target).element, column);
  assert.equal(context.bookmarkDropTarget(target).groupId, undefined);
  group.dataset.dropGroup = "";
  assert.equal(context.bookmarkDropTarget(target).groupId, undefined);
  const background = { closest: (selector) => selector === "[data-drop-stage]" ? column : null };
  assert.equal(context.bookmarkDropTarget(background).element, column);
  assert.equal(context.bookmarkDropTarget(background).groupId, undefined);
  assert.equal(context.bookmarkDropTarget({ closest: () => null }), null);
});

test("实际拖放事件只高亮进度栏，银行卡片落到其他组内仍保留原组", async () => {
  const listeners = new Map();
  const element = (dataset) => {
    const classes = new Set();
    return { dataset, classes, classList: { add: (value) => classes.add(value), remove: (value) => classes.delete(value) }, contains: (node) => node?.dataset === dataset };
  };
  const column = element({ dropStage: "offer" });
  const bank = element({ dropGroup: "bank" });
  const tech = element({ dropGroup: "tech" });
  column.contains = (node) => [column, bank, tech].includes(node);
  const card = element({ id: "a" });
  card.getBoundingClientRect = () => ({ left: 100, top: 200, width: 220, height: 150 });
  const avatar = { closest: (selector) => selector === "[data-drag-card]" ? card : null };
  const payload = new Map([["text/uri-list", "https://example.com/favicon.ico"]]);
  let dragPreview;
  const dataTransfer = {
    types: ["application/x-offerrich-bookmark"],
    clearData: () => payload.clear(),
    setDragImage: (node, x, y) => { dragPreview = { node, x, y }; },
    setData: (type, value) => payload.set(type, value), getData: (type) => payload.get(type) || ""
  };
  const target = (group) => ({ closest: (selector) => selector === "[data-drop-stage]" ? column : group });
  const view = {
    classList: element({}).classList,
    style: { setProperty() {} },
    addEventListener: (type, callback) => listeners.set(type, callback),
    querySelectorAll: (selector) => [column, bank, tech, card].filter((node) =>
      selector.includes("is-drag-over") ? node.classes.has("is-drag-over") : node.classes.has("is-dragging"))
  };
  const context = boardContext(fixtures(), {
    bookmarkView: view, bookmarkViewMode: "board", draggedBookmarkId: "", dragOverTarget: null,
    window: { innerHeight: 800, setTimeout: (callback) => callback() }, suppressCardClick: true
  });
  vm.runInContext(app.slice(app.indexOf("function clearDragState("), app.indexOf("async function moveBookmarkToStage(")), context);
  vm.runInContext(app.slice(app.indexOf('bookmarkView.addEventListener("dragstart"'), app.indexOf('bookmarkView.addEventListener("dragend"')), context);
  const event = (group) => ({ target: target(group), preventDefault() {}, dataTransfer });
  listeners.get("dragstart")({ target: avatar, dataTransfer, clientX: 116, clientY: 222 });
  assert.equal(context.draggedBookmarkId, "a");
  assert.equal(payload.get("application/x-offerrich-bookmark"), "a");
  assert.equal(payload.has("text/uri-list"), false);
  assert.deepEqual(dragPreview, { node: card, x: 16, y: 22 });
  assert.doesNotMatch(app, /class="stage-avatar"[^>]*draggable="true"/);
  assert.equal(card.classes.has("is-dragging"), true);
  listeners.get("dragover")(event(bank));
  assert.equal(column.classes.has("is-drag-over"), true);
  assert.equal(bank.classes.has("is-drag-over"), false);
  listeners.get("dragover")(event(tech));
  assert.equal(bank.classes.has("is-drag-over"), false);
  assert.equal(tech.classes.has("is-drag-over"), false);
  listeners.get("dragleave")({ target: target(tech), relatedTarget: tech });
  assert.equal(column.classes.has("is-drag-over"), true);
  context.draggedBookmarkId = "";
  // 内存拖动标识不可用时仍能从同页卡片的专用载荷恢复，不接受外部普通文本。
  listeners.get("drop")(event(tech));
  await context.bookmarkGroupSaveQueue;
  assert.equal(context.bookmarkGroupId("a"), "bank");
  assert.equal(context.bookmarks.find((item) => item.id === "a").stage, "offer");
  assert.equal(tech.classes.has("is-drag-over"), false);
  assert.equal(column.classes.has("is-drag-over"), false);
  assert.equal(context.draggedBookmarkId, "");
  assert.equal(context.suppressCardClick, false);
  assert.equal(card.classes.has("is-dragging"), false);
  listeners.get("drop")({ ...event(bank), dataTransfer: { getData: (type) => type === "text/plain" ? "a" : "" } });
  await context.bookmarkGroupSaveQueue;
  assert.equal(context.bookmarkGroupId("a"), "bank");
});

test("未分组达到六条显示温馨提示，低于六条或筛选排除后不显示", () => {
  const text = { textContent: "" };
  const hint = { hidden: true, querySelector: () => text };
  const context = boardContext([], { bookmarkGroupingHint: hint });
  vm.runInContext(app.slice(app.indexOf("function renderBookmarkGroupingHint("), app.indexOf("function setBookmarkEditorMessage(")), context);
  const list = Array.from({ length: 7 }, (_, index) => normalizeBookmark({ id: `r${index}`, company: `测试公司${index}` }));
  context.renderBookmarkGroupingHint(groupBookmarks(list.slice(0, 5), context.bookmarkGroups));
  assert.equal(hint.hidden, true);
  context.renderBookmarkGroupingHint(groupBookmarks(list.slice(0, 6), context.bookmarkGroups));
  assert.equal(hint.hidden, false);
  assert.match(text.textContent, /6 条记录未分组/);
  context.bookmarkGroups = [{ id: "bank", name: "银行", bookmarkIds: ["r0", "r1"], color: "blue" }];
  context.renderBookmarkGroupingHint(groupBookmarks(list, context.bookmarkGroups));
  assert.equal(hint.hidden, true);
  assert.equal(text.textContent, "");
});

test("分组网格和卡片限制内容宽度，日期信息可换行，不靠裁切遮住菜单", async () => {
  const css = await readFile(new URL("../styles.css", import.meta.url), "utf8");
  const rule = (selector) => css.slice(css.indexOf(`${selector} {`)).split("}")[0];
  assert.match(rule(".bookmark-group-body"), /grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  assert.match(rule(".tracker-board"), /grid-auto-columns:\s*minmax\(0,\s*1fr\)/);
  assert.doesNotMatch(rule(".tracker-board"), /overflow-x:\s*(auto|scroll)|minmax\(\s*\d+px/);
  for (const selector of [".bookmark-card-group", ".stage-card", ".board-col-body"]) {
    assert.match(rule(selector), /min-width:\s*0/);
    assert.doesNotMatch(rule(selector), /overflow:\s*hidden/);
  }
  assert.match(rule(".stage-card-foot"), /flex-wrap:\s*wrap/);
});

test("左右分组页显示岗位以区分同名公司，搜索职位仍保留空组目标", () => {
  const records = cards().map((bookmark, index) => ({ ...bookmark, phase: PHASE_OPTIONS[index % PHASE_OPTIONS.length].value, position: "隐藏岗位", location: "隐藏地点" }));
  records[0].company = '<银行 "甲">';
  const output = { innerHTML: "", querySelector: () => null, querySelectorAll:()=>[] };
  const search = { value: "" };
  const groups = [...fixtures(), { id: "empty", name: "空组", color: "teal", collapsed: true, bookmarkIds: [] }];
  const context = groupUiContext(groups, {
    bookmarks: records, filterBookmarks, bookmarkGroupSearch: search, bookmarkGroupRecords: output
  });
  context.renderBookmarkGroupManager();
  assert.equal((output.innerHTML.match(/data-group-record=/g) || []).length, 4);
  assert.equal((context.bookmarkGroupManagerList.innerHTML.match(/data-group-target=/g) || []).length, 4);
  assert.match(output.innerHTML, /&lt;银行 &quot;甲&quot;&gt;/);
  assert.match(output.innerHTML, /draggable="true"/);
  assert.match(output.innerHTML, /隐藏岗位 · 隐藏地点/);
  assert.ok(context.bookmarkGroupManagerList.innerHTML.indexOf('data-group-target=""') < context.bookmarkGroupManagerList.innerHTML.indexOf('data-group-target="bank"'));
  search.value = "乙银行";
  context.renderBookmarkGroupRecords();
  assert.equal((output.innerHTML.match(/data-group-record=/g) || []).length, 1);
  assert.equal((context.bookmarkGroupManagerList.innerHTML.match(/data-group-target=/g) || []).length, 4);
  assert.match(output.innerHTML, /data-group-record="b"/);
  search.value = "没有这条记录";
  context.renderBookmarkGroupRecords();
  assert.match(output.innerHTML, /没有匹配/);
  assert.equal((context.bookmarkGroupManagerList.innerHTML.match(/data-group-target=/g) || []).length, 4);
});

function groupingDragContext(extra = {}) {
  const listeners = new Map();
  const classes = () => {
    const values = new Set();
    return { add: (...items) => items.forEach((value) => values.add(value)), remove: (...items) => items.forEach((value) => values.delete(value)), contains: (value) => values.has(value) };
  };
  const card = { dataset: { groupRecord: "a" }, classList: classes(), setAttribute() {} };
  const target = { dataset: { groupTarget: "tech" }, classList: classes(), contains: () => false };
  const payload = new Map();
  const transfer = { types: [], setData(type, value) { payload.set(type, value); this.types.push(type); }, getData: (type) => payload.get(type) || "" };
  const timers = [];
  const context = groupUiContext(fixtures(), {
    window: { setTimeout: (callback) => timers.push(callback) },
    draggedGroupRecordId: "", draggedBookmarkGroupId: "", renamingBookmarkGroupId: "", suppressGroupCardClick: false, groupDragTarget: null,
    bookmarkGroupsView: { addEventListener: (type, callback) => listeners.set(type, callback) },
    bookmarkGroupRecords: { querySelectorAll: selector => selector === ".is-dragging" ? [card] : [] }, ...extra
  });
  vm.runInContext(app.slice(app.indexOf('bookmarkGroupsView.addEventListener("dragstart"'), app.indexOf('bookmarkFilter.addEventListener("change"')), context);
  const event = (node) => ({ target: { closest: () => node }, dataTransfer: transfer, prevented: false, preventDefault() { this.prevented = true; } });
  return { context, listeners, card, target, transfer, event, timers };
}

test("独立分组页拖入、跨组和移回未分组只保存归属，失败保留原分组", async () => {
  let failed = false;
  let saves = 0;
  const { context, listeners, card, target, transfer, event } = groupingDragContext({
    saveBookmarkGroups: async () => { saves += 1; if (failed) throw new Error("空间不足"); },
    saveBookmarkBoardState: async () => { throw new Error("不应修改进度"); }
  });
  const originalRecords = JSON.stringify(context.bookmarks);
  listeners.get("dragstart")(event(card));
  assert.equal(transfer.getData("application/x-offerrich-group-record"), "a");
  assert.equal(transfer.getData("application/x-offerrich-bookmark"), "");
  const over = event(target);
  listeners.get("dragover")(over);
  assert.equal(over.prevented, true);
  assert.equal(target.classList.contains("is-drag-over"), true);
  listeners.get("drop")(event(target));
  await context.bookmarkGroupSaveQueue;
  assert.equal(context.bookmarkGroupId("a"), "tech");
  assert.equal(context.draggedGroupRecordId, "");
  assert.equal(card.classList.contains("is-dragging"), false);
  assert.equal(target.classList.contains("is-drag-over"), false);
  failed = true;
  target.dataset.groupTarget = "bank";
  listeners.get("drop")(event(target)); // 可从专用载荷恢复 ID。
  await context.bookmarkGroupSaveQueue;
  assert.equal(context.bookmarkGroupId("a"), "tech");
  failed = false;
  target.dataset.groupTarget = "";
  listeners.get("drop")(event(target));
  await context.bookmarkGroupSaveQueue;
  assert.equal(context.bookmarkGroupId("a"), "");
  assert.equal(JSON.stringify(context.bookmarks), originalRecords);
  assert.equal(saves, 3);
});

test("分组页不接纳看板拖动或普通文本，空组可接收，拖动结束清理高亮", async () => {
  const { context, listeners, card, target, transfer, event } = groupingDragContext();
  transfer.setData("application/x-offerrich-bookmark", "a");
  transfer.setData("text/plain", "a");
  const over = event(target);
  listeners.get("dragover")(over);
  listeners.get("drop")(event(target));
  await context.bookmarkGroupSaveQueue;
  assert.equal(over.prevented, false);
  assert.equal(context.bookmarkGroupId("a"), "bank");
  context.bookmarkGroups.push({ id: "empty", name: "空组", color: "teal", collapsed: true, bookmarkIds: [] });
  target.dataset.groupTarget = "empty";
  listeners.get("dragstart")(event(card));
  listeners.get("dragover")(event(target));
  listeners.get("dragend")();
  assert.equal(context.draggedGroupRecordId, "");
  assert.equal(target.classList.contains("is-drag-over"), false);
  listeners.get("drop")(event(target));
  await context.bookmarkGroupSaveQueue;
  assert.equal(context.bookmarkGroupId("a"), "empty");
});

function attachEditor(context) {
  const drawerListeners = new Map();
  const fields = { focus() {} };
  const bodyClasses = new Set();
  Object.assign(context, {
    OfferBookmarkNotes: { ...globalThis.OfferBookmarkNotes, mount() {} },
    OfferInterviewFlow: { mount() {} },
    editingBookmarkId: "", bookmarkEditDrawerAvatar: { dataset: {}, classList: { remove() {} }, querySelector: () => null }, bookmarkEditDrawerSummary: {},
    bookmarkEditDrawer: { hidden: true, addEventListener: (type, callback) => drawerListeners.set(type, callback) },
    bookmarkEditDrawerPanel: { focus() {} },
    bookmarkEditDrawerContent: { innerHTML: "", querySelector: () => fields, replaceChildren() { this.innerHTML = ""; } },
    document: { body: { classList: { add: (value) => bodyClasses.add(value), remove: (value) => bodyClasses.delete(value) } },
      querySelectorAll: () => [], querySelector: () => null },
    closeAllCardMenus() {}, editorFormMarkup: (bookmark) => `<form>${bookmark.company}</form>`,
    bookmarkDetailHeroMarkup: (bookmark) => `<div>${bookmark.company}</div>`,
    bookmarkIconMarkup: (bookmark) => `<span>${bookmark.company.charAt(0)}</span>`
  });
  vm.runInContext(app.slice(app.indexOf("function openBookmarkEditor("), app.indexOf("function bookmarkDropTarget(")), context);
  vm.runInContext(app.slice(app.indexOf('bookmarkEditDrawer.addEventListener("submit"'), app.indexOf('bookmarkView.addEventListener("submit"')), context);
  return { drawerListeners, bodyClasses };
}

function attachGroupClick(context) {
  vm.runInContext(app.slice(app.indexOf('bookmarkGroupsView.addEventListener("click"'), app.indexOf('// 换组拖动只属于独立设置页')), context);
}

test("分组页点击公司卡片打开共享编辑面板，保存更新记录和公司卡片且保留归属", async () => {
  const { context, listeners, card } = groupingDragContext();
  const { drawerListeners, bodyClasses } = attachEditor(context);
  attachGroupClick(context);
  listeners.get("click")({ target: { closest: (selector) => selector === "[data-group-record]" ? card : null } });
  assert.equal(context.editingBookmarkId, "a");
  assert.equal(context.bookmarkEditDrawer.hidden, false);
  assert.equal(context.bookmarkEditDrawerAvatar.innerHTML, "<span>甲</span>");
  assert.equal(bodyClasses.has("drawer-open"), true);
  const originalGroups = JSON.stringify(context.bookmarkGroups);
  const notices = [];
  let savedRecords;
  let updatedCompany;
  Object.assign(context, {
    findSameBookmark: globalThis.OfferCompanyBookmarks.findSameBookmark,
    saveBookmarks: async (records) => { savedRecords = records; },
    renderBookmarks: () => { updatedCompany = context.bookmarks.find((record) => record.id === "a").company; },
    setBookmarkMessage: (text) => notices.push(text), setBookmarkEditorMessage() {}
  });
  vm.runInContext(app.slice(app.indexOf("async function saveBookmarkEdit("), app.indexOf("async function handleCardAction(")), context);
  const values = { company: "新银行名称", position: "产品经理", location: "北京", stage: "interview", phase: "ended", companyType: "private", applicationType: "social", url: "", note: "已联系" };
  const form = { dataset: { editForm: "a" }, elements: Object.fromEntries(Object.entries(values).map(([key, value]) => [key, { value }])) };
  let prevented = false;
  drawerListeners.get("submit")({ target: { closest: () => form }, preventDefault() { prevented = true; } });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(prevented, true);
  assert.equal(savedRecords.find((record) => record.id === "a").company, "新银行名称");
  assert.equal(savedRecords.find((record) => record.id === "a").stage, "interview");
  assert.equal(updatedCompany, "新银行名称");
  assert.equal(context.bookmarkEditDrawer.hidden, false);
  assert.equal(bodyClasses.has("drawer-open"), true);
  assert.equal(JSON.stringify(context.bookmarkGroups), originalGroups);
  assert.equal(notices.length, 0);
});

test("设置页编辑同公司不同岗位保留原ID，相同岗位冲突不会覆盖", async () => {
  const { context } = groupingDragContext();
  context.bookmarks = [
    normalizeBookmark({ id: "a", company: "甲公司", position: "前端开发", createdAt: 100 }),
    normalizeBookmark({ id: "b", company: "甲公司", position: "后端开发", createdAt: 200 })
  ];
  let saves = 0;
  const errors = [];
  Object.assign(context, {
    findSameBookmark: globalThis.OfferCompanyBookmarks.findSameBookmark,
    saveBookmarks: async () => { saves++; }, closeBookmarkEditor() {}, renderBookmarks() {}, setBookmarkMessage() {},
    setBookmarkEditorMessage: (_form, message) => errors.push(message)
  });
  vm.runInContext(app.slice(app.indexOf("async function saveBookmarkEdit("), app.indexOf("async function handleCardAction(")), context);
  const values = { company: "甲公司", position: "算法开发", location: "北京", stage: "interview", phase: "active", companyType: "private", applicationType: "autumn_recruitment", url: "", note: "更新" };
  const form = { dataset: { editForm: "a" }, elements: Object.fromEntries(Object.entries(values).map(([key, value]) => [key, { value }])) };
  await context.saveBookmarkEdit(form);
  assert.equal(saves, 1);
  assert.equal(context.bookmarks.length, 2);
  assert.equal(context.bookmarks.find((item) => item.id === "a").position, "算法开发");
  assert.equal(context.bookmarks.find((item) => item.id === "a").createdAt, 100);
  form.elements.position.value = "后端开发";
  await context.saveBookmarkEdit(form);
  assert.equal(saves, 1);
  assert.match(errors.at(-1), /相同岗位已存在/);
  assert.equal(context.bookmarks.find((item) => item.id === "a").position, "算法开发");
});

test("添加申请按所选阶段提示，同公司新岗位可添加，同岗位提示再次投递且不清空输入", async () => {
  let resets = 0;
  let saves = 0;
  const messages = [];
  const values = { Company: "甲公司", Position: "后端开发", Location: "北京", Status: "submitted", CompanyType: "", ApplicationType: "", Url: "", Note: "" };
  const context = vm.createContext({
    OfferBookmarkNotes: globalThis.OfferBookmarkNotes,
    ...Object.fromEntries(Object.entries(values).map(([key, value]) => [`bookmark${key}`, { value }])),
    bookmarks: [normalizeBookmark({ id: "a", company: "甲公司", position: "前端开发" })],
    BOOKMARK_STAGE_OPTIONS: STAGE_OPTIONS,
    loadBookmarks: async () => context.bookmarks, planBookmarkAddition: globalThis.OfferCompanyBookmarks.planBookmarkAddition,
    bookmarkRoundChoice: {}, bookmarkModal: { open: true }, submitDialog: (_modal, save) => save(),
    showBookmarkRoundNotice(_panel, plan, actions) { context.choice = { plan, actions }; },
    saveBookmarks: async () => { saves++; }, bookmarkForm: { reset() { resets++; } },
    closeBookmarkModal() {}, renderBookmarks() {}, setBookmarkMessage: message => messages.push(message), setModalMessage: message => messages.push(message)
  });
  vm.runInContext(app.slice(app.indexOf("async function saveBookmarkFromForm("), app.indexOf("function openBookmarkModal(")), context);
  await context.saveBookmarkFromForm();
  assert.equal(messages.at(-1), "已添加「甲公司 · 后端开发」 · 已投递");
  assert.equal(context.bookmarks.length, 2);
  assert.equal(saves, 1);
  assert.equal(resets, 1);
  await context.saveBookmarkFromForm();
  assert.equal(context.bookmarks.length, 2);
  assert.equal(saves, 1);
  assert.equal(resets, 1);
  assert.equal(context.choice.plan.previous.id, context.bookmarks[1].id);
  const old = JSON.stringify(context.bookmarks);
  await context.choice.actions.confirm(context.choice.plan.token);
  assert.equal(context.bookmarks.length, 3);
  assert.equal(JSON.stringify(context.bookmarks.slice(0, 2)), old);
  assert.notEqual(context.bookmarks[2].id, context.bookmarks[1].id);
  for (const stage of STAGE_OPTIONS) {
    context.bookmarkPosition.value = "";
    context.bookmarkCompany.value = `企业 ${stage.value}`;
    context.bookmarkStatus.value = stage.value;
    await context.saveBookmarkFromForm();
    assert.equal(messages.at(-1), `已添加「企业 ${stage.value}」 · ${stage.label}`);
  }
});

test("添加申请在短期换季时自动新增，可撤销当前一轮并恢复历史统计", async t => {
  const B = globalThis.OfferCompanyBookmarks;
  const autumn = normalizeBookmark({ id: "autumn", company: "甲公司", position: "运营", stage: "interview", phase: "ended",
    applicationType: "autumn_recruitment", note: "上轮备注" });
  const store = { [B.STORAGE_KEY]: [autumn] };
  const previous = globalThis.chrome;
  globalThis.chrome = { storage: { local: {
    get(keys, callback) { callback(structuredClone(store)); },
    set(values, callback) { Object.assign(store, structuredClone(values)); callback(); }
  } } };
  t.after(() => { if (previous) globalThis.chrome = previous; else delete globalThis.chrome; });
  const values = { Company: "甲公司", Position: "运营", Location: "上海", Status: "submitted", CompanyType: "",
    ApplicationType: "spring_recruitment", Url: "", Note: "本轮备注" };
  const context = vm.createContext({
    ...B, OfferBookmarkNotes: globalThis.OfferBookmarkNotes,
    ...Object.fromEntries(Object.entries(values).map(([key, value]) => [`bookmark${key}`, { value }])),
    bookmarks: [], bookmarkGroups: [], bookmarkForm: { reset() {} }, bookmarkRoundNotice: {},
    showBookmarkRoundNotice(panel, plan, actions) { context.choice = { panel, plan, actions }; },
    closeBookmarkModal() {}, renderBookmarks() {}, setBookmarkMessage(text) { context.message = text; },
    openBookmarkEditor(id) { context.viewed = id; }
  });
  vm.runInContext(app.slice(app.indexOf("async function saveBookmarkFromForm("), app.indexOf("function openBookmarkModal(")), context);
  await context.saveBookmarkFromForm();
  const { plan, actions, panel } = context.choice;
  assert.equal(plan.automatic, true);
  assert.equal(panel, context.bookmarkRoundNotice);
  assert.equal(B.computeInsights(store[B.STORAGE_KEY]).flowStages[0].count, 2);
  assert.equal(store[B.STORAGE_KEY][1].note, "本轮备注");
  actions.open(plan.previous);
  assert.equal(context.viewed, "autumn");
  assert.equal(await actions.undo(plan.saved), true);
  assert.match(context.message, /已撤销/);
  assert.deepEqual(store[B.STORAGE_KEY], [autumn]);
  assert.equal(B.computeInsights(context.bookmarks).flowStages[0].count, 1);
});

test("分组卡片拖动不会误开编辑，拖动结束后点击恢复，遮罩和Escape可关闭", () => {
  const { context, listeners, card, timers, event } = groupingDragContext();
  const { drawerListeners } = attachEditor(context);
  attachGroupClick(context);
  const click = { target: { closest: (selector) => selector === "[data-group-record]" ? card : null } };
  listeners.get("dragstart")(event(card));
  listeners.get("click")(click);
  assert.equal(context.bookmarkEditDrawer.hidden, true);
  listeners.get("dragend")();
  listeners.get("click")(click);
  assert.equal(context.bookmarkEditDrawer.hidden, true);
  timers.forEach((callback) => callback());
  listeners.get("click")(click);
  assert.equal(context.bookmarkEditDrawer.hidden, false);
  drawerListeners.get("click")({ target: { closest: () => ({}) } });
  assert.equal(context.bookmarkEditDrawer.hidden, true);
  listeners.get("click")(click);
  drawerListeners.get("keydown")({ key: "Escape", preventDefault() {} });
  assert.equal(context.bookmarkEditDrawer.hidden, true);
});

test("分组排序可放到目标前后，保持颜色、归属、折叠状态，不接受失效目标", () => {
  const original = [...fixtures(), { id: "third", name: "第三组", color: "teal", collapsed: true, bookmarkIds: [] }];
  const moved = reorderBookmarkGroups(original, "bank", "third", true);
  assert.deepEqual(moved.map((group) => group.id), ["tech", "third", "bank"]);
  assert.deepEqual(moved.find((group) => group.id === "bank"), original[0]);
  assert.deepEqual(reorderBookmarkGroups(moved, "bank", "tech").map((group) => group.id), ["bank", "tech", "third"]);
  assert.equal(reorderBookmarkGroups(original, "bank", "bank"), original);
  assert.equal(reorderBookmarkGroups(original, "bank", "tech"), original);
  assert.throws(() => reorderBookmarkGroups(original, "bank", "missing"), /不存在/);
  assert.throws(() => reorderBookmarkGroups(original, "missing", "tech"), /不存在/);
  assert.deepEqual(original.map((group) => group.id), ["bank", "tech", "third"]);
});

function groupSortEvent(group, transfer, x = 150, blocked = false) {
  return {
    target: { closest(selector) {
      if (selector === "[data-group-sort]" || selector === "[data-group-target]") return group;
      if (blocked && selector === "input, select, textarea, form, [data-group-delete]") return {};
      return null;
    } }, dataTransfer: transfer, clientY: x, prevented: false,
    preventDefault() { this.prevented = true; }
  };
}

test("目录垂直拖动独立排序并保存，看板同步顺序，记录与归属保持原样", async () => {
  let stored;
  let failed = false;
  const { context, listeners, card, target, transfer } = groupingDragContext({
    saveBookmarkGroups: async (groups) => { if (failed) throw new Error("空间不足"); stored = JSON.stringify(groups); },
    saveBookmarkBoardState: async () => { throw new Error("不能改动记录"); }
  });
  const originalRecords = JSON.stringify(context.bookmarks);
  const originalMemberships = context.bookmarkGroups.map((group) => JSON.stringify(group));
  const source = { dataset: { groupSort: "bank", groupTarget: "bank" }, classList: card.classList };
  target.getBoundingClientRect = () => ({ top: 0, height: 200 });
  listeners.get("dragstart")(groupSortEvent(source, transfer));
  assert.equal(context.draggedGroupRecordId, "");
  assert.equal(context.draggedBookmarkGroupId, "bank");
  assert.equal(transfer.getData("application/x-offerrich-group-order"), "bank");
  assert.equal(transfer.getData("application/x-offerrich-group-record"), "");
  const over = groupSortEvent(target, transfer);
  listeners.get("dragover")(over);
  assert.equal(over.prevented, true);
  assert.equal(target.classList.contains("is-sort-after"), true);
  listeners.get("drop")(groupSortEvent(target, transfer));
  await context.bookmarkGroupSaveQueue;
  assert.deepEqual(JSON.parse(stored).map((group) => group.id), ["tech", "bank"]);
  assert.equal(JSON.stringify(context.bookmarks), originalRecords);
  assert.deepEqual(context.bookmarkGroups.map((group) => JSON.stringify(group)).sort(), originalMemberships.sort());
  const board = context.renderBookmarkGroups(groupBookmarks(context.bookmarks, context.bookmarkGroups), "submitted");
  assert.ok(board.indexOf('data-group-toggle="tech"') < board.indexOf('data-group-toggle="bank"'));
  assert.equal(target.classList.contains("is-sort-after"), false);
  assert.equal(context.draggedBookmarkGroupId, "");
  failed = true;
  listeners.get("drop")(groupSortEvent(target, transfer, 50));
  await context.bookmarkGroupSaveQueue;
  assert.deepEqual(Array.from(context.bookmarkGroups, (group) => group.id), ["tech", "bank"]);
});

test("未分组固定位置且不能参与排序，编辑名称输入框不触发大卡片拖动", () => {
  const { context, listeners, card, target, transfer } = groupingDragContext();
  const source = { dataset: { groupSort: "bank" }, classList: card.classList };
  const inputDrag = groupSortEvent(source, transfer, 150, true);
  listeners.get("dragstart")(inputDrag);
  assert.equal(inputDrag.prevented, true);
  assert.equal(context.draggedBookmarkGroupId, "");
  listeners.get("dragstart")(groupSortEvent(source, transfer));
  target.dataset.groupTarget = "";
  const over = groupSortEvent(target, transfer);
  listeners.get("dragover")(over);
  listeners.get("drop")(over);
  assert.equal(over.prevented, false);
  assert.deepEqual(Array.from(context.bookmarkGroups, (group) => group.id), ["bank", "tech"]);
});

test("点击分组标题直接改名，保留颜色和记录，重复名称或存储失败可重试，Escape取消", async () => {
  const input = { value: "银行", focus() {}, select() {} };
  const form = { dataset: { groupRename: "bank" }, elements: { groupName: input } };
  const output = { innerHTML: "", querySelector: () => null, querySelectorAll: (selector) => selector === "[data-group-rename]" ? [form] : [] };
  let fail = false;
  const { context, listeners } = groupingDragContext({
    bookmarkGroupSearch: { value: "" }, currentGroupPanel: output, groupScope:"bank", filterBookmarks,
    saveBookmarkGroups: async () => { if (fail) throw new Error("空间不足"); }
  });
  context.renderBookmarks = () => context.renderBookmarkGroupManager();
  attachGroupClick(context);
  vm.runInContext(app.slice(app.indexOf('bookmarkGroupsView.addEventListener("submit"'), app.indexOf('bookmarkEditDrawer.addEventListener("submit"')), context);
  const clickTitle = () => listeners.get("click")({ target: { closest: (selector) => selector === "[data-group-title]" ? { dataset: { groupTitle: "bank" } } : null } });
  const submit = () => listeners.get("submit")({ target: { closest: () => form }, preventDefault() {} });
  clickTitle();
  assert.equal(context.renamingBookmarkGroupId, "bank");
  assert.match(output.innerHTML, /class="bookmark-group-title-form"/);
  input.value = "国有银行";
  submit();
  await context.bookmarkGroupSaveQueue;
  assert.equal(context.bookmarkGroups[0].name, "国有银行");
  assert.equal(context.bookmarkGroups[0].color, "blue");
  assert.deepEqual(Array.from(context.bookmarkGroups[0].bookmarkIds), ["a", "b"]);
  assert.equal(context.renamingBookmarkGroupId, "");
  clickTitle();
  input.value = "互联网";
  submit();
  await context.bookmarkGroupSaveQueue;
  assert.equal(context.bookmarkGroups[0].name, "国有银行");
  assert.equal(context.renamingBookmarkGroupId, "bank");
  fail = true;
  input.value = "金融";
  submit();
  await context.bookmarkGroupSaveQueue;
  assert.equal(context.bookmarkGroups[0].name, "国有银行");
  fail = false;
  submit();
  await context.bookmarkGroupSaveQueue;
  assert.equal(context.bookmarkGroups[0].name, "金融");
  clickTitle();
  listeners.get("keydown")({ key: "Escape", target: { closest: () => form }, preventDefault() {} });
  assert.equal(context.renamingBookmarkGroupId, "");
  assert.equal(context.bookmarkGroups[0].name, "金融");
});

test("目录删除分组自动回归未分组，不删除任何记录，取消或保存失败保持原组", async () => {
  let fail = true;
  let confirm = true;
  const { context, listeners } = groupingDragContext({
    saveBookmarkGroups: async () => { if (fail) throw new Error("空间不足"); },
    saveBookmarkBoardState: async () => { throw new Error("不能删除岗位记录"); }
  });
  context.confirmDeletion = async () => confirm;
  let restored = 0;
  const body = {};
  context.document = { body, activeElement: body, querySelector(selector) {
    assert.equal(selector, "#bookmark-group-name");
    return { focus() { restored++; } };
  } };
  attachGroupClick(context);
  const original = JSON.stringify(context.bookmarks);
  const clickDelete = () => listeners.get("click")({ target: { closest: (selector) => selector === "[data-group-delete]" ? { dataset: { groupDelete: "bank" } } : null } });
  await clickDelete();
  await context.bookmarkGroupSaveQueue;
  assert.equal(context.bookmarkGroupId("a"), "bank");
  fail = false;
  confirm = false;
  await clickDelete();
  await context.bookmarkGroupSaveQueue;
  assert.equal(context.bookmarkGroupId("b"), "bank");
  assert.equal(restored, 0);
  confirm = true;
  await clickDelete();
  await context.bookmarkGroupSaveQueue;
  assert.equal(restored, 1);
  assert.equal(context.bookmarkGroupId("a"), "");
  assert.equal(context.bookmarkGroupId("b"), "");
  assert.equal(context.bookmarkGroupId("c"), "tech");
  assert.equal(JSON.stringify(context.bookmarks), original);
  assert.deepEqual(groupBookmarks(context.bookmarks, context.bookmarkGroups).find((group) => !group.id).cards.map((card) => card.id), ["a", "b", "d"]);
});

test("分组目录按名称独立过滤，切换归属后清理不可见的勾选", () => {
  const ctx = groupUiContext(fixtures());
  ctx.directorySearch.value = "银";
  ctx.groupSelection.add("c");
  ctx.groupScope = "bank";
  ctx.renderBookmarkGroupManager();
  assert.doesNotMatch(ctx.bookmarkGroupManagerList.innerHTML,/互联网/);
  assert.equal(ctx.groupSelection.size,0);
  assert.equal(ctx.groupResults.length,2);
  assert.match(ctx.currentGroupPanel.innerHTML,/置顶[^]*置底/);
  ctx.groupScope = "";
  ctx.renderBookmarkGroupManager();
  assert.deepEqual(Array.from(ctx.groupResults,r=>r.id),["d"]);
  assert.doesNotMatch(ctx.currentGroupPanel.innerHTML,/data-position/);
});

test("多选拖动与撤销各只写一次分组，不更改阶段或记录", async () => {
  const writes = [];
  const ctx = groupUiContext(fixtures(), {saveBookmarkGroups:async g=>writes.push(g), saveBookmarkBoardState:assert.fail});
  const before = ctx.bookmarks;
  for(const id of ["a","b","d"]) ctx.groupSelection.add(id);
  assert.ok(await ctx.moveBookmarkToGroup("a","tech"));
  assert.equal(writes.length,1);
  assert.equal(writes[0][1].bookmarkIds.length,4);
  assert.equal(ctx.groupSelection.size,0);
  ctx.undoTrackerEdit();
  await ctx.bookmarkGroupSaveQueue;
  assert.equal(writes.length,2);
  assert.equal(ctx.bookmarkGroupId("d"),"");
  assert.equal(ctx.bookmarkGroupId("b"),"bank");
  assert.equal(ctx.bookmarks,before);
  assert.equal(ctx.trackerUndo.length,0);
});

test("换组与撤销先检查归属，其他页面的修改不能被整批覆盖", async () => {
  const ctx = groupUiContext(fixtures());
  const planned = ctx.groupMoveTargets(["a", "b"]).map(move => ({ ...move, value: "tech" }));
  const outside = assignBookmarkGroup(ctx.bookmarkGroups, "a", "");
  ctx.loadBookmarkGroups = async () => outside;
  ctx.saveBookmarkGroups = assert.fail;
  assert.equal(await ctx.saveGroupMoves(planned), false);
  assert.equal(ctx.trackerUndo.length, 0);
  assert.equal(ctx.bookmarkGroupId("b", outside), "bank");
});

test("拖到目录边缘连续滚动，离开、取消时停止", () => {
  const frames=[];
  const ctx=groupUiContext(fixtures(),{requestAnimationFrame:fn=>frames.push(fn),cancelAnimationFrame:()=>{}});
  ctx.bookmarkGroupManagerList.scrollTop=100;
  ctx.groupDragTarget={classList:{remove(){}}};
  ctx.scrollGroupDirectory(390);
  frames.shift()();
  assert.ok(ctx.bookmarkGroupManagerList.scrollTop>100);
  ctx.scrollGroupDirectory(1);
  frames.shift()();
  assert.ok(ctx.bookmarkGroupManagerList.scrollTop<100);
  ctx.clearGroupDragState();
  assert.equal(ctx.groupScrollSpeed,0);
  assert.equal(ctx.groupScrollFrame,0);
});

test("分组保存失败保持原选择和归属，外部删除的职位不复活", async () => {
  const ctx=groupUiContext(fixtures(),{saveBookmarkGroups:async()=>{throw new Error("quota")}});
  ctx.groupSelection.add("a");
  assert.equal(await ctx.moveBookmarkToGroup("a","tech"),false);
  assert.equal(ctx.groupSelection.size,1);
  assert.equal(ctx.bookmarkGroupId("a"),"bank");
  ctx.loadBookmarks=async()=>[];
  assert.equal(await ctx.moveBookmarkToGroup("a","tech"),false);
  assert.equal(ctx.trackerUndo.length,0);
});

test("分组管理在独立页，表格与菜单共用换组入口，详情保留单独编辑", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const settings = html.slice(html.indexOf('id="view-bookmark-groups"'),html.indexOf('id="bookmark-edit-drawer"'));
  assert.match(settings,/data-group-return[^]*bookmark-group-create[^]*group-sidebar[^]*group-main[^]*group-batch[^]*bookmark-group-records/);
  assert.match(settings,/group-move-dialog[^]*group-move-search/);
  assert.match(app,/data-card-action="move"/);
  const editor = app.slice(app.indexOf("function editorFormMarkup("), app.indexOf("function renderCard("));
  assert.doesNotMatch(editor, /name="groupId"/);
});

test('右侧Offer大弧形固定不跟随鼠标，取消不保存，松开归入且保留分组和状态', async () => {
  const listeners = new Map();
  const element = (dataset) => {
    const classes = new Set();
    const node = { dataset, classList: { add: name => classes.add(name), remove: name => classes.delete(name), contains: name => classes.has(name) }, contains: other => other === node };
    node.closest = selector => selector === '[data-drop-stage]' && dataset.dropStage ? node : null;
    return node;
  };
  const leftBlank = element({});
  const right = element({ dropStage: 'offer', offerEdge: 'right' });
  const card = element({ id: 'a' });
  card.getBoundingClientRect = () => ({ left: 200, top: 100, width: 240, height: 160 });
  const avatar = { closest: selector => selector === '[data-drag-card]' ? card : null };
  const payload = new Map(), styles = new Map();
  let saves = 0;
  const transfer = { types: ['application/x-offerrich-bookmark'], clearData: () => payload.clear(),
    setData: (key, value) => payload.set(key, value), getData: key => payload.get(key) || '', setDragImage() {} };
  const view = { classList: element({}).classList, style: { setProperty: (key, value) => styles.set(key, value) },
    addEventListener: (type, handler) => listeners.set(type, handler),
    querySelectorAll: selector => [right, card].filter(node => node.classList.contains(selector.includes('is-drag-over') ? 'is-drag-over' : 'is-dragging')) };
  const context = boardContext(fixtures(), { bookmarkView: view, bookmarkViewMode: 'board', draggedBookmarkId: '', dragOverTarget: null,
    suppressCardClick: false, window: { innerHeight: 800, setTimeout: callback => callback() }, saveBookmarkBoardState: async () => { saves++; } });
  vm.runInContext(app.slice(app.indexOf('function clearDragState('), app.indexOf('async function moveBookmarkToStage(')), context);
  vm.runInContext(app.slice(app.indexOf('bookmarkView.addEventListener("dragstart"'), app.indexOf('bookmarkDateRangePicker.addEventListener("click"')), context);
  const start = () => listeners.get('dragstart')({ target: avatar, dataTransfer: transfer, clientX: 214, clientY: 18 });
  let prevented = 0;
  const event = (target, y, dataTransfer = transfer) => ({ target, clientY: y, dataTransfer, preventDefault() { prevented++; } });
  start();
  assert.equal(view.classList.contains('is-dragging-card'), true);
  assert.equal(styles.size, 0);
  listeners.get('dragover')(event(leftBlank, 300));
  assert.equal(leftBlank.classList.contains('is-drag-over'), false);
  assert.equal(prevented, 0);
  listeners.get('dragover')(event(right, 300));
  assert.equal(right.classList.contains('is-drag-over'), true);
  assert.equal(styles.size, 0);
  assert.equal(saves, 0);
  listeners.get('dragend')();
  assert.equal(view.classList.contains('is-dragging-card'), false);
  assert.equal(right.classList.contains('is-drag-over'), false);
  assert.equal(context.bookmarks.find(record => record.id === 'a').stage, 'submitted');
  assert.equal(saves, 0);
  start();
  listeners.get('dragover')(event(right, 790));
  assert.equal(right.classList.contains('is-drag-over'), true);
  assert.equal(styles.size, 0);
  listeners.get('drop')(event(right, 790));
  await context.bookmarkGroupSaveQueue;
  assert.equal(saves, 1);
  assert.equal(context.bookmarks.find(record => record.id === 'a').stage, 'offer');
  assert.equal(context.bookmarks.find(record => record.id === 'a').phase, 'active');
  assert.equal(context.bookmarkGroupId('a'), 'bank');
  assert.equal(view.classList.contains('is-dragging-card'), false);
  assert.equal(right.classList.contains('is-drag-over'), false);
  const before = prevented;
  listeners.get('dragover')(event(right, 300, { types: ['Files'] }));
  assert.equal(prevented, before);
  assert.equal(right.classList.contains('is-drag-over'), false);
});
