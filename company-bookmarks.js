(() => {
if (globalThis.OfferCompanyBookmarks) return;

const STORAGE_KEY = "offerCompanyBookmarks";
const STAGE_OPTIONS = [
  { value: "collected", label: "已收藏" },
  { value: "submitted", label: "已投递" },
  { value: "screening", label: "筛选沟通" },
  { value: "assessment", label: "测评 / 笔试" },
  { value: "interview", label: "面试中" },
  { value: "offer", label: "Offer" }
];
const PHASE_OPTIONS = [
  { value: "active", label: "进行中" },
  { value: "ended", label: "已结束" },
  { value: "archived", label: "已归档" }
];
const COMPANY_TYPE_OPTIONS = [
  { value: "state_owned", label: "国企" },
  { value: "private", label: "私企" },
  { value: "foreign", label: "外企" },
  { value: "public_institution", label: "事业编" },
  { value: "government", label: "公务员 / 行政编" },
  { value: "other", label: "其他" }
];
const APPLICATION_TYPE_OPTIONS = [
  { value: "autumn_recruitment", label: "秋招" },
  { value: "spring_recruitment", label: "春招" },
  { value: "daily_internship", label: "日常实习" },
  { value: "return_offer_internship", label: "可转正实习" },
  { value: "social_recruitment", label: "日常社招" },
  { value: "other", label: "其他" }
];
const STAGE_VALUES = new Set(STAGE_OPTIONS.map((option) => option.value));
const PHASE_VALUES = new Set(PHASE_OPTIONS.map((option) => option.value));
const COMPANY_TYPE_VALUES = new Set(COMPANY_TYPE_OPTIONS.map((option) => option.value));
const APPLICATION_TYPE_VALUES = new Set(APPLICATION_TYPE_OPTIONS.map((option) => option.value));
const COMPANY_TITLE_MARKERS = [
  "公司", "集团", "科技", "股份", "银行", "大学", "研究院", "医院", "工作室", "网络",
  "软件", "信息", "实业", "有限", "控股", "制造", "教育", "咨询", "基金", "证券", "保险",
  "汽车", "电商", "航空", "能源", "物流"
];
const POSITION_TITLE_MARKERS = [
  "工程师", "开发", "产品", "运营", "设计", "销售", "经理", "实习", "算法", "测试", "研究员",
  "专员", "顾问", "教师", "老师", "岗位", "职位", "招聘", "校招", "校园招聘", "engineer", "developer",
  "manager", "intern", "designer", "analyst", "sales", "marketing", "researcher", "specialist", "consultant"
];
const DEFAULT_COMPANY_BLOCKLIST = [
  "boss直聘", "智联招聘", "猎聘", "拉勾", "前程无忧", "无忧网", "领英", "linkedin", "indeed",
  "招聘官网", "招聘平台", "职位详情", "公司", "企业", "单位", "公司名称", "单位名称", "用人单位", "雇主", "招聘企业", "offerMate"
];
const LEGACY_STATUS_MAP = {
  submitted: { stage: "submitted", phase: "active" },
  screening: { stage: "screening", phase: "active" },
  interview: { stage: "interview", phase: "active" },
  offer: { stage: "offer", phase: "active" },
  rejected: { stage: "submitted", phase: "ended" }
};

function cleanText(value, maximum = 80) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, maximum);
}

function comparableCompanyText(value) {
  return cleanText(value, 100).toLowerCase().replace(/[\s·•|｜_\-—–:：,，。/\\()[\]{}（）【】]/g, "");
}

