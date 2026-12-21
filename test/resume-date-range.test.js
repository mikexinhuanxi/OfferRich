import test from "node:test";
import vm from "node:vm";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import "../resume-schema.js";
import "../content/matcher.js";

const { RESUME_SCHEMA } = globalThis.OfferResumeSchema;
const { buildProfileEntries } = globalThis.OfferFieldMatcher;

const readFileText = (relative) => readFile(new URL(relative, import.meta.url), "utf8");

const appSource = await readFileText("../app.js");
const calendarSource = appSource.slice(appSource.indexOf("function dateInputValue("), appSource.indexOf("let bookmarkPhaseTransition ="));
const clickSource = appSource.slice(appSource.indexOf('form.addEventListener("click", (event) => {\n  const dateTrigger'), appSource.indexOf('saveButton.addEventListener("click"'));

function loadCalendarStateMachine() {
  const context = vm.createContext({ Date });
  vm.runInContext(calendarSource, context);
  return vm.runInContext(`({ CALENDAR_YEAR_PAGE, CALENDAR_VIEW_DAYS, CALENDAR_VIEW_MONTHS, CALENDAR_VIEW_YEARS,
    calendarYearPageStart, makeCalendarPanelState, resetCalendarState, shiftCalendarPanel,
    openCalendarPanelView, pickCalendarPanelMonth, pickCalendarPanelYear, calendarGridMarkup,
    calendarPanelMarkup, resumePickerMarkup, eventPathContains })`, context);
}

// 真实表单点击处理器与日历状态机共用同一上下文，每个弹层拥有自己的网格和按钮。
function pickerHarness() {
  const node = () => ({
    classList: { add() {}, remove() {}, toggle() {} }, closest: () => null,
    children: new Map(), querySelector(key) {
      if (!this.children.has(key)) this.children.set(key, node());
      return this.children.get(key);
    },
    appendChild(child) { this.child = child; }, remove() { this.removed = true; },
    contains: () => true, getBoundingClientRect: () => ({ left: 0 })
  });
  const state = { basicInfo: { birthday: "2000-02-29" }, education: [
    { dateRange: { startDate: "2018-09-01", endDate: "2022-06-30", endDatePresent: false } },
    { dateRange: { startDate: "", endDate: "", endDatePresent: true } }
  ] };
  let click, saves = 0;
  const context = vm.createContext({
    state, RESUME_SCHEMA, document: {
      createElement: node,
      querySelector(selector) {
        assert.equal(selector, ".topbar");
        return { getBoundingClientRect: () => ({ bottom: 64 }) };
      }
    }, window: { innerWidth: 1000, innerHeight: 720 },
    form: { addEventListener(name, fn) { assert.equal(name, "click"); click = fn; } }, scheduleSave() { saves++; },
    bookmarkCalendar: {}, bookmarkDatePicker: node(), bookmarkDatePickerHint: {},
    bookmarkFrom: { value: "2024-02-29" }, bookmarkTo: { value: "2025-01-01" },
    bookmarkFromDisplay: { ...node(), setAttribute() {} }, bookmarkToDisplay: { ...node(), setAttribute() {} },
    bookmarkDateRangePicker: node(), renderBookmarks() {}
  });
  vm.runInContext(calendarSource + clickSource, context);
  const dispatch = (selector, element = {}) => click({ target: { ...element, closest: query => query.includes(selector) ? element : null } });
  function open(single, index = 0) {
    const container = node();
    const attr = single ? "data-resume-day-trigger" : "data-resume-date-trigger";
    const trigger = { ...node(), hasAttribute: key => key === attr, closest: () => container,
      dataset: single ? { section: "basicInfo", field: "birthday" } : { section: "education", field: "dateRange", index } };
    dispatch(`[${attr}]`, trigger);
    return { container, picker: container.child, trigger };
  }
  return { context, state, open, saves: () => saves, clear: () => dispatch("[data-resume-picker-clear]"),
    pick: (side, date, disabled = false) => dispatch("[data-calendar-date]", { disabled, dataset: { calendarSide: side, calendarDate: date } }) };
}

