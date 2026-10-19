(() => {
const CONTENT_RUNTIME_VERSION = "1.28.0";
if (globalThis.__OfferSequentialAutofillLoaded && globalThis.OfferAutofillRuntime) {
  if (globalThis.__OfferRichRuntimeVersion === CONTENT_RUNTIME_VERSION) return;
  throw new Error("OfferRich 页面脚本版本过旧。请刷新当前网申页面后重新打开插件。");
}
const requiredModules = ["OfferResumeSchema", "OfferAttachmentSchema", "OfferFieldMatcher", "OfferPageDom", "OfferTaskPlanner", "OfferSiteMappings", "OfferControlAdapters", "OfferMessages"];
const missingModules = requiredModules.filter(name => !globalThis[name]);
if (missingModules.length) {
  throw new Error("OfferRich 模块未完整加载（" + missingModules.join(", ") + "）。请在扩展管理页重新加载 OfferRich，再刷新网申页面。");
}

const { RESUME_SCHEMA } = globalThis.OfferResumeSchema;
const { ATTACHMENT_DEFINITIONS, normalizeAttachments } = globalThis.OfferAttachmentSchema;
const { buildProfileEntries, matchEntriesToTargets, mergeAiMappings, normalizeText, repeatableSectionTitles, scoreMatch, sectionTitleMatches, splitRegionValue, targetSignature, valueMatches } = globalThis.OfferFieldMatcher;

const PageDom = globalThis.OfferPageDom;
const TaskPlanner = globalThis.OfferTaskPlanner;
const SiteMappings = globalThis.OfferSiteMappings;
const ControlAdapters = globalThis.OfferControlAdapters;
let pageScan;
let visualLabelSnapshot = [];
let scannedFormDialog = null;
let analysisWatch = null;
const ANALYSIS_HEADING_SELECTOR = 'h1,h2,h3,h4,legend,.section-title';
const ANALYSIS_DISCOVERY_SELECTOR = 'input,textarea,select,[contenteditable="true"],[role="combobox"],[role="radio"],[role="checkbox"],iframe,frame,style,link,form,[role="form"]';
function containsNode(container, node) { return container === node || container.contains?.(node) === true; }
function isUnrelatedSearch(node) {
  return Boolean(node.closest?.('nav,[role="navigation"],[role="search"]')) || node.type === 'search'
    || /搜索|检索|search|keyword/i.test([node.getAttribute?.('placeholder'), node.getAttribute?.('aria-label'), node.name].filter(Boolean).join(' '));
}
function potentialAnalysisControl(node) {
  return !PageDom.isExtensionNode(node) && !node.matches?.('style,link,iframe,frame,form,[role="form"]')
    && !isUnrelatedSearch(node)
    && !(node.tagName === 'INPUT' && ['hidden', 'file', 'submit', 'button', 'reset', 'password'].includes(node.type))
    && !['current-password', 'new-password', 'one-time-code', 'username'].includes(node.autocomplete);
}
function targetFitsAnalysisScope(target, scope) {
  const context = getFieldContainer(target.element) || target.element.parentElement?.parentElement;
  const visualSource = visualLabelSources.get(target.element);
  return scope && (!context || containsNode(scope, context))
    && (!target.recordContainer || containsNode(scope, target.recordContainer))
    && (!visualSource || containsNode(scope, visualSource))
    && String(target.element.getAttribute?.('aria-labelledby') || '').split(/\s+/).filter(Boolean)
      .every(id => PageDom.byId(target.element, id));
}
function analysisRegions(analysis) {
  const scopes = new Set(); const fallbackRoots = new Set();
  for (const { root } of pageScan.roots) {
    const candidates = [...new Set(Array.from(root.querySelectorAll(ANALYSIS_HEADING_SELECTOR))
      .filter(heading => knownSectionTitle(textOf(heading)) && !PageDom.isExtensionNode(heading)
        && !heading.closest?.('nav,footer,[role="navigation"]'))
      .map(heading => heading.parentElement)
      .filter(node => node && node !== root.body && node !== root.documentElement))];
    const controls = Array.from(root.querySelectorAll(ANALYSIS_DISCOVERY_SELECTOR))
      .filter(potentialAnalysisControl);
    const rootTargets = analysis.targets.filter(target => PageDom.rootOf(target.element) === root);
    if (!candidates.length && !controls.length && !rootTargets.length) continue;
    // 无明确分区、重叠分区或未归属控件（包括隐藏控件）仍采用原全根监听。
    if (!candidates.length || candidates.some((node, i) => candidates.some((other, j) => i !== j && containsNode(node, other)))
      || [...controls, ...rootTargets.map(target => target.element)].some(node => candidates.filter(scope => containsNode(scope, node)).length !== 1)
      || rootTargets.some(target => !targetFitsAnalysisScope(target, candidates.find(scope => containsNode(scope, target.element))))) {
      fallbackRoots.add(root);
    } else candidates.forEach(scope => scopes.add(scope));
  }
  return { scopes, fallbackRoots };
}
function mutationElement(record) { return record.target.nodeType === 3 ? record.target.parentElement : record.target; }
function extensionOnlyMutation(record) {
  if (PageDom.isExtensionNode(mutationElement(record))) return true;
  const nodes = [...(record.addedNodes || []), ...(record.removedNodes || [])];
  return record.type === 'childList' && nodes.length > 0 && nodes.every(node => PageDom.isExtensionNode(node));
}
function outlineOnlyMutation(record) {
  if (record.type !== 'attributes' || record.attributeName !== 'style') return false;
  const clean = value => String(value || '').replace(/(?:^|;)\s*outline(?:-[\w-]+)?\s*:[^;]*/gi, '').replace(/[;\s]+/g, '');
  return clean(record.oldValue) === clean(record.target.getAttribute('style'));
}
function analysisScopeForNode(watch, node) {
  return [...watch.scopes].find(scope => containsNode(scope, node));
}
function markAnalysisChange(watch, scope) {
  watch.dirty = true;
  if (scope && watch.scopes.has(scope) && scope.isConnected) watch.dirtyScopes.add(scope);
  else watch.fullDirty = true;
}
function classifyAnalysisMutations(watch, records) {
  for (const record of records) {
    if (extensionOnlyMutation(record) || outlineOnlyMutation(record)) continue;
    const node = mutationElement(record);
    const scope = analysisScopeForNode(watch, node);
    const changed = [...(record.addedNodes || []), ...(record.removedNodes || [])];
    const hasBoundary = item => item.matches?.(ANALYSIS_HEADING_SELECTOR + ',iframe,frame,style,link,form,[role="form"]')
      || item.shadowRoot || item.querySelector?.(ANALYSIS_HEADING_SELECTOR + ',iframe,frame,style,link,form,[role="form"]')
      || Array.from(item.querySelectorAll?.('*') || []).some(child => child.shadowRoot);
    if (watch.fallbackRoots.has(PageDom.rootOf(node)) || watch.ancestors.has(node)
      || watch.dependencies.has(node) || [...watch.dependencies].some(dep => containsNode(dep, node))
      || changed.some(item => [...watch.dependencies].some(dep => containsNode(item, dep)))
      || watch.headings.has(node) || node.matches?.(ANALYSIS_HEADING_SELECTOR + ',style,link') || node.closest?.(ANALYSIS_HEADING_SELECTOR + ',style')
      || record.type === 'attributes' && ['id', 'for'].includes(record.attributeName)
      || changed.some(hasBoundary)) {
      markAnalysisChange(watch); continue;
    }
    if (scope) { markAnalysisChange(watch, scope); continue; }
    // 外层发现哨兵只监听增删；无关导航更新不重建表单，但新增控件仍会被发现。
    if (record.type === 'childList' && (!node.closest?.('nav,footer,[role="navigation"]')
      || changed.some(item => item.matches?.(ANALYSIS_DISCOVERY_SELECTOR) || item.querySelector?.(ANALYSIS_DISCOVERY_SELECTOR)))) {
      markAnalysisChange(watch);
    }
  }
}
function stopAnalysisWatch() {
  analysisWatch?.observer.disconnect();
  for (const { root } of analysisWatch?.roots || []) root.removeEventListener?.("load", analysisWatch.onLoad, true);
  analysisWatch = null;
}
function watchAnalysis(analysis, previousWatch = null) {
  stopAnalysisWatch();
  if (typeof MutationObserver !== "function") return;
  const regions = previousWatch ? { scopes: new Set(previousWatch.scopes), fallbackRoots: new Set(previousWatch.fallbackRoots) } : analysisRegions(analysis);
  const watch = { analysis, dirty: false, fullDirty: false, dirtyScopes: new Set(), ...regions,
    ancestors: new Set(), dependencies: new Set(), headings: new Set(previousWatch?.headings || []),
    values: analysis.targets.map(target => targetCurrentValue(target)) };
  watch.observer = new MutationObserver(records => classifyAnalysisMutations(watch, records));
  watch.roots = pageScan.roots;
  watch.onLoad = () => markAnalysisChange(watch);
  watch.flush = () => classifyAnalysisMutations(watch, watch.observer.takeRecords());
  const observations = new Map();
  const observe = (node, options) => observations.set(node, { ...observations.get(node), ...options });
  const detailed = { subtree: true, childList: true, attributes: true, attributeOldValue: true, characterData: true };
  for (const scope of watch.scopes) {
    observe(scope, detailed);
    for (let node = scope.parentElement || PageDom.rootOf(scope).host || PageDom.viewOf(scope).frameElement;
      node; node = node.parentElement || PageDom.rootOf(node).host || PageDom.viewOf(node).frameElement) watch.ancestors.add(node);
  }
  for (const node of watch.ancestors) observe(node, { attributes: true, attributeOldValue: true });
  // 外部标签/ARIA引用、标题及样式仍是表单的依赖，不能按“无关区域”忽略。
  for (const candidate of visualLabelSnapshot) {
    if (!analysisScopeForNode(watch, candidate.element)) watch.dependencies.add(candidate.element);
  }
  for (const target of analysis.targets) {
    const ownScope = analysisScopeForNode(watch, target.element);
    for (const element of new Set([target.element, ...(target.elements || [])])) {
      for (const label of [...(element.labels || []), ...(fieldLabelSources.get(element) || [])]) {
        if (!ownScope || !containsNode(ownScope, label)) watch.dependencies.add(label);
      }
      for (const id of String(element.getAttribute?.('aria-labelledby') || '').split(/\s+/).filter(Boolean)) {
        const label = PageDom.byId(element, id);
        if (label && (!ownScope || !containsNode(ownScope, label))) watch.dependencies.add(label);
      }
    }
  }
  for (const { root } of pageScan.roots) {
    for (const node of previousWatch ? previousWatch.dependencies : root.querySelectorAll(ANALYSIS_HEADING_SELECTOR + ',style,link,iframe,frame')) {
      if (node.matches?.(ANALYSIS_HEADING_SELECTOR)) watch.headings.add(node);
      if (node.isConnected !== false && !PageDom.isExtensionNode(node) && !analysisScopeForNode(watch, node)) watch.dependencies.add(node);
    }
    observe(root, watch.fallbackRoots.has(root) ? detailed : { subtree: true, childList: true,
      attributes: true, attributeOldValue: true, attributeFilter: ['id', 'for'] });
    root.addEventListener?.("load", watch.onLoad, true);
  }
  for (const node of watch.dependencies) observe(node, detailed);
  for (const [node, options] of observations) watch.observer.observe(node, options);
  analysisWatch = watch;
}
function analysisIsCurrent() {
  const watch = analysisWatch;
  if (!watch || watch.analysis !== runtime.latestAnalysis) return false;
  watch.flush();
  for (const scope of watch.scopes) if (!scope.isConnected) markAnalysisChange(watch);
  watch.analysis.targets.forEach((target, index) => {
    if (!target.element.isConnected || !isVisible(target.element) || targetCurrentValue(target) !== watch.values[index]) {
      markAnalysisChange(watch, target.analysisScope);
    }
  });
  return !watch.dirty;
}
function acknowledgeVerifiedWrite(target) {
  const watch = analysisWatch;
  if (!watch || watch.analysis !== runtime.latestAnalysis) return;
  // 只接纳已经稳定验证的本次写入；结构变化和其他字段变化仍走保守重扫。
  watch.flush();
  if (watch.dirty) return;
  const index = watch.analysis.targets.findIndex(item => item.element === target.element);
  if (index < 0 || !watch.analysis.targets.every((item, i) =>
    item.element.isConnected && isVisible(item.element)
    && (i === index || targetCurrentValue(item) === watch.values[i]))) return;
  watch.values[index] = targetCurrentValue(watch.analysis.targets[index]);
}
const nodeIds = new WeakMap();
let nextNodeId = 0;
function nodeId(node) { if (!nodeIds.has(node)) nodeIds.set(node, ++nextNodeId); return nodeIds.get(node); }
function pageQueryAll(selector) { return PageDom.queryAll(selector, pageScan || PageDom.snapshot(document)); }
function pageRect(element) { return PageDom.rect(element); }
function rootContext(element) { return pageScan?.roots.find(item => item.root === PageDom.rootOf(element))?.path || "page"; }
function pageEvent(element, type, kind = "Event", init = {}) { return PageDom.event(element, type, kind, init); }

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
  delay: 100,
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
  usedEntryKeys: new Set(),
  completedEntries: new Set(),
  confirmedBindings: new WeakMap(),
  recordHistory: [],
  processedTasks: new Set(),
  fieldResults: new Map(),
  mappingRules: [],
  latestAnalysis: null,
  scanCount: 0,
  blockedFrames: 0,
  timing: emptyTiming()
};

const sleep = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));
function emptyTiming() {
  return { analysisCount: 0, fullAnalysisCount: 0, localAnalysisCount: 0, collectedTargets: 0,
    analysisMs: 0, scrollMs: 0, fillMs: 0, intervalMs: 0, queueMs: 0 };
}
function timingNow() { return globalThis.performance?.now?.() ?? Date.now(); }
async function measureStage(stage, action) {
  const timing = runtime.timing; const started = timingNow();
  try { return await action(); }
  finally { timing[stage] += Math.max(0, timingNow() - started); }
}

let operationSequence = 0;
function beginOperation() {
  stopAnalysisWatch();
  runtime.operation?.controller.abort();
  runtime.stopRequested = false;
  runtime.pauseRequested = false;
  runtime.failedFields = [];
  runtime.completedEntries = new Set();
  runtime.confirmedBindings = new WeakMap();
  runtime.recordHistory = [];
  runtime.processedTasks = new Set();
  runtime.fieldResults = new Map();
  runtime.scanCount = 0;
  runtime.timing = emptyTiming();
  runtime.operation = { id: ++operationSequence, controller: new AbortController(), automatic: true, pageScope: SiteMappings.executionScope(location.href) };
  return runtime.operation;
}

function operationFailure(error, operation) {
  if (operation !== runtime.operation) return { status: "stopped", operationId: operation.id };
  operation.dialogFlow = null;
  operation.dialogContext = null;
  runtime.status = "stopped";
  runtime.currentLabel = error.name === "AbortError" ? "已停止填写" : `填写准备失败：${error.message || "未知错误"}`;
  if (error.name !== "AbortError") runtime.failedFields.push(error.message || "填写准备失败");
  updateOverlay();
  return publicStatus();
}

function checkOperation(operation) {
  if (!operation) return;
  if (operation.sectionScope) validateSectionScope(operation.sectionScope);
  if (operation.dialogContext && !operation.dialogFlow?.awaitingClose
    && activeFormDialog() !== operation.dialogContext) {
    throw Object.assign(new Error("表单弹窗在填写完成前关闭或切换，已停止"), { code: "DIALOG_CHANGED" });
  }
  if (operation.pageScope && operation.pageScope !== SiteMappings.executionScope(location.href)) {
    operation.controller?.abort();
    throw Object.assign(new Error('页面已切换，填写已停止。请在当前页面重新开始。'), { code: 'PAGE_CHANGED' });
  }
  if (operation.controller?.signal.aborted || (runtime.stopRequested && (!operation.controller || operation.controller === runtime.operation?.controller))) {
    const error = new Error("填写已停止");
    error.name = "AbortError";
    throw error;
  }
}

async function checkpoint(operation) {
  checkOperation(operation);
  while (operation?.automatic && runtime.pauseRequested) {
    await sleep(60);
    checkOperation(operation);
  }
}

async function operationSleep(ms, operation) {
  // 短片段等待使停止/暂停在异步控件内部也能生效。
  for (let remaining = ms; remaining > 0; remaining -= 60) {
    await checkpoint(operation);
    await sleep(Math.min(60, remaining));
  }
  await checkpoint(operation);
}

async function beforeWrite(target, operation) {
  await checkpoint(operation);
  if (operation?.dialogContext && (activeFormDialog() !== operation.dialogContext || !operation.dialogContext.contains(target.element))) {
    throw new Error("表单弹窗已关闭或切换，已停止写入旧弹窗");
  }
  if (operation?.sectionScope && ![target.element, ...(target.elements || [])].every(element => sectionContains(operation.sectionScope, element))) throw new Error("控件已移出所选分区，已跳过");
  if (operation?.task && resolveCurrentTaskTarget(operation.task).element !== target.element) {
    throw new Error("控件在写入前再次重建，已跳过旧节点");
  }
  if (!target.element?.isConnected || !isVisible(target.element) || isControlDisabled(target.element)) {
    throw ControlAdapters.failure('CONTROL_UNAVAILABLE');
  }
  if (operation?.protectExisting && !operation.written && hasExistingValue(target)) {
    const error = new Error("保留网页已有内容");
    error.name = "ExistingValueError";
    throw error;
  }
  if (operation) operation.written = true;
}

