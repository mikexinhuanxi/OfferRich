(() => {
const STORAGE_KEY = "offerResumeProfile";
const ATTACHMENT_STORAGE_KEY = "offerResumeAttachment";
const { normalizeAttachments } = globalThis.OfferAttachmentSchema;
const startButton = document.querySelector("#start-fill");
const pauseButton = document.querySelector("#pause-fill");
const stopButton = document.querySelector("#stop-fill");
const optionsButton = document.querySelector("#open-options");
const delaySelect = document.querySelector("#fill-delay");
const overwriteCheckbox = document.querySelector("#overwrite-existing");
const statusText = document.querySelector("#status-text");
const statusDot = document.querySelector("#status-dot");
const progressText = document.querySelector("#progress-text");
const progressBar = document.querySelector("#progress-bar");
const currentField = document.querySelector("#current-field");
const resultText = document.querySelector("#result-text");
const message = document.querySelector("#message");
let activeTabId;
let activeFrameId = 0;
let lastStatus = "idle";
const REVIEW_NOTICE = "简历上传完成后会先暂停填写。请检查招聘网站当前识别结果；确认后才会重新扫描整个页面，并按本地资料覆盖填写。若发现本地没有的自动打开经历，确认后会整段跳过。";
const STALE_PAGE_MESSAGE = "OfferRich 已更新。请刷新当前网申页面后重新打开插件；刷新前不会继续填写。";

function chromeCall(call) {
  return new Promise((resolve, reject) => {
    call((result) => {
      const error = chrome.runtime.lastError;
      error ? reject(new Error(error.message)) : resolve(result);
    });
  });
}

async function getActiveTab() {
  const tabs = await chromeCall((done) => chrome.tabs.query({ active: true, currentWindow: true }, done));
  const tab = tabs[0];
  if (!tab?.id || !/^https?:/i.test(tab.url || "")) {
    throw new Error("当前页面不支持填写，请打开普通招聘网页后再试。 ");
  }
  activeTabId = tab.id;
  return tab;
}

function loadProfile() {
  return chromeCall((done) => chrome.storage.local.get([STORAGE_KEY], done))
    .then((result) => result[STORAGE_KEY]);
}

function loadAttachments() {
  return chromeCall((done) => chrome.storage.local.get([ATTACHMENT_STORAGE_KEY], done))
    .then((result) => normalizeAttachments(result[ATTACHMENT_STORAGE_KEY]));
}

async function injectScripts(tabId) {
  const expectedVersion = chrome.runtime.getManifest().version;
  const probes = await chromeCall((done) => chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    func: () => {
      const host = document.getElementById("offer-sequential-autofill-overlay");
      return {
        moduleLoaded: Boolean(globalThis.OfferResumeSchema || globalThis.OfferFieldMatcher || globalThis.OfferPageDom || globalThis.OfferControlAdapters),
        runtimeLoaded: Boolean(globalThis.__OfferSequentialAutofillLoaded || globalThis.OfferAutofillRuntime),
        uiLoaded: Boolean(globalThis.__OfferFloatingUiLoaded || host),
        bundleVersion: String(globalThis.__OfferRichBundleVersion || ""),
        runtimeVersion: String(globalThis.__OfferRichRuntimeVersion || ""),
        uiVersion: String(globalThis.__OfferFloatingUiVersion || host?.dataset?.offerVersion || "")
      };
    }
  }, done));
  if ((probes || []).some(({ result }) => result?.moduleLoaded && result.bundleVersion !== expectedVersion
    || result?.runtimeLoaded && result.runtimeVersion !== expectedVersion
    || result?.uiLoaded && result.uiVersion !== expectedVersion)) {
    throw new Error(STALE_PAGE_MESSAGE);
  }
  return chromeCall((done) => chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    files: ["message-protocol.js", "attachment-schema.js", "resume-schema.js", "content/matcher.js", "content/page-dom.js", "content/task-planner.js", "content/site-mappings.js", "content/control-adapters.js", "content/content.js"]
  }, done));
}

