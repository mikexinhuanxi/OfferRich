(() => {
if (globalThis.OfferCompanyBookmarks) return;

const STORAGE_KEY = "offerCompanyBookmarks";
const GROUPS_STORAGE_KEY = "offerCompanyBookmarkGroups";
const GROUP_COLOR_OPTIONS = [
  { value: "blue", label: "蓝色" }, { value: "purple", label: "紫色" },
  { value: "teal", label: "青绿" }, { value: "orange", label: "橙色" },
  { value: "rose", label: "玫红" }, { value: "cyan", label: "青蓝" },
  { value: "olive", label: "橄榄绿" }, { value: "slate", label: "灰蓝" }
];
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
const INTERVIEW_STATUS_OPTIONS = [
  { value: "pending", label: "待安排" }, { value: "scheduled", label: "已安排" },
  { value: "completed", label: "已面试" }, { value: "passed", label: "通过" },
  { value: "failed", label: "未通过" }, { value: "cancelled", label: "已取消" }
];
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

// Notes are user-authored documents. Never normalize their whitespace or length.
function normalizeNoteImages(value) {
  return Object.fromEntries(Object.entries(value && typeof value === "object" ? value : {})
    .filter(([id, data]) => /^[a-zA-Z0-9_-]{1,80}$/.test(id)
      && typeof data === "string" && /^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(data)));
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

function isBookmarkTimestamp(value) {
  return Number.isFinite(value) && value >= 0 && value <= 8640000000000000;
}

function normalizeBookmarkHistory(raw) {
  return (Array.isArray(raw) ? raw : []).flatMap((event) => {
    const choices = event?.type === "stage" ? STAGE_VALUES : event?.type === "phase" ? PHASE_VALUES : null;
    return choices && choices.has(event.from) && choices.has(event.to) && event.from !== event.to && isBookmarkTimestamp(event.at)
      ? [{ type: event.type, from: event.from, to: event.to, at: event.at }] : [];
  });
}

function normalizeInterviewFlow(raw) {
  const ids = new Set();
  const statuses = new Set(INTERVIEW_STATUS_OPTIONS.map(option => option.value));
  const nodes = (Array.isArray(raw?.nodes) ? raw.nodes : []).slice(0, 50).flatMap((node, index) => {
    if (!node || typeof node.id !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(node.id) || ids.has(node.id)) return [];
    ids.add(node.id);
    const date = String(node.scheduledAt || "");
    const match = date.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
    const [year, month, day, hour, minute] = match ? match.slice(1).map(Number) : [];
    const days = [31, year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    const scheduledAt = match && year > 0 && month >= 1 && month <= 12 && day >= 1 && day <= days[month - 1] && hour < 24 && minute < 60 ? date : "";
    return [{
      id: node.id, title: cleanText(node.title, 80) || "未命名面试",
      status: statuses.has(node.status) ? node.status : "pending", scheduledAt,
      note: String(node.note ?? "").slice(0, 10000),
      x: Math.max(24, Math.min(6000, Number.isFinite(node.x) ? node.x : 60 + index % 3 * 280)),
      y: Math.max(24, Math.min(10000, Number.isFinite(node.y) ? node.y : 60 + Math.floor(index / 3) * 180))
    }];
  });
  const pairs = new Set();
  const edges = (Array.isArray(raw?.edges) ? raw.edges : []).slice(0, 200).flatMap((edge) => {
    if (!ids.has(edge?.from) || !ids.has(edge?.to) || edge.from === edge.to) return [];
    const key = `${edge.from}:${edge.to}`;
    if (pairs.has(key)) return [];
    pairs.add(key);
    const ports = {};
    for (const key of ["fromPort", "toPort"]) {
      if (["top", "right", "bottom", "left"].includes(edge[key])) ports[key] = edge[key];
    }
    return [{ from: edge.from, to: edge.to, ...ports }];
  });
  return { nodes, edges };
}

function normalizeBookmark(raw, now = Date.now()) {
  const createdAt = Number.isFinite(raw?.createdAt) ? raw.createdAt : now;
  const history = normalizeBookmarkHistory(raw?.history);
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
    note: String(raw?.note ?? ""),
    noteImages: normalizeNoteImages(raw?.noteImages),
    interviewFlow: normalizeInterviewFlow(raw?.interviewFlow),
    history,
    historyStartedAt: isBookmarkTimestamp(raw?.historyStartedAt) ? raw.historyStartedAt : history[0]?.at ?? null,
    ...(isBookmarkTimestamp(raw?.roundUndoUntil) ? { roundUndoUntil: raw.roundUndoUntil } : {}),
    createdAt,
    updatedAt: Number.isFinite(raw?.updatedAt) ? raw.updatedAt : createdAt
  };
}

// Refresh only untouched inputs in a live editor. Notes and interview drafts
// are local-only and must never be reset by a background pull.
function applySyncedFields(change, id, fields) {
  const before = change.oldValue?.find(row => row.id === id);
  const after = change.newValue?.find(row => row.id === id);
  if (!before || !after) return;
  for (const key of ["company", "position", "location", "url", "stage", "phase", "companyType", "applicationType"]) {
    if (fields[key] && before[key] !== after[key] && fields[key].value === (before[key] || "")) {
      fields[key].value = after[key] || "";
    }
  }
}

function compareBookmarks(a, b) {
  return (b.updatedAt - a.updatedAt) || (b.createdAt - a.createdAt) || a.company.localeCompare(b.company, "zh-Hans-CN");
}

function sortBookmarks(list) {
  return Array.isArray(list) ? [...list].sort(compareBookmarks) : [];
}

function filterBookmarks(list, { query = "", stage = "", phase = "", companyType = "", applicationType = "", from = 0, to = 0 } = {}) {
  const keyword = cleanText(query).toLowerCase();
  if (!Array.isArray(list)) return [];
  return list.filter((bookmark) => {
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
  }).sort(compareBookmarks);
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
    appliedCompanies: new Set(applied.map(item => cleanText(item.company).toLowerCase()).filter(Boolean)).size,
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

function bookmarkJobKey(row) {
  const company = cleanText(row?.company).toLowerCase();
  return company ? JSON.stringify([company, cleanText(row?.position).toLowerCase()]) : "";
}

function bookmarkRounds(list, raw) {
  const key = bookmarkJobKey(raw);
  if (!key || !Array.isArray(list)) return [];
  return list.filter(row => bookmarkJobKey(row) === key)
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

function findSameBookmark(list, raw) {
  const rounds = bookmarkRounds(list, raw);
  return rounds.find(row => resolvePhase(row) === "active") || rounds[0] || null;
}

const ROUND_UNDO_MS = 10000;

// 只有在用户主动添加时判断轮次。原记录的备注和阶段修改不会重置时间。
function reviewBookmarkAddition(list, values, now = Date.now()) {
  const rounds = bookmarkRounds(list, values);
  const previous = rounds.find(row => resolvePhase(row) === "active") || rounds[0];
  const days = daysSince(previous?.createdAt, now);
  const type = resolveChoice(values.applicationType, APPLICATION_TYPE_VALUES);
  const oldType = resolveChoice(previous?.applicationType, APPLICATION_TYPE_VALUES);
  const changedType = Boolean(type && oldType && type !== "other" && oldType !== "other" && type !== oldType);
  const automatic = Boolean(previous && resolvePhase(previous) !== "active" && (days >= 90 || changedType));
  // 只确认当前看到的那一轮。另一个窗口新增或修改状态后需要重新判断。
  const token = previous && JSON.stringify([bookmarkJobKey(values), type, previous.id, previous.createdAt,
    previous.phase, previous.stage, oldType, rounds.length]);
  return { previous, days, type, token, automatic, changedType };
}

function planBookmarkAddition(list, values, confirmation = "", now = Date.now()) {
  const review = reviewBookmarkAddition(list, values, now);
  const { previous, type, token, automatic } = review;
  if (confirmation && confirmation !== token && (!previous || automatic)) {
    throw new Error("原投递记录已变化，请核对后重新保存。");
  }
  if (previous && !automatic && confirmation !== token) return review;
  const { company, position, location, url, stage, companyType, note, noteImages } = values;
  const records = upsertBookmark(list, {
    company, position, location, url, stage, companyType, applicationType: type, note, noteImages,
    phase: "active", ...(automatic ? { roundUndoUntil: now + ROUND_UNDO_MS } : {})
  }, now);
  return { ...review, records, saved: records.at(-1) };
}

function bookmarkRoundLabel(row) {
  const date = row.createdAt > 0 ? new Date(row.createdAt).toLocaleDateString("zh-CN") : "日期未知";
  return [date, choiceLabel(APPLICATION_TYPE_OPTIONS, row.applicationType),
    choiceLabel(STAGE_OPTIONS, row.stage), choiceLabel(PHASE_OPTIONS, row.phase)].filter(Boolean).join(" · ");
}

// 设置页和网页浮窗共用提示。每次仅绑定当前提示的操作，旧计时器不会关闭下一次提示。
function showBookmarkRoundNotice(panel, plan, { open, confirm, undo }) {
  const { previous, saved, days, automatic, changedType, token } = plan;
  const active = previous.phase === "active";
  const job = [previous.company, previous.position].filter(Boolean).join(" · ");
  const reason = changedType
    ? `${choiceLabel(APPLICATION_TYPE_OPTIONS, previous.applicationType)} → ${choiceLabel(APPLICATION_TYPE_OPTIONS, plan.type)}`
    : `距上次收录 ${days} 天`;
  const heading = automatic ? "已新增一轮投递，历史记录已保留"
    : active ? "该岗位仍在进行中" : "该岗位已有投递记录";
  const detail = automatic
    ? `${job} · ${reason}。10 秒内可撤销。`
    : `${job} · ${bookmarkRoundLabel(previous)}。${days ? "距上次收录 " + days + " 天，" : ""}新增一轮将单独记录进度。`;
  panel.innerHTML = '<strong></strong><p></p><div><button type="button" data-round-open></button><button type="button" data-round-action></button><button type="button" data-round-close aria-label="关闭提示">×</button></div>';
  panel.querySelector("strong").textContent = heading;
  panel.querySelector("p").textContent = detail;
  const action = panel.querySelector("[data-round-action]");
  const link = panel.querySelector("[data-round-open]");
  const close = () => {
    if (panel.querySelector("[data-round-action]") !== action) return;
    panel.hidden = true;
    panel.replaceChildren();
  };
  link.textContent = active ? "编辑原记录" : "查看历史";
  link.onclick = () => { open(previous); if (!automatic) close(); };
  action.textContent = automatic ? "撤销" : "再次投递";
  action.onclick = async () => {
    if (action.disabled) return;
    action.disabled = true;
    try {
      if (automatic) {
        if (await undo(saved)) close();
      } else {
        close();
        await confirm(token);
      }
    } finally { action.disabled = false; }
  };
  panel.querySelector("[data-round-close]").onclick = close;
  panel.hidden = false;
  if (automatic) setTimeout(close, Math.max(0, saved.roundUndoUntil - Date.now()));
}

// 两种同步都要等待可撤销期结束。额外留出本地写入时间，手动同步也不能提前创建远端行。
function bookmarkSyncDelay(list, now = Date.now()) {
  if (!Array.isArray(list)) return 0;
  return list.reduce((delay, row) => {
    const until = row?.roundUndoUntil;
    if (!isBookmarkTimestamp(until) || until > now + ROUND_UNDO_MS) return delay;
    return Math.max(delay, until + 2000 - now);
  }, 0);
}

async function undoBookmarkRound(saved, groupId = "") {
  const [records, groups] = await Promise.all([loadBookmarks(), loadBookmarkGroups()]);
  const current = records.find(row => row.id === saved.id);
  const owner = groups.find(group => group.bookmarkIds.includes(saved.id))?.id || "";
  if (!saved.roundUndoUntil || Date.now() >= saved.roundUndoUntil) throw new Error("撤销时间已过，请在投递记录中查看。");
  if (!current || JSON.stringify(current) !== JSON.stringify(saved) || owner !== groupId) {
    throw new Error("这轮投递已被修改或删除，无法撤销。请核对投递记录。");
  }
  const remaining = removeBookmark(records, saved.id);
  const nextGroups = owner ? assignBookmarkGroup(groups, saved.id, "") : groups;
  await saveBookmarkBoardState(remaining, owner ? nextGroups : undefined);
  return { records: remaining, groups: nextGroups };
}

function upsertBookmark(list, raw, now = Date.now()) {
  const normalized = normalizeBookmark(raw, now);
  const source = Array.isArray(list) ? list : [];
  const existing = source.find((bookmark) => bookmark.id === normalized.id);
  if (existing) {
    const previous = normalizeBookmark(existing, now);
    const history = [...previous.history];
    for (const type of ["stage", "phase"]) {
      if (previous[type] !== normalized[type]) history.push({ type, from: previous[type], to: normalized[type], at: now });
    }
    const updated = {
      ...normalized,
      interviewFlow: Object.hasOwn(raw || {}, "interviewFlow") ? normalized.interviewFlow : previous.interviewFlow,
      createdAt: previous.createdAt, updatedAt: now, history, historyStartedAt: previous.historyStartedAt ?? now
    };
    return source.map((bookmark) => bookmark.id === normalized.id ? updated : bookmark);
  }
  return [...source, { ...normalized, history: [], historyStartedAt: now }];
}

function removeBookmark(list, id) {
  return (Array.isArray(list) ? list : []).filter((bookmark) => bookmark.id !== id);
}

// 分组独立保存记录 ID，浮窗编辑、阶段拖动和旧记录归一化不会清掉归属。
function normalizeBookmarkGroups(raw) {
  const ids = new Set();
  const names = new Set();
  const assigned = new Set();
  return (Array.isArray(raw) ? raw : []).flatMap((item) => {
    const id = cleanText(item?.id, 100);
    const name = cleanText(item?.name, 40);
    if (!id || !name || ids.has(id) || names.has(name.toLowerCase())) return [];
    ids.add(id);
    names.add(name.toLowerCase());
    const bookmarkIds = (Array.isArray(item.bookmarkIds) ? item.bookmarkIds : []).filter((value) => {
      if (typeof value !== "string" || !value || assigned.has(value)) return false;
      assigned.add(value);
      return true;
    });
    const color = GROUP_COLOR_OPTIONS.some((option) => option.value === item.color)
      ? item.color : GROUP_COLOR_OPTIONS[(ids.size - 1) % GROUP_COLOR_OPTIONS.length].value;
    return [{ id, name, color, collapsed: item.collapsed === true, bookmarkIds }];
  });
}

function nameBookmarkGroup(groups, name, id = "", color = "") {
  const normalized = normalizeBookmarkGroups(groups);
  const cleaned = cleanText(name, 40);
  if (!cleaned) throw new Error("请填写分组名称。");
  if (normalized.some((group) => group.id !== id && group.name.toLowerCase() === cleaned.toLowerCase())) {
    throw new Error("已有同名分组，请使用其他名称。");
  }
  const selected = GROUP_COLOR_OPTIONS.find((option) => option.value === color)?.value;
  const nextColor = GROUP_COLOR_OPTIONS.find((option) => !normalized.some((group) => group.color === option.value))?.value
    || GROUP_COLOR_OPTIONS[normalized.length % GROUP_COLOR_OPTIONS.length].value;
  if (!id) return [...normalized, { id: bookmarkId(), name: cleaned, color: selected || nextColor, collapsed: false, bookmarkIds: [] }];
  if (!normalized.some((group) => group.id === id)) throw new Error("分组已不存在，请刷新后重试。");
  return normalized.map((group) => group.id === id ? { ...group, name: cleaned, color: selected || group.color } : group);
}

function assignBookmarkGroup(groups, bookmarkId, groupId = "") {
  const normalized = normalizeBookmarkGroups(groups);
  if (groupId && !normalized.some((group) => group.id === groupId)) throw new Error("分组已不存在，请重新选择。");
  return normalized.map((group) => ({
    ...group,
    bookmarkIds: [...group.bookmarkIds.filter((id) => id !== bookmarkId), ...(group.id === groupId ? [bookmarkId] : [])]
  }));
}

function reorderBookmarkGroups(groups, sourceId, targetId, after = false) {
  const normalized = normalizeBookmarkGroups(groups);
  const source = normalized.find((group) => group.id === sourceId);
  if (!source || !normalized.some((group) => group.id === targetId)) throw new Error("分组已不存在，请刷新后重试。");
  if (sourceId === targetId) return groups;
  const reordered = normalized.filter((group) => group.id !== sourceId);
  const index = reordered.findIndex((group) => group.id === targetId) + (after ? 1 : 0);
  reordered.splice(index, 0, source);
  return reordered.every((group, position) => group.id === normalized[position].id) ? groups : reordered;
}

function groupBookmarks(list, groups, { includeEmpty = false } = {}) {
  const normalized = normalizeBookmarkGroups(groups);
  const buckets = normalized.map((group) => ({ ...group, cards: [] }));
  const ungrouped = { id: "", name: "未分组", collapsed: false, cards: [] };
  const owners = new Map();
  buckets.forEach((group) => group.bookmarkIds.forEach((id) => owners.set(id, group)));
  (Array.isArray(list) ? list : []).forEach((bookmark) => (owners.get(bookmark.id) || ungrouped).cards.push(bookmark));
  return [...buckets, ungrouped].filter((group) => includeEmpty || group.cards.length);
}

// 看板拖动只传记录，不写分组；需要完整保存时仍可显式传入分组。
async function saveBookmarkBoardState(list, groups) {
  const values = {
    [STORAGE_KEY]: (Array.isArray(list) ? list : []).map((item) => normalizeBookmark(item)),
    ...(groups === undefined ? {} : { [GROUPS_STORAGE_KEY]: normalizeBookmarkGroups(groups) })
  };
  if (globalThis.chrome?.storage?.local) {
    return new Promise((resolve, reject) => globalThis.chrome.storage.local.set(values, () => {
      const error = globalThis.chrome.runtime?.lastError;
      if (error) reject(new Error(error.message));
      else resolve();
    }));
  }
  const previous = Object.fromEntries(Object.keys(values).map((key) => [key, localStorage.getItem(key)]));
  try {
    Object.entries(values).forEach(([key, value]) => localStorage.setItem(key, JSON.stringify(value)));
  } catch (error) {
    Object.entries(previous).forEach(([key, value]) => {
      if (value == null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    });
    throw error;
  }
}

async function loadBookmarkGroups() {
  if (globalThis.chrome?.storage?.local) {
    return new Promise((resolve, reject) => globalThis.chrome.storage.local.get([GROUPS_STORAGE_KEY], (result) => {
      const error = globalThis.chrome.runtime?.lastError;
      if (error) reject(new Error(error.message));
      else resolve(normalizeBookmarkGroups(result?.[GROUPS_STORAGE_KEY]));
    }));
  }
  try {
    return normalizeBookmarkGroups(JSON.parse(localStorage.getItem(GROUPS_STORAGE_KEY) || "[]"));
  } catch {
    return [];
  }
}

async function saveBookmarkGroups(groups) {
  const normalized = normalizeBookmarkGroups(groups);
  if (globalThis.chrome?.storage?.local) {
    return new Promise((resolve, reject) => globalThis.chrome.storage.local.set({ [GROUPS_STORAGE_KEY]: normalized }, () => {
      const error = globalThis.chrome.runtime?.lastError;
      if (error) reject(new Error(error.message));
      else resolve();
    }));
  }
  localStorage.setItem(GROUPS_STORAGE_KEY, JSON.stringify(normalized));
}

function loadBookmarks() {
  if (globalThis.chrome?.storage?.local) {
    return new Promise((resolve, reject) => {
      globalThis.chrome.storage.local.get([STORAGE_KEY], (result) => {
        const error = globalThis.chrome.runtime?.lastError;
        if (error) return reject(new Error(error.message));
        const stored = result?.[STORAGE_KEY];
        if (stored !== undefined && !Array.isArray(stored)) return reject(new Error("投递记录格式异常，已停止读取。"));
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
  return saveBookmarkBoardState(list);
}

globalThis.OfferCompanyBookmarks = {
  INTERVIEW_STATUS_OPTIONS,
  normalizeInterviewFlow,
  normalizeNoteImages,
  APPLICATION_TYPE_OPTIONS,
  applySyncedFields,
  COMPANY_TYPE_OPTIONS,
  STORAGE_KEY,
  GROUPS_STORAGE_KEY,
  GROUP_COLOR_OPTIONS,
  saveBookmarkBoardState,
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
  bookmarkJobKey,
  bookmarkRounds,
  bookmarkRoundLabel,
  showBookmarkRoundNotice,
  reviewBookmarkAddition,
  planBookmarkAddition,
  undoBookmarkRound,
  bookmarkSyncDelay,
  loadBookmarks,
  loadBookmarkGroups,
  normalizeBookmarkGroups,
  nameBookmarkGroup,
  assignBookmarkGroup,
  reorderBookmarkGroups,
  groupBookmarks,
  normalizeBookmark,
  removeBookmark,
  saveBookmarks,
  saveBookmarkGroups,
  sortBookmarks,
  upsertBookmark,
  urlHost
};
})();
