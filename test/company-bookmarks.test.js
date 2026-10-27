import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

await import(`../company-bookmarks.js?test=${Date.now()}`);
const {
  normalizeBookmark,
  upsertBookmark,
  removeBookmark,
  filterBookmarks,
  findSameBookmark,
  saveBookmarks,
  loadBookmarks,
  computeInsights,
  detectCompanyFromPageData,
  daysSince,
  exportBookmarksCsv,
  urlHost,
  STAGE_OPTIONS,
  PHASE_OPTIONS,
  COMPANY_TYPE_OPTIONS,
  APPLICATION_TYPE_OPTIONS,
  STORAGE_KEY
} = globalThis.OfferCompanyBookmarks;

test("投递记录字段会补全默认值并清理文本", () => {
  const now = 1700000000000;
  const normalized = normalizeBookmark({ company: "  字节跳动\n招聘 " }, now);
  assert.equal(normalized.company, "字节跳动 招聘");
  assert.equal(normalized.position, "");
  assert.equal(normalized.location, "");
  assert.equal(normalized.url, "");
  assert.equal(normalized.stage, "submitted");
  assert.equal(normalized.phase, "active");
  assert.equal(normalized.companyType, "");
  assert.equal(normalized.applicationType, "");
  assert.equal(normalized.note, "");
  assert.equal(normalized.createdAt, now);
  assert.equal(normalized.updatedAt, now);
  assert.match(normalized.id, /^bm_/);

  const kept = normalizeBookmark(
    { id: "bm_x", company: "腾讯", position: "产品", stage: "interview", phase: "ended", url: "https://careers.tencent.com/1#top", note: "内推", createdAt: 1, updatedAt: 2 },
    now
  );
  assert.equal(kept.id, "bm_x");
  assert.equal(kept.stage, "interview");
  assert.equal(kept.phase, "ended");
  assert.equal(kept.createdAt, 1);
  assert.equal(kept.updatedAt, 2);
  assert.equal(kept.url, "https://careers.tencent.com/1");

  const typed = normalizeBookmark({ company: "腾讯", companyType: "private", applicationType: "autumn_recruitment" }, now);
  assert.equal(typed.companyType, "private");
  assert.equal(typed.applicationType, "autumn_recruitment");
  assert.equal(normalizeBookmark({ company: "A", companyType: "不支持" }, now).companyType, "");
  assert.equal(normalizeBookmark({ company: "A", applicationType: "不支持" }, now).applicationType, "");

  assert.equal(normalizeBookmark({ company: "A", stage: "bogus" }, now).stage, "submitted");
  assert.equal(normalizeBookmark({ company: "A", phase: "bogus" }, now).phase, "active");
  assert.equal(normalizeBookmark({ company: "A", url: "javascript:alert(1)" }, now).url, "");
});

test("旧版 status 字段自动迁移为阶段和生命周期", () => {
  const migrated = normalizeBookmark({ company: "A", status: "screening" });
  assert.equal(migrated.stage, "screening");
  assert.equal(migrated.phase, "active");
  const rejected = normalizeBookmark({ company: "A", status: "rejected" });
  assert.equal(rejected.stage, "submitted");
  assert.equal(rejected.phase, "ended");
  const offered = normalizeBookmark({ company: "A", status: "offer" });
  assert.equal(offered.stage, "offer");
  assert.equal(offered.phase, "active");
});

test("六阶段与三生命周期选项齐全", () => {
  assert.deepEqual(STAGE_OPTIONS.map((option) => option.value), [
    "collected", "submitted", "screening", "assessment", "interview", "offer"
  ]);
  assert.deepEqual(PHASE_OPTIONS.map((option) => option.value), ["active", "ended", "archived"]);
});

test("企业类型与投递类型选项覆盖常见求职场景", () => {
  assert.deepEqual(COMPANY_TYPE_OPTIONS.map((option) => option.label), [
    "国企", "私企", "外企", "事业编", "公务员 / 行政编", "其他"
  ]);
  assert.deepEqual(APPLICATION_TYPE_OPTIONS.map((option) => option.label), [
    "秋招", "春招", "日常实习", "可转正实习", "日常社招", "其他"
  ]);
});

