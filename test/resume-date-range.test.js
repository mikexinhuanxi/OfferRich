import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import "../resume-schema.js";
import "../content/matcher.js";

const { RESUME_SCHEMA } = globalThis.OfferResumeSchema;
const { buildProfileEntries } = globalThis.OfferFieldMatcher;

const readFileText = (relative) => readFile(new URL(relative, import.meta.url), "utf8");

// app.js 依赖 DOM 无法直接 import，但日历状态机是纯函数。这里按大括号配平从源码里
// 抠出定义块，在测试进程里真正执行，避免只靠正则断言语法存在、却测不出行为。
function extractBlock(source, marker) {
  const start = source.indexOf(marker);
  if (start < 0) return "";
  let depth = 0;
  for (let index = source.indexOf("{", start); index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    else if (source[index] === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(start, index + 1);
    }
  }
  return "";
}

async function loadCalendarStateMachine() {
  const app = await readFileText("../app.js");
  const helpers = [
    extractBlock(app, "function startOfMonth(date)"),
    extractBlock(app, "function addCalendarMonths(date, amount)"),
    extractBlock(app, "function parseDateInputValue(value)"),
    extractBlock(app, "function dateInputValue(date)")
  ].join("\n");
  assert.ok(helpers.length > 60, "未能从 app.js 提取日历基础函数");

  const start = app.indexOf("const CALENDAR_VIEW_DAYS");
  const end = app.indexOf("function resetBookmarkCalendarMonths");
  assert.ok(start > 0 && end > start, "未能从 app.js 定位日历状态机区间");
  const machine = app.slice(start, end);
  assert.match(machine, /function pickCalendarPanelYear/);

  // 日期格渲染也一起提取，用来验证 single / start / end 三种侧位的真实输出。
  // 注意不能逐函数抠：calendarCellMarkup 的参数是解构写法，大括号配平会在参数处截断，
  // 所以从 calendarCellMarkup 的起点整段切到 calendarPanelBodyMarkup 的起点。
  const renderStart = app.indexOf("function calendarCellMarkup(");
  const renderEnd = app.indexOf("function calendarPanelBodyMarkup");
  assert.ok(renderStart > 0 && renderEnd > renderStart, "未能从 app.js 定位日历渲染区间");
  const renderers = app.slice(renderStart, renderEnd);
  assert.match(renderers, /function calendarGridMarkup/);

  const exported = "return { CALENDAR_YEAR_PAGE, CALENDAR_VIEW_DAYS, CALENDAR_VIEW_MONTHS, CALENDAR_VIEW_YEARS,"
    + " calendarYearPageStart, makeCalendarPanelState, resetCalendarState, shiftCalendarPanel,"
    + " openCalendarPanelView, pickCalendarPanelMonth, pickCalendarPanelYear, calendarGridMarkup };";
  return new Function(`${helpers}\n${machine}\n${renderers}\n${exported}`)();
}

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
  // 两个弹层都必须走共用的面板渲染与点击分发，不允许各自再写一套。
  assert.match(app, /function renderDatePicker\(\)[\s\S]*?calendarPanelBodyMarkup[\s\S]*?syncCalendarPanelChrome/);
  assert.match(app, /function renderResumeDatePicker\(\)[\s\S]*?calendarPanelBodyMarkup[\s\S]*?syncCalendarPanelChrome/);
  assert.match(app, /handleCalendarPanelViewClick\(event, bookmarkCalendar\)/);
  assert.match(app, /handleCalendarPanelViewClick\(event, resumeCalendar\)/);
});

