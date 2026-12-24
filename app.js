const {
  CUSTOM_RESUME_SECTION,
  isFieldVisibleInItem,
  MAJOR_CATEGORY_OPTIONS,
  OPTION_SETS,
  RESUME_EDITOR_SCHEMA,
  RESUME_SCHEMA,
  sortProfileRepeatableSections,
  sortRepeatableItems
} = globalThis.OfferResumeSchema;
const { UPDATE_LOG_STORAGE_KEY, getReleaseHistory, getReleaseHighlights, getUpdateLog } = globalThis.OfferUpdateLog;
const { ATTACHMENT_DEFINITIONS, isAllowedAttachmentFile, normalizeAttachments } = globalThis.OfferAttachmentSchema;
const { endpointToPermissionPattern, JEV_ENDPOINT } = globalThis.OfferAiPermissions;
const {
  ACTIVE_PROFILE_KEY,
  DEFAULT_RESUME_NAME,
  MAX_RESUMES,
  addResume,
  buildResumeExport,
  cleanResumeName,
  countFilledValues,
  duplicateResume,
  ensureLibrary,
  getActiveResume,
  getDefaultResume,
  importResume,
  loadResumeLibrary,
  normalizeLibrary,
  removeResume: removeStoredResume,
  renameResume,
  parseResumeExport,
  resumeExportFilename,
  saveResumeLibrary,
  selectResume,
  setDefaultResume,
  setResumeLock,
  updateResumeProfile
} = globalThis.OfferResumeLibrary;
const {
  STAGE_OPTIONS: BOOKMARK_STAGE_OPTIONS,
  PHASE_OPTIONS: BOOKMARK_PHASE_OPTIONS,
  COMPANY_TYPE_OPTIONS: BOOKMARK_COMPANY_TYPE_OPTIONS,
  APPLICATION_TYPE_OPTIONS: BOOKMARK_APPLICATION_TYPE_OPTIONS,
  STORAGE_KEY: BOOKMARKS_STORAGE_KEY,
  GROUPS_STORAGE_KEY: BOOKMARK_GROUPS_STORAGE_KEY,
  GROUP_COLOR_OPTIONS: BOOKMARK_GROUP_COLOR_OPTIONS,
  saveBookmarkBoardState,
  loadBookmarkGroups,
  saveBookmarkGroups,
  nameBookmarkGroup,
  reorderBookmarkGroups,
  groupBookmarks,
  computeInsights,
  daysSince,
  exportBookmarksCsv,
  filterBookmarks,
  findSameBookmark,
  bookmarkRounds,
  bookmarkRoundLabel,
  planBookmarkAddition,
  showBookmarkRoundNotice,
  undoBookmarkRound,
  loadBookmarks,
  removeBookmark: removeStoredBookmark,
  saveBookmarks,
  upsertBookmark
} = globalThis.OfferCompanyBookmarks;

const BOOKMARK_BOARD_STAGES = BOOKMARK_STAGE_OPTIONS.filter((option) => option.value !== "offer");

const form = document.querySelector("#resume-form");
const nav = document.querySelector("#section-nav");
const onlyMissing = document.querySelector("#only-missing");
const resumeProgress = document.querySelector("#resume-progress");
const resumeLibraryPanel = document.querySelector("#resume-library");
const saveButton = document.querySelector("#save-profile");
const saveStatus = document.querySelector("#save-status");
const resumeLibraryList = document.querySelector("#resume-library-list");
const resumeLibraryMessage = document.querySelector("#resume-library-message");
const resumeCreateButton = document.querySelector("#resume-create");
const resumeImportButton = document.querySelector("#resume-import");
const resumeImportInput = document.querySelector("#resume-import-input");
const resumeExportButton = document.querySelector("#resume-export");
const resumeModal = document.querySelector("#resume-modal");
const resumeModalTitle = document.querySelector("#resume-modal-title");
const resumeModalHint = document.querySelector("#resume-modal-hint");
const resumeModalSubmit = document.querySelector("#resume-modal-submit");
const resumeModalMessage = document.querySelector("#resume-modal-message");
const resumeNameForm = document.querySelector("#resume-name-form");
const resumeNameInput = document.querySelector("#resume-name-input");
const formLockedHint = document.querySelector("#form-locked-hint");
const formLockedTitle = document.querySelector("#form-locked-title");
const formLockedText = document.querySelector("#form-locked-text");
const lockDeniedMessage = document.querySelector("#lock-denied-message");
const lockHintAction = document.querySelector("#lock-hint-action");
const lockCatcher = document.querySelector("#resume-lock-catcher");
const backToTopButton = document.querySelector("#back-to-top");
const lockAlert = document.querySelector("#lock-alert");
const lockAlertText = document.querySelector("#lock-alert-text");
const lockAlertAction = document.querySelector(".lock-alert-action");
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
const aiEnabled = document.querySelector("#ai-enabled");
const aiAccessToken = document.querySelector("#ai-access-token");
const aiTestButton = document.querySelector("#test-ai-settings");
const aiSaveButton = document.querySelector("#save-ai-settings");
const aiSaveStatus = document.querySelector("#ai-save-status");
const bookmarkView = document.querySelector("#view-bookmarks");
const bookmarkBoard = document.querySelector("#bookmark-board");
const bookmarkBoardArea = document.querySelector("#bookmark-board-area");
const bookmarkOffers = document.querySelector("#bookmark-offers");
const bookmarkOfferCount = document.querySelector("#bookmark-offer-count");
const bookmarkStagePicker = document.querySelector("#stage-picker");
const bookmarkViewModes = document.querySelector(".tracker-viewmode");
const bookmarkCount = document.querySelector("#bookmark-count");
const bookmarkResult = document.querySelector("#bookmark-result");
const bookmarkMessage = document.querySelector("#bookmark-message");
const bookmarkGroupsView = document.querySelector("#view-bookmark-groups");
const bookmarkGroupsMessage = document.querySelector("#bookmark-groups-message");
const bookmarkGroupManagerList = document.querySelector("#bookmark-group-manager-list");
const bookmarkGroupSearch = document.querySelector("#bookmark-group-search");
const bookmarkGroupRecords = document.querySelector("#bookmark-group-records");
const bookmarkGroupingHint = document.querySelector("#bookmark-grouping-hint");
const bookmarkSearch = document.querySelector("#bookmark-search");
const bookmarkToolsToggle = document.querySelector("#bookmark-tools-toggle");
const bookmarkFilterToggle = document.querySelector("#bookmark-filter-toggle");
const bookmarkFilterPanel = document.querySelector("#tracker-filters");
const bookmarkFilterCount = document.querySelector("#bookmark-filter-count");
const bookmarkActiveFilters = document.querySelector("#bookmark-active-filters");
const bookmarkFilterChips = document.querySelector("#bookmark-filter-chips");
const bookmarkRevealStages = document.querySelector("#bookmark-reveal-stages");
const bookmarkFrom = document.querySelector("#bookmark-from");
const bookmarkTo = document.querySelector("#bookmark-to");
const bookmarkDateRangePicker = document.querySelector("#bookmark-date-range");
const bookmarkFromDisplay = document.querySelector("#bookmark-from-display");
const bookmarkToDisplay = document.querySelector("#bookmark-to-display");
const bookmarkDatePicker = document.querySelector("#bookmark-date-picker");
const bookmarkDatePickerHint = document.querySelector("#bookmark-date-picker-hint");
const bookmarkFilter = document.querySelector("#bookmark-filter");
const bookmarkModal = document.querySelector("#bookmark-modal");
const bookmarkModalTitle = document.querySelector("#bookmark-modal-title");
const bookmarkRoundChoice = document.querySelector("#bookmark-round-choice");
const bookmarkRoundNotice = document.querySelector("#bookmark-round-notice");
const bookmarkForm = document.querySelector("#bookmark-form");
bookmarkForm.addEventListener("input", () => { bookmarkRoundChoice.hidden = true; });
const bookmarkEditDrawer = document.querySelector("#bookmark-edit-drawer");
const bookmarkEditDrawerPanel = bookmarkEditDrawer.querySelector(".tracker-drawer-panel");
const bookmarkEditDrawerAvatar = document.querySelector("#bookmark-edit-drawer-avatar");
const bookmarkEditDrawerSummary = document.querySelector("#bookmark-edit-drawer-summary");
const bookmarkEditDrawerContent = document.querySelector("#bookmark-edit-drawer-content");
const bookmarkCompany = document.querySelector("#bookmark-company");
const bookmarkPosition = document.querySelector("#bookmark-position");
const bookmarkLocation = document.querySelector("#bookmark-location");
const bookmarkStatus = document.querySelector("#bookmark-status");
const bookmarkCompanyType = document.querySelector("#bookmark-company-type");
const bookmarkApplicationType = document.querySelector("#bookmark-application-type");
const bookmarkUrl = document.querySelector("#bookmark-url");
const bookmarkNote = document.querySelector("#bookmark-note");
globalThis.OfferBookmarkNotes.mount(bookmarkNote);
const bookmarkCompanyTypeFilter = document.querySelector("#bookmark-company-type-filter");
const bookmarkApplicationTypeFilter = document.querySelector("#bookmark-application-type-filter");
const bookmarkFilterFields = {
  query: ["搜索", bookmarkSearch],
  stage: ["阶段", bookmarkFilter],
  companyType: ["企业", bookmarkCompanyTypeFilter],
  applicationType: ["投递", bookmarkApplicationTypeFilter],
  from: ["开始", bookmarkFrom],
  to: ["截止", bookmarkTo]
};
const stageVisibleCount = document.querySelector("#stage-visible-count");
const stagePickerMenu = document.querySelector("#stage-picker-menu");
const bookmarkInsights = document.querySelector("#bookmark-insights");
const viewTabs = document.querySelectorAll("[data-view-tab]");
const viewResume = document.querySelector("#view-resume");
const viewBookmarks = document.querySelector("#view-bookmarks");
const viewVisualization = document.querySelector("#view-visualization");
const viewWorkbench = document.querySelector("#view-workbench");
const viewUpdates = document.querySelector("#view-updates");
const releaseHighlightList = document.querySelector("#release-highlight-list");
const releaseHistoryList = document.querySelector("#release-history-list");
const releaseCurrentVersion = document.querySelector("#release-current-version");
const viewAbout = document.querySelector("#view-about");
const pageTitle = document.querySelector("#page-title");
const pageEyebrow = document.querySelector("#page-eyebrow");
const extensionVersion = globalThis.chrome?.runtime?.getManifest?.()?.version;
const scopeBadge = document.querySelector(".scope-badge");
const workMailboxButton = document.querySelector("#work-mailbox");
const workMailboxSettingsButton = document.querySelector("#work-mailbox-settings");
const workMailboxDialog = document.querySelector("#work-mailbox-dialog");
const workMailboxForm = document.querySelector("#work-mailbox-form");
const workMailboxEmail = document.querySelector("#work-mailbox-email");
const workMailboxUrl = document.querySelector("#work-mailbox-url");
const workMailboxMessage = document.querySelector("#work-mailbox-message");
const workMailboxSaveButton = document.querySelector("#work-mailbox-save");
const updateLogModal = document.querySelector("#update-log-modal");
const updateLogVersion = document.querySelector("#update-log-version");
const updateLogDate = document.querySelector("#update-log-date");
const updateLogTitle = document.querySelector("#update-log-title");
const updateLogSummary = document.querySelector("#update-log-summary");
const updateLogList = document.querySelector("#update-log-list");
let storedAiAccessToken = "";
let saveTimer;
let saveStatusResetTimer;
let bookmarks = [];
let bookmarkGroups = [];
let bookmarkGroupSaveQueue = Promise.resolve(true);
let bookmarkGroupsSaving = false;
let editingBookmarkId = "";
let bookmarkEditorReturnFocus = null;
let bookmarkPhase = "active";
let bookmarkStageVisibility = null;
let bookmarkViewMode = "follow";
let followReturn = null;
const expandedFollowStages = new Set();
const waitingOption = document.querySelector("#bookmark-waiting-option");
const waitingBuckets = document.querySelector("#bookmark-waiting");
const trackerReturn = document.querySelector("#tracker-return");
let bookmarkCalendar = { start: null, end: null };
let draggedBookmarkId = "";
let dragOverTarget = null;
let suppressCardClick = false;
let draggedGroupRecordId = "";
let draggedBookmarkGroupId = "";
let renamingBookmarkGroupId = "";
let suppressGroupCardClick = false;
let groupDragTarget = null;
const directorySearch = document.querySelector("#group-directory-search");
const currentGroupPanel = document.querySelector("#group-current");
const groupSelection = new Set();
let groupScope = null;
let groupResults = [];
let groupScrollFrame = 0;
let groupScrollSpeed = 0;
let recentGroupIds = [];
let moveTargets = [];
let trackerUndo = [];
const moveDialog = document.querySelector("#group-move-dialog");
const moveSearch = document.querySelector("#group-move-search");
const moveOptions = document.querySelector("#group-move-options");
let resumeLibrary = normalizeLibrary(null);
let activeResumeId = "";
let resumeModalMode = "create";
let resumeModalTargetId = "";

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
    const startSelected = Boolean(value.startDate);
    const endSelected = present || Boolean(value.endDate);
    // 起止日期改用两个「触发按钮 + 共享双月历弹层」，不再各自弹出原生日期控件；
    // 按钮只负责显示和定位目标字段，真正的取值写入由简历日期弹层完成。
    const trigger = (subfield, selected) => `type="button" class="date-range-value${selected ? " has-value" : ""}" data-resume-date-trigger data-section="${section.id}" data-index="${itemIndex}" data-field="${field.id}" data-subfield="${subfield}"`;
    return `
      <div class="date-range" id="${path}" data-section="${section.id}" data-index="${itemIndex}" data-field="${field.id}">
        <button ${trigger("startDate", startSelected)} aria-label="选择开始日期">${escapeHtml(value.startDate ? String(value.startDate) : "开始日期")}</button>
        <span>至</span>
        <div class="date-end">
          <button ${trigger("endDate", endSelected)} aria-label="选择结束日期" ${present ? "disabled" : ""}>${escapeHtml(present ? "至今" : value.endDate ? String(value.endDate) : "结束日期")}</button>
          <label class="present-toggle"><input type="checkbox" data-section="${section.id}" data-index="${itemIndex}" data-field="${field.id}" data-subfield="endDatePresent" ${present ? "checked" : ""} /><span>至今</span></label>
        </div>
      </div>`;
  }

  if (field.type === "date") {
    // 单个日期也走弹层选择，和起止日期保持同一种交互（同一套年/月导航）。
    return `<button type="button" class="date-single-trigger${value ? " has-value" : ""}" ${common} data-resume-day-trigger aria-label="选择${escapeHtml(field.label)}">${escapeHtml(value ? String(value) : field.placeholder)}</button>`;
  }

  if (field.type === "textarea") {
    return `<textarea ${common} data-character-count placeholder="${escapeHtml(field.placeholder)}" rows="4">${escapeHtml(value)}</textarea>`;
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

  const htmlType = field.type === "number" ? "number" : field.inputMode === "email" ? "email" : field.inputMode === "url" ? "url" : "text";
  const inputMode = field.inputMode ? `inputmode="${field.inputMode}"` : "";
  const min = field.min !== undefined ? `min="${field.min}"` : "";
  return `<input ${common} type="${htmlType}" value="${escapeHtml(value)}" placeholder="${escapeHtml(field.placeholder)}" ${inputMode} ${min} />`;
}

function renderFieldLabel(section, field, itemIndex) {
  const label = field.type === "radio"
    ? `<span class="field-label">${escapeHtml(field.label)}</span>`
    : `<label for="${section.id}.${itemIndex}.${field.id}">${escapeHtml(field.label)}</label>`;
  if (field.type !== "textarea") return label;
  return `<div class="field-label-row">${label}<span class="textarea-count" data-character-count-display>0 字</span></div>`;
}

function renderItem(section, item, itemIndex, displayIndex = itemIndex) {
  const fields = section.fields.filter((field) => isFieldVisibleInItem(section, field, item)).map((field) => `
    <div class="field ${field.fullWidth ? "field-full" : ""}">
      ${renderFieldLabel(section, field, itemIndex)}
      ${renderControl(section, field, item, itemIndex)}
    </div>`).join("");

  const removeButton = section.repeatable && state[section.id].length > 1
    ? `<button class="remove-button" type="button" data-action="remove" data-section="${section.id}" data-index="${itemIndex}">删除本条</button>`
    : "";

  return `
    <article class="experience-item" data-resume-item-index="${itemIndex}">
      ${section.repeatable ? `<div class="item-heading"><span>${String(displayIndex + 1).padStart(2, "0")}</span><strong class="record-context"></strong>${removeButton}</div>` : ""}
      <div class="field-grid">${fields}</div>
    </article>`;
}

function renderCustomItem(section, item, itemIndex) {
  const fields = section.fields.map((field) => `
    <div class="field ${field.fullWidth ? "field-full" : ""}">
      ${renderFieldLabel(section, field, itemIndex)}
      ${renderControl(section, field, item, itemIndex)}
    </div>`).join("");
  const removeButton = state[section.id].length > 1
    ? `<button class="remove-button" type="button" data-action="remove" data-section="${section.id}" data-index="${itemIndex}">删除本条</button>`
    : "";

  return `
    <article class="custom-item" data-resume-item-index="${itemIndex}">
      <div class="item-heading"><span>${String(itemIndex + 1).padStart(2, "0")}</span><strong class="record-context"></strong>${removeButton}</div>
      <div class="field-grid">${fields}</div>
    </article>`;
}

function renderCustomSection(section) {
  const items = Array.isArray(state[section.id]) ? state[section.id] : [];
  const itemMarkup = items.map((item, index) => renderCustomItem(section, item, index)).join("");
  return `
    <section class="form-section custom-section" id="section-${section.id}">
      <div class="section-heading">
        <h2>${escapeHtml(section.title)}</h2>
        <span class="field-count"></span>
      </div>
      <p class="custom-description">可自由添加小标题和内容，仅保存在本地；不会自动填写，但可在招聘网页浮窗的“手动填写”中复制或双击使用。</p>
      ${itemMarkup}
      <button class="save-button add-button" type="button" data-action="add" data-section="${section.id}"><span>＋</span>添加一项</button>
    </section>`;
}

function renderSection(section) {
  if (section.customRows) return renderCustomSection(section);
  const rawItems = section.repeatable ? state[section.id] : [state[section.id]];
  const items = section.repeatable ? sortRepeatableItems(section, rawItems) : rawItems;
  const itemMarkup = items.map((item, displayIndex) => renderItem(
    section,
    item,
    section.repeatable ? rawItems.indexOf(item) : displayIndex,
    displayIndex
  )).join("");
  const addText = items.length ? section.continueLabel ?? section.addLabel : section.addLabel;
  const addButton = section.repeatable
    ? `<button class="save-button add-button" type="button" data-action="add" data-section="${section.id}"><span>＋</span>${escapeHtml(addText)}</button>`
    : "";

  return `
    <section class="form-section" id="section-${section.id}">
      <div class="section-heading">
        <h2>${escapeHtml(section.title)}</h2>
        <span class="field-count"></span>
      </div>
      ${itemMarkup}
      ${addButton}
    </section>`;
}

function render() {
  // 表单会整体重建，先收起挂在字段里的日期弹层，避免留下指向旧节点的引用。
  closeResumeDatePickers();
  form.innerHTML = RESUME_EDITOR_SCHEMA.map(renderSection).join("");
  syncTextareaCounts();
  // 在上锁禁用整个表单前统计，只有依赖项本身未就绪时才不计入。
  refreshResumeProgress();
  applyLockState();
}

function updateTextareaCount(textarea) {
  const counter = textarea.closest(".field")?.querySelector("[data-character-count-display]");
  if (!counter) return;
  counter.textContent = `${Array.from(textarea.value).length} 字`;
}

function syncTextareaCounts() {
  form.querySelectorAll("textarea[data-character-count]").forEach(updateTextareaCount);
}

function renderNav() {
  nav.innerHTML = RESUME_EDITOR_SCHEMA.map(section =>
    `<a href="#section-${section.id}"><span>${escapeHtml(section.title)}</span><small></small></a>`
  ).join("");
}

// 只检查真实渲染的控件。单选组和一段起止日期均算一个字段。
function resumeFieldState(field) {
  const control = field.querySelector("[data-field]");
  if (control.matches(".date-range")) {
    return field.querySelector(".date-range-value:not(.has-value)") ? "missing" : "filled";
  }
  if (control.matches("[data-resume-day-trigger]")) return control.classList.contains("has-value") ? "filled" : "missing";
  if (control.type === "radio") return field.querySelector("input:checked") ? "filled" : "missing";
  if (control.disabled) return "inactive";
  return control.value.trim() ? "filled" : "missing";
}

let pendingFilledField = null;
function refreshResumeProgress(control) {
  const changed = control?.closest(".field");
  if (changed) {
    if (!form.contains(changed)) return; // 学历和“至今”已重绘过整个表单。
    const next = resumeFieldState(changed);
    if (changed.dataset.fill === next) return;
    changed.dataset.fill = next;
    // 保留刚刚填好的输入框，避免输入第一个字或点击日历时控件突然消失。
    pendingFilledField = onlyMissing.checked && next === "filled" ? changed : null;
  } else {
    pendingFilledField = null;
    for (const field of form.querySelectorAll(".field")) field.dataset.fill = resumeFieldState(field);
  }
  updateResumeFilter();
}

function updateResumeFilter() {
  const filter = onlyMissing.checked;
  let filled = 0, total = 0;
  for (const section of form.querySelectorAll(".form-section")) {
    let count = 0, done = 0;
    for (const field of section.querySelectorAll(".field")) {
      const state = field.dataset.fill;
      if (state !== "inactive") count++;
      if (state === "filled") done++;
      const hide = filter && state !== "missing" && field !== pendingFilledField;
      if (field.hidden !== hide) field.hidden = hide;
    }
    filled += done;
    total += count;
    const link = nav.querySelector(`[href="#${section.id}"]`);
    const records = section.querySelectorAll("[data-resume-item-index]");
    const repeat = Boolean(section.querySelector("[data-action=add]"));
    for (const item of records) {
      item.hidden = filter && !item.querySelector(".field:not([hidden])");
      if (repeat && !item.hidden) {
        // 直接取本条中的名称，教育经历按日期重排后仍与原条目对应。
        const name = item.querySelector('input[type="text"]');
        item.querySelector(".record-context").textContent = name?.closest(".field").hidden ? name.value.trim() : "";
      }
    }
    section.hidden = link.hidden = filter && !section.querySelector(".field:not([hidden])");
    const summary = count ? `已填 ${done} / ${count}` : "暂无记录";
    section.querySelector(".field-count").textContent = (repeat && records.length ? `${records.length} 条 · ` : "") + summary;
    link.title = summary;
    link.classList.toggle("complete", count > 0 && count === done);
    link.querySelector("small").textContent = filter ? `未填 ${count - done}` : count ? `${done}/${count}` : "暂无";
  }
  resumeProgress.max = total || 1;
  resumeProgress.value = filled;
  document.querySelector("#resume-progress-text").textContent = `已填 ${filled}/${total}`;
  document.querySelector("#missing-count").textContent = total - filled;
  document.querySelector("#resume-complete").hidden = !filter || filled < total || Boolean(pendingFilledField);
  requestDirectoryUpdate();
}

onlyMissing.addEventListener("change", () => {
  closeResumeDatePickers();
  pendingFilledField = null;
  updateResumeFilter();
});

// 等这次点击或键盘操作完成再收起上一项，避免在按下鼠标时移动下一个目标。
function finishFilteredField() {
  if (!pendingFilledField || pendingFilledField.matches(":focus-within, .is-open, :has(.is-open)")) return;
  pendingFilledField = null;
  updateResumeFilter();
}
document.addEventListener("keyup", finishFilteredField);

let directoryFrame = 0;
function requestDirectoryUpdate() {
  if (directoryFrame || viewResume.hidden) return;
  directoryFrame = requestAnimationFrame(() => {
    directoryFrame = 0;
    if (viewResume.hidden) return;
    const sections = [...form.querySelectorAll(".form-section:not([hidden])")];
    const top = document.querySelector(".topbar").getBoundingClientRect().bottom + 52;
    const atEnd = window.scrollY > 0 && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
    const current = atEnd ? sections.at(-1) : sections.findLast(section => section.getBoundingClientRect().top <= top) || sections[0];
    const previous = nav.querySelector("[aria-current]");
    const next = current && nav.querySelector(`[href="#${current.id}"]`);
    if (next === previous) return;
    previous?.removeAttribute("aria-current");
    if (!next) return;
    next.setAttribute("aria-current", "location");
    const list = nav.getBoundingClientRect(), row = next.getBoundingClientRect();
    if (row.top < list.top) nav.scrollTop += row.top - list.top;
    if (row.bottom > list.bottom) nav.scrollTop += row.bottom - list.bottom;
    if (row.left < list.left) nav.scrollLeft += row.left - list.left;
    if (row.right > list.right) nav.scrollLeft += row.right - list.right;
  });
}
window.addEventListener("scroll", requestDirectoryUpdate, { passive: true });
new ResizeObserver(requestDirectoryUpdate).observe(viewResume);

const VIEW_META = {
  resume: { title: "OfferRich", eyebrow: "RESUME PROFILE" },
  bookmarks: { title: "OfferRich", eyebrow: "APPLICATION TRACKER" },
  groups: { title: "OfferRich", eyebrow: "APPLICATION GROUPS" },
  visualization: { title: "OfferRich", eyebrow: "OFFER VISUALIZATION" },
  workbench: { title: "OfferRich", eyebrow: "LOCAL WORKSPACE" },
  updates: { title: "OfferRich", eyebrow: "RELEASE NOTES" },
  about: { title: "OfferRich", eyebrow: "ABOUT OFFERRICH" }
};
const VIEW_STORAGE_KEY = "offerOptionsView";
let viewDataReady = false;
let resumeViewReady = false;
let bookmarkViewReady = false;

function prepareView(current) {
  // 首次读取完成前的切页只切换外壳；boot 完成后再使用已加载的数据渲染。
  if (!viewDataReady) return;
  if (current === "resume" && !resumeViewReady) {
    renderNav();
    render();
    renderResumeLibrary();
    resumeViewReady = true;
  }
  if (current === "bookmarks" && !bookmarkViewReady) {
    syncDateRangeDisplay();
    renderDatePicker();
    bookmarkViewReady = true;
  }
}