function cleanCompanyCandidate(value) {
  let text = cleanText(value, 100)
    .replace(/^[\s【\[（(「『“”"'‘’]+|[\s】\]）)」』“”"'‘’]+$/g, "")
    .replace(/^(?:公司名称|招聘企业|用人单位|所属公司|企业|雇主)[：:]\s*/i, "")
    .replace(/(?:招聘官网|招聘平台|招聘信息|招聘岗位|招聘职位|职位详情|校园招聘|招聘|招募)$/i, "")
    .trim();
  if (!text || text.length < 2 || text.length > 80) return "";
  if (/^(?:https?:\/\/|www\.|[a-z0-9.-]+\.[a-z]{2,}(?:\/|$))/i.test(text)) return "";
  if (/[@#]/.test(text)) return "";
  return text;
}

function readStructuredCompanyNames(value, names = [], insideJobPosting = false) {
  if (typeof value === "string") {
    try {
      return readStructuredCompanyNames(JSON.parse(value), names, insideJobPosting);
    } catch {
      return names;
    }
  }
  if (Array.isArray(value)) {
    value.forEach((item) => readStructuredCompanyNames(item, names, insideJobPosting));
    return names;
  }
  if (!value || typeof value !== "object") return names;
  const types = Array.isArray(value["@type"]) ? value["@type"] : [value["@type"]];
  const isJobPosting = insideJobPosting || types.some((type) => String(type || "").toLowerCase() === "jobposting");
  if (isJobPosting) {
    const organization = value.hiringOrganization || value.employer || value.company;
    if (typeof organization === "string") names.push(organization);
    else if (organization && typeof organization === "object") names.push(organization.name, organization.legalName);
  }
  if (value["@graph"]) readStructuredCompanyNames(value["@graph"], names, insideJobPosting);
  return names;
}

function titleCompanyCandidates(value) {
  const title = cleanText(value, 120);
  if (!title) return [];
  const candidates = [];
  const add = (candidate, score = 0) => {
    const cleaned = cleanCompanyCandidate(candidate);
    if (cleaned) candidates.push({ value: cleaned, score });
  };
  for (const match of title.matchAll(/[【\[]([^】\]]{2,80})[】\]]/g)) add(match[1], 24);
  const beforeRecruitment = title.match(/^(.{2,60}?)(?:招聘|招募)/);
  if (beforeRecruitment) add(beforeRecruitment[1], 18);
  title.split(/\s*(?:\||｜|·|•|—|–|-|_|\/|：|:)\s*/).forEach((part) => add(part));
  return candidates;
}

function detectCompanyFromPageData({
  title = "",
  metaTitles = [],
  companyTexts = [],
  structuredData = [],
  siteNames = [],
  position = ""
} = {}) {
  const blocked = new Set(
    [...DEFAULT_COMPANY_BLOCKLIST, ...(Array.isArray(siteNames) ? siteNames : [])]
      .flatMap((name) => [name, cleanCompanyCandidate(name)])
      .map(comparableCompanyText)
      .filter(Boolean)
  );
  const candidates = new Map();
  const add = (value, baseScore, source, titleBonus = 0) => {
    const company = cleanCompanyCandidate(value);
    const comparable = comparableCompanyText(company);
    if (!company || !comparable || blocked.has(comparable)) return;
    if ([...blocked].some((name) => name.length > 2 && comparable.includes(name) && comparable.length <= name.length + 6)) return;
    const positionComparable = comparableCompanyText(position);
    const positionIsLikelyJob = POSITION_TITLE_MARKERS.some((marker) => String(position).toLowerCase().includes(marker.toLowerCase()));
    if (positionComparable && positionIsLikelyJob && comparable === positionComparable) return;
    const hasCompanyMarker = COMPANY_TITLE_MARKERS.some((marker) => company.includes(marker));
    const hasPositionMarker = POSITION_TITLE_MARKERS.some((marker) => company.toLowerCase().includes(marker.toLowerCase()));
    const score = baseScore + titleBonus + (hasCompanyMarker ? 22 : 0) - (hasPositionMarker && !hasCompanyMarker ? 28 : 0);
    const previous = candidates.get(comparable);
    if (!previous || score > previous.score) candidates.set(comparable, { company, score, source });
  };

  (Array.isArray(companyTexts) ? companyTexts : []).forEach((value) => add(value, 120, "page"));
  readStructuredCompanyNames(structuredData).forEach((value) => add(value, 116, "structured"));
  [title, ...(Array.isArray(metaTitles) ? metaTitles : [])].forEach((pageTitle, index) => {
    titleCompanyCandidates(pageTitle).forEach((candidate) => add(candidate.value, index === 0 ? 72 : 66, index === 0 ? "title" : "meta", candidate.score));
  });

  const best = [...candidates.values()].sort((left, right) => right.score - left.score || left.company.length - right.company.length)[0];
  return best ? { company: best.company, source: best.source } : { company: "", source: "" };
}

function cleanUrl(value) {
  const url = cleanText(value, 500).replace(/#.*$/, "");
  return /^https?:\/\//i.test(url) ? url : "";
}

function urlHost(value) {
  try {
    return new URL(value).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function bookmarkId(now = Date.now()) {
  return "bm_" + now.toString(36) + Math.random().toString(36).slice(2, 7);
}

function resolveChoice(value, values) {
  const normalized = cleanText(value, 40);
  return values.has(normalized) ? normalized : "";
}

function choiceLabel(options, value) {
  return options.find((option) => option.value === value)?.label || "";
}

function formatExportTimestamp(timestamp) {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return "";
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function csvCell(value) {
  let text = String(value ?? "");
  // 防止用户输入在 Excel / WPS 中被当成公式执行，同时保留原始可读内容。
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

function exportBookmarksCsv(list) {
  const columns = [
    ["投递时间", (bookmark) => formatExportTimestamp(bookmark.createdAt)],
    ["最近更新", (bookmark) => formatExportTimestamp(bookmark.updatedAt)],
    ["公司名称", (bookmark) => bookmark.company],
    ["投递岗位", (bookmark) => bookmark.position],
    ["地点", (bookmark) => bookmark.location],
    ["当前阶段", (bookmark) => choiceLabel(STAGE_OPTIONS, bookmark.stage)],
    ["记录状态", (bookmark) => choiceLabel(PHASE_OPTIONS, bookmark.phase)],
    ["企业类型", (bookmark) => choiceLabel(COMPANY_TYPE_OPTIONS, bookmark.companyType)],
    ["投递类型", (bookmark) => choiceLabel(APPLICATION_TYPE_OPTIONS, bookmark.applicationType)],
    ["备注", (bookmark) => bookmark.note],
    ["投递链接", (bookmark) => bookmark.url]
  ];
  const normalized = (Array.isArray(list) ? list : [])
    .map((item) => normalizeBookmark(item))
    .sort((left, right) => (right.updatedAt - left.updatedAt) || (right.createdAt - left.createdAt));
  const rows = [
    columns.map(([label]) => label),
    ...normalized.map((bookmark) => columns.map(([, value]) => value(bookmark)))
  ];
  return rows.map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

function resolveStage(raw) {
  if (STAGE_VALUES.has(raw?.stage)) return raw.stage;
  const legacy = LEGACY_STATUS_MAP[raw?.status];
  return legacy ? legacy.stage : "submitted";
}

function resolvePhase(raw) {
  if (PHASE_VALUES.has(raw?.phase)) return raw.phase;
  if (raw?.status === "rejected") return "ended";
  return "active";
}

function normalizeBookmark(raw, now = Date.now()) {
  const createdAt = Number.isFinite(raw?.createdAt) ? raw.createdAt : now;
  return {
    id: typeof raw?.id === "string" && raw.id ? raw.id : bookmarkId(now),
    company: cleanText(raw?.company),
    position: cleanText(raw?.position),
    location: cleanText(raw?.location),
    url: cleanUrl(raw?.url),
    stage: resolveStage(raw),
    phase: resolvePhase(raw),
    companyType: resolveChoice(raw?.companyType, COMPANY_TYPE_VALUES),
    applicationType: resolveChoice(raw?.applicationType, APPLICATION_TYPE_VALUES),
    note: cleanText(raw?.note, 300),
    createdAt,
    updatedAt: Number.isFinite(raw?.updatedAt) ? raw.updatedAt : createdAt
  };
}

function sortBookmarks(list) {
  return [...(Array.isArray(list) ? list : [])].sort((a, b) =>
    (b.updatedAt - a.updatedAt) || (b.createdAt - a.createdAt) || a.company.localeCompare(b.company, "zh-Hans-CN"));
}

function filterBookmarks(list, { query = "", stage = "", phase = "", companyType = "", applicationType = "", from = 0, to = 0 } = {}) {
  const keyword = cleanText(query).toLowerCase();
  return sortBookmarks(list).filter((bookmark) => {
    if (phase && bookmark.phase !== phase) return false;
    if (stage && bookmark.stage !== stage) return false;
    if (companyType && bookmark.companyType !== companyType) return false;
    if (applicationType && bookmark.applicationType !== applicationType) return false;
    if (from && bookmark.createdAt < from) return false;
    if (to && bookmark.createdAt > to) return false;
    if (!keyword) return true;
    return [
      bookmark.company,
      bookmark.position,
      bookmark.location,
      bookmark.note,
      bookmark.url,
      bookmark.companyType,
      choiceLabel(COMPANY_TYPE_OPTIONS, bookmark.companyType),
      bookmark.applicationType,
      choiceLabel(APPLICATION_TYPE_OPTIONS, bookmark.applicationType)
    ]
      .some((text) => text.toLowerCase().includes(keyword));
  });
}

function daysSince(timestamp, now = Date.now()) {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return 0;
  return Math.max(0, Math.floor((now - timestamp) / 86400000));
}

const STAGE_LEVEL = { collected: -1, submitted: 0, screening: 1, assessment: 2, interview: 3, offer: 4 };
const WEEKDAY_LABELS = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];

function computeInsights(list, now = Date.now()) {
  const source = Array.isArray(list) ? list : [];
  const all = source.filter((bookmark) => bookmark.phase !== "archived");
  const applied = all.filter((bookmark) => bookmark.stage !== "collected");
  const active = all.filter((bookmark) => bookmark.phase === "active");
  const ended = all.filter((bookmark) => bookmark.phase === "ended");
  const archived = source.filter((bookmark) => bookmark.phase === "archived").length;
  const reached = (level) => applied.filter((bookmark) => (STAGE_LEVEL[bookmark.stage] ?? -1) >= level).length;
  const appliedCount = applied.length;
  const screeningCount = reached(1);
  const assessmentCount = reached(2);
  const interviewCount = reached(3);
  const offerCount = reached(4);
  const pct = (part, whole) => (whole > 0 ? Math.round((part / whole) * 100) : 0);
  const round1 = (value) => Math.round(value * 10) / 10;
  const waitingDays = active
    .filter((bookmark) => bookmark.stage !== "collected")
    .map((bookmark) => daysSince(bookmark.createdAt, now));
  const ghosted = ended.filter((bookmark) => bookmark.stage === "submitted").length;
  const perWeekday = new Array(7).fill(0);
  all.forEach((bookmark) => {
    const date = new Date(bookmark.createdAt);
    if (!Number.isFinite(date.getTime())) return;
    perWeekday[(date.getDay() + 6) % 7] += 1;
  });
  const maxWeekday = Math.max(0, ...perWeekday);
  const last7 = all.filter((bookmark) => now - bookmark.createdAt <= 7 * 86400000).length;
  const last30 = all.filter((bookmark) => now - bookmark.createdAt <= 30 * 86400000).length;
  const weekStart = new Date(now);
  weekStart.setHours(0, 0, 0, 0);
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
  const weekStartMs = weekStart.getTime();
  const thisWeek = all.filter((bookmark) => bookmark.createdAt >= weekStartMs).length;
  const weeklyTrend = [0, 1, 2, 3].map((index) => {
    const start = weekStartMs - (3 - index) * 7 * 86400000;
    const end = start + 7 * 86400000;
    const label = new Date(start);
    return {
      label: `${label.getMonth() + 1}/${label.getDate()}`,
      count: all.filter((bookmark) => bookmark.createdAt >= start && bookmark.createdAt < end).length
    };
  });
  const byStage = (stage) => all.filter((bookmark) => bookmark.stage === stage).length;
  return {
    total: all.length,
    thisWeek,
    active: active.length,
    ended: ended.length,
    archived,
    conversions: {
      appliedToScreening: pct(screeningCount, appliedCount),
      screeningToInterview: pct(interviewCount, screeningCount),
      interviewToOffer: pct(offerCount, interviewCount)
    },
    ghostRate: pct(ghosted, appliedCount),
    responseRate: pct(screeningCount, appliedCount),
    averageWaitingDays: waitingDays.length ? round1(waitingDays.reduce((sum, days) => sum + days, 0) / waitingDays.length) : 0,
    longestWaitingDays: waitingDays.length ? Math.max(...waitingDays) : 0,
    mostActiveDay: { label: maxWeekday > 0 ? WEEKDAY_LABELS[perWeekday.indexOf(maxWeekday)] : "暂无", count: maxWeekday },
    applicationRate: { daily: round1(last7 / 7), weekly: round1(last30 / (30 / 7)), monthly: last30 },
    stageDistribution: [
      { key: "collected", label: "已收藏", count: byStage("collected") },
      { key: "submitted", label: "已投递", count: byStage("submitted") },
      { key: "screening", label: "筛选沟通", count: byStage("screening") },
      { key: "assessment", label: "测评 / 笔试", count: byStage("assessment") },
      { key: "interview", label: "面试中", count: byStage("interview") },
      { key: "offer", label: "Offer", count: byStage("offer") },
      { key: "ended", label: "已结束", count: ended.length }
    ],
    flowStages: [
      { key: "applied", label: "已投递", count: appliedCount },
      { key: "screening", label: "筛选沟通", count: screeningCount },
      { key: "assessment", label: "测评 / 笔试", count: assessmentCount },
      { key: "interview", label: "面试", count: interviewCount },
      { key: "offer", label: "Offer", count: offerCount }
    ],
    flowOutcomes: [
      { key: "active", label: "进行中", count: active.length },
      { key: "ended", label: "已结束", count: ended.length },
      { key: "ghosted", label: "无回应", count: ghosted }
    ],
    weeklyTrend
  };
}

function findSameBookmark(list, raw) {
  const company = cleanText(raw?.company).toLowerCase();
  if (!company) return null;
  return (Array.isArray(list) ? list : [])
    .find((bookmark) => bookmark.company.toLowerCase() === company) || null;
}

function upsertBookmark(list, raw, now = Date.now()) {
  const normalized = normalizeBookmark(raw, now);
  const source = Array.isArray(list) ? list : [];
  if (normalized.id && source.some((bookmark) => bookmark.id === normalized.id)) {
    return source.map((bookmark) => bookmark.id === normalized.id
      ? { ...normalized, createdAt: bookmark.createdAt, updatedAt: now }
      : bookmark);
  }
  return [...source, normalized];
}

function removeBookmark(list, id) {
  return (Array.isArray(list) ? list : []).filter((bookmark) => bookmark.id !== id);
}

function loadBookmarks() {
  if (globalThis.chrome?.storage?.local) {
    return new Promise((resolve) => {
      globalThis.chrome.storage.local.get([STORAGE_KEY], (result) => {
        const stored = result?.[STORAGE_KEY];
        resolve(Array.isArray(stored) ? stored.map((item) => normalizeBookmark(item)) : []);
      });
    });
  }
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Promise.resolve(Array.isArray(stored) ? stored.map((item) => normalizeBookmark(item)) : []);
  } catch {
    return Promise.resolve([]);
  }
}

function saveBookmarks(list) {
  const normalized = (Array.isArray(list) ? list : []).map((item) => normalizeBookmark(item));
  if (globalThis.chrome?.storage?.local) {
    return new Promise((resolve) => globalThis.chrome.storage.local.set({ [STORAGE_KEY]: normalized }, resolve));
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
  return Promise.resolve();
}

globalThis.OfferCompanyBookmarks = {
  APPLICATION_TYPE_OPTIONS,
  COMPANY_TYPE_OPTIONS,
  STORAGE_KEY,
  STAGE_OPTIONS,
  PHASE_OPTIONS,
  bookmarkId,
  cleanText,
  computeInsights,
  detectCompanyFromPageData,
  daysSince,
  exportBookmarksCsv,
  filterBookmarks,
  findSameBookmark,
  loadBookmarks,
  normalizeBookmark,
  removeBookmark,
  saveBookmarks,
  sortBookmarks,
  upsertBookmark,
  urlHost
};
})();
