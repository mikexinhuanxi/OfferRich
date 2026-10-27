(() => {
const FLOATING_UI_VERSION = "1.34.1";
if (!globalThis.OfferAutofillRuntime || !globalThis.OfferPageDom || !globalThis.OfferMessages) {
  let notice = document.getElementById("offer-autofill-load-error");
  if (!notice) {
    notice = document.createElement("div");
    notice.id = "offer-autofill-load-error";
    notice.setAttribute("data-offer-ui", "");
    notice.style.cssText = "position:fixed;right:20px;top:20px;z-index:2147483647;max-width:360px;padding:16px;background:white;color:#a23d23;border:1px solid #a23d23;border-radius:10px;font:14px/1.6 sans-serif;box-shadow:0 4px 20px #0002";
    document.documentElement.append(notice);
  }
  notice.textContent = "OfferRich 模块未完整加载。请在浏览器扩展管理页重新加载 OfferRich，再刷新当前网申页面。";
  return;
}
if (globalThis.__OfferFloatingUiLoaded && globalThis.__OfferFloatingUiVersion === FLOATING_UI_VERSION) return;
if (globalThis.__OfferFloatingUiLoaded) {
  throw new Error("OfferRich 页面浮窗版本过旧。请刷新当前网申页面后重新打开插件。");
}
document.getElementById("offer-autofill-load-error")?.remove();

const STORAGE_KEY = "offerResumeProfile";
const ATTACHMENT_STORAGE_KEY = "offerResumeAttachment";
const { normalizeAttachments } = globalThis.OfferAttachmentSchema;
const { RESUME_SCHEMA, RESUME_EDITOR_SCHEMA } = globalThis.OfferResumeSchema;
const { buildProfileEntries, matchEntriesForTitle } = globalThis.OfferFieldMatcher;
const {
  STAGE_OPTIONS: BOOKMARK_STAGE_OPTIONS,
  COMPANY_TYPE_OPTIONS: BOOKMARK_COMPANY_TYPE_OPTIONS,
  APPLICATION_TYPE_OPTIONS: BOOKMARK_APPLICATION_TYPE_OPTIONS,
  cleanText,
  filterBookmarks,
  findSameBookmark,
  loadBookmarks,
  loadBookmarkGroups,
  assignBookmarkGroup,
  saveBookmarkBoardState,
  removeBookmark: removeStoredBookmark,
  saveBookmarks,
  detectCompanyFromPageData,
  upsertBookmark,
  urlHost
} = globalThis.OfferCompanyBookmarks;
const engine = globalThis.OfferAutofillRuntime;
const PageDom = globalThis.OfferPageDom;
let host;
let root;
let profile;
let manualEntries = [];
let selectedTarget = null;
let selectedTargetLabel = "";
let pollTimer;
let qrDrop;
let startError = "";
let manualMode = "manual";
let pickingSection = false;
let selectedPageSection = null;
let sectionHighlightCleanup = () => {};
let bookmarks = [];
let bookmarkGroups = [];
let bookmarkSaving = false;
let editingBookmarkId = "";
let lastCollectedBookmark = null;
let bookmarkSearch = "";
let bookmarkStatusFilter = "";
let deleteArmed = { id: "", timer: 0 };
let manualCopyRequest = 0;
let aiStatus = { enabled: false, configured: false, provider: "jev", model: "jev-latest" };
const REVIEW_NOTICE = "简历上传完成后会先暂停填写。请检查招聘网站当前识别结果；确认后才会重新扫描整个页面，并按本地资料覆盖填写。若发现本地没有的自动打开经历，确认后会整段跳过。";

const escapeHtml = (value) => String(value ?? "")
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;")
  .replaceAll("'", "&#039;");

function loadProfile() {
  return new Promise((resolve) => {
    chrome.storage.local.get([STORAGE_KEY], (result) => resolve(result[STORAGE_KEY] || null));
  });
}

function loadAttachments() {
  return new Promise((resolve) => {
    chrome.storage.local.get([ATTACHMENT_STORAGE_KEY], (result) => resolve(normalizeAttachments(result[ATTACHMENT_STORAGE_KEY])));
  });
}

function runtimeMessage(message) {
  const { type, ...payload } = message;
  return globalThis.OfferMessages.request('content', type, payload);
}

async function loadAiStatus() {
  try {
    aiStatus = await runtimeMessage({ type: "OFFER_AI_STATUS" });
  } catch {
    aiStatus = { enabled: false, configured: false, provider: "jev", model: "jev-latest" };
  }
  const badge = root?.querySelector("[data-ai-state]");
  const choice = root?.querySelector("[data-use-ai]");
  const available = Boolean(!choice?.closest("[data-ai-feature]")?.hidden && aiStatus.enabled && aiStatus.configured);
  if (badge) {
    const providerName = "Jev";
    badge.textContent = available ? `${providerName} · ${aiStatus.model}` : "未启用";
    badge.classList.toggle("enabled", available);
  }
  if (choice) {
    choice.disabled = !available;
    if (!available) choice.checked = false;
    else if (choice.dataset.initialized !== "true") choice.checked = true;
    choice.dataset.initialized = "true";
  }
}

function sectionMarkup(section) {
  const entries = manualEntries.filter((entry) => entry.sectionId === section.id);
  if (!entries.length) {
    return [
      '<section class="resume-section', section.customRows ? ' custom-manual-section' : '', '" id="offer-resume-', escapeHtml(section.id), '">',
      '<h3>', escapeHtml(section.title), '</h3>',
      '<div class="empty-section">暂无已填写内容</div>',
      '</section>'
    ].join("");
  }
  const groups = new Map();
  for (const entry of entries) {
    const itemIndex = Number(entry.key.split(".")[1]) || 0;
    if (!groups.has(itemIndex)) groups.set(itemIndex, []);
    groups.get(itemIndex).push(entry);
  }
  const itemMarkup = Array.from(groups, ([itemIndex, itemEntries]) => [
    '<div class="resume-item">',
    section.repeatable ? '<div class="resume-item-title">第 ' + (itemIndex + 1) + ' 条</div>' : "",
    '<div class="value-list">',
    itemEntries.map((entry) => [
      '<button class="manual-value" type="button" data-entry-key="', escapeHtml(entry.key),
      '" title="', escapeHtml(entry.value), '｜单击复制，双击填入当前选中的网页输入框">',
      '<span class="value-label">', escapeHtml(entry.label), '</span>',
      '<strong>', escapeHtml(entry.value), '</strong>',
      '</button>'
    ].join("")).join(""),
    '</div></div>'
  ].join("")).join("");
  return [
    '<section class="resume-section', section.customRows ? ' custom-manual-section' : '', '" id="offer-resume-', escapeHtml(section.id), '">',
    '<h3>', escapeHtml(section.title), '<span>', entries.length, ' 项</span></h3>',
    itemMarkup,
    '</section>'
  ].join("");
}

function renderManualProfile() {
  manualEntries = profile
    ? buildProfileEntries(profile, RESUME_EDITOR_SCHEMA, { includeEditorOnly: true })
    : [];
  const nav = root.querySelector("[data-resume-nav]");
  const preview = root.querySelector("[data-resume-preview]");
  nav.innerHTML = RESUME_EDITOR_SCHEMA.map((section) => [
    '<button type="button" data-section-link="', escapeHtml(section.id), '">',
    '<span>', escapeHtml(section.title), '</span>',
    '<b data-unused-count></b>',
    '</button>'
  ].join("")).join("");
  preview.innerHTML = profile
    ? RESUME_EDITOR_SCHEMA.map(sectionMarkup).join("")
    : '<div class="empty-profile"><strong>还没有简历资料</strong><span>请先点击“编辑资料”进行填写并保存。</span></div>';
}

function unusedEntryDescription(entry) {
  const section = RESUME_EDITOR_SCHEMA.find((item) => item.id === entry.sectionId);
  const repeatLabel = section?.repeatable ? `第 ${Number(entry.itemIndex || 0) + 1} 条 · ` : "";
  return repeatLabel + entry.label;
}

function updateUnusedProfileMarkers(status) {
  const unusedEntries = status.status === "completed" && Array.isArray(status.unusedEntries)
    ? status.unusedEntries
    : [];
  const unusedKeys = new Set(unusedEntries.map((entry) => entry.key));
  const bySection = new Map();
  for (const entry of unusedEntries) {
    if (!bySection.has(entry.sectionId)) bySection.set(entry.sectionId, []);
    bySection.get(entry.sectionId).push(entry);
  }

  root.querySelectorAll("[data-section-link]").forEach((button) => {
    const entries = bySection.get(button.dataset.sectionLink) || [];
    const badge = button.querySelector("[data-unused-count]");
    button.classList.toggle("unused", entries.length > 0);
    button.title = entries.length ? `本次未使用：${entries.map(unusedEntryDescription).join("、")}` : "";
    if (badge) badge.textContent = entries.length ? `未用 ${entries.length}` : "";
  });
  root.querySelectorAll("[data-entry-key]").forEach((button) => {
    button.classList.toggle("unused-entry", unusedKeys.has(button.dataset.entryKey));
  });
}

function statusLabels(status) {
  return { idle: "等待开始", preparing: "准备中", prepared: "已识别", running: "正在填写", paused: "已暂停", reviewing: "等待检查", completed: "填写完成", stopped: "已停止" }[status] || status;
}

function updateReviewPanel(status) {
  const card = root.querySelector("[data-review-card]");
  if (!card) return;
  const review = status.review || {};
  const active = status.status === "reviewing" && review.active;
  card.hidden = !active;
  if (!active) return;
  root.querySelector("[data-review-title]").textContent = review.label || "当前识别区域";
  root.querySelector("[data-review-progress]").textContent = `${Math.min((review.index || 0) + 1, review.total || 0)} / ${review.total || 0}`;
  root.querySelector("[data-review-fields]").innerHTML = (review.fields || []).map((field) =>
    `<div><span>${escapeHtml(field.label)}</span><strong title="${escapeHtml(field.value)}">${escapeHtml(field.value)}</strong></div>`
  ).join("");
  root.querySelector("[data-review-prev]").disabled = !review.canPrevious;
  root.querySelector("[data-review-next]").disabled = !review.canNext;
  root.querySelector("[data-review-delete]").disabled = !review.canDelete;
}

let diagnosticRenderKey = "";
function renderDiagnostics(status) {
  const containers = root.querySelectorAll("[data-diagnostics]");
  if (!containers.length) return;
  const busy = ["preparing", "prepared", "reviewing", "running", "paused"].includes(status.status);
  const fields = status.fields || [];
  const key = JSON.stringify([fields, status.fieldChoices, busy, status.blockedFrames]);
  if (key === diagnosticRenderKey) return;
  diagnosticRenderKey = key;
  const markup = '<strong>待处理字段（' + fields.length + '）</strong>'
    + (status.blockedFrames ? '<p>有 ' + status.blockedFrames + ' 个嵌入页面无法读取，可在新标签页打开后使用插件。</p>' : '')
    + '<small>这里只显示可读取控件。封闭组件和跨域嵌入页面可能无法识别。</small>'
    + fields.map(field => {
      const choices = (status.fieldChoices || []).map(choice => '<option value="' + escapeHtml(choice.key) + '"' + (choice.key === field.entryKey ? ' selected' : '') + '>' + escapeHtml(choice.label) + '</option>').join("");
      return '<div class="diagnostic-field" data-field-id="' + escapeHtml(field.id) + '"><b>' + escapeHtml(field.label) + '</b><p>' + escapeHtml(field.reason) + (field.code ? ' <small>' + escapeHtml(field.code) + '</small>' : '') + '</p>'
        + '<button type="button" data-field-action="focus">定位</button> <button type="button" data-field-action="retry"' + (busy ? ' disabled' : '') + '>重试此项</button>'
        + '<label>对应资料字段<select aria-label="选择对应资料字段"' + (busy ? ' disabled' : '') + '><option value="">请选择</option>' + choices + '</select></label>'
        + '<button type="button" data-field-action="remember"' + (busy ? ' disabled' : '') + '>记住映射</button></div>';
    }).join("")
    + '<button type="button" data-clear-mappings' + (busy ? ' disabled' : '') + '>清除本页映射记忆</button>';
  containers.forEach(container => { container.innerHTML = markup; });
}

async function handleDiagnosticAction(event) {
  const button = event.target.closest("button");
  if (!button) return;
  try {
    if (button.hasAttribute("data-clear-mappings")) { applyStatus(await engine.clearSiteMappings()); setMessage("本页映射记忆已清除。"); return; }
    const row = button.closest("[data-field-id]");
    if (!row) return;
    const id = row.dataset.fieldId;
    if (button.dataset.fieldAction === "focus") engine.focusField(id);
    if (button.dataset.fieldAction === "remember") {
      applyStatus(await engine.rememberField(id, row.querySelector("select").value));
      setMessage("已记住字段对应关系，点击重试才会填写；经历条目仍按页面证据确认。");
    }
    if (button.dataset.fieldAction === "retry") { button.disabled = true; applyStatus(await engine.retryField(id)); }
  } catch (error) {
    diagnosticRenderKey = "";
    renderDiagnostics(engine.publicStatus());
    setMessage(error.message || "操作失败", true);
  }
}

function applyStatus(status) {
  if (!status || !root) return;
  root.querySelectorAll("[data-status]").forEach(node => { node.textContent = status.dialogRun?.awaitingClose && status.status !== "paused" ? "等待检查并保存" : statusLabels(status.status); });
  root.querySelectorAll("[data-status-dot]").forEach(node => { node.className = "status-dot " + status.status; });
  root.querySelectorAll("[data-progress]").forEach(node => { node.textContent = (status.processed || 0) + " / " + (status.total || 0); });
  root.querySelectorAll("[data-progress-bar]").forEach(node => { node.style.width = status.total
    ? Math.round((status.processed / status.total) * 100) + "%"
    : "0%"; });
  root.querySelectorAll("[data-current]").forEach(node => { node.textContent = status.currentLabel || "将识别当前页面，并从最上方字段开始。"; });
  root.querySelectorAll("[data-result]").forEach(node => { node.textContent = [
    "资料值 ", status.profileEntries || 0, " 项 · 控件 ", status.detected || 0,
    " 个 · 匹配 ", status.matched || 0, " 项 · 已有 ", status.skippedExisting || 0, " 项"
  ].join(""); });
  if (status.aiMatched) root.querySelectorAll("[data-result]").forEach(node => { node.textContent += ` · AI ${status.aiMatched} 项`; });
  renderDiagnostics(status);
  updateReviewPanel(status);
  updateUnusedProfileMarkers(status);
  const fillingActive = status.status === "running" || status.status === "paused";
  const workflowActive = fillingActive || status.status === "reviewing" || status.status === "preparing" || status.status === "prepared";
  root.querySelector("[data-start]").disabled = workflowActive;
  root.querySelector("[data-section-start]").disabled = workflowActive || !selectedPageSection || pickingSection;
  root.querySelector("[data-pick-section]").disabled = workflowActive;
  root.querySelector("[data-source-section]").disabled = workflowActive;
  root.querySelector("[data-source-record]").disabled = workflowActive;
  root.querySelector("[data-section-run]").textContent = status.sectionRun ? `${status.sectionRun.pageTitle} → ${status.sectionRun.resumeTitle}`
    + (status.sectionRun.recordIndex !== undefined ? ` · 第 ${status.sectionRun.recordIndex + 1} 条记录` : "") : "";
  const unused = status.sectionRun ? (status.unusedEntries || []) : [];
  root.querySelector("[data-section-unused]").textContent = unused.length ? `本分区未使用 ${unused.length} 项：` + unused.map(entry => `第 ${entry.itemIndex + 1} 条 · ${entry.label}`).join("、") + "。可能缺少网页控件、保留了已有值或尚未打开下一条；可切换到手动填写补充。" : "";
  root.querySelectorAll("[data-pause]").forEach(node => { node.disabled = !fillingActive; });
  root.querySelectorAll("[data-stop]").forEach(node => { node.disabled = !workflowActive; });
  root.querySelectorAll("[data-pause]").forEach(node => { node.textContent = status.status === "paused" ? "继续" : "暂停"; });
  if (startError && !workflowActive) {
    setMessage(startError, true);
  } else if (status.dialogRun?.awaitingClose) {
    setMessage("请检查当前弹窗并自行点击网页确定；弹窗关闭后继续下一条。暂停可阻止继续，停止可结束本轮。");
  } else if (status.status === "reviewing") {
    setMessage(REVIEW_NOTICE);
  } else if (status.status === "stopped") {
    setMessage(startError || status.failedFields?.at(-1) || status.currentLabel || "已停止填写", Boolean(startError || status.failedFields?.length));
  } else if (status.status === "completed" && status.failedFields?.length) {
    setMessage(`有 ${status.failedCount ?? status.failedFields.length} 项未被网页确认：${status.failedFields[0]}`, true);
  } else if (status.status === "completed" && status.sectionRun) {
    setMessage(`分区填写完成：成功 ${status.filled || 0} 项，未使用 ${status.unusedEntries?.length || 0} 项。请检查并自行保存，再选择下一部分。`);
  } else if (status.status === "completed" && status.unusedEntries?.length) {
    setMessage(`填写完成。左侧快速导航已标出 ${status.unusedEntries.length} 项本次未使用的资料。`);
  } else if (status.status === "completed") {
    setMessage("填写完成，本次可自动填写的资料均已使用。");
  } else {
    const uploaded = Object.values(status.attachments || {})
      .filter((attachment) => attachment?.status === "uploaded");
    if (uploaded.length) setMessage(`已上传 ${uploaded.length} 份附件，正在继续填写。`);
  }
}

function setMessage(text, error = false) {
  const message = root.querySelector("[data-message]");
  message.textContent = text;
  message.classList.toggle("error", error);
}

async function writeClipboardText(value) {
  const text = String(value ?? "");
  if (typeof navigator.clipboard?.writeText === "function") {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {}
  }

  const previousTarget = selectedTarget;
  const previousTargetLabel = selectedTargetLabel;
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.dataset.offerClipboardFallback = "true";
  Object.assign(textarea.style, {
    position: "fixed",
    top: "-1000px",
    left: "-1000px",
    width: "1px",
    height: "1px",
    opacity: "0",
    pointerEvents: "none"
  });
  (document.body || document.documentElement).append(textarea);
  try {
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);
    const copied = typeof document.execCommand === "function" && document.execCommand("copy");
    if (!copied) throw new Error("clipboard unavailable");
  } finally {
    textarea.remove();
    selectedTarget = previousTarget;
    selectedTargetLabel = previousTargetLabel;
  }
}

async function copyManualValue(button) {
  const request = ++manualCopyRequest;
  const entry = manualEntries.find((item) => item.key === button.dataset.entryKey);
  if (!entry) return;
  try {
    await writeClipboardText(entry.value);
  } catch {
    if (request === manualCopyRequest) setMessage("复制失败，请检查浏览器的剪贴板权限。", true);
    return;
  }
  if (request !== manualCopyRequest) return;
  button.classList.add("copied");
  window.setTimeout(() => button.classList.remove("copied"), 900);
  setMessage("已复制“" + entry.label + "”。");
}

function targetName(element) {
  const aria = element.getAttribute("aria-label");
  const placeholder = element.getAttribute("placeholder");
  const name = element.getAttribute("name");
  const id = element.id;
  let label = "";
  if (id) {
    try { label = globalThis.OfferPageDom.rootOf(element).querySelector('label[for="' + CSS.escape(id) + '"]')?.textContent?.trim() || ""; } catch {}
  }
  return label || aria || placeholder || name || element.tagName.toLowerCase();
}

function scrollManualEntryIntoView(button) {
  const preview = root.querySelector("[data-resume-preview]");
  if (!preview || !button) return;
  const previewRect = preview.getBoundingClientRect();
  const buttonRect = button.getBoundingClientRect();
  const rowTop = preview.scrollTop + buttonRect.top - previewRect.top;
  const centerOffset = Math.max(8, (preview.clientHeight - buttonRect.height) / 2);
  preview.scrollTo({ top: Math.max(0, rowTop - centerOffset), behavior: "smooth" });
}

function updateSelectedTarget(element) {
  const target = engine.targetFromElement(element);
  if (!target) return;
  selectedTarget = target.element;
  selectedTargetLabel = targetName(target.element);
  if (!root) return;
  const badge = root.querySelector("[data-selected-target]");
  badge.textContent = "已选择：" + selectedTargetLabel;
  badge.classList.add("selected");
}

function trackPageTarget(event) {
  const actualTarget = event.composedPath?.()[0] || event.target;
  if (actualTarget?.dataset?.offerClipboardFallback) return;
  if (event.target === host || host?.contains?.(event.target)) return;
  updateSelectedTarget(actualTarget);
}

function selectionSectionContext(element) {
  let node = element;
  for (let depth = 0; node && depth < 8; depth += 1, node = node.parentElement) {
    const heading = node.querySelector?.(":scope > h1, :scope > h2, :scope > h3, :scope > h4, :scope > legend, :scope > .section-title");
    const text = heading?.textContent?.replace(/\s+/g, " ").trim();
    if (text) return text;
  }
  const selectionTop = element?.getBoundingClientRect?.().top + window.scrollY;
  if (!Number.isFinite(selectionTop)) return "";
  let nearest = "";
  for (const heading of globalThis.OfferPageDom.rootOf(element).querySelectorAll("h1,h2,h3,h4,legend,.section-title")) {
    if (heading.closest("#offer-sequential-autofill-overlay")) continue;
    const rect = heading.getBoundingClientRect();
    const style = globalThis.OfferPageDom.viewOf(heading).getComputedStyle(heading);
    if (!rect.width || !rect.height || style.display === "none" || style.visibility === "hidden") continue;
    const top = rect.top + window.scrollY;
    if (top <= selectionTop) nearest = heading.textContent?.replace(/\s+/g, " ").trim() || nearest;
  }
  return nearest;
}

function directTargetNearTitle(selectionElement) {
  const controlSelector = 'input:not([type="hidden"]):not([type="file"]),textarea,select,[contenteditable="true"],[role="combobox"],[role="radio"]';
  const label = selectionElement.closest("label");
  const labelledControl = label?.control || label?.querySelector(controlSelector);
  if (engine.targetFromElement(labelledControl)) return labelledControl;
  const container = selectionElement.closest([
    ".el-form-item", ".ant-form-item", ".arco-form-item", ".semi-form-field",
    ".form-item", ".form-group", ".field", "[class*='form-item']", "[class*='formItem']",
    "[class*='FormItem']", "[class*='field']", "fieldset"
  ].join(","));
  const nearbyControl = container?.querySelector(controlSelector);
  return engine.targetFromElement(nearbyControl) ? nearbyControl : null;
}

const FIELD_TITLE_SELECTOR = [
  "label", "legend", ".el-form-item__label", ".ant-form-item-label", ".arco-form-item-label",
  ".form-label", ".FormLabel", "[class*='form-label']", "[class*='FormLabel']",
  ".field-label", ".field-title", "[class*='fieldLabel']", "[class*='fieldTitle']"
].join(",");
const FIELD_TITLE_CONTROL_SELECTOR = 'input:not([type="hidden"]):not([type="file"]),textarea,select,[contenteditable="true"],[role="combobox"],[role="radio"]';

function cleanFieldTitleText(element) {
  return String(element?.textContent ?? "")
    .replace(/^[\s*＊•·]+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function titleIsNearControl(titleElement, control) {
  if (!titleElement || !control) return false;
  const titleRect = titleElement.getBoundingClientRect();
  const controlRect = control.getBoundingClientRect();
  if (!titleRect.width || !titleRect.height || !controlRect.width || !controlRect.height) return false;

  const titleCenterY = titleRect.top + titleRect.height / 2;
  const controlCenterY = controlRect.top + controlRect.height / 2;
  const horizontalGap = controlRect.left - titleRect.right;
  const verticalDistance = Math.abs(controlCenterY - titleCenterY);
  if (horizontalGap >= -12 && horizontalGap <= 380 && verticalDistance <= Math.max(34, controlRect.height * 0.8)) return true;

  const verticalGap = controlRect.top - titleRect.bottom;
  const horizontalOverlap = Math.min(titleRect.right, controlRect.right) - Math.max(titleRect.left, controlRect.left);
  return verticalGap >= -10
    && verticalGap <= 90
    && (horizontalOverlap > 0 || Math.abs((titleRect.left + titleRect.width / 2) - (controlRect.left + controlRect.width / 2)) <= controlRect.width * 0.65);
}

function fieldTitleElementForClick(element) {
  if (!element?.matches || element.closest(FIELD_TITLE_CONTROL_SELECTOR)) return null;
  const semanticTitle = element.closest(FIELD_TITLE_SELECTOR);
  if (semanticTitle) {
    const nestedControls = semanticTitle.querySelectorAll(FIELD_TITLE_CONTROL_SELECTOR);
    if (![...nestedControls].some((control) => control.matches('input[type="radio"],input[type="checkbox"],[role="radio"]'))) {
      const target = directTargetNearTitle(semanticTitle);
      if (target && titleIsNearControl(semanticTitle, target)) return semanticTitle;
    }
  }

  for (let node = element, depth = 0; node && depth < 3; node = node.parentElement, depth += 1) {
    if (node.querySelector(FIELD_TITLE_CONTROL_SELECTOR)) continue;
    const title = cleanFieldTitleText(node);
    if (title.length < 2 || title.length > 80) continue;
    const target = directTargetNearTitle(node);
    if (target && titleIsNearControl(node, target)) return node;
  }
  return null;
}

function chooseTitleMatch(titleMatches, selectionElement) {
  if (!titleMatches.length) return null;
  const bestScore = titleMatches[0].score;
  const candidates = titleMatches.filter((match) => match.score === bestScore);
  const directTarget = directTargetNearTitle(selectionElement);
  if (!profile || !selectionElement) return { entry: candidates[0].entry, target: directTarget };
  const analysisMatches = engine.manualMatches(profile);
  const selectedRect = globalThis.OfferPageDom.rect(selectionElement);
  const centerX = selectedRect.left + selectedRect.width / 2;
  const centerY = selectedRect.top + selectedRect.height / 2;
  const positioned = candidates.map((candidate) => {
    const targetMatch = analysisMatches.find((match) => (match.sourceKey || match.entry.key) === candidate.entry.key);
    const target = targetMatch?.target?.element ?? null;
    if (!target) return { ...candidate, target, distance: Infinity };
    const rect = globalThis.OfferPageDom.rect(target);
    return {
      ...candidate,
      target,
      distance: Math.hypot(rect.left + rect.width / 2 - centerX, rect.top + rect.height / 2 - centerY)
    };
  }).sort((a, b) => a.distance - b.distance || a.entry.order - b.entry.order);
  const chosen = positioned[0];
  return { entry: chosen.entry, target: directTarget || chosen.target };
}

function focusMatchedEntry(entry, selectedTitle, target) {
  showTab("manual");
  root.querySelectorAll("[data-entry-key].matched-title").forEach((button) => button.classList.remove("matched-title"));
  root.querySelectorAll("[data-section-link].active").forEach((button) => button.classList.remove("active"));
  const button = root.querySelector('[data-entry-key="' + CSS.escape(entry.key) + '"]');
  if (!button) return false;
  button.classList.add("matched-title");
  root.querySelector('[data-section-link="' + CSS.escape(entry.sectionId) + '"]')?.classList.add("active");
  scrollManualEntryIntoView(button);
  button.focus({ preventScroll: true });
  window.setTimeout(() => button.classList.remove("matched-title"), 2400);

  if (target) updateSelectedTarget(target);
  const targetText = target ? "，并已选中对应输入框" : "";
  setMessage('已根据标题“' + selectedTitle + '”匹配到“' + entry.sectionTitle + ' · ' + entry.label + '”' + targetText + '。');
  return true;
}

function showManualMode(mode) {
  manualMode = mode;
  pickingSection = false;
  root.querySelectorAll("[data-manual-mode]").forEach(button => {
    button.classList.toggle("active", button.dataset.manualMode === mode);
    button.setAttribute("aria-pressed", String(button.dataset.manualMode === mode));
  });
  root.querySelectorAll("[data-manual-view]").forEach(view => { view.hidden = view.dataset.manualView !== mode; });
}
function renderSourceRecords() {
  const section = RESUME_SCHEMA.find(item => item.id === root.querySelector("[data-source-section]").value);
  const select = root.querySelector("[data-source-record]");
  const indexes = [...new Set(buildProfileEntries(profile, RESUME_SCHEMA).filter(entry => entry.sectionId === section?.id && !entry.skipAutoFill)
    .map(entry => Number(entry.key.split(".")[1])))];
  select.innerHTML = '<option value="">自动匹配（单条表单接着填下一条）</option>' + indexes.map(index => `<option value="${index}">第 ${index + 1} 条记录</option>`).join("");
  root.querySelector("[data-record-choice]").hidden = !section?.repeatable;
}
function interceptSectionPointer(event) {
  if (!pickingSection || !host || host.style.display === "none") return;
  const element = event.composedPath?.()[0] || event.target;
  if (element === host || PageDom.isExtensionNode(element)) return;
  event.preventDefault(); event.stopImmediatePropagation();
}
function trackSectionPick(event) {
  if (!pickingSection || !root || !host || host.style.display === "none") return;
  const element = event.composedPath?.()[0] || event.target;
  if (element === host || PageDom.isExtensionNode(element)) return;
  // 选标题的点击只用于确认范围，不触发网站的折叠、保存或导航动作。
  event.preventDefault(); event.stopImmediatePropagation();
  try {
    selectedPageSection = engine.selectSection(element);
    startError = "";
    sectionHighlightCleanup();
    const oldOutline = element.style.outline;
    element.style.outline = "3px solid #3157d5";
    sectionHighlightCleanup = () => { element.style.outline = oldOutline; };
    window.setTimeout(sectionHighlightCleanup, 2200);
    pickingSection = false;
    root.querySelector("[data-page-section]").textContent = `${selectedPageSection.title} · ${selectedPageSection.controls} 个可读取控件`;
    setMessage("已选网页分区，请选择对应简历分区。不会自动保存或打开下一部分。");
    applyStatus(engine.publicStatus());
  } catch (error) { setMessage(error.message || "无法选择分区", true); }
}
async function startSectionAutofill() {
  try {
    startError = "";
    profile = await loadProfile();
    renderManualProfile();
    const record = root.querySelector("[data-source-record]").value;
    const sectionId = root.querySelector("[data-source-section]").value;
    const section = RESUME_SCHEMA.find(item => item.id === sectionId);
    if (!profile) throw new Error("请先在编辑资料页填写默认简历");
    const pending = engine.startSection(profile, {
      selectionId: selectedPageSection?.id, sectionId,
      recordIndex: section?.repeatable && record !== "" ? Number(record) : undefined,
      overwrite: root.querySelector("[data-section-overwrite]").checked,
      delay: Number(root.querySelector("[data-section-delay]").value)
    });
    applyStatus(engine.publicStatus());
    applyStatus(await pending);
  } catch (error) {
    startError = error.message || "分区填写失败";
    setMessage(startError, true);
  }
}

function trackFieldTitleClick(event) {
  if (pickingSection || manualMode === "semi") return;
  if (!root || !host || host.style.display === "none" || !profile) return;
  if (event.target?.dataset?.offerClipboardFallback || event.target === host || host.contains?.(event.target)) return;
  const titleElement = fieldTitleElementForClick(event.composedPath?.()[0] || event.target);
  if (!titleElement) return;
  const title = cleanFieldTitleText(titleElement);
  const match = chooseTitleMatch(
    matchEntriesForTitle(manualEntries, title, selectionSectionContext(titleElement)),
    titleElement
  );
  if (!match || !focusMatchedEntry(match.entry, title, match.target)) {
    setMessage('没有找到与标题“' + title + '”对应的已填写资料。', true);
  }
}

function bindDrag() {
  const handle = root.querySelector("[data-drag-handle]");
  handle.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || event.target.closest("button")) return;
    event.preventDefault();
    const start = host.getBoundingClientRect();
    const offsetX = event.clientX - start.left;
    const offsetY = event.clientY - start.top;
    handle.setPointerCapture(event.pointerId);

    const move = (moveEvent) => {
      const rect = host.getBoundingClientRect();
      const left = Math.max(8, Math.min(window.innerWidth - rect.width - 8, moveEvent.clientX - offsetX));
      const top = Math.max(8, Math.min(window.innerHeight - 48, moveEvent.clientY - offsetY));
      host.style.right = "auto";
      host.style.bottom = "auto";
      host.style.left = left + "px";
      host.style.top = top + "px";
    };
    const end = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", end);
      handle.removeEventListener("pointercancel", end);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
  });
}

