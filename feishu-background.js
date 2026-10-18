(() => {
'use strict';
const call = action => new Promise((resolve, reject) => action(value => {
  const error = chrome.runtime.lastError; error ? reject(new Error(error.message)) : resolve(value);
}));
const service = globalThis.OfferFeishuService.createService({
  vault: globalThis.OfferFeishuVault.createVault(),
  get: keys => call(done => chrome.storage.local.get(keys, done)),
  set: values => call(done => chrome.storage.local.set(values, done)),
  remove: keys => call(done => chrome.storage.local.remove(keys, done)),
  hasPermission: () => call(done => chrome.permissions.contains({ origins: [globalThis.OfferFeishu.PERMISSION] }, done)),
  clientFactory: (config, options) => globalThis.OfferFeishu.createClient(config, options)
});
const jobs = globalThis.OfferFeishuJobs.createJobs({ service,
  get: keys => call(done => chrome.storage.local.get(keys, done)),
  set: values => call(done => chrome.storage.local.set(values, done))
});
function trusted(sender) {
  if (sender.id !== chrome.runtime.id || sender.url?.split(/[?#]/)[0] !== chrome.runtime.getURL('feishu.html')) throw new Error('请在插件的好友共享页操作。');
}
const handlers = {
  OFFER_FEISHU_STATE: (_payload, sender) => { trusted(sender); return jobs.state(); },
  // Explicit copy action only. Do not put the secret-bearing result into jobs/state.
  OFFER_FEISHU_INVITE: (_payload, sender) => { trusted(sender); return service.invite(); }
};
for (const [type, action] of Object.entries({ CONNECT: p => service.connect(p),
  SYNC: () => service.sync(), REFRESH: () => service.sync(),
  WITHDRAW: () => service.withdraw(), FORGET: () => service.forget() })) {
  handlers['OFFER_FEISHU_' + type] = (payload, sender) => { trusted(sender); return jobs.start(type, payload, action); };
}
globalThis.OfferMessages.listen(handlers, ['popup']);
let timer, pending = false;
function autoSync() {
  // Coalesce quick edits, and rerun once if edits arrived while a sync was in flight.
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (pending) { autoSync(); return; }
    pending = true;
    void service.sync({ automatic: true }).catch(() => {}).finally(() => { pending = false; });
  }, 1500);
}
chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && changes.offerCompanyBookmarks) autoSync(); });
chrome.runtime.onStartup?.addListener(autoSync);
chrome.permissions.onRemoved.addListener(permissions => {
  if (permissions.origins?.some(origin => origin === 'https://*/*' || origin === globalThis.OfferFeishu.PERMISSION)) service.cancel();
});
})();
