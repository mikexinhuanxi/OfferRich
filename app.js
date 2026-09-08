const { CUSTOM_RESUME_SECTION, MAJOR_CATEGORY_OPTIONS, OPTION_SETS, RESUME_EDITOR_SCHEMA, RESUME_SCHEMA } = globalThis.OfferResumeSchema;
const { ATTACHMENT_DEFINITIONS, isAllowedAttachmentFile, normalizeAttachments } = globalThis.OfferAttachmentSchema;
const { endpointToPermissionPattern, isLocalAiEndpoint, normalizeAliyunApiEndpoint } = globalThis.OfferAiPermissions;
const {
  STAGE_OPTIONS: BOOKMARK_STAGE_OPTIONS,
  PHASE_OPTIONS: BOOKMARK_PHASE_OPTIONS,
  STORAGE_KEY: BOOKMARKS_STORAGE_KEY,
  computeInsights,
  daysSince,
  filterBookmarks,
  findSameBookmark,
  loadBookmarks,
  removeBookmark: removeStoredBookmark,
  saveBookmarks,
  upsertBookmark
} = globalThis.OfferCompanyBookmarks;

const form = document.querySelector("#resume-form");
const nav = document.querySelector("#section-nav");
const saveButton = document.querySelector("#save-profile");
const saveStatus = document.querySelector("#save-status");
const STORAGE_KEY = "offerResumeProfile";
const ATTACHMENT_STORAGE_KEY = "offerResumeAttachment";
const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
const attachmentInputs = Object.fromEntries(
  [...document.querySelectorAll("[data-attachment-input]")]
    .map((input) => [input.dataset.attachmentInput, input])
);
const attachmentStatuses = Object.fromEntries(
  [...document.querySelectorAll("[data-attachment-status]")]
    .map((status) => [status.dataset.attachmentStatus, status])
);
const attachmentClearButtons = Object.fromEntries(
  [...document.querySelectorAll("[data-clear-attachment]")]
    .map((button) => [button.dataset.clearAttachment, button])
);
const AI_CONFIG_KEY = "offerAiConfig";
const DEFAULT_ALIYUN_ENDPOINT = "https://dashscope.aliyuncs.com/compatible-mode/v1";
const DEFAULT_PROXY_ENDPOINT = "http://127.0.0.1:8787/v1/field-mappings";
const aiEnabled = document.querySelector("#ai-enabled");
const aiProvider = document.querySelector("#ai-provider");
const aiModel = document.querySelector("#ai-model");
const aiEndpoint = document.querySelector("#ai-endpoint");
const aiAccessToken = document.querySelector("#ai-access-token");
const aiEndpointLabel = document.querySelector("#ai-endpoint-label");
const aiTokenLabel = document.querySelector("#ai-token-label");
const aiSecurityHint = document.querySelector("#ai-security-hint");
const aiSaveButton = document.querySelector("#save-ai-settings");
const aiSaveStatus = document.querySelector("#ai-save-status");
const bookmarkView = document.querySelector("#view-bookmarks");
const bookmarkBoard = document.querySelector("#bookmark-board");
const bookmarkList = document.querySelector("#bookmark-list");
const bookmarkCount = document.querySelector("#bookmark-count");
const bookmarkResult = document.querySelector("#bookmark-result");
const bookmarkMessage = document.querySelector("#bookmark-message");
const bookmarkSearch = document.querySelector("#bookmark-search");
const bookmarkFrom = document.querySelector("#bookmark-from");
const bookmarkTo = document.querySelector("#bookmark-to");
const bookmarkDateRangePicker = document.querySelector("#bookmark-date-range");
const bookmarkFromDisplay = document.querySelector("#bookmark-from-display");
const bookmarkToDisplay = document.querySelector("#bookmark-to-display");
const bookmarkDatePicker = document.querySelector("#bookmark-date-picker");
const bookmarkDatePickerHint = document.querySelector("#bookmark-date-picker-hint");
const bookmarkCalendarGrids = {
  start: document.querySelector("#bookmark-calendar-start"),
  end: document.querySelector("#bookmark-calendar-end")
};
const bookmarkCalendarTitles = {
  start: document.querySelector('[data-calendar-title="start"]'),
  end: document.querySelector('[data-calendar-title="end"]')
};
const bookmarkFilter = document.querySelector("#bookmark-filter");
const bookmarkModal = document.querySelector("#bookmark-modal");
const bookmarkModalTitle = document.querySelector("#bookmark-modal-title");
const bookmarkForm = document.querySelector("#bookmark-form");
const bookmarkEditDrawer = document.querySelector("#bookmark-edit-drawer");
const bookmarkEditDrawerTitle = document.querySelector("#bookmark-edit-drawer-title");
const bookmarkEditDrawerSubtitle = document.querySelector("#bookmark-edit-drawer-subtitle");
const bookmarkEditDrawerContent = document.querySelector("#bookmark-edit-drawer-content");
const bookmarkCompany = document.querySelector("#bookmark-company");
const bookmarkPosition = document.querySelector("#bookmark-position");
const bookmarkLocation = document.querySelector("#bookmark-location");
const bookmarkStatus = document.querySelector("#bookmark-status");
const bookmarkUrl = document.querySelector("#bookmark-url");
const bookmarkNote = document.querySelector("#bookmark-note");
const stageVisibleCount = document.querySelector("#stage-visible-count");
const stagePickerMenu = document.querySelector("#stage-picker-menu");
const bookmarkInsights = document.querySelector("#bookmark-insights");
const viewTabs = document.querySelectorAll("[data-view-tab]");
const viewResume = document.querySelector("#view-resume");
const viewBookmarks = document.querySelector("#view-bookmarks");
const viewVisualization = document.querySelector("#view-visualization");
const viewAbout = document.querySelector("#view-about");
const pageTitle = document.querySelector("#page-title");
const pageEyebrow = document.querySelector("#page-eyebrow");
const scopeBadge = document.querySelector(".scope-badge");
let storedAiAccessToken = "";
let saveTimer;
let bookmarks = [];
let editingBookmarkId = "";
let bookmarkPhase = "active";
let bookmarkStageFilter = "";
let bookmarkStageVisibility = null;
let bookmarkViewMode = "board";
let bookmarkCalendarMonths = {};
let draggedBookmarkId = "";
let dragOverStage = "";
let suppressCardClick = false;

let state = createInitialState();

function createInitialState() {
  const initial = Object.fromEntries(
  RESUME_SCHEMA.map((section) => [
    section.id,
    section.repeatable
      ? Array.from({ length: section.initialItems ?? 1 }, () => makeItem(section))
      : makeItem(section)
  ]));
  initial[CUSTOM_RESUME_SECTION.id] = [makeItem(CUSTOM_RESUME_SECTION)];
  return initial;
}