// 半自动选择只保存在当前页面内；DOM节点不进入存储、消息或AI请求。
const SECTION_HEADING_SELECTOR = 'h1,h2,h3,h4,h5,h6,legend,[role="heading"],.section-title';
let selectedSectionScope = null;
// 连续分区操作共享已填写的记录序号；仅驻留当前页面，不写入存储或AI。
const sectionRecordSessions = new Map();
let sectionRecordPage = "";
function sectionRecordSelection(profile, scope, section, options) {
  if (!section.repeatable) return {};
  const entries = scopedEntries(profile, { sectionScope: scope, sectionId: section.id });
  const targets = scopedTargets(collectTargets(), { sectionScope: scope, sectionId: section.id });
  matchEntriesToTargets(entries, targets, 70);
  const records = globalThis.OfferFieldMatcher.formStructure(targets).flatMap(item => item.records);
  // 多条同时展开时继续按网页记录证据匹配，不能把整区压成一条。
  if (records.length !== 1 || targets.some(target => target.structure?.origin === "unresolved")) return {};
  const page = SiteMappings.executionScope(location.href);
  if (sectionRecordPage !== page) { sectionRecordSessions.clear(); sectionRecordPage = page; }
  const signature = JSON.stringify(buildProfileEntries(profile, RESUME_SCHEMA).map(entry => [entry.key, entry.value]));
  let session = sectionRecordSessions.get(section.id);
  if (!session || session.signature !== signature) {
    session = { signature, completed: new Set() };
    sectionRecordSessions.set(section.id, session);
  }
  // 部分字段失败时，同一表单仍可重试；关闭后打开下一条才推进这条已写入的资料。
  const pending = session.pending;
  if (pending && pending.scope.container !== scope.container
    && (!pending.scope.container.isConnected || !isVisible(pending.scope.container))) {
    pending.indexes.forEach(index => session.completed.add(index));
    session.pending = null;
  }
  let recordIndex = options.recordIndex;
  if (recordIndex === undefined && records[0].binding === "empty-order") {
    let indexes = [...new Set(entries.filter(entry => !entry.skipAutoFill).map(entry => Number(entry.key.split(".")[1])))];
    // 刷新/重新加载后也先排除网页已明确保存的同分区资料，不只依赖内存进度。
    const points = dialogEntryPoints(profile).filter(point => point.section.id === section.id
      && PageDom.rootOf(point.block) === scope.root);
    if (points.length === 1 && Array.from(points[0].block.querySelector('.hc-list-detail')?.children || [])
      .some(node => node.hasAttribute('ng-repeat'))) {
      const remaining = new Set(dialogRecordIndexes(profile, points[0]));
      if (!remaining.size) throw new Error("本分区已有记录已填完或无法确认对应资料；请检查网页已保存内容");
      indexes = indexes.filter(index => remaining.has(index));
    }
    recordIndex = indexes.find(index => !session.completed.has(index));
    if (recordIndex === undefined) throw new Error("本分区的简历记录已逐条填写完毕；如需重填，请手动选择第几条记录");
  } else if (recordIndex === undefined) {
    const bound = [...new Set(targets.filter(target => !target.repeatSkip).map(target => target.repeatItemIndex))];
    if (bound.length === 1 && Number.isInteger(bound[0])) recordIndex = bound[0];
  }
  return { recordIndex, sectionRecordSession: session };
}
function headingRank(heading) {
  return Number(heading.tagName?.match(/^H([1-6])$/)?.[1] || heading.getAttribute?.("aria-level") || 2);
}
function follows(node, anchor) {
  const position = anchor.compareDocumentPosition?.(node) || 0;
  return !(position & 1) && Boolean(position & 4);
}
function sectionHeadings(container) {
  return Array.from(container.querySelectorAll(SECTION_HEADING_SELECTOR + ',[class*="title"],[class*="header"]'))
    .filter(candidate => candidate.matches(SECTION_HEADING_SELECTOR) || (knownSectionTitle(textOf(candidate))
      && !candidate.querySelector(REVIEW_CONTROL_SELECTOR) && !candidate.closest('nav,[role="navigation"],a,button')));
}
function scopeBoundary(container, heading) {
  if (heading.matches?.(".hc-dialog-title") && formDialogForElement(heading) === container) return null;
  return sectionHeadings(container).find(candidate =>
    candidate !== heading && !heading.contains(candidate) && follows(candidate, heading)
    && headingRank(candidate) <= headingRank(heading)) || null;
}
function validateSectionScope(scope) {
  if (!scope?.heading.isConnected || !scope.container.isConnected || !isVisible(scope.heading)
    || PageDom.rootOf(scope.heading) !== scope.root || PageDom.rootOf(scope.container) !== scope.root
    || !scope.container.contains(scope.heading) || textOf(scope.heading) !== scope.title
    || scope.path.slice(0, -1).some((node, index) => node.parentElement !== scope.path[index + 1])
    || scope.pageScope !== SiteMappings.executionScope(location.href)
    || scope.container.parentElement !== scope.containerParent
    || scopeBoundary(scope.container, scope.heading) !== scope.boundary) {
    throw Object.assign(new Error("所选网页分区已变化，请展开当前编辑区并重新选择大标题"), { code: "SECTION_CHANGED" });
  }
}
function currentSectionScope(scope, section) {
  try { validateSectionScope(scope); return scope; }
  catch (error) {
    // 只在用户再次开始时恢复已关闭的整条经历弹窗；运行中仍严格验证旧范围。
    if (error.code !== "SECTION_CHANGED" || !section.repeatable || !scope.formDialog
      || scope.container !== scope.formDialog || scope.pageScope !== SiteMappings.executionScope(location.href)
      || scope.formDialog.isConnected && isVisible(scope.formDialog)) throw error;
    const dialogs = PageDom.queryAll(FORM_DIALOG_SELECTOR, PageDom.snapshot(document)).filter(isFormDialog);
    if (dialogs.length !== 1 || PageDom.rootOf(dialogs[0]) !== scope.root) throw error;
    const heading = dialogs[0].querySelector('.hc-dialog-title,.el-dialog__title,.ant-modal-title,.arco-modal-title,[role="heading"],h1,h2,h3');
    if (!heading || textOf(heading) !== scope.title || knownSectionTitle(textOf(heading)) !== section.title) throw error;
    selectSection(heading);
    // 同一用户选择的后续弹窗保留选择ID，浮窗无需再选一次标题。
    selectedSectionScope.id = scope.id;
    return selectedSectionScope;
  }
}
function sectionContains(scope, element) {
  return PageDom.rootOf(element) === scope.root && scope.container.contains(element)
    && !scope.heading.contains(element) && follows(element, scope.heading)
    && (!scope.boundary || follows(scope.boundary, element));
}
function selectSection(element) {
  if (["preparing", "prepared", "reviewing", "running", "paused"].includes(runtime.status)) throw new Error("请先停止当前填写，再选择分区");
  let heading = element?.closest?.(SECTION_HEADING_SELECTOR);
  // 非标准标题必须具有标题结构及已知分区语义，不能把普通字段标签当作大标题。
  if (!heading) {
    const candidate = element?.closest?.('[class*="title"],[class*="header"]');
    if (candidate && knownSectionTitle(textOf(candidate)) && !candidate.querySelector(REVIEW_CONTROL_SELECTOR)) heading = candidate;
  }
  const title = textOf(heading);
  if (!heading || PageDom.isExtensionNode(heading) || !isVisible(heading) || !title || title.length > 80
    || heading.closest('nav,[role="navigation"],a,button')) throw new Error("请选择编辑区域的大标题；普通字段、导航和按钮不能作为分区");
  const targets = collectTargets();
  let container = heading.matches?.(".hc-dialog-title") ? formDialogForElement(heading) : heading.parentElement;
  while (container && !container.matches('body,html') && !targets.some(target => container.contains(target.element) && follows(target.element, heading))) container = container.parentElement;
  if (!container || container.matches('body,html')) throw new Error("无法确认这个标题的填写边界，请先展开编辑区；也可使用手动填写");
  const path = [];
  for (let node = heading; node && node !== container; node = node.parentElement) path.push(node);
  path.push(container);
  const scope = { heading, container, root: PageDom.rootOf(heading), title, path, containerParent: container.parentElement,
    formDialog: formDialogForElement(heading),
    pageScope: SiteMappings.executionScope(location.href), boundary: scopeBoundary(container, heading), id: `section-pick:${nodeId(heading)}:${++operationSequence}` };
  validateSectionScope(scope);
  const controls = targets.filter(target => [target.element, ...(target.elements || [])].every(control => sectionContains(scope, control)));
  if (!controls.length) throw new Error("此分区目前没有可读取的输入框，请先打开编辑；未支持的组件可用手动填写");
  selectedSectionScope = scope;
  return { id: scope.id, title, controls: controls.length };
}
function scopedEntries(profile, options = {}) {
  const binding = options.dialogBinding;
  return buildProfileEntries(profile, RESUME_SCHEMA).filter(entry => (!binding || entry.sectionId === binding.sectionId && Number(entry.key.split(".")[1]) === binding.recordIndex) && (!options.sectionScope
    || (entry.sectionId === options.sectionId && (options.recordIndex === undefined
      || Number(entry.key.split(".")[1]) === options.recordIndex))));
}
function scopedMetadata(target, scope, section) {
  const metadata = { ...target.metadata, sectionContext: section.title };
  const sources = [...(fieldLabelSources.get(target.element) || [])];
  if (sources.some(node => textOf(node) && !sectionContains(scope, node))) metadata.label = "";
  const visual = visualLabelSources.get(target.element);
  if (visual && !sectionContains(scope, visual)) metadata.visualLabel = "";
  if (!target.element.getAttribute("aria-label")) {
    const ids = (target.element.getAttribute("aria-labelledby") || "").split(/\s+/).filter(Boolean);
    if (ids.some(id => { const node = PageDom.byId(target.element, id); return !node || !sectionContains(scope, node); })) metadata.ariaLabel = "";
  }
  const area = getFieldContainer(target.element) || target.element.parentElement?.parentElement;
  if (!area || !sectionContains(scope, area) || (scope.boundary && area.contains(scope.boundary))) metadata.nearbyText = "";
  return metadata;
}
function scopedTargets(targets, options) {
  const scope = options.sectionScope;
  if (!scope) {
    if (!options.dialogBinding) return targets;
    const { dialog, sectionId } = options.dialogBinding;
    return targets.filter(target => dialog.contains(target.element)).map(target => ({ ...target, aiSectionId: sectionId,
      metadata: { ...target.metadata, sectionContext: RESUME_SCHEMA.find(item => item.id === sectionId).title } }));
  }
  validateSectionScope(scope);
  const section = RESUME_SCHEMA.find(item => item.id === options.sectionId);
  const headings = sectionHeadings(scope.container);
  return targets.filter(target => [target.element, ...(target.elements || [])].every(element => sectionContains(scope, element)))
    .filter(target => {
      const nearest = headings.filter(heading => heading !== scope.heading && follows(target.element, heading)
        && sectionContains(scope, heading)).at(-1);
      const nestedKnown = knownSectionTitle(textOf(nearest));
      if (nestedKnown && nestedKnown !== section.title) return false;
      const known = knownSectionTitle(target.metadata.sectionContext);
      return !known || known === section.title || known === knownSectionTitle(scope.title);
    }).map(target => ({ ...target, metadata: scopedMetadata(target, scope, section),
      aiSectionId: section.id, sectionInstanceKey: scope.id, sectionStableKey: scope.id, analysisScope: scope.container }));
}
async function startSection(profile, options = {}) {
  let scope = selectedSectionScope;
  if (!scope || options.selectionId !== scope.id) throw new Error("请先选择当前网页大标题");
  const section = RESUME_SCHEMA.find(item => item.id === options.sectionId);
  if (!section) throw new Error("请选择有效的简历分区，自定义信息请使用手动填写");
  if (["preparing", "prepared", "reviewing", "running", "paused"].includes(runtime.status)) throw new Error("请先停止当前填写，再开始分区填写");
  scope = currentSectionScope(scope, section);
  const known = knownSectionTitle(scope.title);
  if (known && known !== section.title) throw new Error("网页大标题与所选简历分区含义冲突，请重新选择");
  if (options.recordIndex !== undefined && (!section.repeatable || !Number.isInteger(options.recordIndex) || options.recordIndex < 0)) throw new Error("请选择有效的简历记录");
  if (!scopedEntries(profile, { sectionScope: scope, sectionId: section.id, recordIndex: options.recordIndex }).some(entry => !entry.skipAutoFill)) throw new Error("所选简历分区或记录没有可自动填写的资料，请先编辑资料");
  const selection = sectionRecordSelection(profile, scope, section, options);
  const scoped = { ...selection, sectionScope: scope, sectionId: section.id, recordIndex: selection.recordIndex ?? options.recordIndex,
    delay: options.delay, overwrite: Boolean(options.overwrite), autoUpload: false };
  if (!scopedEntries(profile, scoped).some(entry => !entry.skipAutoFill)) throw new Error("所选简历分区或记录没有可自动填写的资料，请先编辑资料");
  // 每轮仅填写已打开的控件，不点新增、保存、下一步；适用于逐条保存的经历编辑器。
  return start(profile, scoped);
}

function isVisible(element) { return PageDom.visible(element); }


const FORM_DIALOG_SELECTOR = '.hc-dialog,[role="dialog"],dialog[open],.el-dialog,.ant-modal,.arco-modal';
function isFormDialog(node) {
  if (!node || !node.matches?.(FORM_DIALOG_SELECTOR) || !isVisible(node) || PageDom.isExtensionNode(node)) return false;
  if (node.querySelector('.selector-panel') && !node.querySelector('form,.hc-form')
    || node.matches('.hc-dialog') && !node.querySelector('.hc-form')) return false;
  return Boolean(node.querySelector('form,.hc-form,textarea,[contenteditable="true"]')
    || Array.from(node.querySelectorAll('input')).some(input => !['hidden','search','button','submit','password'].includes(input.type)));
}
function formDialogForElement(element) {
  for (let node = element?.parentElement; node; node = node.parentElement) {
    if (node.matches?.(FORM_DIALOG_SELECTOR) && isFormDialog(node)) return node;
  }
  return null;
}
function formDialogTitle(dialog) {
  return textOf(dialog?.querySelector('.hc-dialog-title,.el-dialog__title,.ant-modal-title,.arco-modal-title,[role="heading"],h1,h2,h3'));
}
function activeFormDialog() {
  const dialogs = PageDom.queryAll(FORM_DIALOG_SELECTOR, pageScan || PageDom.snapshot(document)).filter(isFormDialog);
  const outer = dialogs.filter(node => !dialogs.some(other => other !== node && other.contains(node)));
  return outer.sort((a, b) => {
    const z = node => Number(PageDom.viewOf(node).getComputedStyle(node).zIndex) || 0;
    return z(a) - z(b) || ((a.compareDocumentPosition?.(b) || 0) & 4 ? -1 : 1);
  }).at(-1) || null;
}
function dialogEntryPoints(profile) {
  const entries = buildProfileEntries(profile, RESUME_SCHEMA).filter(entry => !entry.skipAutoFill);
  const points = [];
  for (const block of PageDom.queryAll('.rec-single-content,.rec-multi-content', pageScan || PageDom.snapshot(document))) {
    if (!isVisible(block) || formDialogForElement(block)) continue;
    const title = textOf(block.querySelector('.rec-profile-block-title'));
    const section = RESUME_SCHEMA.find(item => item.title === knownSectionTitle(title));
    if (!section || !entries.some(entry => entry.sectionId === section.id)) continue;
    const controls = Array.from(block.querySelectorAll('.operate-bottom,.rec-profile-block-btn-pc'))
      .filter(node => isVisible(node) && !isControlDisabled(node) && /^(?:[\s\uE000-\uF8FF]*)(添加|新增|修改|编辑)/.test(textOf(node)));
    if (controls.length !== 1) continue;
    const rect = pageRect(block);
    points.push({ block, control: controls[0], section, title, top: rect.top, left: rect.left });
  }
  return points.sort((a, b) => a.top - b.top || a.left - b.left);
}
function dialogRecordIndexes(profile, point) {
  const entries = buildProfileEntries(profile, RESUME_SCHEMA).filter(entry => entry.sectionId === point.section.id && !entry.skipAutoFill);
  const indexes = [...new Set(entries.map(entry => Number(entry.key.split('.')[1])))];
  if (!point.section.repeatable) return indexes;
  const list = point.block.querySelector('.hc-list-detail');
  const rows = Array.from(list?.children || []).filter(node => node.hasAttribute('ng-repeat'));
  const found = new Set();
  for (const row of rows) {
    const text = normalizeText(textOf(row));
    const matches = indexes.filter(index => entries.some(entry => Number(entry.key.split('.')[1]) === index
      && ['schoolName','companyName','name','awardName','projectName'].includes(entry.fieldId)
      && normalizeText(entry.value).length > 1 && text.includes(normalizeText(entry.value))));
    // 无法确认既有记录时不猜测空缺条数，也不重复新增。
    if (matches.length !== 1 || found.has(matches[0])) return [];
    found.add(matches[0]);
  }
  return indexes.filter(index => !found.has(index));
}
async function waitForFormDialog(operation, timeout = 4000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    await checkpoint(operation);
    const dialog = activeFormDialog();
    if (dialog && formDialogTitle(dialog)) {
      await waitForPageToSettle(1400, 180, 300, operation);
      await checkpoint(operation);
      if (dialog.isConnected && isVisible(dialog) && activeFormDialog() === dialog) return dialog;
    }
    await operationSleep(100, operation);
  }
  throw new Error('点击后没有确认到表单弹窗，已停止；请手动展开当前编辑区');
}
async function waitForDialogClose(dialog, operation) {
  operation.dialogFlow.awaitingClose = true;
  runtime.status = runtime.pauseRequested ? 'paused' : 'running';
  runtime.currentLabel = `${operation.dialogFlow.title}填写完成：成功 ${runtime.filled}，跳过 ${runtime.skipped}。请检查并点击网页确定；关闭此弹窗后继续下一条。`;
  updateOverlay();
  while (dialog.isConnected && isVisible(dialog)) {
    await operationSleep(150, operation);
    const current = activeFormDialog();
    if (current && current !== dialog) throw new Error('另一个表单弹窗已打开，请关闭多余弹窗后重新开始');
  }
  await checkpoint(operation);
  operation.dialogFlow.awaitingClose = false;
  operation.dialogContext = null;
  await waitForPageToSettle(1000, 220, 300, operation);
  await checkpoint(operation);
}
async function runDialogSequence(profile, options, operation) {
  const attempted = new Set();
  const attemptedControls = new Set();
  let pending = null;
  try {
    while (true) {
      await checkpoint(operation);
      let dialog = activeFormDialog();
      if (!dialog) {
        const points = dialogEntryPoints(profile);
        pending = points.flatMap(point => dialogRecordIndexes(profile, point).map(recordIndex => ({ point, recordIndex })))
          .find(({ point, recordIndex }) => !attempted.has(`${point.section.id}:${recordIndex}`) && !attemptedControls.has(point.control));
        if (!pending) break;
        // 写入、保存、关闭均完成后才允许下一次打开动作。
        if (activeFormDialog()) continue;
        await clickLikeUser(pending.point.control, operation);
        dialog = await waitForFormDialog(operation);
        const actual = knownSectionTitle(formDialogTitle(dialog));
        if (actual !== pending.point.section.title) throw new Error('弹窗标题与所选分区不一致，已停止以避免跨分区填写');
      }
      const section = RESUME_SCHEMA.find(item => item.title === knownSectionTitle(formDialogTitle(dialog)));
      if (!section) throw new Error('无法确认当前表单弹窗对应的简历分区，请使用半自动或手动填写');
      // 用户已展开的非空记录先由已有值证据绑定；空记录取本轮尚未尝试的第一条。
      let recordIndex = pending?.recordIndex;
      if (recordIndex === undefined) {
        const analysis = analyze(profile, { ...options, aiMappings: [], aiSectionMappings: [] });
        const matched = [...new Set(analysis.matches.filter(match => match.entry.sectionId === section.id)
          .map(match => Number((match.sourceKey || match.entry.key).split('.')[1])))];
        if (matched.length > 1) throw new Error('当前弹窗的记录证据冲突，已停止以避免资料混用');
        recordIndex = matched[0] ?? 0;
      }
      const key = `${section.id}:${recordIndex}`;
      if (attempted.has(key)) throw new Error('同一条资料的弹窗再次打开，请检查并重新开始');
      attempted.add(key);
      if (pending && !section.repeatable) attemptedControls.add(pending.point.control);
      const binding = { dialog, sectionId: section.id, recordIndex };
      operation.dialogContext = dialog;
      operation.dialogFlow = { title: section.title + (section.repeatable ? ` · 第 ${recordIndex + 1} 条 · ` : ' · '), recordIndex, awaitingClose: false };
      runtime.recordHistory = [];
      runtime.confirmedBindings = new WeakMap();
      runtime.options = { ...options, autoUpload: false, dialogBinding: binding, aiMappings: [], aiSectionMappings: [] };
      if (options.useAiSemantics) {
        const { context } = buildAiContext(profile, runtime.options);
        if (context.fields.length && context.targets.length) {
          runtime.currentLabel = "正在识别当前弹窗的剩余字段…";
          updateOverlay();
          try {
            const result = await globalThis.OfferMessages.request("content", "OFFER_AI_MATCH", { context });
            await checkpoint(operation);
            if (result?.ok) {
              runtime.options.aiMappings = result.mappings || [];
              runtime.options.aiSectionMappings = result.sectionMappings || [];
            }
          } catch (error) {
            await checkpoint(operation);
            // 接口失败仍采用当前弹窗的规则结果；不复用其他弹窗的映射。
          }
        }
      }
      const analysis = analyze(profile, runtime.options);
      if (!analysis.entries.length) throw new Error('当前分区没有可自动填写的资料，请检查默认简历');
      configureSequentialRun(analysis, runtime.options);
      await runSequentially(operation);
      await checkpoint(operation);
      if (runtime.status === 'stopped') return;
      await waitForDialogClose(dialog, operation);
      pending = null;
    }
    runtime.options = { ...options, autoUpload: false };
    runtime.status = 'completed';
    runtime.currentLabel = '弹窗逐条填写已结束，请检查网页中实际保存的内容。';
    operation.dialogFlow = null;
    stopAnalysisWatch();
    updateOverlay();
  } catch (error) { operationFailure(error, operation); }
}