test("简历日历优先朝下，空间不够时向上展开并避开固定顶栏", () => {
  const h = pickerHarness();
  const { picker, container } = h.open(false);
  picker.offsetWidth = 560;
  picker.offsetHeight = 400;
  const active = new Set();
  picker.classList = {
    add: name => active.add(name), remove: name => active.delete(name),
    toggle: (name, on) => on ? active.add(name) : active.delete(name)
  };
  container.getBoundingClientRect = () => ({ left: 520, top: 590, bottom: 634 });
  h.context.alignDatePicker(picker, container);
  assert.deepEqual([...active], ["is-flipped", "opens-above"]);
  for (const top of [430, 98]) {
    container.getBoundingClientRect = () => ({ left: 100, top, bottom: top + 44 });
    h.context.alignDatePicker(picker, container);
    assert.equal(active.size, 0);
  }
  assert.equal(h.saves(), 0);
});

test("五个带起止时间的分区共用同一个 date-range 字段", () => {
  const sections = RESUME_SCHEMA
    .filter((section) => section.fields.some((field) => field.type === "date-range"))
    .map((section) => section.id);
  assert.deepEqual(sections, ["education", "internship", "project", "campusPosition", "campusActivity"]);
  for (const section of RESUME_SCHEMA.filter((item) => sections.includes(item.id))) {
    const rangeFields = section.fields.filter((field) => field.type === "date-range");
    assert.equal(rangeFields.length, 1);
    assert.equal(rangeFields[0].id, "dateRange");
  }
});

test("编辑简历的起止日期改为触发按钮，不再各自弹出原生日期控件", async () => {
  const app = await readFileText("../app.js");
  assert.match(app, /data-resume-date-trigger/);
  assert.match(app, /class="date-range-value\$\{selected \? " has-value" : ""\}"/);
  assert.doesNotMatch(app, /type="date" name="\$\{path\}\.startDate"/);
  assert.doesNotMatch(app, /type="date" name="\$\{path\}\.endDate"/);
  assert.doesNotMatch(app, /aria-label="开始日期"/);
});

test("编辑简历仍保留至今开关及其只读规则", async () => {
  const app = await readFileText("../app.js");
  assert.match(app, /data-subfield="endDatePresent"/);
  assert.match(app, /<span>至今<\/span>/);
  assert.match(app, /present \? "disabled" : ""/);
});