async function startAutofill() {
  startError = "";
  try {
    await runAutofillPreparation();
  } catch (error) {
    startError = "无法开始填写：" + (error?.message || "扩展初始化失败，请重新加载扩展并刷新网页");
    applyStatus(engine.stop());
  }
}

async function runAutofillPreparation() {
  profile = await loadProfile();
  renderManualProfile();
  if (!profile) {
    setMessage("还没有简历资料，请先点击右上角“编辑资料”。", true);
    return;
  }
  const attachments = await loadAttachments();
  const options = {
    delay: Number(root.querySelector("[data-delay]").value),
    overwrite: root.querySelector("[data-overwrite]").checked,
    autoUpload: root.querySelector("[data-auto-upload]").checked,
    attachments
  };
  setMessage("正在识别页面字段…");
  updateUnusedProfileMarkers({ status: "preparing" });
  const prepared = await engine.prepare(profile, options);
  applyStatus(engine.publicStatus());
  if (prepared.status === "stopped") return;
  options.operationId = prepared.operationId;
  Object.assign(options, await requestAiSemantics(profile));
  const status = await engine.start(profile, options);
  if (status.status === "stopped") return;
  applyStatus(status);
  if (status.status === "reviewing") {
    setMessage(REVIEW_NOTICE);
  } else if (status.total) {
    const aiText = status.aiMatched ? `，其中 AI 补全 ${status.aiMatched} 项` : "";
    setMessage(`已开始逐项填写${aiText}。`);
  } else {
    setMessage(status.currentLabel, true);
  }
}