test("收藏记录支持新增和编辑，编辑保留首次投递时间", () => {
  const now = 1700000000000;
  let list = upsertBookmark([], { company: "美团", position: "后端" }, now);
  assert.equal(list.length, 1);
  assert.equal(list[0].company, "美团");
  assert.equal(list[0].createdAt, now);

  const id = list[0].id;
  list = upsertBookmark(list, { id, company: "美团", position: "后端开发", stage: "offer", location: "北京" }, now + 1000);
  assert.equal(list.length, 1);
  assert.equal(list[0].createdAt, now);
  assert.equal(list[0].updatedAt, now + 1000);
  assert.equal(list[0].position, "后端开发");
  assert.equal(list[0].stage, "offer");
  assert.equal(list[0].location, "北京");
});

test("删除投递记录只移除目标公司", () => {
  const list = [{ id: "a", company: "A" }, { id: "b", company: "B" }];
  assert.deepEqual(removeBookmark(list, "a"), [{ id: "b", company: "B" }]);
  assert.deepEqual(removeBookmark(list, "missing"), list);
  assert.deepEqual(removeBookmark(null, "a"), []);
});

test("可以按关键词、阶段、生命周期和日期筛选，并按最近更新排序", () => {
  const day = 86400000;
  const base = 1700000000000;
  const list = [
    normalizeBookmark({ id: "a", company: "字节跳动", position: "前端工程师", location: "北京", url: "https://jobs.bytedance.com/1", note: "内推", stage: "submitted", phase: "active", createdAt: base, updatedAt: base }),
    normalizeBookmark({ id: "b", company: "腾讯", position: "产品经理", note: "笔试通过", stage: "assessment", phase: "active", createdAt: base + day, updatedAt: base + 5 * day }),
    normalizeBookmark({ id: "c", company: "美团", position: "后端开发", stage: "offer", phase: "ended", createdAt: base + 2 * day, updatedAt: base + 9 * day })
  ];
  assert.deepEqual(filterBookmarks(list, { query: "前端" }).map((item) => item.id), ["a"]);
  assert.deepEqual(filterBookmarks(list, { query: "北京" }).map((item) => item.id), ["a"]);
  assert.deepEqual(filterBookmarks(list, { query: "内推" }).map((item) => item.id), ["a"]);
  assert.deepEqual(filterBookmarks(list, { query: "bytedance" }).map((item) => item.id), ["a"]);
  assert.deepEqual(filterBookmarks(list, { stage: "offer" }).map((item) => item.id), ["c"]);
  const typedList = [
    normalizeBookmark({ id: "state", company: "国企 A", companyType: "state_owned", applicationType: "autumn_recruitment", createdAt: base + 3 * day, updatedAt: base + 3 * day }),
    normalizeBookmark({ id: "intern", company: "私企 B", companyType: "private", applicationType: "return_offer_internship", createdAt: base + 4 * day, updatedAt: base + 4 * day })
  ];
  assert.deepEqual(filterBookmarks(typedList, { companyType: "state_owned" }).map((item) => item.id), ["state"]);
  assert.deepEqual(filterBookmarks(typedList, { applicationType: "return_offer_internship" }).map((item) => item.id), ["intern"]);
  assert.deepEqual(filterBookmarks(typedList, { query: "秋招" }).map((item) => item.id), ["state"]);
  assert.deepEqual(filterBookmarks(list, { phase: "active" }).map((item) => item.id), ["b", "a"]);
  assert.deepEqual(filterBookmarks(list, { from: base + day }).map((item) => item.id), ["c", "b"]);
  assert.deepEqual(filterBookmarks(list, { to: base + day }).map((item) => item.id), ["b", "a"]);
  assert.deepEqual(filterBookmarks(list, { from: base + day, to: base + 2 * day }).map((item) => item.id), ["c", "b"]);
  assert.deepEqual(filterBookmarks(list, {}).map((item) => item.id), ["c", "b", "a"]);
  assert.equal(filterBookmarks(list, { query: "不存在" }).length, 0);
  assert.equal(filterBookmarks(list, { query: "前端", stage: "offer" }).length, 0);
});

test("等待天数按投递时间计算且不为负", () => {
  const now = 1700000000000;
  assert.equal(daysSince(now, now), 0);
  assert.equal(daysSince(now - 86400000, now), 1);
  assert.equal(daysSince(now - 3 * 86400000 - 1000, now), 3);
  assert.equal(daysSince(now + 86400000, now), 0);
  assert.equal(daysSince(0, now), 0);
});