function makeItem(section) {
  return Object.fromEntries(section.fields.map((field) => [
    field.id,
    field.type === "date-range" ? { startDate: "", endDate: "", endDatePresent: false } : field.defaultValue ?? ""
  ]));
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function getOptions(field, item) {
  if (field.type === "dependent-select") {
    return MAJOR_CATEGORY_OPTIONS[item[field.dependsOn]] ?? [];
  }
  return OPTION_SETS[field.optionSet] ?? [];
}

function renderControl(section, field, item, itemIndex) {
  const path = `${section.id}.${itemIndex}.${field.id}`;
  const value = item[field.id] ?? "";
  const common = `id="${path}" name="${path}" data-section="${section.id}" data-index="${itemIndex}" data-field="${field.id}"`;

  if (field.type === "date-range") {
    const present = Boolean(value.endDatePresent);
    return `
      <div class="date-range" id="${path}">
        <input type="date" name="${path}.startDate" value="${escapeHtml(value.startDate ?? "")}" aria-label="开始日期" data-section="${section.id}" data-index="${itemIndex}" data-field="${field.id}" data-subfield="startDate" />
        <span>至</span>
        <div class="date-end">
          <input type="date" name="${path}.endDate" value="${escapeHtml(present ? "" : value.endDate ?? "")}" aria-label="结束日期" data-section="${section.id}" data-index="${itemIndex}" data-field="${field.id}" data-subfield="endDate" ${present ? "disabled" : ""} />
          <label class="present-toggle"><input type="checkbox" data-section="${section.id}" data-index="${itemIndex}" data-field="${field.id}" data-subfield="endDatePresent" ${present ? "checked" : ""} /><span>至今</span></label>
        </div>
      </div>`;
  }

  if (field.type === "textarea") {
    return `<textarea ${common} placeholder="${escapeHtml(field.placeholder)}" rows="4">${escapeHtml(value)}</textarea>`;
  }

  if (field.type === "radio") {
    const options = getOptions(field, item);
    const optionMarkup = options.map((option, optionIndex) => {
      const optionId = `${path}.${optionIndex}`;
      return `<label class="radio-option" for="${optionId}"><input id="${optionId}" name="${path}" type="radio" value="${escapeHtml(option.value)}" ${option.value === value ? "checked" : ""} data-section="${section.id}" data-index="${itemIndex}" data-field="${field.id}" /><span>${escapeHtml(option.label)}</span></label>`;
    }).join("");
    return `<div class="radio-group" id="${path}" role="radiogroup" aria-label="${escapeHtml(field.label)}">${optionMarkup}</div>`;
  }

  if (field.type === "select" || field.type === "dependent-select") {
    const options = getOptions(field, item);
    const disabled = field.type === "dependent-select" && !item[field.dependsOn] ? "disabled" : "";
    const placeholder = disabled ? "请先选择学历" : field.placeholder;
    const optionMarkup = options
      .map((option) => `<option value="${escapeHtml(option.value)}" ${option.value === value ? "selected" : ""}>${escapeHtml(option.label)}</option>`)
      .join("");
    return `<select ${common} ${disabled}><option value="">${escapeHtml(placeholder)}</option>${optionMarkup}</select>`;
  }

  const htmlType = field.type === "date" ? "date" : field.type === "number" ? "number" : field.inputMode === "email" ? "email" : field.inputMode === "url" ? "url" : "text";
  const inputMode = field.inputMode ? `inputmode="${field.inputMode}"` : "";
  const min = field.min !== undefined ? `min="${field.min}"` : "";
  return `<input ${common} type="${htmlType}" value="${escapeHtml(value)}" placeholder="${escapeHtml(field.placeholder)}" ${inputMode} ${min} />`;
}

function renderItem(section, item, itemIndex) {
  const fields = section.fields.map((field) => `
    <div class="field ${field.fullWidth ? "field-full" : ""}">
      ${field.type === "radio"
        ? `<span class="field-label">${escapeHtml(field.label)}</span>`
        : `<label for="${section.id}.${itemIndex}.${field.id}">${escapeHtml(field.label)}</label>`}
      ${renderControl(section, field, item, itemIndex)}
    </div>`).join("");

  const removeButton = section.repeatable && state[section.id].length > 1
    ? `<button class="remove-button" type="button" data-action="remove" data-section="${section.id}" data-index="${itemIndex}">删除本条</button>`
    : "";

  return `
    <article class="experience-item">
      ${section.repeatable ? `<div class="item-heading"><span>${String(itemIndex + 1).padStart(2, "0")}</span>${removeButton}</div>` : ""}
      <div class="field-grid">${fields}</div>
    </article>`;
}

function renderCustomItem(section, item, itemIndex) {
  const fields = section.fields.map((field) => `
    <div class="field ${field.fullWidth ? "field-full" : ""}">
      <label for="${section.id}.${itemIndex}.${field.id}">${escapeHtml(field.label)}</label>
      ${renderControl(section, field, item, itemIndex)}
    </div>`).join("");
  const removeButton = state[section.id].length > 1
    ? `<button class="remove-button" type="button" data-action="remove" data-section="${section.id}" data-index="${itemIndex}">删除本条</button>`
    : "";

  return `
    <article class="custom-item">
      <div class="item-heading"><span>${String(itemIndex + 1).padStart(2, "0")}</span>${removeButton}</div>
      <div class="field-grid">${fields}</div>
    </article>`;
}

function renderCustomSection(section) {
  const items = Array.isArray(state[section.id]) ? state[section.id] : [];
  const itemMarkup = items.map((item, index) => renderCustomItem(section, item, index)).join("");
  return `
    <section class="form-section custom-section" id="section-${section.id}">
      <div class="section-heading">
        <div>
          <span class="section-kicker">LOCAL ONLY</span>
          <h2>${escapeHtml(section.title)}</h2>
        </div>
        <span class="field-count">${section.fields.length} 个文本字段 · 仅本地</span>
      </div>
      <p class="custom-description">可自由添加小标题和内容，仅作为本地简历资料保存，不参与网页字段匹配、手动填写或自动填写。</p>
      ${itemMarkup}
      <button class="add-button" type="button" data-action="add" data-section="${section.id}"><span>＋</span>添加一项</button>
    </section>`;
}

function renderSection(section) {
  if (section.customRows) return renderCustomSection(section);
  const items = section.repeatable ? state[section.id] : [state[section.id]];
  const itemMarkup = items.map((item, index) => renderItem(section, item, index)).join("");
  const addText = items.length ? section.continueLabel ?? section.addLabel : section.addLabel;
  const addButton = section.repeatable
    ? `<button class="add-button" type="button" data-action="add" data-section="${section.id}"><span>＋</span>${escapeHtml(addText)}</button>`
    : "";

  return `
    <section class="form-section" id="section-${section.id}">
      <div class="section-heading">
        <div>
          <span class="section-kicker">PROFILE</span>
          <h2>${escapeHtml(section.title)}</h2>
        </div>
        <span class="field-count">${section.fields.length} 个字段</span>
      </div>
      ${itemMarkup}
      ${addButton}
    </section>`;
}

function render() {
  form.innerHTML = RESUME_EDITOR_SCHEMA.map(renderSection).join("");
}

function renderNav() {
  nav.innerHTML = RESUME_EDITOR_SCHEMA
    .map((section) => `<a href="#section-${section.id}">${escapeHtml(section.title)}</a>`)
    .join("");
}

const VIEW_META = {
  resume: { title: "OfferRich", eyebrow: "RESUME PROFILE" },
  bookmarks: { title: "OfferRich", eyebrow: "APPLICATION TRACKER" },
  visualization: { title: "offer可视化", eyebrow: "OFFER VISUALIZATION" },
  about: { title: "OfferRich", eyebrow: "ABOUT OFFERRICH" }
};
const VIEW_STORAGE_KEY = "offerOptionsView";

function showView(view) {
  const current = ["bookmarks", "visualization", "about"].includes(view) ? view : "resume";
  const meta = VIEW_META[current];
  document.body.classList.toggle("about-view-active", current === "about");
  viewTabs.forEach((tab) => tab.classList.toggle("active", tab.dataset.viewTab === current));
  viewResume.hidden = current !== "resume";
  viewBookmarks.hidden = current !== "bookmarks";
  viewVisualization.hidden = current !== "visualization";
  viewAbout.hidden = current !== "about";
  pageTitle.textContent = meta.title;
  pageEyebrow.textContent = meta.eyebrow;
  if (current !== "bookmarks") {
    closeBookmarkDatePicker();
    closeBookmarkEditor();
  }
  saveStatus.hidden = current !== "resume";
  saveButton.hidden = current !== "resume";
  scopeBadge.hidden = current !== "resume";
  try {
    localStorage.setItem(VIEW_STORAGE_KEY, current);
  } catch {}
  if (current === "bookmarks") renderBookmarks();
  if (current === "visualization") renderInsights(bookmarks);
}

viewTabs.forEach((tab) => tab.addEventListener("click", () => showView(tab.dataset.viewTab)));

async function refreshStoredBookmarks() {
  if (editingBookmarkId) return;
  bookmarks = await loadBookmarks();
  renderBookmarks();
  if (!viewVisualization.hidden) renderInsights(bookmarks);
}

if (globalThis.chrome?.storage?.onChanged) {
  globalThis.chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes[BOOKMARKS_STORAGE_KEY]) void refreshStoredBookmarks();
  });
}

function mergeStoredItem(section, storedItem) {
  const merged = { ...makeItem(section), ...storedItem };
  for (const field of section.fields) {
    if (field.type === "date-range") {
      merged[field.id] = { endDatePresent: false, ...(storedItem?.[field.id] ?? {}) };
    }
  }
  return merged;
}

function mergeStoredState(stored) {
  const initial = createInitialState();
  if (!stored || typeof stored !== "object") return initial;
  for (const section of RESUME_SCHEMA) {
    if (section.repeatable) {
      if (Array.isArray(stored[section.id])) {
        initial[section.id] = stored[section.id].map((item) => mergeStoredItem(section, item));
      }
    } else if (stored[section.id] && typeof stored[section.id] === "object") {
      initial[section.id] = mergeStoredItem(section, stored[section.id]);
    }
  }
  if (Array.isArray(stored[CUSTOM_RESUME_SECTION.id]) && stored[CUSTOM_RESUME_SECTION.id].length) {
    initial[CUSTOM_RESUME_SECTION.id] = stored[CUSTOM_RESUME_SECTION.id]
      .map((item) => mergeStoredItem(CUSTOM_RESUME_SECTION, item));
  }
  return initial;
}

function loadProfile() {
  if (globalThis.chrome?.storage?.local) {
    return new Promise((resolve) => {
      chrome.storage.local.get([STORAGE_KEY], (result) => resolve(result[STORAGE_KEY]));
    });
  }
  try {
    return Promise.resolve(JSON.parse(localStorage.getItem(STORAGE_KEY) || "null"));
  } catch {
    return Promise.resolve(null);
  }
}