async function requestAiSemantics(currentProfile) {
  const choice = root?.querySelector("[data-use-ai]");
  const useAiSemantics = Boolean(
    choice?.checked
    && !choice.closest("[data-ai-feature]")?.hidden
    && aiStatus.enabled
    && aiStatus.configured
  );
  const semanticOptions = { useAiSemantics, aiMappings: [], aiSectionMappings: [] };
  if (!useAiSemantics) return semanticOptions;

  const prepared = engine.buildAiContext(currentProfile);
  const context = prepared.context;
  const hasFieldTask = context.fields.length && context.targets.length;
  const hasSectionTask = context.pageSections.length && context.repeatableSections.length;
  if (!hasFieldTask && !hasSectionTask) return semanticOptions;

  setMessage("规则匹配完成，Jev 正在理解网页大标题和剩余字段…");
  try {
    const aiResult = await runtimeMessage({ type: "OFFER_AI_MATCH", context });
    if (aiResult?.ok) {
      semanticOptions.aiMappings = aiResult.mappings || [];
      semanticOptions.aiSectionMappings = aiResult.sectionMappings || [];
    } else {
      setMessage(`AI 暂不可用，将只使用规则填写：${aiResult?.error || "未知错误"}`, true);
    }
  } catch (error) {
    setMessage(`AI 暂不可用，将只使用规则填写：${error.message}`, true);
  }
  return semanticOptions;
}

