(() => {
const { originOf, permissionFor, createVault } = globalThis.OfferLoginVault;
const vault = createVault();
const scriptId = 'offerrich-login-autofill';
const files = ['message-protocol.js', 'content/login-autofill.js'];
const call = action => new Promise((resolve, reject) => action(result => {
  const error = chrome.runtime.lastError;
  error ? reject(new Error(error.message)) : resolve(result);
}));
const trusted = sender => {
  if (sender.url?.split(/[?#]/)[0] !== chrome.runtime.getURL('login-accounts.html')) throw new Error('请在扩展的登录账号窗口管理账号。');
};
let syncQueue = Promise.resolve();
function sync() {
  const work = async () => {
    const matches = [];
    for (const account of await vault.list()) {
      const pattern = permissionFor(account.origin);
      if (account.autoFill && await call(done => chrome.permissions.contains({ origins: [pattern] }, done))) matches.push(pattern);
    }
    const unique = [...new Set(matches)].sort();
    const registered = await call(done => chrome.scripting.getRegisteredContentScripts({ ids: [scriptId] }, done));
    if (!unique.length) {
      if (registered.length) await call(done => chrome.scripting.unregisterContentScripts({ ids: [scriptId] }, done));
    } else if (registered.length) {
      if (JSON.stringify([...registered[0].matches].sort()) !== JSON.stringify(unique))
        await call(done => chrome.scripting.updateContentScripts([{ id: scriptId, matches: unique }], done));
    } else await call(done => chrome.scripting.registerContentScripts([{
      id: scriptId, matches: unique, js: files, runAt: 'document_idle', allFrames: false, persistAcrossSessions: true
    }], done));
  };
  const result = syncQueue.then(work);
  syncQueue = result.catch(() => {});
  return result;
}
async function fillDocument(tabId, documentId, origin, automatic) {
  if (automatic && !await call(done => chrome.permissions.contains({ origins: [permissionFor(origin)] }, done)))
    return { filled: 0, reason: '网站权限已关闭。' };
  const account = await vault.get(origin);
  if (!account || automatic && !account.autoFill) return { filled: 0, reason: '此网站未开启自动填写。' };
  if (!documentId) return { filled: 0, reason: '无法确认当前网页，请刷新后重试。' };
  const results = await call(done => chrome.scripting.executeScript({
    target: { tabId, documentIds: [documentId] },
    func: value => globalThis.OfferLoginAutofill?.fill(value) || { filled: 0, reason: '请刷新网页后重试。' },
    args: [account]
  }, done));
  return results[0]?.result || { filled: 0, reason: '未找到登录表单。' };
}
globalThis.OfferMessages.listen({
  async OFFER_LOGIN_OPEN(_payload, sender) {
    const source = sender.url?.split(/[?#]/)[0];
    if (!(sender.tab?.id && sender.frameId === 0 && /^https?:/.test(sender.url)) && source !== chrome.runtime.getURL('index.html'))
      throw new Error('请从网页浮窗或设置页打开登录账号。');
    const query = sender.tab?.id && /^https?:/.test(sender.url) ? `?tabId=${sender.tab.id}` : '';
    await call(done => chrome.windows.create({ url: chrome.runtime.getURL(`login-accounts.html${query}`), type: 'popup', width: 620, height: 760 }, done));
    return {};
  },
  async OFFER_LOGIN_LIST(payload, sender) {
    trusted(sender);
    let currentOrigin = '';
    if (Number.isInteger(payload.tabId) && payload.tabId > 0) {
      try { currentOrigin = originOf((await call(done => chrome.tabs.get(payload.tabId, done))).url); } catch {}
    }
    return { accounts: await vault.list(), currentOrigin };
  },
  async OFFER_LOGIN_SAVE(payload, sender) {
    trusted(sender);
    if (payload.autoFill && !await call(done => chrome.permissions.contains({ origins: [permissionFor(payload.origin)] }, done)))
      throw new Error('尚未授权此网站，请关闭自动填写后保存，或重新授权。');
    await vault.save(payload);
    // Saving and registration are separate: a saved account must not be reported as lost if registration fails.
    try { await sync(); return { saved: true }; }
    catch { return { saved: true, warning: '账号已保存，自动填写初始化失败，请重启扩展后重试。' }; }
  },
  async OFFER_LOGIN_DELETE(payload, sender) {
    trusted(sender);
    await vault.remove(payload.origin);
    try { await sync(); } catch {}
    return { removed: true };
  },
  async OFFER_LOGIN_FILL(payload, sender) {
    trusted(sender);
    const origin = originOf(payload.origin);
    if (!Number.isInteger(payload.tabId) || payload.tabId <= 0) throw new Error('请从需要登录的网页打开账号管理。');
    const tab = await call(done => chrome.tabs.get(payload.tabId, done));
    if (originOf(tab.url) !== origin) throw new Error('当前网页与所选账号网站不一致，已取消填写。');
    const results = await call(done => chrome.scripting.executeScript({ target: { tabId: tab.id }, files }, done));
    return fillDocument(tab.id, results[0]?.documentId, origin, false);
  },
  async OFFER_LOGIN_AUTOFILL(_payload, sender) {
    if (!sender.tab?.id || sender.frameId !== 0) throw new Error('登录填写仅支持网页主框架。');
    const origin = originOf(sender.url);
    const tab = await call(done => chrome.tabs.get(sender.tab.id, done));
    if (originOf(tab.url) !== origin) throw new Error('网页已变化，已取消填写。');
    return fillDocument(sender.tab.id, sender.documentId, origin, true);
  }
}, ['content', 'popup']);
if (chrome.scripting.registerContentScripts) {
  const refresh = () => void sync().catch(() => {});
  refresh();
  chrome.runtime.onStartup?.addListener(refresh);
  chrome.runtime.onInstalled.addListener(refresh);
  chrome.permissions.onAdded.addListener(refresh);
  chrome.permissions.onRemoved.addListener(refresh);
}
})();