function showView(view) {
  cancelBookmarkPhaseTransition();
  const current = ["bookmarks", "groups", "visualization", "workbench", "updates", "about"].includes(view) ? view : "resume";
  const meta = VIEW_META[current];
  document.body.classList.toggle("about-view-active", current === "about");
  document.body.classList.toggle("resume-view-active", current === "resume");
  document.body.classList.toggle("offer-page-active", current === "bookmarks" && bookmarkPhase === "offer");
  viewTabs.forEach((tab) => {
    const active = tab.dataset.viewTab === (current === "groups" ? "bookmarks" : current);
    tab.classList.toggle("active", active);
    if (active) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  });
  viewResume.hidden = current !== "resume";
  viewBookmarks.hidden = current !== "bookmarks";
  bookmarkGroupsView.hidden = current !== "groups";
  viewVisualization.hidden = current !== "visualization";
  viewWorkbench.hidden = current !== "workbench";
  viewUpdates.hidden = current !== "updates";
  viewAbout.hidden = current !== "about";
  pageTitle.textContent = meta.title;
  pageEyebrow.textContent = meta.eyebrow;
  if (current !== "bookmarks") {
    bookmarkStagePicker.open = false;
    closeBookmarkDatePicker();
    closeBookmarkEditor();
  }
  if (current !== "resume") {
    closeResumeModal();
    closeResumeDatePickers();
  }
  saveStatus.hidden = current !== "resume";
  saveButton.hidden = current !== "resume";
  scopeBadge.hidden = current !== "resume";
  workMailboxButton.hidden = current !== "bookmarks" && current !== "groups";
  workMailboxSettingsButton.hidden = workMailboxButton.hidden;
  if (workMailboxButton.hidden && workMailboxDialog.open) workMailboxDialog.close();
  try {
    localStorage.setItem(VIEW_STORAGE_KEY, current);
  } catch {}
  if (current === "groups" || Object.hasOwn(VIEW_META, window.location.hash.replace(/^#/, ""))) {
    window.history.replaceState(null, "", `#${current}`);
  }
  prepareView(current);
  if (!viewDataReady) return;
  if (current === "bookmarks") renderBookmarks();
  if (current === "groups") renderBookmarkGroupManager();
  if (current === "visualization") renderInsights(bookmarks);
  if (current === "updates") renderReleaseHistory();
}

function releaseHistoryMarkup(logs, installedVersion) {
  return logs.map(log => `<article class="release-entry${log.version === installedVersion ? " is-current" : ""}" tabindex="-1" aria-labelledby="release-${escapeHtml(log.version)}">
    <div class="release-version-column"><span class="release-version">v${escapeHtml(log.version)}</span><time datetime="${escapeHtml(log.date)}">${escapeHtml(log.date)}</time>${log.version === installedVersion ? '<span class="release-current-badge">当前版本</span>' : ''}</div>
    <div class="release-content"><h3 id="release-${escapeHtml(log.version)}">${escapeHtml(log.title)}</h3><p>${escapeHtml(log.summary)}</p><ul>${log.items.map(item => `<li>${escapeHtml(item)}</li>`).join("")}</ul></div>
  </article>`).join("");
}

// 只允许扩展随包提供的标识。平台名始终以文字显示，图标无需重复朗读。
const releaseLogos = {
  dayee: "assets/platform-logos/dayee.png",
  guopin: "assets/platform-logos/guopin.png",
  beisen: "assets/platform-logos/beisen.png",
  zhaopin: "assets/platform-logos/zhaopin.png",
  yingjiesheng: "assets/platform-logos/yingjiesheng.png",
  "51job": "assets/platform-logos/51job.png",
  feishu: "assets/platform-logos/feishu.png"
};

function releaseLogoMarkup(logo) {
  if (logo === "friends") return `<span class="release-logo release-friends" aria-hidden="true">
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
      <circle cx="9" cy="8" r="3.5"/><path d="M2.5 20v-1A5 5 0 0 1 7.5 14h3a5 5 0 0 1 5 5v1M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.5a5 5 0 0 1 3.5 4.8v.7"/>
    </svg>
  </span>`;
  if (!Object.hasOwn(releaseLogos, logo)) return "";
  return `<span class="release-logo"><img src="${releaseLogos[logo]}" alt="" width="32" height="32"></span>`;
}

function releasePlatformMarkup({ name, logo, version }) {
  const brand = `${releaseLogoMarkup(logo)}<span>${escapeHtml(name)}</span>`;
  if (!version) return `<li>${brand}</li>`;
  const label = `查看${escapeHtml(name)}的 v${escapeHtml(version)} 更新记录`;
  return `<li><button type="button" class="release-platform-jump" data-release-version="${escapeHtml(version)}"
    title="${label}" aria-label="${label}">${brand}</button></li>`;
}

function releaseHighlightsMarkup(highlights) {
  return highlights.map(({ title, status, description, version, logo, platforms }) => `
    <li class="release-highlight${platforms?.length ? " has-platforms" : ""}">
      <div class="release-highlight-head">
        ${releaseLogoMarkup(logo)}
        <div class="release-highlight-title">
          <h4>${escapeHtml(title)}</h4>
          <span data-status="${escapeHtml(status)}">${escapeHtml(status)}</span>
        </div>
        ${version ? `<button type="button" class="release-jump" data-release-version="${escapeHtml(version)}"
          aria-label="查看${escapeHtml(title)}的 v${escapeHtml(version)} 更新记录">v${escapeHtml(version)} <span aria-hidden="true">↓</span></button>` : ""}
      </div>
      ${platforms?.length ? `<ul class="release-platforms">${platforms.map(releasePlatformMarkup).join("")}</ul>` : ""}
      ${description ? `<p>${escapeHtml(description)}</p>` : ""}
    </li>`).join("");
}

function renderReleaseHistory() {
  if (releaseHistoryList.firstElementChild) return;
  releaseCurrentVersion.textContent = extensionVersion ? `当前安装 v${extensionVersion}` : "版本历史";
  releaseHighlightList.innerHTML = releaseHighlightsMarkup(getReleaseHighlights());
  releaseHistoryList.innerHTML = releaseHistoryMarkup(getReleaseHistory(), extensionVersion);
}

function openReleaseHighlights() {
  showView("updates");
  document.querySelector("#release-highlights-title").focus({ preventScroll: true });
  window.scrollTo({ top: 0, behavior: "instant" });
}

// 页内定位不改写 #updates，保留切页和刷新时的视图选择。
function jumpToRelease(event) {
  const button = event.target.closest("[data-release-version]");
  if (!button) return;
  const version = button.dataset.releaseVersion;
  const entry = version ? document.getElementById(`release-${version}`)?.closest(".release-entry") : releaseHistoryList.firstElementChild;
  if (!entry) return;
  entry.focus({ preventScroll: true });
  entry.scrollIntoView({ block: "start", behavior: "instant" });
}

const WORK_MAILBOX_STORAGE_KEY = "offerWorkMailbox";
const WORK_MAILBOX_URLS = Object.freeze({
  "qq.com": "https://mail.qq.com/",
  "foxmail.com": "https://mail.qq.com/",
  "163.com": "https://mail.163.com/",
  "126.com": "https://mail.126.com/",
  "yeah.net": "https://mail.yeah.net/",
  "gmail.com": "https://mail.google.com/mail/",
  "googlemail.com": "https://mail.google.com/mail/",
  "outlook.com": "https://outlook.live.com/mail/",
  "hotmail.com": "https://outlook.live.com/mail/",
  "live.com": "https://outlook.live.com/mail/",
  "msn.com": "https://outlook.live.com/mail/",
  "icloud.com": "https://www.icloud.com/mail/",
  "me.com": "https://www.icloud.com/mail/",
  "mac.com": "https://www.icloud.com/mail/"
});

function workMailboxDomain(email) {
  const match = String(email ?? "").trim().match(/^[^\s@]+@([a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,})$/i);
  return match && !match[1].includes("..") ? match[1].toLowerCase() : "";
}

function normalizeWorkMailboxUrl(value) {
  try {
    const url = new URL(String(value ?? "").trim());
    return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password ? url.href : "";
  } catch { return ""; }
}

function workMailboxConfig(value) {
  const email = String(value?.email ?? "").trim();
  const domain = workMailboxDomain(email);
  const customUrl = String(value?.url ?? "").trim();
  const url = customUrl ? normalizeWorkMailboxUrl(customUrl)
    : Object.hasOwn(WORK_MAILBOX_URLS, domain) ? WORK_MAILBOX_URLS[domain] : "";
  return { email, url: domain ? url : "" };
}

function loadWorkMailboxSettings() {
  if (globalThis.chrome?.storage?.local) {
    return new Promise((resolve, reject) => chrome.storage.local.get(WORK_MAILBOX_STORAGE_KEY, (result) => {
      const error = chrome.runtime.lastError;
      error ? reject(new Error(error.message)) : resolve(result?.[WORK_MAILBOX_STORAGE_KEY] ?? {});
    }));
  }
  try { return Promise.resolve(JSON.parse(localStorage.getItem(WORK_MAILBOX_STORAGE_KEY) || "{}")); }
  catch { return Promise.resolve({}); }
}

function saveWorkMailboxSettings(config) {
  if (globalThis.chrome?.storage?.local) {
    return new Promise((resolve, reject) => chrome.storage.local.set({ [WORK_MAILBOX_STORAGE_KEY]: config }, () => {
      const error = chrome.runtime.lastError;
      error ? reject(new Error(error.message)) : resolve();
    }));
  }
  return Promise.resolve().then(() => localStorage.setItem(WORK_MAILBOX_STORAGE_KEY, JSON.stringify(config)));
}

function showWorkMailboxSettings(config) {
  workMailboxEmail.value = String(config?.email ?? "");
  workMailboxUrl.value = String(config?.url ?? "");
  workMailboxMessage.textContent = "";
  workMailboxMessage.classList.remove("error");
  workMailboxDialog.showModal();
  workMailboxEmail.focus();
}

async function createWorkMailboxTab(url) {
  if (globalThis.chrome?.tabs?.create) {
    await new Promise((resolve, reject) => chrome.tabs.create({ url }, () => {
      const error = chrome.runtime.lastError;
      error ? reject(new Error(error.message)) : resolve();
    }));
  } else {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}

async function openWorkMailbox({ settings = false } = {}) {
  workMailboxButton.disabled = true;
  workMailboxSettingsButton.disabled = true;
  try {
    const stored = await loadWorkMailboxSettings();
    const config = workMailboxConfig(stored);
    if (workMailboxButton.hidden) return;
    if (settings || !config.url) {
      const trigger = settings ? workMailboxSettingsButton : workMailboxButton;
      trigger.disabled = false;
      trigger.focus?.({ preventScroll: true });
      showWorkMailboxSettings(stored);
    } else await createWorkMailboxTab(config.url);
  } catch (error) {
    setBookmarkMessage(`邮箱打开失败：${error.message || "请重试"}`, true);
  } finally {
    workMailboxButton.disabled = false;
    workMailboxSettingsButton.disabled = false;
  }
}

async function submitWorkMailboxSettings() {
  if (workMailboxSaveButton.disabled) return;
  workMailboxMessage.classList.add("error");
  const stored = { email: workMailboxEmail.value.trim(), url: workMailboxUrl.value.trim() };
  if (!workMailboxDomain(stored.email)) {
    workMailboxMessage.textContent = "请填写有效的工作邮箱地址。";
    workMailboxEmail.focus();
    return;
  }
  const config = workMailboxConfig(stored);
  if (!config.url) {
    workMailboxMessage.textContent = stored.url ? "请填写有效的http://或https://网页邮箱链接。" : "该邮箱需要填写对应的网页邮箱链接。";
    workMailboxUrl.focus();
    return;
  }
  workMailboxSaveButton.disabled = true;
  try {
    await saveWorkMailboxSettings(stored);
    workMailboxDialog.close();
    await createWorkMailboxTab(config.url);
  } catch (error) {
    const message = `工作邮箱保存或打开失败：${error.message || "请重试"}`;
    if (workMailboxDialog.open) workMailboxMessage.textContent = message;
    else setBookmarkMessage(message, true);
  } finally { workMailboxSaveButton.disabled = false; }
}

workMailboxButton.addEventListener("click", () => void openWorkMailbox());
workMailboxSettingsButton.addEventListener("click", () => void openWorkMailbox({ settings: true }));
workMailboxForm.addEventListener("submit", (event) => {
  event.preventDefault();
  void submitDialog(workMailboxDialog, submitWorkMailboxSettings);
});
viewTabs.forEach((tab) => tab.addEventListener("click", tab.dataset.viewTab === "updates"
  ? openReleaseHighlights : () => showView(tab.dataset.viewTab)));
viewUpdates.addEventListener("click", jumpToRelease);
bookmarkInsights.addEventListener("keydown", navigateSankey);

async function refreshStoredBookmarks() {
  const beforeRead = bookmarks;
  try {
    const loaded = await loadBookmarks();
    if (bookmarks !== beforeRead) return;
    bookmarks = loaded;
    renderBookmarks();
    if (!viewVisualization.hidden) renderInsights(bookmarks);
  } catch (error) { setBookmarkMessage(`读取投递记录失败：${error.message}`, true); }
}

function showPersonalSyncStatus(status) {
  const button = document.querySelector("#bookmark-feishu");
  const attention = Boolean(status?.failed || status?.conflicts?.length || status?.issues?.length);
  button.title = status?.message || "打开飞书原表或管理同步设置";
  button.classList.toggle("needs-attention", attention);
  document.querySelector("#bookmark-sync-status").textContent = status?.busy ? "同步中" : attention ? "待处理" : "";
}

if (globalThis.chrome?.storage?.onChanged) {
  chrome.storage.local.get(["offerPersonalSyncStatus"], values => {
    if (!chrome.runtime.lastError) showPersonalSyncStatus(values.offerPersonalSyncStatus);
  });
  globalThis.chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.offerPersonalSyncStatus) showPersonalSyncStatus(changes.offerPersonalSyncStatus.newValue);
    if (area === "local" && changes[BOOKMARKS_STORAGE_KEY]) {
      if (editingBookmarkId && changes.offerPersonalSyncBaseline) {
        const change = changes[BOOKMARKS_STORAGE_KEY];
        bookmarks = change.newValue.map(row => globalThis.OfferCompanyBookmarks.normalizeBookmark(row));
        const editor = bookmarkEditDrawerContent.querySelector("[data-edit-form]");
        if (editor) {
          globalThis.OfferCompanyBookmarks.applySyncedFields(change, editingBookmarkId, editor.elements);
          refreshBookmarkDetail(editor, true);
        }
        renderBookmarks();
      } else void refreshStoredBookmarks();
    }
    if (area === "local" && changes[BOOKMARK_GROUPS_STORAGE_KEY] && !bookmarkGroupsSaving) {
      void loadBookmarkGroups().then((groups) => {
        bookmarkGroups = groups;
        renderBookmarks();
      }).catch((error) => setBookmarkMessage(`分组加载失败：${error.message}`, true));
    }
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
        initial[section.id] = sortRepeatableItems(
          section,
          stored[section.id].map((item) => mergeStoredItem(section, item))
        );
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
      chrome.storage.local.get([ACTIVE_PROFILE_KEY], (result) => resolve(result[ACTIVE_PROFILE_KEY]));
    });
  }
  try {
    return Promise.resolve(JSON.parse(localStorage.getItem(ACTIVE_PROFILE_KEY) || "null"));
  } catch {
    return Promise.resolve(null);
  }
}

// 内容脚本和弹窗只读 `offerResumeProfile`，因此“当前使用简历”的资料始终同步写回这个键。
function writeActiveProfileSnapshot(profile) {
  if (globalThis.chrome?.storage?.local) {
    return new Promise((resolve, reject) => {
      chrome.storage.local.set({ [ACTIVE_PROFILE_KEY]: profile ?? {} }, () => {
        const error = chrome.runtime.lastError;
        if (error) reject(new Error(error.message));
        else resolve();
      });
    });
  }
  return Promise.resolve().then(() => localStorage.setItem(ACTIVE_PROFILE_KEY, JSON.stringify(profile ?? {})));
}

function loadPendingUpdateLog() {
  if (!globalThis.chrome?.storage?.local) return Promise.resolve(null);
  return new Promise((resolve) => {
    chrome.storage.local.get([UPDATE_LOG_STORAGE_KEY], (result) => resolve(result[UPDATE_LOG_STORAGE_KEY] || null));
  });
}

// 使用浏览器模态层管理焦点和 Esc。只有按下、释放都在遮罩上才视作点外关闭。
function bindAppDialog(dialog) {
  let pressedOutside = false;
  function outside(event) {
    if (event.target !== dialog) return false;
    const box = dialog.getBoundingClientRect();
    return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
  }
  dialog.addEventListener("pointerdown", event => { pressedOutside = event.button === 0 && outside(event); });
  dialog.addEventListener("pointercancel", () => { pressedOutside = false; });
  dialog.addEventListener("click", event => {
    const dismiss = event.target.closest("[data-dialog-close]") || (pressedOutside && outside(event));
    pressedOutside = false;
    if (dismiss && dialog.ariaBusy !== "true") dialog.close("cancel");
  });
  dialog.addEventListener("cancel", event => {
    if (dialog.ariaBusy === "true") event.preventDefault();
  });
  dialog.addEventListener("close", () => {
    pressedOutside = false;
    const body = dialog.querySelector(".dialog-body");
    body.scrollTop = 0;
  });
}

// 表单校验先定位字段。只有进入异步写入时才冻结内容，避免重复提交或丢掉后续输入。
async function submitDialog(dialog, save) {
  if (!dialog.open || dialog.ariaBusy === "true") return;
  const message = dialog.querySelector(".bookmarks-message");
  const button = dialog.querySelector('[type="submit"]');
  const body = dialog.querySelector(".dialog-body");
  const label = button.textContent;
  const trigger = document.activeElement;
  message.textContent = "";
  try {
    const pending = save();
    if (!message.textContent && dialog.open) {
      dialog.ariaBusy = "true";
      body.inert = true;
      button.disabled = true;
      button.textContent = "正在保存…";
    }
    await pending;
  } catch (error) {
    message.textContent = `操作失败：${error.message || "请重试"}`;
    message.classList.add("error");
  } finally {
    dialog.ariaBusy = null;
    body.inert = false;
    button.disabled = false;
    button.textContent = label;
    if (dialog.open && trigger && (document.activeElement === dialog || document.activeElement === document.body)) {
      (dialog.contains(trigger) && trigger !== dialog ? trigger : button).focus({ preventScroll: true });
    }
  }
}

function confirmDeletion(title, detail) {
  const dialog = document.querySelector("#delete-dialog");
  if (dialog.open) return Promise.resolve(false);
  dialog.querySelector("#delete-title").textContent = title;
  dialog.querySelector("#delete-detail").textContent = detail;
  dialog.returnValue = "cancel";
  return new Promise(resolve => {
    dialog.addEventListener("close", () => resolve(dialog.returnValue === "delete"), { once: true });
    dialog.showModal();
  });
}

function showUpdateLog(updateLog) {
  if (!updateLogModal || !updateLog) return;
  updateLog = getUpdateLog(extensionVersion || updateLog.version);
  updateLogVersion.textContent = updateLog.version ? `v${updateLog.version}` : "";
  updateLogDate.textContent = updateLog.date ? `更新日期：${updateLog.date}` : "";
  updateLogTitle.textContent = updateLog.title || "更新日志";
  updateLogSummary.textContent = updateLog.summary || "扩展已更新，欢迎查看最新功能。";
  updateLogList.innerHTML = (Array.isArray(updateLog.items) ? updateLog.items : [])
    .map((item) => `<li>${escapeHtml(item)}</li>`)
    .join("");
  if (!updateLogModal.open) updateLogModal.showModal();
}

document.querySelectorAll("dialog.app-dialog").forEach(bindAppDialog);
document.querySelector("#update-log-highlights").addEventListener("click", () => {
  updateLogModal.close();
  openReleaseHighlights();
});
updateLogModal.addEventListener("close", () => {
  if (globalThis.chrome?.storage?.local?.remove) chrome.storage.local.remove([UPDATE_LOG_STORAGE_KEY]);
});
if (globalThis.chrome?.storage?.onChanged) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes[UPDATE_LOG_STORAGE_KEY]?.newValue) {
      showUpdateLog(changes[UPDATE_LOG_STORAGE_KEY].newValue);
    }
  });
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
  status.dataset.tone = attachment?.name ? "success" : "idle";
  status.dataset.attached = String(Boolean(attachment?.name));
  const count = Object.values(attachmentStatuses).filter(node => node.dataset.attached === "true").length;
  document.querySelector("#attachment-summary").textContent = count ? `已添加 ${count} 份` : "未添加";
  if (!attachment?.name) {
    status.textContent = "尚未选择附件";
    clearButton.hidden = true;
    return;
  }
  const size = attachment.size ? ` · ${(attachment.size / 1024 / 1024).toFixed(2)} MB` : "";
  status.textContent = `${attachment.name}${size} · 已保存在本地`;
  clearButton.hidden = false;
}

function showAttachmentError(kind, message) {
  const status = attachmentStatuses[kind];
  status.dataset.tone = "error";
  status.textContent = status.dataset.attached === "true" ? `${message}。原附件仍保留。` : message;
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
    showAttachmentError(kind, "附件不能超过 5 MB");
    return;
  }
  if (!isAllowedAttachmentFile(kind, file)) {
    input.value = "";
    showAttachmentError(kind, `${definition.label}${definition.formatHint ? `只支持${definition.formatHint}` : "格式不受支持"}`);
    return;
  }
  status.dataset.tone = "busy";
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
    showAttachmentError(kind, error.message || "附件保存失败");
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
      showAttachmentError(kind, error.message || "移除附件失败");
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
    return Promise.resolve({ granted: false, error: "当前页面不是 Chrome 扩展设置页，无法申请 Jev 权限" });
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
        error: granted ? "" : "你未允许访问 Jev 官方 API；请再次保存并在 Chrome 提示中选择允许"
      });
    });
  });
}

async function saveAiConfig({ testConnection = false } = {}) {
  aiSaveButton.disabled = true; aiTestButton.disabled = true;
  try {
    const accessToken = aiAccessToken.value.trim() || storedAiAccessToken;
    if ((aiEnabled.checked || testConnection) && !accessToken) throw new Error("请填写 Jev API Key");
    if (aiEnabled.checked || testConnection) {
      const permission = await requestAiPermission(JEV_ENDPOINT);
      if (!permission.granted) throw new Error(permission.error);
    }
    const config = { enabled: aiEnabled.checked, provider: "jev", model: "jev-latest", endpoint: JEV_ENDPOINT, accessToken };
    await new Promise((resolve, reject) => chrome.storage.local.set({ [AI_CONFIG_KEY]: config }, () => {
      const error = chrome.runtime.lastError;
      error ? reject(new Error("Jev 设置保存失败，请重试")) : resolve();
    }));
    storedAiAccessToken = accessToken;
    aiAccessToken.value = "";
    aiAccessToken.placeholder = accessToken ? "Jev API Key 已保存；留空保留" : "填写 Jev API Key";
    aiSaveStatus.classList.remove("error");
    aiSaveStatus.textContent = config.enabled ? "已启用 Jev · jev-latest" : "Jev 当前未启用";
    if (testConnection) {
      aiSaveStatus.textContent = "正在测试 Jev 连接与字段识别…";
      await globalThis.OfferMessages.request("popup", "OFFER_AI_TEST");
      aiSaveStatus.textContent = config.enabled ? "Jev 连接与字段识别测试通过 · 已启用" : "Jev 测试通过；勾选启用后可用于自动填写";
    }
  } catch (error) {
    aiSaveStatus.textContent = error.message || "Jev 设置保存失败，请重试";
    aiSaveStatus.classList.add("error");
  } finally { aiSaveButton.disabled = false; aiTestButton.disabled = false; }
}

function persistProfile({ silent = false } = {}) {
  window.clearTimeout(saveTimer);
  window.clearTimeout(saveStatusResetTimer);
  if (!activeResumeId) return Promise.resolve();
  saveStatus.classList.remove("saved");
  if (!silent && !saveStatus.classList.contains("error")) {
    saveStatus.textContent = "正在保存…";
    saveStatus.classList.add("pending");
  }
  return (async () => {
    resumeLibrary = updateResumeProfile(
      resumeLibrary,
      activeResumeId,
      sortProfileRepeatableSections(state)
    );
    await saveResumeLibrary(resumeLibrary);
    // 快照键只跟随“默认简历”：设置页临时查看其他简历不会改变网页填写使用的资料。
    await writeActiveProfileSnapshot(getDefaultResume(resumeLibrary)?.profile ?? {});
    renderResumeLibrary();
    saveStatus.classList.remove("error");
    saveStatus.classList.remove("pending");
    if (silent) { syncSaveStatusIdle(); return; }
    saveStatus.textContent = "已保存到本地";
    saveStatus.classList.add("saved");
    saveStatus.classList.remove("is-locked");
    saveStatusResetTimer = window.setTimeout(syncSaveStatusIdle, 1600);
  })().catch((error) => {
    saveStatus.textContent = `保存失败：${error.message || "请重试"}；修改仍在当前页面，请勿关闭。`;
    saveStatus.classList.remove("pending");
    saveStatus.classList.add("error");
    throw error;
  });
}

function scheduleSave(control) {
  if (!saveStatus.classList.contains("error")) {
    saveStatus.classList.remove("saved");
    saveStatus.classList.add("pending");
    saveStatus.textContent = "有未保存的修改";
  }
  window.clearTimeout(saveTimer);
  window.clearTimeout(saveStatusResetTimer);
  saveTimer = window.setTimeout(() => { void persistProfile().catch(() => {}); }, 450);
  if (control) refreshResumeProgress(control);
}

function setResumeMessage(text, error = false) {
  if (!resumeLibraryMessage) return;
  if (error) resumeLibraryPanel.open = true;
  showActionNotice(resumeLibraryMessage, text, error);
}

function setResumeModalMessage(text, error = false) {
  if (!resumeModalMessage) return;
  resumeModalMessage.textContent = text;
  resumeModalMessage.classList.toggle("error", error);
}

// 提示只属于触发操作的视图。新的操作会替换旧提示和定时器，错误保留到手动关闭或再次操作。
const noticeTimers = new WeakMap();
function showActionNotice(message, text, error = false) {
  window.clearTimeout(noticeTimers.get(message));
  noticeTimers.delete(message);
  const panel = message.parentElement;
  panel.dataset.tone = error ? "error" : "success";
  message.textContent = text;
  if (!text || error) return;
  const timer = window.setTimeout(() => {
    if (noticeTimers.get(message) !== timer) return;
    noticeTimers.delete(message);
    if (!panel.matches(":focus-within")) message.textContent = "";
  }, 5000);
  noticeTimers.set(message, timer);
}

document.querySelectorAll(".action-notice").forEach(panel => {
  const message = panel.querySelector("[role=status]");
  panel.querySelector("button").addEventListener("click", () => showActionNotice(message, ""));
});

