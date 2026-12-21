importScripts("jev-mapping.js", "update-log.js", "message-protocol.js");

const Jev = globalThis.OfferJevMapping;
const { UPDATE_LOG_STORAGE_KEY, getUpdateLog } = globalThis.OfferUpdateLog;
const SCRIPT_FILES = [
  "message-protocol.js",
  "content/floating-ball.js",
  "attachment-schema.js",
  "resume-schema.js",
  "content/matcher.js", "content/page-dom.js", "content/task-planner.js", "content/site-mappings.js", "content/recruitment-systems.js", "content/control-adapters.js",
  "content/content.js",
  "company-bookmarks.js",
  "bookmark-notes.js",
  "qr-core.js",
  "content/qr-drop.js",
  "content/floating-ui.js"
];
const AI_CONFIG_KEY = "offerAiConfig";
const BALL_ENABLED_KEY = "offerFloatingBallEnabled";
const BALL_SCRIPT_ID = "offerrich-floating-ball";
const BALL_ORIGINS = ["http://*/*", "https://*/*"];
const BALL_FILES = ["message-protocol.js", "content/floating-ball.js"];
let ballSyncQueue = Promise.resolve();

function syncFloatingBall(injectExisting = false) {
  const work = async () => {
    const stored = await storageGet([BALL_ENABLED_KEY]);
    const granted = await chromeCall(done => chrome.permissions.contains({ origins: BALL_ORIGINS }, done));
    const enabled = stored[BALL_ENABLED_KEY] === true && granted;
    const scripts = await chromeCall(done => chrome.scripting.getRegisteredContentScripts({ ids: [BALL_SCRIPT_ID] }, done));
    if (!enabled && scripts.length) {
      await chromeCall(done => chrome.scripting.unregisterContentScripts({ ids: [BALL_SCRIPT_ID] }, done));
    } else if (enabled && !scripts.length) {
      await chromeCall(done => chrome.scripting.registerContentScripts([{
        id: BALL_SCRIPT_ID, matches: BALL_ORIGINS,
        excludeMatches: ["https://chromewebstore.google.com/*", "https://chrome.google.com/webstore/*", "https://microsoftedge.microsoft.com/*"],
        js: BALL_FILES, runAt: "document_idle", allFrames: false, persistAcrossSessions: true
      }], done));
    }
    if (!granted && stored[BALL_ENABLED_KEY] === true) await storageSet({ [BALL_ENABLED_KEY]: false });
    if (enabled && injectExisting) {
      const tabs = await chromeCall(done => chrome.tabs.query({}, done));
      await Promise.allSettled(tabs.filter(tab => tab.id && isFillableUrl(tab.url)).map(tab =>
        chromeCall(done => chrome.scripting.executeScript({ target: { tabId: tab.id }, files: BALL_FILES }, done))));
    }
    return { enabled };
  };
  const result = ballSyncQueue.then(work);
  ballSyncQueue = result.catch(error => console.warn("OfferRich 网页小球设置失败：", error));
  return result;
}

if (chrome.scripting.registerContentScripts) {
  void syncFloatingBall();
  chrome.runtime.onStartup?.addListener(() => void syncFloatingBall());
  chrome.runtime.onInstalled.addListener(() => void syncFloatingBall());
  chrome.permissions.onAdded.addListener(() => void syncFloatingBall());
  chrome.permissions.onRemoved.addListener(() => void syncFloatingBall());
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes[BALL_ENABLED_KEY]) void syncFloatingBall();
  });
}
const AI_CACHE_KEY = "offerAiMappingCache";
const GATE_POPUP = "popup/unsupported.html";
const STALE_PAGE_MESSAGE = "OfferRich 已更新。请刷新当前网申页面后重新打开插件；刷新前不会继续填写。";

function chromeCall(call) {
  return new Promise((resolve, reject) => {
    call((result) => {
      const error = chrome.runtime.lastError;
      error ? reject(new Error(error.message)) : resolve(result);
    });
  });
}

function storageGet(keys) {
  return chromeCall((done) => chrome.storage.local.get(keys, done));
}

function storageSet(values) {
  return chromeCall((done) => chrome.storage.local.set(values, done));
}

chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason !== "update") return;
  const version = chrome.runtime.getManifest().version;
  const updateLog = getUpdateLog(version);
  void storageSet({
    [UPDATE_LOG_STORAGE_KEY]: {
      ...updateLog,
      installedAt: Date.now()
    }
  }).then(() => chrome.runtime.openOptionsPage()).catch((error) => {
    console.warn("OfferRich 更新日志打开失败：", error);
  });
});