function loadAttachments() {
  if (globalThis.chrome?.storage?.local) {
    return new Promise((resolve) => {
      chrome.storage.local.get([ATTACHMENT_STORAGE_KEY], (result) => resolve(normalizeAttachments(result[ATTACHMENT_STORAGE_KEY])));
    });
  }
  try {
    return Promise.resolve(normalizeAttachments(JSON.parse(localStorage.getItem(ATTACHMENT_STORAGE_KEY) || "null")));
  } catch {
    return Promise.resolve({});
  }
}

function saveAttachments(attachments) {
  if (globalThis.chrome?.storage?.local) {
    return new Promise((resolve, reject) => {
      chrome.storage.local.set({ [ATTACHMENT_STORAGE_KEY]: normalizeAttachments(attachments) }, () => {
        const error = chrome.runtime.lastError;
        if (error) reject(new Error(error.message));
        else resolve();
      });
    });
  }
  localStorage.setItem(ATTACHMENT_STORAGE_KEY, JSON.stringify(normalizeAttachments(attachments)));
  return Promise.resolve();
}

async function removeAttachment(kind) {
  const attachments = await loadAttachments();
  delete attachments[kind];
  return saveAttachments(attachments);
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => resolve(String(reader.result || "")));
    reader.addEventListener("error", () => reject(new Error("读取附件失败，请重新选择文件")));
    reader.readAsDataURL(file);
  });
}

function renderAttachment(kind, attachment) {
  const status = attachmentStatuses[kind];
  const clearButton = attachmentClearButtons[kind];
  if (!status || !clearButton) return;
  if (!attachment?.name) {
    status.textContent = "尚未选择附件";
    clearButton.hidden = true;
    return;
  }
  const size = attachment.size ? ` · ${(attachment.size / 1024 / 1024).toFixed(2)} MB` : "";
  status.textContent = `${attachment.name}${size} · 已保存在本地`;
  clearButton.hidden = false;
}

async function handleAttachmentChange(kind) {
  const definition = ATTACHMENT_DEFINITIONS[kind];
  const input = attachmentInputs[kind];
  const status = attachmentStatuses[kind];
  if (!definition || !input || !status) return;
  const file = input.files?.[0];
  if (!file) return;
  if (file.size > MAX_ATTACHMENT_BYTES) {
    input.value = "";
    status.textContent = "附件不能超过 5 MB";
    attachmentClearButtons[kind].hidden = true;
    return;
  }
  if (!isAllowedAttachmentFile(kind, file)) {
    input.value = "";
    status.textContent = `${definition.label}${definition.formatHint ? `只支持${definition.formatHint}` : "格式不受支持"}`;
    attachmentClearButtons[kind].hidden = true;
    return;
  }
  status.textContent = "正在保存附件…";
  try {
    const dataUrl = await readFileAsDataUrl(file);
    const attachment = {
      kind,
      name: file.name,
      type: file.type || "application/octet-stream",
      size: file.size,
      lastModified: file.lastModified,
      dataUrl
    };
    const attachments = await loadAttachments();
    await saveAttachments({ ...attachments, [kind]: attachment });
    renderAttachment(kind, attachment);
  } catch (error) {
    status.textContent = error.message || "附件保存失败";
    attachmentClearButtons[kind].hidden = true;
  } finally {
    input.value = "";
  }
}

Object.keys(ATTACHMENT_DEFINITIONS).forEach((kind) => {
  attachmentInputs[kind]?.addEventListener("change", () => void handleAttachmentChange(kind));
  attachmentClearButtons[kind]?.addEventListener("click", async () => {
    try {
      await removeAttachment(kind);
      renderAttachment(kind, null);
    } catch (error) {
      attachmentStatuses[kind].textContent = error.message || "移除附件失败";
    }
  });
});

function loadAiConfig() {
  if (!globalThis.chrome?.storage?.local) return Promise.resolve(null);
  return new Promise((resolve) => {
    chrome.storage.local.get([AI_CONFIG_KEY], (result) => resolve(result[AI_CONFIG_KEY] || null));
  });
}

function requestAiPermission(endpoint) {
  const permission = endpointToPermissionPattern(endpoint);
  if (permission.error) return Promise.resolve({ granted: false, error: permission.error });
  if (!globalThis.chrome?.permissions?.request) {
    return Promise.resolve({ granted: false, error: "当前页面不是 Chrome 扩展设置页，无法申请代理权限" });
  }
  return new Promise((resolve) => {
    chrome.permissions.request({ origins: [permission.pattern] }, (granted) => {
      const runtimeError = chrome.runtime.lastError;
      if (runtimeError) {
        resolve({
          granted: false,
          error: `Chrome 权限申请失败：${runtimeError.message}。请在扩展管理页重新加载本插件后再试`
        });
        return;
      }
      resolve({
        granted: Boolean(granted),
        error: granted ? "" : "你未允许访问本地 AI 代理；请再次保存并在 Chrome 提示中选择允许"
      });
    });
  });
}

async function saveAiConfig() {
  const enabled = aiEnabled.checked;
  const provider = aiProvider.value === "openai" ? "openai" : "aliyun";
  let endpoint = aiEndpoint.value.trim() || (provider === "aliyun" ? DEFAULT_ALIYUN_ENDPOINT : DEFAULT_PROXY_ENDPOINT);
  if (provider === "aliyun" && !isLocalAiEndpoint(endpoint)) {
    const normalized = normalizeAliyunApiEndpoint(endpoint);
    if (normalized.error) {
      aiSaveStatus.textContent = normalized.error;
      aiSaveStatus.classList.add("error");
      return;
    }
    endpoint = normalized.endpoint;
    aiEndpoint.value = endpoint;
  }
  const accessToken = aiAccessToken.value.trim() || storedAiAccessToken;
  if (enabled && !accessToken) {
    aiSaveStatus.textContent = provider === "aliyun" ? "启用 AI 前需要填写阿里云 API Key" : "启用 AI 前需要填写代理访问令牌";
    aiSaveStatus.classList.add("error");
    return;
  }
  if (enabled) {
    const permission = await requestAiPermission(endpoint);
    if (!permission.granted) {
      aiSaveStatus.textContent = permission.error;
      aiSaveStatus.classList.add("error");
      return;
    }
  }
  const config = {
    enabled,
    provider,
    model: aiModel.value.trim() || (provider === "aliyun" ? "qwen-plus" : "gpt-5-mini"),
    endpoint,
    accessToken
  };
  await new Promise((resolve) => chrome.storage.local.set({ [AI_CONFIG_KEY]: config }, resolve));
  storedAiAccessToken = accessToken;
  aiAccessToken.value = "";
  aiAccessToken.placeholder = accessToken ? `${provider === "aliyun" ? "API Key" : "访问令牌"} 已保存；留空表示不修改` : "";
  const serviceName = provider === "aliyun" ? (isLocalAiEndpoint(endpoint) ? "阿里云（本地代理）" : "阿里云直连") : "OpenAI";
  aiSaveStatus.textContent = enabled ? `已启用 · ${serviceName} · ${config.model}` : "AI 当前未启用";
  aiSaveStatus.classList.remove("error");
}