function formatResumeTime(value) {
  if (!Number.isFinite(value) || value <= 0) return "";
  return new Date(value).toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

function isActiveResumeLocked() {
  return getActiveResume(resumeLibrary)?.locked === true;
}

function resumeRowMarkup(resume, index) {
  const isDefault = resume.id === resumeLibrary.defaultResumeId;
  const isEditing = resume.id === activeResumeId;
  const filled = countFilledValues(resume.profile);
  const updated = formatResumeTime(resume.updatedAt);
  const lockedTitle = resume.locked ? ' disabled title="已锁定的简历需要先解锁"' : "";
  const deleteDisabled = resume.locked || resumeLibrary.items.length <= 1
    ? ` disabled title="${resume.locked ? "已锁定的简历需要先解锁" : "至少保留一份简历"}"`
    : "";
  return `
    <article class="resume-row${isDefault ? " is-default" : ""}${isEditing ? " is-editing" : ""}${resume.locked ? " is-locked" : ""}" data-resume-id="${escapeHtml(resume.id)}">
      <div class="resume-row-main">
        <div class="resume-row-name">
          <strong>${escapeHtml(resume.name)}</strong>
          ${isDefault ? '<span class="resume-badge resume-badge-default">默认简历</span>' : ""}
          ${isEditing && !isDefault ? '<span class="resume-badge resume-badge-editing">编辑中</span>' : ""}
          ${resume.locked ? '<span class="resume-badge resume-badge-locked">已锁定</span>' : ""}
        </div>
        <span class="resume-row-meta">已保存 ${filled} 项资料值${updated ? ` · 更新于 ${escapeHtml(updated)}` : ""}</span>
      </div>
      <div class="resume-row-actions">
        ${isDefault ? "" : '<button class="ghost-button" type="button" data-resume-action="default">设为默认</button>'}
        ${isEditing ? "" : '<button class="ghost-button" type="button" data-resume-action="edit">编辑</button>'}
        <button class="ghost-button resume-more" type="button" popovertarget="resume-actions-${index}" aria-label="${escapeHtml(resume.name)}的更多操作">···</button>
        <div class="action-popover" id="resume-actions-${index}" popover>
          <button type="button" data-resume-action="rename"${lockedTitle}>重命名</button>
          <button type="button" data-resume-action="duplicate">复制</button>
          <button type="button" data-resume-action="lock">${resume.locked ? "解锁" : "上锁"}</button>
          <button type="button" data-resume-action="delete"${deleteDisabled}>删除</button>
        </div>
      </div>
    </article>`;
}

function renderResumeLibrary() {
  if (!resumeLibraryList) return;
  const current = getActiveResume(resumeLibrary);
  const source = getDefaultResume(resumeLibrary);
  const editing = document.querySelector("#resume-editing-name");
  editing.textContent = current?.name || DEFAULT_RESUME_NAME;
  editing.title = editing.textContent;
  document.querySelector("#resume-library-count").textContent = `共 ${resumeLibrary.items.length} 份`;
  const note = document.querySelector("#resume-source-note");
  const same = current?.id === source?.id;
  note.textContent = same ? "当前是默认简历，网页填写使用这份资料" : `网页填写仍使用「${source?.name || DEFAULT_RESUME_NAME}」`;
  note.classList.toggle("different-source", !same);
  if (!resumeLibraryPanel.open) return;
  const focusedId = document.activeElement.closest("[data-resume-id]")?.dataset.resumeId;
  resumeLibraryList.innerHTML = resumeLibrary.items.map(resumeRowMarkup).join("");
  if (resumeCreateButton) {
    const full = resumeLibrary.items.length >= MAX_RESUMES;
    resumeCreateButton.disabled = full;
    resumeCreateButton.title = full ? `最多保存 ${MAX_RESUMES} 份简历` : "";
  }
  if (focusedId) focusResumeAction(focusedId);
}

function focusResumeAction(id) {
  const row = [...resumeLibraryList.querySelectorAll("[data-resume-id]")].find(item => item.dataset.resumeId === id);
  (row?.querySelector(".resume-more") || resumeCreateButton)?.focus({ preventScroll: true });
}

resumeLibraryPanel.addEventListener("toggle", () => {
  if (resumeLibraryPanel.open) renderResumeLibrary();
});

// 锁定只影响设置页：资料表单整体只读，保存按钮禁用；网页填写仍然可以正常使用这份简历。
// 注意：只在锁定时追加 disabled，解锁时不能把控件改回 enabled —— “至今”的结束日期和未选学历的
// “专业分类”本来就是 disabled，强行改成可用会绕过它们自己的规则。解锁路径依赖 render() 重建表单。
function applyLockState() {
  const locked = isActiveResumeLocked();
  if (locked) {
    // 锁定前先收起日期弹层，避免它在只读表单上仍可交互。
    closeResumeDatePickers();
    form.querySelectorAll("input, select, textarea, button").forEach((control) => {
      control.disabled = true;
    });
  }
  saveButton.disabled = locked;
  syncLockAlert();
  // 蒙层覆盖只读表单，专门用来接住“用户仍然想编辑”的点击（disabled 控件本身不会派发鼠标事件）。
  if (lockCatcher) lockCatcher.hidden = !locked;
  if (formLockedHint) {
    formLockedHint.hidden = !locked;
    formLockedHint.classList.remove("is-denied");
  }
  resetLockDenied();
  if (!locked) return;
  const name = getActiveResume(resumeLibrary)?.name || DEFAULT_RESUME_NAME;
  if (formLockedTitle) formLockedTitle.textContent = `「${name}」已锁定，当前无法编辑`;
  if (formLockedText) {
    formLockedText.textContent = "解锁后才能编辑、重命名或删除。锁定不影响网页填写，填写时始终使用默认简历。";
  }
}

// 保存状态文案集中在一处：锁定后不能再声称“修改会自动保存”，锁定信息由右上角的动态提醒承担。
function syncSaveStatusIdle() {
  if (saveStatus.classList.contains("error")) return;
  const locked = isActiveResumeLocked();
  saveStatus.classList.remove("saved");
  saveStatus.classList.remove("pending");
  saveStatus.textContent = locked ? "资料只读" : "修改会自动保存";
  saveStatus.classList.toggle("is-locked", locked);
}

// 顶栏的锁定提醒常驻显示（锁定和未锁定都在），刚切换状态的那一刻播一次强调动画，
// 锁定后保持低频脉冲；只有“锁定状态 + 简历名”变化时才重播，避免每次 render 都闪。
// 常驻不隐藏是为了让顶栏中列宽度恒定 —— tab 栏不会因为提醒的显隐而左右移动。
let lockAlertSignature = null;
// 首次同步只记录状态、不播动画，否则每次打开设置页提醒都会闪一下。
let lockAlertPrimed = false;

function syncLockAlert() {
  if (!lockAlert) return;
  const resume = getActiveResume(resumeLibrary);
  const name = resume?.name || DEFAULT_RESUME_NAME;
  const locked = resume?.locked === true;
  lockAlert.classList.toggle("is-locked", locked);
  lockAlert.classList.remove("is-denied", "is-unlocked");
  lockAlertText.textContent = locked ? `已锁定「${name}」` : `未锁定「${name}」`;
  if (lockAlertAction) lockAlertAction.textContent = locked ? "解锁" : "上锁";
  lockAlert.title = locked ? `点击解锁「${name}」` : `点击上锁「${name}」`;
  const signature = `${locked ? "locked" : "open"}:${name}`;
  if (lockAlertSignature === signature) return;
  lockAlertSignature = signature;
  if (!lockAlertPrimed) {
    lockAlertPrimed = true;
    return;
  }
  lockAlert.classList.remove("is-flash");
  void lockAlert.offsetWidth;
  lockAlert.classList.add("is-flash");
}

// 顶栏提醒是一个常驻的锁定开关：未锁定显示“未锁定…上锁”，已锁定显示“已锁定…解锁”，
// 点一下就在两者之间切换。顶栏是 sticky 的，所以在页面任何位置都能看到并操作。
async function toggleActiveResumeLock() {
  const resume = getActiveResume(resumeLibrary);
  if (!resume) return;
  const name = resume.name;
  const wasLocked = resume.locked === true;
  await toggleResumeLock(resume.id);
  // 解锁后表单可能已经滚出视野，补一次短暂的成功确认。
  if (wasLocked) flashUnlockedAlert(name);
}

// 解锁成功后表单可能已经滚出视野，用顶栏短暂显示“已解锁”确认这次操作确实生效。
let lockUnlockNoticeTimer = null;

function flashUnlockedAlert(name) {
  if (!lockAlert) return;
  clearTimeout(lockUnlockNoticeTimer);
  lockAlert.classList.remove("is-locked", "is-denied", "is-flash");
  lockAlert.classList.add("is-unlocked");
  lockAlertText.textContent = `已解锁「${name}」`;
  lockAlert.title = "";
  lockUnlockNoticeTimer = setTimeout(() => {
    lockAlert.classList.remove("is-unlocked");
    syncLockAlert();
  }, 2200);
}

lockAlert?.addEventListener("click", () => {
  void toggleActiveResumeLock().catch(reportResumeActionError);
});

// 提示块里的“去简历管理解锁”仍是显式的导航入口，滚到“简历管理”卡片并高亮。
function focusResumeLibrary() {
  const card = document.querySelector("#resume-library");
  if (!card) return;
  card.open = true;
  card.scrollIntoView({ behavior: "smooth", block: "start" });
  card.classList.remove("is-highlight");
  void card.offsetWidth;
  card.classList.add("is-highlight");
}

lockHintAction?.addEventListener("click", focusResumeLibrary);

const LOCK_DENIED_TEXT = "该简历已锁定，无法编辑——可点击顶栏的「解锁」，或到上方“简历管理”里解锁。";
const LOCK_DENIED_ALERT_TEXT = "已锁定，无法编辑 · 点此解锁";
const LOCK_DENIED_HOLD_MS = 2600;

let lockDeniedTimer = null;

function resetLockDenied() {
  clearTimeout(lockDeniedTimer);
  lockDeniedTimer = null;
  if (lockDeniedMessage) lockDeniedMessage.textContent = "";
  if (formLockedHint) formLockedHint.classList.remove("is-denied");
  syncLockAlert();
}

// 用户在被锁定的简历上尝试编辑时给一次明确拒绝：抖动提示块 + 临时拒绝文案。
// 关键点：**不滚动页面**。用户此刻就在表单上，强行把他弹到顶部会打断操作；
// 顶栏是 sticky 的，所以拒绝反馈放到常驻的顶栏提醒里，不滚动也能看到，而且那个按钮本身就能解锁。
function emphasizeLockDenied() {
  if (!isActiveResumeLocked()) return;
  if (formLockedHint) {
    formLockedHint.classList.remove("is-denied");
    void formLockedHint.offsetWidth;
    formLockedHint.classList.add("is-denied");
  }
  if (lockDeniedMessage) lockDeniedMessage.textContent = LOCK_DENIED_TEXT;
  if (lockAlert) {
    clearTimeout(lockUnlockNoticeTimer);
    lockAlert.classList.remove("is-unlocked");
    lockAlert.classList.add("is-denied");
    lockAlertText.textContent = LOCK_DENIED_ALERT_TEXT;
    lockAlert.classList.remove("is-flash");
    void lockAlert.offsetWidth;
    lockAlert.classList.add("is-flash");
  }
  clearTimeout(lockDeniedTimer);
  lockDeniedTimer = setTimeout(resetLockDenied, LOCK_DENIED_HOLD_MS);
}

lockCatcher?.addEventListener("click", emphasizeLockDenied);

function closeResumeModal() {
  if (!resumeModal?.open) return;
  resumeModal.close();
  setResumeModalMessage("");
}

function openResumeModal(mode, targetId = "") {
  if (!resumeModal) return;
  const resume = resumeLibrary.items.find((item) => item.id === targetId);
  resumeModalMode = ["rename", "duplicate"].includes(mode) ? mode : "create";
  resumeModalTargetId = resume ? resume.id : "";
  const title = { create: "新建简历", rename: "重命名简历", duplicate: "复制简历" }[resumeModalMode];
  const submit = { create: "创建并切换", rename: "保存名称", duplicate: "创建副本" }[resumeModalMode];
  const hint = {
    create: "创建后将切换到这份空白简历。网页填写仍使用默认简历，所有简历共用附件。",
    rename: "只修改这份简历的名称，已填写的资料不受影响。",
    duplicate: `完整复制「${resume?.name || DEFAULT_RESUME_NAME}」的全部资料字段，并把副本加入简历管理。`
  }[resumeModalMode];
  resumeModalTitle.textContent = title;
  resumeModalSubmit.textContent = submit;
  resumeModalHint.textContent = hint;
  resumeNameInput.value = resumeModalMode === "rename"
    ? (resume?.name || DEFAULT_RESUME_NAME)
    : resumeModalMode === "duplicate"
      ? cleanResumeName(`${resume?.name || DEFAULT_RESUME_NAME} 副本`, "")
      : "";
  setResumeModalMessage("");
  resumeModal.showModal();
  resumeNameInput.focus();
  resumeNameInput.select();
}

// 切换前必须先把当前编辑内容写回原简历，并清掉尚未触发的防抖保存，
// 否则延迟保存会把旧简历的资料写进刚切换的简历。
// 只切换设置页正在查看的简历，不改默认简历，也不改网页填写使用的快照。
async function editResume(id) {
  const target = resumeLibrary.items.find((item) => item.id === id);
  if (!target || id === activeResumeId) return;
  await persistProfile({ silent: true });
  resumeLibrary = selectResume(resumeLibrary, id);
  activeResumeId = resumeLibrary.activeResumeId;
  await saveResumeLibrary(resumeLibrary);
  state = mergeStoredState(getActiveResume(resumeLibrary)?.profile);
  render();
  renderResumeLibrary();
  syncSaveStatusIdle();
  window.scrollTo({ top: 0, behavior: "smooth" });
  const isDefault = id === resumeLibrary.defaultResumeId;
  setResumeMessage(target.locked
    ? `正在查看「${target.name}」（已锁定，只读）`
    : `正在编辑「${target.name}」${isDefault ? "" : "，网页填写仍使用默认简历「" + (getDefaultResume(resumeLibrary)?.name || "") + "」"}`);
}

// 默认简历决定网页自动填写和浮窗使用哪一份资料，切换后立即同步快照键。
async function makeDefaultResume(id) {
  const target = resumeLibrary.items.find((item) => item.id === id);
  if (!target || id === resumeLibrary.defaultResumeId) return;
  await persistProfile({ silent: true });
  resumeLibrary = setDefaultResume(resumeLibrary, id);
  await saveResumeLibrary(resumeLibrary);
  await writeActiveProfileSnapshot(getDefaultResume(resumeLibrary)?.profile ?? {});
  renderResumeLibrary();
  setResumeMessage(`已将「${target.name}」设为默认简历，网页自动填写和浮窗会使用这份资料`);
}

async function toggleResumeLock(id) {
  const resume = resumeLibrary.items.find((item) => item.id === id);
  if (!resume) return;
  const locked = !resume.locked;
  if (locked && id === activeResumeId) await persistProfile({ silent: true });
  resumeLibrary = setResumeLock(resumeLibrary, id, locked);
  await saveResumeLibrary(resumeLibrary);
  if (id === activeResumeId) {
    render();
    syncSaveStatusIdle();
  }
  renderResumeLibrary();
  setResumeMessage(locked
    ? `已锁定「${resume.name}」，资料变为只读，也无法删除`
    : `已解锁「${resume.name}」，现在可以继续编辑`);
}

async function deleteResume(id) {
  const resume = resumeLibrary.items.find((item) => item.id === id);
  if (!resume) return;
  if (resume.locked) {
    setResumeMessage(`「${resume.name}」已锁定，先解锁才能删除。`, true);
    return;
  }
  if (resumeLibrary.items.length <= 1) {
    setResumeMessage("至少保留一份简历，无法删除最后一份。", true);
    return;
  }
  if (!await confirmDeletion("删除简历？", `「${resume.name}」中的简历资料将一并删除，删除后无法恢复。`)) return;
  const wasActive = id === activeResumeId;
  const wasDefault = id === resumeLibrary.defaultResumeId;
  // 删除另一份简历前先保存当前编辑，不能直接取消它的防抖保存。
  if (!wasActive) await persistProfile({ silent: true });
  window.clearTimeout(saveTimer);
  const nextLibrary = removeStoredResume(resumeLibrary, id);
  await saveResumeLibrary(nextLibrary);
  if (wasDefault) await writeActiveProfileSnapshot(getDefaultResume(nextLibrary)?.profile ?? {});
  resumeLibrary = nextLibrary;
  activeResumeId = resumeLibrary.activeResumeId;
  if (wasActive) {
    state = mergeStoredState(getActiveResume(resumeLibrary)?.profile);
    render();
    syncSaveStatusIdle();
  }
  renderResumeLibrary();
  setResumeMessage(wasDefault
    ? `已删除「${resume.name}」，默认简历改为「${getDefaultResume(resumeLibrary)?.name || DEFAULT_RESUME_NAME}」`
    : `已删除「${resume.name}」`);
}

async function submitResumeName() {
  const name = cleanResumeName(resumeNameInput.value, "");
  if (!name) {
    setResumeModalMessage("请先填写简历名称。", true);
    resumeNameInput.focus();
    return;
  }
  const taken = resumeLibrary.items.some((item) => item.id !== resumeModalTargetId && item.name === name);
  if (taken) {
    setResumeModalMessage("已有同名简历，请换一个名称。", true);
    resumeNameInput.focus();
    return;
  }
  if (resumeModalMode !== "rename" && resumeLibrary.items.length >= MAX_RESUMES) {
    setResumeModalMessage(`最多保存 ${MAX_RESUMES} 份简历，请先删除一份。`, true);
    return;
  }
  if (resumeModalMode === "rename") {
    if (resumeLibrary.items.find((item) => item.id === resumeModalTargetId)?.locked) {
      setResumeModalMessage("该简历已锁定，先解锁才能重命名。", true);
      return;
    }
    const renamed = renameResume(resumeLibrary, resumeModalTargetId, name);
    await saveResumeLibrary(renamed);
    resumeLibrary = renamed;
    if (resumeModalTargetId === activeResumeId) syncLockAlert();
    renderResumeLibrary();
    setResumeMessage(`已重命名为「${name}」`);
    closeResumeModal();
    return;
  }
  if (resumeModalMode === "duplicate") {
    const duplicated = duplicateResume(resumeLibrary, resumeModalTargetId, { name });
    await saveResumeLibrary(duplicated);
    resumeLibrary = duplicated;
    renderResumeLibrary();
    setResumeMessage(`已复制为「${name}」，需要网页填写用它时再点「设为默认」`);
    closeResumeModal();
    return;
  }
  await persistProfile({ silent: true });
  const added = addResume(resumeLibrary, { name, profile: {} });
  const nextLibrary = selectResume(added, added.items.at(-1).id);
  await saveResumeLibrary(nextLibrary);
  resumeLibrary = nextLibrary;
  activeResumeId = resumeLibrary.activeResumeId;
  state = mergeStoredState(getActiveResume(resumeLibrary)?.profile);
  render();
  renderResumeLibrary();
  syncSaveStatusIdle();
  window.scrollTo({ top: 0, behavior: "smooth" });
  setResumeMessage(`已新建「${name}」并开始编辑；填完后点「设为默认」即可用于网页自动填写`);
  closeResumeModal();
}

async function exportActiveResume() {
  try {
    await persistProfile({ silent: true });
    const active = getActiveResume(resumeLibrary);
    if (!active) throw new Error("当前没有可导出的简历");
    const payload = buildResumeExport({ name: active.name, profile: active.profile });
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json;charset=utf-8"
    });
    const downloadUrl = URL.createObjectURL(blob);
    const filename = resumeExportFilename(active.name);
    const link = document.createElement("a");
    link.href = downloadUrl;
    link.download = filename;
    link.hidden = true;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 0);
    setResumeMessage(`已发起下载 · ${filename}`);
  } catch (error) {
    setResumeMessage(error.message || "导出简历失败，请重试。", true);
  }
}

async function handleResumeImportChange() {
  const file = resumeImportInput?.files?.[0];
  if (!file) return;
  try {
    let text;
    try {
      text = await file.text();
    } catch {
      throw new Error("读取 JSON 失败，请重新选择文件");
    }
    let raw;
    try {
      raw = JSON.parse(text);
    } catch {
      throw new Error("JSON 格式无效，请选择 OfferRich 导出的文件。");
    }
    const parsed = parseResumeExport(raw);
    if (!parsed.ok) throw new Error(parsed.error);

    const importedProfile = mergeStoredState(parsed.value.profile);
    // 先预检名称和容量，避免无效导入先触发当前资料保存。
    const preview = importResume(resumeLibrary, {
      name: parsed.value.name,
      profile: importedProfile
    });
    if (preview.error) throw new Error(preview.error);

    await persistProfile({ silent: true });
    const imported = importResume(resumeLibrary, {
      name: parsed.value.name,
      profile: importedProfile
    });
    if (imported.error || !imported.resume) {
      throw new Error(imported.error || "导入简历失败，请重试。");
    }
    resumeLibrary = imported.library;
    activeResumeId = resumeLibrary.activeResumeId;
    await saveResumeLibrary(resumeLibrary);
    state = mergeStoredState(getActiveResume(resumeLibrary)?.profile);
    render();
    renderResumeLibrary();
    syncSaveStatusIdle();
    window.scrollTo({ top: 0, behavior: "smooth" });
    setResumeMessage(`已导入「${imported.resume.name}」并切换为当前编辑简历；默认简历未改变`);
  } catch (error) {
    setResumeMessage(error.message || "导入简历失败，请重试。", true);
  } finally {
    if (resumeImportInput) resumeImportInput.value = "";
  }
}

resumeExportButton?.addEventListener("click", () => void exportActiveResume());
resumeImportButton?.addEventListener("click", () => resumeImportInput?.click());
resumeImportInput?.addEventListener("change", () => void handleResumeImportChange());

resumeNameForm?.addEventListener("submit", (event) => {
  event.preventDefault();
  void submitDialog(resumeModal, submitResumeName);
});
resumeModal.addEventListener("close", () => {
  // 重绘移除旧触发器后，close 事件可能早于隐藏的提交按钮失焦。
  if (viewResume.hidden || resumeModal.open) return;
  if (document.activeElement === document.body || resumeModal.contains(document.activeElement)) {
    focusResumeAction(resumeModalTargetId);
  }
});
viewResume.addEventListener("click", (event) => {
  if (event.target.closest("#resume-create")) {
    openResumeModal("create");
    return;
  }
  const actionButton = event.target.closest("[data-resume-action]");
  const row = actionButton?.closest("[data-resume-id]");
  if (!actionButton || !row) return;
  const id = row.dataset.resumeId;
  const action = actionButton.dataset.resumeAction;
  if (action === "default") void makeDefaultResume(id).catch(reportResumeActionError);
  else if (action === "edit") void editResume(id).catch(reportResumeActionError);
  else if (action === "rename") openResumeModal("rename", id);
  else if (action === "duplicate") openResumeModal("duplicate", id);
  else if (action === "lock") void toggleResumeLock(id).catch(reportResumeActionError);
  else if (action === "delete") void deleteResume(id).catch(reportResumeActionError);
});

function reportResumeActionError(error) {
  setResumeMessage(`操作失败：${error.message || "请重试"}`, true);
}

form.addEventListener("input", (event) => {
  const control = event.target.closest("[data-field]");
  // 日期触发按钮带有 data-field，但取值一律由日期弹层写入，这里直接跳过。
  if (!control || control.dataset.resumeDateTrigger !== undefined || control.dataset.resumeDayTrigger !== undefined) return;
  if (control.matches("textarea[data-character-count]")) updateTextareaCount(control);
  const { section, index, field } = control.dataset;
  if (section === CUSTOM_RESUME_SECTION.id) {
    const item = state[section]?.[Number(index)];
    if (!item || !Object.prototype.hasOwnProperty.call(item, field)) return;
    item[field] = control.value;
    scheduleSave(control);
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
    scheduleSave(control);
    return;
  }

  if (section === "education" && field === "educationLevel") {
    item.majorCategory = "";
    for (const educationField of target.fields) {
      if (educationField.id === "educationLevel" || isFieldVisibleInItem(target, educationField, item)) continue;
      item[educationField.id] = educationField.type === "date-range"
        ? { startDate: "", endDate: "", endDatePresent: false }
        : educationField.defaultValue ?? "";
    }
    render();
  }
  scheduleSave(control);
});

function revealResumeItem(sectionId, itemIndex) {
  const section = document.getElementById(`section-${sectionId}`);
  const item = itemIndex === null
    ? section?.querySelector('button[data-action="add"]')
    : section?.querySelector(`[data-resume-item-index="${itemIndex}"]`);
  if (!item) return;
  if (item.hidden || section.hidden) {
    const alternative = section.hidden ? onlyMissing : section.querySelector('button[data-action="add"]');
    alternative?.focus({ preventScroll: true });
    return;
  }
  // 焦点只用于接着填写，滚动统一对准目标条目，避免浏览器再次把输入框滚到视口中央。
  const control = itemIndex === null ? item
    : item.querySelector(".field:not([hidden]) :is(input,select,textarea,button[data-field]):not(:disabled)");
  control?.focus({ preventScroll: true });
  item.scrollIntoView({ behavior: "smooth", block: "start" });
}

form.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const section = RESUME_EDITOR_SCHEMA.find((item) => item.id === button.dataset.section);
  if (!section) return;
  const items = state[section.id];
  let targetIndex = null;
  if (button.dataset.action === "add") {
    targetIndex = items.length;
    items.push(makeItem(section));
  } else if (button.dataset.action === "remove") {
    const index = Number(button.dataset.index);
    if (!Number.isInteger(index) || !items[index] || (section.customRows && items.length <= 1)) return;
    // 教育经历按日期显示，删除后的相邻条目应按显示顺序选取，再映射回更新后的数据索引。
    const displayedItems = section.customRows ? items : sortRepeatableItems(section, items);
    const displayIndex = displayedItems.indexOf(items[index]);
    const neighbor = displayedItems[displayIndex + 1] ?? displayedItems[displayIndex - 1];
    items.splice(index, 1);
    if (neighbor) targetIndex = items.indexOf(neighbor);
  } else return;
  render();
  scheduleSave();
  revealResumeItem(section.id, targetIndex);
});

form.addEventListener("click", (event) => {
  const dateTrigger = event.target.closest("[data-resume-date-trigger], [data-resume-day-trigger]");
  if (dateTrigger) {
    if (!dateTrigger.disabled) openResumeDatePicker(dateTrigger);
    return;
  }
  if (!resumeDatePicker || !resumeDatePicker.picker.contains(event.target)) return;
  if (handleCalendarPanelViewClick(event, resumeDatePicker.calendar)) {
    renderResumeDatePicker();
    return;
  }
  const dateButton = event.target.closest("[data-calendar-date]");
  if (dateButton && !dateButton.disabled) {
    selectResumeDate(dateButton.dataset.calendarSide, dateButton.dataset.calendarDate);
  } else if (event.target.closest("[data-resume-picker-close], [data-resume-picker-done]")) {
    closeResumeDatePickers();
  } else if (event.target.closest("[data-resume-picker-clear]")) {
    clearResumeDate();
  }
});