function hashText(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function sanitizeAiContext(context) { return Jev.sanitizeContext(context); }

async function matchFieldsWithAi(rawContext) {
  const stored = await storageGet([AI_CONFIG_KEY, AI_CACHE_KEY]);
  const config = stored[AI_CONFIG_KEY] || {};
  // 旧服务商配置与密钥不迁移成 Jev，避免误发到新服务。
  if (config.provider !== "jev" || !config.enabled) return { mappings: [], sectionMappings: [], disabled: true };
  if (!config.accessToken) throw new Error("请先配置 Jev API Key");
  const context = sanitizeAiContext(rawContext);
  const fingerprint = JSON.stringify(context);
  const cacheKey = `${Jev.PROMPT_VERSION}:${Jev.MODEL}:${hashText(fingerprint)}`;
  const cache = stored[AI_CACHE_KEY] || {};
  const saved = cache[cacheKey];
  if (saved?.fingerprint === fingerprint && Date.now() - saved.createdAt >= 0 && Date.now() - saved.createdAt < 86400000) {
    return { ...saved.result, cached: true };
  }
  const result = await Jev.request(context, { apiKey: config.accessToken });
  const nextCache = { ...cache, [cacheKey]: { fingerprint, createdAt: Date.now(), result } };
  const keys = Object.keys(nextCache);
  for (const oldKey of keys.slice(0, Math.max(0, keys.length - 30))) delete nextCache[oldKey];
  // 缓存失败不丢弃本次已验证的识别结果。
  try { await storageSet({ [AI_CACHE_KEY]: nextCache }); } catch { console.warn("Jev 本地缓存未保存"); }
  return result;
}

async function testJevConnection() {
  const stored = await storageGet([AI_CONFIG_KEY]);
  const config = stored[AI_CONFIG_KEY];
  if (config?.provider !== "jev" || !config.accessToken) throw new Error("请先保存 Jev API Key");
  const result = await Jev.request({ fields: [{ entryKey: "basicInfo.0.email", sectionId: "basicInfo", section: "基本信息",
    fieldId: "email", label: "电子邮箱", fieldType: "text" }], targets: [{ targetIndex: 0, label: "电子邮箱",
    section: "基本信息", controlType: "text", inputType: "email" }], pageSections: [], repeatableSections: [] },
    { apiKey: config.accessToken });
  if (result.mappings.length !== 1) throw new Error("接口已连接，但测试字段未达到自动识别阈值");
  return { ok: true, provider: "jev", model: Jev.MODEL };
}

function isFillableUrl(url) {
  try {
    const parsed = new URL(url);
    return /^https?:$/.test(parsed.protocol) && !['chromewebstore.google.com', 'microsoftedge.microsoft.com'].includes(parsed.hostname)
      && !(parsed.hostname === 'chrome.google.com' && parsed.pathname.startsWith('/webstore'));
  } catch { return false; }
}

async function pageRuntimeState(tabId) {
  const results = await chromeCall((done) => chrome.scripting.executeScript({
    target: { tabId },
    func: () => {
      const host = document.getElementById("offer-sequential-autofill-overlay");
      return {
        moduleLoaded: Boolean(globalThis.OfferResumeSchema || globalThis.OfferFieldMatcher || globalThis.OfferPageDom || globalThis.OfferControlAdapters),
        runtimeLoaded: Boolean(globalThis.__OfferSequentialAutofillLoaded || globalThis.OfferAutofillRuntime),
        uiLoaded: Boolean(globalThis.__OfferFloatingUiLoaded || host),
        // 页面留下的同名 DOM 不能证明当前扩展上下文仍有消息接收端。
        ready: Boolean(globalThis.__OfferSequentialAutofillLoaded && globalThis.OfferAutofillRuntime
          && globalThis.__OfferFloatingUiLoaded && globalThis.OfferMessages && globalThis.OfferResumeSchema
          && globalThis.OfferCompanyBookmarks && globalThis.OfferBookmarkNotes && globalThis.OfferQr && globalThis.OfferQrDrop
          && globalThis.OfferFloatingBall && document.getElementById("offer-floating-ball")),
        bundleVersion: String(globalThis.__OfferRichBundleVersion || ""),
        runtimeVersion: String(globalThis.__OfferRichRuntimeVersion || ""),
        uiVersion: String(globalThis.__OfferFloatingUiVersion || host?.dataset?.offerVersion || "")
      };
    }
  }, done));
  return results?.[0]?.result || {};
}

function runtimeIsStale(state) {
  const expected = chrome.runtime.getManifest().version;
  return state.moduleLoaded && state.bundleVersion !== expected
    || state.runtimeLoaded && state.runtimeVersion !== expected
    || state.uiLoaded && state.uiVersion !== expected;
}

async function showStalePageNotice(tabId) {
  await chromeCall((done) => chrome.scripting.executeScript({
    target: { tabId },
    args: [STALE_PAGE_MESSAGE],
    func: (message) => {
      try { globalThis.OfferAutofillRuntime?.stop?.(); } catch {}
      const staleHost = document.getElementById("offer-sequential-autofill-overlay");
      if (staleHost) staleHost.style.display = "none";
      let notice = document.getElementById("offer-autofill-version-notice");
      if (!notice) {
        notice = document.createElement("div");
        notice.id = "offer-autofill-version-notice";
        notice.setAttribute("data-offer-ui", "");
        notice.style.cssText = "position:fixed;right:20px;top:20px;z-index:2147483647;max-width:380px;padding:14px 16px;background:#fff8e8;color:#875b0b;border:1px solid #e6c978;border-radius:10px;font:14px/1.6 -apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;box-shadow:0 8px 28px #0002";
        document.documentElement.append(notice);
      }
      notice.textContent = message;
    }
  }, done));
}

async function injectAndToggleFloatingUi(tabId, showOnly = false) {
  const state = await pageRuntimeState(tabId);
  if (runtimeIsStale(state)) {
    await showStalePageNotice(tabId);
    throw new Error(STALE_PAGE_MESSAGE);
  }
  if (!state.ready) {
    await chromeCall((done) => chrome.scripting.executeScript({
      target: { tabId },
      files: SCRIPT_FILES
    }, done));
  }
  await globalThis.OfferMessages.request('background', showOnly ? 'OFFER_FLOATING_UI_SHOW' : 'OFFER_FLOATING_UI_TOGGLE', {}, { tabId });
}

async function openGatePopup(tabId) {
  const url = `${GATE_POPUP}?tabId=${tabId}`;
  try {
    await chromeCall(done => chrome.action.setPopup({ tabId, popup: url }, done));
    await chrome.action.openPopup();
    return;
  } catch {}
  try {
    await chromeCall((done) => chrome.windows.create({
      url,
      type: "popup",
      width: 404,
      height: 340
    }, done));
  } catch (error) {
    console.warn("OfferRich 引导弹窗打开失败：", error);
  }
}

chrome.action.onClicked.addListener(async (tab) => {
  if (!tab.id) return;
  if (!isFillableUrl(tab.url)) {
    await openGatePopup(tab.id);
    return;
  }
  try {
    await injectAndToggleFloatingUi(tab.id);
  } catch (error) {
    console.warn("OfferRich 浮窗打开失败：", error);
    await openGatePopup(tab.id);
  }
});

globalThis.OfferMessages.listen({
  async OFFER_FLOATING_BALL_SYNC(_message, sender) {
    if (sender.url?.split(/[?#]/)[0] !== chrome.runtime.getURL("index.html")) throw new Error("请在设置页修改网页小球。");
    return syncFloatingBall(true);
  },
  async OFFER_FLOATING_BALL_OPEN(_message, sender) {
    if (!sender.tab?.id || sender.frameId !== 0 || !isFillableUrl(sender.url)) throw new Error("当前页面无法打开填写面板。");
    await injectAndToggleFloatingUi(sender.tab.id, true);
    return { visible: true };
  },
  // 名称仅用于浮窗展示。清单和快照分两次保存，写入中断时不能把新名称贴到旧资料上。
  async OFFER_PROFILE_LABEL() {
    const { offerResumeProfiles: library, offerResumeProfile: snapshot } =
      await storageGet(["offerResumeProfiles", "offerResumeProfile"]);
    const source = Array.isArray(library?.items) && library.items.find(item => item?.id === library.defaultResumeId);
    const same = snapshot && source && JSON.stringify(source.profile) === JSON.stringify(snapshot);
    return { name: same && typeof source.name === "string" ? source.name : "" };
  },
  async OFFER_OPEN_OPTIONS() { await chrome.runtime.openOptionsPage(); return {}; },
  async OFFER_AI_MATCH(message) { return { ok: true, ...await matchFieldsWithAi(message.context) }; },
  async OFFER_AI_TEST() { return testJevConnection(); },
  async OFFER_AI_STATUS() {
    const stored = await storageGet([AI_CONFIG_KEY]);
    const config = stored[AI_CONFIG_KEY] || {};
    return { enabled: config.provider === "jev" && config.enabled === true,
      configured: config.provider === "jev" && Boolean(config.accessToken), provider: "jev", model: Jev.MODEL };
  },
  async OFFER_PROBE_TAB(message) {
    const tab = Number.isInteger(message.tabId) && message.tabId > 0
      ? await chromeCall(done => chrome.tabs.get(message.tabId, done))
      : (await chromeCall(done => chrome.tabs.query({ active: true, currentWindow: true }, done)))[0];
    if (!tab?.id || !isFillableUrl(tab.url)) return { supported: false, state: 'unsupported' };
    if (tab.status === 'loading') return { supported: false, state: 'loading' };
    await injectAndToggleFloatingUi(tab.id, true);
    try {
      await chromeCall((done) => chrome.action.setPopup({ tabId: tab.id, popup: "" }, done));
    } catch {}
    return { supported: true, state: 'ready' };
  }
}, ['content', 'popup']);

importScripts('login-vault.js', 'login-background.js');
importScripts('vendor/jsqr/jsQR.js', 'qr-core.js', 'qr-background.js');

importScripts('company-bookmarks.js', 'feishu-core.js', 'feishu-personal.js', 'feishu-vault.js', 'feishu-service.js', 'feishu-jobs.js', 'feishu-background.js');