function send(tabId, type, extra = {}, frameId = activeFrameId) {
  return globalThis.OfferMessages.request('popup', type, extra, { tabId, frameId });
}

function setMessage(text, error = false) {
  message.textContent = text;
  message.classList.toggle("error", error);
}

function updateReviewPanel(status) {
  const card = document.querySelector("#review-card");
  const review = status.review || {};
  const active = status.status === "reviewing" && review.active;
  card.hidden = !active;
  if (!active) return;
  document.querySelector("#review-title").textContent = review.label || "当前识别区域";
  document.querySelector("#review-progress").textContent = `${Math.min((review.index || 0) + 1, review.total || 0)} / ${review.total || 0}`;
  document.querySelector("#review-fields").innerHTML = (review.fields || []).map((field) =>
    `<div><span>${escapeHtml(field.label)}</span><strong title="${escapeHtml(field.value)}">${escapeHtml(field.value)}</strong></div>`
  ).join("");
  document.querySelector("#review-prev").disabled = !review.canPrevious;
  document.querySelector("#review-next").disabled = !review.canNext;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function applyStatus(status) {
  if (!status) return;
  lastStatus = status.status;
  const labels = { idle: "等待开始", preparing: "准备中", prepared: "已识别", running: "正在填写", paused: "已暂停", reviewing: "等待检查", completed: "填写完成", stopped: "已停止" };
  statusText.textContent = labels[status.status] ?? status.status;
  statusDot.className = `status-dot ${status.status}`;
  progressText.textContent = `${status.processed || 0} / ${status.total || 0}`;
  progressBar.style.width = status.total ? `${Math.round((status.processed / status.total) * 100)}%` : "0%";
  currentField.textContent = status.currentLabel || "将识别当前页面，并从最上方字段开始。";
  resultText.textContent = `资料值 ${status.profileEntries || 0} 项 · 控件 ${status.detected || 0} 个 · 标签 ${status.labeled || 0} 个 · 匹配 ${status.matched || 0} 项 · 已有 ${status.skippedExisting || 0} 项`;
  const uploadedAttachments = Object.values(status.attachments || {})
    .filter((attachment) => attachment?.status === "uploaded");
  if (uploadedAttachments.length) resultText.textContent += ` · 已上传 ${uploadedAttachments.length} 份附件`;
  updateReviewPanel(status);
  const fillingActive = ["running", "paused"].includes(status.status);
  const workflowActive = fillingActive || ["reviewing", "preparing", "prepared"].includes(status.status);
  startButton.disabled = workflowActive;
  pauseButton.disabled = !fillingActive;
  stopButton.disabled = !workflowActive;
  pauseButton.textContent = status.status === "paused" ? "继续" : "暂停";
}

function diagnosticMessage(status) {
  if (!status.profileEntries) return "资料页没有可填写的内容，请先补充并保存资料。";
  if (!status.detected) return "此页面区域没有检测到表单控件。";
  if (!status.matched) return `检测到 ${status.detected} 个控件，但字段标签没有匹配；请把页面截图发给我补规则。`;
  if (!status.total && status.skippedExisting) return `已识别 ${status.matched} 个字段，但它们都有内容；如需重填，请勾选“覆盖网页中已有内容”。`;
  if (!status.total) return "已识别字段，但资料中没有对应的非空值。";
  return "已开始逐项填写。关闭弹窗不会中断。";
}

async function inspectFrames(tabId, profile, options) {
  const injectionResults = await injectScripts(tabId);
  const frameIds = [...new Set((injectionResults || []).map((result) => result.frameId ?? 0))];
  if (!frameIds.length) frameIds.push(0);
  const prepared = await Promise.all(frameIds.map(async (frameId) => {
    try {
      const status = await send(tabId, "OFFER_AUTOFILL_INSPECT", { profile, options }, frameId);
      return { frameId, status };
    } catch {
      return null;
    }
  }));
  return prepared.filter(Boolean).sort((a, b) =>
    (b.status.total - a.status.total) ||
    (b.status.matched - a.status.matched) ||
    (b.status.detected - a.status.detected)
  );
}

async function start() {
  try {
    setMessage("正在识别页面字段…");
    const tab = await getActiveTab();
    const profile = await loadProfile();
    if (!profile) {
      setMessage("还没有简历资料，请先点击右上角“资料”进行填写。", true);
      return;
    }
    const attachments = await loadAttachments();
    const options = {
      delay: Number(delaySelect.value),
      overwrite: overwriteCheckbox.checked,
      autoUpload: document.querySelector("#auto-upload-attachment").checked,
      attachments
    };
    const frames = await inspectFrames(tab.id, profile, options);
    if (!frames.length) throw new Error("无法读取当前页面中的表单区域。");
    activeFrameId = frames[0].frameId;
    const status = await send(tab.id, "OFFER_AUTOFILL_START", { profile, options }, activeFrameId);
    applyStatus(status);
    if (status.status === "reviewing") {
      setMessage(REVIEW_NOTICE);
    } else {
      setMessage(diagnosticMessage(status), !status.total && !status.skippedExisting);
    }
  } catch (error) {
    setMessage(error.message || "无法启动填写。", true);
  }
}

async function togglePause() {
  if (!activeTabId) return;
  try {
    const type = lastStatus === "paused" ? "OFFER_AUTOFILL_RESUME" : "OFFER_AUTOFILL_PAUSE";
    applyStatus(await send(activeTabId, type));
  } catch (error) {
    setMessage(error.message, true);
  }
}

async function stop() {
  if (!activeTabId) return;
  try {
    applyStatus(await send(activeTabId, "OFFER_AUTOFILL_STOP"));
    setMessage("已停止，后续点击和写入已取消。");
  } catch (error) {
    setMessage(error.message, true);
  }
}

async function reviewAction(type) {
  if (!activeTabId) return;
  try {
    applyStatus(await send(activeTabId, type, {}, activeFrameId));
  } catch (error) {
    setMessage(error.message, true);
  }
}

async function pollStatus() {
  if (!activeTabId) return;
  try {
    applyStatus(await send(activeTabId, "OFFER_AUTOFILL_STATUS"));
  } catch {}
}

startButton.addEventListener("click", start);
pauseButton.addEventListener("click", togglePause);
stopButton.addEventListener("click", stop);
document.querySelector("#review-prev").addEventListener("click", () => void reviewAction("OFFER_AUTOFILL_REVIEW_PREVIOUS"));
document.querySelector("#review-next").addEventListener("click", () => void reviewAction("OFFER_AUTOFILL_REVIEW_NEXT"));
document.querySelector("#review-continue").addEventListener("click", () => void reviewAction("OFFER_AUTOFILL_REVIEW_CONTINUE"));
optionsButton.addEventListener("click", () => chrome.runtime.openOptionsPage());

async function restoreStatus() {
  try {
    const tab = await getActiveTab();
    const results = await injectScripts(tab.id);
    const frameIds = [...new Set((results || []).map((result) => result.frameId ?? 0))];
    const statuses = await Promise.all(frameIds.map(async (frameId) => {
      try { return { frameId, status: await send(tab.id, "OFFER_AUTOFILL_STATUS", {}, frameId) }; }
      catch { return null; }
    }));
    const best = statuses.filter(Boolean).sort((a, b) => {
      const rank = { reviewing: 5, running: 4, paused: 3, preparing: 2, completed: 1, stopped: 0, idle: 0 };
      return (rank[b.status.status] - rank[a.status.status]) || (b.status.total - a.status.total);
    })[0];
    if (best) {
      activeFrameId = best.frameId;
      applyStatus(best.status);
    }
  } catch {}
}

void restoreStatus();

window.setInterval(pollStatus, 600);
})();