saveButton.addEventListener("click", () => void persistProfile().catch(() => {}));
aiSaveButton.addEventListener("click", () => void saveAiConfig());
aiTestButton.addEventListener("click", () => void saveAiConfig({ testConnection: true }));

function setBookmarkMessage(text, error = false) {
  if (text) bookmarkRoundNotice.hidden = true;
  showActionNotice(bookmarkGroupsView.hidden ? bookmarkMessage : bookmarkGroupsMessage, text, error);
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
  return `<span class="stage-badge" data-stage="${escapeHtml(stage)}">${escapeHtml(option?.label || stage)}</span>`;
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

function bookmarkTypeSelectMarkup(options, current) {
  return [
    `<option value="">未设置</option>`,
    ...options.map((option) => `<option value="${option.value}" ${option.value === current ? "selected" : ""}>${escapeHtml(option.label)}</option>`)
  ].join("");
}

function bookmarkTypeBadges(bookmark) {
  const types = [
    [BOOKMARK_COMPANY_TYPE_OPTIONS, bookmark.companyType, "company-type"],
    [BOOKMARK_APPLICATION_TYPE_OPTIONS, bookmark.applicationType, "application-type"]
  ];
  const badges = types
    .map(([options, value, kind]) => {
      const option = options.find((item) => item.value === value);
      return option ? `<span class="record-type-badge ${kind}">${escapeHtml(option.label)}</span>` : "";
    })
    .join("");
  return badges ? `<div class="record-type-badges">${badges}</div>` : "";
}

function cardMenuMarkup(bookmark) {
  const items = [];
  if (bookmark.url) items.push('<button type="button" data-card-action="open">打开页面</button>');
  items.push('<button type="button" data-card-action="move">移至分组</button>');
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
  return `<div class="card-menu" popover="manual" hidden>${items.join("")}</div>`;
}

function bookmarkDetailLabel(options, value, fallback = "未设置") {
  return options.find((option) => option.value === value)?.label || fallback;
}

function bookmarkDetailDate(value) {
  const date = new Date(value);
  return Number.isFinite(value) && Number.isFinite(date.getTime())
    ? date.toLocaleString("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }) : "暂无记录";
}

function bookmarkDetailUrl(value) {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password ? url.href : "";
  } catch { return ""; }
}

function bookmarkDetailHeroMarkup(bookmark) {
  return `<div class="detail-hero-copy">
      <h2 class="detail-company-name">${escapeHtml(bookmark.company || "未命名公司")}</h2>
      <p class="detail-hero-meta"><span>${escapeHtml(bookmark.position || "待补充岗位名称")}</span><span class="detail-location">${PIN_SVG}${escapeHtml(bookmark.location || "地点待补充")}</span></p>
    </div>
    <div class="detail-hero-badges">${stageBadge(bookmark.stage)}${bookmarkPhaseBadge(bookmark.phase)}</div>`;
}

function bookmarkPhaseBadge(phase) {
  return `<span class="detail-phase" data-phase="${escapeHtml(phase)}">${escapeHtml(bookmarkDetailLabel(BOOKMARK_PHASE_OPTIONS, phase))}</span>`;
}

function bookmarkEditHeading(id, title) {
  return `<header class="detail-panel-intro">
      <button class="detail-back-button" type="button" data-detail-goto="overview"><span aria-hidden="true">←</span> 返回岗位概览</button>
      <h3 id="bookmark-detail-heading-${id}" tabindex="-1">${title}</h3>
    </header>`;
}

function bookmarkDetailTabIcon(id) {
  const shape = id === "overview"
    ? '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M10 10v10"/>'
    : '<rect x="3" y="3" width="7" height="6" rx="1.5"/><rect x="14" y="15" width="7" height="6" rx="1.5"/><path d="M6.5 9v6a3 3 0 0 0 3 3H14"/>';
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">${shape}</svg>`;
}

function bookmarkDetailStagesMarkup(stage) {
  return `<ol class="detail-stage-map" aria-label="投递阶段">${BOOKMARK_STAGE_OPTIONS.map((option, index) => `<li${option.value === stage ? ' class="is-current" aria-current="step"' : ""}><span class="detail-stage-number">${String(index + 1).padStart(2, "0")}</span><strong>${escapeHtml(option.label)}</strong><small>${option.value === stage ? "当前阶段" : ""}</small></li>`).join("")}</ol>`;
}

function bookmarkRecordHistoryMarkup(bookmark) {
  const events = [{ type: "created", at: bookmark.createdAt }, ...(Array.isArray(bookmark.history) ? bookmark.history : [])];
  const timeline = events.map((event) => {
    const options = event.type === "stage" ? BOOKMARK_STAGE_OPTIONS : BOOKMARK_PHASE_OPTIONS;
    const label = event.type === "created" ? "添加记录" : `${event.type === "stage" ? "阶段改为" : "状态改为"} ${bookmarkDetailLabel(options, event.to)}`;
    const previous = event.type === "created" ? "" : `<span class="detail-history-from">原${event.type === "stage" ? "阶段" : "状态"}：${escapeHtml(bookmarkDetailLabel(options, event.from))}</span>`;
    return `<li><span class="detail-history-dot" aria-hidden="true"></span><div><strong>${escapeHtml(label)}</strong>${previous}<span class="detail-history-time">${escapeHtml(bookmarkDetailDate(event.at))}</span></div></li>`;
  }).join("");
  const started = bookmark.historyStartedAt;
  const gap = started == null
    ? "此前的阶段与状态变更未保存，将从下一次修改开始记录。"
    : started > bookmark.createdAt ? `变更历史从 ${bookmarkDetailDate(started)} 开始记录，更早的变更未保存。` : "";
  return `<ol class="detail-record-timeline" aria-label="投递记录时间线">${timeline}</ol>${gap ? `<p class="detail-history-note">${escapeHtml(gap)}</p>` : ""}<p class="detail-history-updated">最近更新 <span>${escapeHtml(bookmarkDetailDate(bookmark.updatedAt))}</span></p>`;
}

function bookmarkDetailOverviewMarkup(bookmark) {
  const group = bookmarkGroups.find((item) => item.bookmarkIds.includes(bookmark.id));
  const url = bookmarkDetailUrl(bookmark.url);
  const rounds = bookmarkRounds(bookmarks, bookmark);
  const facts = [
    ["公司名称", bookmark.company || "待补充"], ["投递岗位", bookmark.position || "待补充"],
    ["工作地点", bookmark.location || "待补充"], ["企业类型", bookmarkDetailLabel(BOOKMARK_COMPANY_TYPE_OPTIONS, bookmark.companyType)],
    ["投递类型", bookmarkDetailLabel(BOOKMARK_APPLICATION_TYPE_OPTIONS, bookmark.applicationType)], ["所属分组", group?.name || "未分组"]
  ];
  return `<div class="detail-overview-grid"><div class="detail-overview-main">
      <section class="detail-card detail-profile-card"><div class="detail-card-heading"><h3>岗位档案</h3><button class="detail-text-button" type="button" data-detail-goto="information">编辑信息 <span aria-hidden="true">→</span></button></div>
        <dl class="detail-facts">${facts.map(([label, value]) => `<div><dt>${label}</dt><dd>${escapeHtml(value)}</dd></div>`).join("")}</dl>
        <div class="detail-source"><span>岗位原文</span>${url ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(url)}<span aria-hidden="true"> ↗</span></a>` : '<p>暂无链接，可在「编辑信息」中补充。</p>'}</div>
      </section>
      <section class="detail-card"><div class="detail-card-heading"><h3>备注与资料</h3>
        <button class="detail-text-button" type="button" data-detail-goto="notes">${bookmark.note ? "查看与编辑" : "添加备注"} <span aria-hidden="true">→</span></button>
        </div>
        ${bookmark.note ? `<div class="bookmark-note-preview detail-note-excerpt" role="region" aria-label="备注摘要" tabindex="0">${globalThis.OfferBookmarkNotes.render(bookmark.note, bookmark.noteImages)}</div>`
          : `<div class="detail-empty">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5M8 9h3M8 13h1M8 17h7"/><path d="m12 13 1-4 6-6a1.5 1.5 0 0 1 2 2l-6 7z"/></svg>
            <p>还没有备注。可记录岗位要求、联系方式，或粘贴面试通知截图。</p>
          </div>`}
      </section>
    </div><div class="detail-overview-aside">
      <section class="detail-card detail-status-card">
        <div class="detail-card-heading"><h3>投递进展</h3><button class="detail-text-button" type="button" data-detail-goto="progress">更新进展 <span aria-hidden="true">→</span></button></div>
        <div class="detail-current-stage"><strong>${escapeHtml(bookmarkDetailLabel(BOOKMARK_STAGE_OPTIONS, bookmark.stage))}</strong>${bookmarkPhaseBadge(bookmark.phase)}</div>
        <div class="detail-stage-strip" aria-hidden="true">${BOOKMARK_STAGE_OPTIONS.map(option => `<span${option.value === bookmark.stage ? ' class="is-current"' : ""}></span>`).join("")}</div>
      </section>
      ${rounds.length > 1 ? `<section class="detail-card"><div class="detail-card-heading"><h3>同岗位投递记录 · ${rounds.length} 轮</h3></div>
        <div class="detail-rounds">${rounds.map((row, i) => `<button type="button" data-detail-round="${escapeHtml(row.id)}" ${row.id === bookmark.id ? 'aria-current="true" disabled' : ""}>
          <strong>第 ${rounds.length - i} 轮${row.id === bookmark.id ? " · 当前" : " ↗"}</strong>
          <span>${escapeHtml(bookmarkRoundLabel(row))}</span></button>`).join("")}</div></section>` : ""}
      <section class="detail-card"><div class="detail-card-heading"><h3>记录时间线</h3></div>${bookmarkRecordHistoryMarkup(bookmark)}</section>
    </div></div>`;
}

function editorFormMarkup(bookmark) {
  const tabs = [["overview", "岗位概览"], ["interviews", "面试进展"]];
  return `
    <form class="bookmark-edit-form" data-edit-form="${escapeHtml(bookmark.id)}" novalidate>
      <div class="detail-tabs" role="tablist" aria-label="岗位详情内容">${tabs.map(([id, label], index) => `<button type="button" role="tab" id="bookmark-detail-tab-${id}" data-detail-tab="${id}" aria-controls="bookmark-detail-panel-${id}" aria-selected="${index === 0}" tabindex="${index === 0 ? 0 : -1}">${bookmarkDetailTabIcon(id)}${label}</button>`).join("")}</div>
      <div class="detail-scroll" data-detail-scroll>
      <section class="detail-tab-panel" role="tabpanel" id="bookmark-detail-panel-overview" data-detail-panel="overview" aria-labelledby="bookmark-detail-tab-overview" tabindex="0">
      <div data-detail-subview="summary"><div data-detail-overview>${bookmarkDetailOverviewMarkup(bookmark)}</div></div>
      <section data-detail-subview="information" aria-labelledby="bookmark-detail-heading-information" hidden>
      ${bookmarkEditHeading("information", "岗位信息")}
      <section class="bookmark-edit-section detail-card">
        <div class="bookmark-edit-grid">
          <label class="edit-field-full"><span>公司名称 <span class="required-mark">必填</span></span><input name="company" type="text" value="${escapeHtml(bookmark.company)}" autocomplete="off" aria-required="true" placeholder="填写完整公司名称" /></label>
          <label><span>投递岗位</span><input name="position" type="text" value="${escapeHtml(bookmark.position)}" autocomplete="off" placeholder="如：前端开发工程师" /></label>
          <label><span>工作地点</span><input name="location" type="text" value="${escapeHtml(bookmark.location)}" autocomplete="off" placeholder="如：上海 / 远程" /></label>
          <label class="edit-field-full"><span>投递链接</span><input name="url" type="url" value="${escapeHtml(bookmark.url)}" autocomplete="off" placeholder="https://…" /></label>
          <label><span>企业类型</span><select name="companyType">${bookmarkTypeSelectMarkup(BOOKMARK_COMPANY_TYPE_OPTIONS, bookmark.companyType)}</select></label>
          <label><span>投递类型</span><select name="applicationType">${bookmarkTypeSelectMarkup(BOOKMARK_APPLICATION_TYPE_OPTIONS, bookmark.applicationType)}</select></label>
        </div>
      </section>
      </section>
      <section data-detail-subview="progress" aria-labelledby="bookmark-detail-heading-progress" hidden>
      ${bookmarkEditHeading("progress", "投递进展")}
      <section class="bookmark-edit-section detail-card">
        <div class="bookmark-edit-grid">
          <label><span>当前阶段</span><select name="stage">${stageSelectMarkup(bookmark.stage)}</select></label>
          <label><span>记录状态</span><select name="phase">${phaseSelectMarkup(bookmark.phase)}</select></label>
        </div>
        <p class="detail-field-hint">保存后，阶段和状态的变化会显示在岗位概览的时间线中。</p>
      </section>
      <section class="bookmark-edit-section detail-card">
        <h4>阶段一览</h4><div data-detail-stages>${bookmarkDetailStagesMarkup(bookmark.stage)}</div>
        <p class="detail-field-hint">仅高亮当前阶段。各轮面试的安排与结果可在「面试进展」中记录。</p>
      </section>
      </section>
      <section data-detail-subview="notes" aria-labelledby="bookmark-detail-heading-notes" hidden>
      ${bookmarkEditHeading("notes", "备注与资料")}
      <section class="bookmark-edit-section detail-card detail-notes-card">
        <div class="bookmark-note-field"><textarea name="note" aria-label="备注" rows="12" placeholder="可以记录：&#10;&#10;## 岗位职责与要求&#10;粘贴岗位描述、技能要求或招聘截图…&#10;&#10;## 沟通与面试安排&#10;记录 HR 联系方式、面试时间、准备事项…&#10;&#10;## 面试复盘&#10;留下问题、反馈和下一步计划…">${escapeHtml(bookmark.note)}</textarea></div>
      </section></section>
      </section>
      <section class="detail-tab-panel" role="tabpanel" id="bookmark-detail-panel-interviews" data-detail-panel="interviews" aria-labelledby="bookmark-detail-tab-interviews" tabindex="0" hidden>
      <div data-interview-flow></div>
      </section>
      </div>
      <div class="bookmark-edit-actions">
        <span class="bookmarks-message" data-edit-message role="status" aria-live="polite">修改后自动保存在本机</span>
        <button class="ghost-button" type="button" data-edit-drawer-close>关闭</button>
        <button class="save-button" type="submit">立即保存</button>
      </div>
    </form>`;
}

function bookmarkFaviconUrl(value) {
  try {
    const page = new URL(value);
    if (!["http:", "https:"].includes(page.protocol)) return "";
    const icon = new URL(chrome.runtime.getURL("/_favicon/"));
    icon.searchParams.set("pageUrl", page.href);
    icon.searchParams.set("size", "32");
    return icon.href;
  } catch {
    return "";
  }
}

function bookmarkSiteIconUrl(value) {
  try {
    const page = new URL(value);
    return ["http:", "https:"].includes(page.protocol) ? new URL("/favicon.ico", page.origin).href : "";
  } catch {
    return "";
  }
}

function bookmarkIconMarkup(bookmark) {
  const src = bookmarkFaviconUrl(bookmark.url);
  const siteIcon = bookmarkSiteIconUrl(bookmark.url);
  const initial = (bookmark.company || "未命名公司").charAt(0);
  return `<span class="bookmark-icon-fallback" aria-hidden="true">${escapeHtml(initial)}</span>${src ? `<img class="bookmark-favicon" src="${escapeHtml(src)}" data-site-icon="${escapeHtml(siteIcon)}" alt="" draggable="false" decoding="async" referrerpolicy="no-referrer" hidden />` : ""}`;
}

async function bookmarkIconBytes(url) {
  const response = await fetch(url, { credentials: "omit" });
  if (!response.ok) throw new Error("无法读取浏览器缓存图标");
  return new Uint8Array(await response.arrayBuffer());
}

let defaultBookmarkIconBytes;
function loadDefaultBookmarkIconBytes() {
  if (!defaultBookmarkIconBytes) {
    // 只读本地缓存的默认图；保留的.invalid域名不发起外网请求。
    defaultBookmarkIconBytes = bookmarkIconBytes(bookmarkFaviconUrl("https://offerrich-favicon-missing.invalid/"))
      .catch((error) => { defaultBookmarkIconBytes = null; throw error; });
  }
  return defaultBookmarkIconBytes;
}

function tryNextBookmarkFavicon(image) {
  image.hidden = true;
  image.parentElement?.classList.remove("has-favicon");
  const siteIcon = image.dataset.siteIcon;
  if (siteIcon) {
    // 读取原网站自身的小图标，不使用第三方聚合服务；只能尝试一次。
    delete image.dataset.siteIcon;
    image.dataset.iconSource = "site";
    image.src = siteIcon;
  } else image.remove();
}

async function revealBookmarkFavicon(image) {
  const src = image.src;
  if (image.dataset.iconSource !== "site") {
    try {
      // 比较浏览器返回的原始PNG，不再要求Canvas能够读取像素。
      const [bytes, fallback] = await Promise.all([bookmarkIconBytes(src), loadDefaultBookmarkIconBytes()]);
      if (image.src !== src) return;
      if (!bytes.length || (bytes.length === fallback.length && bytes.every((value, index) => value === fallback[index]))) {
        tryNextBookmarkFavicon(image);
        return;
      }
    } catch {
      if (image.src === src) tryNextBookmarkFavicon(image);
      return;
    }
  }
  image.hidden = false;
  image.parentElement?.classList.add("has-favicon");
}

function checkBookmarkFaviconPermission() {
  if (!globalThis.chrome?.permissions?.contains) return;
  chrome.permissions.contains({ permissions: ["favicon"] }, (granted) => {
    const error = chrome.runtime.lastError;
    const status = document.querySelector("#bookmark-icon-status");
    if (!status) return;
    status.hidden = !error && granted;
    status.textContent = status.hidden ? "" : "浏览器缓存图标权限尚未生效，请到扩展管理页重新加载 OfferRich，再刷新本页。";
  });
}

function recordMenu(bookmark) {
  return `<div class="card-menu-wrap">
    <button class="stage-card-more" type="button" data-card-menu aria-expanded="false" aria-label="${escapeHtml(bookmark.company)}的更多操作">⋯</button>
    ${cardMenuMarkup(bookmark)}
  </div>`;
}

function renderCard(bookmark) {
  const company = bookmark.company || "未命名公司";
  const position = bookmark.position || "岗位待补充";
  const date = dateInputValue(new Date(bookmark.createdAt));
  const days = daysSince(bookmark.createdAt);
  const hasNote = Boolean(String(bookmark.note || "").trim());
  return `
    <article class="stage-card${hasNote ? " has-note" : ""}" draggable="true" data-drag-card data-id="${escapeHtml(bookmark.id)}">
      ${hasNote ? '<span class="stage-card-note-marker" title="此职位卡片有备注" aria-label="此职位卡片有备注"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4.5h14a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 19 16.5H11l-4.5 3v-3H5A1.5 1.5 0 0 1 3.5 15V6A1.5 1.5 0 0 1 5 4.5Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M7.5 9h9M7.5 12h6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg></span>' : ""}
      <div class="stage-card-head">
        <span class="stage-avatar" data-card-drag-handle aria-hidden="true">${bookmarkIconMarkup(bookmark)}</span>
        <div class="stage-card-titles" title="${escapeHtml(company)} · ${escapeHtml(position)}">
          <strong>${bookmark.url ? `<a class="stage-card-title-link" href="${escapeHtml(bookmark.url)}" target="_blank" rel="noopener noreferrer" draggable="false" title="打开投递页面">${escapeHtml(company)}</a>` : escapeHtml(company)}</strong>
          <span>${escapeHtml(position)}</span>
        </div>
        ${recordMenu(bookmark)}
      </div>
      ${bookmark.location ? `<div class="stage-card-loc">${PIN_SVG}<span title="${escapeHtml(bookmark.location)}">${escapeHtml(bookmark.location)}</span></div>` : ""}
      ${bookmarkTypeBadges(bookmark)}
      <div class="stage-card-foot">
        <time datetime="${date}" title="记录添加日期 · ${date}" aria-label="${date}"><span class="stage-card-year">${date.slice(0, 5)}</span>${date.slice(5)}</time>
        <span>${days ? `${days} 天前` : "24 小时内"}</span>
      </div>
    </article>`;
}

function bookmarkGroupId(id, groups = bookmarkGroups) {
  return groups.find((group) => group.bookmarkIds.includes(id))?.id || "";
}

function bookmarkGroupColorOptions(current = "") {
  return BOOKMARK_GROUP_COLOR_OPTIONS.map((option) => `<option value="${option.value}"${current === option.value ? " selected" : ""}>${option.label}</option>`).join("");
}

function bookmarkGroupColor(group) {
  return BOOKMARK_GROUP_COLOR_OPTIONS.find((option) => option.value === group.color)?.value || "slate";
}

function bookmarkGroupOwners(groups) {
  const owners = new Map();
  for (const group of groups) {
    for (const id of group.bookmarkIds) owners.set(id, group);
  }
  return owners;
}

function renderBookmarkGroupManager() {
  if (groupScope && !bookmarkGroups.some(g => g.id === groupScope)) groupScope = null;
  const groups = groupBookmarks(bookmarks, bookmarkGroups, { includeEmpty: true });
  const current = groups.find(g => g.id === groupScope);
  const needle = directorySearch.value.trim().toLowerCase();
  const entries = [groups.at(-1), ...groups.slice(0, -1)].filter(g => g.name.toLowerCase().includes(needle));
  const item = g => {
    const id = escapeHtml(g.id);
    return `<button type="button" class="directory-item" data-group-target="${id}" data-group-color="${g.id ? bookmarkGroupColor(g) : "slate"}"
      ${g.id ? `draggable="true" data-group-sort="${id}"` : ""} aria-pressed="${groupScope === g.id}" title="${escapeHtml(g.name)}">
      <i class="bookmark-group-swatch"></i><span>${escapeHtml(g.name)}</span><b>${g.cards.length}</b>
      ${g.id ? '<span class="directory-grip" aria-hidden="true">⠿</span>' : ""}</button>`;
  };
  bookmarkGroupManagerList.innerHTML = `<button class="directory-item" type="button" data-group-all aria-pressed="${groupScope === null}">
    <span>全部职位</span><b>${bookmarks.length}</b></button>` + (entries.map(item).join("") || '<p class="bookmark-group-hint">未找到分组</p>');
  const id = escapeHtml(groupScope || "");
  const name = escapeHtml(current?.name || "全部职位");
  const button = current?.id ? `<button type="button" data-group-title="${id}" title="编辑组名和颜色">${name}</button>` : name;
  const ranks = bookmarkGroups.map((g, i) => `<option value="${i}" ${g.id === groupScope ? "selected" : ""}>第 ${i+1} 位${i === 0 ? " · 置顶" : i === bookmarkGroups.length-1 ? " · 置底" : ""}</option>`);
  currentGroupPanel.innerHTML = current?.id && current.id === renamingBookmarkGroupId
    ? `<form class="bookmark-group-title-form" data-group-rename="${id}">
        <input name="groupName" aria-label="分组名称" maxlength="40" value="${name}" required />
        <select name="groupColor" aria-label="分组颜色">${bookmarkGroupColorOptions(current.color)}</select>
        <button class="save-button" type="submit">保存</button><button class="ghost-button" type="button" data-group-rename-cancel>取消</button>
      </form>`
    : `<h3>${button}<small>${current?.cards.length ?? bookmarks.length} 个职位</small></h3>${current?.id ? `<div class="group-actions">
        <select data-position="${id}" aria-label="调整分组位置">${ranks.join("")}</select>
        <button type="button" data-group-title="${id}">编辑</button><button type="button" data-group-delete="${id}">删除分组</button></div>` : ""}`;
  renderBookmarkGroupRecords();
}

function syncGroupSelection() {
  const all = document.querySelector("#group-select-all");
  all.checked = groupResults.length > 0 && groupSelection.size === groupResults.length;
  all.indeterminate = groupSelection.size > 0 && !all.checked;
  all.disabled = !groupResults.length;
  const batch = document.querySelector("#group-batch");
  batch.disabled = !groupSelection.size;
  batch.textContent = groupSelection.size ? `移至分组（${groupSelection.size}）` : "移至分组";
  document.querySelector("#view-bookmark-groups [data-tracker-undo]").hidden = !trackerUndo.length;
  bookmarkGroupRecords.querySelectorAll("[data-group-check]").forEach(box => {
    box.checked = groupSelection.has(box.value);
    box.closest(".group-job").classList.toggle("is-checked", box.checked);
  });
}

function renderBookmarkGroupRecords() {
  const owners = bookmarkGroupOwners(bookmarkGroups);
  groupResults = filterBookmarks(bookmarks, { query: bookmarkGroupSearch.value })
    .filter(row => groupScope === null || (owners.get(row.id)?.id || "") === groupScope);
  const visible = new Set(groupResults.map(row => row.id));
  for (const id of groupSelection) if (!visible.has(id)) groupSelection.delete(id);
  bookmarkGroupRecords.innerHTML = groupResults.map(row => {
    const group = owners.get(row.id);
    const id = escapeHtml(row.id);
    const title = escapeHtml(row.company || "未命名公司");
    const job = escapeHtml([row.position || "岗位待补充",row.location].filter(Boolean).join(" · "));
    return `<div class="group-job">
      <input type="checkbox" data-group-check value="${id}" aria-label="选择${title} · ${job}" />
      <button class="group-job-title" type="button" draggable="true" data-group-record="${id}" aria-haspopup="dialog" title="${title} · ${job}">
        <span class="directory-grip" aria-hidden="true">⠿</span><span><strong>${title}</strong><small>${job}</small></span></button>
      ${stageBadge(row.stage)}
      <button type="button" class="group-owner" data-group-move="${id}" data-group-color="${group ? bookmarkGroupColor(group) : "slate"}" title="移至分组">
        <i class="bookmark-group-swatch"></i><span>${escapeHtml(group?.name || "未分组")}</span></button>
    </div>`;
  }).join("") || `<div class="group-empty">${bookmarkGroupSearch.value ? "没有匹配的职位" : groupScope ? "这个分组还没有职位。可从全部职位中选择，移到此组。" : "暂无职位"}</div>`;
  syncGroupSelection();
}

function scrollGroupDirectory(y) {
  const box = bookmarkGroupManagerList.getBoundingClientRect();
  const inset = Math.min(50, box.height / 4);
  groupScrollSpeed = Math.sign(y - (box.top + box.bottom) / 2) *
    Math.ceil(Math.max(0, inset - Math.min(y - box.top, box.bottom - y)) / 4);
  if (groupScrollFrame || !groupScrollSpeed) return;
  function step() {
    groupScrollFrame = 0;
    if (!groupScrollSpeed || !groupDragTarget) return;
    const before = bookmarkGroupManagerList.scrollTop;
    bookmarkGroupManagerList.scrollTop += groupScrollSpeed;
    if (bookmarkGroupManagerList.scrollTop !== before) groupScrollFrame = requestAnimationFrame(step);
  }
  groupScrollFrame = requestAnimationFrame(step);
}

function clearGroupDragState() {
  draggedGroupRecordId = "";
  draggedBookmarkGroupId = "";
  groupDragTarget?.classList.remove("is-drag-over");
  groupDragTarget?.classList.remove("is-sort-before", "is-sort-after");
  groupDragTarget = null;
  groupScrollSpeed = 0;
  if (groupScrollFrame) cancelAnimationFrame(groupScrollFrame);
  groupScrollFrame = 0;
  bookmarkGroupManagerList.querySelectorAll(".is-dragging").forEach(el => el.classList.remove("is-dragging"));
  bookmarkGroupRecords.querySelectorAll(".is-dragging").forEach((card) => card.classList.remove("is-dragging"));
}

function closeBookmarkGroupRename() {
  const id = renamingBookmarkGroupId;
  renamingBookmarkGroupId = "";
  renderBookmarkGroupManager();
  [...currentGroupPanel.querySelectorAll("[data-group-title]")].find((button) => button.dataset.groupTitle === id)?.focus();
}

function bookmarkGroupSortAfter(target, event) {
  const rect = target.getBoundingClientRect();
  return event.clientY >= rect.top + rect.height / 2;
}

function finishGroupDrag() {
  clearGroupDragState();
  // 原生拖动结束后可能紧接着产生点击，避免误开编辑面板。
  window.setTimeout(() => { suppressGroupCardClick = false; }, 0);
}

function renderBookmarkGroups(groups, scope) {
  return groups.map((group, index) => {
    const panelId = `bookmark-group-${scope}-${index}`;
    const heading = group.id
      ? `<button class="bookmark-group-toggle" type="button" data-group-toggle="${escapeHtml(group.id)}" aria-expanded="${!group.collapsed}" aria-controls="${panelId}"><span aria-hidden="true">${group.collapsed ? "▸" : "▾"}</span><i class="bookmark-group-swatch" aria-hidden="true"></i><span class="bookmark-group-title">${escapeHtml(group.name)}</span><b>${group.cards.length}</b></button>`
      : `<div class="bookmark-group-toggle"><span class="bookmark-group-title">未分组</span><b>${group.cards.length}</b></div>`;
    const content = group.collapsed ? "" : group.cards.length
      ? group.cards.map(card => renderCard(card)).join("")
      : '<div class="bookmark-group-empty">暂无记录</div>';
    return `<section class="bookmark-card-group" data-group-color="${group.id ? bookmarkGroupColor(group) : "slate"}" aria-label="${escapeHtml(group.name)}分组，${group.cards.length}条记录">${heading}<div class="bookmark-group-body" id="${panelId}"${group.collapsed ? " hidden" : ""}>${content}</div></section>`;
  }).join("");
}

// 目录、看板拖动和换组撤销共用队列，避免相邻两次修改相互覆盖。
function queueBookmarkChange(action, label) {
  bookmarkGroupSaveQueue = bookmarkGroupSaveQueue.then(async () => {
    bookmarkGroupsSaving = true;
    try {
      await action();
      return true;
    } catch (error) {
      const message = `${label}保存失败：${error.message}`;
      if (moveDialog.open) moveDialog.querySelector("[role=alert]").textContent = message;
      else setBookmarkMessage(message, true);
      return false;
    } finally {
      bookmarkGroupsSaving = false;
    }
  });
  return bookmarkGroupSaveQueue;
}

function updateBookmarkGroups(update, notice = "", updateRecords = null) {
  return queueBookmarkChange(async () => {
    const next = update(bookmarkGroups);
    const nextRecords = updateRecords ? updateRecords(bookmarks) : bookmarks;
    if (next === bookmarkGroups && nextRecords === bookmarks) return;
    if (updateRecords) await saveBookmarkBoardState(nextRecords);
    else await saveBookmarkGroups(next);
    bookmarkGroups = next;
    if (updateRecords) bookmarks = nextRecords;
    renderBookmarks();
    if (notice) setBookmarkMessage(notice);
  }, updateRecords ? "进度" : "分组");
}

// 移动和撤销只写分组关系，保留飞书刚刚同步到本机的其他字段。
function saveGroupMoves(edits, undo = false) {
  return queueBookmarkChange(async () => {
    if (undo && edits !== trackerUndo) return;
    // 连续拖动从前一笔的保存结果开始。弹窗和撤销则核对打开时的快照。
    const before = bookmarkGroupOwners(bookmarkGroups);
    const [records, groups] = await Promise.all([loadBookmarks(), loadBookmarkGroups()]);
    const owners = bookmarkGroupOwners(groups);
    const jobs = new Set(records.map(record => record.id));
    const targets = new Set(groups.map(group => group.id));
    const moved = new Set();
    const additions = new Map();
    const inverse = [];
    for (const { id, expected, value } of edits) {
      if (!jobs.has(id)) throw new Error("职位已不存在，请重新选择。");
      if (value && !targets.has(value)) throw new Error("目标分组已不存在，请重新选择。");
      const current = owners.get(id)?.id || "";
      if (current !== (expected ?? before.get(id)?.id ?? "")) throw new Error("职位已在其他页面换组，请核对最新分组。");
      if (current === value || moved.has(id)) continue;
      moved.add(id);
      if (!additions.has(value)) additions.set(value, []);
      additions.get(value).push(id);
      inverse.push({ id, expected: value, value: current });
    }
    const next = moved.size ? groups.map(group => ({
      ...group,
      bookmarkIds: group.bookmarkIds.filter(id => !moved.has(id)).concat(additions.get(group.id) || [])
    })) : groups;
    if (moved.size) {
      await saveBookmarkGroups(next);
      trackerUndo = undo ? [] : inverse;
    }
    bookmarks = records;
    bookmarkGroups = next;
    groupSelection.clear();
    renderBookmarks();
    if (moved.size) setBookmarkMessage(undo ? "已撤销上次换组" : `已为 ${moved.size} 个职位更新分组`);
  }, "分组");
}

function undoTrackerEdit() {
  if (trackerUndo.length) void saveGroupMoves(trackerUndo, true);
}

function groupMoveTargets(ids) {
  const owners = bookmarkGroupOwners(bookmarkGroups);
  return ids.map(id => ({ id, expected: owners.get(id)?.id || "" }));
}

function moveBookmarkToGroup(id, groupId) {
  const ids = groupSelection.has(id) ? [...groupSelection] : [id];
  return saveGroupMoves(ids.map(id => ({ id, value: groupId })));
}

function renderBoardColumn(option, groups, byWait = false) {
  const rows = groups.map(group => ({ ...group, cards: group.cards.filter(card => card.stage === option.value) }))
    .filter(group => group.cards.length);
  const count = rows.reduce((sum, group) => sum + group.cards.length, 0);
  const body = byWait && option.value === "submitted" ? renderWaitingGroups(rows.flatMap(group => group.cards))
    : renderBookmarkGroups(rows, option.value);
  return `<section class="board-col" data-drop-stage="${option.value}" aria-label="${escapeHtml(option.label)}阶段">
    <header class="board-col-head">${stageBadge(option.value)}<b>${count}</b></header>
    <div class="board-col-body">${body || '<div class="stage-empty">暂无职位</div>'}</div>
  </section>`;
}

function renderWaitingGroups(cards) {
  const buckets = ["不足 7 天", "7–13 天", "14–29 天", "30 天及以上", "时间未记录"].map(label => ({ label, cards: [] }));
  for (const card of cards) {
    const at = card.history.findLast(event => event.type === "stage" && event.to === "submitted")?.at
      ?? (card.historyStartedAt === card.createdAt ? card.createdAt : null);
    const days = at && daysSince(at);
    buckets[!at ? 4 : days < 7 ? 0 : days < 14 ? 1 : days < 30 ? 2 : 3].cards.push(card);
  }
  return buckets.map(({label, cards}, i) => !cards.length ? "" : `<details class="wait-block" data-wait="${i}" ${i < 2 ? "open" : ""}>
    <summary>${label}<b>${cards.length}</b></summary><div class="bookmark-group-body">${cards.map(renderCard).join("")}</div>
  </details>`).join("");
}

// 此视图只做预览，计数、阶段展开和导出都使用未截断的筛选结果。
function renderFollowBoard(stages, visible, expanded) {
  const columns = stages.map(s => ({ ...s, cards:visible.filter(row => row.stage === s.value) }));
  const early = columns.filter(s => s.value === "collected" || s.value === "submitted");
  const lanes = columns.filter(s => !early.includes(s));
  const totals = early.map(s => `<button type="button" class="follow-total" data-stage="${s.value}" data-follow-stage="${s.value}" data-drop-stage="${s.value}">
    ${stageBadge(s.value)}<b>${s.cards.length}</b><span>查看全部</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" fill="none" stroke="currentColor" stroke-width="2"/></svg>
  </button>`).join("");
  const fallback = !lanes.some(s => s.cards.length);
  const recent = fallback ? early.find(s => s.value === "submitted" && s.cards.length) || early.find(s => s.cards.length) : null;
  const grid = lanes.map(s => {
    const open = expanded.has(s.value);
    const limit = 4;
    return `<section class="follow-lane" data-drop-stage="${s.value}" aria-label="${s.label}阶段">
      <header><button type="button" data-follow-stage="${s.value}" title="查看全部${s.label}">${stageBadge(s.value)}<b>${s.cards.length}</b></button>
        ${s.cards.length > limit ? `<button class="follow-more" type="button" data-follow-more="${s.value}" aria-expanded="${open}">${open ? "收起" : "展开全部"}</button>` : ""}
      </header>
      ${s.cards.length ? `<div class="follow-cards">${(open ? s.cards : s.cards.slice(0, limit)).map(renderCard).join("")}</div>`
        : recent ? "" : '<div class="stage-empty">暂无职位</div>'}
    </section>`;
  }).join("");
  return `${totals ? `<div class="follow-totals">${totals}</div>` : ""}
    ${recent ? `<section class="follow-recent"><h3>最近更新 · ${recent.label}</h3>
      <div>${recent.cards.slice(0, 3).map(renderCard).join("")}</div></section>` : ""}
    ${grid ? `<div class="follow-lanes">${grid}</div>` : ""}`;
}

function offerWheatMarkup() {
  return '<span class="offer-wheat" aria-hidden="true"></span>';
}

function renderOfferShowcase(cards) {
  const wheat = offerWheatMarkup();
  const content = cards.map((bookmark) => {
    const company = bookmark.company || "未命名公司";
    const phase = BOOKMARK_PHASE_OPTIONS.find((option) => option.value === bookmark.phase)?.label || "";
    const date = new Date(bookmark.updatedAt).toLocaleDateString("zh-CN");
    return `<article class="offer-award-card" data-offer-card data-id="${escapeHtml(bookmark.id)}">
      <div class="offer-company-row">
        <span class="stage-avatar" aria-hidden="true">${bookmarkIconMarkup(bookmark)}</span>
        <div class="card-menu-wrap"><button class="stage-card-more" type="button" data-card-menu aria-label="更多操作">⋯</button>${cardMenuMarkup(bookmark)}</div>
      </div>
      <div class="offer-award-seal">${wheat}<div><span class="offer-company-name">${bookmark.url ? `<a class="stage-card-title-link" href="${escapeHtml(bookmark.url)}" target="_blank" rel="noopener noreferrer" draggable="false">${escapeHtml(company)}</a>` : escapeHtml(company)}</span><strong>已获录用</strong></div></div>
      <h3 class="offer-position">${escapeHtml(bookmark.position || "岗位待补充")}</h3>
      <div class="offer-details">${PIN_SVG}<span>${escapeHtml(bookmark.location || "地点待补充")}</span><span class="offer-phase">${escapeHtml(phase)}</span></div>
      ${bookmarkTypeBadges(bookmark)}
      ${bookmark.note ? '<span class="offer-note" title="此岗位有备注" aria-label="此岗位有备注">✎</span>' : ""}
      <footer class="offer-card-foot"><span>更新于 ${escapeHtml(date)}</span><button type="button" data-bookmark-edit="${escapeHtml(bookmark.id)}">查看岗位 <span aria-hidden="true">↗</span></button></footer>
    </article>`;
  }).join("");
  return `<header class="offer-showcase-head"><div><span class="offer-showcase-kicker">收获时刻</span><h2>我的 Offer</h2><p>已获得的岗位，值得好好珍藏。</p></div><span class="offer-showcase-total"><b>${cards.length}</b> 份 Offer</span></header>${cards.length ? `<div class="offer-award-grid">${content}</div>` : `<div class="offer-showcase-empty"><div class="offer-award-seal">${wheat}<div><span>OFFER</span></div></div><h3>暂未展示 Offer</h3><p>可调整筛选条件，或将已获录用的岗位移入这里。</p></div>`}`;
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

// 单个日历面板的状态：当前显示月份、当前视图（日期 / 月份 / 年份）和年份页起始年。
// 投递记录与编辑简历各持有一份 { start, end }，导航、切换视图和选中逻辑完全共用。
const CALENDAR_VIEW_DAYS = "days";
const CALENDAR_VIEW_MONTHS = "months";
const CALENDAR_VIEW_YEARS = "years";
const CALENDAR_YEAR_PAGE = 12;

function calendarYearPageStart(year) {
  return Math.floor(year / CALENDAR_YEAR_PAGE) * CALENDAR_YEAR_PAGE;
}

function makeCalendarPanelState(month) {
  const base = startOfMonth(month);
  return { month: base, view: CALENDAR_VIEW_DAYS, yearPage: calendarYearPageStart(base.getFullYear()) };
}

function resetCalendarState(calendar, startValue, endValue) {
  const selectedStart = parseDateInputValue(startValue);
  const selectedEnd = parseDateInputValue(endValue);
  const current = startOfMonth(selectedStart || selectedEnd || new Date());
  const startMonth = selectedStart ? startOfMonth(selectedStart) : selectedEnd ? addCalendarMonths(startOfMonth(selectedEnd), -1) : current;
  const endMonth = selectedEnd ? startOfMonth(selectedEnd) : addCalendarMonths(current, 1);
  calendar.start = makeCalendarPanelState(startMonth);
  calendar.end = makeCalendarPanelState(endMonth);
}

// 导航步长随视图变化：日期视图翻月、翻年；月份视图翻年；年份视图整页翻 12 年。
const CALENDAR_NAV_STEPS = {
  [CALENDAR_VIEW_DAYS]: { prev: ["month", -1], next: ["month", 1], "prev-year": ["year", -1], "next-year": ["year", 1] },
  [CALENDAR_VIEW_MONTHS]: { prev: ["year", -1], next: ["year", 1], "prev-year": ["year", -1], "next-year": ["year", 1] },
  [CALENDAR_VIEW_YEARS]: { prev: ["page", -CALENDAR_YEAR_PAGE], next: ["page", CALENDAR_YEAR_PAGE], "prev-year": ["page", -CALENDAR_YEAR_PAGE], "next-year": ["page", CALENDAR_YEAR_PAGE] }
};

function shiftCalendarPanel(panel, action) {
  const step = CALENDAR_NAV_STEPS[panel.view]?.[action];
  if (!step) return;
  const [unit, amount] = step;
  if (unit === "month") panel.month = addCalendarMonths(panel.month, amount);
  else if (unit === "year") panel.month = new Date(panel.month.getFullYear() + amount, panel.month.getMonth(), 1);
  else panel.yearPage += amount;
}

function openCalendarPanelView(panel, view) {
  if (panel.view === view) return;
  panel.view = view;
  if (view === CALENDAR_VIEW_YEARS) panel.yearPage = calendarYearPageStart(panel.month.getFullYear());
}

function pickCalendarPanelMonth(panel, monthNumber) {
  panel.month = new Date(panel.month.getFullYear(), monthNumber - 1, 1);
  panel.view = CALENDAR_VIEW_DAYS;
}

function pickCalendarPanelYear(panel, year) {
  panel.month = new Date(year, panel.month.getMonth(), 1);
  panel.view = CALENDAR_VIEW_MONTHS;
}

function resetBookmarkCalendarMonths() {
  resetCalendarState(bookmarkCalendar, bookmarkFrom.value, bookmarkTo.value);
}

// 双月历网格与投递记录/简历编辑器共用：这里只负责按「开始值 + 结束值」画出可点击日期格，
// 不读取任何具体控件的状态，调用方传入值即可，避免两套日历各写一份选中/区间/禁用逻辑。
// side 有三种：start / end 是起止日期弹层的左右面板，single 是单日期弹层。
// 单日期没有区间，也不存在“早于开始时间要置灰”的约束，选中值统一从 startValue 传入。
function calendarCellMarkup({ side, date, startValue = "", endValue = "" }) {
  const value = dateInputValue(date);
  const single = side === "single";
  const selectedValue = side === "end" ? endValue : startValue;
  const hasRange = !single && startValue && endValue;
  const inRange = hasRange && value > startValue && value < endValue;
  const beforeStart = side === "end" && startValue && value < startValue;
  const classes = ["calendar-day"];
  if (value === selectedValue) classes.push("is-selected");
  if (inRange) classes.push("is-in-range");
  const label = single ? "日期" : side === "start" ? "开始日期" : "结束日期";
  return `<button class="${classes.join(" ")}" type="button" role="gridcell" data-calendar-date="${value}" data-calendar-side="${side}"${beforeStart ? " disabled aria-disabled=\"true\"" : ""} aria-label="${label} ${value}"${value === selectedValue ? " aria-pressed=\"true\"" : ""}>${date.getDate()}</button>`;
}

function calendarGridMarkup({ month, side, startValue = "", endValue = "" }) {
  const firstDayOffset = (month.getDay() + 6) % 7;
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells = [];
  for (let index = 0; index < 42; index += 1) {
    const dayNumber = index - firstDayOffset + 1;
    if (dayNumber < 1 || dayNumber > daysInMonth) {
      cells.push('<span class="calendar-empty" aria-hidden="true"></span>');
      continue;
    }
    cells.push(calendarCellMarkup({ side, date: new Date(month.getFullYear(), month.getMonth(), dayNumber), startValue, endValue }));
  }
  return cells.join("");
}

// 月份 / 年份选择格：与日期格共用同一个 .calendar-grid 容器，靠 is-picker-grid 切成 4 列。
function calendarMonthGridMarkup(side, month) {
  const selected = month.getMonth() + 1;
  return Array.from({ length: 12 }, (_, index) => {
    const value = index + 1;
    return `<button class="calendar-month${value === selected ? " is-selected" : ""}" type="button" data-calendar-month="${value}" data-calendar-side="${side}" aria-label="${month.getFullYear()}年${value}月"${value === selected ? " aria-pressed=\"true\"" : ""}>${value}月</button>`;
  }).join("");
}

function calendarYearGridMarkup(side, panel) {
  const selected = panel.month.getFullYear();
  return Array.from({ length: CALENDAR_YEAR_PAGE }, (_, index) => {
    const value = panel.yearPage + index;
    return `<button class="calendar-year${value === selected ? " is-selected" : ""}" type="button" data-calendar-year="${value}" data-calendar-side="${side}" aria-label="${value}年"${value === selected ? " aria-pressed=\"true\"" : ""}>${value}</button>`;
  }).join("");
}

function calendarPanelBodyMarkup({ side, panel, startValue, endValue }) {
  if (panel.view === CALENDAR_VIEW_MONTHS) return calendarMonthGridMarkup(side, panel.month);
  if (panel.view === CALENDAR_VIEW_YEARS) return calendarYearGridMarkup(side, panel);
  return calendarGridMarkup({ month: panel.month, side, startValue, endValue });
}

// 头部与网格外观随视图切换：日期视图保留星期行和单月网格，月份/年份视图换成 4 列选择格，
// 年份视图下标题显示整页区间，标题按钮在对应视图里不可再点。
function syncCalendarPanelChrome({ panelElement, grid, panel }) {
  if (!panelElement) return;
  const monthView = panel.view === CALENDAR_VIEW_MONTHS;
  const yearView = panel.view === CALENDAR_VIEW_YEARS;
  panelElement.classList.toggle("is-month-view", monthView);
  panelElement.classList.toggle("is-year-view", yearView);
  if (grid) grid.classList.toggle("is-picker-grid", monthView || yearView);
  const weekdays = panelElement.querySelector(".calendar-weekdays");
  if (weekdays) weekdays.hidden = monthView || yearView;
  const yearLabel = panelElement.querySelector("[data-calendar-year-label]");
  if (yearLabel) {
    yearLabel.textContent = yearView ? `${panel.yearPage} - ${panel.yearPage + CALENDAR_YEAR_PAGE - 1}` : `${panel.month.getFullYear()}年`;
  }
  const monthLabel = panelElement.querySelector("[data-calendar-month-label]");
  if (monthLabel) monthLabel.textContent = `${panel.month.getMonth() + 1}月`;
}

// 双月历的「视图操作」点击分发：翻页、切换月份/年份视图、选月、选年。
// 这些只改变面板显示，不写资料值，所以两个弹层共用；命中返回 true，调用方刷新渲染即可。
// 选日期由各自的 selectBookmarkDate / selectResumeDate 处理。
function handleCalendarPanelViewClick(event, calendar) {
  const navButton = event.target.closest("[data-calendar-nav]");
  if (navButton) {
    shiftCalendarPanel(calendar[navButton.dataset.calendarSide], navButton.dataset.calendarNav);
    return true;
  }
  const toggleButton = event.target.closest("[data-calendar-toggle]");
  if (toggleButton) {
    const panel = calendar[toggleButton.dataset.calendarSide];
    openCalendarPanelView(panel, toggleButton.dataset.calendarToggle === "years" ? CALENDAR_VIEW_YEARS : CALENDAR_VIEW_MONTHS);
    return true;
  }
  const monthButton = event.target.closest("[data-calendar-month]");
  if (monthButton) {
    pickCalendarPanelMonth(calendar[monthButton.dataset.calendarSide], Number(monthButton.dataset.calendarMonth));
    return true;
  }
  const yearButton = event.target.closest("[data-calendar-year]");
  if (yearButton) {
    pickCalendarPanelYear(calendar[yearButton.dataset.calendarSide], Number(yearButton.dataset.calendarYear));
    return true;
  }
  return false;
}

// 只接受内部侧位。投递筛选保留原有 ID，动态弹层按各自容器定位，避免重复 ID。
function calendarPanelMarkup(side, bookmark = false) {
  const prefix = side === "start" ? "开始" : side === "end" ? "结束" : "";
  const label = prefix ? prefix + "时间" : "";
  const labelId = `bookmark-${side}-calendar-label`;
  const title = bookmark ? `aria-labelledby="${labelId}"` : `aria-label="${label || "日期"}"`;
  const grid = bookmark ? `id="bookmark-calendar-${side}"` : `data-resume-calendar-grid="${side}"`;
  return `
    <section class="date-picker-panel" ${title}>
      ${label ? `<div class="date-picker-panel-label"${bookmark ? ` id="${labelId}"` : ""}>${label}</div>` : ""}
      <div class="date-picker-panel-head">
        <button class="date-picker-nav" type="button" data-calendar-nav="prev-year" data-calendar-side="${side}" aria-label="${label}上一年">«</button>
        <button class="date-picker-nav" type="button" data-calendar-nav="prev" data-calendar-side="${side}" aria-label="${label}上个月">‹</button>
        <div class="date-picker-panel-title">
          <button class="date-picker-title" type="button" data-calendar-toggle="years" data-calendar-side="${side}" data-calendar-year-label aria-label="选择${prefix}年份"></button>
          <button class="date-picker-title" type="button" data-calendar-toggle="months" data-calendar-side="${side}" data-calendar-month-label aria-label="选择${prefix}月份"></button>
        </div>
        <button class="date-picker-nav" type="button" data-calendar-nav="next" data-calendar-side="${side}" aria-label="${label}下个月">›</button>
        <button class="date-picker-nav" type="button" data-calendar-nav="next-year" data-calendar-side="${side}" aria-label="${label}下一年">»</button>
      </div>
      <div class="calendar-weekdays" aria-hidden="true"><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span><span>日</span></div>
      <div class="calendar-grid" role="grid" aria-label="${prefix}日期日历" ${grid}></div>
    </section>`;
}

function resumePickerMarkup(single) {
  return `
    <div class="date-range-picker-head">
      <strong>${single ? "选择日期" : "选择起止日期"}</strong>
      <button class="date-picker-close" type="button" data-resume-picker-close aria-label="关闭日期选择器">×</button>
    </div>
    <div class="date-picker-panels${single ? " is-single" : ""}">
      ${single ? calendarPanelMarkup("single") : calendarPanelMarkup("start") + calendarPanelMarkup("end")}
    </div>
    <div class="date-picker-footer">
      <span data-resume-picker-hint></span>
      <div>
        <button class="ghost-button" type="button" data-resume-picker-clear>清除日期</button>
        <button class="save-button" type="button" data-resume-picker-done>完成</button>
      </div>
    </div>`;
}

function renderCalendarPanel(grid, side, panel, startValue, endValue = "") {
  grid.innerHTML = calendarPanelBodyMarkup({ side, panel, startValue, endValue });
  syncCalendarPanelChrome({ panelElement: grid.closest(".date-picker-panel"), grid, panel });
}

function renderSingleDatePicker(picker, panel, value) {
  renderCalendarPanel(picker.querySelector('[data-resume-calendar-grid="single"]'), "single", panel, value);
  picker.querySelector("[data-resume-picker-hint]").textContent = value || "请选择日期";
  picker.querySelector("[data-resume-picker-clear]").disabled = !value;
}

function dateRangeHint(start, end) {
  if (end && !start) return "请选择开始时间";
  return start && end ? `${start} 至 ${end}` : start ? "请选择结束时间" : "先选开始时间，再选结束时间";
}

function syncDateRangeDisplay() {
  bookmarkFromDisplay.textContent = bookmarkFrom.value || "开始日期";
  bookmarkToDisplay.textContent = bookmarkTo.value || "结束日期";
  bookmarkFromDisplay.classList.toggle("has-value", Boolean(bookmarkFrom.value));
  bookmarkToDisplay.classList.toggle("has-value", Boolean(bookmarkTo.value));
  bookmarkFromDisplay.setAttribute("aria-label", bookmarkFrom.value ? `开始日期 ${bookmarkFrom.value}` : "选择开始日期");
  bookmarkToDisplay.setAttribute("aria-label", bookmarkTo.value ? `结束日期 ${bookmarkTo.value}` : "选择结束日期");
}

function renderDatePicker() {
  const panels = bookmarkDatePicker.querySelector(".date-picker-panels");
  if (!panels.firstElementChild) {
    panels.innerHTML = calendarPanelMarkup("start", true) + calendarPanelMarkup("end", true);
  }
  if (!bookmarkCalendar.start || !bookmarkCalendar.end) resetBookmarkCalendarMonths();
  for (const side of ["start", "end"]) {
    renderCalendarPanel(panels.querySelector(`#bookmark-calendar-${side}`), side, bookmarkCalendar[side], bookmarkFrom.value, bookmarkTo.value);
  }
  bookmarkDatePickerHint.textContent = dateRangeHint(bookmarkFrom.value, bookmarkTo.value);
}