test("日历面板改为按面板作用域查询，不再用全局属性选择器", async () => {
  const app = await readFileText("../app.js");
  // 投递记录与简历的弹层都用同一组 data-calendar-year-label / data-calendar-month-label，
  // 一旦有人改回 document.querySelector('[data-calendar-year-label]') 就会串到另一个弹层上。
  assert.doesNotMatch(app, /document\.querySelector\(\s*["'`]\[data-calendar/);
  assert.doesNotMatch(app, /bookmarkCalendarTitles/);
  assert.match(app, /panelElement\.querySelector\("\[data-calendar-year-label\]"\)/);
  assert.match(app, /panelElement\.querySelector\("\[data-calendar-month-label\]"\)/);
  assert.match(app, /bookmarkCalendarGrids\.start\?\.closest\("\.date-picker-panel"\)/);
});

test("日历网格重绘后仍按原始事件路径识别为弹层内部点击", async () => {
  const app = await readFileText("../app.js");
  const helper = extractBlock(app, "function eventPathContains");
  assert.ok(helper, "未找到事件路径判断函数");
  const { eventPathContains } = new Function(`${helper}\nreturn { eventPathContains };`)();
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
  const app = await readFileText("../app.js");
  const start = app.indexOf("const RESUME_DATE_PICKER_MARKUP");
  const end = app.indexOf("let resumeDatePicker = null");
  assert.ok(start > 0 && end > start);
  const markup = app.slice(start, end);
  assert.match(markup, /data-resume-calendar-grid="start"/);
  assert.match(markup, /data-resume-calendar-grid="end"/);
  assert.match(markup, /data-resume-picker-hint/);
  assert.match(markup, /data-resume-picker-clear/);
  assert.match(markup, /data-resume-picker-done/);
  assert.doesNotMatch(markup, /data-calendar-grid=/);
});

test("面板头部提供跨年与跨月导航，并支持点年选年、点月选月", async () => {
  const app = await readFileText("../app.js");
  const html = await readFileText("../index.html");
  for (const source of [app, html]) {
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

test("简历日期弹层同时写回开始与结束时间并触发保存", async () => {
  const app = await readFileText("../app.js");
  assert.match(app, /function openResumeDatePicker\(trigger\)/);
  assert.match(app, /function closeResumeDatePicker\(\)/);
  assert.match(app, /function selectResumeDate\(side, value\)/);
  assert.match(app, /function clearResumeDateRange\(\)/);
  assert.match(app, /record\.startDate = value;/);
  assert.match(app, /record\.endDate = value;/);
  assert.match(app, /record\.endDatePresent = false;/);
  assert.match(app, /record\.startDate = "";/);
  assert.match(app, /record\.endDate = "";/);
  assert.match(app, /selectResumeDate\(rangeButton\.dataset\.calendarSide, rangeButton\.dataset\.calendarDate\)/);
  assert.match(app, /function selectResumeDate[\s\S]*?scheduleSave\(\);/);
  assert.match(app, /function clearResumeDateRange[\s\S]*?scheduleSave\(\);/);
});

test("单个日期字段也改为触发按钮加单月历弹层", async () => {
  const app = await readFileText("../app.js");
  // 单值日期：生日、到岗时间、出生日期、获奖/获得/发表时间，全部不再用原生日期输入。
  assert.doesNotMatch(app, /<input [^>]*type="date"/);
  assert.match(app, /class="date-single-trigger\$\{value \? " has-value" : ""\}"/);
  assert.match(app, /data-resume-day-trigger/);
  assert.match(app, /aria-label="选择\$\{escapeHtml\(field\.label\)\}"/);
  assert.match(app, /\$\{escapeHtml\(value \? String\(value\) : field\.placeholder\)\}/);
  assert.match(app, /function openResumeDayPicker\(trigger\)/);
  assert.match(app, /function closeResumeDayPicker\(\)/);
  assert.match(app, /function selectResumeDay\(value\)/);
  assert.match(app, /function clearResumeDay\(\)/);
  assert.match(app, /function resetResumeDayCalendar\(\)/);
  assert.match(app, /function syncResumeDayTrigger\(\)/);
  assert.match(app, /function renderResumeDayPicker\(\)/);
  // 单日期弹层复用同一套状态机与面板渲染，侧位标识是 single。
  assert.match(app, /handleCalendarPanelViewClick\(event, resumeDayCalendar\)/);
  assert.match(app, /calendarPanelBodyMarkup\(\{ side: "single", panel, startValue: value, endValue: "" \}\)/);
  assert.match(app, /const single = side === "single";/);
  assert.match(app, /const label = single \? "日期" : side === "start" \? "开始日期" : "结束日期";/);
  assert.match(app, /data-resume-calendar-grid="single"/);
  assert.match(app, /data-calendar-side="single"/);
  // 选完日期立即写回、保存并收起；清除后弹层保持打开。
  assert.match(app, /function selectResumeDay\(value\) \{[\s\S]*?record\[resumeDayPicker\.field\] = value;[\s\S]*?scheduleSave\(\);\n  closeResumeDayPicker\(\);/);
  assert.match(app, /function clearResumeDay[\s\S]*?scheduleSave\(\);\n\}/);
  // 两种弹层互斥：打开任何一个都会先收起另一个。
  assert.match(app, /function closeResumeDatePickers\(\) \{\n  closeResumeDatePicker\(\);\n  closeResumeDayPicker\(\);\n\}/);
  assert.match(app, /openResumeDatePicker[\s\S]{0,400}closeResumeDatePickers\(\);/);
  assert.match(app, /openResumeDayPicker[\s\S]{0,400}closeResumeDatePickers\(\);/);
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
  assert.match(app, /\[data-resume-date-trigger\]"\)\) \{\n    closeResumeDatePicker\(\);/);
  assert.match(app, /\[data-resume-day-trigger\]"\)\) \{\n    closeResumeDayPicker\(\);/);
  assert.match(app, /event\.key === "Escape" && \(resumeDatePicker \|\| resumeDayPicker\)\) closeResumeDatePickers\(\)/);
  assert.match(app, /if \(resumeDatePicker\) alignDatePicker\(resumeDatePicker\.picker, resumeDatePicker\.container\);/);
  assert.match(app, /if \(resumeDayPicker\) alignDatePicker\(resumeDayPicker\.picker, resumeDayPicker\.container\);/);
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
  const { calendarGridMarkup } = await loadCalendarStateMachine();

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
  const { CALENDAR_VIEW_DAYS, makeCalendarPanelState, shiftCalendarPanel } = await loadCalendarStateMachine();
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
  const machine = await loadCalendarStateMachine();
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
  const machine = await loadCalendarStateMachine();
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
  const machine = await loadCalendarStateMachine();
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
  const machine = await loadCalendarStateMachine();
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
