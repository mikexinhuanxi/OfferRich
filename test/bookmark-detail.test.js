import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile } from "node:fs/promises";
import "../company-bookmarks.js";
import "../bookmark-notes.js";

const app = await readFile(new URL("../app.js", import.meta.url), "utf8");
const model = globalThis.OfferCompanyBookmarks;
const notes = globalThis.OfferBookmarkNotes;
const tabIds = ["overview", "interviews"];
const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aM1sAAAAASUVORK5CYII=";
const record = () => model.normalizeBookmark({ id: "job-a", company: "示例公司", position: "前端工程师", stage: "interview", createdAt: 1000, updatedAt: 2000, note: "原备注" });

function harness() {
  const listeners = new Map();
  const timers = new Map(); let nextTimer = 0;
  const doc = { activeElement: null, body: { classList: { add() {}, remove() {} } }, querySelectorAll: () => [], querySelector: () => null };
  const node = (dataset = {}) => ({
    dataset, attrs: {}, hidden: false, innerHTML: "", isConnected: true,
    setAttribute(name, value) { this.attrs[name] = value; },
    focus() { doc.activeElement = this; },
    getClientRects() { return this.hidden ? [] : [{}]; }
  });
  const tabs = tabIds.map(id => node({ detailTab: id }));
  const dialog = node();
  const panels = tabIds.map(id => node({ detailPanel: id }));
  const subviews = ["summary", "information", "progress", "notes"].map(id => node({ detailSubview: id }));
  const hero = node(); const summary = node(); const stages = node(); const scroll = { scrollTop: 80 };
  const avatar = { ...node(), classList: { remove() {} }, querySelector: () => ({ textContent: "" }) };
  const fields = Object.fromEntries(Object.entries(record()).filter(([name]) => ["company", "position", "location", "url", "stage", "phase", "companyType", "applicationType", "note"].includes(name)).map(([name, value]) => [name, { ...node(), name, value }]));
  const form = {
    dataset: { editForm: "job-a" }, elements: fields,
    querySelectorAll(selector) { return selector === "[data-detail-tab]" ? tabs : selector === "[data-detail-panel]" ? panels : selector === "[data-detail-subview]" ? subviews : []; },
    querySelector(selector) { return { "[data-detail-stages]": stages, "[data-detail-overview]": summary, "[data-detail-scroll]": scroll }[selector]; }
  };
  tabs.forEach(tab => { tab.closest = selector => selector === "form" ? form : selector.includes("[data-detail-tab]") ? tab : null; });
  Object.values(fields).forEach(field => { field.closest = selector => selector === "[data-detail-panel]" ? panels[0] : selector === "[data-edit-form]" ? form : null; });
  const close = node(); close.closest = selector => selector === "[data-edit-drawer-close]" ? close : null;
  const save = node(); save.closest = () => null;
  const focusable = [close, tabs[0], save];
  const drawer = {
    hidden: false,
    addEventListener(type, handler) { listeners.set(type, handler); },
    querySelectorAll() { return focusable; }
  };
  const context = vm.createContext({
    setTimeout(callback) { timers.set(++nextTimer, callback); return nextTimer; }, clearTimeout(id) { timers.delete(id); },
    URL, document: doc, bookmarks: [record()], bookmarkGroups: [{ name: "重点关注", bookmarkIds: ["job-a"] }],
    BOOKMARK_STAGE_OPTIONS: model.STAGE_OPTIONS, BOOKMARK_PHASE_OPTIONS: model.PHASE_OPTIONS,
    BOOKMARK_COMPANY_TYPE_OPTIONS: model.COMPANY_TYPE_OPTIONS, BOOKMARK_APPLICATION_TYPE_OPTIONS: model.APPLICATION_TYPE_OPTIONS,
    PIN_SVG: "<svg></svg>", OfferBookmarkNotes: notes, OfferInterviewFlow: { mount() {} }, chrome: { runtime: { getURL: path => `chrome-extension://test-id${path}` } },
    bookmarkEditDrawer: drawer, bookmarkEditDrawerPanel: dialog, bookmarkEditDrawerAvatar: avatar, bookmarkEditDrawerSummary: hero,
    bookmarkEditDrawerContent: { innerHTML: "", querySelector: selector => selector === "[data-edit-form]" ? form : selector.startsWith("textarea") ? fields.note : tabs[0], replaceChildren() { this.innerHTML = ""; } },
    editingBookmarkId: "", bookmarkEditorReturnFocus: null, closeAllCardMenus() {},
    findSameBookmark: model.findSameBookmark, upsertBookmark: model.upsertBookmark,
    bookmarkRounds: model.bookmarkRounds, bookmarkRoundLabel: model.bookmarkRoundLabel,
    renderBookmarks() {}, setBookmarkMessage() {}, setBookmarkEditorMessage(_form, text) { context.message = text; }
  });
  vm.runInContext(app.slice(app.indexOf("function escapeHtml("), app.indexOf("function getOptions(")), context);
  vm.runInContext(app.slice(app.indexOf("function stageBadge("), app.indexOf("function bookmarkFaviconUrl(")), context);
  vm.runInContext(app.slice(app.indexOf("function bookmarkFaviconUrl("), app.indexOf("function renderCard(")), context);
  vm.runInContext(app.slice(app.indexOf("function openBookmarkEditor("), app.indexOf("function bookmarkDropTarget(")), context);
  vm.runInContext(app.slice(app.indexOf("async function saveBookmarkEdit("), app.indexOf("async function handleCardAction(")), context);
  vm.runInContext(app.slice(app.indexOf('bookmarkEditDrawer.addEventListener("submit"'), app.indexOf('bookmarkView.addEventListener("submit"')), context);
  notes.reset(fields.note, record());
  const flush = async () => { const tasks = [...timers.values()]; timers.clear(); tasks.forEach(task => task()); await new Promise(resolve => setImmediate(resolve)); };
  return { context, listeners, form, fields, tabs, panels, subviews, hero, summary, stages, scroll, doc, drawer, dialog, close, save, focusable, timers, flush };
}