function openBookmarkDatePicker(trigger) {
  resetBookmarkCalendarMonths();
  renderDatePicker();
  bookmarkDatePicker.hidden = false;
  bookmarkDateRangePicker.classList.add("is-open");
  bookmarkDatePicker.querySelector(".date-picker-panels").scrollTop = 0;
  revealDatePicker(bookmarkDatePicker);
  if (trigger === bookmarkToDisplay) revealEndCalendar(bookmarkDatePicker);
}

function closeBookmarkDatePicker() {
  bookmarkDatePicker.hidden = true;
  bookmarkDateRangePicker.classList.remove("is-open");
}

function clearBookmarkDateRange(side) {
  if (side !== "to") bookmarkFrom.value = "";
  if (side !== "from") bookmarkTo.value = "";
  resetBookmarkCalendarMonths();
  syncDateRangeDisplay();
  renderDatePicker();
  bookmarkDatePicker.querySelector(".date-picker-panels").scrollTop = 0;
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
  if (side === "start" && !bookmarkTo.value) revealEndCalendar(bookmarkDatePicker);
  if (side === "end" && bookmarkFrom.value && bookmarkTo.value) closeBookmarkDatePicker();
}

// 同一时间只有一个简历日期弹层。每次打开时绑定当前资料行，重建表单前销毁。
let resumeDatePicker = null;