async function fillManualValue(button) {
  if (!selectedTarget?.isConnected) {
    setMessage("请先点击网页中要填写的输入框，再双击这里的资料。", true);
    return;
  }
  const entry = manualEntries.find((item) => item.key === button.dataset.entryKey);
  if (!entry) return;
  button.classList.add("filling");
  const success = await engine.fillEntryIntoElement(entry, selectedTarget);
  button.classList.remove("filling");
  if (success) {
    button.classList.add("filled");
    window.setTimeout(() => button.classList.remove("filled"), 900);
    setMessage("已将“" + entry.label + "”填入“" + selectedTargetLabel + "”。");
  } else {
    setMessage("这个值无法直接填入当前控件，请确认字段类型是否匹配。", true);
  }
}

function showTab(tabName) {
  if (tabName !== "manual") pickingSection = false;
  root.querySelectorAll("[data-tab]").forEach((button) => {
    button.classList.toggle("active", button.dataset.tab === tabName);
  });
  root.querySelectorAll("[data-panel]").forEach((panel) => {
    panel.hidden = panel.dataset.panel !== tabName;
  });
}

function detectCompanyContext() {
  const readable = (value) => {
    const text = String(value ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
    return text.length >= 2 ? text : "";
  };
  const companySelector = [
    '[data-company-name]', '[data-employer-name]', '[data-company]', '[data-employer]',
    '[itemprop="hiringOrganization"]', '[class~="company-name"]', '[class~="company_name"]',
    '[class*="companyName"]', '[class*="company-name"]', '[class*="company_name"]',
    '[class*="employerName"]', '[class*="employer-name"]', '[class*="employer_name"]',
    '[class*="job-company"]', '[class*="corpName"]', '[class*="corp-name"]',
    '[class*="enterpriseName"]', '[class*="enterprise-name"]'
  ].join(",");
  const companyTexts = [];
  document.querySelectorAll(companySelector).forEach((element) => {
    ["data-company-name", "data-employer-name", "data-company", "data-employer"].forEach((attribute) => {
      if (element.hasAttribute(attribute)) companyTexts.push(element.getAttribute(attribute));
    });
    companyTexts.push(element.textContent);
  });
  const structuredData = [...document.querySelectorAll('script[type="application/ld+json"]')]
    .map((script) => script.textContent)
    .filter(Boolean);
  const metaTitles = [...document.querySelectorAll('meta[property="og:title"], meta[name="twitter:title"], meta[name="title"]')]
    .map((meta) => meta.content)
    .filter(Boolean);
  const siteNames = [...document.querySelectorAll('meta[property="og:site_name"], meta[name="application-name"]')]
    .map((meta) => meta.content)
    .filter(Boolean);
  const positionCandidate = [
    document.querySelector('[class*="job-name"], [class*="jobName"], [class*="job-title"], [class*="jobTitle"], [class*="position-name"], [class*="positionName"]')?.textContent,
    document.querySelector("h1")?.textContent
  ].map(readable).find((text) => text && text.length <= 40) || "";
  const detected = detectCompanyFromPageData({
    title: document.title,
    metaTitles,
    companyTexts,
    structuredData,
    siteNames,
    position: positionCandidate
  });
  const position = detected.company && detected.company.trim().toLowerCase() === positionCandidate.trim().toLowerCase()
    ? ""
    : positionCandidate;
  return { company: detected.company, position, url: location.href.split("#")[0] };
}

function bookmarkStageBadge(stage) {
  const option = BOOKMARK_STAGE_OPTIONS.find((item) => item.value === stage);
  return '<span class="bm-status s-' + escapeHtml(stage) + '">' + escapeHtml(option?.label || stage) + '</span>';
}

function bookmarkTypeBadges(bookmark) {
  const types = [
    [BOOKMARK_COMPANY_TYPE_OPTIONS, bookmark.companyType],
    [BOOKMARK_APPLICATION_TYPE_OPTIONS, bookmark.applicationType]
  ];
  const badges = types.map(([options, value]) => {
    const option = options.find((item) => item.value === value);
    return option ? '<span class="bm-type">' + escapeHtml(option.label) + '</span>' : '';
  }).join('');
  return badges ? '<div class="bm-types">' + badges + '</div>' : '';
}

function showBookmarkTab(tabName, { focus = false } = {}) {
  if (!["collect", "saved"].includes(tabName)) return;
  root.querySelectorAll("[data-bm-tab]").forEach((button) => {
    const active = button.dataset.bmTab === tabName;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", String(active));
    button.tabIndex = active ? 0 : -1;
    if (active && focus) button.focus({ preventScroll: true });
  });
  root.querySelectorAll("[data-bm-view]").forEach((panel) => {
    panel.hidden = panel.dataset.bmView !== tabName;
  });
}

function renderBookmarks() {
  const list = root.querySelector("[data-bm-list]");
  const visible = filterBookmarks(bookmarks, { query: bookmarkSearch, stage: bookmarkStatusFilter });
  root.querySelector("[data-bm-count]").textContent = "共 " + bookmarks.length + " 条";
  if (!visible.length) {
    list.innerHTML = '<div class="bm-empty">' + (bookmarks.length
      ? "没有匹配的投递记录，换个关键词试试。"
      : "还没有收藏。投递完成后在这里收藏公司，随时回看。") + '</div>';
    return;
  }
  list.innerHTML = visible.map((bookmark) => {
    const host = bookmark.url ? urlHost(bookmark.url) : "";
    const date = new Date(bookmark.updatedAt).toLocaleDateString("zh-CN");
    return [
      '<article class="bm-item">',
      '<div class="bm-top"><strong>', escapeHtml(bookmark.company || "未命名公司"), '</strong>', bookmarkStageBadge(bookmark.stage), '</div>',
      bookmark.position ? '<div class="bm-sub">投递岗位：' + escapeHtml(bookmark.position) + '</div>' : "",
      bookmarkTypeBadges(bookmark),
      '<div class="bm-sub">分组：' + escapeHtml(bookmarkGroups.find((group) => group.bookmarkIds.includes(bookmark.id))?.name || "未分组") + '</div>',
      '<div class="bm-meta">', escapeHtml(date), host ? ' · ' + escapeHtml(host) : "", '</div>',
      bookmark.note ? '<div class="bm-note bookmark-note-preview">' + globalThis.OfferBookmarkNotes.render(bookmark.note, bookmark.noteImages) + '</div>' : "",
      '<div class="bm-actions">',
      bookmark.url ? '<button type="button" data-bm-open="' + escapeHtml(bookmark.id) + '">打开页面</button>' : "",
      '<button type="button" data-bm-edit="' + escapeHtml(bookmark.id) + '">编辑</button>',
      '<button class="danger" type="button" data-bm-delete="' + escapeHtml(bookmark.id) + '">删除</button>',
      '</div></article>'
    ].join("");
  }).join("");
}

function renderBookmarkGroupSelect(selectedId = "") {
  const select = root.querySelector("[data-bm-group]");
  select.innerHTML = '<option value="">未分组</option>' + bookmarkGroups.map((group) =>
    '<option value="' + escapeHtml(group.id) + '">' + escapeHtml(group.name) + '</option>'
  ).join("");
  select.value = bookmarkGroups.some((group) => group.id === selectedId) ? selectedId : "";
}

function setBookmarkForm(bookmark = {}) {
  renderBookmarkGroupSelect(bookmarkGroups.find((group) => group.bookmarkIds.includes(bookmark.id))?.id || "");
  root.querySelector("[data-bm-company]").value = bookmark.company || "";
  root.querySelector("[data-bm-position]").value = bookmark.position || "";
  root.querySelector("[data-bm-status]").value = BOOKMARK_STAGE_OPTIONS.some((option) => option.value === bookmark.stage)
    ? bookmark.stage
    : "submitted";
  root.querySelector("[data-bm-company-type]").value = bookmark.companyType || "";
  root.querySelector("[data-bm-application-type]").value = bookmark.applicationType || "";
  root.querySelector("[data-bm-url]").value = bookmark.url || "";
  globalThis.OfferBookmarkNotes.reset(root.querySelector("[data-bm-note]"), bookmark);
}

function syncBookmarkFormMode() {
  const editing = Boolean(editingBookmarkId);
  root.querySelector("[data-bm-save]").textContent = editing ? "保存修改" : "收藏当前公司";
  const cancel = root.querySelector("[data-bm-cancel]");
  cancel.hidden = !editing && !lastCollectedBookmark;
  cancel.textContent = editing ? "取消编辑" : "新增收藏";
}

async function refreshBookmarks() {
  if (bookmarkSaving) return;
  try {
    const [list, groups] = await Promise.all([loadBookmarks(), loadBookmarkGroups()]);
    if (bookmarkSaving) return;
    bookmarks = list;
    bookmarkGroups = groups;
    renderBookmarkGroupSelect(root.querySelector("[data-bm-group]").value);
    renderBookmarks();
  } catch (error) {
    setMessage("读取投递记录或分组失败：" + error.message, true);
  }
}

async function prepareBookmarksPanel() {
  const companyInput = root.querySelector("[data-bm-company]");
  if (!editingBookmarkId && !companyInput.value.trim()) {
    setBookmarkForm(detectCompanyContext());
  }
  await refreshBookmarks();
}

async function saveBookmarkFromForm() {
  if (bookmarkSaving) return;
  let note;
  try { note = globalThis.OfferBookmarkNotes.read(root.querySelector("[data-bm-note]")); }
  catch (error) { setMessage(error.message, true); return; }
  const selectedGroupId = root.querySelector("[data-bm-group]").value;
  const values = {
    id: editingBookmarkId,
    company: root.querySelector("[data-bm-company]").value.trim(),
    position: cleanText(root.querySelector("[data-bm-position]").value),
    stage: root.querySelector("[data-bm-status]").value,
    companyType: root.querySelector("[data-bm-company-type]").value,
    applicationType: root.querySelector("[data-bm-application-type]").value,
    url: root.querySelector("[data-bm-url]").value.trim(),
    ...note
  };
  if (!values.company) {
    setMessage("请先填写公司名称再收藏。", true);
    return;
  }
  // 收藏后保留记录身份：只改公司等信息时更新原记录，换岗位才新增。
  // 列表中显式进入的编辑始终按原 ID 保存，包括修改岗位。
  if (!values.id && lastCollectedBookmark?.position === values.position.toLowerCase()) {
    values.id = lastCollectedBookmark.id;
  }
  bookmarkSaving = true;
  const controls = [...root.querySelectorAll(".bm-form input, .bm-form select, .bm-form textarea, .bm-form button")];
  controls.forEach((control) => { control.disabled = true; });
  try {
    // 读取最新存储，避免浮窗停留期间覆盖设置页已调整的记录与分组。
    const [latestBookmarks, latestGroups] = await Promise.all([loadBookmarks(), loadBookmarkGroups()]);
    if (values.id && !latestBookmarks.some((item) => item.id === values.id)) {
      throw new Error("这条投递记录已删除，请先点击“" + (editingBookmarkId ? "取消编辑" : "新增收藏") + "”再重新收藏。");
    }
    if (findSameBookmark(latestBookmarks.filter((item) => item.id !== values.id), values)) {
      throw new Error("“" + values.company + "”的相同岗位已收藏过，点列表里它的“编辑”即可更新进展。");
    }
    const existing = latestBookmarks.find((item) => item.id === values.id);
    const nextBookmarks = upsertBookmark(latestBookmarks, { ...existing, ...values });
    const saved = values.id
      ? nextBookmarks.find((item) => item.id === values.id)
      : findSameBookmark(nextBookmarks, values);
    const nextGroups = assignBookmarkGroup(latestGroups, saved.id, selectedGroupId);
    await saveBookmarkBoardState(nextBookmarks, nextGroups);
    bookmarks = nextBookmarks;
    bookmarkGroups = nextGroups;
    editingBookmarkId = "";
    lastCollectedBookmark = { id: saved.id, position: saved.position.toLowerCase() };
    setBookmarkForm(saved);
    syncBookmarkFormMode();
    renderBookmarks();
    setMessage(values.id ? "已更新“" + values.company + "”的投递记录。" : "已收藏“" + values.company + "”。");
  } catch (error) {
    setMessage("保存失败：" + error.message, true);
  } finally {
    bookmarkSaving = false;
    controls.forEach((control) => { control.disabled = false; });
  }
}

function editBookmark(id) {
  if (bookmarkSaving) return;
  const bookmark = bookmarks.find((item) => item.id === id);
  if (!bookmark) return;
  editingBookmarkId = id;
  lastCollectedBookmark = null;
  setBookmarkForm(bookmark);
  syncBookmarkFormMode();
  renderBookmarks();
  showBookmarkTab("collect", { focus: true });
}

function resetBookmarkEditor() {
  if (bookmarkSaving) return;
  editingBookmarkId = "";
  lastCollectedBookmark = null;
  setBookmarkForm();
  syncBookmarkFormMode();
}

async function deleteBookmark(id) {
  if (bookmarkSaving) return;
  const bookmark = bookmarks.find((item) => item.id === id);
  if (!bookmark) return;
  bookmarks = removeStoredBookmark(bookmarks, id);
  await saveBookmarks(bookmarks);
  if (editingBookmarkId === id || lastCollectedBookmark?.id === id) resetBookmarkEditor();
  renderBookmarks();
  setMessage("已删除“" + (bookmark.company || "未命名公司") + "”的投递记录。");
}

function disarmDelete() {
  window.clearTimeout(deleteArmed.timer);
  const button = deleteArmed.id
    ? root.querySelector('[data-bm-delete="' + CSS.escape(deleteArmed.id) + '"]')
    : null;
  deleteArmed.id = "";
  if (button) {
    button.textContent = "删除";
    button.classList.remove("armed");
  }
}

async function handleBookmarkClick(event) {
  const openButton = event.target.closest("[data-bm-open]");
  if (openButton) {
    const bookmark = bookmarks.find((item) => item.id === openButton.dataset.bmOpen);
    if (bookmark?.url) window.open(bookmark.url, "_blank", "noopener");
    return;
  }
  const editButton = event.target.closest("[data-bm-edit]");
  if (editButton) {
    disarmDelete();
    editBookmark(editButton.dataset.bmEdit);
    return;
  }
  const deleteButton = event.target.closest("[data-bm-delete]");
  if (deleteButton) {
    const id = deleteButton.dataset.bmDelete;
    if (deleteArmed.id !== id) {
      disarmDelete();
      deleteArmed.id = id;
      deleteButton.textContent = "确认删除";
      deleteButton.classList.add("armed");
      deleteArmed.timer = window.setTimeout(disarmDelete, 2600);
      return;
    }
    disarmDelete();
    await deleteBookmark(id);
  }
}

function bindEvents() {
  root.querySelectorAll("[data-diagnostics]").forEach(node => node.addEventListener("click", handleDiagnosticAction));
  root.querySelectorAll("[data-manual-mode]").forEach(button => button.addEventListener("click", () => showManualMode(button.dataset.manualMode)));
  root.querySelector("[data-source-section]").addEventListener("change", renderSourceRecords);
  root.querySelector("[data-section-start]").addEventListener("click", () => void startSectionAutofill());
  root.querySelector("[data-pick-section]").addEventListener("click", () => {
    pickingSection = !pickingSection;
    if (pickingSection) { selectedPageSection = null; root.querySelector("[data-page-section]").textContent = "请点击网页编辑区的大标题"; }
    setMessage(pickingSection ? "请点击网页大标题；再次点击选择按钮可取消。" : "已取消选标题。");
    applyStatus(engine.publicStatus());
  });
  bindDrag();
  root.addEventListener("click", (event) => {
    const bookmarkTab = event.target.closest("[data-bm-tab]");
    if (bookmarkTab) {
      disarmDelete();
      showBookmarkTab(bookmarkTab.dataset.bmTab);
      if (bookmarkTab.dataset.bmTab === "saved") void refreshBookmarks();
      return;
    }
    const tab = event.target.closest("[data-tab]");
    if (tab) {
      showTab(tab.dataset.tab);
      if (tab.dataset.tab === "bookmarks") void prepareBookmarksPanel();
    }

    const manualValue = event.target.closest("[data-entry-key]");
    if (manualValue && event.detail === 1) {
      void copyManualValue(manualValue);
      return;
    }

    const bookmarkControl = event.target.closest("[data-bm-save]");
    if (bookmarkControl) {
      void saveBookmarkFromForm();
      return;
    }
    if (event.target.closest("[data-bm-cancel]")) {
      resetBookmarkEditor();
      return;
    }
    if (event.target.closest("[data-bm-open], [data-bm-edit], [data-bm-delete]")) {
      void handleBookmarkClick(event);
    }

    const sectionLink = event.target.closest("[data-section-link]");
    if (sectionLink) {
      const preview = root.querySelector("[data-resume-preview]");
      const section = root.querySelector("#offer-resume-" + CSS.escape(sectionLink.dataset.sectionLink));
      if (section) {
        preview.scrollTo({ top: section.offsetTop - preview.offsetTop - 8, behavior: "smooth" });
      }
    }
  });
  root.addEventListener("keydown", (event) => {
    const tab = event.target.closest("[data-bm-tab]");
    if (!tab || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    const tabs = [...root.querySelectorAll("[data-bm-tab]")];
    const index = tabs.indexOf(tab);
    const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1
      : (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
    disarmDelete();
    showBookmarkTab(tabs[next].dataset.bmTab, { focus: true });
    if (tabs[next].dataset.bmTab === "saved") void refreshBookmarks();
  });
  root.querySelector("[data-bm-search]").addEventListener("input", (event) => {
    bookmarkSearch = event.target.value;
    renderBookmarks();
  });
  root.querySelector("[data-bm-status-filter]").addEventListener("change", (event) => {
    bookmarkStatusFilter = event.target.value;
    renderBookmarks();
  });
  root.addEventListener("dblclick", (event) => {
    const value = event.target.closest("[data-entry-key]");
    if (value) {
      manualCopyRequest += 1;
      void fillManualValue(value);
    }
  });
  root.querySelector("[data-close]").addEventListener("click", hide);
  root.querySelector("[data-edit]").addEventListener("click", () => {
    void runtimeMessage({ type: "OFFER_OPEN_OPTIONS" }).catch(error => setMessage(error.message, true));
  });
  root.querySelector("[data-start]").addEventListener("click", () => void startAutofill());
  root.querySelectorAll("[data-pause]").forEach(button => button.addEventListener("click", () => {
    const status = engine.publicStatus();
    applyStatus(status.status === "paused" ? engine.resume() : engine.pause());
  }));
  root.querySelectorAll("[data-stop]").forEach(button => button.addEventListener("click", () => {
    applyStatus(engine.stop());
    setMessage("已停止，后续点击和写入已取消。");
  }));
  root.querySelector("[data-review-delete]").addEventListener("click", async () => applyStatus(await engine.reviewDelete()));
  root.querySelector("[data-review-prev]").addEventListener("click", () => applyStatus(engine.reviewPrevious()));
  root.querySelector("[data-review-next]").addEventListener("click", () => applyStatus(engine.reviewNext()));
  root.querySelector("[data-review-continue]").addEventListener("click", async () => {
    setMessage("正在重新识别检查后的页面…");
    const operationId = engine.publicStatus().operationId;
    const semanticOptions = await requestAiSemantics(profile);
    const status = await engine.continueReview({ ...semanticOptions, operationId });
    if (status.status === "stopped") return;
    applyStatus(status);
    if (status.total) {
      const aiText = status.aiMatched ? `，其中 AI 补全 ${status.aiMatched} 项` : "";
      setMessage(`检查完成，已开始逐项填写${aiText}。`);
    } else {
      setMessage(status.currentLabel, true);
    }
  });
}

function create() {
  host = document.getElementById("offer-sequential-autofill-overlay");
  if (host?.shadowRoot?.querySelector(".window")) {
    root = host.shadowRoot;
    return;
  }
  host?.remove();
  host = document.createElement("div");
  host.id = "offer-sequential-autofill-overlay";
  host.dataset.offerVersion = FLOATING_UI_VERSION;
  host.style.cssText = "all:initial;position:fixed;right:18px;bottom:18px;z-index:2147483647";
  root = host.attachShadow({ mode: "open" });
  const bookmarkStatusMarkup = BOOKMARK_STAGE_OPTIONS
    .map((option) => '<option value="' + option.value + '">' + option.label + '</option>')
    .join("");
  const bookmarkTypeMarkup = (options) => ['<option value="">未设置</option>', ...options.map((option) => '<option value="' + option.value + '">' + option.label + '</option>')].join("");
  const bookmarkCompanyTypeMarkup = bookmarkTypeMarkup(BOOKMARK_COMPANY_TYPE_OPTIONS);
  const bookmarkApplicationTypeMarkup = bookmarkTypeMarkup(BOOKMARK_APPLICATION_TYPE_OPTIONS);
  root.innerHTML = [
    "<style>", styles(), "</style>",
    '<section class="window" role="dialog" aria-label="OfferRich 简历助手">',
    '<header class="titlebar" data-drag-handle>',
    '<div class="brand"><span class="logo">O</span><div><strong>OfferRich</strong><small>拖动此处移动 · 二维码拖入识别</small></div></div>',
    '<div class="title-actions"><button type="button" data-edit>编辑资料</button><button class="close" type="button" data-close aria-label="关闭">×</button></div>',
    "</header>",
    '<div class="tabs" role="tablist"><button class="active" type="button" data-tab="auto">自动填写</button><button type="button" data-tab="manual">手动填写</button><button type="button" data-tab="bookmarks">投递记录</button></div>',
    '<div class="panel auto-panel" data-panel="auto">',
    '<section class="status-card"><div class="status-line"><span class="status-dot" data-status-dot></span><strong data-status>等待开始</strong><span data-progress>0 / 0</span></div>',
    '<div class="progress"><span data-progress-bar></span></div><p class="current" data-current>将识别当前页面，并从最上方字段开始。</p><p class="result" data-result></p></section>',
    '<section class="review-card" data-review-card hidden><div class="review-heading"><strong>请先检查招聘网站的识别结果</strong><span data-review-progress>0 / 0</span></div><div class="review-warning"><strong>简历上传后暂不自动填写</strong><span>请先检查招聘网站当前识别结果。确认后会重新扫描整个页面，按本地资料覆盖填写；本地没有对应记录的自动打开经历会整段跳过。</span></div><h3 data-review-title>当前识别区域</h3><div class="review-fields" data-review-fields></div><div class="review-nav"><button type="button" data-review-prev>上一处</button><button type="button" data-review-next>下一处</button><button type="button" data-review-delete>删除当前经历</button></div><button class="primary review-continue" type="button" data-review-continue>我已检查，继续填写</button></section>',
    '<section class="settings"><label><span>每项间隔</span><select data-delay><option value="0">0 ms</option><option value="100" selected>100 ms</option><option value="200">200 ms</option><option value="300">300 ms</option></select></label>',
    '<label class="check"><input data-overwrite type="checkbox"><span>覆盖网页中已有内容</span></label>',
    '<label class="check"><input data-auto-upload type="checkbox" checked><span>有附件时自动上传</span></label>',
    '<label class="check ai-choice" data-ai-feature><input data-use-ai type="checkbox" disabled><span>使用 Jev 识别网页字段（不发送简历内容）</span></label>',
    '<div class="attachment-state"><span>附件</span><b data-attachment-state>读取中</b></div>',
    '<div class="ai-state" data-ai-feature><span>Jev 智能识别</span><b data-ai-state>读取中</b></div></section>',
    '<div class="actions"><button class="primary" type="button" data-start>开始顺序填写</button><button type="button" data-pause disabled>暂停</button><button type="button" data-stop disabled>停止</button></div>',
    '<section class="settings diagnostics" data-diagnostics hidden aria-label="待处理字段"></section>',
    "</div>",
    '<div class="panel manual-panel" data-panel="manual" hidden>',
    '<div class="manual-modes"><button type="button" data-manual-mode="semi" aria-pressed="false">半自动</button><button class="active" type="button" data-manual-mode="manual" aria-pressed="true">手动</button></div>',
    '<div class="semi-panel" data-manual-view="semi" hidden>',
    '<div class="semi-intro"><div><span class="semi-eyebrow">分区填写</span><h2>一次填好一个部分</h2></div><span class="semi-tag">半自动</span><p>选定当前网页区域，匹配简历资料，填写后检查并保存。</p></div>',
    '<section class="semi-card" aria-labelledby="offer-semi-page-title"><div class="semi-card-heading"><span class="semi-step-number" aria-hidden="true">1</span><div><h3 id="offer-semi-page-title">选择网页区域</h3><p>先展开需要填写的编辑区</p></div></div>',
    '<button class="semi-pick-button" type="button" data-pick-section><svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5M9 9l3 8 2-3 3-2-8-3Z"/></svg><span>选择 / 重选网页大标题</span></button>',
    '<div class="semi-selection"><span class="semi-selection-label">当前区域</span><span data-page-section aria-live="polite">尚未选择网页分区</span></div></section>',
    '<section class="semi-card" aria-labelledby="offer-semi-source-title"><div class="semi-card-heading"><span class="semi-step-number" aria-hidden="true">2</span><div><h3 id="offer-semi-source-title">选择简历资料</h3><p>与网页区域对应的分区和记录</p></div></div>',
    '<div class="semi-source-fields"><label class="semi-field"><span>简历分区</span><select data-source-section><option value="">请选择对应分区</option>' + RESUME_SCHEMA.map(section => `<option value="${escapeHtml(section.id)}">${escapeHtml(section.title)}</option>`).join("") + '</select></label>',
    '<label class="semi-field" data-record-choice hidden><span>简历记录</span><select data-source-record><option value="">自动匹配（单条表单接着填下一条）</option></select></label></div>',
    '<p class="semi-source-hint">网页一次只编辑一条经历时，选择对应的第几条记录。</p>',
    '<div class="semi-options"><label class="semi-delay"><span>每项间隔</span><select data-section-delay><option value="0">0 ms</option><option value="100" selected>100 ms</option><option value="200">200 ms</option><option value="300">300 ms</option></select></label>',
    '<label class="semi-overwrite"><input type="checkbox" data-section-overwrite><span>覆盖所选分区的已有内容</span></label></div></section>',
    '<section class="status-card semi-status-card" aria-labelledby="offer-semi-status-title"><div class="semi-card-heading"><span class="semi-step-number" aria-hidden="true">3</span><div><h3 id="offer-semi-status-title">填写进度</h3><p>完成后检查网页，并自行保存</p></div></div><div class="status-line"><span class="status-dot" data-status-dot></span><strong data-status>等待开始</strong><span data-progress>0 / 0</span></div><div class="progress"><span data-progress-bar></span></div><small data-section-run></small><p class="current" data-current></p><p class="result" data-result></p></section>',
    '<p class="semi-save-note">只填写所选区域；不会自动新增记录、上传附件或切换步骤。</p>',
    '<p class="section-unused" data-section-unused></p><section class="settings diagnostics" data-diagnostics hidden aria-label="分区待处理字段"></section>',
    '<div class="actions semi-actions"><button class="primary" type="button" data-section-start disabled>填写所选分区</button><button type="button" data-pause disabled>暂停</button><button type="button" data-stop disabled>停止</button></div></div>',
    '<div class="manual-content" data-manual-view="manual">',
    '<div class="manual-tip"><span data-selected-target>尚未选择网页输入框</span><small>先点击要填写的输入框，再直接点击前面的字段标题定位资料；单击资料值复制，双击资料即可填入</small></div>',
    '<div class="resume-layout"><nav class="resume-nav" data-resume-nav></nav><main class="resume-preview" data-resume-preview></main></div>',
    "</div></div>",
    '<div class="panel bookmarks-panel" data-panel="bookmarks" hidden>',
    '<div class="bm-tabs" role="tablist" aria-label="投递记录"><button class="active" id="offer-bm-tab-collect" type="button" role="tab" data-bm-tab="collect" aria-controls="offer-bm-view-collect" aria-selected="true" tabindex="0">收藏当前公司</button><button id="offer-bm-tab-saved" type="button" role="tab" data-bm-tab="saved" aria-controls="offer-bm-view-saved" aria-selected="false" tabindex="-1">已收藏公司</button></div>',
    '<div class="bm-view" id="offer-bm-view-collect" role="tabpanel" data-bm-view="collect" aria-labelledby="offer-bm-tab-collect">',
    '<div class="bm-form">',
    '<div class="bm-row"><label><span>公司</span><input data-bm-company placeholder="识别失败时请手动填写公司"></label><label><span>岗位</span><input data-bm-position placeholder="投递岗位"></label></div>',
    '<div class="bm-row"><label><span>企业类型</span><select data-bm-company-type>' + bookmarkCompanyTypeMarkup + '</select></label><label><span>投递类型</span><select data-bm-application-type>' + bookmarkApplicationTypeMarkup + '</select></label></div>',
    '<div class="bm-row"><label><span>阶段</span><select data-bm-status>' + bookmarkStatusMarkup + '</select></label><label><span>链接</span><input data-bm-url placeholder="投递页面链接"></label></div>',
    '<label class="bm-full"><span>分组</span><select data-bm-group><option value="">未分组</option></select></label>',
    '<div class="bm-full bm-note-field"><span>备注</span><textarea data-bm-note aria-label="备注" rows="3" placeholder="例如：内推人、HR 联系方式、面试安排"></textarea></div>',
    '<div class="bm-form-actions"><button class="primary" type="button" data-bm-save>收藏当前公司</button><button type="button" data-bm-cancel hidden>取消编辑</button></div>',
    '</div></div>',
    '<div class="bm-view" id="offer-bm-view-saved" role="tabpanel" data-bm-view="saved" aria-labelledby="offer-bm-tab-saved" hidden>',
    '<div class="bm-toolbar"><input data-bm-search placeholder="搜索公司 / 岗位 / 备注"><select data-bm-status-filter><option value="">全部阶段</option>' + bookmarkStatusMarkup + '</select></div>',
    '<div class="bm-list-count" data-bm-count aria-live="polite"></div>',
    '<div class="bm-list" data-bm-list></div>',
    "</div></div>",
    '<div class="qr-drop-hint" data-qr-drop-hint hidden>松开识别二维码</div>',
    '<section class="qr-result" data-qr-result hidden aria-label="二维码识别结果"><div class="qr-heading"><strong data-qr-status role="status" aria-live="polite"></strong><button type="button" data-qr-dismiss aria-label="收起二维码结果">×</button></div><div data-qr-values></div></section>',
    '<footer><span data-message>默认跳过已有内容。所有资料仅保存在扩展本地。</span><small class="runtime-version">v' + FLOATING_UI_VERSION + '</small></footer>',
    "</section>"
  ].join("");
  document.documentElement.append(host);
  globalThis.OfferBookmarkNotes.mount(root.querySelector("[data-bm-note]"));
  bindEvents();
  qrDrop = globalThis.OfferQrDrop.bind(root, host);
  bindPageRoots();
}

const trackedPageRoots = new WeakSet();
function bindPageRoots() {
  for (const { root: pageRoot } of globalThis.OfferPageDom.snapshot(document).roots) {
    if (trackedPageRoots.has(pageRoot)) continue;
    trackedPageRoots.add(pageRoot);
    pageRoot.addEventListener("focusin", trackPageTarget, true);
    pageRoot.addEventListener("pointerdown", trackPageTarget, true);
    pageRoot.addEventListener("pointerdown", interceptSectionPointer, true);
    pageRoot.addEventListener("mousedown", interceptSectionPointer, true);
    pageRoot.addEventListener("keydown", event => {
      if (pickingSection && event.key === "Escape") { pickingSection = false; setMessage("已取消选标题。"); applyStatus(engine.publicStatus()); }
    }, true);
    pageRoot.addEventListener("click", trackSectionPick, true);
    pageRoot.addEventListener("click", trackFieldTitleClick, true);
  }
}

function styles() {
  return [
    ".qr-drop-hint[hidden],.qr-result[hidden]{display:none!important}.qr-drop-hint{position:absolute;inset:8px;z-index:20;display:grid;place-items:center;border:2px dashed #3157d5;border-radius:12px;background:#edf2fff2;color:#3157d5;font-size:18px;font-weight:750;pointer-events:none}.qr-result{flex:0 0 auto;max-height:250px;overflow:auto;padding:10px 14px;border-top:1px solid #cddbf8;background:#f3f7ff}.qr-heading{display:flex;align-items:center;justify-content:space-between;gap:8px}.qr-heading button{border:0;background:transparent;color:#667085;font-size:20px;cursor:pointer}.qr-value{margin-top:8px}.qr-value textarea{display:block;width:100%;min-height:48px;max-height:90px;padding:6px;resize:vertical;border:1px solid #d7deea;border-radius:7px;background:white;color:#26354f;font:11px/1.5 sans-serif;overflow-wrap:anywhere}.qr-actions{display:flex;gap:8px;margin-top:5px}.qr-actions a,.qr-actions button{padding:4px 9px;border:1px solid #ccd9f2;border-radius:6px;background:white;color:#3157d5;font:11px sans-serif;text-decoration:none;cursor:pointer}",
    "[data-ai-feature][hidden],[data-diagnostics][hidden]{display:none!important}",
    ".diagnostic-field{padding:10px 0;border-top:1px solid #e0e6ef}.diagnostic-field p{margin:6px 0;color:#a23d23}.diagnostic-field label{display:grid;margin:8px 0;gap:5px}.diagnostic-field select{max-width:100%}.diagnostics small{color:#667085}",
    ":host{--blue:#3157d5;--ink:#172033;--muted:#667085;--line:#e0e6ef;--bg:#f5f7fb;color:var(--ink);font:13px/1.45 -apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif}",
    "*{box-sizing:border-box}button,select,input{font:inherit}.window{position:relative;display:flex;flex-direction:column;width:min(380px,calc(100vw - 24px));height:min(720px,calc(100vh - 24px));min-width:340px;min-height:420px;overflow:hidden;background:#fff;border:1px solid #d8e0ec;border-radius:16px;box-shadow:0 24px 70px rgba(17,28,51,.26);resize:both}",
    ".titlebar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px;padding:12px 14px;background:linear-gradient(135deg,#f8faff,#eef3ff);border-bottom:1px solid var(--line);cursor:move;touch-action:none;user-select:none}.brand{display:flex;align-items:center;gap:10px}.logo{display:grid;place-items:center;width:32px;height:32px;color:#fff;background:var(--blue);border-radius:10px;font-weight:850}.brand strong,.brand small{display:block}.brand strong{font-size:14px}.brand small{margin-top:1px;color:#7a8496;font-size:10px}.title-actions{display:flex;margin-left:auto;align-items:center;gap:6px}.title-actions button{white-space:nowrap;padding:6px 9px;color:var(--blue);background:#fff;border:1px solid #dbe3f3;border-radius:8px;cursor:pointer;font-weight:700}.title-actions .close{width:30px;padding:4px;color:#667085;font-size:20px;line-height:1}",
    ".tabs{display:grid;grid-template-columns:1fr 1fr 1fr;padding:8px 14px 0;background:#fff;border-bottom:1px solid var(--line)}.tabs button{padding:9px 12px;color:#667085;background:transparent;border:0;border-bottom:2px solid transparent;cursor:pointer;font-weight:750}.tabs button.active{color:var(--blue);border-color:var(--blue)}",
    ".panel{flex:1;min-height:0;background:var(--bg)}.panel[hidden]{display:none}.auto-panel{padding:16px;overflow:auto}.status-card,.settings{padding:14px;background:#fff;border:1px solid var(--line);border-radius:13px}.status-line{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:8px}.status-line strong{font-size:14px}[data-progress]{color:var(--muted);font-size:12px}.status-dot{width:9px;height:9px;background:#98a2b3;border-radius:50%}.status-dot.running{background:var(--blue);box-shadow:0 0 0 4px #e9edff}.status-dot.paused{background:#e9a23b}.status-dot.reviewing{background:#e6a23c;box-shadow:0 0 0 4px #fff4d9}.status-dot.completed{background:#20a464}.status-dot.stopped{background:#d74c4c}.progress{height:7px;margin:12px 0 10px;overflow:hidden;background:#edf0f5;border-radius:999px}.progress span{display:block;width:0;height:100%;background:var(--blue);border-radius:inherit;transition:width .25s}.current{min-height:38px;margin:0;color:#475467}.result{margin:8px 0 0;color:var(--muted);font-size:12px}.settings{display:grid;gap:12px;margin-top:10px}.settings label,.ai-state,.attachment-state{display:flex;align-items:center;justify-content:space-between;gap:12px;color:#344054}.settings select{padding:6px 8px;background:#fff;border:1px solid #d7deea;border-radius:8px}.settings .check{justify-content:flex-start}.check input{accent-color:var(--blue)}.attachment-state{padding-top:10px;border-top:1px solid #edf0f5}.attachment-state b{max-width:205px;overflow:hidden;color:#7a8496;font-size:11px;text-overflow:ellipsis;white-space:nowrap}.ai-state{padding-top:10px;border-top:1px solid #edf0f5}.ai-state b{color:#7a8496;font-size:11px}.ai-state b.enabled{color:#176b43}",
    ".review-card{display:grid;gap:9px;margin-top:10px;padding:14px;background:#fffdf5;border:1px solid #f0dfba;border-radius:13px}.review-card[hidden]{display:none}.review-heading,.review-nav{display:flex;align-items:center;justify-content:space-between;gap:8px}.review-heading strong{color:#875b0b;font-size:13px}.review-heading span{color:#9b7a3a;font-size:11px}.review-warning{display:grid;gap:3px;padding:9px 10px;color:#6e4a00;background:#fff4cf;border:1px solid #e8c976;border-radius:9px;font-size:10px;line-height:1.5}.review-warning strong{color:#754b00;font-size:11px}.review-warning span{color:#765f2f}.review-card h3{margin:0;color:#344054;font-size:13px}.review-fields{display:grid;gap:6px}.review-fields div{display:grid;grid-template-columns:92px minmax(0,1fr);gap:8px;padding:6px 8px;background:#fff;border:1px solid #f2e8cf;border-radius:8px}.review-fields span{overflow:hidden;color:#8b7350;font-size:10px;text-overflow:ellipsis;white-space:nowrap}.review-fields strong{overflow:hidden;color:#26354f;font-size:10px;text-overflow:ellipsis;white-space:nowrap}.review-card button{padding:7px 9px;color:#795e2c;background:#fff;border:1px solid #e6d4a9;border-radius:8px;cursor:pointer;font-size:11px;font-weight:700}.review-card button:hover{border-color:#cba85f;background:#fff9e8}.review-card button:disabled{color:#b9aa8b;background:#f7f3e9;border-color:#eadfc8;cursor:not-allowed}.review-continue{width:100%;color:#fff!important;background:var(--blue)!important;border-color:var(--blue)!important}",
    ".actions{display:grid;grid-template-columns:1.5fr 1fr 1fr;gap:8px;margin-top:12px}.actions button{padding:10px 8px;color:#344054;background:#fff;border:1px solid #d7deea;border-radius:9px;cursor:pointer;font-weight:700}.actions .primary{color:#fff;background:var(--blue);border-color:var(--blue)}.actions button:disabled{color:#98a2b3;background:#eef1f5;cursor:not-allowed}",
    ".manual-modes{display:flex;gap:4px;margin:10px 14px;padding:4px;background:#e9edf5;border:1px solid #e2e7f0;border-radius:11px}.manual-modes button{flex:1;padding:7px 12px;border:0;border-radius:8px;background:transparent;cursor:pointer;color:#667085;font-size:12px;font-weight:700}.manual-modes button.active{color:var(--blue);background:#fff;box-shadow:0 2px 6px rgba(32,48,80,.08)}.manual-modes button:focus-visible{outline:2px solid #8ba7f1;outline-offset:2px}.manual-content{display:flex;flex-direction:column;flex:1;min-height:0}.manual-content[hidden],.semi-panel[hidden],[data-record-choice][hidden]{display:none}.semi-panel{padding:0 14px;overflow:auto;flex:1;min-height:0;scroll-padding-block:12px 68px}.semi-panel small{color:var(--muted)}",
    ".semi-intro{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:4px 10px;padding:4px 2px 12px}.semi-eyebrow{color:#7a8496;font-size:10px;font-weight:700;letter-spacing:.08em}.semi-intro h2{margin:3px 0 0;color:#223354;font-size:18px;letter-spacing:-.02em}.semi-intro p{grid-column:1/-1;margin:4px 0 0;color:#7a8496;font-size:11px;line-height:1.6}.semi-tag{padding:4px 8px;color:#3157d5;background:#e8efff;border:1px solid #d7e2ff;border-radius:999px;font-size:10px;font-weight:700}",
    ".semi-card,.semi-panel .semi-status-card{margin:0 0 10px;padding:13px;background:#fff;border:1px solid #e1e7f1;border-radius:14px;box-shadow:0 3px 12px rgba(32,48,80,.025)}",
    ".semi-card-heading{display:flex;align-items:center;gap:9px;margin-bottom:11px}.semi-step-number{display:grid;place-items:center;flex:0 0 26px;height:26px;color:#3157d5;background:#eef3ff;border:1px solid #dfe8ff;border-radius:9px;font-size:12px;font-weight:800}.semi-card-heading h3{margin:0;color:#26354f;font-size:13px}.semi-card-heading p{margin:2px 0 0;color:#8a94a6;font-size:10px;line-height:1.5}.semi-pick-button{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:39px;padding:9px 10px;color:#3157d5;background:#f4f7ff;border:1px dashed #9db5ed;border-radius:9px;cursor:pointer;font-size:12px;font-weight:700}.semi-pick-button:hover:not(:disabled){background:#eaf0ff;border-color:#3157d5}",
    ".semi-selection{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:start;gap:8px;margin-top:9px;padding:8px 9px;color:#586780;background:#f7f9fc;border-radius:8px;font-size:11px;line-height:1.5}.semi-selection-label{color:#8a94a6}.semi-selection [data-page-section]{overflow-wrap:anywhere}",
    ".semi-source-fields{display:grid;gap:9px}.semi-field{display:grid;gap:5px;color:#586780;font-size:11px;font-weight:650}.semi-field select{width:100%;min-width:0;min-height:36px;padding:7px 10px;color:#26354f;background:#fbfcfe;border:1px solid #dbe3ef;border-radius:9px;font-size:12px}.semi-source-hint{margin:8px 0 0;color:#8a94a6;font-size:10px;line-height:1.5}",
    ".semi-options{display:grid;gap:10px;margin-top:12px;padding-top:10px;border-top:1px solid #edf1f7}.semi-delay{display:flex;align-items:center;justify-content:space-between;gap:10px;color:#667085;font-size:11px}.semi-delay select{padding:5px 9px;color:#475467;background:#fff;border:1px solid #dbe3ef;border-radius:7px;font-size:11px}.semi-overwrite{display:flex;align-items:center;gap:7px;color:#667085;font-size:11px}.semi-overwrite input{width:14px;height:14px;margin:0;accent-color:var(--blue)}.semi-panel select:focus-visible,.semi-panel button:focus-visible,.semi-overwrite input:focus-visible{outline:2px solid #8ba7f1;outline-offset:2px}.semi-panel select:disabled,.semi-pick-button:disabled{opacity:.6;cursor:not-allowed}",
    ".semi-status-card .current{min-height:0;font-size:11px;line-height:1.6;overflow-wrap:anywhere}.semi-status-card .result{padding-top:8px;border-top:1px solid #edf1f7;font-size:10px;line-height:1.6}.semi-status-card [data-section-run]{display:block;margin-bottom:5px;color:#3157d5;font-size:10px;overflow-wrap:anywhere}.semi-status-card [data-section-run]:empty,.semi-status-card .result:empty,.section-unused:empty{display:none}.semi-status-card .status-line strong{font-size:12px}.semi-status-card [data-progress]{padding:2px 6px;background:#f3f5fa;border-radius:5px;font-size:10px;font-variant-numeric:tabular-nums}",
    ".semi-save-note{margin:0 2px 10px;color:#8993a4;font-size:10px;line-height:1.6}.section-unused{margin:10px 0;padding:10px 11px;color:#875b0b;background:#fff8e8;border:1px solid #f0e0ba;border-radius:10px;font-size:11px;line-height:1.6;overflow-wrap:anywhere}",
    ".semi-panel .diagnostics{gap:8px;margin:0 0 10px;padding:12px;font-size:11px}.semi-panel .diagnostics>strong{font-size:12px}.semi-panel .diagnostics small{font-size:10px;line-height:1.6}.semi-panel .diagnostics button{padding:6px 9px;color:#586780;background:#f8faff;border:1px solid #dbe3ef;border-radius:7px;cursor:pointer;font-size:10px}.semi-panel .diagnostics button:disabled{opacity:.55;cursor:not-allowed}.semi-panel .diagnostic-field select{min-width:0;width:100%}",
    ".semi-actions{position:sticky;bottom:0;z-index:1;grid-template-columns:minmax(0,1.8fr) minmax(0,1fr) minmax(0,1fr);margin:0 -2px;padding:10px 2px 12px;background:var(--bg);border-top:1px solid #e2e8f2}.semi-actions button{min-height:39px;border-radius:10px;font-size:12px}.semi-actions .primary:not(:disabled){background:linear-gradient(135deg,#3157d5,#4671ea);box-shadow:0 4px 10px rgba(49,87,213,.18)}.semi-actions .primary:hover:not(:disabled){background:#294bbf}.semi-actions button:not(.primary):hover:not(:disabled){background:#f0f4ff;border-color:#b7c8ec}",
    ".manual-panel{display:flex;flex-direction:column;overflow:hidden}.manual-tip{display:flex;align-items:flex-start;flex-direction:column;gap:2px;padding:9px 14px;background:#fff8e8;border-bottom:1px solid #f0dfba}.manual-tip span{color:#875b0b;font-weight:750}.manual-tip span.selected{color:#176b43}.manual-tip small{color:#8b7350}.resume-layout{display:grid;grid-template-columns:82px minmax(0,1fr);flex:1;min-height:0}.resume-nav{padding:8px 4px;overflow:auto;background:#f8f9fc;border-right:1px solid var(--line)}.resume-nav button{display:grid;width:100%;padding:7px 5px;overflow:hidden;color:#475467;background:transparent;border:0;border-radius:7px;cursor:pointer;font-size:10px;text-align:left}.resume-nav button span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.resume-nav button:hover,.resume-nav button.active{color:var(--blue);background:#edf2ff}.resume-nav button.unused{color:#9a5b00;background:#fff5df}.resume-nav b{display:none;margin-top:2px;color:#b26a00;font-size:8px;line-height:1.2}.resume-nav button.unused b{display:block}.resume-preview{padding:8px;overflow:auto;scroll-behavior:smooth}.resume-section{margin:0 0 9px;padding:8px;background:#fff;border:1px solid var(--line);border-radius:10px;scroll-margin-top:8px}.resume-section h3{display:flex;align-items:center;justify-content:space-between;margin:0 0 7px;font-size:12px}.resume-section h3 span{color:#98a2b3;font-size:9px;font-weight:600}.resume-item+.resume-item{margin-top:8px;padding-top:8px;border-top:1px dashed #dce3ee}.resume-item-title{margin:0 0 5px;color:#7a8496;font-size:9px;font-weight:750}.value-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px}.manual-value{min-width:0;padding:6px;background:#f8faff;border:1px solid #e1e7f3;border-radius:7px;cursor:pointer;text-align:left}.manual-value:hover{border-color:#9db1f2;background:#f0f4ff}.manual-value.matched-title{border-color:#3157d5;background:#eaf0ff;box-shadow:0 0 0 3px rgba(49,87,213,.16)}.manual-value.unused-entry{border-color:#e7b65e;background:#fff8e8}.manual-value.filling{opacity:.55}.manual-value.filled{border-color:#5ec48d;background:#effbf4}.manual-value.copied{border-color:#5ec48d;background:#effbf4}.value-label,.manual-value strong{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.value-label{margin-bottom:1px;color:#667085;font-size:10px;font-weight:700}.manual-value strong{color:#26354f;font-size:9px;font-weight:600}.custom-manual-section .value-list{grid-template-columns:1fr}.custom-manual-section .manual-value strong{white-space:normal;overflow-wrap:anywhere;word-break:break-word}.empty-section{padding:7px;color:#98a2b3;background:#fafbfc;border-radius:7px;font-size:10px;text-align:center}.empty-profile{display:grid;place-items:center;align-content:center;height:100%;color:#98a2b3}.empty-profile strong{color:#475467;font-size:13px}.empty-profile span{margin-top:4px;font-size:10px}",
    ".bookmarks-panel{display:flex;flex-direction:column;overflow:hidden}.bm-tabs{display:grid;grid-template-columns:1fr 1fr;flex-shrink:0;gap:4px;margin:12px 14px 0;padding:4px;background:#e9eef7;border-radius:10px}.bm-tabs button{min-width:0;padding:8px 6px;border:0;border-radius:7px;background:transparent;color:#667085;cursor:pointer;font-size:12px;font-weight:750}.bm-tabs button.active{color:var(--blue);background:#fff;box-shadow:0 1px 4px #17203312}.bm-tabs button:focus-visible{outline:2px solid var(--blue);outline-offset:1px}.bm-view{display:flex;flex:1;min-height:0;flex-direction:column;overflow:hidden}.bm-view[hidden]{display:none}.bm-form{display:grid;flex:1;min-height:0;align-content:start;overflow:auto;gap:8px;padding:12px 14px;background:#fff}.bm-list-count{flex-shrink:0;padding:0 14px 8px;color:#98a2b3;font-size:10px}.bm-row{display:grid;grid-template-columns:1fr 1fr;gap:8px}.bm-note-field{display:grid;gap:4px;color:#667085;font-size:10px;font-weight:700}.bm-form label{display:grid;gap:4px;color:#667085;font-size:10px;font-weight:700}.bm-form input,.bm-form select{width:100%;padding:7px 9px;color:var(--ink);background:#fff;border:1px solid #d7deea;border-radius:8px}.bm-form input:focus,.bm-form select:focus{outline:none;border-color:#9db1f2;box-shadow:0 0 0 3px rgba(49,87,213,.12)}.bm-form-actions{display:flex;align-items:center;gap:8px;margin-top:2px}.bm-form-actions .primary{padding:8px 12px;color:#fff;background:var(--blue);border:0;border-radius:8px;cursor:pointer;font-weight:750}.bm-form-actions button:not(.primary){padding:8px 10px;color:#344054;background:#fff;border:1px solid #d7deea;border-radius:8px;cursor:pointer;font-weight:700}.bm-toolbar{display:grid;flex-shrink:0;grid-template-columns:minmax(0,1fr) 108px;gap:8px;padding:10px 14px 8px}.bm-toolbar input,.bm-toolbar select{padding:7px 9px;color:var(--ink);background:#fff;border:1px solid #d7deea;border-radius:8px}.bm-toolbar input:focus,.bm-toolbar select:focus{outline:none;border-color:#9db1f2}.bm-list{flex:1;min-height:0;overflow:auto;display:grid;gap:8px;align-content:start;padding:0 14px 12px}.bm-item{display:grid;gap:4px;padding:10px;background:#fff;border:1px solid var(--line);border-radius:10px}.bm-top{display:flex;align-items:center;justify-content:space-between;gap:8px}.bm-top strong{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px}.bm-status{flex:0 0 auto;padding:2px 8px;border-radius:999px;font-size:9px;font-weight:750}.bm-status.s-collected{color:#6d4fe0;background:#efe9ff}.bm-status.s-submitted{color:#3056d3;background:#eef2ff}.bm-status.s-screening{color:#0f766e;background:#e6f7f4}.bm-status.s-assessment{color:#9a5b00;background:#fdf3e0}.bm-status.s-interview{color:#7c3aed;background:#f3edff}.bm-status.s-offer{color:#157f4c;background:#e9faf1}.bm-sub{color:#475467;font-size:10px}.bm-meta{color:#98a2b3;font-size:9px;overflow-wrap:anywhere}.bm-note{padding:6px;color:#5b6472;background:#f8f9fc;border-radius:7px;font-size:10px}.bm-actions{display:flex;gap:6px;margin-top:2px}.bm-actions button{padding:4px 9px;color:#475467;background:#fff;border:1px solid #dbe3f3;border-radius:7px;cursor:pointer;font-size:10px;font-weight:650}.bm-actions button.armed,.bm-actions button.danger:hover{color:#b23b3b;border-color:#f0c9c9;background:#fdf4f4}.bm-empty{padding:18px 10px;color:#98a2b3;background:#fff;border:1px dashed #d7deea;border-radius:10px;font-size:11px;text-align:center}",
    ".bm-types{display:flex;flex-wrap:wrap;gap:4px;margin-top:3px}.bm-type{padding:2px 6px;color:#3056d3;background:#eef2ff;border-radius:999px;font-size:9px;font-weight:700}",
    "footer{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 14px;color:var(--muted);background:#fff;border-top:1px solid var(--line);font-size:11px}[data-message].error{color:#c23b3b}.runtime-version{flex:0 0 auto;color:#98a2b3;font-size:9px}",
    "select:not([multiple]):not([size]), select:not([multiple])[size=\"1\"] {appearance: none;background-image: url(\"data:image/svg+xml,%3Csvg%20xmlns%3D%27http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%27%20width%3D%2716%27%20height%3D%2716%27%20viewBox%3D%270%200%2016%2016%27%3E%3Cpath%20d%3D%27m4%206%204%204%204-4%27%20fill%3D%27none%27%20stroke%3D%27%23667085%27%20stroke-width%3D%271.5%27%20stroke-linecap%3D%27round%27%20stroke-linejoin%3D%27round%27%2F%3E%3C%2Fsvg%3E\");background-repeat: no-repeat;background-position: right 12px center;background-size: 16px 16px;padding-right: 40px;}@media (forced-colors: active) {select:not([multiple]):not([size]), select:not([multiple])[size=\"1\"] { appearance: auto; background-image: none; }}",
    "@media(max-width:520px){.window{min-width:320px}.manual-tip{align-items:flex-start;flex-direction:column;gap:2px}}"
  ].join("");
}

async function show() {
  create();
  host.style.display = "block";
  globalThis.OfferFloatingBall?.setPanelVisible(true);
  profile = await loadProfile();
  const attachments = await loadAttachments();
  const selectedAttachments = Object.values(attachments).filter((attachment) => attachment?.name);
  root.querySelector("[data-attachment-state]").textContent = selectedAttachments.length
    ? `已选择 ${selectedAttachments.length} 份材料`
    : "未选择（编辑资料页添加）";
  await loadAiStatus();
  renderManualProfile();
  renderSourceRecords();
  void refreshBookmarks();
  applyStatus(engine.publicStatus());
  window.clearInterval(pollTimer);
  pollTimer = window.setInterval(() => {
    if (host.style.display !== "none") { bindPageRoots(); applyStatus(engine.publicStatus()); }
  }, 500);
}

function hide() {
  qrDrop?.reset();
  pickingSection = false;
  sectionHighlightCleanup();
  if (!host) return;
  host.style.display = "none";
  globalThis.OfferFloatingBall?.setPanelVisible(false);
  window.clearInterval(pollTimer);
}

globalThis.OfferMessages.listen({
  async OFFER_FLOATING_UI_SHOW() { await show(); return { visible: true }; },
  async OFFER_FLOATING_UI_TOGGLE() {
    if (host && host.style.display !== 'none') hide();
    else await show();
    return { visible: host?.style.display !== 'none' };
  }
}, ['background']);
globalThis.__OfferFloatingUiLoaded = true;
globalThis.__OfferFloatingUiVersion = FLOATING_UI_VERSION;
})();