test("详情同岗位按收录时间倒序切换，编辑旧轮备注不改动本轮", async () => {
  const { context, form, fields, listeners } = harness();
  context.bookmarks[0].phase = "ended";
  context.bookmarks[0].applicationType = "autumn_recruitment";
  const newer = { ...record(), id: "second", applicationType: "spring_recruitment", createdAt: 3000, note: "春招备注" };
  context.bookmarks.push(newer);
  const html = context.bookmarkDetailOverviewMarkup(context.bookmarks[0]);
  assert.match(html, /同岗位投递记录 · 2 轮/);
  assert.match(html, /data-detail-round="second"[^]*春招[^]*data-detail-round="job-a" aria-current="true" disabled[^]*秋招/);
  context.saveBookmarks = async () => {};
  fields.phase.value = "ended";
  fields.applicationType.value = "autumn_recruitment";
  fields.note.value = "上轮复盘";
  assert.equal(await context.saveBookmarkEdit(form), true);
  assert.equal(context.bookmarks[0].note, "上轮复盘");
  assert.deepEqual(context.bookmarks[1], newer);
  let opened;
  context.openBookmarkEditor = id => { opened = id; };
  listeners.get("click")({ target: { closest: selector => selector === "[data-detail-round]" ? { dataset: { detailRound: "second" } } : null } });
  assert.equal(opened, newer.id);
});

