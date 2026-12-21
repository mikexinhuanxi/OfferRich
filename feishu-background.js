(() => {
'use strict';
const call = action => new Promise((resolve, reject) => action(value => {
  const error = chrome.runtime.lastError; error ? reject(new Error(error.message)) : resolve(value);
}));
function keepAlive() {
  // Only active work extends the MV3 lifetime; no page polling is required.
  // A hard ceiling also releases it if local storage unexpectedly hangs.
  const pulse = () => { void call(done => chrome.runtime.getPlatformInfo(done)).catch(() => {}); };
  const interval = setInterval(pulse, 20000);
  const stop = () => { clearInterval(interval); clearTimeout(limit); };
  const limit = setTimeout(stop, 180000);
  pulse();
  return stop;
}
const personal = globalThis.OfferPersonalFeishu;
const sharedVault = globalThis.OfferFeishuVault.createVault();
const personalVault = globalThis.OfferFeishuVault.createVault(undefined, 'offerrich-personal-feishu-vault');
const deps = {
  keepAlive,
  sharedVault,
  get: keys => call(done => chrome.storage.local.get(keys, done)),
  set: values => call(done => chrome.storage.local.set(values, done)),
  remove: keys => call(done => chrome.storage.local.remove(keys, done)),
  hasPermission: () => call(done => chrome.permissions.contains({ origins: [globalThis.OfferFeishu.PERMISSION] }, done)),
  clientFactory: (config, options) => globalThis.OfferFeishu.createClient(config, options)
};
const service = globalThis.OfferFeishuService.createService({
  ...deps, vault: sharedVault,
  checkSeparation: async config => personal.assertSeparate(config, await personalVault.get())
});
const jobs = globalThis.OfferFeishuJobs.createJobs({ service,
  get: keys => call(done => chrome.storage.local.get(keys, done)),
  set: values => call(done => chrome.storage.local.set(values, done))
});
function trusted(sender) {
  if (sender.id !== chrome.runtime.id || sender.url?.split(/[?#]/)[0] !== chrome.runtime.getURL('feishu.html')) throw new Error('请在插件的岗位共享页操作。');
}
const checks = globalThis.OfferFeishu.createChecks(service);
const handlers = {
  OFFER_FEISHU_CHECK: (payload, sender) => { trusted(sender); return checks.start(payload, sender); },
  OFFER_FEISHU_CHECK_STATUS: (payload, sender) => { trusted(sender); return checks.status(payload, sender); },
  OFFER_FEISHU_STATE: (_payload, sender) => { trusted(sender); return jobs.state(); },
  // Encrypt before replying. Never persist invitations in jobs/state.
  OFFER_FEISHU_INVITE: (_payload, sender) => { trusted(sender); return service.invite(); }
};
for (const [type, action] of Object.entries({ CONNECT: p => service.connect(p),
  SYNC: () => service.sync(), REFRESH: () => service.sync(),
  WITHDRAW: () => service.withdraw(), FORGET: () => service.forget() })) {
  handlers['OFFER_FEISHU_' + type] = (payload, sender) => { trusted(sender); return jobs.start(type, payload, action); };
}
personal?.register({
  ...deps, vault: personalVault,
  embedVault: globalThis.OfferFeishuVault.createVault(undefined, 'offerrich-feishu-embed')
}, handlers);
globalThis.OfferMessages.listen(handlers, ['popup']);
let timer, pending = false;
function autoSync(delay = 0) {
  // Coalesce quick edits, and rerun once if edits arrived while a sync was in flight.
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (pending) { autoSync(); return; }
    pending = true;
    void jobs.state().then(snapshot => {
      // Recover stale running jobs before any automatic network activity.
      if (snapshot.job?.phase !== 'interrupted') return service.sync({ automatic: true });
    }).catch(() => {}).finally(() => { pending = false; });
  }, Math.max(1500, delay));
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.offerCompanyBookmarks) {
    autoSync(globalThis.OfferCompanyBookmarks?.bookmarkSyncDelay?.(changes.offerCompanyBookmarks.newValue));
  }
});
chrome.runtime.onStartup?.addListener(autoSync);
chrome.permissions.onRemoved.addListener(permissions => {
  if (permissions.origins?.some(origin => origin === 'https://*/*' || origin === globalThis.OfferFeishu.PERMISSION)) service.cancel();
});
})();