function persistProfile() {
  saveStatus.textContent = "正在保存…";
  const finish = () => {
    saveStatus.textContent = "已保存到本地";
    window.setTimeout(() => { saveStatus.textContent = "修改会自动保存"; }, 1600);
  };

  if (globalThis.chrome?.storage?.local) {
    chrome.storage.local.set({ [STORAGE_KEY]: state }, finish);
    return;
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  finish();
}

function scheduleSave() {
  saveStatus.textContent = "有未保存的修改";
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(persistProfile, 450);
}

form.addEventListener("input", (event) => {
  const control = event.target.closest("[data-field]");
  if (!control) return;
  const { section, index, field } = control.dataset;
  if (section === CUSTOM_RESUME_SECTION.id) {
    const item = state[section]?.[Number(index)];
    if (!item || !Object.prototype.hasOwnProperty.call(item, field)) return;
    item[field] = control.value;
    scheduleSave();
    return;
  }
  const target = RESUME_SCHEMA.find((item) => item.id === section);
  if (!target) return;
  const item = target.repeatable ? state[section][Number(index)] : state[section];
  const isCheckbox = control.type === "checkbox";
  if (control.dataset.subfield) {
    item[field][control.dataset.subfield] = isCheckbox ? control.checked : control.value;
    if (control.dataset.subfield === "endDatePresent" && control.checked) item[field].endDate = "";
  } else {
    item[field] = isCheckbox ? control.checked : control.value;
  }
  if (isCheckbox && control.dataset.subfield === "endDatePresent") {
    render();
    scheduleSave();
    return;
  }

  if (section === "education" && field === "educationLevel") {
    item.majorCategory = "";
    render();
  }
  scheduleSave();
});

form.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const section = RESUME_EDITOR_SCHEMA.find((item) => item.id === button.dataset.section);
  if (!section) return;
  if (section.customRows) {
    if (button.dataset.action === "add") state[section.id].push(makeItem(section));
    if (button.dataset.action === "remove" && state[section.id].length > 1) {
      state[section.id].splice(Number(button.dataset.index), 1);
    }
    render();
    scheduleSave();
    document.querySelector(`#section-${section.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  if (button.dataset.action === "add") {
    state[section.id].push(makeItem(section));
  }
  if (button.dataset.action === "remove") {
    state[section.id].splice(Number(button.dataset.index), 1);
  }
  render();
  scheduleSave();
  document.querySelector(`#section-${section.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
});

saveButton.addEventListener("click", persistProfile);
aiSaveButton.addEventListener("click", () => void saveAiConfig());
aiProvider.addEventListener("change", () => {
  const nextProvider = aiProvider.value === "aliyun" ? "aliyun" : "openai";
  const oldDefault = aiProvider.value === "aliyun" ? "gpt-5-mini" : "qwen-plus";
  if (!aiModel.value.trim() || aiModel.value.trim() === oldDefault) {
    aiModel.value = aiProvider.value === "aliyun" ? "qwen-plus" : "gpt-5-mini";
  }
  const currentEndpoint = aiEndpoint.value.trim();
  if (!currentEndpoint || currentEndpoint === DEFAULT_ALIYUN_ENDPOINT || currentEndpoint === `${DEFAULT_ALIYUN_ENDPOINT}/chat/completions` || currentEndpoint === DEFAULT_PROXY_ENDPOINT) {
    aiEndpoint.value = nextProvider === "aliyun" ? DEFAULT_ALIYUN_ENDPOINT : DEFAULT_PROXY_ENDPOINT;
  }
  syncAiSettingsLabels();
});

function syncAiSettingsLabels() {
  const aliyun = aiProvider.value === "aliyun";
  aiEndpointLabel.textContent = aliyun ? "阿里云 OpenAI 兼容 Base URL" : "本地 AI 代理地址";
  aiTokenLabel.textContent = aliyun ? "阿里云 API Key" : "代理访问令牌";
  aiSecurityHint.hidden = !aliyun;
  if (!storedAiAccessToken) {
    aiAccessToken.placeholder = aliyun ? "填写百炼 API Key" : "与本地代理的 OFFER_PROXY_TOKEN 保持一致";
  }
}

function setBookmarkMessage(text, error = false) {
  bookmarkMessage.textContent = text;
  bookmarkMessage.classList.toggle("error", error);
}

function setModalMessage(text, error = false) {
  const message = bookmarkForm.querySelector("[data-modal-message]");
  if (!message) return;
  message.textContent = text;
  message.classList.toggle("error", error);
}

const PIN_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-6.5-5.4-6.5-10a6.5 6.5 0 0 1 13 0C18.5 15.6 12 21 12 21Z" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="10.6" r="2.3" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';

function stageBadge(stage) {
  const option = BOOKMARK_STAGE_OPTIONS.find((item) => item.value === stage);
  return `<span class="stage-badge s-${escapeHtml(stage)}">${escapeHtml(option?.label || stage)}</span>`;
}

function stageSelectMarkup(current) {
  return BOOKMARK_STAGE_OPTIONS
    .map((option) => `<option value="${option.value}" ${option.value === current ? "selected" : ""}>${escapeHtml(option.label)}</option>`)
    .join("");
}

function phaseSelectMarkup(current) {
  return BOOKMARK_PHASE_OPTIONS
    .map((option) => `<option value="${option.value}" ${option.value === current ? "selected" : ""}>${escapeHtml(option.label)}</option>`)
    .join("");
}

function cardMenuMarkup(bookmark) {
  const items = [];
  if (bookmark.url) items.push('<button type="button" data-card-action="open">打开页面</button>');
  items.push(`<button type="button" data-bookmark-edit="${escapeHtml(bookmark.id)}">编辑</button>`);
  if (bookmark.phase === "active") {
    items.push('<button type="button" data-card-action="end">标记结束</button>');
    items.push('<button type="button" data-card-action="archive">归档</button>');
  } else if (bookmark.phase === "ended") {
    items.push('<button type="button" data-card-action="reactivate">恢复进行</button>');
    items.push('<button type="button" data-card-action="archive">归档</button>');
  } else {
    items.push('<button type="button" data-card-action="reactivate">取消归档</button>');
  }
  items.push('<button type="button" class="danger" data-card-action="delete">删除</button>');
  return `<div class="card-menu" hidden>${items.join("")}</div>`;
}

function editorFormMarkup(bookmark) {
  return `
    <form class="bookmark-edit-form" data-edit-form="${escapeHtml(bookmark.id)}" novalidate>
      <section class="bookmark-edit-section">
        <h4>基本信息</h4>
        <div class="bookmark-edit-grid">
          <label class="edit-field-full"><span>公司名称 *</span><input name="company" type="text" value="${escapeHtml(bookmark.company)}" autocomplete="off" /></label>
          <label><span>投递岗位</span><input name="position" type="text" value="${escapeHtml(bookmark.position)}" autocomplete="off" /></label>
          <label><span>地点</span><input name="location" type="text" value="${escapeHtml(bookmark.location)}" autocomplete="off" /></label>
          <label class="edit-field-full"><span>投递链接</span><input name="url" type="url" value="${escapeHtml(bookmark.url)}" autocomplete="off" /></label>
        </div>
      </section>
      <section class="bookmark-edit-section">
        <h4>状态</h4>
        <div class="bookmark-edit-grid">
          <label><span>当前阶段</span><select name="stage">${stageSelectMarkup(bookmark.stage)}</select></label>
          <label><span>记录状态</span><select name="phase">${phaseSelectMarkup(bookmark.phase)}</select></label>
        </div>
      </section>
      <section class="bookmark-edit-section">
        <h4>备注</h4>
        <label><span>补充信息</span><textarea name="note" rows="5" placeholder="记录内推人、HR 联系方式、面试安排等">${escapeHtml(bookmark.note)}</textarea></label>
      </section>
      <div class="bookmark-edit-actions">
        <button class="save-button" type="submit">保存修改</button>
        <button class="ghost-button" type="button" data-edit-drawer-close>取消</button>
        <span class="bookmarks-message" data-edit-message></span>
      </div>
    </form>`;
}

function renderCard(bookmark) {
  const company = bookmark.company || "未命名公司";
  const title = bookmark.position || company;
  const date = new Date(bookmark.createdAt).toLocaleDateString("zh-CN", { year: "numeric", month: "long", day: "numeric" });
  return `
    <article class="stage-card" draggable="true" data-drag-card data-id="${escapeHtml(bookmark.id)}">
      <div class="stage-card-head">
        <span class="stage-avatar">${escapeHtml(company.charAt(0))}</span>
        <div class="stage-card-titles">
          <strong>${escapeHtml(title)}</strong>
          ${bookmark.position ? `<span>${escapeHtml(company)}</span>` : ""}
        </div>
        <div class="card-menu-wrap">
          <button class="stage-card-more" type="button" data-card-menu aria-label="更多操作">⋯</button>
          ${cardMenuMarkup(bookmark)}
        </div>
      </div>
      <div class="stage-card-loc">${PIN_SVG}<span>${escapeHtml(bookmark.location || "地点待补充")}</span></div>
      <div class="stage-card-foot">
        <span>${escapeHtml(date)}</span>
        <span>等待 ${daysSince(bookmark.createdAt)} 天</span>
      </div>
    </article>`;
}

function renderBoardColumn(option, cards) {
  return `
    <section class="board-col" data-drop-stage="${escapeHtml(option.value)}" aria-label="${escapeHtml(option.label)}阶段">
      <header class="board-col-head">${escapeHtml(option.label)}<b>${cards.length}</b></header>
      <div class="board-col-body">${cards.map(renderCard).join("")}</div>
    </section>`;
}

function renderListTable(cards) {
  const rows = cards.map((bookmark) => {
    const company = bookmark.company || "未命名公司";
    const title = bookmark.position || company;
    const date = new Date(bookmark.createdAt).toLocaleDateString("zh-CN");
    return `
      <tr class="tracker-row" data-id="${escapeHtml(bookmark.id)}">
        <td><div class="list-cell"><span class="stage-avatar">${escapeHtml(company.charAt(0))}</span><div class="list-cell-text"><strong>${escapeHtml(title)}</strong>${bookmark.position ? `<span class="sub">${escapeHtml(company)}</span>` : ""}</div></div></td>
        <td>${stageBadge(bookmark.stage)}</td>
        <td class="list-muted">${escapeHtml(bookmark.location || "—")}</td>
        <td class="list-muted">${escapeHtml(date)}</td>
        <td class="list-muted">等待 ${daysSince(bookmark.createdAt)} 天</td>
        <td>
          <div class="tracker-actions">
            <button class="ghost-button tracker-edit-btn" type="button" data-bookmark-edit="${escapeHtml(bookmark.id)}">编辑</button>
            <div class="card-menu-wrap">
              <button class="stage-card-more" type="button" data-card-menu aria-label="更多操作">⋯</button>
              ${cardMenuMarkup(bookmark)}
            </div>
          </div>
        </td>
      </tr>`;
  }).join("");
  return `
    <table class="tracker-table">
      <thead><tr><th>职位 / 公司</th><th>阶段</th><th>地点</th><th>投递时间</th><th>等待</th><th>操作</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
}

function bookmarkDateRange() {
  const parse = (value, endOfDay) => {
    if (!value) return 0;
    const time = new Date(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00"}`).getTime();
    return Number.isFinite(time) ? time : 0;
  };
  return { from: parse(bookmarkFrom.value, false), to: parse(bookmarkTo.value, true) };
}