function alignDatePicker(picker, container) {
  picker.classList.remove("is-flipped");
  const rect = container.getBoundingClientRect();
  if (rect.left + picker.offsetWidth > window.innerWidth - 16) picker.classList.add("is-flipped");
  if (picker !== resumeDatePicker?.picker) return;
  const header = document.querySelector(".topbar").getBoundingClientRect().bottom;
  const space = picker.offsetHeight + 20;
  picker.classList.toggle("opens-above", window.innerHeight - rect.bottom < space && rect.top - header >= space);
}

function openResumeDatePicker(trigger) {
  const single = trigger.hasAttribute("data-resume-day-trigger");
  const container = trigger.closest(single ? ".field" : ".date-range");
  const { section, index, field } = trigger.dataset;
  const schema = RESUME_SCHEMA.find(entry => entry.id === section);
  const item = schema?.repeatable ? state[section]?.[Number(index)] : state[section];
  if (!container || !schema || !item || !Object.hasOwn(item, field)) return;
  closeResumeDatePickers();
  const picker = document.createElement("div");
  picker.className = single ? "date-range-picker resume-day-picker" : "date-range-picker resume-date-range-picker";
  picker.innerHTML = resumePickerMarkup(single);
  picker.hidden = true;
  container.appendChild(picker);
  resumeDatePicker = { picker, container, trigger, item, field, single, calendar: {},
    placeholder: schema.fields.find(entry => entry.id === field)?.placeholder || "选择日期" };
  resetResumeCalendar();
  renderResumeDatePicker();
  picker.hidden = false;
  container.classList.add("is-open");
  alignDatePicker(picker, container);
  revealDatePicker(picker);
  if (trigger.dataset.subfield === "endDate") revealEndCalendar(picker);
}

function revealDatePicker(picker) {
  // 两侧都放不下时，只滚动到露出日历底部。窗口缩放时不主动移动页面。
  const overflow = picker.getBoundingClientRect().bottom + 12 - window.innerHeight;
  if (overflow > 0) window.scrollBy({ top: Math.ceil(overflow), behavior: "instant" });
}

// 窄屏时两个日历上下排列，只移动日历内部，不改变日期或页面上的焦点。
function revealEndCalendar(picker) {
  const panels = picker.querySelector(".date-picker-panels");
  if (panels.scrollHeight > panels.clientHeight) {
    const offset = panels.lastElementChild.offsetTop - panels.firstElementChild.offsetTop;
    if (offset > 0) panels.scrollTop = offset;
  }
}

function closeResumeDatePickers() {
  if (!resumeDatePicker) return;
  const { picker, container } = resumeDatePicker;
  container.classList.remove("is-open");
  picker.remove();
  resumeDatePicker = null;
}

function resetResumeCalendar() {
  const { single, calendar, item, field } = resumeDatePicker;
  if (single) {
    calendar.single = makeCalendarPanelState(parseDateInputValue(item[field]) || new Date());
  } else {
    if (!item[field] || typeof item[field] !== "object") item[field] = { startDate: "", endDate: "", endDatePresent: false };
    resetCalendarState(calendar, item[field].startDate, item[field].endDate);
  }
}

function renderResumeDatePicker() {
  const { picker, single, calendar, item, field } = resumeDatePicker;
  if (single) return renderSingleDatePicker(picker, calendar.single, String(item[field] ?? ""));
  const { startDate = "", endDate = "" } = item[field];
  for (const side of ["start", "end"]) {
    renderCalendarPanel(picker.querySelector(`[data-resume-calendar-grid="${side}"]`), side, calendar[side], startDate, endDate);
  }
  picker.querySelector("[data-resume-picker-hint]").textContent = dateRangeHint(startDate, endDate);
  picker.querySelector("[data-resume-picker-clear]").disabled = !startDate && !endDate;
}

function syncDateTrigger(button, value, placeholder) {
  button.textContent = value || placeholder;
  button.classList.toggle("has-value", Boolean(value));
}

function commitResumeDate() {
  const { single, trigger, container, item, field, placeholder } = resumeDatePicker;
  if (single) {
    syncDateTrigger(trigger, item[field], placeholder);
  } else {
    const { startDate, endDate, endDatePresent } = item[field];
    const endButton = container.querySelector('[data-subfield="endDate"]');
    syncDateTrigger(container.querySelector('[data-subfield="startDate"]'), startDate, "开始日期");
    syncDateTrigger(endButton, endDatePresent ? "至今" : endDate, "结束日期");
    endButton.disabled = Boolean(endDatePresent);
    container.querySelector('[data-subfield="endDatePresent"]').checked = Boolean(endDatePresent);
  }
  scheduleSave(trigger);
  // 单日期选中即收起。清除和选择起止日期后保持打开。
  if (single && item[field]) closeResumeDatePickers();
  else renderResumeDatePicker();
}

function selectResumeDate(side, value) {
  const { single, calendar, item, field, picker } = resumeDatePicker;
  if (single) {
    item[field] = value;
  } else if (side === "start") {
    const record = item[field];
    record.startDate = value;
    if (record.endDate && record.endDate < value) record.endDate = "";
    const startMonth = startOfMonth(parseDateInputValue(value));
    calendar.start.month = startMonth;
    if (calendar.end.month <= startMonth) calendar.end.month = addCalendarMonths(startMonth, 1);
  } else {
    const record = item[field];
    if (record.startDate && value < record.startDate) return;
    record.endDate = value;
    record.endDatePresent = false;
  }
  commitResumeDate();
  if (!single && side === "start" && !item[field].endDate && !item[field].endDatePresent) revealEndCalendar(picker);
}

function clearResumeDate() {
  const { single, item, field, picker } = resumeDatePicker;
  if (single) item[field] = "";
  else Object.assign(item[field], { startDate: "", endDate: "", endDatePresent: false });
  resetResumeCalendar();
  commitResumeDate();
  picker.querySelector(".date-picker-panels").scrollTop = 0;
}

// 日历选项点击后会重绘网格，原 event.target 可能已经脱离 DOM；优先使用事件分发时保存的原始路径。
function eventPathContains(event, element) {
  if (!element) return false;
  if (typeof event.composedPath === "function" && event.composedPath().includes(element)) return true;
  return Boolean(event.target && element.contains?.(event.target));
}

let bookmarkPhaseTransition = null;
let bookmarkPhaseTransitionId = 0;
let bookmarkPhaseTransitionTarget = "";

function clearBookmarkPhaseTransitionStyles() {
  ["--offer-transition-x", "--offer-transition-y", "--offer-transition-radius"].forEach((name) => {
    document.documentElement.style.removeProperty(name);
  });
}

function cancelBookmarkPhaseTransition() {
  bookmarkPhaseTransitionId += 1;
  bookmarkPhaseTransition?.skipTransition();
  bookmarkPhaseTransition = null;
  bookmarkPhaseTransitionTarget = "";
  clearBookmarkPhaseTransitionStyles();
}

function switchBookmarkPhase(phaseTab) {
  const phase = phaseTab.dataset.phaseTab;
  if (phase === bookmarkPhaseTransitionTarget && bookmarkPhaseTransition) return;
  if (phase === bookmarkPhase && !bookmarkPhaseTransition) return;
  const fromOffer = bookmarkPhase === "offer";
  const enteringOffer = phase === "offer";
  cancelBookmarkPhaseTransition();
  const transitionId = bookmarkPhaseTransitionId;
  let applied = false;
  const update = () => {
    // 被后一次切换取代的快照回调不能重新打开Offer页。
    if (applied || transitionId !== bookmarkPhaseTransitionId) return;
    applied = true;
    bookmarkPhase = phase;
    bookmarkView.querySelectorAll("[data-phase-tab]").forEach((tab) => {
      const active = tab.dataset.phaseTab === phase;
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-pressed", String(active));
    });
    renderBookmarks();
  };
  if ((!enteringOffer && !fromOffer) || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    || !document.startViewTransition
    || !globalThis.CSS?.supports?.("selector(:active-view-transition-type(offer-reveal))")) {
    update();
    return;
  }
  const rect = phaseTab.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  // 在原生快照创建前准备圆心/半径，CSS从首帧裁切，避免先显示整页再挂动画。
  const style = document.documentElement.style;
  style.setProperty("--offer-transition-x", `${x}px`);
  style.setProperty("--offer-transition-y", `${y}px`);
  style.setProperty("--offer-transition-radius", `${radius}px`);
  let transition;
  try {
    transition = document.startViewTransition({ update, types: [enteringOffer ? "offer-reveal" : "offer-conceal"] });
    bookmarkPhaseTransition = transition;
    bookmarkPhaseTransitionTarget = phase;
  } catch {
    clearBookmarkPhaseTransitionStyles();
    update();
    return;
  }
  transition.ready.catch(() => {
    if (transitionId !== bookmarkPhaseTransitionId) return;
    transition.skipTransition();
    update();
  });
  return transition.finished.catch(() => {}).finally(() => {
    if (bookmarkPhaseTransition === transition) {
      bookmarkPhaseTransition = null;
      bookmarkPhaseTransitionTarget = "";
      clearBookmarkPhaseTransitionStyles();
    }
  });
}

function bookmarkMatchesTab(bookmark, tab) {
  return tab === "offer" ? bookmark.stage === "offer" : bookmark.stage !== "offer" && bookmark.phase === tab;
}

function bookmarksForCurrentTab() {
  return bookmarks.filter(bookmark => bookmarkMatchesTab(bookmark, bookmarkPhase));
}

function readBookmarkFilters() {
  return {
    query: bookmarkSearch.value.trim(),
    stage: bookmarkPhase === "offer" ? "" : bookmarkFilter.value,
    companyType: bookmarkCompanyTypeFilter.value,
    applicationType: bookmarkApplicationTypeFilter.value,
    ...bookmarkDateRange()
  };
}

function getVisibleBookmarks(records = bookmarksForCurrentTab(), filters = readBookmarkFilters()) {
  return filterBookmarks(records, filters);
}

function setBookmarkFilterPanel(expanded) {
  if (!expanded) closeBookmarkDatePicker();
  bookmarkFilterPanel.hidden = !expanded;
  bookmarkFilterToggle.setAttribute("aria-expanded", String(expanded));
}

// 标签和导出与实际筛选共用条件。看板隐藏的列、折叠的分组只影响布局。
function renderBookmarkFilters(filters) {
  const active = Object.keys(filters).filter(key => filters[key]);
  bookmarkActiveFilters.hidden = !active.length;
  bookmarkFilterCount.hidden = !active.length;
  bookmarkFilterCount.textContent = String(active.length);
  const chips = active.map(key => {
    const [name, control] = bookmarkFilterFields[key];
    const value = control.selectedOptions?.[0]?.textContent ?? control.value.trim();
    const label = escapeHtml(`${name} · ${value}`);
    return `<button type="button" data-remove-filter="${key}" aria-label="移除${label}" title="${label}"><span>${label}</span><b aria-hidden="true">×</b></button>`;
  }).join("");
  if (bookmarkFilterChips.innerHTML !== chips) bookmarkFilterChips.innerHTML = chips;
}

function removeBookmarkFilter(key) {
  const index = [...bookmarkFilterChips.children].findIndex(button => button.dataset.removeFilter === key);
  if (key && index < 0) return;
  closeBookmarkDatePicker();
  if (!key) {
    for (const [, control] of Object.values(bookmarkFilterFields)) control.value = "";
  }
  if (!key || key === "from" || key === "to") {
    clearBookmarkDateRange(key);
  } else {
    bookmarkFilterFields[key][1].value = "";
    renderBookmarks();
  }
  const chips = bookmarkFilterChips.children;
  const next = chips[index] || chips[index - 1];
  (next || (key === "query" ? bookmarkSearch : bookmarkFilterToggle)).focus();
}

function exportDateStamp(date = new Date()) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function exportVisibleBookmarks() {
  const visible = getVisibleBookmarks();
  if (!visible.length) {
    setBookmarkMessage("当前筛选没有可导出的投递记录。", true);
    return;
  }
  const blob = new Blob(["\uFEFF", exportBookmarksCsv(visible)], { type: "text/csv;charset=utf-8" });
  const downloadUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = downloadUrl;
  link.download = `OfferRich-投递记录-${exportDateStamp()}.csv`;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 0);
  setBookmarkMessage(`已发起下载 · ${visible.length} 条投递记录（CSV 表格）`);
}

function renderBookmarks() {
  // 分组页的数据更新仍要反映到当前页面，隐藏页不创建卡片或启动布局观察器。
  if (!bookmarkGroupsView.hidden) renderBookmarkGroupManager();
  if (bookmarkView.hidden) return;
  const isOffer = bookmarkPhase === "offer";
  bookmarkView.classList.toggle("is-offer-view", isOffer);
  document.body.classList.toggle("offer-page-active", isOffer && !bookmarkView.hidden);
  const records = bookmarksForCurrentTab();
  bookmarkCount.textContent = String(records.length);
  bookmarkOfferCount.textContent = String(bookmarks.filter((bookmark) => bookmark.stage === "offer").length);
  bookmarkOffers.hidden = !isOffer;
  const follow = bookmarkViewMode === "follow";
  const focusedStage = !isOffer && !follow && followReturn?.opened === bookmarkFilter.value;
  waitingOption.hidden = follow || bookmarkPhase !== "active" || (focusedStage && bookmarkFilter.value !== "submitted");
  trackerReturn.hidden = isOffer || !followReturn;
  bookmarkBoardArea.hidden = isOffer;
  bookmarkStagePicker.hidden = isOffer;
  if (isOffer) bookmarkStagePicker.open = false;
  bookmarkViewModes.hidden = isOffer;
  bookmarkFilter.hidden = isOffer;
  const filters = readBookmarkFilters();
  renderBookmarkFilters(filters);
  const visible = getVisibleBookmarks(records, filters);
  bookmarkResult.hidden = bookmarkActiveFilters.hidden;
  bookmarkResult.textContent = `${visible.length} 个结果`;
  bookmarkRevealStages.hidden = isOffer || focusedStage || !bookmarkStageVisibility;
  if (!bookmarkRevealStages.hidden) {
    const hiddenCount = visible.filter(record => !bookmarkStageVisibility.has(record.stage)).length;
    bookmarkRevealStages.textContent = hiddenCount
      ? `${hiddenCount} 条结果在隐藏列中，显示全部阶段`
      : "显示全部阶段";
  }
  if (isOffer) {
    bookmarkGroupingHint.hidden = true;
    bookmarkBoard.hidden = true;
    bookmarkBoard.replaceChildren();
    bookmarkOffers.innerHTML = renderOfferShowcase(visible);
    return;
  }
  // 隐藏页不保留重复的卡片菜单或图标请求。
  bookmarkOffers.replaceChildren();
  const groups = groupBookmarks(visible, bookmarkGroups);
  renderBookmarkGroupingHint(groups);
  const empty = visible.length ? "" : `
    <div class="bookmarks-empty">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true">
        <path d="M3 13.5V19a1.5 1.5 0 0 0 1.5 1.5h15A1.5 1.5 0 0 0 21 19v-5.5L18 4.8a2 2 0 0 0-1.9-1.3H7.9A2 2 0 0 0 6 4.8Z"/>
        <path d="M3 13.5h5a4 4 0 0 0 8 0h5"/>
      </svg>
      <strong>${bookmarks.length ? "没有匹配的投递记录" : "还没有投递记录"}</strong>
      <span>${bookmarks.length ? "试试其他关键词、筛选条件或记录分类。" : "点击「添加申请」，或在招聘网页的悬浮窗里收藏公司。"}</span>
    </div>`;
  const stages = BOOKMARK_BOARD_STAGES.filter(option => focusedStage
    ? option.value === bookmarkFilter.value
    : !bookmarkStageVisibility || bookmarkStageVisibility.has(option.value));
  stageVisibleCount.textContent = String(stages.length);
  bookmarkStagePicker.classList?.toggle("is-focused-stage", focusedStage);
  bookmarkBoard.hidden = false;
  const offsets = new Map([...bookmarkBoard.querySelectorAll(".board-col-body, .follow-cards")]
    .map(el => [el.closest("[data-drop-stage]").dataset.dropStage, el.scrollTop]));
  const folds = new Map([...bookmarkBoard.querySelectorAll("[data-wait]")].map(el => [el.dataset.wait, el.open]));
  bookmarkBoard.classList.toggle("is-follow", follow);
  bookmarkBoard.classList.toggle("is-focused-stage", focusedStage);
  bookmarkBoard.innerHTML = empty || (follow ? renderFollowBoard(stages, visible, expandedFollowStages)
    : stages.map(option => renderBoardColumn(option, groups, waitingBuckets.checked && bookmarkPhase === "active")).join(""));
  for (const el of bookmarkBoard.querySelectorAll("[data-wait]")) if (folds.has(el.dataset.wait)) el.open = folds.get(el.dataset.wait);
  for (const el of bookmarkBoard.querySelectorAll(".board-col-body, .follow-cards")) {
    el.scrollTop = offsets.get(el.closest("[data-drop-stage]").dataset.dropStage) || 0;
  }
}

function renderBookmarkGroupingHint(groups) {
  const ungrouped = groups.find((group) => !group.id)?.cards.length || 0;
  bookmarkGroupingHint.hidden = ungrouped < 6;
  bookmarkGroupingHint.querySelector("[data-grouping-hint-text]").textContent = ungrouped >= 6
    ? `已有 ${ungrouped} 条记录未分组，可以尝试按行业、企业类型或关注程度建个组，让投递记录更清爽。` : "";
}

function setBookmarkEditorMessage(form, text, error = false, tone = "success") {
  for (const message of [form.querySelector("[data-edit-message]"), form.querySelector("[data-flow-save-message]")]) {
    if (!message) continue;
    message.textContent = text;
    message.dataset.tone = error ? "error" : tone;
    message.classList.toggle("error", error);
  }
}

function funnelMarkup(data) {
  const stages = data.flowStages;
  const first = stages[0].count;
  if (!first) return '<p class="insights-empty">投递后即可查看各阶段的转化情况。</p>';
  // 只让图形跟随容器缩放。阶段、数量和百分比始终使用正常字号。
  const rows = stages.map((stage, index) => {
    const next = stages[index + 1];
    const conversion = next && stage.count > 0 ? Math.round(next.count * 100 / stage.count) : null;
    const width = stage.count * 100 / first;
    const bottom = next ? next.count * 100 / first : width;
    const points = `${50 - width / 2},0 ${50 + width / 2},0 ${50 + bottom / 2},32 ${50 - bottom / 2},32`;
    return `<tr data-stage="${stage.key}">
      <th scope="row">${escapeHtml(stage.label)}</th>
      <td class="funnel-shape"><svg viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true">${stage.count ? `<polygon points="${points}" />` : ""}</svg></td>
      <td>${stage.count}</td>
      <td>${conversion == null ? "—" : conversion + "%"}</td>
    </tr>`;
  }).join("");
  return `<table class="funnel-chart" aria-label="求职漏斗">
    <thead><tr><th scope="col">阶段</th><th aria-hidden="true"></th><th scope="col">累计</th><th scope="col">进入下阶段</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>`;
}

function trendChartMarkup(trend) {
  if (!trend.some(point => point.count)) return '<p class="insights-empty">最近四周还没有新增记录。</p>';
  const max = Math.max(...trend.map(point => point.count));
  const points = trend.map((point, index) => ({
    ...point,
    x: 100 * (index + 0.5) / trend.length,
    y: 100 - point.count * 100 / max
  }));
  const line = points.map(point => `${point.x},${point.y}`).join(" ");
  const area = `${points[0].x},100 ${line} ${points.at(-1).x},100`;
  return `<div class="trend-chart">
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="trend-fill" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="currentColor" stop-opacity=".18"/>
        <stop offset="100%" stop-color="currentColor" stop-opacity=".02"/>
      </linearGradient></defs>
      <polygon points="${area}" fill="url(#trend-fill)"/>
      <polyline points="${line}" fill="none" stroke="currentColor" stroke-width="2.5" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>
    </svg>
    ${points.map(point => `<div class="trend-point" style="left:${point.x}%;--level:${point.y}%">
      <span>${escapeHtml(point.label)}</span><b>${point.count}</b>
    </div>`).join("")}
  </div>`;
}

function distributionMarkup(rows) {
  const max = Math.max(1, ...rows.map(row => row.count));
  return rows.map(row => `
    <div class="distribution-row" data-stage="${row.key}">
      <span>${escapeHtml(row.label)}</span>
      <div class="distribution-track"><i style="width:${row.count * 100 / max}%"></i></div>
      <b>${row.count}</b>
    </div>`).join("");
}

function sankeyMarkup(stages) {
  if (!stages.length || !stages[0].count) {
    return '<p class="insights-empty">还没有足够的申请数据，完成投递后会自动生成流向。</p>';
  }
  const stageColors = stages.map(stage => `var(--stage-${stage.key})`);
  const positions = [40, 254, 468, 682, 896];
  const nodeWidth = 18;
  const nodeGap = 44;
  const centerY = 126;
  const scale = 138 / stages[0].count;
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
    const node = { key: `loss-${stage.key}`, label: `未进入${stage.label}`, count, x: positions[index + 1], y: stageNode.y + stageNode.height + nodeGap, height: nodeHeight(count), color: "var(--stage-loss)", isLoss: true };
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
    addLink(stageNodes[index], lossNodes[index], Math.max(0, stage.count - next.count), "var(--stage-loss)");
  });
  const linkMarkup = links.map((link) => `<path class="sankey-link" d="${link.path}" fill="${link.color}" />`).join("");
  const visibleNodes = nodes.filter(node => !node.isLoss || node.count > 0);
  const nodeMarkup = visibleNodes.map(node => `
    <g class="sankey-node-group">
      <rect class="sankey-node" x="${node.x}" y="${node.y}" width="${nodeWidth}" height="${node.height}" rx="4" fill="${node.color}" />
      <text class="sankey-node-label" x="${node.x + nodeWidth / 2}" y="${node.isLoss ? 334 : 17}">${escapeHtml(node.label)}</text>
      <text class="sankey-node-count" x="${node.x + nodeWidth / 2}" y="${node.isLoss ? 354 : 40}">${node.count}</text>
    </g>`).join("");
  const summary = visibleNodes.map(node => `${node.label} ${node.count}`).join("，");
  return `
    <div class="sankey-scroll" tabindex="0" role="region" aria-label="申请流向，窄屏可左右滚动">
      <svg class="sankey-chart" viewBox="0 0 960 364" role="img" aria-label="求职申请桑基图，${escapeHtml(summary)}">
        ${linkMarkup}
        ${nodeMarkup}
      </svg>
    </div>
    <p class="sankey-hint">左右滚动查看完整流向，聚焦后可用方向键切换阶段。</p>`;
}

function navigateSankey(event) {
  const chart = event.target.closest(".sankey-scroll");
  if (!chart || event.altKey || event.metaKey || event.ctrlKey || chart.scrollWidth <= chart.clientWidth) return;
  const step = chart.scrollWidth * 214 / 960;
  const targets = { ArrowLeft: chart.scrollLeft - step, ArrowRight: chart.scrollLeft + step, Home: 0, End: chart.scrollWidth };
  if (!Object.hasOwn(targets, event.key)) return;
  event.preventDefault();
  chart.scrollLeft = targets[event.key];
}

