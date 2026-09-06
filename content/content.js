(() => {
if (globalThis.__OfferSequentialAutofillLoaded) return;
globalThis.__OfferSequentialAutofillLoaded = true;

const { RESUME_SCHEMA } = globalThis.OfferResumeSchema;
const { ATTACHMENT_DEFINITIONS, normalizeAttachments } = globalThis.OfferAttachmentSchema;
const { buildProfileEntries, matchEntriesToTargets, mergeAiMappings, normalizeText, repeatableSectionTitles, scoreMatch, sectionTitleMatches, splitRegionValue, targetSignature, valueMatches } = globalThis.OfferFieldMatcher;

const runtime = {
  status: "idle",
  tasks: [],
  index: 0,
  filled: 0,
  skipped: 0,
  detected: 0,
  profileEntries: 0,
  matched: 0,
  aiMatched: 0,
  labeled: 0,
  skippedExisting: 0,
  unmatchedProfile: 0,
  currentLabel: "",
  failedFields: [],
  attachments: {},
  profile: null,
  options: {},
  delay: 400,
  overwrite: false,
  stopRequested: false,
  pauseRequested: false,
  overlay: null,
  preparePromise: null,
  uploadedAttachmentKeys: {},
  uploadBaseline: [],
  resumeUploadChanged: false,
  reviewPending: false,
  review: null,
  reviewHighlightCleanup: null,
  usedEntryKeys: new Set()
};

const sleep = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));

function isVisible(element) {
  if (!element?.isConnected) return false;
  const style = window.getComputedStyle(element);
  const rect = element.getBoundingClientRect();
  return style.display !== "none" && style.visibility !== "hidden" && Number(style.opacity) !== 0 && rect.width > 0 && rect.height > 0;
}

function textOf(element) {
  return String(element?.textContent ?? "").replace(/\s+/g, " ").trim();
}

function getFieldContainer(element) {
  return element.closest([
    ".el-form-item", ".ant-form-item", ".arco-form-item", ".semi-form-field",
    ".form-item", ".form-group", ".field", "[class*='form-item']", "[class*='formItem']",
    "[class*='FormItem']", "[class*='field']", "fieldset"
  ].join(","));
}

function getLabelText(element, container) {
  const explicit = Array.from(element.labels ?? []).map(textOf).filter(Boolean);
  if (explicit.length) return explicit.join(" ");
  if (element.id) {
    try {
      const label = document.querySelector(`label[for="${CSS.escape(element.id)}"]`);
      if (label) return textOf(label);
    } catch {}
  }
  const wrapping = element.closest("label");
  if (wrapping) return textOf(wrapping);
  const labelSelector = "label, legend, .el-form-item__label, .ant-form-item-label, .arco-form-item-label, [class*='form-label'], [class*='FormLabel']";
  const label = container?.querySelector(labelSelector);
  if (label && textOf(label)) return textOf(label);
  let node = element.parentElement;
  for (let depth = 0; node && depth < 4; depth += 1, node = node.parentElement) {
    const nearbyLabel = node.querySelector?.(labelSelector);
    const value = textOf(nearbyLabel);
    if (value && value.length <= 80) return value;
  }
  const siblingText = textOf(element.parentElement?.previousElementSibling);
  return siblingText.length <= 80 ? siblingText : "";
}

function getAriaLabel(element) {
  const direct = element.getAttribute("aria-label");
  if (direct) return direct;
  const labelledBy = element.getAttribute("aria-labelledby");
  if (!labelledBy) return "";
  return labelledBy.split(/\s+/).map((id) => textOf(document.getElementById(id))).filter(Boolean).join(" ");
}

function sectionAliases(section) {
  const aliases = {
    englishAbility: ["语言能力", "英语能力"],
    ...(repeatableSectionTitles || {})
  };
  return aliases[section.id] ?? [section.title];
}

function knownSectionTitle(text) {
  const normalized = normalizeText(text);
  if (!normalized) return "";
  const matches = RESUME_SCHEMA.filter((section) => sectionTitleMatches(section.id, normalized, sectionAliases(section)));
  return matches.length === 1 ? matches[0].title : "";
}

function plainSectionContext(element) {
  const controlSelector = 'input,textarea,select,[contenteditable="true"],[role="combobox"],[role="radio"]';
  for (let node = element; node; node = node.parentElement) {
    const children = Array.from(node.children || []);
    const targetChild = children.find((child) => child === element || child.contains(element));
    const candidates = targetChild
      ? children.slice(0, Math.max(1, children.indexOf(targetChild) + 1))
      : children.slice(0, 4);
    for (const candidate of candidates) {
      if (candidate.querySelector(controlSelector)) continue;
      const candidateText = textOf(candidate);
      if (!candidateText || candidateText.length > 80) continue;
      const section = RESUME_SCHEMA.find((item) => sectionTitleMatches(item.id, candidateText, sectionAliases(item)));
      if (section) return section.title;
    }
  }
  return "";
}

function getSectionContext(element) {
  let node = element;
  let nearestLocalHeading = "";
  for (let depth = 0; node && depth < 8; depth += 1, node = node.parentElement) {
    const heading = node.querySelector?.(":scope > h1, :scope > h2, :scope > h3, :scope > h4, :scope > legend, :scope > .section-title");
    const headingText = textOf(heading);
    if (!headingText) continue;
    const sectionTitle = knownSectionTitle(headingText);
    if (sectionTitle) return sectionTitle;
    if (!nearestLocalHeading) nearestLocalHeading = headingText;
  }
  const plainHeading = plainSectionContext(element);
  if (plainHeading) return plainHeading;
  const headings = Array.from(document.querySelectorAll("h1,h2,h3,h4,legend"));
  const elementTop = element.getBoundingClientRect().top + window.scrollY;
  let nearest = "";
  for (const heading of headings) {
    if (!isVisible(heading)) continue;
    const top = heading.getBoundingClientRect().top + window.scrollY;
    if (top <= elementTop) {
      const headingText = textOf(heading);
      nearest = knownSectionTitle(headingText) || headingText;
    }
    else break;
  }
  return knownSectionTitle(nearest) || nearestLocalHeading || nearest;
}

function optionText(input) {
  const label = Array.from(input.labels ?? []).map(textOf).join(" ");
  const wrapper = radioSurface(input);
  const nearby = textOf(wrapper || input.parentElement);
  return `${label} ${nearby} ${input.getAttribute("aria-label") || ""} ${input.value ?? ""}`.trim();
}

function radioSurface(element) {
  const semantic = element.closest("label,[role='radio']");
  if (semantic) return semantic;
  let node = element.matches?.('input[type="radio"]') ? element.parentElement : element;
  for (let depth = 0; node && depth < 5; depth += 1, node = node.parentElement) {
    const className = typeof node.className === "string" ? node.className : "";
    if (/radio/i.test(className)) return node;
  }
  return element;
}

function radioIsChecked(element) {
  return Boolean(element.checked || element.getAttribute("aria-checked") === "true" || radioSurface(element).getAttribute("aria-checked") === "true");
}