test("同一公司相同岗位去重，不同岗位与未填岗位分别收藏", () => {
  const list = [
    normalizeBookmark({ id: "a", company: "Alibaba" }, 1),
    normalizeBookmark({ id: "b", company: "Alibaba", position: "Frontend Engineer" }, 2)
  ];
  assert.equal(findSameBookmark(list, { company: " alibaba " })?.id, "a");
  assert.equal(findSameBookmark(list, { company: "ALIBABA", position: " frontend\n engineer " })?.id, "b");
  assert.equal(findSameBookmark(list, { company: "Alibaba", position: "后端工程师" }), null);
  assert.equal(findSameBookmark([{ company: "旧公司" }], { company: "旧公司", position: " " })?.company, "旧公司");
  assert.equal(findSameBookmark(list, { company: "腾讯" }), null);
  assert.equal(findSameBookmark(list, { company: "  " }), null);
  assert.equal(findSameBookmark([], { company: "腾讯" }), null);
});

test("投递页面优先识别公司节点和 JobPosting 结构化公司名", () => {
  assert.deepEqual(
    detectCompanyFromPageData({
      companyTexts: ["北京字节跳动科技有限公司"],
      structuredData: [{ "@type": "JobPosting", hiringOrganization: { name: "不应覆盖页面公司" } }],
      title: "前端工程师 - BOSS直聘",
      siteNames: ["BOSS直聘"]
    }),
    { company: "北京字节跳动科技有限公司", source: "page" }
  );
  assert.deepEqual(
    detectCompanyFromPageData({
      structuredData: [{ "@type": "JobPosting", hiringOrganization: { "@type": "Organization", name: "腾讯科技有限公司" } }],
      title: "前端工程师 - BOSS直聘",
      siteNames: ["BOSS直聘"]
    }),
    { company: "腾讯科技有限公司", source: "structured" }
  );
});

test("公司识别会从职位标题提取企业，并拒绝招聘平台名称和域名", () => {
  assert.equal(
    detectCompanyFromPageData({
      title: "前端开发工程师招聘_北京字节跳动科技有限公司招聘信息-智联招聘",
      siteNames: ["智联招聘"]
    }).company,
    "北京字节跳动科技有限公司"
  );
  assert.equal(
    detectCompanyFromPageData({ title: "职位详情-BOSS直聘", siteNames: ["BOSS直聘"] }).company,
    ""
  );
  assert.equal(
    detectCompanyFromPageData({ title: "职位详情-智联招聘", siteNames: ["智联招聘"] }).company,
    ""
  );
  assert.equal(
    detectCompanyFromPageData({ companyTexts: ["https://jobs.example.com/apply/123"], title: "职位详情" }).company,
    ""
  );
  assert.equal(
    detectCompanyFromPageData({ companyTexts: ["公司名称"], title: "职位详情" }).company,
    ""
  );
});

test("数据洞察统计：总量、转化漏斗、无回应率与阶段分布", () => {
  const now = 1700000000000;
  const weekStart = (() => {
    const date = new Date(now);
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
    return date.getTime();
  })();
  const day = 86400000;
  const list = [
    normalizeBookmark({ id: "1", company: "A", stage: "submitted", phase: "active", createdAt: weekStart - 15 * day }),
    normalizeBookmark({ id: "2", company: "B", stage: "screening", phase: "active", createdAt: weekStart - 10 * day }),
    normalizeBookmark({ id: "3", company: "C", stage: "interview", phase: "active", createdAt: weekStart - 3 * day }),
    normalizeBookmark({ id: "4", company: "D", stage: "offer", phase: "active", createdAt: weekStart - 2 * day }),
    normalizeBookmark({ id: "5", company: "E", stage: "collected", phase: "active", createdAt: weekStart + 3600000 }),
    normalizeBookmark({ id: "6", company: "F", stage: "submitted", phase: "ended", createdAt: weekStart - 20 * day }),
    normalizeBookmark({ id: "7", company: "G", stage: "offer", phase: "archived", createdAt: weekStart - 40 * day })
  ];
  const data = computeInsights(list, now);
  assert.equal(data.total, 6);
  assert.equal(data.active, 5);
  assert.equal(data.ended, 1);
  assert.equal(data.archived, 1);
  assert.deepEqual(data.flowStages.map((stage) => stage.count), [5, 3, 2, 2, 1]);
  assert.deepEqual(data.conversions, { appliedToScreening: 60, screeningToInterview: 67, interviewToOffer: 50 });
  assert.equal(data.ghostRate, 20);
  assert.equal(data.responseRate, 60);
  const daysIntoWeek = Math.floor((now - weekStart) / 86400000);
  assert.equal(data.longestWaitingDays, daysIntoWeek + 15);
  assert.equal(data.averageWaitingDays, Math.round(((daysIntoWeek + 15) + (daysIntoWeek + 10) + (daysIntoWeek + 3) + (daysIntoWeek + 2)) / 4 * 10) / 10);
  assert.deepEqual(data.weeklyTrend.map((point) => point.count), [2, 1, 2, 1]);
  assert.equal(data.thisWeek, 1);
  assert.ok(data.mostActiveDay.count >= 1);
  assert.equal(data.stageDistribution.find((row) => row.key === "ended").count, 1);
  assert.equal(data.stageDistribution.find((row) => row.key === "offer").count, 1);
});