test("详情展示实际档案、分组和时间，文本与备注安全转义，只标记当前阶段", () => {
  const { context } = harness();
  const item = { ...record(), company: '<img src=x onerror="x">', position: "岗位<script>", url: "javascript:alert(1)", note: "<script>alert(1)</script>\n**准备面试**" };
  const html = context.editorFormMarkup(item);
  assert.equal((html.match(/role="tab"/g) || []).length, 2);
  assert.equal((html.match(/role="tabpanel"/g) || []).length, 2);
  assert.match(html, /data-detail-tab="interviews"/);
  assert.doesNotMatch(html, /data-detail-tab="(?:information|progress|notes)"/);
  for (const name of ["company", "position", "location", "url", "stage", "phase", "companyType", "applicationType", "note"]) assert.equal((html.match(new RegExp(`name="${name}"`, "g")) || []).length, 1);
  assert.match(html, /重点关注/);
  assert.match(html, /添加记录/); assert.match(html, /最近更新/);
  assert.match(html, /&lt;img/); assert.doesNotMatch(html, /<script>|<img src=x|href="javascript:/);
  assert.match(html, /<strong>准备面试<\/strong>/);
  assert.equal((html.match(/aria-current="step"/g) || []).length, 1);
  assert.doesNotMatch(context.bookmarkDetailStagesMarkup("collected"), /已完成|已通过/);
  assert.equal(context.bookmarkDetailUrl("https://user:secret@example.com"), "");
  assert.equal(context.bookmarkDetailUrl("https://example.com/job?a=1&b=2"), "https://example.com/job?a=1&b=2");
  assert.equal(context.bookmarkDetailDate(undefined), "暂无记录");
});

test("岗位页头与概览分别标明阶段和状态，阶段条只突出当前分类", () => {
  const { context } = harness();
  for (const [index, stage] of model.STAGE_OPTIONS.entries()) {
    const item = { ...record(), stage: stage.value, phase: "archived", location: "研发 <园区>" };
    const hero = context.bookmarkDetailHeroMarkup(item);
    assert.ok(hero.includes(stage.label));
    assert.match(hero, /研发 &lt;园区&gt;/);
    assert.match(hero, /data-phase="archived">已归档/);
    const overview = context.bookmarkDetailOverviewMarkup(item);
    assert.match(overview, /data-phase="archived">已归档/);
    const strip = overview.match(/class="detail-stage-strip" aria-hidden="true">([\s\S]*?)<\/div>/)[1];
    const steps = [...strip.matchAll(/<span([^>]*)>/g)].map(match => match[1].includes("is-current"));
    assert.deepEqual(steps, model.STAGE_OPTIONS.map((_, i) => i === index));
  }
});

test("概览有无备注都只保留一个对应入口，三个内部编辑页均可返回且标题引用有效", () => {
  const { context } = harness();
  for (const note of ["", "**备注正文**"]) {
    const markup = context.editorFormMarkup({ ...record(), note });
    for (const id of ["information", "progress", "notes"]) {
      assert.equal(markup.split(`data-detail-goto="${id}"`).length, 2);
      assert.ok(markup.includes(`aria-labelledby="bookmark-detail-heading-${id}"`));
      assert.ok(markup.includes(`<h3 id="bookmark-detail-heading-${id}" tabindex="-1">`));
    }
    assert.equal(markup.match(/data-detail-goto="overview"/g).length, 3);
    assert.equal(markup.match(/data-edit-message/g).length, 1);
    assert.ok(markup.indexOf('name="stage"') < markup.indexOf('data-detail-stages'));
    if (note) assert.match(markup, /aria-label="备注摘要" tabindex="0"><[^>]+><strong>备注正文<\/strong>/);
    else assert.match(markup, /data-detail-goto="notes">添加备注/);
  }
});

test("概览内部编辑与面试标签切换保留草稿和图片，返回概览反映最新编辑值", () => {
  const { context, form, fields, tabs, panels, subviews, summary, hero, scroll } = harness();
  fields.company.value = "新的公司"; fields.stage.value = "offer";
  notes.reset(fields.note, { note: "## 新备注\n![图片](note-image:local)", noteImages: { local: png } });
  const textarea = fields.note;
  for (const id of ["information", "progress", "notes", "interviews", "overview"]) {
    context.setBookmarkDetailTab(form, id, true);
    assert.equal(panels.filter(panel => !panel.hidden).length, 1);
    const topLevel = id === "interviews" ? "interviews" : "overview";
    assert.equal(panels.find(panel => !panel.hidden).dataset.detailPanel, topLevel);
    assert.equal(tabs.find(tab => tab.attrs["aria-selected"] === "true").dataset.detailTab, topLevel);
    assert.equal(subviews.find(panel => !panel.hidden).dataset.detailSubview, ["information", "progress", "notes"].includes(id) ? id : "summary");
    assert.equal(fields.note, textarea);
    assert.equal(notes.read(textarea).noteImages.local, png);
  }
  assert.match(summary.innerHTML, /新的公司|新备注/); assert.match(summary.innerHTML, /data:image\/png/);
  assert.match(hero.innerHTML, /新的公司/); assert.match(hero.innerHTML, /Offer/);
  assert.equal(scroll.scrollTop, 0);
  assert.equal(context.bookmarks[0].company, "示例公司");
  context.setBookmarkDetailTab(form, "unknown");
  assert.equal(panels.find(panel => !panel.hidden).dataset.detailPanel, "overview");
});

test("图片读取期间切标签不重置编辑器或阻止导航，概览仍保留文字", () => {
  const { context, form, fields, subviews, summary } = harness();
  context.OfferBookmarkNotes = { ...notes, read() { throw new Error("图片正在读取"); }, mount() { assert.fail("不应重新挂载"); }, reset() { assert.fail("不应清空草稿"); } };
  fields.note.value = "读取期间的文字";
  context.setBookmarkDetailTab(form, "overview");
  assert.match(summary.innerHTML, /读取期间的文字/);
  context.setBookmarkDetailTab(form, "notes");
  assert.equal(subviews[3].hidden, false);
  assert.equal(fields.note.value, "读取期间的文字");
});

test("详情标签键盘导航与首尾焦点循环可用", () => {
  const { context, listeners, form, tabs, doc, close, save, focusable } = harness();
  let prevented = 0;
  const key = (target, value, shiftKey = false) => listeners.get("keydown")({ target, key: value, shiftKey, preventDefault() { prevented++; } });
  key(tabs[0], "ArrowLeft"); assert.equal(doc.activeElement, tabs[1]);
  key(tabs[1], "Home"); assert.equal(doc.activeElement, tabs[0]);
  key(tabs[0], "End"); assert.equal(doc.activeElement, tabs[1]);
  key(tabs[1], "ArrowRight"); assert.equal(doc.activeElement, tabs[0]);
  doc.activeElement = save; key(save, "Tab"); assert.equal(doc.activeElement, close);
  doc.activeElement = close; key(close, "Tab", true); assert.equal(doc.activeElement, save);
  assert.equal(prevented, 6);
  assert.equal(focusable.length, 3);
  context.setBookmarkDetailTab(form, "progress");
});

test("从概览统一保存所有隐藏标签中的字段和本地图片，保持记录ID与创建时间", async () => {
  const { context, form, fields } = harness();
  const groups = JSON.stringify(context.bookmarkGroups);
  fields.company.value = "更新公司"; fields.position.value = "架构师"; fields.phase.value = "ended";
  notes.reset(fields.note, { note: "  原样\n\n![截图](note-image:local)  ", noteImages: { local: png } });
  context.setBookmarkDetailTab(form, "overview");
  let saved; let closed = false;
  context.saveBookmarks = async list => { saved = list; };
  context.closeBookmarkEditor = () => { closed = true; };
  await context.saveBookmarkEdit(form);
  assert.equal(closed, false);
  assert.equal(saved[0].id, "job-a"); assert.equal(saved[0].createdAt, 1000);
  assert.equal(saved[0].company, "更新公司"); assert.equal(saved[0].position, "架构师");
  assert.equal(saved[0].phase, "ended");
  assert.equal(saved[0].note, "  原样\n\n![截图](note-image:local)  ");
  assert.equal(saved[0].noteImages.local, png);
  assert.equal(JSON.stringify(context.bookmarkGroups), groups);
});

test("跨标签保存校验定位问题字段，重复岗位不写入，存储失败保留全部草稿", async () => {
  const { context, form, fields, panels, subviews, doc } = harness();
  let writes = 0; let closed = 0;
  context.saveBookmarks = async () => { writes++; throw new Error("quota"); };
  context.closeBookmarkEditor = () => { closed++; };
  context.setBookmarkDetailTab(form, "notes"); fields.company.value = "  ";
  await context.saveBookmarkEdit(form);
  assert.equal(panels[0].hidden, false); assert.equal(subviews[1].hidden, false); assert.equal(doc.activeElement, fields.company);
  assert.equal(writes, 0);
  context.bookmarks.push(model.normalizeBookmark({ id: "job-b", company: "重复公司", position: "重复岗位" }));
  fields.company.value = "重复公司"; fields.position.value = "重复岗位";
  context.setBookmarkDetailTab(form, "progress");
  await context.saveBookmarkEdit(form);
  assert.equal(doc.activeElement, fields.position); assert.equal(subviews[1].hidden, false); assert.equal(writes, 0);
  fields.position.value = "独立岗位"; fields.note.value = "失败保留\n  草稿";
  context.setBookmarkDetailTab(form, "overview");
  await context.saveBookmarkEdit(form);
  assert.equal(writes, 1); assert.equal(closed, 0);
  assert.equal(fields.note.value, "失败保留\n  草稿"); assert.equal(panels[0].hidden, false);
  assert.equal(context.bookmarks[0].company, "示例公司"); assert.match(context.message, /保存失败.*保留/);
});

test("打开详情聚焦对话框而非标签，Escape关闭后恢复入口焦点，重开保持相同焦点策略", () => {
  const { context, fields, listeners, drawer, dialog, doc, close } = harness();
  let mounts = 0;
  context.OfferBookmarkNotes = { ...notes, mount(textarea, options) { assert.equal(textarea, fields.note); assert.equal(options.layout, "split"); mounts++; } };
  const entry = { isConnected: true, focus() { doc.activeElement = this; } };
  doc.activeElement = entry;
  context.openBookmarkEditor("job-a");
  assert.match(context.bookmarkEditDrawerAvatar.innerHTML, />示<\/span>/);
  assert.equal(doc.activeElement, dialog); assert.equal(mounts, 1);
  listeners.get("keydown")({ key: "Escape", preventDefault() {} });
  assert.equal(drawer.hidden, true); assert.equal(doc.activeElement, entry);
  context.openBookmarkEditor("job-a");
  assert.equal(doc.activeElement, dialog); assert.equal(mounts, 2);
  listeners.get("click")({ target: close });
  assert.equal(drawer.hidden, true); assert.equal(doc.activeElement, entry);
});

test("保存重绘后关闭详情，焦点回到当前视图里同一条记录的操作入口", () => {
  const { context, doc } = harness();
  context.OfferBookmarkNotes = { ...notes, mount() {} };
  doc.activeElement = { isConnected: true };
  context.openBookmarkEditor("job-a");
  context.bookmarkEditorReturnFocus.isConnected = false;
  const entry = { focus() { doc.activeElement = this; } };
  doc.querySelectorAll = () => [
    { dataset: { id: "job-b" } },
    { dataset: { id: "job-a" }, closest: () => ({ hidden: true }) },
    { dataset: { id: "job-a" }, closest: () => null, querySelector: () => entry }
  ];
  context.closeBookmarkEditor();
  assert.equal(doc.activeElement, entry);
});

test("记录信息展示添加与真实阶段/状态变更时间，旧记录明确标记历史缺失", () => {
  const { context } = harness();
  let list = model.upsertBookmark([], { id: "job-a", company: "公司", stage: "collected" }, 1000);
  list = model.upsertBookmark(list, { ...list[0], stage: "screening" }, 2000);
  list = model.upsertBookmark(list, { ...list[0], stage: "interview", phase: "ended" }, 3000);
  const html = context.bookmarkRecordHistoryMarkup(list[0]);
  for (const label of ["添加记录", "阶段改为 筛选沟通", "阶段改为 面试中", "状态改为 已结束"]) assert.match(html, new RegExp(label));
  assert.ok(html.indexOf("添加记录") < html.indexOf("阶段改为 筛选沟通"));
  assert.ok(html.indexOf("阶段改为 筛选沟通") < html.indexOf("阶段改为 面试中"));
  assert.match(html, /原阶段：已收藏/);
  assert.match(html, new RegExp(context.bookmarkDetailDate(2000)));
  assert.equal((html.match(/<li>/g) || []).length, 4);
  assert.doesNotMatch(html, /未保存/);
  const old = context.bookmarkRecordHistoryMarkup(record());
  assert.equal((old.match(/<li>/g) || []).length, 1);
  assert.match(old, /此前的阶段与状态变更未保存/);
  assert.doesNotMatch(old, /阶段改为/);
  const tracked = model.upsertBookmark([record()], { ...record(), stage: "assessment" }, 4000)[0];
  assert.match(context.bookmarkRecordHistoryMarkup(tracked), /更早的变更未保存/);
});

test("未保存的进展不进入概览时间线，保存后再打开才显示实际变更", async () => {
  const { context, form, fields, summary } = harness();
  context.bookmarks = model.upsertBookmark([], { ...record(), createdAt: 1000, updatedAt: 1000 }, 1000);
  fields.stage.value = "screening";
  context.setBookmarkDetailTab(form, "overview");
  assert.doesNotMatch(summary.innerHTML, /阶段改为 筛选沟通/);
  let saved;
  context.saveBookmarks = async list => { saved = list; };
  context.closeBookmarkEditor = () => {};
  await context.saveBookmarkEdit(form);
  assert.equal(saved[0].history.length, 1);
  assert.equal(saved[0].history[0].from, "interview");
  assert.equal(saved[0].history[0].to, "screening");
  assert.match(context.bookmarkDetailOverviewMarkup(context.bookmarks[0]), /阶段改为 筛选沟通/);
});

test("菜单结束/归档失败不改变状态与历史，成功后记一次真实状态变更", async () => {
  const { context } = harness();
  vm.runInContext(app.slice(app.indexOf("async function handleCardAction("), app.indexOf("function openBookmarkEditor(")), context);
  let fail = true;
  context.saveBookmarks = async () => { if (fail) throw new Error("quota"); };
  context.setBookmarkMessage = text => { context.message = text; };
  await context.handleCardAction("archive", "job-a");
  assert.equal(context.bookmarks[0].phase, "active"); assert.equal(context.bookmarks[0].history.length, 0);
  assert.match(context.message, /保存失败/);
  fail = false;
  await context.handleCardAction("archive", "job-a");
  assert.equal(context.bookmarks[0].phase, "archived");
  assert.equal(context.bookmarks[0].history.length, 1);
  assert.equal(context.bookmarks[0].history[0].type, "phase");
  await context.handleCardAction("archive", "job-a");
  assert.equal(context.bookmarks[0].history.length, 1);
  await context.handleCardAction("reactivate", "job-a");
  assert.equal(context.bookmarks[0].history.length, 2);
  assert.equal(context.bookmarks[0].history[1].to, "active");
});

test("面试流程与隐藏的岗位编辑字段统一保存，存储失败保留原流程和草稿", async () => {
  const { context, form, fields } = harness();
  const flow = { nodes: [{ id: "round_a", title: "技术一面", status: "passed", scheduledAt: "2026-10-30T14:30", note: "  面试复盘\n下一步  ", x: 60, y: 60 }], edges: [] };
  const root = {};
  const originalQuery = form.querySelector;
  form.querySelector = selector => selector === "[data-interview-flow]" ? root : originalQuery(selector);
  context.OfferInterviewFlow.read = current => { assert.equal(current, root); return flow; };
  let fail = true;
  context.saveBookmarks = async () => { if (fail) throw new Error("quota"); };
  context.closeBookmarkEditor = () => {};
  fields.company.value = "新公司";
  context.setBookmarkDetailTab(form, "interviews");
  await context.saveBookmarkEdit(form);
  assert.equal(context.bookmarks[0].interviewFlow.nodes.length, 0);
  assert.equal(flow.nodes[0].note, "  面试复盘\n下一步  ");
  fail = false;
  await context.saveBookmarkEdit(form);
  assert.equal(context.bookmarks[0].company, "新公司");
  assert.equal(context.bookmarks[0].interviewFlow.nodes[0].title, "技术一面");
  assert.equal(context.bookmarks[0].stage, "interview");
  assert.equal(context.bookmarks[0].history.length, 0);
});

test("面试节点校验失败自动进入面试进展并聚焦名称，表单草稿不被提交", async () => {
  const { context, form, panels, doc } = harness();
  const title = { focus() { doc.activeElement = this; } };
  const root = { querySelector: () => title };
  const originalQuery = form.querySelector;
  form.querySelector = selector => selector === "[data-interview-flow]" ? root : originalQuery(selector);
  context.OfferInterviewFlow.read = () => { throw new Error("请填写面试节点名称后再保存。"); };
  context.saveBookmarks = async () => { assert.fail("校验失败不得保存"); };
  await context.saveBookmarkEdit(form);
  assert.equal(panels[1].hidden, false); assert.equal(doc.activeElement, title);
  assert.match(context.message, /面试节点名称/);
});

test("详情输入默认防抖自动保存，保存后保留当前页面，相同输入不重复写入", async () => {
  const h = harness(); const { context, fields, form, listeners } = h;
  let writes = 0;
  context.saveBookmarks = async () => { writes++; };
  context.setBookmarkDetailTab(form, "notes");
  fields.note.value = "第一版"; listeners.get("input")({ target: fields.note });
  fields.note.value = "最终备注\n下一步"; listeners.get("input")({ target: fields.note });
  assert.equal(writes, 0); assert.equal(h.timers.size, 1);
  await h.flush();
  assert.equal(writes, 1); assert.equal(context.bookmarks[0].note, fields.note.value);
  assert.equal(h.drawer.hidden, false); assert.equal(h.subviews[3].hidden, false);
  assert.match(context.message, /已自动保存/);
  listeners.get("change")({ target: fields.note }); await h.flush();
  assert.equal(writes, 1);
});

test("自动保存串行处理写入期间的新输入，最终记录始终是最新草稿", async () => {
  const h = harness(); const { context, form, fields } = h;
  const writes = []; const release = [];
  context.saveBookmarks = list => { writes.push(JSON.parse(JSON.stringify(list))); return new Promise(resolve => release.push(resolve)); };
  fields.note.value = "第一版"; context.scheduleBookmarkEditSave(form); await h.flush();
  assert.equal(writes.length, 1);
  fields.note.value = "第二版"; context.scheduleBookmarkEditSave(form); await h.flush();
  assert.equal(writes.length, 1);
  fields.note.value = "最终版"; context.scheduleBookmarkEditSave(form);
  release.shift()(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(writes.length, 2); assert.equal(writes[1][0].note, "最终版");
  release.shift()(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(context.bookmarks[0].note, "最终版");
  assert.equal(form.offerEditSave.dirty, false); assert.equal(h.timers.size, 0);
});

test("关闭详情立即保存待处理修改，写入完成前不销毁面板", async () => {
  const h = harness(); const { context, fields, form, drawer } = h;
  let finish; let writes = 0;
  context.saveBookmarks = () => { writes++; return new Promise(resolve => { finish = resolve; }); };
  fields.note.value = "关闭前输入"; context.scheduleBookmarkEditSave(form);
  context.closeBookmarkEditor();
  assert.equal(writes, 1); assert.equal(h.timers.size, 0); assert.equal(drawer.hidden, false);
  finish(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(drawer.hidden, true); assert.equal(context.bookmarks[0].note, "关闭前输入");
});

test("自动保存失败保留原记录和输入，关闭不丢草稿，重试成功后可关闭", async () => {
  const h = harness(); const { context, form, fields, drawer } = h;
  let fail = true;
  context.saveBookmarks = async () => { if (fail) throw new Error("quota"); };
  fields.note.value = "失败后仍保留"; context.scheduleBookmarkEditSave(form); await h.flush();
  assert.equal(context.bookmarks[0].note, "原备注"); assert.equal(form.offerEditSave.dirty, true);
  assert.match(context.message, /保存失败.*保留/);
  context.closeBookmarkEditor(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(drawer.hidden, false); assert.equal(fields.note.value, "失败后仍保留");
  fail = false; context.closeBookmarkEditor(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(drawer.hidden, true); assert.equal(context.bookmarks[0].note, "失败后仍保留");
});

test("自动校验只提示而不跳页或抢焦点，继续填写后自动恢复保存", async () => {
  const h = harness(); const { context, form, fields, doc } = h;
  let writes = 0;
  context.saveBookmarks = async () => { writes++; };
  context.setBookmarkDetailTab(form, "interviews"); doc.activeElement = fields.company;
  fields.company.value = ""; context.scheduleBookmarkEditSave(form); await h.flush();
  assert.equal(writes, 0); assert.equal(h.panels[1].hidden, false); assert.equal(doc.activeElement, fields.company);
  fields.company.value = "完整公司"; context.scheduleBookmarkEditSave(form); await h.flush();
  assert.equal(writes, 1); assert.equal(context.bookmarks[0].company, "完整公司");
  assert.equal(h.panels[1].hidden, false);
});

test("流程编辑通知接入自动保存，日期适配器复用简历单日期的年月导航和网格", async () => {
  const h = harness(); const { context, form } = h;
  vm.runInContext(app.slice(app.indexOf("function dateInputValue("), app.indexOf("function syncDateRangeDisplay(")), context);
  let options;
  context.OfferBookmarkNotes = { ...notes, mount() {} };
  context.OfferInterviewFlow.mount = (_root, _flow, config) => { options = config; };
  context.openBookmarkEditor("job-a");
  let writes = 0; context.saveBookmarks = async () => { writes++; };
  options.onChange(); assert.equal(form.offerEditSave.dirty, true); await h.flush(); assert.equal(writes, 1);
  const { calendar } = options;
  assert.match(calendar.markup(), /data-calendar-toggle="years"/); assert.match(calendar.markup(), /data-resume-picker-clear/);
  const panel = calendar.make("2028-02-29");
  assert.equal(panel.month.getFullYear(), 2028); assert.equal(panel.month.getMonth(), 1);
  const grid = { innerHTML: "", closest: () => null };
  const hint = {}; const clear = {};
  const picker = { querySelector(selector) { return selector.includes("calendar-grid") ? grid : selector.includes("hint") ? hint : clear; } };
  calendar.render(picker, panel, "2028-02-29");
  assert.match(grid.innerHTML, /data-calendar-date="2028-02-29"[^>]*aria-pressed="true"/);
  const click = (attribute, value) => ({ target: { closest(selector) { return selector === `[data-calendar-${attribute}]` ? { dataset: { calendarSide: "single", [`calendar${attribute[0].toUpperCase()}${attribute.slice(1)}`]: value } } : null; } } });
  calendar.handle(click("toggle", "years"), panel); assert.equal(panel.view, "years");
  calendar.handle(click("year", "2029"), panel); assert.equal(panel.view, "months");
  calendar.handle(click("month", "12"), panel); assert.equal(panel.view, "days");
  calendar.handle(click("nav", "next"), panel); assert.equal(panel.month.getFullYear(), 2030); assert.equal(panel.month.getMonth(), 0);
});


test("节点编辑与岗位详情同步显示自动保存状态和错误", () => {
  const makeMessage = () => ({ textContent: "", dataset: {}, error: false, classList: { toggle(_name, value) { this.owner.error = value; } } });
  const main = makeMessage(), drawer = makeMessage();
  main.classList.owner = main; drawer.classList.owner = drawer;
  const context = vm.createContext({});
  vm.runInContext(app.slice(app.indexOf("function setBookmarkEditorMessage("), app.indexOf("function funnelMarkup(")), context);
  const form = { querySelector(selector) { return selector === "[data-edit-message]" ? main : drawer; } };
  context.setBookmarkEditorMessage(form, "保存失败，请重试", true);
  for (const message of [main, drawer]) { assert.equal(message.textContent, "保存失败，请重试"); assert.equal(message.error, true); }
  context.setBookmarkEditorMessage(form, "已自动保存");
  for (const message of [main, drawer]) { assert.equal(message.textContent, "已自动保存"); assert.equal(message.error, false); }
});
