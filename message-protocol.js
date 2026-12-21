(() => {
if (globalThis.OfferMessages) return;
const VERSION = 1;
const sources = new Set(['background', 'content', 'popup']);
const fail = (code, message) => Object.assign(new Error(message), { code });
let sequence = 0;
function request(source, type, payload = {}, { tabId, frameId = 0, timeout = 35000 } = {}) {
  const message = { channel: 'offerrich', version: VERSION, source,
    requestId: `${Date.now()}-${++sequence}-${Math.random().toString(36).slice(2)}`, type, payload, deadline: Date.now() + timeout };
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error, value) => {
      if (settled) return;
      settled = true; clearTimeout(timer);
      error ? reject(error) : resolve(value);
    };
    const timer = setTimeout(() => finish(fail('TIMEOUT', '请求超时，请检查当前状态后重试；网页操作不会自动重复。')), timeout);
    const callback = response => {
      const error = chrome.runtime.lastError;
      if (error) return finish(fail('CONNECTION_FAILED', error.message));
      if (response?.channel !== message.channel || response?.version !== VERSION || response?.requestId !== message.requestId)
        return finish(fail('INVALID_RESPONSE', '页面通信版本不一致，请刷新网页后重试。'));
      response.ok ? finish(null, response.result) : finish(fail(response.error?.code || 'FAILED', response.error?.message || '请求失败'));
    };
    try {
      if (tabId !== undefined) chrome.tabs.sendMessage(tabId, message, { frameId }, callback);
      else chrome.runtime.sendMessage(message, callback);
    } catch (error) { finish(error); }
  });
}
function listen(handlers, allowedSources) {
  const seen = new Map();
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (message?.channel !== 'offerrich' || !Object.hasOwn(handlers, message.type)) return false;
    const reply = (ok, result, error) => respond({ channel: 'offerrich', version: VERSION, requestId: message.requestId, ok, result, error });
    if (sender?.id !== chrome.runtime.id || !sources.has(message.source) || !allowedSources.includes(message.source)
      || message.version !== VERSION || typeof message.requestId !== 'string' || !message.requestId || message.requestId.length > 160
      || !Number.isFinite(message.deadline) || message.deadline < Date.now() || message.deadline > Date.now() + 120000
      || !message.payload || typeof message.payload !== 'object' || Array.isArray(message.payload)) {
      reply(false, undefined, { code: 'INVALID_REQUEST', message: '请求来源或版本不匹配，请刷新网页。' });
      return false;
    }
    for (const [key, deadline] of seen) if (deadline < Date.now()) seen.delete(key);
    const key = JSON.stringify([sender.tab?.id, sender.frameId, sender.documentId, message.requestId]);
    if (seen.has(key) || seen.size >= 512) {
      reply(false, undefined, { code: 'DUPLICATE_OR_BUSY', message: '请求已处理或正在处理，请检查当前状态。' });
      return false;
    }
    seen.set(key, message.deadline);
    Promise.resolve().then(() => handlers[message.type](message.payload, sender)).then(
      result => reply(true, result),
      error => reply(false, undefined, { code: error?.code || 'FAILED', message: error?.message || '请求失败' })
    );
    return true;
  });
}
globalThis.OfferMessages = Object.freeze({ VERSION, request, listen });
})();