test("数据洞察空数据时全部归零且给出兜底文案", () => {
  const data = computeInsights([], 1700000000000);
  assert.equal(data.total, 0);
  assert.equal(data.mostActiveDay.label, "暂无");
  assert.deepEqual(data.conversions, { appliedToScreening: 0, screeningToInterview: 0, interviewToOffer: 0 });
  assert.equal(data.averageWaitingDays, 0);
  assert.equal(data.flowStages[0].count, 0);
});

test("投递记录可以导出为带中文列名的 CSV，并防止表格公式注入", () => {
  const csv = exportBookmarksCsv([
    normalizeBookmark({
      id: "old",
      company: "腾讯",
      position: '前端, "实习"',
      stage: "offer",
      phase: "ended",
      companyType: "state_owned",
      applicationType: "autumn_recruitment",
      note: "面试通过",
      createdAt: 1700000000000,
      updatedAt: 1700000001000
    }),
    normalizeBookmark({
      id: "formula",
      company: "=HYPERLINK(\"https://example.com\")",
      createdAt: 1700000002000,
      updatedAt: 1700000003000
    })
  ]);
  assert.match(csv, /^"投递时间","最近更新","公司名称","投递岗位"/);
  assert.match(csv, /"'=?HYPERLINK/);
  assert.match(csv, /"前端, ""实习"""/);
  assert.match(csv, /"Offer"/);
  assert.match(csv, /"已结束"/);
  assert.match(csv, /"国企"/);
  assert.match(csv, /"秋招"/);
  assert.match(csv, /\r\n$/);
});

test("扩展环境下投递记录通过 chrome.storage.local 存取", async () => {
  assert.equal(STORAGE_KEY, "offerCompanyBookmarks");
  const memory = new Map();
  globalThis.chrome = {
    storage: {
      local: {
        get(keys, done) {
          done(Object.fromEntries(keys.filter((key) => memory.has(key)).map((key) => [key, memory.get(key)])));
        },
        set(values, done) {
          for (const [key, value] of Object.entries(values)) memory.set(key, value);
          done();
        }
      }
    }
  };
  try {
    const list = [normalizeBookmark({ company: "美团" }, 1000)];
    await saveBookmarks(list);
    assert.equal(memory.get(STORAGE_KEY)[0].company, "美团");
    const loaded = await loadBookmarks();
    assert.equal(loaded[0].company, "美团");
    assert.match(loaded[0].id, /^bm_/);
  } finally {
    delete globalThis.chrome;
  }
  assert.equal(urlHost("https://www.zhaopin.com/jobs/1"), "zhaopin.com");
  assert.equal(urlHost("not-a-url"), "");
});

test("悬浮窗和设置页都提供投递记录收藏", async () => {
  const background = await readFile(new URL("../background.js", import.meta.url), "utf8");
  const floatingUi = await readFile(new URL("../content/floating-ui.js", import.meta.url), "utf8");
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const app = await readFile(new URL("../app.js", import.meta.url), "utf8");
  const styles = await readFile(new URL("../styles.css", import.meta.url), "utf8");
  const optionsPage = await readFile(new URL("../package.json", import.meta.url), "utf8");

  assert.match(background, /company-bookmarks\.js/);
  assert.match(floatingUi, /data-tab="bookmarks"/);
  assert.match(floatingUi, /data-bm-save/);
  assert.match(floatingUi, /detectCompanyContext/);
  assert.match(floatingUi, /OfferCompanyBookmarks/);
  assert.match(floatingUi, /STAGE_OPTIONS/);
  assert.match(html, /投递记录/);
  assert.match(html, /company-bookmarks\.js/);
  assert.match(html, /data-view-tab="bookmarks"/);
  assert.match(html, /id="view-bookmarks"/);
  assert.match(html, /<h1 id="page-title"[^>]*>OfferRich<\/h1>/);
  assert.doesNotMatch(html, /class="tracker-title"/);
  assert.match(html, /id="bookmark-date-range"/);
  assert.match(html, /id="bookmark-company-type-filter"/);
  assert.match(html, /id="bookmark-application-type-filter"/);
  assert.match(html, /id="bookmark-calendar-start"/);
  assert.match(html, /id="bookmark-calendar-end"/);
  assert.match(html, /id="bookmark-board"/);
  assert.match(html, /id="bookmark-export"/);
  assert.match(html, /导出当前筛选结果为 CSV 表格/);
  assert.match(html, /id="tracker-drag-hint"/);
  assert.match(html, /拖动提示/);
  assert.match(html, /id="bookmark-edit-drawer"/);
  assert.match(html, /id="bookmark-company-type"/);
  assert.match(html, /id="bookmark-application-type"/);
  assert.match(html, /关闭编辑面板/);
  assert.match(app, /draggable="true"/);
  assert.match(app, /data-drop-stage/);
  assert.match(app, /moveBookmarkToStage/);
  assert.match(app, /function openBookmarkEditor/);
  assert.match(app, /data-edit-drawer-close/);
  assert.match(app, /name="phase"/);
  assert.match(app, /name="companyType"/);
  assert.match(app, /name="applicationType"/);
  assert.match(app, /name="note"/);
  assert.match(styles, /\.tracker-drawer-panel/);
  assert.match(styles, /\.tracker-export/);
  assert.match(styles, /\.drawer-open/);
  assert.match(styles, /\.board-col\.is-drag-over/);
  assert.match(html, /data-phase-tab="ended"/);
  assert.match(html, /添加申请/);
  assert.match(html, /data-view-tab="visualization"/);
  assert.match(html, /offer可视化/);
  assert.doesNotMatch(html, /data-tracker-tab=/);
  assert.match(html, /id="bookmark-insights"/);
  assert.match(html, /id="view-visualization"/);
  assert.match(app, /OfferCompanyBookmarks/);
  assert.match(app, /findSameBookmark/);
  assert.match(app, /showView/);
  assert.match(app, /resume: \{ title: "OfferRich"/);
  assert.match(app, /bookmarks: \{ title: "OfferRich"/);
  assert.match(app, /function renderDatePicker\(\)/);
  assert.match(app, /function exportVisibleBookmarks\(\)/);
  assert.match(app, /exportBookmarksCsv\(visible\)/);
  assert.match(app, /data-calendar-side/);
  assert.match(app, /selectBookmarkDate/);
  assert.match(styles, /grid-template-columns: minmax\(0, 1fr\) auto minmax\(0, 1fr\)/);
  assert.match(styles, /\.date-picker-panels/);
  assert.match(app, /renderBoardColumn/);
  assert.match(app, /const hasNote = Boolean\(String\(bookmark\.note \|\| ""\)\.trim\(\)\)/);
  assert.match(app, /class="stage-card\$\{hasNote \? " has-note" : ""\}"/);
  assert.match(app, /stage-card-note-marker/);
  assert.match(app, /title="此职位卡片有备注"/);
  assert.doesNotMatch(app, /<span>有备注<\/span>/);
  assert.match(styles, /\.stage-card-note-marker/);
  assert.doesNotMatch(styles, /\.stage-card\.has-note\s*\{[^}]*padding/);
  assert.match(app, /data-card-action/);
  assert.match(app, /computeInsights/);
  assert.match(app, /renderInsights/);
  assert.match(app, /function sankeyMarkup/);
  assert.match(app, /求职漏斗/);
  assert.match(app, /class="funnel-summary" x="730" y="12"/);
  assert.match(app, /next && stage\.count > 0/);
  assert.match(app, /const nodeGap = 44/);
  assert.doesNotMatch(html, /bookmark-cancel/);
  assert.doesNotMatch(app, /startBookmarkEdit/);
  assert.match(optionsPage, /company-bookmarks\.js/);
  assert.match(floatingUi, /data-bm-company-type/);
  assert.match(floatingUi, /data-bm-application-type/);
  assert.match(floatingUi, /COMPANY_TYPE_OPTIONS/);
  assert.match(floatingUi, /APPLICATION_TYPE_OPTIONS/);
});