function renderInsights(list) {
  const data = computeInsights(list);
  if (!data.total) {
    bookmarkInsights.innerHTML = `<section class="analysis-card insights-start" role="status">
      <h3>${data.archived ? "全部记录都已归档" : "还没有投递记录"}</h3>
      <p>${data.archived ? "已归档的记录不计入统计。将记录恢复为进行中后，即可查看数据。" : "在「投递记录」中添加申请，或从网页浮窗收藏岗位，即可查看进展。"}</p>
    </section>`;
    return;
  }
  const applied = data.flowStages[0].count;
  const interviews = data.flowStages.find(stage => stage.key === "interview").count;
  const offers = data.flowStages.find(stage => stage.key === "offer").count;
  const percent = count => applied ? Math.round(count * 100 / applied) + "%" : "—";
  const hasWaiting = list.some(item => item.phase === "active" && item.stage !== "collected");
  const days = count => hasWaiting ? `${count} 天` : "—";
  // “已结束”与各个阶段重叠，只在总览中计数，不画成第七个互斥阶段。
  const distribution = data.stageDistribution.filter(row => row.key !== "ended");
  bookmarkInsights.innerHTML = `
    <dl class="insights-overview" aria-label="申请概览">
      <div><dt>记录总数</dt><dd>${data.total}</dd><dd>进行中 ${data.active} · 已结束 ${data.ended}</dd></div>
      <div><dt>投递次数</dt><dd>${applied}</dd><dd>共 ${data.appliedCompanies} 家公司 · 另有 ${data.total - applied} 条仅收藏</dd></div>
      <div><dt>进入面试</dt><dd>${interviews}</dd><dd>占已投递 ${percent(interviews)}</dd></div>
      <div data-stage="offer"><dt>获得 Offer</dt><dd>${offers}</dd><dd>投递转化率 ${percent(offers)}</dd></div>
    </dl>
    <section class="analysis-card">
      <header class="analysis-head">
        <div><h3>投递节奏</h3><p>近四周新增记录，含收藏。日期为每周一。</p></div>
        <span class="analysis-value">本周 +${data.thisWeek}</span>
      </header>
      ${trendChartMarkup(data.weeklyTrend)}
      <dl class="rate-row">
        <div><dt>近 7 天日均</dt><dd>${data.applicationRate.daily}</dd></div>
        <div><dt>近 30 天周均</dt><dd>${data.applicationRate.weekly}</dd></div>
        <div><dt>近 30 天新增</dt><dd>${data.applicationRate.monthly}</dd></div>
        <div><dt>最活跃日</dt><dd>${escapeHtml(data.mostActiveDay.label)}<small> · ${data.mostActiveDay.count} 个</small></dd></div>
      </dl>
    </section>
    <section class="analysis-card">
      <header class="analysis-head"><div><h3>阶段分布</h3><p>同一岗位每轮单独统计，按当前阶段计数。包含已结束的记录，排除已归档的记录。</p></div></header>
      <div class="distribution-list">${distributionMarkup(distribution)}</div>
    </section>
    ${!applied ? `<p class="analysis-card insights-empty">目前只有收藏记录。将职位更新为「已投递」或后续阶段后，即可查看求职漏斗、回复情况和申请流向。</p>` : `
    <section class="analysis-card">
      <header class="analysis-head"><div><h3>求职漏斗</h3><p>累计数包含进入后续阶段的职位。右侧为相邻阶段转化率。</p></div></header>
      ${funnelMarkup(data)}
    </section>
    <section class="analysis-card">
      <header class="analysis-head"><div><h3>回复与等待</h3><p>回复率和无回应率均以投递次数为基数。</p></div></header>
      <dl class="quality-grid">
        <div><dt>回复率</dt><dd>${data.responseRate}%</dd><dd>进入筛选沟通或后续阶段</dd></div>
        <div><dt>无回应率</dt><dd>${data.ghostRate}%</dd><dd>结束时仍停留在已投递</dd></div>
        <div><dt>平均等待</dt><dd>${days(data.averageWaitingDays)}</dd></div>
        <div><dt>最长等待</dt><dd>${days(data.longestWaitingDays)}</dd></div>
      </dl>
      <p class="analysis-footnote">等待天数从记录创建时算起，仅统计进行中且已投递的职位。</p>
    </section>
    <section class="analysis-card flow-section">
      <header class="analysis-head">
        <div><h3>申请流向 · 桑基图</h3><p>根据当前阶段推算。未进入下一阶段的职位也可能仍在等待。</p></div>
        <div class="flow-legend"><span>已进入下一阶段</span><span>未进入下一阶段</span></div>
      </header>
      ${sankeyMarkup(data.flowStages)}
    </section>`}`;
}

async function saveBookmarkEdit(form, { automatic = false } = {}) {
  const state = bookmarkEditSaveState(form);
  if (state.timer != null) clearTimeout(state.timer);
  state.timer = null;
  state.requested = true;
  if (state.running) return state.running;
  state.running = (async () => {
    let saved = false;
    while (state.requested) {
      state.requested = false;
      if (state.timer != null) clearTimeout(state.timer);
      state.timer = null;
      const revision = state.revision;
      saved = await persistBookmarkEdit(form, automatic);
      if (!saved) { state.dirty = true; break; }
      state.dirty = state.revision !== revision;
      if (state.dirty) state.requested = true;
    }
    return saved;
  })();
  try { return await state.running; }
  finally { state.running = null; }
}

function bookmarkEditSaveState(form) {
  return form.offerEditSave ||= { dirty: false, revision: 0, timer: null, running: null, requested: false, saved: null };
}

function scheduleBookmarkEditSave(form) {
  const state = bookmarkEditSaveState(form);
  state.dirty = true; state.revision++;
  if (state.timer != null) clearTimeout(state.timer);
  setBookmarkEditorMessage(form, "等待自动保存…", false, "busy");
  state.timer = setTimeout(() => { state.timer = null; void saveBookmarkEdit(form, { automatic: true }); }, 500);
}

async function persistBookmarkEdit(form, automatic) {
  const id = form.dataset.editForm;
  const bookmark = bookmarks.find((item) => item.id === id);
  if (!bookmark) {
    setBookmarkEditorMessage(form, "记录已不存在，无法保存。请关闭详情后重新查看。", true);
    return false;
  }
  const fields = form.elements;
  let note;
  try { note = globalThis.OfferBookmarkNotes.read(fields.note); }
  catch (error) { setBookmarkEditorMessage(form, error.message, true); return false; }
  const interviewRoot = form.querySelector?.("[data-interview-flow]");
  let interviewFlow = bookmark.interviewFlow;
  if (interviewRoot) {
    try { interviewFlow = globalThis.OfferInterviewFlow.read(interviewRoot, { focusErrors: !automatic }); }
    catch (error) {
      setBookmarkEditorMessage(form, error.message, true);
      if (!automatic) {
        setBookmarkDetailTab(form, "interviews", true);
        interviewRoot.querySelector('[data-flow-field="title"]')?.focus();
      }
      return false;
    }
  }
  const company = fields.company.value.trim();
  if (!company) {
    setBookmarkEditorMessage(form, "请填写公司名称。", true);
    if (!automatic) {
      if (fields.company.closest?.("[data-detail-panel]")) setBookmarkDetailTab(form, "information");
      fields.company.focus();
    }
    return false;
  }
  const identity = { company, position: fields.position.value };
  const same = !findSameBookmark([bookmark], identity) && findSameBookmark(bookmarks, identity);
  if (same) {
    setBookmarkEditorMessage(form, `「${company}」的相同岗位已存在，请检查公司和岗位。`, true);
    if (!automatic && fields.position.closest?.("[data-detail-panel]")) {
      setBookmarkDetailTab(form, "information");
      fields.position.focus();
    }
    return false;
  }
  const draft = {
    company,
    position: fields.position.value,
    location: fields.location.value,
    stage: fields.stage.value,
    phase: fields.phase.value,
    companyType: fields.companyType.value,
    applicationType: fields.applicationType.value,
    url: fields.url.value,
    ...note,
    interviewFlow
  };
  const state = bookmarkEditSaveState(form);
  const snapshot = JSON.stringify(draft);
  if (state.saved === snapshot) { setBookmarkEditorMessage(form, "已自动保存"); return true; }
  const nextBookmarks = upsertBookmark(bookmarks, { ...bookmark, ...draft });
  setBookmarkEditorMessage(form, "正在自动保存…", false, "busy");
  try { await saveBookmarks(nextBookmarks); }
  catch {
    setBookmarkEditorMessage(form, "保存失败，内容仍保留。请检查本地存储空间，或缩小备注图片后重试。", true);
    return false;
  }
  bookmarks = nextBookmarks;
  state.saved = snapshot;
  setBookmarkEditorMessage(form, "已自动保存");
  if (form.querySelector?.("[data-detail-stages]")) refreshBookmarkDetail(form, true);
  renderBookmarks();
  return true;
}

async function handleCardAction(action, id) {
  const bookmark = bookmarks.find((item) => item.id === id);
  if (!bookmark) return;
  if (action === "open") {
    if (bookmark.url) window.open(bookmark.url, "_blank", "noopener");
    return;
  }
  if (action === "delete") {
    const name = [bookmark.company || "未命名公司", bookmark.position].filter(Boolean).join(" · ");
    if (!await confirmDeletion("删除投递记录？", `将删除「${name}」及其备注和面试记录，删除后无法恢复。`)) return;
    const current = bookmarks.find(item => item.id === id);
    if (!current || current.company !== bookmark.company || current.position !== bookmark.position) {
      setBookmarkMessage("此投递记录已变更，请核对后重试。", true);
      return;
    }
    const remaining = removeStoredBookmark(bookmarks, id);
    try { await saveBookmarks(remaining); }
    catch {
      setBookmarkMessage("删除失败，原投递记录已保留，请重试。", true);
      return;
    }
    bookmarks = remaining;
    if (editingBookmarkId === id) closeBookmarkEditor({ force: true });
    renderBookmarks();
    setBookmarkMessage(`已删除“${name}”`);
    return;
  }
  const phaseMap = { end: "ended", archive: "archived", reactivate: "active" };
  if (!phaseMap[action]) return;
  const nextBookmarks = upsertBookmark(bookmarks, { ...bookmark, phase: phaseMap[action] });
  try { await saveBookmarks(nextBookmarks); }
  catch {
    setBookmarkMessage("状态保存失败，原记录与变更历史仍保留，请重试。", true);
    return;
  }
  bookmarks = nextBookmarks;
  renderBookmarks();
  const notices = { end: `已结束“${bookmark.company}”的投递`, archive: `已归档“${bookmark.company}”`, reactivate: `“${bookmark.company}”已恢复为进行中` };
  setBookmarkMessage(notices[action] || "");
}

function openBookmarkEditor(id) {
  const current = bookmarkEditDrawerContent.querySelector("[data-edit-form]");
  if (!bookmarkEditDrawer.hidden && current?.offerEditSave) {
    if (current.dataset.editForm === id) { bookmarkEditDrawerPanel.focus({ preventScroll: true }); return; }
    if (current.offerEditSave.dirty || current.offerEditSave.running) {
      void saveBookmarkEdit(current).then(saved => { if (saved && bookmarkEditDrawerContent.querySelector("[data-edit-form]") === current) { closeBookmarkEditor({ force: true }); openBookmarkEditor(id); } });
      return;
    }
  }
  const bookmark = bookmarks.find((item) => item.id === id);
  if (!bookmark) return;
  editingBookmarkId = id;
  bookmarkEditorReturnFocus = document.activeElement;
  closeAllCardMenus();
  renderBookmarkDetailIcon(bookmark, true);
  bookmarkEditDrawerSummary.innerHTML = bookmarkDetailHeroMarkup(bookmark);
  globalThis.OfferInterviewFlow.dispose?.(bookmarkEditDrawerContent.querySelector("[data-interview-flow]"));
  bookmarkEditDrawerContent.innerHTML = editorFormMarkup(bookmark);
  const note = bookmarkEditDrawerContent.querySelector('textarea[name="note"]');
  globalThis.OfferBookmarkNotes.mount(note, { layout: "split" });
  globalThis.OfferBookmarkNotes.reset(note, bookmark);
  const form = bookmarkEditDrawerContent.querySelector("[data-edit-form]");
  if (form?.dataset?.editForm) bookmarkEditSaveState(form);
  globalThis.OfferInterviewFlow.mount(bookmarkEditDrawerContent.querySelector("[data-interview-flow]"), bookmark.interviewFlow, {
    onChange: () => scheduleBookmarkEditSave(form),
    calendar: {
      markup: () => resumePickerMarkup(true),
      make: value => makeCalendarPanelState(parseDateInputValue(value) || new Date()),
      handle: (event, panel) => handleCalendarPanelViewClick(event, { single: panel }),
      render: (picker, panel, value) => renderSingleDatePicker(picker, panel, value),
      align: (picker, container) => container.scrollIntoView({ block: "nearest", behavior: "instant" })
    }
  });
  bookmarkEditDrawer.hidden = false;
  document.body.classList.add("drawer-open");
  bookmarkEditDrawerPanel.focus({ preventScroll: true });
}

function closeBookmarkEditor({ render = false, force = false } = {}) {
  const form = bookmarkEditDrawerContent.querySelector("[data-edit-form]");
  const state = form?.offerEditSave;
  if (!force && state && (state.dirty || state.running)) {
    void saveBookmarkEdit(form).then(saved => { if (saved && !state.dirty && bookmarkEditDrawerContent.querySelector("[data-edit-form]") === form) closeBookmarkEditor({ render, force: true }); });
    return;
  }
  if (state?.timer != null) clearTimeout(state.timer);
  if (!bookmarkEditDrawer || bookmarkEditDrawer.hidden) {
    editingBookmarkId = "";
    document.body.classList.remove("drawer-open");
    return;
  }
  const id = editingBookmarkId;
  editingBookmarkId = "";
  bookmarkEditDrawer.hidden = true;
  globalThis.OfferInterviewFlow.dispose?.(bookmarkEditDrawerContent.querySelector("[data-interview-flow]"));
  bookmarkEditDrawerContent.replaceChildren();
  document.body.classList.remove("drawer-open");
  if (render) renderBookmarks();
  // 自动保存会重绘卡片，菜单里的编辑按钮关闭后也已不可见。
  let target = bookmarkEditorReturnFocus;
  bookmarkEditorReturnFocus = null;
  if (!target?.isConnected || target === document.body || target.closest?.("[hidden]")) {
    const cards = document.querySelectorAll("[data-drag-card], [data-offer-card], [data-group-record]");
    const card = [...cards].find(el => (el.dataset.id === id || el.dataset.groupRecord === id) && !el.closest("[hidden]"));
    target = card?.dataset.groupRecord ? card : card?.querySelector(".tracker-edit-btn, [data-card-menu], [data-bookmark-edit]");
    target ??= document.querySelector("#view-bookmarks:not([hidden]) #bookmark-add, #view-bookmark-groups:not([hidden]) #bookmark-group-search");
  }
  target?.focus({ preventScroll: true });
}

function renderBookmarkDetailIcon(bookmark, reset = false) {
  const url = bookmark.url || "";
  const fallback = bookmarkEditDrawerAvatar.querySelector(".bookmark-icon-fallback");
  if (reset || !fallback || bookmarkEditDrawerAvatar.dataset.iconUrl !== url) {
    bookmarkEditDrawerAvatar.classList.remove("has-favicon");
    bookmarkEditDrawerAvatar.dataset.iconUrl = url;
    bookmarkEditDrawerAvatar.innerHTML = bookmarkIconMarkup(bookmark);
  } else {
    // Keep a loaded favicon while editing the company name or navigating tabs.
    fallback.textContent = (bookmark.company || "未命名公司").charAt(0);
  }
}

function refreshBookmarkDetail(form, overview = false) {
  const bookmark = bookmarks.find((item) => item.id === form.dataset.editForm);
  if (!bookmark) return;
  const fields = form.elements;
  const draft = { ...bookmark };
  for (const name of ["company", "position", "location", "url", "stage", "phase", "companyType", "applicationType"]) draft[name] = fields[name].value;
  renderBookmarkDetailIcon(draft);
  bookmarkEditDrawerSummary.innerHTML = bookmarkDetailHeroMarkup(draft);
  form.querySelector("[data-detail-stages]").innerHTML = bookmarkDetailStagesMarkup(draft.stage);
  if (overview) {
    // Switching tabs never resets or remounts the editor, including an in-flight image paste.
    try { Object.assign(draft, globalThis.OfferBookmarkNotes.read(fields.note)); }
    catch { draft.note = fields.note.value; }
    form.querySelector("[data-detail-overview]").innerHTML = bookmarkDetailOverviewMarkup(draft);
  }
}

function setBookmarkDetailTab(form, id, focus = false) {
  const subview = ["information", "progress", "notes"].includes(id) ? id : "summary";
  const topLevel = subview === "summary" ? id : "overview";
  const tabs = [...form.querySelectorAll("[data-detail-tab]")];
  const selected = tabs.find((tab) => tab.dataset.detailTab === topLevel);
  if (!selected) return;
  tabs.forEach((tab) => {
    const active = tab === selected;
    tab.setAttribute("aria-selected", String(active));
    tab.tabIndex = active ? 0 : -1;
  });
  form.querySelectorAll("[data-detail-panel]").forEach((panel) => { panel.hidden = panel.dataset.detailPanel !== topLevel; });
  form.querySelectorAll("[data-detail-subview]").forEach((panel) => { panel.hidden = panel.dataset.detailSubview !== subview; });
  refreshBookmarkDetail(form, id === "overview");
  form.querySelector("[data-detail-scroll]").scrollTop = 0;
  if (focus) {
    const heading = subview === "summary" ? null : form.querySelector(`[data-detail-subview="${subview}"] h3`);
    (heading || selected).focus({ preventScroll: true });
  }
}

function bookmarkDropTarget(target) {
  const column = target.closest("[data-drop-stage]");
  return column ? { element: column, stage: column.dataset.dropStage } : null;
}

function clearDragState() {
  draggedBookmarkId = "";
  dragOverTarget = null;
  bookmarkView.classList.remove("is-dragging-card");
  bookmarkView.querySelectorAll("[data-drag-card].is-dragging").forEach((card) => card.classList.remove("is-dragging"));
  bookmarkView.querySelectorAll("[data-drop-stage].is-drag-over").forEach((column) => column.classList.remove("is-drag-over"));
}

async function moveBookmarkToStage(id, stage) {
  const bookmark = bookmarks.find((item) => item.id === id);
  const option = BOOKMARK_STAGE_OPTIONS.find((item) => item.value === stage);
  if (!bookmark || !option) return false;
  return updateBookmarkGroups(
    (groups) => groups,
    `已将“${bookmark.company || "未命名公司"}”移到“${option.label}”，分组保持不变`,
    (records) => {
      const current = records.find((item) => item.id === id);
      return current && current.stage !== stage ? upsertBookmark(records, { ...current, stage }) : records;
    }
  );
}

async function saveBookmarkFromForm(confirmation = "") {
  let note;
  try { note = globalThis.OfferBookmarkNotes.read(bookmarkNote); }
  catch (error) { setModalMessage(error.message, true); return; }
  const values = {
    company: bookmarkCompany.value,
    position: bookmarkPosition.value,
    location: bookmarkLocation.value,
    stage: bookmarkStatus.value,
    companyType: bookmarkCompanyType.value,
    applicationType: bookmarkApplicationType.value,
    url: bookmarkUrl.value,
    ...note
  };
  if (!values.company.trim()) {
    setModalMessage("请先填写公司名称。", true);
    bookmarkCompany.focus();
    return;
  }
  const latest = await loadBookmarks();
  const plan = planBookmarkAddition(latest, values, confirmation);
  if (!plan.saved) {
    bookmarks = latest;
    showBookmarkRoundNotice(bookmarkRoundChoice, plan, {
      open: previous => { closeBookmarkModal(); openBookmarkEditor(previous.id); },
      confirm: token => submitDialog(bookmarkModal, () => saveBookmarkFromForm(token))
    });
    return;
  }
  try { await saveBookmarks(plan.records); }
  catch {
    setModalMessage("保存失败，内容仍保留。请检查本地存储空间，或缩小备注图片后重试。", true);
    return;
  }
  bookmarks = plan.records;
  bookmarkForm.reset();
  closeBookmarkModal();
  renderBookmarks();
  if (plan.automatic) {
    setBookmarkMessage("");
    showBookmarkRoundNotice(bookmarkRoundNotice, plan, {
      open: previous => openBookmarkEditor(previous.id),
      undo: async saved => {
        try {
          const result = await undoBookmarkRound(saved);
          bookmarks = result.records;
          bookmarkGroups = result.groups;
          renderBookmarks();
          setBookmarkMessage("已撤销本轮投递，历史记录已保留。");
        } catch (error) {
          const detail = bookmarkRoundNotice.querySelector("p");
          if (detail && !bookmarkRoundNotice.hidden) detail.textContent = error.message;
          else setBookmarkMessage(error.message, true);
          return false;
        }
        return true;
      }
    });
    return;
  }
  const name = [values.company.trim(), values.position.trim()].filter(Boolean).join(" · ");
  const stage = BOOKMARK_STAGE_OPTIONS.find(option => option.value === values.stage);
  setBookmarkMessage(`已添加「${name}」${stage ? " · " + stage.label : ""}`);
}

function openBookmarkModal() {
  bookmarkModalTitle.textContent = "添加申请";
  bookmarkRoundChoice.hidden = true;
  bookmarkForm.reset();
  globalThis.OfferBookmarkNotes.reset(bookmarkNote);
  if (bookmarkPhase === "offer") bookmarkStatus.value = "offer";
  setModalMessage("");
  bookmarkModal.showModal();
  bookmarkCompany.focus();
}

function closeBookmarkModal() {
  bookmarkModal.close();
}

function setTrackerMode(mode, stage = "") {
  if (followReturn && bookmarkFilter.value === followReturn.opened) bookmarkFilter.value = followReturn.stage;
  followReturn = stage ? { stage: bookmarkFilter.value, opened: stage } : null;
  if (stage) bookmarkFilter.value = stage;
  bookmarkViewMode = mode;
  for (const button of bookmarkViewModes.querySelectorAll("[data-viewmode]")) {
    const current = button.dataset.viewmode === mode;
    button.classList.toggle("active", current);
    button.setAttribute("aria-pressed", String(current));
  }
  renderBookmarks();
}

// 原表由飞书网页处理登录和编辑。插件仅挂载页面，返回投递记录后再走现有同步。
function bindPersonalTable(button) {
  const dialog = document.querySelector("#personal-table-dialog");
  const host = document.querySelector("#personal-table-host");
  const title = document.querySelector("#personal-table-title");
  const status = document.querySelector("#personal-table-status");
  const settings = document.querySelector("#personal-table-settings");
  const reload = document.querySelector("#personal-table-reload");
  let revision = 0, openedSyncTable = false;

  function showSettings() {
    ++revision;
    title.textContent = "表格与同步设置";
    status.textContent = "编辑权限由你的飞书账号决定。";
    settings.hidden = reload.hidden = true;
    const frame = document.createElement("iframe");
    frame.title = "飞书同步设置";
    frame.src = "feishu-personal.html";
    // 只有本地设置页可以请求切回。每次都重新向后台取地址，不接收事件中的网址。
    frame.addEventListener("personal-table-open", showTable);
    host.replaceChildren(frame);
  }

  async function showTable() {
    const current = ++revision;
    title.textContent = "飞书多维表格";
    status.textContent = "正在读取表格链接…";
    settings.hidden = reload.hidden = false;
    reload.disabled = true;
    try {
      const { connected, url } = await globalThis.OfferMessages.request("popup", "OFFER_PERSONAL_OPEN_TABLE");
      if (current !== revision || !dialog.open) return;
      if (!connected && !url) return showSettings();
      const dashboard = !connected && typeof url === "string" && /^https:\/\/(?:[a-z0-9-]+\.)*feishu\.cn\/base\/[A-Za-z0-9_-]{6,100}\?table=blk[A-Za-z0-9_-]{6,100}$/.test(url);
      if (!dashboard && (typeof url !== "string" || (url.includes("/wiki/") && !url.includes("?table="))
        || !/^https:\/\/(?:[a-z0-9-]+\.)*feishu\.cn\/(?:base|wiki)\/[A-Za-z0-9_-]{6,100}(?:\?table=tbl[A-Za-z0-9_-]{6,100}(?:&view=vew[A-Za-z0-9_-]{6,100})?)?$/.test(url))) {
        throw new Error("个人表格地址无效");
      }
      const frame = document.createElement("iframe");
      settings.textContent = connected ? "同步设置" : "表格与同步";
      frame.title = connected ? "飞书个人投递表" : "飞书多维表格原表";
      frame.referrerPolicy = "no-referrer";
      frame.setAttribute("sandbox", "allow-scripts allow-same-origin allow-forms");
      status.textContent = "正在加载飞书原表…";
      frame.addEventListener("load", () => {
        if (current !== revision) return;
        status.textContent = connected
          ? "请用有编辑权限的飞书账号登录，待更改保存后再返回。"
          : "当前不同步投递记录。可在「表格与同步」中开启。";
      });
      frame.src = url;
      host.replaceChildren(frame);
      if (connected) openedSyncTable = true;
    } catch {
      if (current !== revision || !dialog.open) return;
      host.replaceChildren();
      status.textContent = "无法读取表格链接，请重新加载或检查同步设置。";
    } finally {
      if (current === revision) reload.disabled = false;
    }
  }

  button.addEventListener("click", () => {
    if (dialog.open) return;
    if (!globalThis.chrome?.runtime?.id) {
      setBookmarkMessage("请从浏览器扩展打开投递记录后再连接飞书。", true);
      return;
    }
    dialog.showModal();
    return showTable();
  });
  settings.addEventListener("click", showSettings);
  reload.addEventListener("click", showTable);
  dialog.addEventListener("close", async () => {
    ++revision;
    host.replaceChildren();
    if (!openedSyncTable) return;
    openedSyncTable = false;
    try {
      await globalThis.OfferMessages.request("popup", "OFFER_PERSONAL_BOARD_RETURN", {}, { timeout: 110000 });
    } catch {
      setBookmarkMessage("未能核对飞书改动，请在「飞书多维表格 → 同步设置」查看状态。", true);
    }
  });
}
bindPersonalTable(document.querySelector("#bookmark-feishu"));

function renderMoveOptions() {
  const name = moveSearch.value.trim().toLowerCase();
  const recent = recentGroupIds.map(id => bookmarkGroups.find(group => group.id === id)).filter(Boolean);
  const groups = [...recent, {id: "", name: "未分组", color: "slate"}, ...bookmarkGroups.filter(g => !recent.includes(g))];
  moveOptions.innerHTML = groups.filter(group => group.name.toLowerCase().includes(name)).map(group => {
    const current = moveTargets.every(edit => edit.expected === group.id);
    return `<button type="button" class="directory-item" data-move-to="${escapeHtml(group.id)}" data-group-color="${bookmarkGroupColor(group)}" ${current ? "disabled" : ""}>
      <i class="bookmark-group-swatch"></i><span>${escapeHtml(group.name)}</span>${current ? "<small>当前分组</small>" : recent.includes(group) ? "<small>最近使用</small>" : ""}</button>`;
  }).join("") || '<p class="group-empty">未找到匹配的分组</p>';
}

function openGroupMove(ids) {
  moveTargets = groupMoveTargets(ids);
  document.querySelector("#group-move-title").textContent = `将 ${ids.length} 个职位移至分组`;
  moveDialog.querySelector("[role=alert]").textContent = "";
  moveSearch.value = "";
  renderMoveOptions();
  moveDialog.showModal();
}

moveSearch.addEventListener("input", renderMoveOptions);
moveSearch.addEventListener("keydown", event => {
  if (event.key !== "Enter" || event.isComposing) return;
  const options = moveOptions.querySelectorAll("[data-move-to]");
  if (options.length === 1) options[0].click();
});
moveOptions.addEventListener("click", async event => {
  const button = event.target.closest("[data-move-to]");
  if (!button || moveDialog.ariaBusy === "true") return;
  const value = button.dataset.moveTo;
  moveDialog.ariaBusy = "true";
  try {
    if (await saveGroupMoves(moveTargets.map(edit => ({...edit, value})))) {
      if (value) recentGroupIds = [value, ...recentGroupIds.filter(id => id !== value)].slice(0, 3);
      moveDialog.close();
    }
  } finally { moveDialog.ariaBusy = null; }
});
waitingBuckets.addEventListener("change", renderBookmarks);
document.querySelector("#bookmark-compact").addEventListener("change", event => {
  const details = document.querySelector("#bookmark-card-details");
  details.disabled = event.target.checked;
  if (event.target.checked) details.checked = false;
});

const bookmarkStageMarkup = BOOKMARK_BOARD_STAGES
  .map((option) => `<option value="${option.value}">${escapeHtml(option.label)}</option>`)
  .join("");
