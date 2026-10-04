(() => {
if (globalThis.OfferResumeLibrary) return;

// 多份简历的集合模型。
// 说明：内容的权威来源仍是 `resume-schema.js`，本模块只负责“哪一份简历生效”和简历清单本身的
// 增删改，不复制字段结构；新建简历得到的是一份空白资料对象，由设置页按 schema 补默认值。
//
// 清单里有两种身份：`activeResumeId` 是设置页正在查看/编辑的简历，`defaultResumeId` 是网页
// 填写真正使用的“默认简历”。上锁只限制被修改（重命名、写资料、删除），不影响它作为默认简历。
//
// 兼容契约：`offerResumeProfile` 继续保存“默认简历”的资料快照，内容脚本与弹窗只读它，
// 因此多简历不需要改动注入链路；`offerResumeProfiles` 才是完整简历清单。
const STORAGE_KEY = "offerResumeProfiles";
const ACTIVE_PROFILE_KEY = "offerResumeProfile";
const DEFAULT_RESUME_NAME = "我的简历";
const MAX_RESUMES = 20;
const MAX_NAME_LENGTH = 40;
const RESUME_EXPORT_FORMAT = "offerrich-resume";
const RESUME_EXPORT_VERSION = 1;

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function cleanResumeName(value, fallback = DEFAULT_RESUME_NAME) {
  const name = String(value ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_NAME_LENGTH);
  return name || fallback;
}

function resumeId(now = Date.now()) {
  return `resume-${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function cloneProfile(profile) {
  if (!isPlainObject(profile)) return {};
  try {
    return JSON.parse(JSON.stringify(profile));
  } catch {
    return {};
  }
}

function buildResumeExport({ name, profile, exportedAt = new Date() } = {}) {
  const normalizedName = cleanResumeName(name, "");
  if (!normalizedName) throw new Error("简历名称不能为空");
  if (!isPlainObject(profile)) throw new Error("简历资料必须是对象");
  const date = new Date(exportedAt);
  if (!Number.isFinite(date.getTime())) throw new Error("导出时间无效");
  return {
    format: RESUME_EXPORT_FORMAT,
    version: RESUME_EXPORT_VERSION,
    name: normalizedName,
    exportedAt: date.toISOString(),
    profile: cloneProfile(profile)
  };
}

function parseResumeExport(value) {
  if (!isPlainObject(value)) return { ok: false, error: "JSON 顶层必须是对象" };
  if (value.format !== RESUME_EXPORT_FORMAT) return { ok: false, error: "不是 OfferRich 简历 JSON 文件" };
  if (value.version !== RESUME_EXPORT_VERSION) return { ok: false, error: "不支持的简历 JSON 版本" };
  const name = cleanResumeName(value.name, "");
  if (!name) return { ok: false, error: "JSON 中缺少有效的简历名称" };
  if (!isPlainObject(value.profile)) return { ok: false, error: "JSON 中的 profile 必须是对象" };
  return { ok: true, value: { name, profile: cloneProfile(value.profile) } };
}

function resumeExportFilename(name, date = new Date()) {
  const safeName = cleanResumeName(name).replace(/[\\/:*?"<>|]/g, "-").replace(/\s+/g, " ").trim() || DEFAULT_RESUME_NAME;
  const stampDate = new Date(date);
  const stamp = Number.isFinite(stampDate.getTime())
    ? [stampDate.getFullYear(), stampDate.getMonth() + 1, stampDate.getDate()].map((part) => String(part).padStart(2, "0")).join("-")
    : "unknown-date";
  return `OfferRich-${safeName}-${stamp}.json`;
}

// 资料完整度只用于简历清单展示；布尔值（如“至今”）和空值不计入，避免把开关当成已填资料。
function countFilledValues(profile) {
  let total = 0;
  const walk = (value) => {
    if (typeof value === "string") {
      if (value.trim()) total += 1;
      return;
    }
    if (typeof value === "number") {
      if (Number.isFinite(value)) total += 1;
      return;
    }
    if (Array.isArray(value)) {
      value.forEach(walk);
      return;
    }
    if (isPlainObject(value)) Object.values(value).forEach(walk);
  };
  walk(profile);
  return total;
}

function normalizeResume(value, now = Date.now()) {
  const source = isPlainObject(value) ? value : {};
  const createdAt = Number.isFinite(source.createdAt) ? source.createdAt : now;
  return {
    id: String(source.id ?? "").trim() || resumeId(createdAt),
    name: cleanResumeName(source.name),
    locked: source.locked === true,
    createdAt,
    updatedAt: Number.isFinite(source.updatedAt) ? source.updatedAt : createdAt,
    profile: isPlainObject(source.profile) ? source.profile : {}
  };
}

function normalizeLibrary(value, now = Date.now()) {
  const source = isPlainObject(value) ? value : {};
  const seen = new Set();
  const items = (Array.isArray(source.items) ? source.items : [])
    .map((item) => normalizeResume(item, now))
    .filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    })
    .slice(0, MAX_RESUMES);
  return {
    activeResumeId: String(source.activeResumeId ?? "").trim(),
    defaultResumeId: String(source.defaultResumeId ?? "").trim(),
    items
  };
}

// 旧版本只有一份简历，保存在 `offerResumeProfile` 里；迁移时把它变成清单中的第一份，
// 并保持资料内容不变，这样升级后用户看到的就是“我的简历”，而不是空白。
// `activeResumeId` 是设置页正在查看的简历，`defaultResumeId` 是网页填写真正使用的简历；
// 升级后两者都指向迁移出来的那一份，用户之后可以分别调整。
function ensureLibrary(value, legacyProfile = null, now = Date.now()) {
  const library = normalizeLibrary(value, now);
  if (!library.items.length) {
    const resume = normalizeResume({
      name: DEFAULT_RESUME_NAME,
      profile: isPlainObject(legacyProfile) ? legacyProfile : {},
      createdAt: now,
      updatedAt: now
    }, now);
    return { activeResumeId: resume.id, defaultResumeId: resume.id, items: [resume] };
  }
  const hasId = (id) => library.items.some((item) => item.id === id);
  const activeResumeId = hasId(library.activeResumeId) ? library.activeResumeId : library.items[0].id;
  const defaultResumeId = [library.defaultResumeId, activeResumeId].find(hasId) || library.items[0].id;
  return { activeResumeId, defaultResumeId, items: library.items };
}

function createLibrary(profile = {}, { name = DEFAULT_RESUME_NAME, now = Date.now() } = {}) {
  return ensureLibrary({ items: [{ name, profile: cloneProfile(profile), createdAt: now, updatedAt: now }] }, null, now);
}

function getActiveResume(library) {
  const normalized = normalizeLibrary(library);
  return normalized.items.find((item) => item.id === normalized.activeResumeId) || normalized.items[0] || null;
}

function getDefaultResume(library) {
  const normalized = normalizeLibrary(library);
  return normalized.items.find((item) => item.id === normalized.defaultResumeId)
    || normalized.items.find((item) => item.id === normalized.activeResumeId)
    || normalized.items[0]
    || null;
}

function selectResume(library, id, now = Date.now()) {
  const normalized = normalizeLibrary(library, now);
  const target = String(id ?? "").trim();
  if (!normalized.items.some((item) => item.id === target)) return normalized;
  return { ...normalized, activeResumeId: target };
}

// 设为默认只改“网页填写使用哪一份”，不改设置页正在查看的简历。
function setDefaultResume(library, id, now = Date.now()) {
  const normalized = normalizeLibrary(library, now);
  const target = String(id ?? "").trim();
  if (!normalized.items.some((item) => item.id === target)) return normalized;
  return { ...normalized, defaultResumeId: target };
}

// 上锁只限制“被修改”，不影响它作为默认简历参与网页填写。
function setResumeLock(library, id, locked, now = Date.now()) {
  const normalized = normalizeLibrary(library, now);
  if (!normalized.items.some((item) => item.id === id)) return normalized;
  return {
    ...normalized,
    items: normalized.items.map((item) => item.id === id
      ? { ...item, locked: Boolean(locked), updatedAt: now }
      : item)
  };
}

function addResume(library, { name = "", profile = {}, now = Date.now() } = {}) {
  const normalized = normalizeLibrary(library, now);
  if (normalized.items.length >= MAX_RESUMES) return normalized;
  const resume = normalizeResume({
    name: cleanResumeName(name, `简历 ${normalized.items.length + 1}`),
    profile,
    createdAt: now,
    updatedAt: now
  }, now);
  return { ...normalized, items: [...normalized.items, resume] };
}

function importResume(library, { name = "", profile = {}, now = Date.now() } = {}) {
  const normalized = normalizeLibrary(library, now);
  const cleanedName = cleanResumeName(name, "");
  if (!cleanedName) return { library: normalized, resume: null, error: "简历名称不能为空" };
  if (normalized.items.length >= MAX_RESUMES) {
    return { library: normalized, resume: null, error: `最多保存 ${MAX_RESUMES} 份简历，请先删除一份。` };
  }
  if (normalized.items.some((item) => item.name === cleanedName)) {
    return { library: normalized, resume: null, error: "已有同名简历，请修改 JSON 中的名称。" };
  }
  const resume = normalizeResume({
    name: cleanedName,
    profile: cloneProfile(profile),
    createdAt: now,
    updatedAt: now
  }, now);
  return {
    library: { ...normalized, activeResumeId: resume.id, items: [...normalized.items, resume] },
    resume,
    error: ""
  };
}

function renameResume(library, id, name, now = Date.now()) {
  const normalized = normalizeLibrary(library, now);
  const target = normalized.items.find((item) => item.id === id);
  if (!target || target.locked) return normalized;
  return {
    ...normalized,
    items: normalized.items.map((item) => item.id === id
      ? { ...item, name: cleanResumeName(name, item.name), updatedAt: now }
      : item)
  };
}

// 副本永远是未上锁的新简历，可以直接编辑。
function duplicateResume(library, id, { name = "", now = Date.now() } = {}) {
  const normalized = normalizeLibrary(library, now);
  const source = normalized.items.find((item) => item.id === id);
  if (!source || normalized.items.length >= MAX_RESUMES) return normalized;
  const copy = normalizeResume({
    name: cleanResumeName(name, `${source.name} 副本`),
    profile: cloneProfile(source.profile),
    locked: false,
    createdAt: now,
    updatedAt: now
  }, now);
  return { ...normalized, items: [...normalized.items, copy] };
}

// 至少保留一份简历；已上锁的简历不能删除；删除默认简历或当前简历时自动切到剩余清单的第一份。
function removeResume(library, id, now = Date.now()) {
  const normalized = normalizeLibrary(library, now);
  const target = normalized.items.find((item) => item.id === id);
  if (!target || target.locked) return normalized;
  const remaining = normalized.items.filter((item) => item.id !== id);
  if (!remaining.length) return normalized;
  const keep = (current) => (remaining.some((item) => item.id === current) ? current : remaining[0].id);
  return {
    activeResumeId: keep(normalized.activeResumeId),
    defaultResumeId: keep(normalized.defaultResumeId),
    items: remaining
  };
}

// 已上锁的简历不接受资料写入，避免过期的自动保存在上锁后覆盖内容。
function updateResumeProfile(library, id, profile, now = Date.now()) {
  const normalized = normalizeLibrary(library, now);
  const target = normalized.items.find((item) => item.id === id);
  if (!target || target.locked) return normalized;
  return {
    ...normalized,
    items: normalized.items.map((item) => item.id === id
      ? { ...item, profile: isPlainObject(profile) ? profile : {}, updatedAt: now }
      : item)
  };
}

function loadResumeLibrary() {
  if (globalThis.chrome?.storage?.local) {
    return new Promise((resolve) => {
      globalThis.chrome.storage.local.get([STORAGE_KEY], (result) => {
        resolve(normalizeLibrary(result?.[STORAGE_KEY]));
      });
    });
  }
  try {
    return Promise.resolve(normalizeLibrary(JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) || "null")));
  } catch {
    return Promise.resolve(normalizeLibrary(null));
  }
}

function saveResumeLibrary(library) {
  const normalized = normalizeLibrary(library);
  if (globalThis.chrome?.storage?.local) {
    return new Promise((resolve, reject) => globalThis.chrome.storage.local.set({ [STORAGE_KEY]: normalized }, () => {
      const error = globalThis.chrome.runtime.lastError;
      if (error) reject(new Error(error.message));
      else resolve();
    }));
  }
  return Promise.resolve().then(() => globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized)));
}

globalThis.OfferResumeLibrary = Object.freeze({
  ACTIVE_PROFILE_KEY,
  DEFAULT_RESUME_NAME,
  MAX_RESUMES,
  RESUME_EXPORT_FORMAT,
  RESUME_EXPORT_VERSION,
  STORAGE_KEY,
  addResume,
  buildResumeExport,
  cleanResumeName,
  cloneProfile,
  countFilledValues,
  createLibrary,
  duplicateResume,
  ensureLibrary,
  getActiveResume,
  getDefaultResume,
  importResume,
  loadResumeLibrary,
  normalizeLibrary,
  normalizeResume,
  removeResume,
  renameResume,
  parseResumeExport,
  resumeExportFilename,
  resumeId,
  saveResumeLibrary,
  selectResume,
  setDefaultResume,
  setResumeLock,
  updateResumeProfile
});
})();