test("投递记录与编辑简历共用同一套日历渲染与状态机", async () => {
  const app = await readFileText("../app.js");
  assert.match(app, /function calendarCellMarkup\(\{ side, date, startValue = "", endValue = "" \}\)/);
  assert.match(app, /function calendarGridMarkup\(\{ month, side, startValue = "", endValue = "" \}\)/);
  assert.match(app, /function calendarPanelBodyMarkup\(\{ side, panel, startValue, endValue \}\)/);
  assert.match(app, /function syncCalendarPanelChrome\(\{ panelElement, grid, panel \}\)/);
  assert.match(app, /function shiftCalendarPanel\(panel, action\)/);
  assert.match(app, /function handleCalendarPanelViewClick\(event, calendar\)/);
  assert.match(app, /function renderDatePicker\(\)[\s\S]*?renderCalendarPanel\(panels\.querySelector/);
  assert.match(app, /function renderResumeDatePicker\(\)[\s\S]*?renderCalendarPanel\(picker\.querySelector/);
  assert.match(app, /handleCalendarPanelViewClick\(event, bookmarkCalendar\)/);
  assert.match(app, /handleCalendarPanelViewClick\(event, resumeDatePicker\.calendar\)/);
});

test("日历面板改为按面板作用域查询，不再用全局属性选择器", async () => {
  const app = await readFileText("../app.js");
  // 投递记录与简历的弹层都用同一组 data-calendar-year-label / data-calendar-month-label，
  // 一旦有人改回 document.querySelector('[data-calendar-year-label]') 就会串到另一个弹层上。
  assert.doesNotMatch(app, /document\.querySelector\(\s*["'`]\[data-calendar/);
  assert.doesNotMatch(app, /bookmarkCalendarTitles/);
  assert.match(app, /panelElement\.querySelector\("\[data-calendar-year-label\]"\)/);
  assert.match(app, /panelElement\.querySelector\("\[data-calendar-month-label\]"\)/);
  assert.match(app, /panelElement: grid\.closest\("\.date-picker-panel"\)/);
});

test("日历网格重绘后仍按原始事件路径识别为弹层内部点击", async () => {
  const app = await readFileText("../app.js");
  const { eventPathContains } = loadCalendarStateMachine();
  const picker = {};
  const detachedTarget = {};
  const root = {};
  const event = {
    target: detachedTarget,
    composedPath: () => [detachedTarget, {}, picker, root]
  };
  assert.equal(eventPathContains(event, picker), true);
  assert.match(app, /eventPathContains\(event, resumeDatePicker\.picker\)/);
});

test("简历日期弹层保留自己的容器属性并复用同一套面板结构", async () => {
  const markup = loadCalendarStateMachine().resumePickerMarkup(false);
  assert.match(markup, /data-resume-calendar-grid="start"/);
  assert.match(markup, /data-resume-calendar-grid="end"/);
  assert.match(markup, /data-resume-picker-hint/);
  assert.match(markup, /data-resume-picker-clear/);
  assert.match(markup, /data-resume-picker-done/);
  assert.doesNotMatch(markup, /data-calendar-grid=/);
});

test("面板头部提供跨年与跨月导航，并支持点年选年、点月选月", async () => {
  const { resumePickerMarkup, calendarPanelMarkup } = loadCalendarStateMachine();
  const app = resumePickerMarkup(false);
  const html = calendarPanelMarkup("start", true) + calendarPanelMarkup("end", true);
  for (const source of [app, html, resumePickerMarkup(true)]) {
    assert.match(source, /data-calendar-nav="prev-year"/);
    assert.match(source, /data-calendar-nav="next-year"/);
    assert.match(source, /data-calendar-nav="prev"/);
    assert.match(source, /data-calendar-nav="next"/);
    assert.match(source, /data-calendar-toggle="years"/);
    assert.match(source, /data-calendar-toggle="months"/);
    assert.match(source, /data-calendar-year-label/);
    assert.match(source, /data-calendar-month-label/);
  }
  assert.match(html, /aria-label="开始时间上一年"/);
  assert.match(html, /aria-label="结束时间下一年"/);
  assert.match(app, /aria-label="开始时间上一年"/);
});

test("导航步长随视图切换：日期视图翻月、月份视图翻年、年份视图整页翻 12 年", async () => {
  const app = await readFileText("../app.js");
  assert.match(app, /const CALENDAR_YEAR_PAGE = 12;/);
  assert.match(app, /\[CALENDAR_VIEW_DAYS\]: \{ prev: \["month", -1\], next: \["month", 1\], "prev-year": \["year", -1\], "next-year": \["year", 1\] \}/);
  assert.match(app, /\[CALENDAR_VIEW_MONTHS\]: \{ prev: \["year", -1\], next: \["year", 1\], "prev-year": \["year", -1\], "next-year": \["year", 1\] \}/);
  assert.match(app, /\[CALENDAR_VIEW_YEARS\]: \{ prev: \["page", -CALENDAR_YEAR_PAGE\], next: \["page", CALENDAR_YEAR_PAGE\][^}]*\}/);
  assert.match(app, /function calendarYearPageStart\(year\) \{\n  return Math\.floor\(year \/ CALENDAR_YEAR_PAGE\) \* CALENDAR_YEAR_PAGE;/);
  assert.match(app, /function shiftCalendarPanel\(panel, action\) \{\n  const step = CALENDAR_NAV_STEPS\[panel\.view\]\?\.\[action\];/);
});

test("选月选年写回面板状态并回到日期视图，年份页按 12 年对齐", async () => {
  const app = await readFileText("../app.js");
  assert.match(app, /function pickCalendarPanelMonth\(panel, monthNumber\) \{\n  panel\.month = new Date\(panel\.month\.getFullYear\(\), monthNumber - 1, 1\);\n  panel\.view = CALENDAR_VIEW_DAYS;/);
  assert.match(app, /function pickCalendarPanelYear\(panel, year\) \{\n  panel\.month = new Date\(year, panel\.month\.getMonth\(\), 1\);\n  panel\.view = CALENDAR_VIEW_MONTHS;/);
  assert.match(app, /function openCalendarPanelView\(panel, view\) \{\n  if \(panel\.view === view\) return;\n  panel\.view = view;\n  if \(view === CALENDAR_VIEW_YEARS\) panel\.yearPage = calendarYearPageStart\(panel\.month\.getFullYear\(\)\);/);
  assert.match(app, /data-calendar-month="\$\{value\}"/);
  assert.match(app, /data-calendar-year="\$\{value\}"/);
  assert.match(app, /class="calendar-month\$\{value === selected \? " is-selected" : ""\}"/);
  assert.match(app, /class="calendar-year\$\{value === selected \? " is-selected" : ""\}"/);
});

test("视图切换同时更新头部标题、网格列数和星期行显隐", async () => {
  const app = await readFileText("../app.js");
  assert.match(app, /panelElement\.classList\.toggle\("is-month-view", monthView\)/);
  assert.match(app, /panelElement\.classList\.toggle\("is-year-view", yearView\)/);
  assert.match(app, /grid\.classList\.toggle\("is-picker-grid", monthView \|\| yearView\)/);
  assert.match(app, /const weekdays = panelElement\.querySelector\("\.calendar-weekdays"\);\n  if \(weekdays\) weekdays\.hidden = monthView \|\| yearView;/);
  assert.match(app, /yearLabel\.textContent = yearView \? `\$\{panel\.yearPage\} - \$\{panel\.yearPage \+ CALENDAR_YEAR_PAGE - 1\}` : `\$\{panel\.month\.getFullYear\(\)\}年`;/);
  assert.match(app, /monthLabel\.textContent = `\$\{panel\.month\.getMonth\(\) \+ 1\}月`;/);
  const styles = await readFileText("../styles.css");
  assert.match(styles, /\.calendar-grid\.is-picker-grid \{ grid-template-columns: repeat\(4, minmax\(0, 1fr\)\); gap: 6px; \}/);
  assert.match(styles, /\.calendar-month\.is-selected, \.calendar-year\.is-selected \{ color: #fff; background: var\(--primary\); font-weight: 750; \}/);
  assert.match(styles, /\.date-picker-panel\.is-month-view \.date-picker-nav\[data-calendar-nav\$="-year"\]/);
  assert.match(styles, /\.date-picker-panel\.is-year-view \.date-picker-title \{ pointer-events: none; \}/);
  assert.match(styles, /\.date-picker-nav\[data-calendar-nav\$="-year"\] \{ font-size: 17px; \}/);
});

test("投递日历在自己的容器初始化，按范围筛选，和简历弹层互不影响", () => {
  const h = pickerHarness();
  const { context: c } = h;
  c.renderDatePicker();
  const panels = c.bookmarkDatePicker.querySelector(".date-picker-panels");
  assert.match(panels.innerHTML, /id="bookmark-calendar-start"/);
  assert.match(panels.innerHTML, /id="bookmark-calendar-end"/);
  assert.match(panels.querySelector("#bookmark-calendar-start").innerHTML, /data-calendar-date="2024-02-29"[^>]*aria-pressed="true"/);
  assert.equal(c.bookmarkDatePickerHint.textContent, "2024-02-29 至 2025-01-01");
  h.open(false);
  c.selectBookmarkDate("start", "2025-02-01");
  assert.equal(c.bookmarkTo.value, "");
  c.selectBookmarkDate("end", "2025-01-31");
  assert.equal(c.bookmarkTo.value, "");
  c.selectBookmarkDate("end", "2025-06-30");
  assert.equal(c.bookmarkDatePicker.hidden, true);
  assert.equal(c.bookmarkTo.value, "2025-06-30");
  assert.equal(h.state.education[0].dateRange.endDate, "2022-06-30");
  assert.equal(h.saves(), 0);
});

test("起止日期仅写当前经历，拒绝逆序结束日期，清空后弹层仍可继续选择", () => {
  const h = pickerHarness();
  const { picker, container } = h.open(false);
  const panels = picker.querySelector(".date-picker-panels");
  Object.assign(panels, { scrollHeight: 672, clientHeight: 330, scrollTop: 0,
    firstElementChild: { offsetTop: 14 }, lastElementChild: { offsetTop: 356 } });
  const { dateRange } = h.state.education[0];
  h.pick("start", "2024-02-29");
  assert.equal(panels.scrollTop, 342);
  assert.equal(dateRange.startDate, "2024-02-29");
  assert.equal(dateRange.endDate, "");
  h.pick("end", "2024-02-28");
  h.pick("end", "2024-03-01", true);
  assert.equal(h.saves(), 1);
  h.pick("end", "2024-03-01");
  assert.equal(container.querySelector('[data-subfield="endDate"]').textContent, "2024-03-01");
  assert.equal(dateRange.endDate, "2024-03-01");
  h.clear();
  assert.equal(panels.scrollTop, 0);
  assert.deepEqual(dateRange, { startDate: "", endDate: "", endDatePresent: false });
  assert.equal(picker.querySelector("[data-resume-picker-clear]").disabled, true);
  assert.ok(!picker.removed);
  const other = h.open(false, 1);
  assert.equal(picker.removed, true);
  h.pick("start", "2024-05-01");
  const end = other.container.querySelector('[data-subfield="endDate"]');
  const present = other.container.querySelector('[data-subfield="endDatePresent"]');
  assert.equal(end.disabled, true);
  assert.equal(present.checked, true);
  assert.equal(end.textContent, "至今");
  h.pick("end", "2024-06-30");
  assert.equal(h.state.education[1].dateRange.endDatePresent, false);
  assert.equal(present.checked, false);
  assert.equal(end.disabled, false);
  assert.equal(dateRange.startDate, "");
  assert.equal(h.saves(), 5);
});

test("单日期与区间互斥，清除保留弹层，选中写回后立即收起", () => {
  const h = pickerHarness();
  const range = h.open(false);
  const { picker, trigger } = h.open(true);
  assert.equal(range.picker.removed, true);
  assert.match(picker.innerHTML, /data-resume-calendar-grid="single"/);
  assert.match(picker.innerHTML, /data-calendar-side="single"/);
  assert.doesNotMatch(picker.innerHTML, /data-calendar-side="(start|end)"/);
  assert.match(picker.querySelector('[data-resume-calendar-grid="single"]').innerHTML, /data-calendar-date="2000-02-29"[^>]*aria-pressed="true"/);
  h.clear();
  assert.equal(h.state.basicInfo.birthday, "");
  assert.equal(trigger.textContent, "选择出生日期");
  assert.ok(!picker.removed);
  h.pick("single", "2004-02-29");
  assert.equal(h.state.basicInfo.birthday, "2004-02-29");
  assert.equal(trigger.textContent, "2004-02-29");
  assert.equal(picker.removed, true);
  assert.equal(h.saves(), 2);
  const single = h.open(true);
  h.open(false);
  assert.equal(single.picker.removed, true);
});

test("单个日期字段也改为触发按钮加单月历弹层", async () => {
  const app = await readFileText("../app.js");
  // 单值日期：生日、到岗时间、出生日期、获奖/获得/发表时间，全部不再用原生日期输入。
  assert.doesNotMatch(app, /<input [^>]*type="date"/);
  assert.match(app, /class="date-single-trigger\$\{value \? " has-value" : ""\}"/);
  assert.match(app, /data-resume-day-trigger/);
  assert.match(app, /aria-label="选择\$\{escapeHtml\(field\.label\)\}"/);
  assert.match(app, /\$\{escapeHtml\(value \? String\(value\) : field\.placeholder\)\}/);
  assert.match(app, /renderSingleDatePicker\(picker, calendar\.single/);
  assert.match(app, /const single = side === "single";/);
  assert.match(app, /const label = single \? "日期" : side === "start" \? "开始日期" : "结束日期";/);
  const styles = await readFileText("../styles.css");
  assert.match(styles, /\.date-range \.date-range-value, \.date-single-trigger \{/);
  assert.match(styles, /\.resume-day-picker \{ z-index: 60; width: min\(320px, calc\(100vw - 32px\)\); \}/);
  assert.match(styles, /\.resume-day-picker \.date-picker-panels \{ grid-template-columns: minmax\(0, 1fr\); \}/);
  assert.match(styles, /\.field \{ position: relative; display: grid; gap: 8px; min-width: 0; \}/);
  assert.match(styles, /\.resume-day-picker, \.resume-day-picker\.is-flipped \{ right: 0; left: 0; width: auto; \}/);
});

test("表单重建、上锁、切换视图和点外部都会收起简历日期弹层", async () => {
  const app = await readFileText("../app.js");
  assert.match(app, /function render\(\) \{\n  \/\/ 表单会整体重建[\s\S]*?closeResumeDatePickers\(\);/);
  assert.match(app, /if \(locked\) \{\n    \/\/ 锁定前先收起日期弹层[\s\S]*?closeResumeDatePickers\(\);/);
  assert.match(app, /if \(current !== "resume"\) \{\n    closeResumeModal\(\);\n    closeResumeDatePickers\(\);/);
  assert.match(app, /!eventPathContains\(event, resumeDatePicker\.picker\) && !eventPathContains\(event, resumeDatePicker\.trigger\)\) \{\n    closeResumeDatePickers\(\);/);
  assert.match(app, /event\.key === "Escape" && resumeDatePicker\) closeResumeDatePickers\(\)/);
  assert.match(app, /if \(resumeDatePicker\) alignDatePicker\(resumeDatePicker\.picker, resumeDatePicker\.container\);/);
});

test("简历日期仍以 YYYY-MM-DD 写入资料，自动填写契约不变", async () => {
  const app = await readFileText("../app.js");
  assert.match(app, /return `\$\{year\}-\$\{month\}-\$\{day\}`;/);
  assert.doesNotMatch(app, /startDate: \{ year/);
  const entries = buildProfileEntries({
    education: [{ schoolName: "示例大学", dateRange: { startDate: "2020-09-01", endDate: "2024-06-30", endDatePresent: false } }]
  }, RESUME_SCHEMA);
  const start = entries.find((entry) => entry.key === "education.0.dateRange.startDate");
  const end = entries.find((entry) => entry.key === "education.0.dateRange.endDate");
  assert.equal(start.value, "2020-09-01");
  assert.equal(end.value, "2024-06-30");
  assert.equal(end.skipAutoFill, false);
});

test("至今状态在自动填写里仍然跳过结束日期", () => {
  const entries = buildProfileEntries({
    project: [{ projectName: "示例项目", dateRange: { startDate: "2023-01-01", endDate: "", endDatePresent: true } }]
  }, RESUME_SCHEMA);
  const end = entries.find((entry) => entry.key === "project.0.dateRange.endDate");
  assert.equal(end.value, "至今");
  assert.equal(end.skipAutoFill, true);
});

test("日历渲染：single 侧位高亮选中日期，没有区间高亮也没有置灰", async () => {
  const { calendarGridMarkup } = loadCalendarStateMachine();

  const single = calendarGridMarkup({ month: new Date(2026, 8, 1), side: "single", startValue: "2026-09-13", endValue: "" });
  assert.match(single, /data-calendar-date="2026-09-13"[^>]*aria-pressed="true"/);
  assert.match(single, /aria-label="日期 2026-09-13"/);
  assert.doesNotMatch(single, /is-in-range/);
  assert.doesNotMatch(single, / disabled/);

  // 对照：起止弹层的结束面板会把早于开始时间的日期置灰、区间内高亮。
  const end = calendarGridMarkup({ month: new Date(2026, 8, 1), side: "end", startValue: "2026-09-10", endValue: "2026-09-13" });
  assert.match(end, /data-calendar-date="2026-09-05"[^>]*disabled/);
  assert.match(end, /is-in-range/);
  assert.match(end, /aria-label="结束日期 2026-09-13"/);
});

test("日历状态机：日期视图翻月、双箭头翻年，互不干扰", async () => {
  const { CALENDAR_VIEW_DAYS, makeCalendarPanelState, shiftCalendarPanel } = loadCalendarStateMachine();
  const panel = makeCalendarPanelState(new Date(2026, 8, 1));
  assert.equal(panel.view, CALENDAR_VIEW_DAYS);
  assert.equal(panel.yearPage, 2016);

  shiftCalendarPanel(panel, "prev");
  assert.equal(panel.month.getFullYear(), 2026);
  assert.equal(panel.month.getMonth(), 7, "单箭头在日期视图翻一个月");

  shiftCalendarPanel(panel, "next-year");
  assert.equal(panel.month.getFullYear(), 2027);
  assert.equal(panel.month.getMonth(), 7, "双箭头在日期视图翻一年并保留月份");

  shiftCalendarPanel(panel, "prev-year");
  shiftCalendarPanel(panel, "next");
  assert.equal(panel.month.getFullYear(), 2026);
  assert.equal(panel.month.getMonth(), 8, "翻月不会改动年份");

  // 12 月 +1 个月要进位到下一年 1 月，不能留在 13 月。
  const december = makeCalendarPanelState(new Date(2026, 11, 1));
  shiftCalendarPanel(december, "next");
  assert.equal(december.month.getFullYear(), 2027);
  assert.equal(december.month.getMonth(), 0);
});

test("日历状态机：月份视图翻年、年份视图整页翻 12 年", async () => {
  const machine = loadCalendarStateMachine();
  const { CALENDAR_YEAR_PAGE, CALENDAR_VIEW_MONTHS, CALENDAR_VIEW_YEARS, makeCalendarPanelState, shiftCalendarPanel, openCalendarPanelView } = machine;
  assert.equal(CALENDAR_YEAR_PAGE, 12);

  const panel = makeCalendarPanelState(new Date(2026, 8, 1));
  openCalendarPanelView(panel, CALENDAR_VIEW_MONTHS);
  shiftCalendarPanel(panel, "prev");
  assert.equal(panel.month.getFullYear(), 2025, "月份视图翻年");
  assert.equal(panel.month.getMonth(), 8, "翻年不改月份");
  assert.equal(panel.view, CALENDAR_VIEW_MONTHS, "翻页不退出当前视图");

  openCalendarPanelView(panel, CALENDAR_VIEW_YEARS);
  assert.equal(panel.yearPage, 2016);
  shiftCalendarPanel(panel, "next");
  assert.equal(panel.yearPage, 2028, "年份视图整页翻 12 年");
  shiftCalendarPanel(panel, "prev");
  assert.equal(panel.yearPage, 2016);
});

test("日历状态机：选月回到日期视图，选年进入月份视图", async () => {
  const machine = loadCalendarStateMachine();
  const { CALENDAR_VIEW_DAYS, CALENDAR_VIEW_MONTHS, CALENDAR_VIEW_YEARS, makeCalendarPanelState, openCalendarPanelView, pickCalendarPanelMonth, pickCalendarPanelYear } = machine;

  const panel = makeCalendarPanelState(new Date(2026, 8, 1));
  openCalendarPanelView(panel, CALENDAR_VIEW_MONTHS);
  pickCalendarPanelMonth(panel, 2);
  assert.equal(panel.month.getFullYear(), 2026);
  assert.equal(panel.month.getMonth(), 1);
  assert.equal(panel.view, CALENDAR_VIEW_DAYS, "选完月份直接回到日期视图");

  openCalendarPanelView(panel, CALENDAR_VIEW_YEARS);
  pickCalendarPanelYear(panel, 2019);
  assert.equal(panel.month.getFullYear(), 2019);
  assert.equal(panel.month.getMonth(), 1, "选年保留原来选中的月份");
  assert.equal(panel.view, CALENDAR_VIEW_MONTHS, "选完年份停在月份视图，可以接着选月");
});

test("日历状态机：年份页按 12 年对齐，重复进入不丢翻页结果", async () => {
  const machine = loadCalendarStateMachine();
  const { CALENDAR_VIEW_YEARS, calendarYearPageStart, makeCalendarPanelState, openCalendarPanelView } = machine;
  assert.equal(calendarYearPageStart(2026), 2016);
  assert.equal(calendarYearPageStart(2016), 2016);
  assert.equal(calendarYearPageStart(0), 0);
  assert.equal(calendarYearPageStart(1999), 1992);
  // 年份页从 0 起按 12 年切分，所以 2000 落在 1992 - 2003 这一页。
  assert.equal(calendarYearPageStart(2000), 1992);
  assert.equal(calendarYearPageStart(2004), 2004);

  const panel = makeCalendarPanelState(new Date(2026, 8, 1));
  openCalendarPanelView(panel, CALENDAR_VIEW_YEARS);
  assert.equal(panel.yearPage, 2016);
  openCalendarPanelView(panel, CALENDAR_VIEW_YEARS);
  assert.equal(panel.yearPage, 2016, "已在年份视图时不重复初始化");
});

test("日历状态机：重置用已选值定位两个面板，只选开始时间时结束面板顺延一个月", async () => {
  const machine = loadCalendarStateMachine();
  const { CALENDAR_VIEW_DAYS, resetCalendarState } = machine;

  const both = { start: null, end: null };
  resetCalendarState(both, "2024-09-12", "2025-06-30");
  assert.equal(both.start.month.getFullYear(), 2024);
  assert.equal(both.start.month.getMonth(), 8);
  assert.equal(both.end.month.getFullYear(), 2025);
  assert.equal(both.end.month.getMonth(), 5);
  assert.equal(both.start.view, CALENDAR_VIEW_DAYS);
  assert.equal(both.end.view, CALENDAR_VIEW_DAYS);

  const onlyStart = { start: null, end: null };
  resetCalendarState(onlyStart, "2024-09-12", "");
  assert.equal(onlyStart.start.month.getMonth(), 8);
  assert.equal(onlyStart.end.month.getFullYear(), 2024);
  assert.equal(onlyStart.end.month.getMonth(), 9, "结束面板顺延到开始月的下一个月");

  const empty = { start: null, end: null };
  resetCalendarState(empty, "", "");
  assert.equal(empty.end.month.getTime() - empty.start.month.getTime() > 0, true);

  // 重开弹层要回到日期视图，避免上次停在月份/年份选择。
  const stale = { start: null, end: null };
  resetCalendarState(stale, "2024-09-12", "2025-06-30");
  stale.start.view = "years";
  stale.end.view = "months";
  resetCalendarState(stale, "2024-09-12", "2025-06-30");
  assert.equal(stale.start.view, CALENDAR_VIEW_DAYS);
  assert.equal(stale.end.view, CALENDAR_VIEW_DAYS);
});