function cleanVisualLabel(value) {
  return String(value ?? "")
    .replace(/^[\s*＊•·]+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function collectVisualLabelCandidates() {
  const candidates = [];
  const seen = new Set();
  for (const element of document.querySelectorAll("label,legend,span,p,td,th,div")) {
    if (!isVisible(element) || element.closest("#offer-sequential-autofill-overlay")) continue;
    if (element.querySelector("input,textarea,select,[contenteditable='true'],[role='combobox']")) continue;
    const text = cleanVisualLabel(textOf(element));
    if (!text || text.length > 32 || /^(请选择|请输入|上传|取消|保存|确定|下一步|上一步)$/.test(text)) continue;
    const rect = element.getBoundingClientRect();
    const key = `${text}|${Math.round(rect.left)}|${Math.round(rect.top)}|${Math.round(rect.width)}|${Math.round(rect.height)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    candidates.push({ element, text, rect });
  }
  return candidates;
}

function findVisualLabel(element, candidates) {
  const target = element.getBoundingClientRect();
  const targetCenterY = target.top + target.height / 2;
  const targetCenterX = target.left + target.width / 2;
  let best;
  for (const candidate of candidates) {
    if (candidate.element.contains(element) || element.contains(candidate.element)) continue;
    const rect = candidate.rect;
    const centerY = rect.top + rect.height / 2;
    const centerX = rect.left + rect.width / 2;
    let score = -Infinity;

    const horizontalGap = target.left - rect.right;
    const verticalDistance = Math.abs(targetCenterY - centerY);
    if (horizontalGap >= -8 && horizontalGap <= 380 && verticalDistance <= Math.max(34, target.height * 0.8)) {
      score = 1200 - horizontalGap * 1.4 - verticalDistance * 9;
    }

    const verticalGap = target.top - rect.bottom;
    const horizontalOverlap = Math.min(target.right, rect.right) - Math.max(target.left, rect.left);
    if (verticalGap >= -6 && verticalGap <= 90 && (horizontalOverlap > 0 || Math.abs(targetCenterX - centerX) <= target.width * 0.65)) {
      score = Math.max(score, 850 - verticalGap * 5 - Math.abs(targetCenterX - centerX) * 0.25);
    }

    if (score > (best?.score ?? -Infinity)) best = { text: candidate.text, score };
  }
  return best?.score > 300 ? best.text : "";
}

function currentValueForElement(element, controlType, elements = []) {
  if (controlType === "radio") {
    const checked = elements.find((radio) => radioIsChecked(radio));
    return checked ? optionText(checked) : "";
  }
  if (controlType === "combobox") return comboboxSelectedText(element);
  if (controlType === "select") return textOf(element.selectedOptions?.[0]) || String(element.value ?? "").trim();
  if (controlType === "checkbox") return element.checked ? "是" : "";
  if (controlType === "contenteditable") return textOf(element);
  return String(element.value ?? "").trim();
}

function targetCurrentValue(target) {
  return currentValueForElement(target.element, target.kind, target.elements);
}

function metadataFor(element, controlType, container = getFieldContainer(element), visualCandidates = [], elements = []) {
  const nearbyText = textOf(container ?? element.parentElement?.parentElement).slice(0, 220);
  return {
    label: getLabelText(element, container),
    visualLabel: findVisualLabel(element, visualCandidates),
    ariaLabel: getAriaLabel(element),
    placeholder: element.getAttribute("placeholder") || "",
    name: element.getAttribute("name") || "",
    id: element.id || "",
    autocomplete: element.getAttribute("autocomplete") || "",
    nearbyText,
    currentValue: currentValueForElement(element, controlType, elements),
    sectionContext: getSectionContext(element),
    controlType,
    inputType: element.getAttribute("type") || ""
  };
}

function repeatGroupKeyForElement(element) {
  const fieldOnlyPattern = /(?:^|[-_])(form[-_]?item|field)(?:[-_]|$)/i;
  const recordPattern = /(?:^|[-_])(item|entry|record|row|group|card)(?:[-_]|$)|(?:experience|education|project|internship|work|resume)[-_]?(?:item|entry|record|row|card)/i;
  const sectionPattern = /(?:^|[-_])(section|panel|block|container|list)(?:[-_]|$)|(?:experience|education|project|internship|work|resume)[-_]?(?:section|panel|block|list)/i;
  const indexedControl = element?.hasAttribute?.("data-index") || element?.hasAttribute?.("data-item-index")
    ? element
    : element?.querySelector?.("[data-index], [data-item-index]");
  const itemIndex = indexedControl?.getAttribute?.("data-index") ?? indexedControl?.getAttribute?.("data-item-index");
  if (itemIndex !== null && itemIndex !== undefined && itemIndex !== "") {
    const sectionId = indexedControl?.getAttribute?.("data-section") || "unknown";
    return `data-repeat:${sectionId}:${itemIndex}`;
  }
  for (let node = element?.parentElement; node && node !== document.body; node = node.parentElement) {
    if (node.matches?.("form,main,[role='main'],[role='form']")) continue;
    const className = typeof node.className === "string" ? node.className : "";
    const identity = `${className} ${node.id || ""}`;
    const hasIndex = node.hasAttribute?.("data-index") || node.hasAttribute?.("data-item-index");
    if (fieldOnlyPattern.test(identity) && !hasIndex && !/experience|education|project|internship|work|record|resume/i.test(identity)) continue;
    const controlCount = node.querySelectorAll?.(REVIEW_CONTROL_SELECTOR).length || 0;
    if (hasIndex || (controlCount > 1 && recordPattern.test(identity) && !sectionPattern.test(identity))) return node;
  }
  return null;
}

function collectTargets() {
  const targets = [];
  const visualCandidates = collectVisualLabelCandidates();
  const radioGroups = new Map();

  for (const radio of document.querySelectorAll('input[type="radio"]')) {
    const surface = radioSurface(radio);
    if (!isVisible(radio) && !isVisible(surface)) continue;
    const container = getFieldContainer(radio);
    const key = radio.name || container || radio;
    if (!radioGroups.has(key)) radioGroups.set(key, { element: surface, elements: [], container });
    radioGroups.get(key).elements.push(radio);
  }

  for (const radio of document.querySelectorAll('[role="radio"]')) {
    if (!isVisible(radio) || radio.querySelector('input[type="radio"]')) continue;
    const container = getFieldContainer(radio);
    const group = radio.closest('[role="radiogroup"]') || container || radio.parentElement;
    const key = radio.getAttribute("name") || radio.getAttribute("aria-labelledby") || group || radio;
    if (!radioGroups.has(key)) radioGroups.set(key, { element: radio, elements: [], container });
    radioGroups.get(key).elements.push(radio);
  }

  for (const group of radioGroups.values()) {
    const rect = group.element.getBoundingClientRect();
    const metadata = metadataFor(group.element, "radio", group.container, visualCandidates, group.elements);
    metadata.nearbyText = `${metadata.nearbyText} ${group.elements.map(optionText).join(" ")}`;
    targets.push({
      ...group,
      kind: "radio",
      metadata,
      repeatGroupKey: repeatGroupKeyForElement(group.element),
      top: rect.top + window.scrollY,
      left: rect.left + window.scrollX
    });
  }

  const selector = [
    'input:not([type="hidden"]):not([type="file"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="radio"]):not([type="password"])',
    "textarea", "select", '[contenteditable="true"]', '[role="combobox"]'
  ].join(",");

  const seen = new Set();
  for (const element of document.querySelectorAll(selector)) {
    if (seen.has(element) || !isVisible(element)) continue;
    if (element.closest("nav,[role='search']")) continue;
    if (["current-password", "new-password", "one-time-code", "username"].includes(element.autocomplete)) continue;
    const owningCombobox = element.closest('[role="combobox"]');
    if (owningCombobox && owningCombobox !== element) continue;
    seen.add(element);
    const tag = element.tagName.toLowerCase();
    const kind = element.type === "checkbox" ? "checkbox" : tag === "select" ? "select" : element.getAttribute("role") === "combobox" ? "combobox" : tag === "textarea" ? "textarea" : element.isContentEditable ? "contenteditable" : "input";
    const rect = element.getBoundingClientRect();
    targets.push({
      element,
      elements: [element],
      kind,
      metadata: metadataFor(element, kind, getFieldContainer(element), visualCandidates),
      repeatGroupKey: repeatGroupKeyForElement(element),
      top: rect.top + window.scrollY,
      left: rect.left + window.scrollX
    });
  }

  return targets.sort((a, b) => Math.abs(a.top - b.top) > 4 ? a.top - b.top : a.left - b.left);
}

const REPEATABLE_SECTION_ALIASES = repeatableSectionTitles || Object.freeze({});

function aiSectionMatchesContext(sectionId, sectionContext, aiSectionMappings = []) {
  const normalizedContext = normalizeText(sectionContext);
  if (!normalizedContext) return false;
  return (Array.isArray(aiSectionMappings) ? aiSectionMappings : []).some((mapping) =>
    mapping?.sectionId === sectionId
    && Number(mapping.confidence) >= 0.86
    && normalizeText(mapping.pageSection) === normalizedContext
  );
}

function applyAiSectionMappings(targets, aiSectionMappings = []) {
  for (const target of targets) {
    const context = target?.metadata?.sectionContext;
    const ruleMatches = Object.keys(REPEATABLE_SECTION_ALIASES)
      .filter((sectionId) => sectionTitleMatches(sectionId, context, REPEATABLE_SECTION_ALIASES[sectionId]));
    if (ruleMatches.length) continue;
    const mapping = (Array.isArray(aiSectionMappings) ? aiSectionMappings : []).find((candidate) =>
      Number(candidate?.confidence) >= 0.86
      && normalizeText(candidate?.pageSection) === normalizeText(context)
      && REPEATABLE_SECTION_ALIASES[candidate?.sectionId]
    );
    if (mapping) target.aiSectionId = mapping.sectionId;
  }
  return targets;
}

function addControlTextMatchesSection(text, section, sectionContext = "", aiSectionMappings = []) {
  const normalizedText = String(text ?? "").replace(/\s+/g, " ").trim();
  if (!normalizedText || normalizedText.length > 48 || !/(添加|新增)/.test(normalizedText)) return false;
  const aliases = REPEATABLE_SECTION_ALIASES[section.id] ?? [section.title];
  return sectionTitleMatches(section.id, normalizedText, aliases)
    || sectionTitleMatches(section.id, sectionContext, aliases)
    || aiSectionMatchesContext(section.id, sectionContext, aiSectionMappings);
}

function addControlMatchesSection(element, section, aiSectionMappings = []) {
  if (!element || element.closest("#offer-sequential-autofill-overlay")) return false;
  const text = [textOf(element), element.getAttribute?.("aria-label"), element.getAttribute?.("title")]
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  if (!text || text.length > 48 || !/(添加|新增)/.test(text)) return false;
  return addControlTextMatchesSection(text, section, getSectionContext(element), aiSectionMappings);
}

function elementDepth(element) {
  let depth = 0;
  for (let node = element; node; node = node.parentElement) depth += 1;
  return depth;
}

function findRepeatableAddControl(section, aiSectionMappings = []) {
  const candidates = Array.from(document.querySelectorAll("button,a,[role='button'],[tabindex],div,span,p"))
    .filter((element) => isVisible(element) && addControlMatchesSection(element, section, aiSectionMappings))
    .map((element) => element.closest("button,a,[role='button'],[tabindex]") || element);
  return [...new Set(candidates)]
    .sort((a, b) => {
      const lengthDifference = textOf(a).length - textOf(b).length;
      return lengthDifference || elementDepth(b) - elementDepth(a);
    })[0] ?? null;
}

async function clickRepeatableAddControl(section, aiSectionMappings = []) {
  const control = findRepeatableAddControl(section, aiSectionMappings);
  if (!control) return false;
  control.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
  const oldOutline = control.style.outline;
  const oldOffset = control.style.outlineOffset;
  control.style.outline = "3px solid #e6a23c";
  control.style.outlineOffset = "3px";
  clickLikeUser(control);
  await sleep(260);
  control.style.outline = oldOutline;
  control.style.outlineOffset = oldOffset;
  return true;
}

function hasExistingValue(target) {
  if (target.kind === "radio") return target.elements.some(radioIsChecked);
  const element = target.element;
  if (target.kind === "checkbox") return element.checked;
  if (target.kind === "contenteditable") return textOf(element) !== "";
  if (target.kind === "combobox") return comboboxSelectedText(element) !== "";
  const value = String(element.value ?? "").trim();
  if (element.type === "number" && value === "0") return false;
  return value !== "";
}

function isControlDisabled(element) {
  if (!element?.isConnected) return true;
  if (element.disabled || element.getAttribute("aria-disabled") === "true") return true;
  const disabledHost = element.closest("[aria-disabled='true'],.is-disabled,.disabled,[class*='--disabled'],[class*='_disabled'],[class*='-disabled']");
  return Boolean(disabledHost);
}

async function waitForControlEnabled(element, timeout = 2600) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (element?.isConnected && isVisible(element) && !isControlDisabled(element)) return true;
    await sleep(90);
  }
  return Boolean(element?.isConnected && isVisible(element) && !isControlDisabled(element));
}

function setNativeValue(element, value) {
  const prototype = element instanceof HTMLTextAreaElement
    ? HTMLTextAreaElement.prototype
    : element instanceof HTMLSelectElement
      ? HTMLSelectElement.prototype
      : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
  if (setter) setter.call(element, value);
  else element.value = value;
}

function dispatchValueEvents(element) {
  element.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
  element.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
  element.dispatchEvent(new Event("blur", { bubbles: true, composed: true }));
}

function fileInputText(input) {
  const values = [
    ...Array.from(input.labels ?? []).map(textOf),
    input.getAttribute("aria-label") || "",
    input.getAttribute("name") || "",
    input.getAttribute("id") || ""
  ];
  for (let node = input.parentElement, depth = 0; node && depth < 6; depth += 1, node = node.parentElement) {
    const value = textOf(node);
    if (value && value.length <= 260) values.push(value);
  }
  return values.join(" ");
}

const ATTACHMENT_INPUT_ALIASES = Object.freeze({
  resume: ["附件简历", "上传文件简历", "简历附件", "简历"],
  cetCertificate: ["四六级证书", "英语四级证书", "英语六级证书", "英语证书", "外语证书", "英语等级证书", "cet"],
  studentStatusReport: ["学籍在线验证报告", "学籍验证报告", "在线验证报告", "学籍报告", "教育部学籍报告", "学信网报告"]
});

function attachmentInputScore(input, kind) {
  const meaning = normalizeText(fileInputText(input));
  const aliases = ATTACHMENT_INPUT_ALIASES[kind] || [];
  const exact = aliases
    .map(normalizeText)
    .filter(Boolean)
    .reduce((score, alias) => Math.max(score, meaning === alias ? 1200 : meaning.includes(alias) ? 820 : 0), 0);
  if (exact) return exact;

  if (kind === "resume") {
    if (/照片|头像|四六级|英语证书|外语证书|学籍|验证报告|证书/.test(meaning)) return -1000;
    if (meaning.includes(normalizeText("附件")) && meaning.includes(normalizeText("简历"))) return 900;
    return meaning.includes(normalizeText("附件")) ? 300 : 0;
  }
  if (kind === "cetCertificate") {
    if (/学籍|验证报告/.test(meaning)) return -1000;
    return meaning.includes(normalizeText("证书")) ? 420 : 0;
  }
  if (kind === "studentStatusReport") {
    if (/四六级|英语证书|外语证书/.test(meaning)) return -1000;
    return meaning.includes(normalizeText("报告")) || meaning.includes(normalizeText("学籍")) ? 420 : 0;
  }
  return 0;
}

function findAttachmentFileInput(kind = "resume", usedInputs = new Set()) {
  const candidates = Array.from(document.querySelectorAll('input[type="file"]'))
    .filter((input) => !usedInputs.has(input))
    .map((input) => ({ input, score: attachmentInputScore(input, kind) }));
  const positive = candidates.filter(({ score }) => score > 0);
  if (positive.length) return positive.sort((a, b) => b.score - a.score)[0].input;
  if (kind === "resume" && candidates.length === 1 && candidates[0].score === 0) return candidates[0].input;
  return null;
}

function fileFromDataUrl(attachment) {
  const dataUrl = String(attachment?.dataUrl || "");
  const match = dataUrl.match(/^data:([^;,]*)(;base64)?,([\s\S]*)$/i);
  if (!match) return null;
  const binary = match[2]
    ? atob(match[3])
    : decodeURIComponent(match[3]);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return new File([bytes], String(attachment.name || "resume-attachment"), {
    type: String(attachment.type || match[1] || "application/octet-stream")
  });
}

async function uploadAttachment(kindOrAttachment, attachmentOrUsedInputs, maybeUsedInputs) {
  const legacyCall = typeof kindOrAttachment === "object";
  const kind = legacyCall ? "resume" : kindOrAttachment;
  const attachment = legacyCall ? kindOrAttachment : attachmentOrUsedInputs;
  const usedInputs = legacyCall ? (attachmentOrUsedInputs instanceof Set ? attachmentOrUsedInputs : new Set()) : (maybeUsedInputs || new Set());
  const definition = ATTACHMENT_DEFINITIONS[kind] || ATTACHMENT_DEFINITIONS.resume;
  if (!attachment?.dataUrl) return { ok: false, message: "没有选择本地附件" };
  const input = findAttachmentFileInput(kind, usedInputs);
  if (!input) return { ok: false, message: `当前页面没有检测到“${definition.label}”上传控件` };
  const file = fileFromDataUrl(attachment);
  if (!file) return { ok: false, message: "附件数据无效，请重新在资料页选择文件" };
  try {
    const transfer = new DataTransfer();
    transfer.items.add(file);
    input.files = transfer.files;
    input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    input.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
    await sleep(180);
    const accepted = input.files?.length > 0 && input.files[0].name === file.name;
    if (!accepted) return { ok: false, message: `网页没有确认接受“${file.name}”` };
    usedInputs.add(input);
    return { ok: true, name: file.name };
  } catch (error) {
    return { ok: false, message: error?.message || "网页拒绝了附件上传" };
  }
}

function optionMatches(option, value) {
  return valueMatches(
    value,
    option?.value,
    textOf(option),
    option?.getAttribute?.("data-value"),
    option?.getAttribute?.("title"),
    option?.getAttribute?.("aria-label")
  );
}

function clickLikeUser(element) {
  try { element.focus?.({ preventScroll: true }); } catch {}
  element.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, composed: true, cancelable: true, view: window }));
  element.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, composed: true, cancelable: true, view: window }));
  element.click();
}

function comboboxSurface(element) {
  let node = element;
  for (let depth = 0; node && depth < 5; depth += 1, node = node.parentElement) {
    const role = node.getAttribute?.("role");
    const ariaPopup = node.getAttribute?.("aria-haspopup");
    const className = typeof node.className === "string" ? node.className : "";
    const looksLikeSelect = role === "combobox" || ariaPopup === "listbox" || /select|cascader|dropdown/i.test(className);
    const rect = node.getBoundingClientRect?.();
    if (looksLikeSelect && rect && rect.height > 0 && rect.height <= 140) return node;
  }
  return element;
}

function comboboxSelectedText(element) {
  const surface = comboboxSurface(element);
  const selected = surface.querySelector?.([
    ".ant-select-selection-selected-value", ".ant-cascader-picker-label",
    ".ant-select-selection-item", ".ant-picker-input input:not([value=''])",
    "[class*='selection-item']", "[class*='selected-value']", "[aria-selected='true']"
  ].join(","));
  const directValue = String(element.value ?? element.getAttribute?.("aria-valuetext") ?? "").trim();
  const selectedValue = String(selected?.value ?? textOf(selected)).trim();
  if (directValue || selectedValue) return directValue || selectedValue;
  if (surface.querySelector?.(".ant-select-selection__placeholder,[class*='placeholder']")) return "";
  const surfaceText = textOf(surface);
  return /^(请选择|请先选择|选择|Select)/i.test(surfaceText) ? "" : surfaceText;
}

const CUSTOM_OPTION_SELECTOR = [
  '[role="option"]',
  ".el-select-dropdown__item", ".el-cascader-node",
  ".ant-select-item-option", ".ant-select-dropdown-menu-item", ".ant-cascader-menu-item",
  ".ivu-select-item", ".ivu-cascader-menu-item",
  ".arco-select-option", ".semi-select-option", ".t-select-option", ".vxe-select-option",
  "[class*='select-dropdown'] li", "[class*='SelectDropdown'] li",
  "[class*='dropdown-menu'] li", "[class*='DropdownMenu'] li",
  "[class*='cascader'] li", "[class*='Cascader'] li",
  "[class*='option-item']", "[class*='OptionItem']",
  "[class*='select-option']", "[class*='SelectOption']"
].join(",");

function visibleCustomOptions() {
  return Array.from(document.querySelectorAll(CUSTOM_OPTION_SELECTOR)).filter((option) => {
    if (!isVisible(option) || option.getAttribute("aria-disabled") === "true") return false;
    const value = textOf(option);
    return value && value.length <= 100;
  });
}

async function waitForCustomOption(value, timeout = 2200) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const chosen = visibleCustomOptions().find((option) => optionMatches(option, value));
    if (chosen) return chosen;
    await sleep(90);
  }
  return null;
}

async function fillRadio(target, value) {
  const chosen = target.elements.find((radio) => optionMatches({ value: radio.value, textContent: optionText(radio) }, value));
  if (!chosen) return false;
  const surface = radioSurface(chosen);
  clickLikeUser(surface);
  await sleep(100);
  if (!radioIsChecked(chosen)) clickLikeUser(chosen);
  chosen.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
  await sleep(100);
  return radioIsChecked(chosen);
}

function targetReflectsValue(target, value) {
  const element = target.element;
  if (target.kind === "radio") {
    return target.elements.some((radio) => radioIsChecked(radio) && optionMatches({ value: radio.value, textContent: optionText(radio) }, value));
  }
  if (target.kind === "checkbox") return true;
  if (target.kind === "select") return optionMatches(element.selectedOptions?.[0] || { value: element.value }, value);
  if (target.kind === "contenteditable") return optionMatches({ textContent: textOf(element) }, value);
  const surface = comboboxSurface(element);
  return optionMatches({ value: element.value, textContent: `${textOf(surface)} ${element.getAttribute("aria-valuetext") || ""}` }, value);
}

async function waitForValueReflection(target, value, timeout = 1200) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (targetReflectsValue(target, value)) return true;
    await sleep(80);
  }
  return targetReflectsValue(target, value);
}

async function fillCustomCombobox(target, value) {
  const element = target.element;
  const surface = comboboxSurface(element);
  clickLikeUser(surface);
  let chosen = await waitForCustomOption(value);
  if (!chosen && element.matches("input") && !element.readOnly) {
    const previousValue = element.value;
    setNativeValue(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    chosen = await waitForCustomOption(value, 1400);
    if (!chosen) setNativeValue(element, previousValue);
  }
  if (!chosen) {
    surface.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true }));
    return false;
  }
  chosen.scrollIntoView?.({ block: "nearest" });
  clickLikeUser(chosen);
  return waitForValueReflection(target, value);
}

async function fillCustomRegionCombobox(target, entry) {
  const parts = entry.regionParts?.length ? entry.regionParts : splitRegionValue(entry.value);
  if (parts.length <= 1) return fillCustomCombobox(target, parts[0] || entry.value);
  const surface = comboboxSurface(target.element);
  clickLikeUser(surface);
  const selected = [];
  for (const part of parts) {
    const chosen = await waitForCustomOption(part, selected.length ? 1800 : 2200);
    if (!chosen) {
      if (!selected.length) return false;
      return waitForValueReflection(target, selected.join(""), 700);
    }
    chosen.scrollIntoView?.({ block: "nearest" });
    clickLikeUser(chosen);
    selected.push(part);
    await sleep(120);
  }
  return await waitForValueReflection(target, entry.regionValue || parts.join(""), 1400)
    || waitForValueReflection(target, parts.at(-1), 500);
}

function parseDateValue(value) {
  const match = String(value ?? "").trim().match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) return null;
  return { year, month, day };
}

function customDatePickerSurface(element) {
  return element.closest([
    ".ant-calendar-picker", ".ant-picker", ".el-date-editor",
    "[class*='date-picker']", "[class*='DatePicker']", "[class*='datepicker']"
  ].join(","));
}

function visibleCalendar() {
  return Array.from(document.querySelectorAll([
    ".ant-calendar", ".ant-picker-panel", ".el-picker-panel",
    "[class*='date-picker-panel']", "[class*='DatePickerPanel']"
  ].join(","))).filter(isVisible).at(-1) || null;
}

async function waitForVisibleCalendar(timeout = 1600) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const calendar = visibleCalendar();
    if (calendar) return calendar;
    await sleep(70);
  }
  return visibleCalendar();
}

function calendarHeaderNumber(calendar, selectors) {
  const text = textOf(calendar.querySelector(selectors));
  const match = text.match(/\d{1,4}/);
  return match ? Number(match[0]) : NaN;
}

function calendarButton(calendar, selectors) {
  return calendar.querySelector(selectors);
}

async function navigateCalendar(calendar, wanted) {
  for (let attempts = 0; attempts < 160; attempts += 1) {
    calendar = visibleCalendar() || calendar;
    const year = calendarHeaderNumber(calendar, ".ant-calendar-year-select,.ant-picker-year-btn,.el-date-picker__header-label:first-of-type");
    if (!Number.isFinite(year)) return null;
    if (year !== wanted.year) {
      const selector = year < wanted.year
        ? ".ant-calendar-next-year-btn,.ant-picker-header-super-next-btn"
        : ".ant-calendar-prev-year-btn,.ant-picker-header-super-prev-btn";
      const button = calendarButton(calendar, selector);
      if (!button) return null;
      clickLikeUser(button);
      await sleep(80);
      continue;
    }

    const month = calendarHeaderNumber(calendar, ".ant-calendar-month-select,.ant-picker-month-btn,.el-date-picker__header-label:nth-of-type(2)");
    if (!Number.isFinite(month)) return null;
    if (month === wanted.month) return calendar;
    const selector = month < wanted.month
      ? ".ant-calendar-next-month-btn,.ant-picker-header-next-btn"
      : ".ant-calendar-prev-month-btn,.ant-picker-header-prev-btn";
    const button = calendarButton(calendar, selector);
    if (!button) return null;
    clickLikeUser(button);
    await sleep(80);
  }
  return null;
}

function findCalendarDay(calendar, wanted) {
  const chineseTitle = `${wanted.year}年${wanted.month}月${wanted.day}日`;
  const isoTitle = `${wanted.year}-${String(wanted.month).padStart(2, "0")}-${String(wanted.day).padStart(2, "0")}`;
  return Array.from(calendar.querySelectorAll(".ant-calendar-cell,.ant-picker-cell,.el-date-table td,[role='gridcell']"))
    .find((cell) => {
      if (!isVisible(cell) || /disabled/.test(String(cell.className))) return false;
      const title = cell.getAttribute("title") || cell.getAttribute("aria-label") || cell.getAttribute("data-value") || "";
      return title === chineseTitle || title === isoTitle || normalizeText(title) === normalizeText(isoTitle);
    });
}

async function fillCustomDatePicker(target, value) {
  const wanted = parseDateValue(value);
  const surface = customDatePickerSurface(target.element);
  if (!wanted || !surface) return false;
  clickLikeUser(target.element);
  let calendar = await waitForVisibleCalendar(900);
  if (!calendar) {
    clickLikeUser(surface);
    calendar = await waitForVisibleCalendar();
  }
  if (!calendar) return false;
  calendar = await navigateCalendar(calendar, wanted);
  if (!calendar) return false;
  const cell = findCalendarDay(calendar, wanted);
  if (!cell) return false;
  clickLikeUser(cell);
  if (await waitForValueReflection(target, value, 700)) return true;
  const inner = cell.querySelector(".ant-calendar-date,.ant-picker-cell-inner,a,button");
  if (inner?.isConnected && isVisible(inner)) clickLikeUser(inner);
  return waitForValueReflection(target, value, 1800);
}

const REGION_FIELD_IDS = new Set([
  "nativePlace", "collegeEntrancePlace", "homeCity", "homeDistrict",
  "currentCity", "schoolCity", "schoolDistrict", "expectedCity"
]);

async function fillTarget(target, entry) {
  const element = target.element;
  const value = entry.value;
  const fieldType = entry.fieldType;
  if (!await waitForControlEnabled(element)) return false;
  if (target.kind === "radio") return fillRadio(target, value);
  if (target.kind === "checkbox") {
    const checked = ["是", "true", "yes", "1", "接受", "同意"].includes(String(value).trim().toLowerCase());
    if (element.checked !== checked) element.click();
    element.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
    return element.checked === checked;
  }
  if (target.kind === "select") {
    const wantedValues = entry.regionParts?.length > 1
      ? [entry.regionValue, entry.regionParts.at(-1), value].filter(Boolean)
      : [value];
    const chosen = Array.from(element.options).find((option) => wantedValues.some((wanted) => optionMatches(option, wanted)));
    if (!chosen) return false;
    setNativeValue(element, chosen.value);
    dispatchValueEvents(element);
    return waitForValueReflection(target, chosen.value);
  }
  if (fieldType === "date" && customDatePickerSurface(element)) {
    return fillCustomDatePicker(target, value);
  }
  const looksLikeCustomSelect = target.kind === "combobox"
    || element.readOnly
    || element.getAttribute("aria-haspopup") === "listbox"
    || /请选择/.test(element.getAttribute("placeholder") || "")
    || comboboxSurface(element) !== element
    || REGION_FIELD_IDS.has(entry.fieldId);
  if (looksLikeCustomSelect && (target.kind === "combobox" || fieldType.includes("select") || REGION_FIELD_IDS.has(entry.fieldId))) {
    if (REGION_FIELD_IDS.has(entry.fieldId) && (entry.regionParts?.length > 1 || splitRegionValue(value).length > 1)) {
      if (await fillCustomRegionCombobox(target, entry)) return true;
    }
    if (await fillCustomCombobox(target, value)) return true;
  }
  if (target.kind === "contenteditable") {
    element.textContent = value;
    dispatchValueEvents(element);
    return waitForValueReflection(target, value);
  }
  setNativeValue(element, value);
  dispatchValueEvents(element);
  return waitForValueReflection(target, value, 500);
}

function ensureOverlay() {
  if (runtime.overlay?.isConnected) return runtime.overlay;
  const existing = document.getElementById("offer-sequential-autofill-overlay");
  if (existing?.shadowRoot) {
    runtime.overlay = existing;
    return existing;
  }
  const host = document.createElement("div");
  host.id = "offer-sequential-autofill-overlay";
  host.style.cssText = "all:initial;position:fixed;right:18px;bottom:18px;z-index:2147483647";
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = `
    <style>
      .box{width:290px;padding:14px 16px;color:#172033;background:rgba(255,255,255,.98);border:1px solid #dbe3ef;border-radius:14px;box-shadow:0 16px 42px rgba(18,29,53,.2);font:13px/1.45 -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif}
      .title{font-weight:750;margin-bottom:6px}.line{display:flex;justify-content:space-between;gap:10px;color:#667085}.current{margin-top:8px;padding:8px 10px;color:#2446b7;background:#eef2ff;border-radius:8px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    </style>
    <div class="box"><div class="title">OfferRich</div><div class="line"><span data-status>准备中</span><span data-progress>0 / 0</span></div><div class="current" data-current>正在识别页面字段…</div></div>`;
  document.documentElement.append(host);
  runtime.overlay = host;
  return host;
}

function updateOverlay() {
  const host = ensureOverlay();
  const root = host.shadowRoot;
  const labels = { running: "正在填写", paused: "已暂停", reviewing: "等待检查", preparing: "准备中", completed: "填写完成", stopped: "已停止", idle: "等待开始" };
  root.querySelector("[data-status]").textContent = labels[runtime.status] ?? runtime.status;
  const progressTotal = runtime.status === "reviewing" ? runtime.review?.items.length || 0 : runtime.tasks.length;
  const progressIndex = runtime.status === "reviewing" ? (runtime.review?.index || 0) + (progressTotal ? 1 : 0) : Math.min(runtime.index, runtime.tasks.length);
  root.querySelector("[data-progress]").textContent = `${progressIndex} / ${progressTotal}`;
  root.querySelector("[data-current]").textContent = runtime.currentLabel || "等待处理字段";
}

function findUnusedProfileEntries(entries, usedEntryKeys) {
  const used = usedEntryKeys instanceof Set ? usedEntryKeys : new Set(usedEntryKeys || []);
  return entries
    .filter((entry) => !entry.skipAutoFill && !used.has(entry.key))
    .map((entry) => ({
      key: entry.key,
      sectionId: entry.sectionId,
      sectionTitle: entry.sectionTitle,
      label: entry.label,
      itemIndex: Number(String(entry.key).split(".")[1]) || 0
    }));
}

function unusedProfileEntries() {
  if (!runtime.profile) return [];
  return findUnusedProfileEntries(buildProfileEntries(runtime.profile, RESUME_SCHEMA), runtime.usedEntryKeys);
}

function publicStatus() {
  const progressTotal = runtime.status === "reviewing" ? runtime.review?.items.length || 0 : runtime.tasks.length;
  const progressIndex = runtime.status === "reviewing" ? (runtime.review?.index || 0) + (progressTotal ? 1 : 0) : Math.min(runtime.index, runtime.tasks.length);
  return {
    status: runtime.status,
    total: progressTotal,
    processed: progressIndex,
    filled: runtime.filled,
    skipped: runtime.skipped,
    detected: runtime.detected,
    profileEntries: runtime.profileEntries,
    matched: runtime.matched,
    aiMatched: runtime.aiMatched,
    labeled: runtime.labeled,
    skippedExisting: runtime.skippedExisting,
    unmatchedProfile: runtime.unmatchedProfile,
    unusedEntries: unusedProfileEntries(),
    currentLabel: runtime.currentLabel,
    failedFields: runtime.failedFields.slice(-6),
    attachments: runtime.attachments,
    attachment: runtime.attachments.resume || { status: "idle", name: "" },
    review: reviewStatus()
  };
}

function analyze(profile, options = {}) {
  const entries = buildProfileEntries(profile, RESUME_SCHEMA);
  const targets = applyAiSectionMappings(collectTargets(), options.aiSectionMappings);
  const matchOptions = { strictRepeatBinding: options.rescanAfterReview === true };
  const ruleMatches = matchEntriesToTargets(entries, targets, 70, matchOptions);
  const matches = mergeAiMappings(entries, targets, ruleMatches, options.aiMappings, 0.78, matchOptions);
  const tasks = matches.filter((match) =>
    !match.entry.skipAutoFill && (options.overwrite || !hasExistingValue(match.target))
  );
  return {
    entries,
    targets,
    matches,
    tasks,
    summary: {
      status: "prepared",
      total: tasks.length,
      processed: 0,
      filled: 0,
      skipped: matches.length - tasks.length,
      detected: targets.length,
      profileEntries: entries.length,
      matched: matches.length,
      aiMatched: matches.filter((match) => match.source === "ai").length,
      labeled: targets.filter((target) => target.metadata.label || target.metadata.visualLabel || target.metadata.ariaLabel || target.metadata.placeholder).length,
      skippedExisting: matches.length - tasks.length,
      unmatchedProfile: Math.max(0, entries.length - matches.length),
      currentLabel: diagnosticMessage(entries.length, targets.length, matches.length, tasks.length)
    }
  };
}

function sectionMatchesTarget(section, target) {
  const aliases = REPEATABLE_SECTION_ALIASES[section.id] ?? [section.title];
  return sectionTitleMatches(section.id, target.metadata.sectionContext, aliases)
    || target.aiSectionId === section.id;
}

function matchedSourceKeysForSection(analysis, sectionId) {
  return new Set(
    analysis.matches
      .filter((match) => match.entry.sectionId === sectionId)
      .map((match) => match.sourceKey || match.entry.key)
  );
}

function pendingRepeatableEntries(analysis, section) {
  const matchedKeys = new Set(
    analysis.matches.map((match) => match.sourceKey || match.entry.key)
  );
  const matchedItemIndexes = new Set(
    analysis.matches
      .filter((match) => match.entry.sectionId === section.id)
      .map((match) => Number(String(match.sourceKey || match.entry.key).split(".")[1]) || 0)
  );
  const pending = analysis.entries.filter((entry) => {
    if (entry.skipAutoFill || matchedKeys.has(entry.key)) return false;
    return entry.sectionId === section.id;
  });
  if (!pending.length) return [];
  const pendingItems = pending.filter((entry) => {
    const itemIndex = Number(String(entry.key).split(".")[1]) || 0;
    return !matchedItemIndexes.has(itemIndex);
  });
  if (!pendingItems.length) return [];

  const sectionTargets = analysis.targets.filter((target) => sectionMatchesTarget(section, target));
  const sectionHasMatches = analysis.matches.some((match) => match.entry.sectionId === section.id);
  if (!sectionTargets.length && !sectionHasMatches) return pendingItems;
  const availableTargets = sectionTargets.length ? sectionTargets : analysis.targets;
  return pendingItems.filter((entry) => availableTargets.some((target) => scoreMatch(entry, target.metadata) >= 70));
}

async function waitForRepeatableRefresh(profile, options, previousAnalysis) {
  const previousFingerprint = previousAnalysis.targets
    .map((target) => `${Math.round(target.top)}|${Math.round(target.left)}|${targetSignature(target.metadata)}`)
    .join("\n");
  const deadline = Date.now() + 3600;
  let analysis = analyze(profile, options);
  while (
    Date.now() < deadline
    && analysis.targets
      .map((target) => `${Math.round(target.top)}|${Math.round(target.left)}|${targetSignature(target.metadata)}`)
      .join("\n") === previousFingerprint
  ) {
    await sleep(110);
    analysis = analyze(profile, options);
  }
  return analysis;
}

async function ensureRepeatableTargets(profile, options = {}) {
  let analysis = analyze(profile, options);
  const exhaustedSections = new Set();

  for (let attempt = 0; attempt < 64; attempt += 1) {
    const candidates = RESUME_SCHEMA
      .filter((section) => section.repeatable && !exhaustedSections.has(section.id))
      .map((section) => ({ section, pending: pendingRepeatableEntries(analysis, section) }))
      .filter(({ pending }) => pending.length)
      .sort((a, b) => a.pending[0].order - b.pending[0].order);
    const candidate = candidates[0];
    if (!candidate) break;

    const sectionId = candidate.section.id;
    const beforeMatched = matchedSourceKeysForSection(analysis, sectionId).size;
    if (!await clickRepeatableAddControl(candidate.section, options.aiSectionMappings)) {
      exhaustedSections.add(sectionId);
      continue;
    }

    analysis = await waitForRepeatableRefresh(profile, options, analysis);
    const afterMatched = matchedSourceKeysForSection(analysis, sectionId).size;
    if (afterMatched <= beforeMatched) {
      exhaustedSections.add(sectionId);
    }
  }
  return analysis;
}

async function prepare(profile, options = {}) {
  if (runtime.preparePromise) return runtime.preparePromise;
  runtime.preparePromise = (async () => {
    const attachments = normalizeAttachments(options.attachments || (options.attachment ? { resume: options.attachment } : {}));
    const uploadSummary = options.preflight || !options.autoUpload
      ? { resumeUploaded: false }
      : await uploadStoredAttachments(attachments);
    const effectiveOptions = {
      ...options,
      overwrite: Boolean(options.overwrite || uploadSummary.resumeUploaded)
    };
    if (runtime.reviewPending) return analyze(profile, effectiveOptions);
    return ensureRepeatableTargets(profile, effectiveOptions);
  })()
    .then((analysis) => analysis.summary)
    .finally(() => { runtime.preparePromise = null; });
  return runtime.preparePromise;
}

function inspect(profile, options = {}) {
  return analyze(profile, options).summary;
}

function activateReview(profile, options) {
  if (!runtime.reviewPending) return false;
  const analysis = analyze(profile, { ...options, overwrite: true });
  const items = buildReviewItems(analysis);
  runtime.reviewPending = false;
  runtime.resumeUploadChanged = false;
  if (!items.length) return false;
  runtime.detected = analysis.targets.length;
  runtime.profileEntries = analysis.entries.length;
  runtime.matched = analysis.matches.length;
  runtime.aiMatched = analysis.matches.filter((match) => match.source === "ai").length;
  runtime.labeled = analysis.targets.filter((target) => target.metadata.label || target.metadata.visualLabel || target.metadata.ariaLabel || target.metadata.placeholder).length;
  runtime.skippedExisting = 0;
  runtime.unmatchedProfile = Math.max(0, analysis.entries.length - analysis.matches.length);
  runtime.filled = 0;
  runtime.skipped = 0;
  runtime.review = { items, index: 0 };
  runtime.tasks = [];
  runtime.index = 0;
  runtime.status = "reviewing";
  runtime.currentLabel = "简历已上传，请检查系统识别结果";
  focusReviewItem();
  updateOverlay();
  return true;
}

function shortMetadata(value, maximum = 80) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, maximum);
}

function aiTargetDescriptor(target, targetIndex) {
  let options = [];
  if (target.kind === "radio") options = target.elements.map(optionText);
  if (target.kind === "select") options = Array.from(target.element.options).map((option) => textOf(option));
  return {
    targetIndex,
    targetSignature: targetSignature(target.metadata),
    label: shortMetadata(target.metadata.label),
    visualLabel: shortMetadata(target.metadata.visualLabel),
    ariaLabel: shortMetadata(target.metadata.ariaLabel),
    placeholder: shortMetadata(target.metadata.placeholder),
    name: shortMetadata(target.metadata.name),
    id: shortMetadata(target.metadata.id),
    section: shortMetadata(target.metadata.sectionContext),
    controlType: target.metadata.controlType,
    inputType: target.metadata.inputType,
    options: options.map((option) => shortMetadata(option, 60)).filter(Boolean).slice(0, 80)
  };
}

function buildAiContext(profile) {
  const analysis = analyze(profile, {});
  const matchedTargets = new Set(analysis.matches.map((match) => match.target));
  const usedEntryKeys = new Set(analysis.matches.map((match) => match.sourceKey || match.entry.key));
  const pageSections = [...new Set(analysis.targets
    .map((target) => shortMetadata(target.metadata.sectionContext))
    .filter(Boolean))];
  return {
    summary: analysis.summary,
    context: {
      fields: analysis.entries
        .filter((entry) => !usedEntryKeys.has(entry.key) && !entry.skipAutoFill)
        .map((entry) => ({
          entryKey: entry.key,
          section: shortMetadata(entry.sectionTitle),
          fieldId: entry.fieldId,
          label: shortMetadata(entry.label),
          fieldType: entry.fieldType
        })),
      targets: analysis.targets
        .map(aiTargetDescriptor)
        .filter((descriptor) => !matchedTargets.has(analysis.targets[descriptor.targetIndex])),
      pageSections,
      repeatableSections: RESUME_SCHEMA
        .filter((section) => section.repeatable)
        .map((section) => ({
          sectionId: section.id,
          title: shortMetadata(section.title),
          aliases: (REPEATABLE_SECTION_ALIASES[section.id] || [section.title])
            .map((alias) => shortMetadata(alias))
            .filter(Boolean)
        }))
    }
  };
}

function diagnosticMessage(profileEntries, detected, matched, actionable) {
  if (!profileEntries) return "资料页没有可用于填写的内容";
  if (!detected) return "当前页面框架中没有检测到表单控件";
  if (!matched) return `检测到 ${detected} 个控件，但标签尚未匹配`;
  if (!actionable) return `识别到 ${matched} 个字段，但网页中都已有内容`;
  return `识别到 ${matched} 个字段，其中 ${actionable} 个等待填写`;
}

function meaningfulReviewValue(value) {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  if (!text || /^(?:请选择|请先选择|选择|请输入|请填写|select(?:\b|$))/i.test(text)) return "";
  return normalizeText(text) ? text : "";
}

function reviewTargetSignature(target) {
  const metadata = target?.metadata || {};
  return normalizeText([
    target?.kind || metadata.controlType,
    metadata.label,
    metadata.visualLabel,
    metadata.ariaLabel,
    metadata.placeholder,
    metadata.name,
    metadata.autocomplete,
    metadata.sectionContext,
    metadata.controlType,
    metadata.inputType
  ].filter(Boolean).join("|")).slice(0, 220);
}

function targetSnapshotBase(target) {
  return reviewTargetSignature(target);
}

function captureTargetSnapshot(targets = collectTargets()) {
  const occurrences = new Map();
  return targets.map((target) => {
    const base = targetSnapshotBase(target);
    const occurrence = occurrences.get(base) || 0;
    occurrences.set(base, occurrence + 1);
    const value = targetCurrentValue(target);
    return {
      element: target.element,
      base,
      occurrence,
      key: `${base}|${occurrence}`,
      signature: reviewTargetSignature(target),
      value,
      meaningfulValue: meaningfulReviewValue(value)
    };
  });
}

function closestSnapshot(previousSnapshots, snapshot, used) {
  const candidates = previousSnapshots.filter((item) => !used.has(item) && item.base === snapshot.base);
  if (!candidates.length) return null;
  const sameValue = candidates.filter((item) => item.value === snapshot.value);
  return [...(sameValue.length ? sameValue : candidates)].sort((a, b) =>
    Math.abs(a.occurrence - snapshot.occurrence) - Math.abs(b.occurrence - snapshot.occurrence)
  )[0] || null;
}

function changedTargetSnapshots(before, after) {
  const beforeSnapshots = Array.isArray(before) ? before : [];
  const afterSnapshots = Array.isArray(after) && after.every((item) => Object.prototype.hasOwnProperty.call(item, "meaningfulValue"))
    ? after
    : captureTargetSnapshot(after);
  const used = new Set();
  return afterSnapshots.map((snapshot) => {
    const previous = closestSnapshot(beforeSnapshots, snapshot, used);
    if (previous) used.add(previous);
    return { ...snapshot, previous };
  }).filter((snapshot) => snapshot.meaningfulValue && (
    !snapshot.previous
      || snapshot.previous.signature !== snapshot.signature
      || snapshot.previous.value !== snapshot.value
  ));
}

function pageTargetsChanged(before, after) {
  return changedTargetSnapshots(before, after).length > 0;
}

const REVIEW_CONTROL_SELECTOR = [
  'input:not([type="hidden"]):not([type="file"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="password"])',
  "textarea", "select", '[contenteditable="true"]', '[role="combobox"]', '[role="radio"]'
].join(",");

function reviewAreaControls(area) {
  return Array.from(area?.querySelectorAll?.(REVIEW_CONTROL_SELECTOR) || [])
    .filter((element) => !element.closest("#offer-sequential-autofill-overlay") && isVisible(element));
}

function isReviewAreaCandidate(element) {
  if (!element || element === document.body || element === document.documentElement) return false;
  if (element.matches("main,form,[role='main'],[role='form']")) return false;
  const className = typeof element.className === "string" ? element.className : "";
  const identity = `${className} ${element.id || ""}`;
  const fieldOnlyPattern = /(?:^|[-_])(form[-_]?item|field)(?:[-_]|$)/i;
  const repeatablePattern = /experience|education|project|internship|work|record|resume[-_]?item|entry[-_]?item/i;
  if (fieldOnlyPattern.test(identity) && !repeatablePattern.test(identity)) return false;
  const groupedPattern = /section|block|panel|card|group|row|item|entry/i;
  return element.hasAttribute("data-index")
    || element.hasAttribute("data-item-index")
    || repeatablePattern.test(identity)
    || groupedPattern.test(identity);
}

function reviewAreaForTarget(target, reviewTargets = []) {
  const element = target?.element;
  if (!element) return null;
  const peerTargets = reviewTargets.filter((item) => item !== target && item?.element?.isConnected);
  for (let node = element.parentElement, depth = 0; node && depth < 10; depth += 1, node = node.parentElement) {
    const controls = reviewAreaControls(node);
    const hasPeer = peerTargets.some((item) => node.contains(item.element));
    if (controls.length && controls.length <= 40 && (isReviewAreaCandidate(node) || hasPeer)) return node;
  }
  return getFieldContainer(element) || element.parentElement || element;
}

function reviewSection(sectionId) {
  return RESUME_SCHEMA.find((section) => section.id === sectionId);
}

function reviewTargetLabel(target) {
  const metadata = target?.metadata || {};
  return metadata.label || metadata.visualLabel || metadata.ariaLabel || metadata.placeholder || "当前变动字段";
}

function reviewItemLabel(item) {
  const firstEntry = item.matches[0]?.entry;
  if (!firstEntry) {
    const target = item.targets[0];
    const section = target?.metadata?.sectionContext;
    const label = reviewTargetLabel(target);
    return section ? `${section} · ${label}` : label;
  }
  const section = reviewSection(firstEntry.sectionId);
  const itemIndex = Number(String(firstEntry.key).split(".")[1]);
  const repeatLabel = section?.repeatable && Number.isInteger(itemIndex)
    ? ` · 第 ${itemIndex + 1} 条`
    : "";
  return `${firstEntry.sectionTitle}${repeatLabel}`;
}

function targetNeedsReview(target, changedByElement) {
  const snapshot = changedByElement.get(target.element);
  return Boolean(snapshot?.meaningfulValue);
}

function buildReviewItems(analysis) {
  const changedSnapshots = changedTargetSnapshots(runtime.uploadBaseline, captureTargetSnapshot(analysis.targets));
  const changedByElement = new Map(changedSnapshots.map((item) => [item.element, item]));
  const changedTargets = analysis.targets.filter((target) => changedByElement.has(target.element));
  const matchesByTarget = new Map(analysis.matches.map((match) => [match.target, match]));
  const groups = new Map();
  for (const target of changedTargets) {
    if (!targetNeedsReview(target, changedByElement)) continue;
    const area = reviewAreaForTarget(target, changedTargets);
    if (!area) continue;
    if (!groups.has(area)) groups.set(area, { area, targets: [], matches: [] });
    const group = groups.get(area);
    group.targets.push(target);
    const match = matchesByTarget.get(target);
    if (match) group.matches.push(match);
  }
  const items = Array.from(groups.values())
    .sort((a, b) => {
      const aRect = a.area.getBoundingClientRect();
      const bRect = b.area.getBoundingClientRect();
      return (aRect.top + window.scrollY) - (bRect.top + window.scrollY)
        || (aRect.left + window.scrollX) - (bRect.left + window.scrollX);
    })
    .map((item) => ({
      ...item,
      entryKeys: item.matches.map((match) => match.entry.key),
      sourceKeys: item.matches.map((match) => match.sourceKey || match.entry.key),
      label: reviewItemLabel(item)
    }));
  if (items.length) return items;

  const fallbackArea = document.querySelector("main,form,[role='main'],[role='form']") || analysis.targets[0]?.element?.parentElement || document.body;
  if (!fallbackArea) return [];
  return [{
    area: fallbackArea,
    targets: [],
    matches: [],
    entryKeys: [],
    sourceKeys: [],
    label: "上传后的页面检查"
  }];
}

function refreshReviewItem(item) {
  if (!item || !runtime.profile) return item;
  const liveTargets = item.targets || item.matches.map((match) => match.target);
  if (liveTargets.some((target) => target?.element?.isConnected)) return item;
  const analysis = analyze(runtime.profile, { ...runtime.options, overwrite: true });
  const entryKeys = new Set(item.entryKeys);
  const sourceKeys = new Set(item.sourceKeys);
  const matches = analysis.matches.filter((match) =>
    entryKeys.has(match.entry.key) || sourceKeys.has(match.sourceKey || match.entry.key)
  );
  if (!matches.length) return item;
  item.matches = matches;
  item.targets = matches.map((match) => match.target);
  item.area = reviewAreaForTarget(matches[0].target) || item.area;
  item.label = reviewItemLabel(item);
  return item;
}

function currentReviewItem() {
  if (runtime.status !== "reviewing" || !runtime.review?.items.length) return null;
  const item = runtime.review.items[runtime.review.index];
  return refreshReviewItem(item);
}

function clearReviewHighlight() {
  runtime.reviewHighlightCleanup?.();
  runtime.reviewHighlightCleanup = null;
}

function focusReviewItem() {
  const item = currentReviewItem();
  clearReviewHighlight();
  if (!item?.area?.isConnected) return;
  item.area.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
  const elements = [item.area, ...(item.targets || item.matches.map((match) => match.target)).map((target) => target?.element)]
    .filter((element, index, all) => element?.isConnected && all.indexOf(element) === index);
  const previousStyles = elements.map((element) => ({
    element,
    outline: element.style.outline,
    outlineOffset: element.style.outlineOffset
  }));
  elements.forEach((element, index) => {
    element.style.outline = index === 0 ? "3px solid #e6a23c" : "2px solid #4f6fe8";
    element.style.outlineOffset = "3px";
  });
  runtime.reviewHighlightCleanup = () => previousStyles.forEach(({ element, outline, outlineOffset }) => {
    element.style.outline = outline;
    element.style.outlineOffset = outlineOffset;
  });
  runtime.currentLabel = `第 ${runtime.review.index + 1} / ${runtime.review.items.length} 处：${item.label}`;
}

function reviewFields(item) {
  const targets = item?.targets || (item?.matches || []).map((match) => match.target);
  const matchesByTarget = new Map((item?.matches || []).map((match) => [match.target, match]));
  return targets.map((target) => ({
    label: matchesByTarget.get(target)?.entry.label || reviewTargetLabel(target),
    value: targetCurrentValue(target) || "（空）"
  }));
}

function reviewStatus() {
  const review = runtime.review;
  const item = currentReviewItem();
  return {
    active: runtime.status === "reviewing",
    index: review ? review.index : 0,
    total: review?.items.length || 0,
    label: item?.label || "",
    fields: reviewFields(item),
    canPrevious: Boolean(review && review.index > 0),
    canNext: Boolean(review && review.index < review.items.length - 1)
  };
}

function updateReviewPosition() {
  if (!runtime.review) return publicStatus();
  runtime.review.index = Math.max(0, Math.min(runtime.review.index, Math.max(0, runtime.review.items.length - 1)));
  focusReviewItem();
  updateOverlay();
  return publicStatus();
}

function reviewPrevious() {
  if (runtime.status !== "reviewing" || !runtime.review) return publicStatus();
  runtime.review.index = Math.max(0, runtime.review.index - 1);
  return updateReviewPosition();
}

function reviewNext() {
  if (runtime.status !== "reviewing" || !runtime.review) return publicStatus();
  runtime.review.index = Math.min(runtime.review.items.length - 1, runtime.review.index + 1);
  return updateReviewPosition();
}

function highlightTarget(target) {
  const element = target.element;
  const oldOutline = element.style.outline;
  const oldOffset = element.style.outlineOffset;
  element.style.outline = "3px solid #4f6fe8";
  element.style.outlineOffset = "3px";
  return () => {
    element.style.outline = oldOutline;
    element.style.outlineOffset = oldOffset;
  };
}

function resolveCurrentTaskTarget(task) {
  if (!runtime.profile) return task.target;
  if (task.target?.element?.isConnected && isVisible(task.target.element)) return task.target;
  const analysis = analyze(runtime.profile, runtime.options);
  const refreshed = analysis.matches.find((match) =>
    (match.sourceKey || match.entry.key) === (task.sourceKey || task.entry.key)
    && match.entry.key === task.entry.key
  ) || analysis.matches.find((match) =>
    (match.sourceKey || match.entry.key) === (task.sourceKey || task.entry.key)
    && match.entry.fieldId === task.entry.fieldId
    && match.entry.value === task.entry.value
  );
  return refreshed?.target || task.target;
}

async function runSequentially() {
  while (runtime.index < runtime.tasks.length && !runtime.stopRequested) {
    while (runtime.pauseRequested && !runtime.stopRequested) await sleep(120);
    if (runtime.stopRequested) break;

    const task = runtime.tasks[runtime.index];
    task.target = resolveCurrentTaskTarget(task);
    runtime.currentLabel = `${task.entry.sectionTitle} · ${task.entry.label}`;
    updateOverlay();

    if (!task.target.element.isConnected || !isVisible(task.target.element)) {
      runtime.skipped += 1;
      runtime.failedFields.push(`${task.entry.label}：控件已消失或不可见`);
      runtime.index += 1;
      continue;
    }

    task.target.element.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
    const removeHighlight = highlightTarget(task.target);
    await sleep(Math.min(320, Math.max(140, runtime.delay / 3)));

    let success = false;
    try {
      success = await fillTarget(task.target, task.entry);
    } catch {
      success = false;
    }
    if (success) {
      runtime.filled += 1;
      runtime.usedEntryKeys.add(task.sourceKey || task.entry.key);
    }
    else {
      runtime.skipped += 1;
      runtime.failedFields.push(`${task.entry.label}：页面未确认写入结果`);
    }
    runtime.index += 1;
    updateOverlay();
    await sleep(runtime.delay);
    removeHighlight();
  }

  runtime.status = runtime.stopRequested ? "stopped" : "completed";
  runtime.currentLabel = runtime.stopRequested
    ? `已停止：成功 ${runtime.filled}，跳过 ${runtime.skipped}`
    : `完成：成功 ${runtime.filled}，跳过 ${runtime.skipped}`;
  updateOverlay();
}

async function uploadStoredAttachments(attachments) {
  const usedInputs = new Set();
  let resumeUploaded = false;
  for (const kind of Object.keys(ATTACHMENT_DEFINITIONS)) {
    const attachment = attachments[kind];
    if (!attachment?.dataUrl) continue;
    const attachmentKey = attachmentFingerprint(attachment);
    if (runtime.attachments[kind]?.status === "uploaded" && runtime.uploadedAttachmentKeys[kind] === attachmentKey) {
      if (kind === "resume") resumeUploaded = true;
      continue;
    }
    const beforeUpload = kind === "resume" ? captureTargetSnapshot() : [];
    runtime.attachments[kind] = { status: "uploading", name: attachment.name || ATTACHMENT_DEFINITIONS[kind].label };
    runtime.currentLabel = `正在上传${ATTACHMENT_DEFINITIONS[kind].label}：${runtime.attachments[kind].name}`;
    updateOverlay();
    const uploaded = await uploadAttachment(kind, attachment, usedInputs);
    runtime.attachments[kind] = {
      status: uploaded.ok ? "uploaded" : "failed",
      name: attachment.name || ATTACHMENT_DEFINITIONS[kind].label,
      message: uploaded.message || ""
    };
    if (!uploaded.ok) runtime.failedFields.push(`${ATTACHMENT_DEFINITIONS[kind].label}：${uploaded.message}`);
    if (uploaded.ok) runtime.uploadedAttachmentKeys[kind] = attachmentKey;
    if (kind === "resume" && uploaded.ok) {
      resumeUploaded = true;
      runtime.currentLabel = "等待网页完成简历识别…";
      updateOverlay();
      await waitForPageToSettle();
      const afterUpload = captureTargetSnapshot();
      runtime.uploadBaseline = beforeUpload;
      runtime.resumeUploadChanged = pageTargetsChanged(beforeUpload, afterUpload);
      runtime.reviewPending = true;
    }
  }
  return { resumeUploaded };
}

function attachmentFingerprint(attachment) {
  const text = String(attachment?.dataUrl || "");
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `${attachment?.name || ""}|${attachment?.type || ""}|${attachment?.size || 0}|${attachment?.lastModified || 0}|${hash >>> 0}`;
}

function waitForPageToSettle(timeout = 2200, quietWindow = 320, minimumWait = 900) {
  if (!document.body || typeof MutationObserver !== "function") return sleep(timeout).then(() => false);
  return new Promise((resolve) => {
    let mutated = false;
    let quietTimer;
    let timeoutTimer;
    const settleNotBefore = Date.now() + minimumWait;
    const observer = new MutationObserver(scheduleFinish);
    const finish = () => {
      window.clearTimeout(quietTimer);
      window.clearTimeout(timeoutTimer);
      observer.disconnect();
      resolve(mutated);
    };
    function scheduleFinish() {
      mutated = true;
      window.clearTimeout(quietTimer);
      quietTimer = window.setTimeout(finish, Math.max(quietWindow, settleNotBefore - Date.now()));
    }
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, characterData: true });
    timeoutTimer = window.setTimeout(finish, timeout);
  });
}

async function beginSequentialRun(profile, effectiveOptions) {
  let analysis;
  if (effectiveOptions.rescanAfterReview) {
    runtime.currentLabel = "检查完成，正在重新扫描整个页面…";
    updateOverlay();
    analysis = await ensureRepeatableTargets(profile, effectiveOptions);
  } else {
    await prepare(profile, effectiveOptions);
    analysis = analyze(profile, effectiveOptions);
  }
  runtime.detected = analysis.targets.length;
  runtime.profileEntries = analysis.entries.length;
  runtime.matched = analysis.matches.length;
  runtime.aiMatched = analysis.matches.filter((match) => match.source === "ai").length;
  runtime.labeled = analysis.targets.filter((target) => target.metadata.label || target.metadata.visualLabel || target.metadata.ariaLabel || target.metadata.placeholder).length;
  runtime.skippedExisting = analysis.summary.skippedExisting;
  runtime.unmatchedProfile = Math.max(0, analysis.entries.length - analysis.matches.length);
  runtime.tasks = analysis.tasks;
  runtime.index = 0;
  runtime.filled = 0;
  runtime.skipped = runtime.skippedExisting;
  runtime.delay = Math.max(300, Math.min(2500, Number(effectiveOptions.delay) || 400));
  runtime.overwrite = effectiveOptions.overwrite;
  runtime.review = null;
  runtime.status = runtime.tasks.length ? "running" : "completed";
  runtime.currentLabel = runtime.tasks.length
    ? "已匹配字段，准备从顶部开始"
    : diagnosticMessage(runtime.profileEntries, runtime.detected, runtime.matched, runtime.tasks.length);
  updateOverlay();
  if (runtime.tasks.length) void runSequentially();
  return publicStatus();
}

async function start(profile, options = {}) {
  if (["running", "paused", "reviewing", "preparing"].includes(runtime.status)) return publicStatus();
  runtime.failedFields = [];
  runtime.usedEntryKeys = new Set();
  runtime.profile = profile;
  const attachments = normalizeAttachments(options.attachments || (options.attachment ? { resume: options.attachment } : {}));
  runtime.attachments = Object.fromEntries(Object.keys(attachments).map((kind) => [kind, runtime.attachments[kind]]));
  const uploadSummary = options.autoUpload ? await uploadStoredAttachments(attachments) : { resumeUploaded: false };
  const effectiveOptions = {
    ...options,
    overwrite: Boolean(options.overwrite || uploadSummary.resumeUploaded)
  };
  runtime.options = {
    aiMappings: effectiveOptions.aiMappings,
    aiSectionMappings: effectiveOptions.aiSectionMappings,
    useAiSemantics: Boolean(effectiveOptions.useAiSemantics),
    overwrite: effectiveOptions.overwrite,
    delay: effectiveOptions.delay,
    autoUpload: false
  };
  runtime.stopRequested = false;
  runtime.pauseRequested = false;
  if (uploadSummary.resumeUploaded && activateReview(profile, effectiveOptions)) return publicStatus();
  runtime.status = "preparing";
  runtime.currentLabel = "正在准备页面字段…";
  updateOverlay();
  return beginSequentialRun(profile, effectiveOptions);
}

async function continueReview(semanticOptions = {}) {
  if (runtime.status !== "reviewing" || !runtime.profile) return publicStatus();
  clearReviewHighlight();
  runtime.review = null;
  runtime.reviewPending = false;
  runtime.resumeUploadChanged = false;
  runtime.status = "preparing";
  runtime.currentLabel = "检查完成，正在重新扫描整个页面…";
  updateOverlay();
  runtime.options = {
    ...runtime.options,
    aiMappings: semanticOptions.aiMappings || [],
    aiSectionMappings: semanticOptions.aiSectionMappings || [],
    useAiSemantics: Boolean(semanticOptions.useAiSemantics),
    overwrite: true,
    rescanAfterReview: true
  };
  return beginSequentialRun(runtime.profile, runtime.options);
}

function targetFromElement(element) {
  if (!(element instanceof Element) || !element.isConnected) return null;
  const control = element.closest([
    'input:not([type="hidden"]):not([type="file"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="password"])',
    "textarea", "select", '[contenteditable="true"]', '[role="combobox"]', '[role="radio"]'
  ].join(","));
  if (!control || control.closest("#offer-sequential-autofill-overlay")) return null;

  if (control.matches('input[type="radio"],[role="radio"]')) {
    const container = getFieldContainer(control);
    const group = control.closest('[role="radiogroup"]') || container;
    const elements = control.matches('input[type="radio"]') && control.name
      ? Array.from(document.querySelectorAll(`input[type="radio"][name="${CSS.escape(control.name)}"]`))
      : Array.from(group?.querySelectorAll('input[type="radio"],[role="radio"]') || [control]);
    return { element: radioSurface(control), elements, container, kind: "radio" };
  }

  const tag = control.tagName.toLowerCase();
  const kind = control.matches('input[type="checkbox"]')
    ? "checkbox"
    : tag === "select"
      ? "select"
      : control.getAttribute("role") === "combobox"
        ? "combobox"
        : tag === "textarea"
          ? "textarea"
          : control.isContentEditable
            ? "contenteditable"
            : "input";
  return { element: control, elements: [control], kind };
}

async function fillEntryIntoElement(entry, element) {
  const target = targetFromElement(element);
  if (!target) return false;
  const success = await fillTarget(target, entry);
  if (success) {
    try { target.element.focus({ preventScroll: true }); } catch {}
  }
  return success;
}

function pause() {
  runtime.pauseRequested = true;
  runtime.status = "paused";
  updateOverlay();
  return publicStatus();
}

function resume() {
  runtime.pauseRequested = false;
  runtime.status = "running";
  updateOverlay();
  return publicStatus();
}

function stop() {
  runtime.stopRequested = true;
  runtime.pauseRequested = false;
  if (runtime.status === "reviewing") {
    clearReviewHighlight();
    runtime.review = null;
    runtime.reviewPending = false;
    runtime.resumeUploadChanged = false;
    runtime.status = "stopped";
    runtime.currentLabel = "已停止，尚未继续自动填写";
    updateOverlay();
  }
  return publicStatus();
}

globalThis.OfferAutofillRuntime = Object.freeze({
  analyze,
  inspect,
  buildAiContext,
  fillEntryIntoElement,
  prepare,
  publicStatus,
  start,
  pause,
  resume,
  stop,
  reviewPrevious,
  reviewNext,
  continueReview,
  captureTargetSnapshot,
  changedTargetSnapshots,
  findUnusedProfileEntries,
  addControlTextMatchesSection,
  applyAiSectionMappings,
  pendingRepeatableEntries,
  targetFromElement,
  uploadAttachment
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message?.type?.startsWith("OFFER_AUTOFILL_")) return false;
  if (message.type === "OFFER_AUTOFILL_PREPARE") {
    void prepare(message.profile, message.options).then(sendResponse);
  }
  if (message.type === "OFFER_AUTOFILL_INSPECT") sendResponse(inspect(message.profile, message.options));
  if (message.type === "OFFER_AUTOFILL_START") {
    void start(message.profile, message.options).then(sendResponse);
  }
  if (message.type === "OFFER_AUTOFILL_PAUSE") {
    sendResponse(pause());
  }
  if (message.type === "OFFER_AUTOFILL_RESUME") {
    sendResponse(resume());
  }
  if (message.type === "OFFER_AUTOFILL_STOP") {
    sendResponse(stop());
  }
  if (message.type === "OFFER_AUTOFILL_REVIEW_PREVIOUS") sendResponse(reviewPrevious());
  if (message.type === "OFFER_AUTOFILL_REVIEW_NEXT") sendResponse(reviewNext());
  if (message.type === "OFFER_AUTOFILL_REVIEW_CONTINUE") void continueReview(message.options).then(sendResponse);
  if (message.type === "OFFER_AUTOFILL_STATUS") sendResponse(publicStatus());
  return true;
});
})();