function textOf(element) {
  return String(element?.textContent ?? "").replace(/\s+/g, " ").trim();
}

function getFieldContainer(element) {
  const hcField = element.closest?.(".hc-form-field");
  if (hcField) return hcField;
  const phoenixField = element.closest?.(".form-item--phoenix");
  if (phoenixField) return phoenixField;
  return element.closest([
    ".el-form-item", ".ant-form-item", ".arco-form-item", ".semi-form-field",
    ".form-item", ".form-group", ".field", "[class*='form-item']", "[class*='formItem']",
    "[class*='FormItem']", "[class*='field']", "fieldset"
  ].join(","));
}

let fieldLabelSources = new WeakMap();
function getLabelText(element, container) {
  const sources = new Set(element.labels || []);
  fieldLabelSources.set(element, sources);
  const remember = node => { if (node) sources.add(node); return node; };
  const explicitNodes = Array.from(element.labels ?? []).filter(label => textOf(label));
  const explicit = explicitNodes.map(textOf);
  if (explicit.length) return explicit.join(" ");
  if (element.id) {
    try {
      const label = remember(PageDom.rootOf(element).querySelector(`label[for="${CSS.escape(element.id)}"]`));
      if (label) return textOf(label);
    } catch {}
  }
  const wrapping = remember(element.closest("label"));
  if (wrapping) return textOf(wrapping);
  const labelSelector = "label, legend, .el-form-item__label, .ant-form-item-label, .arco-form-item-label, [class*='form-label'], [class*='FormLabel']";
  const label = remember(container?.querySelector(labelSelector));
  if (label && textOf(label)) return textOf(label);
  let node = element.parentElement;
  for (let depth = 0; node && depth < 4; depth += 1, node = node.parentElement) {
    const nearbyLabel = remember(node.querySelector?.(labelSelector));
    const value = textOf(nearbyLabel);
    if (value && value.length <= 80) return value;
  }
  const siblingText = textOf(remember(element.parentElement?.previousElementSibling));
  return siblingText.length <= 80 ? siblingText : "";
}

function getAriaLabel(element) {
  const direct = element.getAttribute("aria-label");
  if (direct) return direct;
  const labelledBy = element.getAttribute("aria-labelledby");
  if (!labelledBy) return "";
  return labelledBy.split(/\s+/).map((id) => textOf(PageDom.byId(element, id))).filter(Boolean).join(" ");
}