function dateInputValue(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDateInputValue(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) return null;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null;
}

function startOfMonth(date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function addCalendarMonths(date, amount) {
  return new Date(date.getFullYear(), date.getMonth() + amount, 1);
}

function formatCalendarMonth(date) {
  return `${date.getFullYear()}年${date.getMonth() + 1}月`;
}

function resetBookmarkCalendarMonths() {
  const selectedStart = parseDateInputValue(bookmarkFrom.value);
  const selectedEnd = parseDateInputValue(bookmarkTo.value);
  const current = startOfMonth(selectedStart || selectedEnd || new Date());
  bookmarkCalendarMonths = {
    start: selectedStart ? startOfMonth(selectedStart) : selectedEnd ? addCalendarMonths(startOfMonth(selectedEnd), -1) : current,
    end: selectedEnd ? startOfMonth(selectedEnd) : addCalendarMonths(current, 1)
  };
}

function datePickerCellMarkup(side, date) {
  const value = dateInputValue(date);
  const selectedValue = side === "start" ? bookmarkFrom.value : bookmarkTo.value;
  const hasRange = bookmarkFrom.value && bookmarkTo.value;
  const inRange = hasRange && value > bookmarkFrom.value && value < bookmarkTo.value;
  const beforeStart = side === "end" && bookmarkFrom.value && value < bookmarkFrom.value;
  const classes = ["calendar-day"];
  if (value === selectedValue) classes.push("is-selected");
  if (inRange) classes.push("is-in-range");
  return `<button class="${classes.join(" ")}" type="button" role="gridcell" data-calendar-date="${value}" data-calendar-side="${side}"${beforeStart ? " disabled aria-disabled=\"true\"" : ""} aria-label="${side === "start" ? "开始日期" : "结束日期"} ${value}"${value === selectedValue ? " aria-pressed=\"true\"" : ""}>${date.getDate()}</button>`;
}

function calendarMarkup(side) {
  const month = bookmarkCalendarMonths[side];
  const firstDayOffset = (month.getDay() + 6) % 7;
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells = [];
  for (let index = 0; index < 42; index += 1) {
    const dayNumber = index - firstDayOffset + 1;
    if (dayNumber < 1 || dayNumber > daysInMonth) {
      cells.push('<span class="calendar-empty" aria-hidden="true"></span>');
      continue;
    }
    cells.push(datePickerCellMarkup(side, new Date(month.getFullYear(), month.getMonth(), dayNumber)));
  }
  return cells.join("");
}

function syncDateRangeDisplay() {
  bookmarkFromDisplay.textContent = bookmarkFrom.value || "开始日期";
  bookmarkToDisplay.textContent = bookmarkTo.value || "结束日期";
  bookmarkFromDisplay.classList.toggle("has-value", Boolean(bookmarkFrom.value));
  bookmarkToDisplay.classList.toggle("has-value", Boolean(bookmarkTo.value));
  bookmarkFromDisplay.setAttribute("aria-label", bookmarkFrom.value ? `开始日期 ${bookmarkFrom.value}` : "选择开始日期");
  bookmarkToDisplay.setAttribute("aria-label", bookmarkTo.value ? `结束日期 ${bookmarkTo.value}` : "选择结束日期");
}

function syncDatePickerHint() {
  bookmarkDatePickerHint.textContent = bookmarkFrom.value && bookmarkTo.value
    ? `${bookmarkFrom.value} 至 ${bookmarkTo.value}`
    : bookmarkFrom.value
      ? "请选择结束时间"
      : "先选开始时间，再选结束时间";
}

function renderDatePicker() {
  if (!bookmarkCalendarMonths.start || !bookmarkCalendarMonths.end) resetBookmarkCalendarMonths();
  Object.entries(bookmarkCalendarTitles).forEach(([side, title]) => {
    title.textContent = formatCalendarMonth(bookmarkCalendarMonths[side]);
  });
  Object.entries(bookmarkCalendarGrids).forEach(([side, grid]) => {
    grid.innerHTML = calendarMarkup(side);
  });
  syncDatePickerHint();
}

function openBookmarkDatePicker() {
  resetBookmarkCalendarMonths();
  renderDatePicker();
  bookmarkDatePicker.hidden = false;
  bookmarkDateRangePicker.classList.add("is-open");
}

function closeBookmarkDatePicker() {
  bookmarkDatePicker.hidden = true;
  bookmarkDateRangePicker.classList.remove("is-open");
}

function clearBookmarkDateRange() {
  bookmarkFrom.value = "";
  bookmarkTo.value = "";
  resetBookmarkCalendarMonths();
  syncDateRangeDisplay();
  renderDatePicker();
  renderBookmarks();
}

function selectBookmarkDate(side, value) {
  if (side === "start") {
    bookmarkFrom.value = value;
    if (bookmarkTo.value && bookmarkTo.value < value) bookmarkTo.value = "";
  } else {
    if (bookmarkFrom.value && value < bookmarkFrom.value) return;
    bookmarkTo.value = value;
  }
  syncDateRangeDisplay();
  renderDatePicker();
  renderBookmarks();
  if (side === "end" && bookmarkFrom.value && bookmarkTo.value) closeBookmarkDatePicker();
}

function renderBookmarks() {
  const phaseCount = bookmarks.filter((bookmark) => bookmark.phase === bookmarkPhase).length;
  bookmarkCount.textContent = String(phaseCount);
  const { from, to } = bookmarkDateRange();
  const visible = filterBookmarks(bookmarks, {
    query: bookmarkSearch.value,
    stage: bookmarkFilter.value,
    phase: bookmarkPhase,
    from,
    to
  });
  bookmarkResult.textContent = `${visible.length} 个结果`;
  const stages = BOOKMARK_STAGE_OPTIONS.filter((option) => !bookmarkStageVisibility || bookmarkStageVisibility.has(option.value));
  stageVisibleCount.textContent = String(stages.length);
  if (bookmarkViewMode === "board") {
    bookmarkList.hidden = true;
    bookmarkBoard.hidden = false;
    bookmarkBoard.innerHTML = stages
      .map((option) => renderBoardColumn(option, visible.filter((bookmark) => bookmark.stage === option.value)))
      .join("");
    return;
  }
  bookmarkBoard.hidden = true;
  bookmarkList.hidden = false;
  bookmarkList.innerHTML = visible.length ? renderListTable(visible) : (bookmarks.length
    ? '<div class="bookmarks-empty">没有匹配的投递记录，换个条件试试。</div>'
    : '<div class="bookmarks-empty">还没有投递记录。点右上角“添加申请”，或在招聘网页的悬浮窗里一键收藏当前公司。</div>');
}

function setBookmarkEditorMessage(form, text, error = false) {
  const message = form.querySelector("[data-edit-message]");
  if (!message) return;
  message.textContent = text;
  message.classList.toggle("error", error);
}

function funnelMarkup(data) {
  if (!data.flowStages[0].count) {
    return '<p class="insights-empty">还没有足够的申请数据，完成投递后会自动生成流向。</p>';
  }
  const stages = data.flowStages;
  const firstCount = stages[0].count;
  const center = 430;
  const top = 18;
  const sliceHeight = 48;
  const rowGap = 25;
  const widths = stages.map((stage) => 230 + Math.round((stage.count / firstCount) * 340));
  const colors = ["#ff855c", "#b9d866", "#ffd84f", "#ffa72d", "#55a692"];
  const slices = stages.map((stage, index) => {
    const y = top + index * (sliceHeight + rowGap);
    const nextWidth = index < stages.length - 1 ? widths[index + 1] : Math.max(190, Math.round(widths[index] * 0.78));
    const topWidth = widths[index];
    const bottom = y + sliceHeight;
    const labelY = y + 29;
    const next = stages[index + 1];
    const conversion = next && stage.count > 0 ? Math.round((next.count / stage.count) * 100) : 0;
    return `
      <polygon class="funnel-slice" points="${center - topWidth / 2},${y} ${center + topWidth / 2},${y} ${center + nextWidth / 2},${bottom} ${center - nextWidth / 2},${bottom}" fill="${colors[index]}" />
      <line class="funnel-guide" x1="118" x2="${center - topWidth / 2 - 10}" y1="${labelY - 4}" y2="${labelY - 4}" />
      <text class="funnel-label" x="28" y="${labelY}">${escapeHtml(stage.label)}</text>
      <text class="funnel-count" x="${center}" y="${labelY + 1}">${stage.count}</text>
      ${next ? `<text class="funnel-conversion" x="${center}" y="${bottom + 18}">${conversion}% 进入下一阶段</text>` : `<text class="funnel-conversion" x="${center}" y="${bottom + 18}">总转化率 ${Math.round((stage.count / firstCount) * 100)}%</text>`}`;
  }).join("");
  return `
    <svg class="funnel-chart" viewBox="0 0 760 405" role="img" aria-label="求职漏斗图">
      <text class="funnel-summary" x="730" y="12" text-anchor="end">Offer 转化率 ${Math.round((stages[stages.length - 1].count / firstCount) * 100)}%</text>
      ${slices}
    </svg>`;
}

function trendChartMarkup(trend) {
  if (!trend.some((point) => point.count > 0)) {
    return '<div class="insights-empty">最近四周还没有新增申请。</div>';
  }
  const max = Math.max(1, ...trend.map((point) => point.count));
  const points = trend.map((point, index) => ({
    ...point,
    x: 54 + (542 * index) / Math.max(1, trend.length - 1),
    y: 178 - (point.count / max) * 112
  }));
  const polyline = points.map((point) => `${point.x},${point.y}`).join(" ");
  const area = ["54,188", ...points.map((point) => `${point.x},${point.y}`), `${points[points.length - 1].x},188`].join(" ");
  const dots = points.map((point) => `<circle cx="${point.x}" cy="${point.y}" r="5" fill="#fff" stroke="#2f80ed" stroke-width="2.5"/>`).join("");
  const counts = points.map((point) => `<text class="trend-count" x="${point.x}" y="${point.y - 13}" text-anchor="middle">${point.count}</text>`).join("");
  const labels = points.map((point, index) => `<text x="${point.x}" y="214" text-anchor="${index === 0 ? "start" : index === points.length - 1 ? "end" : "middle"}">${escapeHtml(point.label)}</text>`).join("");
  const last = points[points.length - 1];
  return `
    <svg class="trend-chart" viewBox="0 0 640 230" role="img" aria-label="最近四周投递趋势">
      <defs>
        <linearGradient id="trend-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#2f80ed" stop-opacity=".24" />
          <stop offset="100%" stop-color="#2f80ed" stop-opacity=".02" />
        </linearGradient>
      </defs>
      <line class="trend-baseline" x1="40" x2="620" y1="188" y2="188" />
      <polygon points="${area}" fill="url(#trend-fill)" />
      <polyline points="${polyline}" fill="none" stroke="#2f80ed" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" />
      ${dots}
      <circle cx="${last.x}" cy="${last.y}" r="9" fill="#2f80ed" opacity=".16" />
      ${counts}
      ${labels}
    </svg>`;
}

function distributionMarkup(rows) {
  const max = Math.max(1, ...rows.map((row) => row.count));
  return rows.map((row) => `
    <div class="distribution-row">
      <span class="distribution-label">${escapeHtml(row.label)}</span>
      <div class="distribution-track"><i style="width:${Math.round((row.count / max) * 100)}%"></i></div>
      <b>${row.count}</b>
    </div>`).join("");
}

function sankeyMarkup(stages) {
  if (!stages.length || !stages[0].count) {
    return '<p class="insights-empty">还没有足够的申请数据，完成投递后会自动生成流向。</p>';
  }
  const stageColors = ["#3056d3", "#3187d8", "#3ca8c4", "#55a692", "#c58b56"];
  const positions = [28, 228, 428, 628, 828];
  const nodeWidth = 18;
  const nodeGap = 44;
  const centerY = 175;
  const scale = Math.min(18, 138 / Math.max(1, stages[0].count));
  const nodeHeight = (count) => count > 0 ? count * scale : 0;
  const nodes = [];
  const stageNodes = stages.map((stage, index) => {
    const height = nodeHeight(stage.count);
    const node = { key: stage.key, label: stage.label, count: stage.count, x: positions[index], y: centerY - height / 2, height, color: stageColors[index] };
    nodes.push(node);
    return node;
  });
  const lossNodes = stages.slice(1).map((stage, index) => {
    const previous = stages[index].count;
    const count = Math.max(0, previous - stage.count);
    const stageNode = stageNodes[index + 1];
    const node = { key: `loss-${stage.key}`, label: `未进入${stage.label}`, count, x: positions[index + 1], y: stageNode.y + stageNode.height + nodeGap, height: nodeHeight(count), color: "#cbd5e1", isLoss: true };
    nodes.push(node);
    return node;
  });
  const links = [];
  const addLink = (source, target, count, color) => {
    if (!count) return;
    const height = count * scale;
    const sourceOffset = source.outOffset || 0;
    const targetOffset = target.inOffset || 0;
    source.outOffset = sourceOffset + height;
    target.inOffset = targetOffset + height;
    const x1 = source.x + nodeWidth;
    const x2 = target.x;
    const y1 = source.y + sourceOffset;
    const y2 = target.y + targetOffset;
    const curve = x1 + (x2 - x1) * 0.5;
    links.push({
      count,
      color,
      path: `M ${x1} ${y1} C ${curve} ${y1}, ${curve} ${y2}, ${x2} ${y2} L ${x2} ${y2 + height} C ${curve} ${y2 + height}, ${curve} ${y1 + height}, ${x1} ${y1 + height} Z`
    });
  };
  stages.slice(0, -1).forEach((stage, index) => {
    const next = stages[index + 1];
    addLink(stageNodes[index], stageNodes[index + 1], next.count, stageColors[index]);
    addLink(stageNodes[index], lossNodes[index], Math.max(0, stage.count - next.count), "#cbd5e1");
  });
  const linkMarkup = links.map((link) => `<path class="sankey-link" d="${link.path}" fill="${link.color}" />`).join("");
  const nodeMarkup = nodes.filter((node) => !node.isLoss || node.count > 0).map((node) => `
    <g class="sankey-node-group">
      <rect class="sankey-node" x="${node.x}" y="${node.y}" width="${nodeWidth}" height="${node.height}" rx="4" fill="${node.color}" />
      <text class="sankey-node-label" x="${node.x + nodeWidth + 8}" y="${node.y - 7}">${escapeHtml(node.label)}</text>
      <text class="sankey-node-count" x="${node.x + nodeWidth + 8}" y="${node.y + 8}">${node.count}</text>
    </g>`).join("");
  return `
    <div class="sankey-scroll">
      <div class="sankey-canvas">
        <svg class="sankey-chart" viewBox="0 0 960 360" role="img" aria-label="求职申请桑基图">
          ${linkMarkup}
          ${nodeMarkup}
        </svg>
      </div>
    </div>`;
}

function renderInsights(list) {
  const data = computeInsights(list);
  bookmarkInsights.innerHTML = `
    <header class="insights-head">
      <div>
        <span class="section-kicker">申请数据</span>
        <h2 class="insights-title">${data.total} 个职位的进展概览</h2>
        <p class="insights-subtitle">已归档记录不计入转化统计，数据只来自本地投递记录。</p>
      </div>
    </header>
    <div class="insights-columns">
      <article class="insights-card">
        <h4>进展质量</h4>
        <div class="quality-grid">
          <div class="metric-cell tint-warm">
            <div class="metric-label">
              <span>无回应率</span>
              <details class="metric-help">
                <summary aria-label="查看无回应率说明">?</summary>
                <p>仅统计已结束但停留在「已投递」阶段的申请，占全部已投递申请的比例。</p>
              </details>
            </div>
            <strong>${data.ghostRate}%</strong>
          </div>
          <div class="metric-cell">
            <div class="metric-label"><span>回复率</span></div>
            <strong>${data.responseRate}%</strong>
          </div>
          <div class="metric-cell wide">
            <div class="metric-label"><span>平均等待</span></div>
            <strong>${data.averageWaitingDays} 天</strong>
          </div>
          <div class="metric-cell wide">
            <div class="metric-label"><span>最长等待申请</span></div>
            <strong>${data.longestWaitingDays} 天</strong>
          </div>
        </div>
      </article>
      <article class="insights-card">
        <h4>投递规模</h4>
        <div class="volume-highlight">
          <div class="metric-cell tint-green">
            <div class="metric-label"><span>全部申请</span></div>
            <strong>${data.total}</strong>
          </div>
          <div class="metric-cell">
            <div class="metric-label"><span>最活跃日期</span></div>
            <strong>${escapeHtml(data.mostActiveDay.label)}</strong>
            <small>${data.mostActiveDay.count ? `${data.mostActiveDay.count} 个申请` : ""}</small>
          </div>
        </div>
        <div class="rate-row">
          <span>近期投递频率</span>
          <div class="rate-values">
            <div class="rate-group"><strong>${data.applicationRate.daily}</strong><small>/ 天</small></div>
            <div class="rate-group"><strong>${data.applicationRate.weekly}</strong><small>/ 周</small></div>
            <div class="rate-group"><strong>${data.applicationRate.monthly}</strong><small>/ 月</small></div>
          </div>
        </div>
      </article>
      <article class="insights-card funnel-card">
        <h4>求职漏斗</h4>
        ${funnelMarkup(data)}
      </article>
    </div>
    <div class="analysis-grid">
      <section class="analysis-card">
        <div class="analysis-head">
          <div><h3>投递节奏</h3><p>最近四周新增申请数量。</p></div>
          <span class="analysis-value">本周 +${data.thisWeek}</span>
        </div>
        ${trendChartMarkup(data.weeklyTrend)}
      </section>
      <section class="analysis-card">
        <div class="analysis-head">
          <div><h3>阶段分布</h3><p>当前申请集中在哪些阶段。</p></div>
        </div>
        <div class="distribution-list">${distributionMarkup(data.stageDistribution)}</div>
      </section>
    </div>
    <section class="analysis-card flow-section">
      <div class="analysis-head">
        <div><h3>求职流向 · 桑基图</h3><p>按当前阶段累计数量展示推进与未进入下一阶段的申请。</p></div>
        <div class="flow-legend"><span><i class="legend-progress"></i>进入下一阶段</span><span><i class="legend-loss"></i>未进入下一阶段</span></div>
      </div>
      ${sankeyMarkup(data.flowStages)}
    </section>`;
}

async function saveBookmarkEdit(form) {
  const id = form.dataset.editForm;
  const bookmark = bookmarks.find((item) => item.id === id);
  if (!bookmark) {
    closeBookmarkEditor();
    renderBookmarks();
    return;
  }
  const fields = form.elements;
  const company = fields.company.value.trim();
  if (!company) {
    setBookmarkEditorMessage(form, "请填写公司名称。", true);
    fields.company.focus();
    return;
  }
  const same = findSameBookmark(bookmarks, { company });
  if (same && same.id !== id) {
    setBookmarkEditorMessage(form, `“${company}”已收藏过，公司名不能重复。`, true);
    return;
  }
  bookmarks = upsertBookmark(bookmarks, {
    ...bookmark,
    company,
    position: fields.position.value,
    location: fields.location.value,
    stage: fields.stage.value,
    phase: fields.phase.value,
    url: fields.url.value,
    note: fields.note.value
  });
  await saveBookmarks(bookmarks);
  closeBookmarkEditor();
  renderBookmarks();
  setBookmarkMessage(`已更新“${company}”的投递记录`);
}

async function handleCardAction(action, id) {
  const bookmark = bookmarks.find((item) => item.id === id);
  if (!bookmark) return;
  if (action === "open") {
    if (bookmark.url) window.open(bookmark.url, "_blank", "noopener");
    return;
  }
  if (action === "delete") {
    if (!window.confirm(`确定删除“${bookmark.company || "未命名公司"}”的投递记录吗？`)) return;
    bookmarks = removeStoredBookmark(bookmarks, id);
    await saveBookmarks(bookmarks);
    if (editingBookmarkId === id) closeBookmarkEditor();
    renderBookmarks();
    setBookmarkMessage(`已删除“${bookmark.company || "未命名公司"}”`);
    return;
  }
  const phaseMap = { end: "ended", archive: "archived", reactivate: "active" };
  if (!phaseMap[action]) return;
  bookmarks = upsertBookmark(bookmarks, { ...bookmark, phase: phaseMap[action] });
  await saveBookmarks(bookmarks);
  renderBookmarks();
  const notices = { end: `已结束“${bookmark.company}”的投递`, archive: `已归档“${bookmark.company}”`, reactivate: `“${bookmark.company}”已恢复为进行中` };
  setBookmarkMessage(notices[action] || "");
}

function openBookmarkEditor(id) {
  const bookmark = bookmarks.find((item) => item.id === id);
  if (!bookmark) return;
  editingBookmarkId = id;
  closeAllCardMenus();
  bookmarkEditDrawerTitle.textContent = "编辑投递记录";
  bookmarkEditDrawerSubtitle.textContent = bookmark.company || "未命名公司";
  bookmarkEditDrawerContent.innerHTML = editorFormMarkup(bookmark);
  bookmarkEditDrawer.hidden = false;
  document.body.classList.add("drawer-open");
  bookmarkEditDrawerContent.querySelector('input[name="company"]')?.focus();
}

function closeBookmarkEditor({ render = false } = {}) {
  if (!bookmarkEditDrawer || bookmarkEditDrawer.hidden) {
    editingBookmarkId = "";
    document.body.classList.remove("drawer-open");
    return;
  }
  editingBookmarkId = "";
  bookmarkEditDrawer.hidden = true;
  bookmarkEditDrawerContent.replaceChildren();
  document.body.classList.remove("drawer-open");
  if (render) renderBookmarks();
}

function clearDragState() {
  draggedBookmarkId = "";
  dragOverStage = "";
  bookmarkView.querySelectorAll("[data-drag-card].is-dragging").forEach((card) => card.classList.remove("is-dragging"));
  bookmarkView.querySelectorAll("[data-drop-stage].is-drag-over").forEach((column) => column.classList.remove("is-drag-over"));
}

async function moveBookmarkToStage(id, stage) {
  const bookmark = bookmarks.find((item) => item.id === id);
  const option = BOOKMARK_STAGE_OPTIONS.find((item) => item.value === stage);
  if (!bookmark || !option || bookmark.stage === stage) return;
  bookmarks = upsertBookmark(bookmarks, { ...bookmark, stage });
  await saveBookmarks(bookmarks);
  renderBookmarks();
  setBookmarkMessage(`已将“${bookmark.company || "未命名公司"}”移到“${option.label}”`);
}

async function saveBookmarkFromForm() {
  const values = {
    company: bookmarkCompany.value,
    position: bookmarkPosition.value,
    location: bookmarkLocation.value,
    stage: bookmarkStatus.value,
    url: bookmarkUrl.value,
    note: bookmarkNote.value
  };
  if (!values.company.trim()) {
    setModalMessage("请先填写公司名称。", true);
    bookmarkCompany.focus();
    return;
  }
  const same = findSameBookmark(bookmarks, values);
  if (same) {
    setModalMessage(`“${values.company.trim()}”已收藏过，可在看板卡片里直接编辑。`, true);
    return;
  }
  bookmarks = upsertBookmark(bookmarks, values);
  await saveBookmarks(bookmarks);
  bookmarkForm.reset();
  closeBookmarkModal();
  renderBookmarks();
  setBookmarkMessage(`已收藏“${values.company.trim()}”`);
}

function openBookmarkModal() {
  bookmarkModalTitle.textContent = "添加申请";
  bookmarkForm.reset();
  setModalMessage("");
  bookmarkModal.hidden = false;
  bookmarkCompany.focus();
}

function closeBookmarkModal() {
  bookmarkModal.hidden = true;
}

const bookmarkStageMarkup = BOOKMARK_STAGE_OPTIONS
  .map((option) => `<option value="${option.value}">${escapeHtml(option.label)}</option>`)
  .join("");
bookmarkStatus.innerHTML = BOOKMARK_STAGE_OPTIONS
  .map((option) => `<option value="${option.value}" ${option.value === "submitted" ? "selected" : ""}>${escapeHtml(option.label)}</option>`)
  .join("");
bookmarkFilter.innerHTML = `<option value="">全部状态</option>${bookmarkStageMarkup}`;
stagePickerMenu.innerHTML = BOOKMARK_STAGE_OPTIONS
  .map((option) => `<label><input type="checkbox" value="${option.value}" checked /><span>${escapeHtml(option.label)}</span></label>`)
  .join("");

function closeAllCardMenus() {
  bookmarkView.querySelectorAll(".card-menu").forEach((menu) => {
    menu.hidden = true;
  });
}

bookmarkView.addEventListener("submit", (event) => {
  event.preventDefault();
  const editForm = event.target.closest("[data-edit-form]");
  if (editForm) {
    void saveBookmarkEdit(editForm);
    return;
  }
  if (event.target === bookmarkForm) void saveBookmarkFromForm();
});

bookmarkView.addEventListener("click", (event) => {
  const moreButton = event.target.closest("[data-card-menu]");
  if (moreButton) {
    const menu = moreButton.parentElement.querySelector(".card-menu");
    const wasOpen = menu && !menu.hidden;
    closeAllCardMenus();
    if (menu && !wasOpen) menu.hidden = false;
    return;
  }
  const actionButton = event.target.closest("[data-card-action]");
  if (actionButton) {
    closeAllCardMenus();
    const card = actionButton.closest("[data-id]");
    if (card) void handleCardAction(actionButton.dataset.cardAction, card.dataset.id);
    return;
  }
  if (event.target.closest("[data-modal-close]")) {
    closeBookmarkModal();
    return;
  }
  if (event.target.closest("[data-edit-drawer-close]")) {
    closeBookmarkEditor();
    return;
  }
  if (event.target.closest("#bookmark-add")) {
    openBookmarkModal();
    return;
  }
  if (event.target.closest("#filter-clear")) {
    bookmarkSearch.value = "";
    bookmarkFilter.value = "";
    clearBookmarkDateRange();
    closeBookmarkDatePicker();
    return;
  }
  const phaseTab = event.target.closest("[data-phase-tab]");
  if (phaseTab) {
    bookmarkPhase = phaseTab.dataset.phaseTab;
    bookmarkView.querySelectorAll("[data-phase-tab]").forEach((tab) => tab.classList.toggle("active", tab === phaseTab));
    renderBookmarks();
    return;
  }
  const viewModeButton = event.target.closest("[data-viewmode]");
  if (viewModeButton) {
    bookmarkViewMode = viewModeButton.dataset.viewmode;
    bookmarkView.querySelectorAll("[data-viewmode]").forEach((button) => button.classList.toggle("active", button === viewModeButton));
    renderBookmarks();
    return;
  }
  const editButton = event.target.closest("[data-bookmark-edit]");
  if (editButton) {
    openBookmarkEditor(editButton.dataset.bookmarkEdit);
    return;
  }
  const card = event.target.closest("[data-drag-card]");
  if (card && !suppressCardClick && !event.target.closest("button, a, input, select, textarea")) {
    openBookmarkEditor(card.dataset.id);
    return;
  }
  closeAllCardMenus();
});

bookmarkView.addEventListener("dragstart", (event) => {
  const card = event.target.closest("[data-drag-card]");
  if (!card || bookmarkViewMode !== "board" || event.target.closest("button, a, input, select, textarea")) return;
  const bookmark = bookmarks.find((item) => item.id === card.dataset.id);
  if (!bookmark) return;
  suppressCardClick = true;
  draggedBookmarkId = bookmark.id;
  card.classList.add("is-dragging");
  event.dataTransfer.effectAllowed = "move";
  event.dataTransfer.setData("text/plain", bookmark.id);
});

bookmarkView.addEventListener("dragover", (event) => {
  const column = event.target.closest("[data-drop-stage]");
  if (!column || !draggedBookmarkId || bookmarkViewMode !== "board") return;
  event.preventDefault();
  event.dataTransfer.dropEffect = "move";
  const stage = column.dataset.dropStage;
  if (dragOverStage === stage) return;
  bookmarkView.querySelectorAll("[data-drop-stage].is-drag-over").forEach((item) => item.classList.remove("is-drag-over"));
  column.classList.add("is-drag-over");
  dragOverStage = stage;
});

bookmarkView.addEventListener("dragleave", (event) => {
  const column = event.target.closest("[data-drop-stage]");
  if (!column || column.contains(event.relatedTarget)) return;
  column.classList.remove("is-drag-over");
  if (dragOverStage === column.dataset.dropStage) dragOverStage = "";
});

bookmarkView.addEventListener("drop", (event) => {
  const column = event.target.closest("[data-drop-stage]");
  if (!column || !draggedBookmarkId || bookmarkViewMode !== "board") return;
  event.preventDefault();
  const id = draggedBookmarkId || event.dataTransfer.getData("text/plain");
  const stage = column.dataset.dropStage;
  clearDragState();
  window.setTimeout(() => { suppressCardClick = false; }, 0);
  void moveBookmarkToStage(id, stage);
});

bookmarkView.addEventListener("dragend", () => {
  clearDragState();
  window.setTimeout(() => { suppressCardClick = false; }, 0);
});

bookmarkDateRangePicker.addEventListener("click", (event) => {
  if (!event.target.closest("#bookmark-date-picker")) {
    openBookmarkDatePicker();
    return;
  }
  const navButton = event.target.closest("[data-calendar-nav]");
  if (navButton) {
    const side = navButton.dataset.calendarSide;
    const amount = navButton.dataset.calendarNav === "prev" ? -1 : 1;
    bookmarkCalendarMonths[side] = addCalendarMonths(bookmarkCalendarMonths[side], amount);
    renderDatePicker();
    return;
  }
  const dateButton = event.target.closest("[data-calendar-date]");
  if (dateButton && !dateButton.disabled) {
    selectBookmarkDate(dateButton.dataset.calendarSide, dateButton.dataset.calendarDate);
    return;
  }
  if (event.target.closest("#bookmark-date-picker-close") || event.target.closest("#bookmark-date-picker-done")) {
    closeBookmarkDatePicker();
    return;
  }
  if (event.target.closest("#bookmark-date-picker-clear")) clearBookmarkDateRange();
});

bookmarkView.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  if (!bookmarkDatePicker.hidden) {
    closeBookmarkDatePicker();
    return;
  }
  if (!bookmarkModal.hidden) {
    closeBookmarkModal();
    return;
  }
  if (!bookmarkEditDrawer.hidden) {
    closeBookmarkEditor();
    return;
  }
  closeAllCardMenus();
});