const bookmarkCompanyTypeMarkup = bookmarkTypeSelectMarkup(BOOKMARK_COMPANY_TYPE_OPTIONS, "");
const bookmarkApplicationTypeMarkup = bookmarkTypeSelectMarkup(BOOKMARK_APPLICATION_TYPE_OPTIONS, "");
bookmarkStatus.innerHTML = BOOKMARK_STAGE_OPTIONS
  .map((option) => `<option value="${option.value}" ${option.value === "submitted" ? "selected" : ""}>${escapeHtml(option.label)}</option>`)
  .join("");
bookmarkFilter.innerHTML = `<option value="">全部阶段</option>${bookmarkStageMarkup}`;
bookmarkCompanyType.innerHTML = bookmarkCompanyTypeMarkup;
bookmarkApplicationType.innerHTML = bookmarkApplicationTypeMarkup;
bookmarkCompanyTypeFilter.innerHTML = `<option value="">全部企业类型</option>${bookmarkCompanyTypeMarkup.replace('<option value="">未设置</option>', '')}`;
bookmarkApplicationTypeFilter.innerHTML = `<option value="">全部投递类型</option>${bookmarkApplicationTypeMarkup.replace('<option value="">未设置</option>', '')}`;
document.querySelector("#bookmark-group-color").innerHTML = `<option value="">自动分配颜色</option>${bookmarkGroupColorOptions()}`;
stagePickerMenu.innerHTML = BOOKMARK_BOARD_STAGES
  .map((option) => `<label><input type="checkbox" value="${option.value}" checked /><span>${escapeHtml(option.label)}</span></label>`)
  .join("");

function closeAllCardMenus() {
  bookmarkView.querySelectorAll(".card-menu:not([hidden])").forEach((menu) => {
    if (menu.matches(":popover-open")) menu.hidePopover();
    menu.hidden = true;
    menu.previousElementSibling.setAttribute("aria-expanded", "false");
  });
}

bookmarkGroupsView.addEventListener("submit", (event) => {
  const groupForm = event.target.closest("#bookmark-group-create, [data-group-rename]");
  if (groupForm) {
    event.preventDefault();
    const name = groupForm.elements.groupName.value;
    const id = groupForm.dataset.groupRename || "";
    const color = groupForm.elements.groupColor?.value || "";
    void updateBookmarkGroups((groups) => nameBookmarkGroup(groups, name, id, color), id ? "已更新分组名称和颜色" : "已创建分组").then((saved) => {
      if (saved && !id) {
        groupForm.reset();
        directorySearch.value = "";
        chooseGroup(bookmarkGroups.at(-1).id);
      }
      if (saved && id && renamingBookmarkGroupId === id) {
        directorySearch.value = "";
        closeBookmarkGroupRename();
      }
    });
    return;
  }
});

bookmarkEditDrawer.addEventListener("submit", (event) => {
  const editForm = event.target.closest("[data-edit-form]");
  if (!editForm) return;
  event.preventDefault();
  void saveBookmarkEdit(editForm);
});
bookmarkEditDrawer.addEventListener("click", (event) => {
  if (event.target.closest("[data-edit-drawer-close]")) { closeBookmarkEditor(); return; }
  const round = event.target.closest("[data-detail-round]");
  if (round) { openBookmarkEditor(round.dataset.detailRound); return; }
  const tab = event.target.closest("[data-detail-tab], [data-detail-goto]");
  if (tab) setBookmarkDetailTab(tab.closest("form"), tab.dataset.detailTab || tab.dataset.detailGoto, true);
});
bookmarkEditDrawer.addEventListener("input", (event) => {
  const editForm = event.target.closest("[data-edit-form]");
  if (editForm && event.target.name && event.target.name !== "note") refreshBookmarkDetail(editForm);
  if (editForm && event.target.name) scheduleBookmarkEditSave(editForm);
});
bookmarkEditDrawer.addEventListener("change", (event) => {
  const editForm = event.target.closest("[data-edit-form]");
  if (editForm && event.target.name && event.target.name !== "note") refreshBookmarkDetail(editForm);
  if (editForm && event.target.name) scheduleBookmarkEditSave(editForm);
});
bookmarkEditDrawer.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    event.preventDefault();
    closeBookmarkEditor();
    return;
  }
  const tab = event.target.closest("[data-detail-tab]");
  if (tab && ["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
    event.preventDefault();
    const form = tab.closest("form");
    const tabs = [...form.querySelectorAll("[data-detail-tab]")];
    const current = tabs.indexOf(tab);
    const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : (current + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
    setBookmarkDetailTab(form, tabs[next].dataset.detailTab, true);
    return;
  }
  if (event.key === "Tab") {
    const focusable = [...bookmarkEditDrawer.querySelectorAll('a[href], button, input, select, textarea, [tabindex="0"]')]
      .filter((node) => !node.disabled && node.getClientRects().length);
    const first = focusable[0];
    const last = focusable.at(-1);
    if (first && (event.shiftKey ? document.activeElement === first : document.activeElement === last)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  }
});

bookmarkView.addEventListener("submit", (event) => {
  event.preventDefault();
  if (event.target === bookmarkForm) void submitDialog(bookmarkModal, saveBookmarkFromForm);
});

bookmarkView.addEventListener("click", (event) => {
  if (event.target.closest("#bookmark-manage-groups, [data-grouping-hint-action]")) {
    showView("groups");
    document.querySelector("#bookmark-group-name").focus();
    return;
  }
  const groupToggle = event.target.closest("[data-group-toggle]");
  if (groupToggle) {
    const id = groupToggle.dataset.groupToggle;
    const container = groupToggle.closest("#bookmark-board");
    void updateBookmarkGroups((groups) => groups.map((group) => group.id === id ? { ...group, collapsed: !group.collapsed } : group)).then(() => {
      [...container.querySelectorAll("[data-group-toggle]")].find((button) => button.dataset.groupToggle === id)?.focus();
    });
    return;
  }
  const moreButton = event.target.closest("[data-card-menu]");
  if (moreButton) {
    const menu = moreButton.parentElement.querySelector(".card-menu");
    const wasOpen = menu && !menu.hidden;
    closeAllCardMenus();
    if (menu && !wasOpen) {
      menu.hidden = false;
      menu.showPopover();
      const anchor = moreButton.getBoundingClientRect();
      menu.style.left = Math.max(8, Math.min(anchor.right, window.innerWidth - 8) - menu.offsetWidth) + "px";
      menu.style.top = Math.min(anchor.bottom + 4, window.innerHeight - menu.offsetHeight - 8) + "px";
      moreButton.setAttribute("aria-expanded", "true");
      // 窄看板第一列和末行都要给菜单留出视口内的空间。
      menu.style.translate = "";
      menu.classList.remove("opens-above");
      const { left, height } = menu.getBoundingClientRect();
      if (anchor.bottom + 4 + height > window.innerHeight - 8 && anchor.top >= height + 12) {
        menu.classList.add("opens-above");
        menu.style.top = Math.max(8, anchor.top - height - 4) + "px";
      }
      if (left < 8) menu.style.translate = `${8 - left}px 0`;
    }
    return;
  }
  const actionButton = event.target.closest("[data-card-action]");
  if (actionButton) {
    // 先退回可见的菜单按钮，原生弹窗关闭时才能正确归还焦点。
    actionButton.closest(".card-menu-wrap")?.querySelector("[data-card-menu]")?.focus({ preventScroll: true });
    closeAllCardMenus();
    const card = actionButton.closest("[data-id]");
    if (card && actionButton.dataset.cardAction === "move") {
      openGroupMove([card.dataset.id]);
      return;
    }
    if (card) void handleCardAction(actionButton.dataset.cardAction, card.dataset.id).then(() => {
      if (!bookmarkView.hidden && !card.isConnected && document.activeElement === document.body) {
        document.querySelector("#bookmark-add").focus({ preventScroll: true });
      }
    });
    return;
  }
  if (event.target.closest("#bookmark-add")) {
    openBookmarkModal();
    return;
  }
  if (event.target.closest("#bookmark-export")) {
    exportVisibleBookmarks();
    return;
  }
  if (event.target.closest("#bookmark-filter-toggle")) {
    setBookmarkFilterPanel(bookmarkFilterPanel.hidden);
    if (!bookmarkFilterPanel.hidden && event.detail === 0) bookmarkFromDisplay.focus();
    return;
  }
  const chip = event.target.closest("[data-remove-filter]");
  if (chip || event.target.closest("#filter-clear")) {
    removeBookmarkFilter(chip?.dataset.removeFilter);
    return;
  }
  if (event.target.closest("#bookmark-reveal-stages")) {
    stagePickerMenu.querySelectorAll("input").forEach(input => { input.checked = true; });
    bookmarkStageVisibility = null;
    renderBookmarks();
    bookmarkStagePicker.querySelector("summary").focus();
    return;
  }
  const phaseTab = event.target.closest("[data-phase-tab]");
  if (phaseTab) {
    if (phaseTab.dataset.phaseTab !== bookmarkPhase && followReturn) setTrackerMode("follow");
    void switchBookmarkPhase(phaseTab);
    return;
  }
  const viewModeButton = event.target.closest("[data-viewmode]");
  if (viewModeButton || event.target.closest("[data-return-board]")) {
    setTrackerMode(viewModeButton?.dataset.viewmode || "follow");
    return;
  }
  const drill = event.target.closest("[data-follow-stage]");
  if (drill) {
    setTrackerMode("board", drill.dataset.followStage);
    trackerReturn.querySelector("button").focus({preventScroll:true});
    return;
  }
  const expand = event.target.closest("[data-follow-more]");
  if (expand) {
    const stage = expand.dataset.followMore;
    if (expandedFollowStages.has(stage)) expandedFollowStages.delete(stage);
    else expandedFollowStages.add(stage);
    renderBookmarks();
    bookmarkBoard.querySelector(`[data-follow-more="${stage}"]`)?.focus({preventScroll:true});
    return;
  }
  const editButton = event.target.closest("[data-bookmark-edit]");
  if (editButton) {
    openBookmarkEditor(editButton.dataset.bookmarkEdit);
    return;
  }
  const card = event.target.closest("[data-drag-card], [data-offer-card]");
  if (card && !suppressCardClick && !event.target.closest("button, a, input, select, textarea, [data-card-drag-handle]")) {
    openBookmarkEditor(card.dataset.id);
    return;
  }
  closeAllCardMenus();
});

for (const container of [bookmarkView, bookmarkEditDrawer]) {
  container.addEventListener("error", (event) => {
    if (event.target.matches?.("img.bookmark-favicon")) tryNextBookmarkFavicon(event.target);
  }, true);
  container.addEventListener("load", (event) => {
    if (event.target.matches?.("img.bookmark-favicon")) revealBookmarkFavicon(event.target);
  }, true);
}

bookmarkView.addEventListener("dragstart", (event) => {
  const card = event.target.closest("[data-drag-card]");
  if (!card || event.target.closest("button, a, input, select, textarea")) return;
  const bookmark = bookmarks.find((item) => item.id === card.dataset.id);
  if (!bookmark) return;
  suppressCardClick = true;
  draggedBookmarkId = bookmark.id;
  // 图标只是卡片内容；从任意可拖动区域起拖都预览整张卡片。
  const rect = card.getBoundingClientRect();
  event.dataTransfer.clearData();
  event.dataTransfer.effectAllowed = "move";
  event.dataTransfer.setData("application/x-offerrich-bookmark", bookmark.id);
  event.dataTransfer.setData("text/plain", bookmark.id);
  event.dataTransfer.setDragImage(card,
    Math.round(Math.max(0, Math.min(rect.width, event.clientX - rect.left))),
    Math.round(Math.max(0, Math.min(rect.height, event.clientY - rect.top))));
  card.classList.add("is-dragging");
  bookmarkView.classList.add("is-dragging-card");
});

bookmarkView.addEventListener("dragover", (event) => {
  const target = bookmarkDropTarget(event.target);
  if (!target || (!draggedBookmarkId && !Array.from(event.dataTransfer?.types || []).includes("application/x-offerrich-bookmark"))) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = "move";
  if (dragOverTarget === target.element) return;
  dragOverTarget?.classList.remove("is-drag-over");
  target.element.classList.add("is-drag-over");
  dragOverTarget = target.element;
});

bookmarkView.addEventListener("dragleave", (event) => {
  const target = bookmarkDropTarget(event.target);
  if (!target || target.element.contains(event.relatedTarget)) return;
  target.element.classList.remove("is-drag-over");
  if (dragOverTarget === target.element) dragOverTarget = null;
});

bookmarkView.addEventListener("drop", (event) => {
  const target = bookmarkDropTarget(event.target);
  if (!target) return;
  const id = draggedBookmarkId || event.dataTransfer?.getData("application/x-offerrich-bookmark");
  if (!id || !bookmarks.some((bookmark) => bookmark.id === id)) return;
  event.preventDefault();
  clearDragState();
  window.setTimeout(() => { suppressCardClick = false; }, 0);
  void moveBookmarkToStage(id, target.stage);
});

bookmarkView.addEventListener("dragend", () => {
  clearDragState();
  window.setTimeout(() => { suppressCardClick = false; }, 0);
});

bookmarkDateRangePicker.addEventListener("click", (event) => {
  if (!event.target.closest("#bookmark-date-picker")) {
    openBookmarkDatePicker(event.target);
    return;
  }
  if (handleCalendarPanelViewClick(event, bookmarkCalendar)) {
    renderDatePicker();
    return;
  }
  const dateButton = event.target.closest("[data-calendar-date]");
  if (dateButton && !dateButton.disabled) {
    selectBookmarkDate(dateButton.dataset.calendarSide, dateButton.dataset.calendarDate);
    if (bookmarkDatePicker.hidden) bookmarkToDisplay.focus({ preventScroll: true });
    return;
  }
  if (event.target.closest("#bookmark-date-picker-close") || event.target.closest("#bookmark-date-picker-done")) {
    closeBookmarkDatePicker();
    bookmarkFromDisplay.focus({ preventScroll: true });
    return;
  }
  if (event.target.closest("#bookmark-date-picker-clear")) clearBookmarkDateRange();
});

bookmarkView.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || event.defaultPrevented || bookmarkModal.open || event.target.closest(".action-popover")) return;
  if (!bookmarkDatePicker.hidden) {
    closeBookmarkDatePicker();
    bookmarkFromDisplay.focus();
    return;
  }
  if (bookmarkStagePicker.open) {
    bookmarkStagePicker.open = false;
    bookmarkStagePicker.querySelector("summary").focus();
    return;
  }
  const openMenu = bookmarkView.querySelector("[data-card-menu][aria-expanded=true]");
  if (openMenu) {
    closeAllCardMenus();
    openMenu.focus();
  } else if (!bookmarkFilterPanel.hidden && (bookmarkFilterPanel.contains(event.target) || event.target === bookmarkFilterToggle)) {
    setBookmarkFilterPanel(false);
    bookmarkFilterToggle.focus();
  }
});

document.addEventListener("click", (event) => {
  if (!event.target.closest(".card-menu") && !event.target.closest("[data-card-menu]")) closeAllCardMenus();
  if (!eventPathContains(event, bookmarkDateRangePicker)) closeBookmarkDatePicker();
  // 点击简历日期弹层和它的触发按钮之外时收起弹层。
  if (resumeDatePicker && !eventPathContains(event, resumeDatePicker.picker) && !eventPathContains(event, resumeDatePicker.trigger)) {
    closeResumeDatePickers();
  }
  finishFilteredField();
  document.querySelectorAll("details.stage-picker[open]").forEach((picker) => {
    if (!picker.contains(event.target)) picker.removeAttribute("open");
  });
});

document.addEventListener("keydown", (event) => {
  if (event.target.closest("dialog")) return;
  if (event.key === "Escape" && resumeDatePicker) closeResumeDatePickers();
});

document.addEventListener("scroll", e => {
  if (!e.target.closest?.(".card-menu") && bookmarkView.querySelector("[data-card-menu][aria-expanded=true]")) closeAllCardMenus();
}, true);

window.addEventListener("resize", () => {
  closeAllCardMenus();
  if (resumeDatePicker) alignDatePicker(resumeDatePicker.picker, resumeDatePicker.container);
});

bookmarkSearch.addEventListener("input", renderBookmarks);
function chooseGroup(id) {
  groupScope = id;
  groupSelection.clear();
  bookmarkGroupSearch.value = "";
  renamingBookmarkGroupId = "";
  renderBookmarkGroupManager();
  bookmarkGroupRecords.scrollTop = 0;
  bookmarkGroupManagerList.querySelector('[aria-pressed="true"]')?.focus();
}

directorySearch.addEventListener("input", renderBookmarkGroupManager);
bookmarkGroupSearch.addEventListener("input", () => {
  groupSelection.clear();
  renderBookmarkGroupRecords();
  bookmarkGroupRecords.scrollTop = 0;
});
document.querySelector("#group-batch").addEventListener("click", () => openGroupMove([...groupSelection]));
bookmarkGroupsView.addEventListener("change", async event => {
  const input = event.target;
  if (input.id === "group-select-all") {
    groupSelection.clear();
    if (input.checked) for (const row of groupResults) groupSelection.add(row.id);
    syncGroupSelection();
  } else if (input.matches("[data-group-check]")) {
    if (input.checked) groupSelection.add(input.value);
    else groupSelection.delete(input.value);
    syncGroupSelection();
  } else if (input.matches("[data-position]")) {
    const id = input.dataset.position;
    const position = Number(input.value);
    const old = bookmarkGroups.findIndex(g => g.id === id);
    const target = bookmarkGroups[position];
    if (!target || old === position) return;
    const ok = await updateBookmarkGroups(groups => reorderBookmarkGroups(groups, id, target.id, position > old), "已更新分组顺序");
    if (!ok) input.value = String(old);
    bookmarkGroupManagerList.querySelector('[aria-pressed="true"]')?.scrollIntoView({block:"nearest"});
  }
});
bookmarkGroupsView.addEventListener("click", async (event) => {
  if (event.target.closest("[data-group-return]")) {
    clearGroupDragState();
    showView("bookmarks");
    (bookmarkToolsToggle.getClientRects().length ? bookmarkToolsToggle : document.querySelector("#bookmark-manage-groups")).focus();
    return;
  }
  const groupLink = event.target.closest("[data-group-target], [data-group-all]");
  if (groupLink) {
    if (!suppressGroupCardClick) chooseGroup(groupLink.dataset.groupTarget ?? null);
    return;
  }
  const move = event.target.closest("[data-group-move]");
  if (move) { openGroupMove([move.dataset.groupMove]); return; }
  if (event.target.closest("[data-tracker-undo]")) { undoTrackerEdit(); return; }
  const record = event.target.closest("[data-group-record]");
  if (record) {
    if (!suppressGroupCardClick) openBookmarkEditor(record.dataset.groupRecord);
    return;
  }
  const title = event.target.closest("[data-group-title]");
  if (title) {
    if (suppressGroupCardClick) return;
    renamingBookmarkGroupId = title.dataset.groupTitle;
    renderBookmarkGroupManager();
    const form = [...currentGroupPanel.querySelectorAll("[data-group-rename]")].find((item) => item.dataset.groupRename === renamingBookmarkGroupId);
    form?.elements.groupName.focus();
    form?.elements.groupName.select();
    return;
  }
  if (event.target.closest("[data-group-rename-cancel]")) {
    closeBookmarkGroupRename();
    return;
  }
  const deleteGroup = event.target.closest("[data-group-delete]");
  if (!deleteGroup) return;
  const id = deleteGroup.dataset.groupDelete;
  const group = bookmarkGroups.find((item) => item.id === id);
  if (!group || !await confirmDeletion("删除分组？", `「${group.name}」中的职位会移回未分组，投递记录会保留。`)) return;
  const deleted = await updateBookmarkGroups(groups => groups.filter(item => item.id !== id), "已删除分组，记录已移回未分组");
  if (deleted && document.activeElement === document.body) document.querySelector("#bookmark-group-name").focus({ preventScroll: true });
});
// 换组拖动只属于独立设置页，使用与投递看板不同的载荷类型。
bookmarkGroupsView.addEventListener("dragstart", (event) => {
  const card = event.target.closest("[data-group-record]");
  const group = card ? null : event.target.closest("[data-group-sort]");
  if (!card && !group) return;
  if (group && event.target.closest("input, select, textarea, form, [data-group-delete]")) {
    event.preventDefault();
    return;
  }
  if (card && !bookmarks.some((record) => record.id === card.dataset.groupRecord)) return;
  if (group && !bookmarkGroups.some((item) => item.id === group.dataset.groupSort)) return;
  suppressGroupCardClick = true;
  draggedGroupRecordId = card?.dataset.groupRecord || "";
  draggedBookmarkGroupId = group?.dataset.groupSort || "";
  (card || group).classList.add("is-dragging");
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData(group ? "application/x-offerrich-group-order" : "application/x-offerrich-group-record", draggedBookmarkGroupId || draggedGroupRecordId);
  }
});
bookmarkGroupsView.addEventListener("dragover", (event) => {
  const target = event.target.closest("[data-group-target]");
  const types = Array.from(event.dataTransfer?.types || []);
  const sorting = Boolean(draggedBookmarkGroupId || types.includes("application/x-offerrich-group-order"));
  if (!target || (sorting ? !target.dataset.groupTarget || target.dataset.groupTarget === draggedBookmarkGroupId : !draggedGroupRecordId && !types.includes("application/x-offerrich-group-record"))) return;
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
  if (groupDragTarget !== target) {
    groupDragTarget?.classList.remove("is-drag-over");
    groupDragTarget?.classList.remove("is-sort-before", "is-sort-after");
    groupDragTarget = target;
  }
  scrollGroupDirectory(event.clientY);
  if (sorting) {
    const after = bookmarkGroupSortAfter(target, event);
    target.classList.remove("is-sort-before", "is-sort-after");
    target.classList.add(after ? "is-sort-after" : "is-sort-before");
  } else target.classList.add("is-drag-over");
});
bookmarkGroupsView.addEventListener("dragleave", (event) => {
  if (groupDragTarget && !groupDragTarget.contains(event.relatedTarget)) {
    groupScrollSpeed = 0;
    groupDragTarget.classList.remove("is-drag-over");
    groupDragTarget.classList.remove("is-sort-before", "is-sort-after");
    groupDragTarget = null;
  }
});
bookmarkGroupsView.addEventListener("drop", (event) => {
  const target = event.target.closest("[data-group-target]");
  const groupId = draggedBookmarkGroupId || event.dataTransfer?.getData("application/x-offerrich-group-order");
  if (groupId) {
    if (!target?.dataset.groupTarget) return;
    event.preventDefault();
    const after = bookmarkGroupSortAfter(target, event);
    finishGroupDrag();
    void updateBookmarkGroups((groups) => reorderBookmarkGroups(groups, groupId, target.dataset.groupTarget, after), "已更新分组顺序");
    return;
  }
  const id = draggedGroupRecordId || event.dataTransfer?.getData("application/x-offerrich-group-record");
  if (!target || !id) return;
  event.preventDefault();
  finishGroupDrag();
  void moveBookmarkToGroup(id, target.dataset.groupTarget);
});
bookmarkGroupsView.addEventListener("dragend", finishGroupDrag);
bookmarkGroupsView.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && event.target.closest(".bookmark-group-title-form")) {
    event.preventDefault();
    closeBookmarkGroupRename();
  }
});
bookmarkFilter.addEventListener("change", renderBookmarks);
bookmarkCompanyTypeFilter.addEventListener("change", renderBookmarks);
bookmarkApplicationTypeFilter.addEventListener("change", renderBookmarks);
stagePickerMenu.addEventListener("change", () => {
  const checked = [...stagePickerMenu.querySelectorAll("input:checked")].map((input) => input.value);
  bookmarkStageVisibility = checked.length === BOOKMARK_BOARD_STAGES.length ? null : new Set(checked);
  renderBookmarks();
});

async function boot() {
  const [storedLibrary, storedProfile, storedAttachments, aiConfig, storedBookmarks, pendingUpdateLog, storedBookmarkGroups] = await Promise.all([
    loadResumeLibrary(), loadProfile(), loadAttachments(), loadAiConfig(), loadBookmarks(), loadPendingUpdateLog(), loadBookmarkGroups()
  ]);
  // 旧版本只有一份 `offerResumeProfile`，升级后迁移成简历清单中的「我的简历」，
  // 已填写的资料原样保留；这里不主动改写快照键，未保存过资料的新用户仍然是“没有简历资料”。
  resumeLibrary = ensureLibrary(storedLibrary, storedProfile);
  // 打开设置页时总是先展示默认简历；临时查看其他简历不会持久改变默认简历。
  resumeLibrary = selectResume(resumeLibrary, resumeLibrary.defaultResumeId);
  activeResumeId = resumeLibrary.activeResumeId;
  await saveResumeLibrary(resumeLibrary);
  state = mergeStoredState(getActiveResume(resumeLibrary)?.profile);
  Object.keys(ATTACHMENT_DEFINITIONS).forEach((kind) => renderAttachment(kind, storedAttachments[kind]));
  bookmarks = storedBookmarks;
  bookmarkGroups = storedBookmarkGroups;
  const jevConfig = aiConfig?.provider === "jev" ? aiConfig : null;
  storedAiAccessToken = jevConfig?.accessToken || "";
  aiEnabled.checked = Boolean(jevConfig?.enabled);
  aiAccessToken.placeholder = storedAiAccessToken ? "Jev API Key 已保存；留空保留" : "填写 Jev API Key";
  aiSaveStatus.textContent = jevConfig?.enabled ? "已启用 Jev · jev-latest" : "填写 Jev API Key 后启用";
  viewDataReady = true;
  let savedView = "resume";
  try {
    savedView = localStorage.getItem(VIEW_STORAGE_KEY) || "resume";
  } catch {}
  const openPersonal = window.location.hash === "#bookmarks/feishu";
  if (openPersonal) window.history.replaceState(null, "", "#bookmarks");
  const hashView = window.location.hash.replace(/^#/, "");
  showView(["bookmarks", "groups", "resume", "visualization", "workbench", "updates", "about"].includes(hashView) ? hashView : savedView);
  syncSaveStatusIdle();
  syncBackToTop();
  if (openPersonal) document.querySelector("#bookmark-feishu").click();
  else if (pendingUpdateLog) showUpdateLog(pendingUpdateLog);
  checkBookmarkFaviconPermission();
}

const BACK_TO_TOP_THRESHOLD = 420;
let backToTopVisible = null;

// 只有向下滑过一屏左右才出现，避免在页面顶部遮挡内容。
function syncBackToTop() {
  if (!backToTopButton) return;
  const visible = window.scrollY > BACK_TO_TOP_THRESHOLD;
  if (visible === backToTopVisible) return;
  backToTopVisible = visible;
  backToTopButton.hidden = !visible;
}

backToTopButton?.addEventListener("click", () => {
  window.scrollTo({ top: 0, behavior: "smooth" });
  syncBackToTop();
});
window.addEventListener("scroll", syncBackToTop, { passive: true });

boot().catch(reportResumeActionError);