function sectionAliases(section) {
  const aliases = {
    englishAbility: ["语言能力", "英语能力"],
    basicInfo: ["基本信息", "个人信息", "联系方式", "联系信息"],
    selfIntroduction: ["自我介绍", "自我评价", "个人介绍"],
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
  const dialog = formDialogForElement(element);
  if (dialog) return knownSectionTitle(formDialogTitle(dialog)) || formDialogTitle(dialog);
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
  const headings = Array.from(PageDom.rootOf(element).querySelectorAll("h1,h2,h3,h4,legend"));
  const elementTop = pageRect(element).top + window.scrollY;
  let nearest = "";
  for (const heading of headings) {
    if (!isVisible(heading)) continue;
    const top = pageRect(heading).top + window.scrollY;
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
  const proxy = proxyChoiceControl(element);
  if (proxy?.kind === 'radio') return Boolean(proxy.input.value && proxy.input.value === element.getAttribute('value'));
  return Boolean(element.checked || element.getAttribute("aria-checked") === "true" || radioSurface(element).getAttribute("aria-checked") === "true" || element.matches?.('.phoenix-radio--checked'));
}

// 旧式组件可用隐藏输入保存选项编码；只接受唯一局部输入和完整选项结构。
function proxyChoiceControl(element) {
  for (let root = element, depth = 0; root && depth < 3; root = root.parentElement, depth++) {
    const identity = String(root.className || '');
    const kind = /radio/i.test(identity) ? 'radio' : /select|dropdown/i.test(identity) ? 'combobox' : '';
    if (!kind || root.matches?.('input,select,textarea,[role="combobox"],[role="radio"]')) continue;
    const options = Array.from(root.querySelectorAll(kind === 'radio' ? 'label' : 'li'))
      .filter(node => node.hasAttribute('value'));
    if (options.length < 2 || options.some(node => !textOf(node))) continue;
    const inputs = Array.from(root.parentElement?.querySelectorAll('input') || []);
    if (inputs.length !== 1) continue;
    const input = inputs[0];
    if (input.type === 'password' || !(input.type === 'hidden' || input.style?.display === 'none')) continue;
    if (root.querySelector('select,textarea,[role="combobox"],[role="radio"]')) continue;
    const codes = options.map(node => node.getAttribute('value')).filter(Boolean);
    if (new Set(codes).size !== codes.length) continue;
    if (kind === 'radio') return { root, input, options, kind };
    const triggers = Array.from(root.children || []).filter(node =>
      /btn|button|trigger|toggle/i.test(String(node.className || '')) && !options.some(option => node.contains(option)));
    const panel = options[0].parentElement;
    if (triggers.length === 1 && panel && options.every(option => option.parentElement === panel)) {
      return { root, input, options, kind, trigger: triggers[0], panel };
    }
  }
  return null;
}

function cleanVisualLabel(value) {
  return String(value ?? "")
    .replace(/^[\s*＊•·]+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function collectVisualLabelCandidates(queryAll = pageQueryAll) {
  const candidates = [];
  const seen = new Set();
  for (const element of queryAll("label,legend,span,p,td,th,div")) {
    if (!isVisible(element) || element.closest("#offer-sequential-autofill-overlay")) continue;
    if (element.closest('nav,footer,[role="navigation"]')) continue;
    if (element.querySelector("input,textarea,select,[contenteditable='true'],[role='combobox']")) continue;
    const text = cleanVisualLabel(textOf(element));
    if (!text || text.length > 32 || /^(请选择|请输入|上传|取消|保存|确定|下一步|上一步)$/.test(text)) continue;
    const rect = pageRect(element);
    const key = `${text}|${Math.round(rect.left)}|${Math.round(rect.top)}|${Math.round(rect.width)}|${Math.round(rect.height)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    candidates.push({ element, text, rect });
  }
  return candidates;
}

let visualLabelSources = new WeakMap();
function findVisualLabel(element, candidates) {
  visualLabelSources.delete(element);
  const target = pageRect(element);
  const targetCenterY = target.top + target.height / 2;
  const targetCenterX = target.left + target.width / 2;
  let best;
  for (const candidate of candidates) {
    if (PageDom.rootOf(candidate.element) !== PageDom.rootOf(element)) continue;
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

    if (score > (best?.score ?? -Infinity)) best = { text: candidate.text, element: candidate.element, score };
  }
  if (best?.score > 300) visualLabelSources.set(element, best.element);
  return best?.score > 300 ? best.text : "";
}

function currentValueForElement(element, controlType, elements = []) {
  if (controlType === "radio") {
    const checked = elements.find((radio) => radioIsChecked(radio));
    return checked ? optionText(checked) : "";
  }
  if (controlType === "combobox") return comboboxSelectedText(element);
  if (controlType === "select") return textOf(element.selectedOptions?.[0]) || String(element.value ?? "").trim();
  if (controlType === "checkbox-group") return elements.filter(radioIsChecked).map(optionText).join(",");
  if (controlType === "checkbox") return radioIsChecked(element) ? "是" : "";
  if (controlType === "contenteditable") return textOf(element);
  return String(element.value ?? "").trim();
}

function targetCurrentValue(target) {
  return currentValueForElement(target.element, target.kind, target.elements);
}

function dateRangeLabel(element, label) {
  const range = element.closest(".ant-picker-range,.el-range-editor,.ant-calendar-range-picker,[data-date-range]");
  if (!range) return label;
  const inputs = Array.from(range.querySelectorAll("input")).filter(input => input.type !== "hidden");
  if (inputs.length !== 2 || !inputs.includes(element)) return label;
  return `${label || "起止日期"} ${inputs.indexOf(element) === 0 ? "开始日期" : "结束日期"}`;
}

function metadataFor(element, controlType, container = getFieldContainer(element), visualCandidates = [], elements = []) {
  const nearbyText = textOf(container ?? element.parentElement?.parentElement).slice(0, 220);
  return {
    label: dateRangeLabel(element, getLabelText(element, container)),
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
    rootContext: rootContext(element),
    multiple: Boolean(element.multiple || element.getAttribute("aria-multiselectable") === "true"),
    inputType: element.getAttribute("type") || ""
  };
}

function repeatGroupKeyForElement(element, physicalOnly = false) {
  const dialog = formDialogForElement(element);
  if (dialog) return dialog;
  const phoenixRecord = element.closest?.('.form');
  if (phoenixRecord?.parentElement?.matches('.ux-standard-form') && phoenixRecord.querySelector('.form-part-body')
    && phoenixRecord.querySelectorAll('.form-item').length > 1) return phoenixRecord;
  // 显式索引属于网页记录身份，不直接当成本地资料序号。
  const indexedName = String(element?.getAttribute?.('name') || '').match(/^(.+?)(?:\[(\d+)\]|\.(\d+)\.)(?:\.?[a-zA-Z_]|\[)/);
  if (indexedName && !physicalOnly) return `${rootContext(element)}:name:${indexedName[1]}:${indexedName[2] ?? indexedName[3]}`;
  const fieldOnlyPattern = /(?:^|[-_])(form[-_]?item|field)(?:[-_]|$)/i;
  const recordPattern = /(?:^|[-_])(item|entry|record|card)(?:[-_]|$)|(?:experience|education|project|internship|work|resume)[-_]?(?:item|entry|record|row|card)/i;
  const sectionPattern = /(?:^|[-_])(section|panel|block|container|list)(?:[-_]|$)|(?:experience|education|project|internship|work|resume)[-_]?(?:section|panel|block|list)/i;
  const indexedControl = element?.hasAttribute?.("data-index") || element?.hasAttribute?.("data-item-index")
    ? element
    : element?.querySelector?.("[data-index], [data-item-index]");
  const itemIndex = indexedControl?.getAttribute?.("data-index") ?? indexedControl?.getAttribute?.("data-item-index");
  if (!physicalOnly && itemIndex !== null && itemIndex !== undefined && itemIndex !== "") {
    const sectionId = indexedControl?.getAttribute?.("data-section") || "unknown";
    return `${rootContext(element)}:data-repeat:${sectionId}:${itemIndex}`;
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
  for (let node = element?.parentElement; node && node.parentElement; node = node.parentElement) {
    if (node.matches?.("form,main,[role='main']")) break;
    const controls = Array.from(node.querySelectorAll?.(REVIEW_CONTROL_SELECTOR) || []);
    if (controls.length < 2) continue;
    const structure = candidate => Array.from(candidate.querySelectorAll?.(REVIEW_CONTROL_SELECTOR) || [])
      .map(control => `${control.tagName}:${control.type || ""}:${getLabelText(control, getFieldContainer(control))}`).join("|");
    const shape = structure(node);
    if (Array.from(node.parentElement.children || []).some(sibling => sibling !== node && sibling.tagName === node.tagName && structure(sibling) === shape)) return node;
  }
  return null;
}

function collectTargets(scopes = null) {
  if (!scopes) pageScan = PageDom.snapshot(document);
  if (!scopes) scannedFormDialog = activeFormDialog();
  const dialog = scannedFormDialog;
  const rawQueryAll = scopes ? selector => PageDom.queryAll(selector, { roots: scopes.map(root => ({ root })) }) : pageQueryAll;
  const queryAll = selector => rawQueryAll(selector).filter(node => !dialog || dialog.contains(node));
  const targets = [];
  const localCandidates = collectVisualLabelCandidates(queryAll);
  const visualCandidates = scopes ? [...visualLabelSnapshot.filter(candidate => candidate.element.isConnected
    && !scopes.some(scope => containsNode(scope, candidate.element))).map(candidate => ({ ...candidate, rect: pageRect(candidate.element) })), ...localCandidates]
    .sort((a, b) => {
      const order = a.element.compareDocumentPosition?.(b.element) || 0;
      return order & 4 ? -1 : order & 2 ? 1 : 0;
    }) : localCandidates;
  visualLabelSnapshot = visualCandidates;
  const radioGroups = new Map();
  const checkboxGroups = new Map();
  const groupedCheckboxes = new Set();
  for (const checkbox of queryAll('input[type="checkbox"],[role="checkbox"]')) {
    const surface = checkbox.closest("label,[role='checkbox']") || checkbox;
    if (!isVisible(surface) || (checkbox.getAttribute("role") === "checkbox" && checkbox.querySelector('input[type="checkbox"]'))) continue;
    const container = checkbox.closest("[role='group'],fieldset,.ant-checkbox-group,.el-checkbox-group") || getFieldContainer(checkbox);
    if (!container && !checkbox.name) continue;
    const key = `${rootContext(checkbox)}:${nodeId(container || PageDom.rootOf(checkbox))}:${checkbox.name || "group"}`;
    if (!checkboxGroups.has(key)) checkboxGroups.set(key, { element: surface, elements: [], container });
    checkboxGroups.get(key).elements.push(checkbox);
  }
  for (const group of checkboxGroups.values()) {
    if (group.elements.length < 2) continue;
    group.elements.forEach(element => groupedCheckboxes.add(element));
    const rect = pageRect(group.element);
    const metadata = metadataFor(group.element, "checkbox-group", group.container, visualCandidates, group.elements);
    const question = group.container?.querySelector(":scope > legend,:scope > label,:scope > .el-form-item__label,:scope > .ant-form-item-label");
    if (question && !question.querySelector("input,[role='checkbox']")) metadata.label = textOf(question);
    targets.push({ ...group, kind: "checkbox-group", metadata, repeatGroupKey: repeatGroupKeyForElement(group.element), top: rect.top + window.scrollY, left: rect.left + window.scrollX });
  }

  for (const radio of queryAll('input[type="radio"]')) {
    const surface = radioSurface(radio);
    if (!isVisible(radio) && !isVisible(surface)) continue;
    const container = getFieldContainer(radio);
    const key = `${rootContext(radio)}:${nodeId(container || radio.form || PageDom.rootOf(radio))}:${radio.name || nodeId(radio)}`;
    if (!radioGroups.has(key)) radioGroups.set(key, { element: surface, elements: [], container });
    radioGroups.get(key).elements.push(radio);
  }

  for (const radio of queryAll('[role="radio"]')) {
    if (!isVisible(radio) || radio.querySelector('input[type="radio"]')) continue;
    const container = getFieldContainer(radio);
    const group = radio.closest('[role="radiogroup"]') || container || radio.parentElement;
    const key = `${rootContext(radio)}:${nodeId(group || radio)}:${radio.getAttribute("name") || radio.getAttribute("aria-labelledby") || "radio"}`;
    if (!radioGroups.has(key)) radioGroups.set(key, { element: radio, elements: [], container });
    radioGroups.get(key).elements.push(radio);
  }

  for (const group of radioGroups.values()) {
    const rect = pageRect(group.element);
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

  for (const container of queryAll('.phoenix-radio-group')) {
    const elements = Array.from(container.querySelectorAll('.phoenix-radio')).filter(isVisible);
    if (elements.length < 2 || container.querySelector('input,[role="radio"]')) continue;
    const element = elements[0]; const rect = pageRect(element);
    targets.push({ element, elements, container, kind: 'radio',
      metadata: metadataFor(element, 'radio', getFieldContainer(element), visualCandidates, elements),
      repeatGroupKey: repeatGroupKeyForElement(element), top: rect.top + window.scrollY, left: rect.left + window.scrollX });
  }

  for (const element of queryAll('hc-super-selector,hc-selector')) {
    if (!isVisible(element) || element.querySelector('input:not([type="hidden"]),select,[role="combobox"]')) continue;
    const rect = pageRect(element);
    targets.push({ element, elements: [element], kind: 'combobox', metadata: metadataFor(element, 'combobox', getFieldContainer(element), visualCandidates),
      repeatGroupKey: repeatGroupKeyForElement(element), top: rect.top + window.scrollY, left: rect.left + window.scrollX });
  }
  const proxyRoots = new Set();
  for (const candidate of queryAll('[class*="select"],[class*="dropdown"],[class*="radio"]')) {
    const proxy = proxyChoiceControl(candidate);
    if (!proxy || proxyRoots.has(proxy.root) || !isVisible(proxy.root)) continue;
    if (proxy.kind === 'radio' && !proxy.options.every(isVisible)) continue;
    proxyRoots.add(proxy.root);
    const element = proxy.root; const rect = pageRect(element);
    const metadata = metadataFor(element, proxy.kind, getFieldContainer(element), visualCandidates,
      proxy.kind === 'radio' ? proxy.options : []);
    // 选项文字不是字段标题，字段由组旁的视觉标签提供。
    if (proxy.kind === 'radio') metadata.label = '';
    metadata.name = proxy.input.name || proxy.input.getAttribute('name') || '';
    targets.push({ element, elements: proxy.kind === 'radio' ? proxy.options : [element], kind: proxy.kind,
      metadata, repeatGroupKey: repeatGroupKeyForElement(element), top: rect.top + window.scrollY, left: rect.left + window.scrollX });
  }

  const selector = [
    'input:not([type="hidden"]):not([type="file"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="radio"]):not([type="password"])',
    "textarea", "select", '[contenteditable="true"]', '[role="combobox"]', '[role="checkbox"]'
  ].join(",");

  const seen = new Set();
  for (const element of queryAll(selector)) {
    if (seen.has(element) || groupedCheckboxes.has(element) || !isVisible(element)) continue;
    if (element.getAttribute("role") === "checkbox" && element.querySelector('input[type="checkbox"]')) continue;
    if (isUnrelatedSearch(element) || element.closest('.constant-main-selector-container,.area-selector-container,.phoenix-selectList,.phoenix-calendar')) continue;
    if (["current-password", "new-password", "one-time-code", "username"].includes(element.autocomplete)) continue;
    const owningCombobox = element.closest('[role="combobox"]');
    if (owningCombobox && owningCombobox !== element) continue;
    seen.add(element);
    const tag = element.tagName.toLowerCase();
    const kind = (element.type === "checkbox" || element.getAttribute("role") === "checkbox") ? "checkbox" : tag === "select" ? "select" : element.getAttribute("role") === "combobox" ? "combobox" : tag === "textarea" ? "textarea" : element.isContentEditable ? "contenteditable" : "input";
    const rect = pageRect(element);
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

  for (const target of targets) {
    target.rootIdentity = `root:${nodeId(PageDom.rootOf(target.element))}`;
    target.recordContainer = repeatGroupKeyForElement(target.element, true);
    if (dialog) {
      target.sectionInstanceKey = `dialog:${nodeId(dialog)}`;
      target.sectionStableKey = target.sectionInstanceKey;
      target.analysisScope = dialog;
      continue;
    }
    // 同一文档中标题相同的两个独立区域仍是两个 Section 实例。
    for (let node = target.element.parentElement; node && node !== document.body; node = node.parentElement) {
      const heading = node.querySelector?.(':scope > h1,:scope > h2,:scope > h3,:scope > h4,:scope > legend,:scope > .section-title');
      if (heading && knownSectionTitle(textOf(heading))) {
        target.sectionInstanceKey = `section:${nodeId(node)}`;
        target.sectionStableKey = node.getAttribute?.("data-section-id") || node.id || "";
        target.analysisScope = node;
        break;
      }
    }
  }
  const occurrences = new Map();
  for (const target of targets) {
    const base = `${rootContext(target.element)}|${SiteMappings.signature(target.metadata)}`;
    const index = occurrences.get(base) || 0;
    occurrences.set(base, index + 1);
    target.key = `${base}|${index}`;
  }
  runtime.timing.collectedTargets += targets.length;
  return targets.sort(compareTargetPosition);
}

function compareTargetPosition(a, b) {
  const visual = Math.abs(a.top - b.top) > 4 ? a.top - b.top : a.left - b.left;
  if (visual) return visual;
  if (PageDom.rootOf(a.element) === PageDom.rootOf(b.element)) {
    const order = a.element.compareDocumentPosition?.(b.element) || 0;
    return order & 4 ? -1 : order & 2 ? 1 : 0;
  }
  return pageScan.roots.findIndex(item => item.root === PageDom.rootOf(a.element))
    - pageScan.roots.findIndex(item => item.root === PageDom.rootOf(b.element));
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

function findRepeatableAddControl(section, aiSectionMappings = []) {
  if (activeFormDialog()) return null;
  const targets = (runtime.latestAnalysis?.targets || []).filter(target => sectionMatchesTarget(section, target));
  const scopes = new Set(targets.map(target => `${target.metadata.rootContext}|${target.sectionInstanceKey || ""}`));
  if (scopes.size > 1) return null;
  const inScope = element => {
    if (!targets.length) return true;
    if (rootContext(element) !== (targets[0].metadata.rootContext || "page")) return false;
    const key = targets[0].sectionInstanceKey;
    if (!key) return true;
    for (let node = element.parentElement; node; node = node.parentElement) {
      if (`section:${nodeId(node)}` === key) return true;
    }
    return false;
  };
  const candidates = Array.from(pageQueryAll("button,a,[role='button'],[tabindex],div,span,p"))
    .filter((element) => isVisible(element) && inScope(element) && addControlMatchesSection(element, section, aiSectionMappings))
    .map((element) => element.closest("button,a,[role='button'],[tabindex]") || element);
  const unique = [...new Set(candidates)].filter(element => !isControlDisabled(element))
    .filter(element => !candidates.some(other => other !== element && element.contains(other)));
  // 同名分区/iframe 中有多个新增入口时，不按文字长度猜一个。
  return unique.length === 1 ? unique[0] : null;
}

async function clickRepeatableAddControl(section, aiSectionMappings = [], operation) {
  await checkpoint(operation);
  const control = findRepeatableAddControl(section, aiSectionMappings);
  if (!control) return false;
  control.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
  const oldOutline = control.style.outline;
  const oldOffset = control.style.outlineOffset;
  control.style.outline = "3px solid #e6a23c";
  control.style.outlineOffset = "3px";
  try {
    await clickLikeUser(control, operation);
    await operationSleep(260, operation);
  } finally {
    control.style.outline = oldOutline;
    control.style.outlineOffset = oldOffset;
  }
  return true;
}

function hasExistingValue(target) {
  if (target.kind === "radio") return target.elements.some(radioIsChecked);
  const element = target.element;
  if (target.kind === "checkbox-group") return target.elements.some(radioIsChecked);
  if (target.kind === "checkbox") return radioIsChecked(element);
  if (target.kind === "contenteditable") return textOf(element) !== "";
  if (isCustomMultiple(target)) return selectedMultipleValues(target).length > 0 || String(element.value ?? "").trim() !== "";
  if (target.kind === "combobox" || comboboxSurface(element) !== element) {
    return comboboxSelectedText(element) !== "" || String(element.value ?? "").trim() !== "";
  }
  const value = String(element.value ?? "").trim();
  return value !== "";
}

function isControlDisabled(element) {
  if (!element?.isConnected) return true;
  if (element.disabled || element.getAttribute("aria-disabled") === "true") return true;
  const disabledHost = element.closest("[aria-disabled='true'],.is-disabled,.disabled,[class*='--disabled'],[class*='_disabled'],[class*='-disabled']");
  return Boolean(disabledHost);
}

async function waitForControlEnabled(element, timeout = 2600, operation) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    await checkpoint(operation);
    if (element?.isConnected && isVisible(element) && !isControlDisabled(element)) return true;
    await operationSleep(90, operation);
  }
  return Boolean(element?.isConnected && isVisible(element) && !isControlDisabled(element));
}

function setNativeValue(element, value, operation) {
  checkOperation(operation);
  const view = PageDom.viewOf(element);
  const prototype = element.tagName === "TEXTAREA"
    ? (view.HTMLTextAreaElement || HTMLTextAreaElement).prototype
    : element.tagName === "SELECT"
      ? (view.HTMLSelectElement || HTMLSelectElement).prototype
      : (view.HTMLInputElement || HTMLInputElement).prototype;
  const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
  if (setter) setter.call(element, value);
  else element.value = value;
}

function dispatchValueEvents(element, operation) {
  checkOperation(operation);
  element.dispatchEvent(pageEvent(element, "input"));
  checkOperation(operation);
  element.dispatchEvent(pageEvent(element, "change"));
  checkOperation(operation);
  element.dispatchEvent(pageEvent(element, "blur"));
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
  const candidates = Array.from(pageQueryAll('input[type="file"]'))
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

async function uploadAttachment(kindOrAttachment, attachmentOrUsedInputs, maybeUsedInputs, operation) {
  await checkpoint(operation);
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
    const Transfer = PageDom.viewOf(input).DataTransfer || DataTransfer;
    const transfer = new Transfer();
    transfer.items.add(file);
    await checkpoint(operation);
    input.files = transfer.files;
    input.dispatchEvent(pageEvent(input, "input"));
    checkOperation(operation);
    input.dispatchEvent(pageEvent(input, "change"));
    await operationSleep(180, operation);
    const accepted = input.files?.length > 0 && input.files[0].name === file.name;
    if (!accepted) return { ok: false, message: `网页没有确认接受“${file.name}”` };
    usedInputs.add(input);
    return { ok: true, name: file.name };
  } catch (error) {
    if (error.name === "AbortError") throw error;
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

async function clickLikeUser(element, operation) {
  await checkpoint(operation);
  try { element.focus?.({ preventScroll: true }); } catch {}
  checkOperation(operation);
  element.dispatchEvent(pageEvent(element, "pointerdown", "PointerEvent", { cancelable: true, button: 0, pointerId: 1, pointerType: "mouse", isPrimary: true }));
  checkOperation(operation);
  element.dispatchEvent(pageEvent(element, "mousedown", "MouseEvent", { cancelable: true }));
  checkOperation(operation);
  element.dispatchEvent(pageEvent(element, "pointerup", "PointerEvent", { cancelable: true, button: 0, pointerId: 1, pointerType: "mouse", isPrimary: true }));
  checkOperation(operation);
  element.dispatchEvent(pageEvent(element, "mouseup", "MouseEvent", { cancelable: true }));
  checkOperation(operation);
  if (typeof element.click === "function") element.click();
  else element.dispatchEvent(pageEvent(element, "click", "MouseEvent", { cancelable: true, button: 0 }));
}

function comboboxSurface(element) {
  const hc = element.closest?.("hc-super-selector,hc-selector");
  if (hc) return hc;
  const proxy = proxyChoiceControl(element);
  if (proxy?.kind === 'combobox') return proxy.root;
  const component = element.closest(".phoenix-select,.ant-select,.ant-cascader,.el-select,.el-cascader,.ivu-select,.ivu-cascader,.arco-select,.semi-select,.semi-cascader,.t-select,.vxe-select");
  if (component) return component;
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
  const proxy = proxyChoiceControl(element);
  if (proxy?.kind === 'combobox') {
    const selected = proxy.options.filter(option => option.getAttribute('value') && option.getAttribute('value') === proxy.input.value);
    return selected.length === 1 && valueMatches(textOf(selected[0]), textOf(proxy.trigger)) ? textOf(selected[0]) : '';
  }
  const surface = comboboxSurface(element);
  if (surface.matches('hc-super-selector,hc-selector')) {
    const label = surface.querySelector('.component-input-inner');
    return label && !label.matches('.placeholder') ? textOf(label) : '';
  }
  const selected = Array.from(surface.querySelectorAll?.([
    ".ant-select-selection-selected-value", ".ant-cascader-picker-label",
    ".ant-select-selection-item", "[class*='selection-item']",
    "[class*='selected-value']",
    ".semi-select-selection-text", ".semi-cascader-selection",
    ".phoenix-select__tipEle",
    "[aria-selected='true']"
  ].join(",")) || []).find((candidate) => {
    const className = typeof candidate.className === "string" ? candidate.className : "";
    return !/\bsemi-select-selection-(?:placeholder|text-inactive)\b/.test(className)
      && String(candidate.value ?? textOf(candidate)).trim();
  });
  const selectedValue = String(selected?.value ?? textOf(selected)).trim();
  const ariaValue = element.getAttribute("aria-valuetext") || surface.getAttribute("aria-valuetext") || "";
  if (selectedValue || ariaValue) return selectedValue || ariaValue;
  // 可编辑输入框的 value 可能只是搜索词，不能证明已经选中。
  return !surface.matches?.(".phoenix-select") && element.readOnly ? String(element.value ?? "").trim() : "";
}

const CUSTOM_OPTION_ROOT_SELECTOR = [
  ".selector-item",
  '[role="option"]',
  ".el-select-dropdown__item", ".el-cascader-node",
  ".ant-select-item-option", ".ant-select-dropdown-menu-item", ".ant-cascader-menu-item",
  ".ivu-select-item", ".ivu-cascader-menu-item", ".semi-cascader-option",
  ".arco-select-option", ".semi-select-option", ".t-select-option", ".vxe-select-option"
].join(",");
const CUSTOM_OPTION_SELECTOR = [
  CUSTOM_OPTION_ROOT_SELECTOR,
  "[class*='select-dropdown'] li", "[class*='SelectDropdown'] li",
  "[class*='dropdown-menu'] li", "[class*='DropdownMenu'] li",
  "[class*='cascader'] li", "[class*='Cascader'] li",
  "[class*='option-item']", "[class*='OptionItem']",
  "[class*='select-option']", "[class*='SelectOption']"
].join(",");

const CUSTOM_POPUP_SELECTOR = [
  ".selector-panel",
  '[role="listbox"]', ".ant-select-dropdown", ".ant-cascader-menus", ".ant-cascader-dropdown",
  ".el-select-dropdown", ".el-cascader__dropdown", ".el-cascader-panel", ".ivu-select-dropdown",
  ".arco-select-popup", ".semi-select-option-list", ".semi-cascader-popover", ".t-select__dropdown", ".vxe-select--panel"
].join(",");
const CASCADER_COLUMN_SELECTOR = ".ant-cascader-menu,.el-cascader-menu,.ivu-cascader-menu,.semi-cascader-option-list,[role='group']";

function popupRoots(doc) {
  const panels = Array.from(doc.querySelectorAll(CUSTOM_POPUP_SELECTOR)).filter(isVisible);
  return panels.filter((panel) => !panels.some((other) => other !== panel && other.contains(panel)));
}

function createOptionScope(element) {
  const doc = PageDom.rootOf(element);
  return { element, doc, before: new Set(popupRoots(doc)), excludedColumns: new Set() };
}

function optionScopeRoots(scope) {
  const proxy = proxyChoiceControl(scope.element);
  if (proxy?.kind === 'combobox') return isVisible(proxy.panel) ? [proxy.panel] : [];
  const surface = comboboxSurface(scope.element);
  const owners = [scope.element, surface, ...Array.from(surface.querySelectorAll('[aria-controls],[aria-owns]'))];
  const ids = [...new Set(owners.flatMap((owner) =>
    `${owner.getAttribute("aria-controls") || ""} ${owner.getAttribute("aria-owns") || ""}`.trim().split(/\s+/).filter(Boolean)
  ))];
  if (ids.length) {
    return [...new Set(ids.map((id) => {
      const linked = PageDom.byId(scope.element, id);
      return linked?.parentElement?.closest(CUSTOM_POPUP_SELECTOR) || linked;
    }).filter((panel) => panel && isVisible(panel)))];
  }
  const local = Array.from(surface.querySelectorAll(CUSTOM_POPUP_SELECTOR)).filter(isVisible);
  if (local.length) return local.filter((panel) => !local.some((other) => other !== panel && other.contains(panel)));
  const opened = popupRoots(scope.doc).filter((panel) => !scope.before.has(panel));
  // 无关联信息时，只接受本次操作唯一新出现的面板。
  return opened.length === 1 ? opened : [];
}

function visibleCustomOptions(scope) {
  const proxy = proxyChoiceControl(scope.element);
  if (proxy?.kind === 'combobox') return proxy.options.filter(option => isVisible(option) && !isControlDisabled(option));
  const roots = optionScopeRoots(scope);
  const raw = roots.flatMap(root => Array.from(root.querySelectorAll(CUSTOM_OPTION_SELECTOR)));
  // 宽泛 class 子串也会命中 Semi 的 option-text、option-list 等节点。
  // 按所属真实选项归一化，不按文字去重，保留独立同名选项的歧义。
  const normalized = raw.map(node => {
    const option = node.closest(CUSTOM_OPTION_ROOT_SELECTOR);
    if (option && roots.some(root => root !== option && root.contains(option))) return option;
    if (node.querySelector(CUSTOM_OPTION_ROOT_SELECTOR)) return null;
    return node;
  }).filter(Boolean);
  return [...new Set(normalized)].filter((option) => {
    if (!isVisible(option) || isControlDisabled(option)) return false;
    const column = option.closest(CASCADER_COLUMN_SELECTOR);
    if (scope.excludedColumns.has(column)) return false;
    // 重绘后的旧列也必须排除，不能依赖旧 DOM 身份。
    if (scope.regionDepth != null) {
      const columns = [...new Set(roots.flatMap(root => Array.from(root.querySelectorAll(CASCADER_COLUMN_SELECTOR))))].filter(isVisible);
      if (columns.length && column !== columns[scope.regionDepth]) return false;
    }
    const value = textOf(option);
    return value && value.length <= 100;
  });
}

async function waitForCustomOption(value, scope, timeout = 2200, operation) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    await checkpoint(operation);
    const busy = optionScopeRoots(scope).some(root => root.getAttribute('aria-busy') === 'true');
    const candidates = busy ? [] : visibleCustomOptions(scope).filter((option) => optionMatches(option, value));
    if (candidates.length === 1) return candidates[0];
    await operationSleep(90, operation);
  }
  return null;
}

function radioMatchesValue(radio, value) {
  return valueMatches(value, radio.value, radio.getAttribute("aria-label"),
    ...Array.from(radio.labels ?? []).map(textOf), textOf(radioSurface(radio)));
}

async function fillRadio(target, value, operation) {
  const candidates = target.elements.filter((radio) => !isControlDisabled(radio) && radioMatchesValue(radio, value));
  if (candidates.length !== 1) return false;
  const chosen = candidates[0];
  await beforeWrite(target, operation);
  await clickLikeUser(radioSurface(chosen), operation);
  await operationSleep(100, operation);
  if (!radioIsChecked(chosen)) await clickLikeUser(chosen, operation);
  checkOperation(operation);
  chosen.dispatchEvent(pageEvent(chosen, "change"));
  return waitForValueReflection(target, value, 1200, operation);
}

function comparableDate(value, monthOnly = false) {
  const match = String(value ?? "").trim().replace(/T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/, "").match(/^(\d{4})[-/年.](\d{1,2})(?:[-/月.](\d{1,2})日?)?月?$/);
  if (!match) return "";
  const [, year, month, day] = match;
  if (Number(month) < 1 || Number(month) > 12) return "";
  const prefix = `${year}-${month.padStart(2, "0")}`;
  if (monthOnly) return prefix;
  if (!day || !parseDateValue(`${prefix}-${day.padStart(2, "0")}`)) return "";
  return `${prefix}-${day.padStart(2, "0")}`;
}

function targetReflectsValue(target, value) {
  const element = target.element;
  if (!element?.isConnected || element.getAttribute("aria-invalid") === "true" || element.validity?.valid === false) return false;
  if (getFieldContainer(element)?.getAttribute("aria-invalid") === "true" || element.closest?.(".phoenix-select--error")) return false;
  if (target.kind === "radio") {
    return target.elements.some((radio) => radioIsChecked(radio) && radioMatchesValue(radio, value));
  }
  if (target.kind === "checkbox-group") {
    const checked = target.elements.filter(radioIsChecked);
    return Boolean(target.expectedValues) && ControlAdapters.sameSet(checked, target.expectedValues, radioMatchesValue);
  }
  if (target.kind === "checkbox") return radioIsChecked(element) === ["是", "true", "yes", "1", "接受", "同意"].includes(String(value).trim().toLowerCase());
  if (target.kind === "select") {
    const selected = Array.from(element.selectedOptions || []);
    if (element.multiple) return Boolean(target.expectedValues) && ControlAdapters.sameSet(selected, target.expectedValues, optionMatches);
    return optionMatches(selected[0], value);
  }
  if (target.expectedMultipleValues) return ControlAdapters.sameSet(selectedMultipleValues(target), target.expectedMultipleValues, valueMatches);
  const actual = element.closest?.('.phoenix-select') ? comboboxSelectedText(element) : target.kind === "contenteditable" ? element.textContent : element.value;
  if (target.expectedFieldType === "date" || ["date", "month"].includes(element.type)) {
    const monthOnly = element.type === "month" || target.dateGranularity === "month";
    if (target.dateGranularity === "year") return /^\d{4}年?$/.test(String(actual).trim()) && String(actual).slice(0, 4) === String(value).slice(0, 4);
    const expected = comparableDate(value, monthOnly);
    return Boolean(expected) && comparableDate(actual, monthOnly) === expected;
  }
  if (target.kind === "combobox" || target.verifyAsCombobox) {
    const selected = comboboxSelectedText(element);
    if (target.expectedRegionParts) {
      const actualParts = splitRegionValue(selected);
      const fullPath = actualParts.length === target.expectedRegionParts.length
        && target.expectedRegionParts.every((part, index) => valueMatches(part, actualParts[index]));
      return fullPath || (actualParts.length === 1 && valueMatches(actualParts[0], target.expectedRegionParts.at(-1))
        && target.regionPathConfirmed?.() === true);
    }
    return valueMatches(value, selected);
  }
  // 普通输入和长文本必须完整相等，保留标点、大小写和正文空白。
  return String(actual ?? "").replace(/\r\n/g, "\n") === String(value ?? "").replace(/\r\n/g, "\n");
}

async function waitForValueReflection(target, value, timeout = 1200, operation) {
  const deadline = Date.now() + timeout;
  let stableSince = null;
  while (Date.now() < deadline) {
    await checkpoint(operation);
    if (targetReflectsValue(target, value)) {
      if (stableSince === null) stableSince = Date.now();
      if (Date.now() - stableSince >= 160) return true;
    } else stableSince = null;
    await operationSleep(80, operation);
  }
  return stableSince !== null && Date.now() - stableSince >= 160 && targetReflectsValue(target, value);
}

function selectSearchInput(target, scope) {
  const surface = comboboxSurface(target.element);
  const inputs = [target.element, ...Array.from(surface.querySelectorAll('input')),
    ...optionScopeRoots(scope).flatMap(root => Array.from(root.querySelectorAll('input')))];
  const candidates = [...new Set(inputs)].filter(node => node.matches('input') && !node.readOnly
    && !isControlDisabled(node) && isVisible(node) && ['text', 'search', ''].includes(node.type || ''));
  return candidates.length === 1 ? candidates[0] : null;
}

function optionFailure(scope, value) {
  const roots = optionScopeRoots(scope);
  if (!roots.length) return 'POPUP_NOT_FOUND';
  const options = visibleCustomOptions(scope);
  if (roots.some(root => root.getAttribute('aria-busy') === 'true') || !options.length) return 'OPTIONS_NOT_LOADED';
  return options.filter(option => optionMatches(option, value)).length > 1 ? 'OPTION_AMBIGUOUS' : 'OPTION_NOT_FOUND';
}

const selectDrivers = ControlAdapters.createSelectDrivers({
  semi: target => Boolean(target.element.closest('.semi-select')),
  searchable: (target, scope) => Boolean(selectSearchInput(target, scope)),
  open: async (target, scope, operation) => {
    const wasWritten = operation?.written;
    await beforeWrite(target, operation);
    if (operation) operation.written = wasWritten;
    const surface = comboboxSurface(target.element);
    if (surface.matches("hc-super-selector,hc-selector") && popupRoots(scope.doc).some(panel => panel.matches('.selector-panel'))) {
      throw Object.assign(new Error('当前选择面板尚未关闭，已停止以避免叠开弹层'), { code: 'CHOICE_PANEL_OPEN' });
    }
    const proxy = proxyChoiceControl(target.element);
    if (proxy?.kind === 'combobox') {
      if (!isVisible(proxy.panel)) await clickLikeUser(proxy.trigger, operation);
      return;
    }
    if (target.element.getAttribute('aria-expanded') !== 'true' && surface.getAttribute('aria-expanded') !== 'true') {
      const trigger = surface.matches("hc-super-selector,hc-selector")
        ? surface.querySelector(".component-container") || surface : surface;
      await clickLikeUser(trigger, operation);
    }
  },
  locatePopup: async (scope, operation) => {
    const deadline = Date.now() + 1800;
    while (Date.now() < deadline) {
      await checkpoint(operation);
      if (optionScopeRoots(scope).length) return true;
      await operationSleep(90, operation);
    }
    return false;
  },
  waitOptions: waitForCustomOption,
  search: async (target, scope, value, operation) => {
    const input = selectSearchInput(target, scope);
    if (!input) return null;
    await beforeWrite(target, operation);
    const previous = input.value;
    setNativeValue(input, value, operation);
    checkOperation(operation);
    input.dispatchEvent(pageEvent(input, 'input'));
    return { input, previous, query: String(value) };
  },
  scroll: async (scope, operation) => {
    // 仅滚动所属弹层内唯一可滚动列表；不滚动整页或猜测多个滚动容器。
    const candidates = [...new Set(optionScopeRoots(scope).flatMap(root => [root, ...Array.from(root.querySelectorAll('*'))]))]
      .filter(node => isVisible(node) && node.clientHeight > 0 && node.scrollHeight > node.clientHeight
        && /auto|scroll/.test((node.ownerDocument?.defaultView || window).getComputedStyle(node).overflowY || ''));
    if (candidates.length !== 1) return false;
    const node = candidates[0];
    await checkpoint(operation);
    const before = node.scrollTop;
    node.scrollTop = Math.min(node.scrollHeight - node.clientHeight, before + Math.max(1, node.clientHeight * 0.8));
    if (node.scrollTop === before) return false;
    node.dispatchEvent(pageEvent(node, 'scroll'));
    await operationSleep(160, operation);
    return true;
  },
  select: async (option, target, operation) => {
    await beforeWrite(target, operation);
    if (!option.isConnected || !isVisible(option) || isControlDisabled(option)) return false;
    option.scrollIntoView?.({ block: 'nearest' });
    await clickLikeUser(option, operation);
    return true;
  },
  verify: (target, value, operation) => waitForValueReflection({ ...target, verifyAsCombobox: true }, value, 1200, operation),
  retrySemi: async (scope, value, target, operation) => {
    const option = await waitForCustomOption(value, scope, 240, operation);
    const text = option?.querySelector('.semi-select-option-text');
    if (!text || !isVisible(text) || !text.isConnected) return false;
    await beforeWrite(target, operation);
    await clickLikeUser(text, operation);
    return true;
  }
});

async function closeHcChoicePanel(scope, operation) {
  const panels = optionScopeRoots(scope).filter(panel => panel.matches('.selector-panel'));
  if (!panels.length) return;
  if (panels.length !== 1) throw Object.assign(new Error('选择面板无法唯一确认，已停止'), { code: 'POPUP_NOT_CLOSED' });
  const dialog = panels[0].closest('.hc-dialog');
  const mask = dialog && !dialog.querySelector('.hc-form') ? dialog.querySelector('.mask_close') : null;
  if (!mask || !isVisible(mask)) throw Object.assign(new Error('选择面板没有可确认的关闭入口，已停止'), { code: 'POPUP_NOT_CLOSED' });
  // 只关闭本次操作拥有的选择面板，不操作表单的取消、确定或关闭按钮。
  await clickLikeUser(mask, operation);
  const deadline = Date.now() + 1000;
  while (panels[0].isConnected && isVisible(panels[0]) && Date.now() < deadline) await operationSleep(60, operation);
  if (panels[0].isConnected && isVisible(panels[0])) throw Object.assign(new Error('选择面板未关闭，已停止后续填写'), { code: 'POPUP_NOT_CLOSED' });
}

async function fillCustomCombobox(target, value, operation) {
  const scope = createOptionScope(target.element);
  let driver = selectDrivers.find(item => item.detect(target, scope));
  let searchState = null;
  let success = false;
  let opened = false;
  delete target.fillFailure;
  const fail = code => { target.fillFailure = ControlAdapters.failure(code, driver.id); return false; };
  try {
    await driver.open(target, scope, operation);
    opened = true;
    if (!await driver.locatePopup(scope, operation)) return fail('POPUP_NOT_FOUND');
    // 部分组件的搜索框只在弹层展开后出现。
    driver = selectDrivers.find(item => item.detect(target, scope));
    let chosen = await driver.waitOptions(value, scope, 1200, operation);
    if (!chosen && optionFailure(scope, value) === 'OPTION_AMBIGUOUS') return fail('OPTION_AMBIGUOUS');
    if (!chosen) {
      searchState = await driver.search(target, scope, value, operation);
      if (searchState) chosen = await driver.waitOptions(value, scope, 2200, operation);
    }
    for (let page = 0; !chosen && page < 8; page++) {
      if (optionFailure(scope, value) === 'OPTION_AMBIGUOUS') return fail('OPTION_AMBIGUOUS');
      if (!await driver.scroll(scope, operation)) break;
      chosen = await driver.waitOptions(value, scope, 500, operation);
    }
    if (!chosen) return fail(optionFailure(scope, value));
    // 搜索或虚拟列表可能重建节点，点击前重新确认当前唯一候选。
    chosen = await driver.waitOptions(value, scope, 240, operation);
    if (!chosen) return fail(optionFailure(scope, value));
    if (!await driver.select(chosen, target, operation)) return fail('CONTROL_UNAVAILABLE');
    success = await driver.verify(target, value, operation);
    if (!success && await driver.retry(scope, value, target, operation)) success = await driver.verify(target, value, operation);
    return success || fail('CLICK_NOT_EFFECTIVE');
  } finally {
    // 取消后不再产生任何页面操作；正常失败仅恢复仍由本次搜索写入的值。
    if (opened && !operation?.controller?.signal.aborted && !runtime.stopRequested) {
      await checkpoint(operation);
      if (!success && searchState && searchState.input.isConnected && searchState.input.value === searchState.query) {
        setNativeValue(searchState.input, searchState.previous, operation);
        checkOperation(operation);
        searchState.input.dispatchEvent(pageEvent(searchState.input, 'input'));
      }
      checkOperation(operation);
      const surface = comboboxSurface(target.element);
      if (surface.matches("hc-super-selector,hc-selector")) await closeHcChoicePanel(scope, operation);
      else if (!success && surface.isConnected) surface.dispatchEvent(pageEvent(surface, 'keydown', 'KeyboardEvent', { key: 'Escape' }));
    }
  }
}

async function fillCustomRegionCombobox(target, entry, operation) {
  // HC平面选择器没有级联路径证据，必须选完整值，不能先写一个省份。
  if (comboboxSurface(target.element).matches("hc-super-selector,hc-selector")) return fillCustomCombobox(target, entry.regionValue || entry.value, operation);
  const parts = entry.regionParts?.length ? entry.regionParts : splitRegionValue(entry.value);
  if (parts.length <= 1) return fillCustomCombobox(target, parts[0] || entry.value, operation);
  const scope = createOptionScope(target.element);
  const driver = selectDrivers.at(-1);
  const fail = code => { target.fillFailure = ControlAdapters.failure(code, 'region-cascader'); return false; };
  await driver.open(target, scope, operation);
  if (!await driver.locatePopup(scope, operation)) return fail('POPUP_NOT_FOUND');
  const selectedPath = [];
  for (let depth = 0; depth < parts.length; depth++) {
    scope.regionDepth = depth;
    const chosen = await waitForCustomOption(parts[depth], scope, 2200, operation);
    if (!chosen) return fail(optionFailure(scope, parts[depth]));
    await beforeWrite(target, operation);
    if (!chosen.isConnected || !isVisible(chosen) || isControlDisabled(chosen)) return fail('CONTROL_UNAVAILABLE');
    chosen.scrollIntoView?.({ block: "nearest" });
    await clickLikeUser(chosen, operation);
    selectedPath.push(chosen);
    await operationSleep(120, operation);
  }
  // 仅显示末级时，还必须存在每层选中标记，点击过不能作为证据。
  const regionPathConfirmed = () => selectedPath.length === parts.length && selectedPath.every((node, index) =>
    node.isConnected && optionMatches(node, parts[index]) && (node.getAttribute('aria-selected') === 'true'
      || node.matches('.ant-cascader-menu-item-active,.el-cascader-node.is-active,.semi-cascader-option-selected')));
  return await waitForValueReflection({ ...target, verifyAsCombobox: true, expectedRegionParts: parts, regionPathConfirmed }, entry.value, 1400, operation)
    || fail('VERIFY_FAILED');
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
    '.phoenix-select',
    ".ant-calendar-picker", ".ant-picker", ".el-date-editor", ".semi-datepicker",
    "[class*='date-picker']", "[class*='DatePicker']", "[class*='datepicker']"
  ].join(","));
}

const CALENDAR_SELECTOR = ".phoenix-date-picker,.semi-datepicker-dropdown,.ant-calendar,.ant-picker-panel-container,.ant-picker-panel,.el-picker-panel,[class*='date-picker-panel'],[class*='DatePickerPanel']";
function calendarRoots(root) {
  const nodes = Array.from(root.querySelectorAll(CALENDAR_SELECTOR)).filter(isVisible);
  return nodes.filter(node => !nodes.some(other => other !== node && other.contains(node)));
}
function createCalendarScope(element) {
  const root = PageDom.rootOf(element);
  return { element, root, before: new Set(calendarRoots(root)) };
}
function visibleCalendar(scope) {
  if (!scope) {
    const nodes = Array.from(pageQueryAll(CALENDAR_SELECTOR)).filter(isVisible);
    return nodes.length === 1 ? nodes[0] : null;
  }
  const panels = calendarRoots(scope.root);
  const surface = customDatePickerSurface(scope.element);
  const ids = [scope.element, surface].filter(Boolean).flatMap(element =>
    [element.getAttribute("aria-controls"), element.getAttribute("aria-owns")].filter(Boolean).join(" ").split(/\s+/));
  const linked = ids.map(id => PageDom.byId(scope.element, id)).filter(Boolean);
  const owned = panels.filter(panel => linked.some(node => node === panel || node.contains(panel) || panel.contains(node)) || surface?.contains(panel));
  if (owned.length === 1) return owned[0];
  if (owned.length > 1) return null;
  const fresh = panels.filter(panel => !scope.before.has(panel));
  return fresh.length === 1 ? fresh[0] : null;
}

async function waitForVisibleCalendar(timeout = 1600, operation, scope) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    await checkpoint(operation);
    const calendar = visibleCalendar(scope);
    if (calendar) return calendar;
    await operationSleep(70, operation);
  }
  return visibleCalendar(scope);
}

function calendarHeaderNumber(calendar, selectors) {
  const text = textOf(calendar.querySelector(selectors));
  const match = text.match(/\d{1,4}/);
  return match ? Number(match[0]) : NaN;
}

function calendarButton(calendar, selectors) {
  return calendar.querySelector(selectors);
}

async function navigateCalendar(calendar, wanted, operation, scope) {
  let openedYear = false;
  for (let attempts = 0; attempts < 160; attempts += 1) {
    await checkpoint(operation);
    calendar = visibleCalendar(scope) || (calendar.isConnected ? calendar : null);
    if (!calendar) return null;
    const yearCell = findCalendarPeriod(calendar, wanted, 'year');
    if (yearCell) {
      await clickLikeUser(yearCell, operation);
      await operationSleep(100, operation);
      continue;
    }
    const year = calendarHeaderNumber(calendar, ".phoenix-calendar-year-select,.ant-calendar-year-select,.ant-picker-year-btn,.el-date-picker__header-label:first-of-type,.ant-picker-decade-btn,.ant-calendar-year-panel-decade-select");
    if (!Number.isFinite(year)) return null;
    if (year !== wanted.year) {
      const header = calendar.querySelector('.ant-picker-year-btn,.ant-calendar-year-select,.el-date-picker__header-label:first-of-type');
      if (!openedYear && header && typeof header.click === 'function' && isVisible(header) && !isControlDisabled(header)) {
        openedYear = true;
        await clickLikeUser(header, operation);
        await operationSleep(100, operation);
        continue;
      }
      const selector = year < wanted.year
        ? ".phoenix-calendar-next-year-btn,.ant-calendar-next-year-btn,.ant-calendar-year-panel-next-decade-btn,.ant-picker-header-super-next-btn,.el-date-picker__next-btn.d-arrow-right"
        : ".phoenix-calendar-prev-year-btn,.ant-calendar-prev-year-btn,.ant-calendar-year-panel-prev-decade-btn,.ant-picker-header-super-prev-btn,.el-date-picker__prev-btn.d-arrow-left";
      const button = calendarButton(calendar, selector);
      if (!button) return null;
      await clickLikeUser(button, operation);
      await operationSleep(80, operation);
      continue;
    }

    const monthCell = findCalendarPeriod(calendar, wanted, 'month');
    if (monthCell) {
      await clickLikeUser(monthCell, operation);
      await operationSleep(100, operation);
      continue;
    }
    const month = calendarHeaderNumber(calendar, ".phoenix-calendar-month-select,.ant-calendar-month-select,.ant-picker-month-btn,.el-date-picker__header-label:nth-of-type(2)");
    if (!Number.isFinite(month)) return null;
    if (month === wanted.month) return calendar;
    const selector = month < wanted.month
      ? ".phoenix-calendar-next-month-btn,.ant-calendar-next-month-btn,.ant-picker-header-next-btn,.el-date-picker__next-btn.arrow-right"
      : ".phoenix-calendar-prev-month-btn,.ant-calendar-prev-month-btn,.ant-picker-header-prev-btn,.el-date-picker__prev-btn.arrow-left";
    const button = calendarButton(calendar, selector);
    if (!button) return null;
    await clickLikeUser(button, operation);
    await operationSleep(80, operation);
  }
  return null;
}

function findCalendarDay(calendar, wanted) {
  const chineseTitle = `${wanted.year}年${wanted.month}月${wanted.day}日`;
  const isoTitle = `${wanted.year}-${String(wanted.month).padStart(2, "0")}-${String(wanted.day).padStart(2, "0")}`;
  const cells = Array.from(calendar.querySelectorAll(".phoenix-calendar-cell,.ant-calendar-cell,.ant-picker-cell,.el-date-table td,.semi-datepicker-day,[role='gridcell']"))
    .filter(cell => isVisible(cell) && !isControlDisabled(cell) && !cell.querySelector('[aria-disabled="true"]')
      && !/disabled|prev-month|next-month|last-month|adjacent/.test(String(cell.className)));
  const exact = cells.filter(cell => {
    const title = cell.getAttribute("title") || cell.getAttribute("aria-label") || cell.getAttribute("data-value") || "";
    return title === chineseTitle || comparableDate(title) === isoTitle;
  });
  if (exact.length) return exact.length === 1 ? exact[0] : null;
  const days = cells.filter(cell => {
    const classes = String(cell.className);
    const title = cell.getAttribute('title') || cell.getAttribute('aria-label') || cell.getAttribute('data-value') || '';
    if (parseDateValue(title)) return false;
    const current = cell.matches('.phoenix-calendar-cell,.ant-picker-cell-in-view,.ant-calendar-cell,.el-date-table td,.semi-datepicker-day');
    return current && !/ant-calendar-last-month|ant-calendar-next-month/.test(classes)
      && Number(textOf(cell)) === wanted.day;
  });
  return days.length === 1 ? days[0] : null;
}

function dateGranularity(target) {
  const element = target.element;
  const hint = [element.getAttribute("data-picker"), dateFormatHint(element)].filter(Boolean).join(" ");
  if (element.type === "month" || /(?:^|\s)month(?:$|\s)|yyyy[-/]MM(?![-/]dd)|选择月份|年月/i.test(hint)) return "month";
  if (/(?:^|\s)year(?:$|\s)|^yyyy$|选择年份/i.test(hint)) return "year";
  return "day";
}

function dateFormatHint(element) {
  const direct = element.getAttribute('data-format') || element.getAttribute('placeholder');
  if (direct) return direct;
  // 只读取关联触发器的声明式格式，不执行内联脚本或读取组件私有状态。
  const hints = Array.from(element.parentElement?.querySelectorAll('[onclick]') || []).flatMap(node => {
    const declaration = node.getAttribute('onclick') || '';
    const selector = declaration.match(/\belem\s*:\s*(['"])(.*?)\1/);
    const format = declaration.match(/\bformat\s*:\s*(['"])(.*?)\1/);
    return element.id && selector?.[2] === `#${element.id}` && format ? [format[2]] : [];
  });
  return new Set(hints).size === 1 ? hints[0] : '';
}

function formattedDateInput(target, value) {
  const element = target.element;
  if (['date', 'month', 'datetime-local'].includes(element.type)) return element.type === 'month' ? comparableDate(value, true) : value;
  const granularity = dateGranularity(target);
  const format = dateFormatHint(element);
  let result = comparableDate(value, granularity === 'month');
  if (granularity === 'year') return String(value).slice(0, 4);
  if (/yyyy\/mm/i.test(format)) result = result.replaceAll('-', '/');
  else if (/yyyy\.mm/i.test(format)) result = result.replaceAll('-', '.');
  else if (/yyyy年mm/i.test(format)) {
    const parts = result.split('-').map(Number);
    result = `${parts[0]}年${parts[1]}月${parts.length === 3 ? `${parts[2]}日` : ''}`;
  }
  return result || value;
}
function findCalendarPeriod(calendar, wanted, granularity) {
  const selector = granularity === "year" ? ".ant-picker-year-panel td,.ant-calendar-year-panel-cell,.el-year-table td" : ".ant-picker-month-panel td,.ant-calendar-month-panel-cell,.el-month-table td";
  const cells = Array.from(calendar.querySelectorAll(selector)).filter(cell => isVisible(cell) && !isControlDisabled(cell) && !/disabled/.test(String(cell.className)));
  const matches = cells.filter(cell => {
    const title = cell.getAttribute("title") || cell.getAttribute("data-value") || textOf(cell);
    if (granularity === "year") return Number(String(title).replace(/年$/, "")) === wanted.year;
    const namedMonth = ["一月", "二月", "三月", "四月", "五月", "六月", "七月", "八月", "九月", "十月", "十一月", "十二月"].indexOf(String(title).trim()) + 1;
    if (namedMonth) return namedMonth === wanted.month;
    const parsed = String(title).match(/^(?:(\d{4})[-年/])?(\d{1,2})(?:月)?$/);
    return parsed && (!parsed[1] || Number(parsed[1]) === wanted.year) && Number(parsed[2]) === wanted.month;
  });
  return matches.length === 1 ? matches[0] : null;
}
async function fillCustomDatePicker(target, value, operation) {
  const wanted = parseDateValue(value);
  const surface = customDatePickerSurface(target.element);
  if (!wanted || !surface) return false;
  const granularity = dateGranularity(target);
  const verificationTarget = { ...target, expectedFieldType: 'date', dateGranularity: granularity };
  const scope = createCalendarScope(target.element);
  if (!target.element.readOnly && !surface.matches('.phoenix-select')) {
    await beforeWrite(target, operation);
    const inputValue = formattedDateInput(target, value);
    setNativeValue(target.element, inputValue, operation);
    dispatchValueEvents(target.element, operation);
    if (await waitForValueReflection(verificationTarget, value, 700, operation)) return true;
  }
  await beforeWrite(target, operation);
  if (!visibleCalendar(scope)) await clickLikeUser(target.element, operation);
  let calendar = await waitForVisibleCalendar(900, operation, scope);
  if (!calendar) {
    await clickLikeUser(surface, operation);
    calendar = await waitForVisibleCalendar(1600, operation, scope);
  }
  if (!calendar) return false;
  if (surface.matches('.phoenix-select') && calendar.querySelector('.phoenix-calendar-month-calendar')) {
    verificationTarget.dateGranularity = 'month';
    return fillPhoenixMonth(target, value, wanted, calendar, scope, operation);
  }
  let cell;
  if (granularity === "day") {
    calendar = await navigateCalendar(calendar, wanted, operation, scope);
    if (!calendar) return false;
    cell = findCalendarDay(calendar, wanted);
  } else {
    for (let attempt = 0; attempt < 160; attempt++) {
      await checkpoint(operation);
      calendar = visibleCalendar(scope);
      if (!calendar) return false;
      cell = findCalendarPeriod(calendar, wanted, granularity);
      const displayedYear = calendarHeaderNumber(calendar, ".ant-picker-year-btn,.ant-calendar-year-select,.el-date-picker__header-label,.ant-picker-decade-btn,.ant-calendar-year-panel-decade-select");
      if (cell && (granularity === "year" || displayedYear === wanted.year)) break;
      if (!Number.isFinite(displayedYear)) return false;
      const selector = displayedYear < wanted.year
        ? ".ant-picker-header-super-next-btn,.ant-calendar-next-year-btn,.ant-calendar-year-panel-next-decade-btn,.el-date-picker__next-btn"
        : ".ant-picker-header-super-prev-btn,.ant-calendar-prev-year-btn,.ant-calendar-year-panel-prev-decade-btn,.el-date-picker__prev-btn";
      const button = calendarButton(calendar, selector);
      if (!button) return false;
      await clickLikeUser(button, operation);
      await operationSleep(80, operation);
      cell = null;
    }
  }
  if (!cell) return false;
  await beforeWrite(target, operation);
  if (surface.matches('.phoenix-select')) cell = cell.querySelector?.('.phoenix-calendar-date') || cell;
  await clickLikeUser(cell, operation);
  await operationSleep(100, operation);
  const panel = visibleCalendar(scope);
  const confirm = panel?.querySelector(".ant-picker-ok button,.ant-calendar-ok-btn,.el-picker-panel__link-btn");
  if (confirm && /^(确定|确认|OK)$/i.test(textOf(confirm)) && isVisible(confirm) && !confirm.disabled) await clickLikeUser(confirm, operation);
  return waitForValueReflection(verificationTarget, value, 1800, operation);
}

const REGION_FIELD_IDS = new Set([
  "nativePlace", "collegeEntrancePlace", "homeCity", "homeDistrict",
  "currentCity", "schoolCity", "schoolDistrict", "expectedCity"
]);

function isCustomMultiple(target) {
  const surface = comboboxSurface(target.element);
  return target.element.getAttribute("aria-multiselectable") === "true" || surface.getAttribute("aria-multiselectable") === "true"
    || surface.matches(".ant-select-multiple,.el-select--multiple,[data-multiple='true']");
}

function selectedMultipleValues(target) {
  const surface = comboboxSurface(target.element);
  return Array.from(surface.querySelectorAll(".ant-select-selection-item,.el-tag__content,.semi-tag-content,[data-selected-value]")).map(node => node.getAttribute("title") || node.getAttribute("data-selected-value") || textOf(node)).filter(Boolean);
}

async function fillCustomMultiple(target, entry, operation) {
  const wanted = ControlAdapters.values(entry.value);
  if (!wanted.length) return false;
  const scope = createOptionScope(target.element);
  await clickLikeUser(comboboxSurface(target.element), operation);
  const existing = selectedMultipleValues(target);
  // 先确认完整候选，避免只选一半。现有多余项通过对应选项取消，不点猜测的删除按钮。
  const changes = [...existing.filter(value => !wanted.some(item => valueMatches(item, value))), ...wanted.filter(value => !existing.some(item => valueMatches(item, value)))];
  const choices = [];
  for (const value of changes) {
    const option = await waitForCustomOption(value, scope, 2200, operation);
    if (!option) return false;
    choices.push(value);
  }
  await beforeWrite(target, operation);
  for (const value of choices) {
    const option = await waitForCustomOption(value, scope, 2200, operation);
    if (!option || !option.isConnected || !isVisible(option)) return false;
    await clickLikeUser(option, operation);
    await operationSleep(100, operation);
  }
  return waitForValueReflection({ ...target, expectedMultipleValues: wanted }, entry.value, 1400, operation);
}

function looksLikeCustomSelect(target, entry) {
  const element = target.element;
  return target.kind === "combobox" || element.getAttribute("aria-haspopup") === "listbox" || comboboxSurface(element) !== element
    || (/请选择/.test(element.getAttribute("placeholder") || "") && ((entry.fieldType || "").includes("select") || REGION_FIELD_IDS.has(entry.fieldId)));
}

const controlAdapters = ControlAdapters.create({
  checked: radioIsChecked, optionLabel: textOf, optionMatches: (option, value) => optionMatches(option, value) || radioMatchesValue(option, value),
  surface: element => element.closest("label,[role='checkbox']") || element,
  beforeWrite, click: clickLikeUser, verify: waitForValueReflection, setValue: setNativeValue, events: dispatchValueEvents,
  read: targetCurrentValue, radio: fillRadio, dateSurface: customDatePickerSurface, date: fillCustomDatePicker,
  multiple: isCustomMultiple, readMultiple: selectedMultipleValues, fillMultiple: fillCustomMultiple,
  customSelect: looksLikeCustomSelect,
  select: (target, entry, operation) => target.element.closest('.phoenix-select') ? fillPhoenixSelect(target, entry, operation) : (entry.fieldType === "region" || REGION_FIELD_IDS.has(entry.fieldId)) && (entry.regionParts?.length > 1 || splitRegionValue(entry.value).length > 1)
    ? fillCustomRegionCombobox(target, entry, operation) : fillCustomCombobox(target, entry.value, operation),
  checkbox: async (target, entry, operation) => {
    const normalized = String(entry.value).trim().toLowerCase();
    if (!["是", "true", "yes", "1", "接受", "同意", "否", "false", "no", "0", "不接受", "不同意"].includes(normalized)) return false;
    const checked = ["是", "true", "yes", "1", "接受", "同意"].includes(normalized);
    await beforeWrite(target, operation);
    if (radioIsChecked(target.element) !== checked) await clickLikeUser(target.element, operation);
    dispatchValueEvents(target.element, operation);
    return waitForValueReflection(target, entry.value, 1200, operation);
  },
  text: async (target, entry, operation) => {
    const element = target.element;
    if (element.readOnly) return false;
    await beforeWrite(target, operation);
    checkOperation(operation);
    if (target.kind === "contenteditable") element.textContent = entry.value;
    else setNativeValue(element, entry.fieldType === 'date' ? formattedDateInput(target, entry.value) : entry.value, operation);
    dispatchValueEvents(element, operation);
    return waitForValueReflection(target, entry.value, 700, operation);
  }
});

const PHOENIX_POPUP_SELECTOR = '.constant-main-selector-container,.area-selector-container,.phoenix-selectList';
async function phoenixOption(panel, selector, value, operation, driver = "phoenix-select") {
  for (let attempt = 0; attempt < 25; attempt++) {
    await checkpoint(operation);
    if (!panel.isConnected || !isVisible(panel)) throw ControlAdapters.failure('POPUP_NOT_FOUND', 'phoenix-select');
    const candidates = Array.from(panel.querySelectorAll(selector)).filter(node => isVisible(node) && !isControlDisabled(node) && optionMatches(node, value));
    if (candidates.length > 1) throw ControlAdapters.failure('OPTION_AMBIGUOUS', 'phoenix-select');
    if (candidates.length === 1) return candidates[0];
    await operationSleep(90, operation);
  }
  throw ControlAdapters.failure('OPTION_NOT_FOUND', driver);
}
async function fillPhoenixSelect(target, entry, operation) {
  const root = PageDom.rootOf(target.element);
  const before = new Set(Array.from(root.querySelectorAll(PHOENIX_POPUP_SELECTOR)).filter(isVisible));
  let panel; let success = false;
  try {
    const written = operation?.written;
    await beforeWrite(target, operation);
    if (operation) operation.written = written;
    await clickLikeUser(comboboxSurface(target.element), operation);
    for (let attempt = 0; attempt < 20; attempt++) {
      await checkpoint(operation);
      const fresh = Array.from(root.querySelectorAll(PHOENIX_POPUP_SELECTOR)).filter(node => isVisible(node) && !before.has(node));
      if (fresh.length > 1) throw ControlAdapters.failure('OPTION_AMBIGUOUS', 'phoenix-select');
      if (fresh.length === 1) { panel = fresh[0]; break; }
      await operationSleep(90, operation);
    }
    if (!panel) throw ControlAdapters.failure('POPUP_NOT_FOUND', 'phoenix-select');
    const parts = entry.regionParts?.length ? entry.regionParts : splitRegionValue(entry.value);
    const area = panel.matches('.area-selector-container');
    const inline = panel.matches('.phoenix-selectList');
    let pathConfirmed = false;
    if (area && parts.length > 1) {
      for (let depth = 0; depth < parts.length - 1; depth++) {
        const option = await phoenixOption(panel, '.area-item-container', parts[depth], operation, 'phoenix-region');
        const label = option.querySelector('.area-text-label');
        // 只有真实的下级导航入口才可继续，不能点击省级单选来截短资料。
        if (!label || /no-hover/.test(String(label.className)) || !option.querySelector('.area-icon-right')) throw ControlAdapters.failure('OPTION_NOT_FOUND', 'phoenix-region');
        await clickLikeUser(label, operation);
        let confirmed = false;
        for (let attempt = 0; attempt < 25; attempt++) {
          await checkpoint(operation);
          const crumbs = Array.from(panel.querySelectorAll('.phoenix-breadcrumb-text')).map(textOf).slice(1);
          if (crumbs.length === depth + 1 && crumbs.every((part, index) => valueMatches(parts[index], part))) { confirmed = true; break; }
          await operationSleep(90, operation);
        }
        if (!confirmed) throw ControlAdapters.failure('CLICK_NOT_EFFECTIVE', 'phoenix-region');
      }
      pathConfirmed = true;
    }
    const value = area ? parts.at(-1) : entry.value;
    const option = await phoenixOption(panel, inline ? '.phoenix-selectList__listItem' : '.list-item-container,.area-item-container', value, operation);
    const verification = { ...target, verifyAsCombobox: true, ...(area ? { expectedRegionParts: parts, regionPathConfirmed: () => pathConfirmed } : {}) };
    if (inline) {
      await beforeWrite(target, operation);
      await clickLikeUser(option, operation);
      success = await waitForValueReflection(verification, value, 1400, operation);
      return success;
    }
    const icon = option.querySelector('.icon-container');
    if (!icon || !isVisible(icon)) throw ControlAdapters.failure('CONTROL_UNAVAILABLE', 'phoenix-select');
    await beforeWrite(target, operation);
    await clickLikeUser(icon.querySelector("svg") || icon, operation);
    let selected = false;
    for (let attempt = 0; attempt < 25; attempt++) {
      await checkpoint(operation);
      const labels = Array.from(panel.querySelectorAll('.select-text-label,.select-area-text-label')).map(textOf);
      if (labels.length === 1 && valueMatches(value, labels[0])) { selected = true; break; }
      await operationSleep(90, operation);
    }
    if (!selected) throw ControlAdapters.failure('CLICK_NOT_EFFECTIVE', 'phoenix-select');
    const confirms = Array.from(panel.querySelectorAll('.phoenix-button')).filter(node => textOf(node) === '确定' && isVisible(node) && !isControlDisabled(node));
    if (confirms.length !== 1) throw ControlAdapters.failure('CONTROL_UNAVAILABLE', 'phoenix-select');
    await beforeWrite(target, operation);
    await clickLikeUser(confirms[0].querySelector(".phoenix-button__content") || confirms[0], operation);
    success = await waitForValueReflection(verification, value, 1400, operation);
    return success;
  } finally {
    if (!success && panel?.isConnected && isVisible(panel) && !operation?.controller?.signal.aborted && !runtime.stopRequested) {
      await checkpoint(operation);
      const cancels = Array.from(panel.querySelectorAll('.phoenix-button')).filter(node => textOf(node) === '取消' && isVisible(node));
      if (cancels.length === 1) await clickLikeUser(cancels[0].querySelector(".phoenix-button__content") || cancels[0], operation);
      else if (panel.matches('.phoenix-selectList')) await clickLikeUser(comboboxSurface(target.element), operation);
    }
  }
}

async function fillPhoenixMonth(target, value, wanted, calendar, scope, operation) {
  for (let attempt = 0; attempt < 160; attempt++) {
    await checkpoint(operation);
    calendar = visibleCalendar(scope);
    if (!calendar) return false;
    const year = calendarHeaderNumber(calendar, '.phoenix-calendar-month-panel-year-select-content');
    if (!Number.isFinite(year)) return false;
    if (year === wanted.year) {
      const cells = Array.from(calendar.querySelectorAll('.phoenix-calendar-month-panel-cell')).filter(cell => isVisible(cell) && !isControlDisabled(cell)
        && !/disabled/.test(String(cell.className)) && textOf(cell) === `${wanted.month}月`);
      if (cells.length !== 1) return false;
      await beforeWrite(target, operation);
      await clickLikeUser(cells[0].querySelector('.phoenix-calendar-month-panel-month') || cells[0], operation);
      return waitForValueReflection({ ...target, expectedFieldType: 'date', dateGranularity: 'month' }, value, 1400, operation);
    }
    const button = calendar.querySelector(year < wanted.year ? '.phoenix-calendar-month-panel-next-year-btn' : '.phoenix-calendar-month-panel-prev-year-btn');
    if (!button || !isVisible(button) || isControlDisabled(button)) return false;
    await clickLikeUser(button, operation);
    await operationSleep(100, operation);
  }
  return false;
}

async function fillTarget(target, entry, operation) {
  target = { ...target, expectedFieldType: entry.fieldType };
  if (!await waitForControlEnabled(target.element, 2600, operation)) throw ControlAdapters.failure('CONTROL_UNAVAILABLE');
  await checkpoint(operation);
  if (operation?.protectExisting && hasExistingValue(target)) {
    const error = new Error("保留网页已有内容"); error.name = "ExistingValueError"; throw error;
  }
  const adapter = controlAdapters.find(candidate => candidate.matches(target, entry));
  if (!adapter) return false;
  const ok = await adapter.fill(target, entry, operation);
  if (!ok) throw target.fillFailure || ControlAdapters.failure('VERIFY_FAILED', adapter.id);
  return true;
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
  const labels = { running: "正在填写", paused: "已暂停", reviewing: "等待检查", preparing: "准备中", prepared: "已识别", completed: "填写完成", stopped: "已停止", idle: "等待开始" };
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
  return findUnusedProfileEntries(scopedEntries(runtime.profile, runtime.options), runtime.usedEntryKeys);
}

function diagnosticFields() {
  const results = new Map(runtime.fieldResults);
  const matched = new Set(runtime.latestAnalysis?.matches.map(match => match.target.key) || []);
  for (const target of runtime.latestAnalysis?.targets || []) {
    if (matched.has(target.key) || hasExistingValue(target)) continue;
    if (!results.has(target.key)) results.set(target.key, {
      id: target.key, label: target.metadata.label || target.metadata.visualLabel || target.metadata.ariaLabel || target.metadata.placeholder || "未命名字段",
      status: "unmatched", code: target.matchIssueCode || "FIELD_AMBIGUOUS", reason: target.matchIssue || "未匹配", candidates: target.matchCandidates || []
    });
  }
  return [...results.values()].filter(result => result.status === "failed" || result.status === "unmatched");
}

function recordTaskResult(task, status, reason = "", error = null) {
  if (status === "filled" && task.target.repeatSourceSectionId) {
    for (const record of runtime.recordHistory) {
      for (const field of record.fields) if (field.element === task.target.element) field.value = targetCurrentValue(task.target);
    }
    runtime.confirmedBindings.set(task.target.element, {
      sectionId: task.target.repeatSourceSectionId, itemIndex: task.target.repeatItemIndex,
      signature: targetSignature(task.target.metadata), value: targetCurrentValue(task.target)
    });
  }
  if (!task.target.key) return;
  runtime.fieldResults.set(task.target.key, { id: task.target.key, label: `${task.entry.sectionTitle} · ${task.entry.label}`, status, reason, code: error?.code || (status === "failed" ? "VERIFY_FAILED" : ""), driver: error?.driver || "", failureText: status === "failed" ? `${task.entry.label}：${reason}` : "", entryKey: task.sourceKey || task.entry.key });
}

async function refreshTaskQueue(operation, idle = false) {
  if (!runtime.profile || operation.singleTarget) return;
  if (idle) await operationSleep(160, operation);
  if (analysisIsCurrent()) return;
  const scopes = analysisWatch && !analysisWatch.fullDirty ? [...analysisWatch.dirtyScopes] : null;
  await waitForPageToSettle(800, 160, 160, operation, scopes?.length ? scopes : null);
  await checkpoint(operation);
  if (++runtime.scanCount > 250) {
    runtime.currentLabel = "页面持续变化，已达到本次重扫上限；请检查后重新开始";
    throw new Error(runtime.currentLabel);
  }
  const analysis = refreshCurrentAnalysis();
  const remaining = TaskPlanner.reconcile(analysis.tasks, runtime.processedTasks, runtime.completedEntries);
  runtime.tasks = [...runtime.tasks.slice(0, runtime.index), ...remaining];
  runtime.detected = analysis.targets.length;
  runtime.matched = analysis.matches.length;
  runtime.aiMatched = analysis.matches.filter(match => match.source === "ai").length;
}

function requireIdle() {
  if (["running", "paused", "preparing", "prepared", "reviewing"].includes(runtime.status)) throw new Error("请先停止当前填写，再处理待处理字段");
  if (!runtime.profile) throw new Error("请先开始一次识别");
}

function currentDiagnosticTarget(id) {
  const previous = runtime.latestAnalysis?.targets.find(item => item.key === id);
  const analysis = analyze(runtime.profile, runtime.options);
  const target = analysis.targets.find(item => item.key === id);
  if (!target || (previous && previous.element !== target.element)) throw new Error("页面结构已变化，请重新开始识别");
  return { analysis, target };
}

function focusField(id) {
  const target = runtime.options.sectionScope ? currentDiagnosticTarget(id).target : collectTargets().find(item => item.key === id);
  if (!target) throw new Error("该字段已移除，请重新识别");
  target.element.scrollIntoView({ block: "center", behavior: "smooth" });
  const cleanup = highlightTarget(target);
  window.setTimeout(cleanup, 1800);
}

async function rememberField(id, entryKey) {
  requireIdle();
  const { analysis, target } = currentDiagnosticTarget(id);
  const entry = analysis.entries.find(item => item.key === entryKey && !item.skipAutoFill);
  if (!entry) throw new Error("请选择有效的资料字段");
  // 只记住字段语义；具体第几条经历仍由每次扫描的记录绑定决定。
  const rules = SiteMappings.put(runtime.mappingRules, SiteMappings.makeRule(location.href, analysis.targets, target, entry));
  await SiteMappings.save(rules);
  runtime.mappingRules = rules;
  runtime.fieldResults.set(id, { id, failureText: runtime.fieldResults.get(id)?.failureText || "", label: target.metadata.label || entry.label, entryKey, status: "unmatched", reason: "映射已保存，请点击重试此项" });
  analyze(runtime.profile, runtime.options);
  return publicStatus();
}

async function clearSiteMappings() {
  requireIdle();
  const rules = runtime.mappingRules.filter(rule => rule.site !== SiteMappings.site(location.href));
  await SiteMappings.save(rules);
  runtime.mappingRules = rules;
  analyze(runtime.profile, runtime.options);
  return publicStatus();
}

async function retryField(id) {
  requireIdle();
  const { analysis, target } = currentDiagnosticTarget(id);
  const task = analysis.matches.find(match => match.target === target);
  if (!task) throw new Error(target.matchIssue || "请先纠正字段映射；经历归属不明确时请使用手动填写");
  runtime.operation?.controller.abort();
  const operation = { id: ++operationSequence, controller: new AbortController(), automatic: true, singleTarget: true, sectionScope: runtime.options.sectionScope, pageScope: SiteMappings.executionScope(location.href) };
  runtime.operation = operation;
  runtime.stopRequested = false;
  runtime.pauseRequested = false;
  runtime.status = "running";
  runtime.currentLabel = "重试：" + task.entry.label;
  updateOverlay();
  const priorFailure = runtime.fieldResults.get(id)?.failureText;
  try {
    if (!await fillTarget(task.target, task.entry, { ...operation, protectExisting: !runtime.overwrite, written: false })) throw new Error("页面未确认写入结果");
    if (operation !== runtime.operation) return publicStatus();
    if (priorFailure) { const index = runtime.failedFields.indexOf(priorFailure); if (index >= 0) runtime.failedFields.splice(index, 1); }
    recordTaskResult(task, "filled");
    runtime.usedEntryKeys.add(task.entry.key);
    runtime.completedEntries.add(task.entry.key);
    runtime.filled++;
    runtime.status = "completed";
    runtime.currentLabel = "该字段已填写";
  } catch (error) {
    if (operation !== runtime.operation) return publicStatus();
    if (error.name === "AbortError") { runtime.status = "stopped"; runtime.currentLabel = "已停止重试"; }
    else {
      if (priorFailure) { const index = runtime.failedFields.indexOf(priorFailure); if (index >= 0) runtime.failedFields.splice(index, 1); }
      runtime.failedFields.push(`${task.entry.label}：${error.message}`);
      recordTaskResult(task, "failed", error.message, error); runtime.status = "completed"; runtime.currentLabel = error.message; }
  }
  analyze(runtime.profile, runtime.options);
  updateOverlay();
  return publicStatus();
}

function publicStatus() {
  const progressTotal = runtime.status === "reviewing" ? runtime.review?.items.length || 0 : runtime.tasks.length;
  const progressIndex = runtime.status === "reviewing" ? (runtime.review?.index || 0) + (progressTotal ? 1 : 0) : Math.min(runtime.index, runtime.tasks.length);
  return {
    runtimeVersion: CONTENT_RUNTIME_VERSION,
    dialogRun: runtime.operation?.dialogFlow ? { title: runtime.operation.dialogFlow.title, recordIndex: runtime.operation.dialogFlow.recordIndex, awaitingClose: runtime.operation.dialogFlow.awaitingClose } : null,
    sectionRun: runtime.options.sectionScope ? { pageTitle: runtime.options.sectionScope.title, resumeTitle: RESUME_SCHEMA.find(section => section.id === runtime.options.sectionId)?.title, recordIndex: runtime.options.recordIndex } : null,
    status: runtime.status,
    operationId: runtime.operation?.id,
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
    failedCount: runtime.failedFields.length,
    blockedFrames: runtime.blockedFrames,
    timing: { ...runtime.timing },
    fields: diagnosticFields(),
    fieldChoices: (runtime.latestAnalysis?.entries || []).filter(entry => !entry.skipAutoFill).map(entry => ({ key: entry.key, label: `${entry.sectionTitle} · 第 ${Number(entry.key.split(".")[1]) + 1} 条 · ${entry.label}` })),
    failedFields: runtime.failedFields.slice(-6),
    attachments: runtime.attachments,
    attachment: runtime.attachments.resume || { status: "idle", name: "" },
    review: reviewStatus()
  };
}

function analyze(profile, options = {}, partial = null) {
  const timing = runtime.timing; const started = timingNow();
  const entries = scopedEntries(profile, options);
  const targets = scopedTargets(applyAiSectionMappings(partial?.targets || collectTargets(), options.aiSectionMappings), options);
  const localRules = SiteMappings.lookup(runtime.mappingRules, location.href, targets);
  const matchOptions = { strictRepeatBinding: options.rescanAfterReview === true || Boolean(options.dialogBinding), localRules, recordHistory: profile === runtime.profile ? runtime.recordHistory : undefined, confirmedBindings: profile === runtime.profile ? runtime.confirmedBindings : undefined };
  const ruleMatches = matchEntriesToTargets(entries, targets, 70, matchOptions);
  const matches = mergeAiMappings(entries, targets, ruleMatches, options.aiMappings, 0.78, matchOptions);
  if (profile === runtime.profile) {
    const history = globalThis.OfferFieldMatcher.captureRecordHistory(targets);
    // 未解决扫描不能抹去旧身份，否则下一次会把旧空记录当作新记录。
    if (!targets.some(target => target.structure?.binding === "unresolved")) {
      const absent = runtime.recordHistory.filter(record => !targets.some(target =>
        target.structure?.sectionId === record.sectionId && target.rootIdentity === record.root));
      runtime.recordHistory = [...history, ...absent];
    }
  }
  const tasks = matches.filter((match) =>
    !match.entry.skipAutoFill && (options.overwrite || !hasExistingValue(match.target))
  );
  const analysis = {
    structure: globalThis.OfferFieldMatcher.formStructure(targets),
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
  runtime.latestAnalysis = analysis;
  runtime.blockedFrames = pageScan?.blockedFrames.length || 0;
  watchAnalysis(analysis, partial?.watch);
  timing.analysisCount += 1;
  timing[partial ? 'localAnalysisCount' : 'fullAnalysisCount'] += 1;
  timing.analysisMs += Math.max(0, timingNow() - started);
  return analysis;
}

// 手动定位只读取页面：独立候选不发布到任务缓存、不重建监听或记录历史。
function manualMatches(profile) {
  const previous = { pageScan, scannedFormDialog, visualLabelSnapshot, fieldLabelSources, visualLabelSources,
    collectedTargets: runtime.timing.collectedTargets };
  fieldLabelSources = new WeakMap();
  visualLabelSources = new WeakMap();
  try {
    const entries = buildProfileEntries(profile, RESUME_SCHEMA);
    const targets = collectTargets();
    const localRules = SiteMappings.lookup(runtime.mappingRules, location.href, targets);
    return matchEntriesToTargets(entries, targets, 70, { localRules,
      recordHistory: profile === runtime.profile ? runtime.recordHistory : undefined,
      confirmedBindings: profile === runtime.profile ? runtime.confirmedBindings : undefined });
  } finally {
    pageScan = previous.pageScan;
    scannedFormDialog = previous.scannedFormDialog;
    visualLabelSnapshot = previous.visualLabelSnapshot;
    fieldLabelSources = previous.fieldLabelSources;
    visualLabelSources = previous.visualLabelSources;
    runtime.timing.collectedTargets = previous.collectedTargets;
  }
}

function refreshCurrentAnalysis() {
  if (runtime.options.sectionScope) validateSectionScope(runtime.options.sectionScope);
  if (analysisIsCurrent()) return runtime.latestAnalysis;
  const watch = analysisWatch;
  if (!watch || watch.analysis !== runtime.latestAnalysis || watch.fullDirty || !watch.dirtyScopes.size) {
    return analyze(runtime.profile, runtime.options);
  }
  const scopes = [...watch.dirtyScopes];
  const affected = target => scopes.some(scope => target.analysisScope === scope || containsNode(scope, target.element));
  const unchanged = watch.analysis.targets.filter(target => !affected(target));
  const collected = collectTargets(scopes);
  // 同签名跨分区出现时，重新生成全页控件身份；不能复用局部 occurrence 序号。
  const signatures = new Set(unchanged.map(target => `${rootContext(target.element)}|${SiteMappings.signature(target.metadata)}`));
  if (collected.some(target => !targetFitsAnalysisScope(target, target.analysisScope)
    || signatures.has(`${rootContext(target.element)}|${SiteMappings.signature(target.metadata)}`))) {
    return analyze(runtime.profile, runtime.options);
  }
  const targets = [...unchanged.map(target => ({ ...target, metadata: { ...target.metadata, currentValue: targetCurrentValue(target) } })), ...collected];
  for (const target of targets) {
    const rect = pageRect(target.element);
    target.top = rect.top + window.scrollY; target.left = rect.left + window.scrollX;
  }
  targets.sort(compareTargetPosition);
  // DOM仅采集受影响区域；匹配仍检查合并后的所有候选，保留冲突和重复记录约束。
  return analyze(runtime.profile, runtime.options, { targets, watch });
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
  // 无法绑定已有记录不等于网页缺少记录，不能因此自动补建重复经历。
  if (sectionTargets.some(target => target.structure?.binding === 'unresolved')) return [];
  const sectionHasMatches = analysis.matches.some((match) => match.entry.sectionId === section.id);
  if (!sectionTargets.length && !sectionHasMatches) return pendingItems;
  const availableTargets = sectionTargets.length ? sectionTargets : analysis.targets;
  return pendingItems.filter((entry) => availableTargets.some((target) => scoreMatch(entry, target.metadata) >= 70));
}

function repeatRecordCount(analysis, sectionId) {
  return new Set(analysis.targets.filter(target => target.structure?.sectionId === sectionId
    && target.structure.origin !== "unresolved").map(target => target.structure.recordKey)).size;
}

async function waitForRepeatableRefresh(profile, options, previousAnalysis, operation, sectionId) {
  const before = repeatRecordCount(previousAnalysis, sectionId);
  const deadline = Date.now() + 3600;
  let analysis = previousAnalysis;
  let stableSince = 0;
  let count = before;
  while (Date.now() < deadline) {
    await operationSleep(110, operation);
    analysis = analyze(profile, options);
    const nextCount = repeatRecordCount(analysis, sectionId);
    if (nextCount !== count) { count = nextCount; stableSince = Date.now(); }
    if (count > before && Date.now() - stableSince >= 330) return analysis;
  }
  return analysis;
}

async function ensureRepeatableTargets(profile, options = {}, operation) {
  await checkpoint(operation);
  let analysis = analyze(profile, options);
  if (options.sectionScope || activeFormDialog() || dialogEntryPoints(profile).length) return analysis;
  const exhaustedSections = new Set();

  for (let attempt = 0; attempt < 64; attempt += 1) {
    await checkpoint(operation);
    const candidates = RESUME_SCHEMA
      .filter((section) => section.repeatable && !exhaustedSections.has(section.id))
      .map((section) => ({ section, pending: pendingRepeatableEntries(analysis, section) }))
      .filter(({ pending }) => pending.length)
      .sort((a, b) => a.pending[0].order - b.pending[0].order);
    const candidate = candidates[0];
    if (!candidate) break;

    const sectionId = candidate.section.id;
    const beforeMatched = matchedSourceKeysForSection(analysis, sectionId).size;
    if (!await clickRepeatableAddControl(candidate.section, options.aiSectionMappings, operation)) {
      exhaustedSections.add(sectionId);
      continue;
    }

    if (activeFormDialog()) return analyze(profile, options);
    analysis = await waitForRepeatableRefresh(profile, options, analysis, operation, sectionId);
    const afterMatched = matchedSourceKeysForSection(analysis, sectionId).size;
    if (afterMatched <= beforeMatched) {
      exhaustedSections.add(sectionId);
    }
  }
  return analysis;
}

async function prepare(profile, options = {}) {
  if (runtime.preparePromise) return runtime.preparePromise;
  if (["running", "paused", "reviewing"].includes(runtime.status)) return publicStatus();
  const operation = beginOperation();
  runtime.status = "preparing";
  runtime.failedFields = [];
  runtime.currentLabel = "正在准备页面字段…";
  updateOverlay();
  const pending = (async () => {
    runtime.mappingRules = await SiteMappings.load();
    await checkpoint(operation);
    const attachments = normalizeAttachments(options.attachments || (options.attachment ? { resume: options.attachment } : {}));
    const uploadSummary = options.preflight || !options.autoUpload || activeFormDialog() || dialogEntryPoints(profile).length
      ? { resumeUploaded: false }
      : await uploadStoredAttachments(attachments, operation);
    const effectiveOptions = { ...options, overwrite: Boolean(options.overwrite || uploadSummary.resumeUploaded) };
    const analysis = runtime.reviewPending ? analyze(profile, effectiveOptions) : await ensureRepeatableTargets(profile, effectiveOptions, operation);
    await checkpoint(operation);
    runtime.status = "prepared";
    runtime.currentLabel = "页面识别完成，等待开始填写";
    updateOverlay();
    return { ...analysis.summary, operationId: operation.id };
  })().catch((error) => operationFailure(error, operation))
    .finally(() => { if (runtime.preparePromise === pending) runtime.preparePromise = null; });
  runtime.preparePromise = pending;
  return pending;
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

function buildAiContext(profile, options = {}) {
  const analysis = analyze(profile, options);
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
          sectionId: entry.sectionId,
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
  "textarea", "select", '[contenteditable="true"]', '[role="combobox"]', '[role="checkbox"]', '[role="radio"]'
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
      const aRect = pageRect(a.area);
      const bRect = pageRect(b.area);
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

function reviewDeleteControl(item = currentReviewItem()) {
  const targets = item?.targets || [];
  if (!targets.length) return null;
  const container = repeatGroupKeyForElement(targets[0].element, true);
  if (!container || typeof container !== "object" || !container.isConnected
    || !targets.every(target => repeatGroupKeyForElement(target.element, true) === container)) return null;
  const controls = Array.from(container.querySelectorAll("button,a,[role='button']"))
    .filter(control => isVisible(control) && !isControlDisabled(control)
      && /^(删除|移除|删除经历|删除教育经历|删除工作经历|删除项目经历|删除获奖经历|删除证书|remove|delete)$/i.test(
        [textOf(control), control.getAttribute("aria-label"), control.getAttribute("title")].find(Boolean)?.trim() || ""));
  return controls.length === 1 ? { control: controls[0], container } : null;
}

async function reviewDelete() {
  if (runtime.status !== "reviewing" || runtime.reviewDeleting || runtime.stopRequested) return publicStatus();
  const found = reviewDeleteControl();
  if (!found) return publicStatus();
  const operation = runtime.operation;
  runtime.reviewDeleting = true;
  try {
    await checkpoint(operation);
    // 只响应用户在复核区的显式点击；不自动清理多余经历或确认网站对话框。
    if (reviewDeleteControl()?.control !== found.control) return publicStatus();
    const before = analyze(runtime.profile, runtime.options);
    const sectionId = before.targets.find(target => target.recordContainer === found.container)?.structure?.sectionId;
    await clickLikeUser(found.control, operation);
    await waitForPageToSettle(1200, 220, 220, operation);
    await checkpoint(operation);
    const analysis = analyze(runtime.profile, runtime.options);
    runtime.reviewHighlightCleanup?.();
    runtime.review = { items: buildReviewItems(analysis), index: 0 };
    focusReviewItem();
    const removed = sectionId && !found.container.isConnected
      && repeatRecordCount(analysis, sectionId) < repeatRecordCount(before, sectionId);
    runtime.currentLabel = removed ? "记录已移除，已重新扫描其余经历"
      : "已点击删除并重新扫描，请检查网站确认提示及记录是否已移除";
  } catch (error) {
    if (error.name !== "AbortError") runtime.currentLabel = error.message;
  } finally { runtime.reviewDeleting = false; }
  updateOverlay();
  return publicStatus();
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
    canDelete: !runtime.reviewDeleting && Boolean(reviewDeleteControl(item)),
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
  const analysis = refreshCurrentAnalysis();
  const candidates = analysis.matches.filter(match =>
    (match.sourceKey || match.entry.key) === (task.sourceKey || task.entry.key)
    && match.entry.key === task.entry.key
    && match.entry.value === task.entry.value
    && (!task.target.rootIdentity || match.target.rootIdentity === task.target.rootIdentity)
    && (!task.target.sectionStableKey || match.target.sectionStableKey === task.target.sectionStableKey)
  );
  if (candidates.length !== 1) throw new Error("重扫后无法唯一确认原记录和字段，已跳过");
  return candidates[0].target;
}

async function runSequentially(operation = runtime.operation || { automatic: true }) {
  try {
    let idleScans = 0;
    while (runtime.index < runtime.tasks.length || (runtime.profile && !operation.singleTarget && idleScans < 3)) {
      await checkpoint(operation);
      if (runtime.index >= runtime.tasks.length) {
        idleScans += 1;
        await measureStage("queueMs", () => refreshTaskQueue(operation, true));
        if (runtime.index >= runtime.tasks.length) continue;
      }
      idleScans = 0;
      const task = runtime.tasks[runtime.index];
      runtime.currentLabel = `${task.entry.sectionTitle} · ${task.entry.label}`;
      updateOverlay();
      let removeHighlight = () => {};
      runtime.processedTasks.add(TaskPlanner.key(task));
      try {
        task.target = resolveCurrentTaskTarget(task);
        if (!task.target.element.isConnected || !isVisible(task.target.element)) {
          throw new Error("控件已消失或不可见");
        }
        const writeOperation = { ...operation, task, protectExisting: !runtime.overwrite, written: false };
        if (writeOperation.protectExisting && hasExistingValue(task.target)) {
          const error = new Error("保留网页已有内容");
          error.name = "ExistingValueError";
          throw error;
        }
        const needsScroll = !PageDom.inViewport(task.target.element);
        if (needsScroll) task.target.element.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
        removeHighlight = highlightTarget(task.target);
        if (needsScroll) await measureStage("scrollMs", () => operationSleep(Math.min(320, Math.max(140, runtime.delay / 3)), operation));
        task.target = resolveCurrentTaskTarget(task);
        if (!await measureStage("fillMs", () => fillTarget(task.target, task.entry, writeOperation))) throw new Error("页面未确认写入结果");
        checkOperation(operation);
        runtime.filled += 1;
        runtime.usedEntryKeys.add(task.sourceKey || task.entry.key);
        runtime.completedEntries.add(task.entry.key);
        recordTaskResult(task, "filled");
        acknowledgeVerifiedWrite(task.target);
      } catch (error) {
        if (error.name === "AbortError" || ["CHOICE_PANEL_OPEN", "POPUP_NOT_CLOSED"].includes(error.code)) throw error;
        runtime.skipped += 1;
        if (error.name === "ExistingValueError") {
          runtime.skippedExisting += 1;
          recordTaskResult(task, "skipped", "保留已有内容");
        } else {
          const reason = error.message || "页面未确认写入结果";
          runtime.failedFields.push(`${task.entry.label}：${reason}`);
          recordTaskResult(task, "failed", reason, error);
        }
      } finally {
        removeHighlight();
      }
      runtime.index += 1;
      updateOverlay();
      await measureStage("intervalMs", () => operationSleep(runtime.delay, operation));
      await measureStage("queueMs", () => refreshTaskQueue(operation));
    }
    checkOperation(operation);
    runtime.status = "completed";
    stopAnalysisWatch();
    if (operation.sectionRecordSession && runtime.filled > 0) {
      const indexes = [...new Set([...runtime.usedEntryKeys].map(key => Number(key.split(".")[1])))];
      if (runtime.failedFields.length) operation.sectionRecordSession.pending = { scope: operation.sectionScope, indexes };
      else {
        indexes.forEach(index => operation.sectionRecordSession.completed.add(index));
        operation.sectionRecordSession.pending = null;
      }
    }
    runtime.currentLabel = `完成：成功 ${runtime.filled}，跳过 ${runtime.skipped}` + (operation.sectionScope ? "。请检查并自行保存当前部分，再选择下一部分" : "");
  } catch (error) {
    if (operation.controller && operation.controller !== runtime.operation?.controller) return;
    stopAnalysisWatch();
    runtime.status = "stopped";
    runtime.currentLabel = `已停止：成功 ${runtime.filled}，跳过 ${runtime.skipped}`;
    if (error.name !== "AbortError") runtime.failedFields.push(error.message || "填写中断");
  }
  updateOverlay();
}

async function uploadStoredAttachments(attachments, operation) {
  const usedInputs = new Set();
  let resumeUploaded = false;
  for (const kind of Object.keys(ATTACHMENT_DEFINITIONS)) {
    await checkpoint(operation);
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
    const uploaded = await uploadAttachment(kind, attachment, usedInputs, operation);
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
      await waitForPageToSettle(2200, 320, 900, operation);
      await checkpoint(operation);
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

function waitForPageToSettle(timeout = 2200, quietWindow = 320, minimumWait = 900, operation, scopes = null) {
  checkOperation(operation);
  if (!document.body || typeof MutationObserver !== "function") return operationSleep(timeout, operation).then(() => false);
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
      operation?.controller.signal.removeEventListener("abort", finish);
      resolve(mutated);
    };
    function scheduleFinish(records) {
      if (records?.length && records.every(record => extensionOnlyMutation(record) || outlineOnlyMutation(record))) return;
      mutated = true;
      window.clearTimeout(quietTimer);
      quietTimer = window.setTimeout(finish, Math.max(quietWindow, settleNotBefore - Date.now()));
    }
    operation?.controller.signal.addEventListener("abort", finish, { once: true });
    for (const { root } of scopes ? scopes.map(root => ({ root })) : PageDom.snapshot(document).roots) {
      observer.observe(root.body || root, { childList: true, subtree: true, attributes: true, characterData: true });
    }
    quietTimer = window.setTimeout(finish, Math.max(quietWindow, minimumWait));
    timeoutTimer = window.setTimeout(finish, timeout);
  });
}

function configureSequentialRun(analysis, effectiveOptions) {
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
  const requestedDelay = Number(effectiveOptions.delay ?? 100);
  runtime.delay = Number.isFinite(requestedDelay) ? Math.max(0, Math.min(300, requestedDelay)) : 100;
  runtime.overwrite = effectiveOptions.overwrite;
  runtime.review = null;
  runtime.status = "running";
  runtime.currentLabel = runtime.tasks.length
    ? "已匹配字段，准备从顶部开始"
    : diagnosticMessage(runtime.profileEntries, runtime.detected, runtime.matched, runtime.tasks.length);
  updateOverlay();
  return publicStatus();
}

async function beginSequentialRun(profile, effectiveOptions, operation = runtime.operation) {
  if (!operation.sectionScope && (activeFormDialog() || dialogEntryPoints(profile).length)) {
    runtime.status = "running";
    void runDialogSequence(profile, effectiveOptions, operation);
    return publicStatus();
  }
  const analysis = await ensureRepeatableTargets(profile, effectiveOptions, operation);
  await checkpoint(operation);
  if (!operation.sectionScope && activeFormDialog()) {
    void runDialogSequence(profile, effectiveOptions, operation);
    return publicStatus();
  }
  configureSequentialRun(analysis, effectiveOptions);
  void runSequentially(operation);
  return publicStatus();
}

async function start(profile, options = {}) {
  if (options.operationId !== undefined && (options.operationId !== runtime.operation?.id || runtime.operation.controller.signal.aborted)) {
    return { status: "stopped", operationId: options.operationId };
  }
  if (["running", "paused", "reviewing", "preparing"].includes(runtime.status)) return publicStatus();
  const operation = runtime.status === "prepared" && !runtime.operation?.controller.signal.aborted ? runtime.operation : beginOperation();
  operation.sectionScope = options.sectionScope;
  operation.sectionRecordSession = options.sectionRecordSession;
  runtime.options = options;
  runtime.usedEntryKeys = new Set();
  runtime.profile = profile;
  runtime.status = "preparing";
  runtime.currentLabel = "正在准备页面字段…";
  updateOverlay();
  try {
    runtime.mappingRules = await SiteMappings.load();
    await checkpoint(operation);
    const attachments = normalizeAttachments(options.attachments || (options.attachment ? { resume: options.attachment } : {}));
    runtime.attachments = Object.fromEntries(Object.keys(attachments).map((kind) => [kind, runtime.attachments[kind]]));
    const popupWorkflow = !options.sectionScope && Boolean(activeFormDialog() || dialogEntryPoints(profile).length);
    const uploadSummary = options.autoUpload && !popupWorkflow ? await uploadStoredAttachments(attachments, operation) : { resumeUploaded: false };
    await checkpoint(operation);
    const effectiveOptions = { ...options, overwrite: Boolean(options.overwrite || uploadSummary.resumeUploaded) };
    runtime.options = {
      aiMappings: effectiveOptions.aiMappings,
      aiSectionMappings: effectiveOptions.aiSectionMappings,
      useAiSemantics: Boolean(effectiveOptions.useAiSemantics),
      overwrite: effectiveOptions.overwrite,
      delay: effectiveOptions.delay,
      autoUpload: false,
      sectionScope: effectiveOptions.sectionScope,
      sectionId: effectiveOptions.sectionId,
      recordIndex: effectiveOptions.recordIndex
    };
    if (uploadSummary.resumeUploaded && activateReview(profile, effectiveOptions)) return publicStatus();
    return await beginSequentialRun(profile, effectiveOptions, operation);
  } catch (error) {
    return operationFailure(error, operation);
  }
}

async function continueReview(semanticOptions = {}) {
  if (semanticOptions.operationId !== undefined && (semanticOptions.operationId !== runtime.operation?.id || runtime.operation.controller.signal.aborted)) {
    return { status: "stopped", operationId: semanticOptions.operationId };
  }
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
  const operation = runtime.operation;
  try {
    return await beginSequentialRun(runtime.profile, runtime.options, operation);
  } catch (error) {
    return operationFailure(error, operation);
  }
}

function targetFromElement(element) {
  if (!element?.matches || !element.isConnected) return null;
  const control = element.closest([
    'input:not([type="hidden"]):not([type="file"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="password"])',
    "textarea", "select", '[contenteditable="true"]', '[role="combobox"]', '[role="checkbox"]', '[role="radio"]'
  ].join(","));
  if (!control || control.closest("#offer-sequential-autofill-overlay")) return null;

  if (control.matches('input[type="radio"],[role="radio"]')) {
    const container = getFieldContainer(control);
    const group = control.closest('[role="radiogroup"]') || container;
    const elements = control.matches('input[type="radio"]') && control.name
      ? Array.from((group || PageDom.rootOf(control)).querySelectorAll(`input[type="radio"][name="${CSS.escape(control.name)}"]`))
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
  stopAnalysisWatch();
  runtime.stopRequested = true;
  runtime.pauseRequested = false;
  runtime.operation?.controller.abort();
  if (runtime.operation) { runtime.operation.dialogFlow = null; runtime.operation.dialogContext = null; }
  runtime.preparePromise = null;
  if (runtime.status === "reviewing") {
    clearReviewHighlight();
    runtime.review = null;
    runtime.reviewPending = false;
    runtime.resumeUploadChanged = false;
  }
  runtime.status = "stopped";
  runtime.currentLabel = "已停止填写";
  updateOverlay();

  return publicStatus();
}

globalThis.OfferAutofillRuntime = Object.freeze({
  selectSection,
  startSection,
  analyze,
  manualMatches,
  focusField,
  rememberField,
  clearSiteMappings,
  retryField,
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
  reviewDelete,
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

globalThis.OfferMessages.listen({
  OFFER_AUTOFILL_PREPARE: message => prepare(message.profile, message.options),
  OFFER_AUTOFILL_INSPECT: message => inspect(message.profile, message.options),
  OFFER_AUTOFILL_START: message => start(message.profile, message.options),
  OFFER_AUTOFILL_PAUSE: () => pause(),
  OFFER_AUTOFILL_RESUME: () => resume(),
  OFFER_AUTOFILL_STOP: () => stop(),
  OFFER_AUTOFILL_REVIEW_PREVIOUS: () => reviewPrevious(),
  OFFER_AUTOFILL_REVIEW_NEXT: () => reviewNext(),
  OFFER_AUTOFILL_REVIEW_CONTINUE: message => continueReview(message.options),
  OFFER_AUTOFILL_STATUS: () => publicStatus()
}, ['popup']);
globalThis.__OfferSequentialAutofillLoaded = true;
globalThis.__OfferRichBundleVersion = CONTENT_RUNTIME_VERSION;
globalThis.__OfferRichRuntimeVersion = CONTENT_RUNTIME_VERSION;
})();