document.addEventListener("click", (event) => {
  if (!event.target.closest(".card-menu") && !event.target.closest("[data-card-menu]")) closeAllCardMenus();
  if (!bookmarkDateRangePicker.contains(event.target)) closeBookmarkDatePicker();
  document.querySelectorAll("details.stage-picker[open]").forEach((picker) => {
    if (!picker.contains(event.target)) picker.removeAttribute("open");
  });
});

bookmarkSearch.addEventListener("input", renderBookmarks);
bookmarkFilter.addEventListener("change", renderBookmarks);
stagePickerMenu.addEventListener("change", () => {
  const checked = [...stagePickerMenu.querySelectorAll("input:checked")].map((input) => input.value);
  bookmarkStageVisibility = checked.length === BOOKMARK_STAGE_OPTIONS.length ? null : new Set(checked);
  renderBookmarks();
});

async function boot() {
  const [storedProfile, storedAttachments, aiConfig, storedBookmarks] = await Promise.all([loadProfile(), loadAttachments(), loadAiConfig(), loadBookmarks()]);
  state = mergeStoredState(storedProfile);
  Object.keys(ATTACHMENT_DEFINITIONS).forEach((kind) => renderAttachment(kind, storedAttachments[kind]));
  bookmarks = storedBookmarks;
  storedAiAccessToken = aiConfig?.accessToken || "";
  aiEnabled.checked = Boolean(aiConfig?.enabled);
  const provider = aiConfig?.provider || (aiConfig ? "openai" : "aliyun");
  aiProvider.value = provider;
  aiModel.value = aiConfig?.model || (provider === "aliyun" ? "qwen-plus" : "gpt-5-mini");
  aiEndpoint.value = aiConfig?.endpoint || (provider === "aliyun" ? DEFAULT_ALIYUN_ENDPOINT : DEFAULT_PROXY_ENDPOINT);
  syncAiSettingsLabels();
  aiAccessToken.placeholder = storedAiAccessToken ? `${provider === "aliyun" ? "API Key" : "访问令牌"} 已保存；留空表示不修改` : aiAccessToken.placeholder;
  const serviceName = provider === "aliyun" ? (isLocalAiEndpoint(aiEndpoint.value) ? "阿里云（本地代理）" : "阿里云直连") : "OpenAI";
  aiSaveStatus.textContent = aiConfig?.enabled
    ? `已启用 · ${serviceName} · ${aiModel.value}`
    : "AI 当前未启用";
  renderNav();
  render();
  syncDateRangeDisplay();
  renderDatePicker();
  renderBookmarks();
  let savedView = "resume";
  try {
    savedView = localStorage.getItem(VIEW_STORAGE_KEY) || "resume";
  } catch {}
  const hashView = window.location.hash.replace(/^#/, "");
  showView(["bookmarks", "resume", "visualization", "about"].includes(hashView) ? hashView : savedView);
  saveStatus.textContent = "修改会自动保存";
}

boot();
