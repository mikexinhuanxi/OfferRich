(() => {
'use strict';
const F = globalThis.OfferFeishu, B = globalThis.OfferCompanyBookmarks;
const $ = selector => document.querySelector(selector);
const preview = $('#image-preview');
const previewImage = $('#image-preview-image');
let previewTrigger = null, backdropPressed = false;
for (const trigger of document.querySelectorAll('[data-shot-preview]')) {
  trigger.addEventListener('click', () => {
    const source = trigger.querySelector('img');
    previewTrigger = trigger;
    previewImage.src = source.currentSrc || source.src;
    previewImage.alt = source.alt;
    $('#image-preview-caption').textContent = source.alt;
    if (!preview.open) preview.showModal();
    document.body.classList.toggle('image-preview-open', true);
  });
}
$('#image-preview-close').addEventListener('click', () => preview.close());
preview.addEventListener('cancel', event => { event.preventDefault(); preview.close(); });
preview.addEventListener('pointerdown', event => { backdropPressed = event.target === preview; });
preview.addEventListener('click', event => {
  if (backdropPressed && event.target === preview) preview.close();
  backdropPressed = false;
});
preview.addEventListener('close', () => {
  document.body.classList.toggle('image-preview-open', false);
  previewImage.removeAttribute('src');
  previewImage.alt = '';
  $('#image-preview-caption').textContent = '';
  backdropPressed = false;
  previewTrigger?.focus({ preventScroll: true });
  previewTrigger = null;
});
const { channelLost: connectionError, reloadHelp, requestApiAccess, inspectConnection } = globalThis.OfferFeishuCheck;
const backgroundRequest = (type, payload = {}, timeout = 10000) => globalThis.OfferMessages.request('popup', 'OFFER_FEISHU_' + type, payload, { timeout });
async function request(type, payload = {}) {
  const operationId = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
  let response;
  try { response = await backgroundRequest(type, type === 'STATE' ? payload : { ...payload, operationId }); }
  catch (error) {
    if (!connectionError(error)) throw error;
    // An accepted mutation may outlive its reply port. Only inspect; never resend it.
    if (type !== 'STATE') {
      try { const snapshot = await backgroundRequest('STATE'); if (snapshot.job?.id === operationId) response = { accepted: true, operationId }; } catch {}
    }
    if (!response) throw new Error('插件后台连接中断。请在扩展管理页重新加载 OfferRich，再重新打开岗位共享页；无需重做飞书授权。');
  }
  if (!response?.accepted) return response;
  return waitForJob(operationId);
}
async function waitForJob(operationId) {
  const deadline = Date.now() + 110000;
  let failures = 0;
  while (Date.now() < deadline) {
    const snapshot = await backgroundRequest('STATE').catch(error => {
      if (connectionError(error) && ++failures < 3) return null;
      throw new Error(connectionError(error) ? '插件后台连接中断。请重新加载 OfferRich 并重新打开本页，随后手动重试；已完成的飞书操作会在下次核对。' : error.message);
    });
    if (snapshot) {
      failures = 0;
      if (snapshot.job?.id !== operationId) throw new Error('后台任务已变化，请重新打开本页核对共享状态。');
      if (snapshot.job.phase === 'done') return snapshot;
      if (['failed', 'interrupted'].includes(snapshot.job.phase)) throw new Error(snapshot.job.message || '操作中断，请核对后重试。');
    }
    await new Promise(resolve => setTimeout(resolve, 800));
  }
  throw new Error('操作尚未完成，请重新打开本页核对状态；不会自动重复提交。');
}
let state = {}, local = [], sourceRows = [], busy = false, lastRefresh = 0;
function message(value, error = false, tone = 'ready') {
  $('#notice').hidden = !error && Boolean(state.config) && (tone === 'busy' || tone === 'success');
  $('#notice').textContent = value;
  $('#notice').dataset.tone = error ? 'error' : tone;
  $('#notice').classList.toggle('error', error);
}
const call = action => new Promise((resolve, reject) => action(value => {
  const error = chrome.runtime.lastError; error ? reject(new Error(error.message)) : resolve(value);
}));
async function loadLocal() {
  const values = await call(done => chrome.storage.local.get(B.STORAGE_KEY, done));
  if (values[B.STORAGE_KEY] !== undefined && !Array.isArray(values[B.STORAGE_KEY])) throw new Error('本地投递记录格式异常，请回到投递页检查。');
  sourceRows = values[B.STORAGE_KEY] || [];
  local = sourceRows.map(row => B.normalizeBookmark(row, 0));
  guide.updateCount();
}
function displayTime(at) {
  const date = new Date(at);
  const time = date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
  return date.toDateString() === new Date().toDateString() ? time : date.toLocaleDateString('zh-CN') + ' ' + time;
}
function recoveryAction() {
  if (state.job?.type === 'FORGET') return '重试清除本机配置';
  if (!state.config || state.job?.type === 'CONNECT') return '继续连接';
  if (state.config.disconnecting || state.job?.type === 'WITHDRAW') return '重试撤回并退出';
  return '重新核对并同步';
}
function showRecovery() {
  message(`上次共享操作未完成，后台现已恢复。请点击「${recoveryAction()}」；已完成的飞书操作可能保留，重试时会先核对记录。`, false, 'warning');
}
const comparison = globalThis.OfferCompanyComparison();
const setup = $('#setup'), form = $('#connect-form');
let editing = false, refreshing = false, failedRefresh = false;
function editSettings(open) {
  editing = open;
  form.hidden = Boolean(state.config) && !editing;
  $('#edit-settings').setAttribute('aria-expanded', String(editing));
  $('#edit-settings').textContent = editing ? '收起修改' : '修改连接、昵称和共享范围';
  if (open) guide.resume();
}
function resetSetup() {
  guide.reset(state.config);
  setup.open = !state.config;
  $('#exit-options').open = false;
  editSettings(false);
}
function expanded() {
  $('#share-settings').setAttribute('aria-expanded', String(setup.open));
}
setup.addEventListener('toggle', expanded);
$('#share-settings').addEventListener('click', () => {
  setup.open = !setup.open;
  expanded();
  if (setup.open && state.config?.disconnecting) $('#exit-options').open = true;
});
$('#edit-settings').addEventListener('click', () => {
  if (!busy && !guide.checking) editSettings(!editing);
});

function render() {
  const { config, status, job } = state;
  const interrupted = job?.phase === 'interrupted';
  $('#job-recovery').hidden = !interrupted;
  $('#retry-job').textContent = recoveryAction();
  $('#retry-job').disabled = busy;
  setup.hidden = false;
  setup.dataset.connected = String(Boolean(config));
  $('#setup-title').textContent = config ? '共享设置' : '连接共享表格';
  $('#share-intro').hidden = Boolean(config);
  $('#connection-status').hidden = $('#share-actions').hidden = $('#manage').hidden = $('#connected').hidden = !config;
  $('#connection-label').textContent = config ? (config.disconnecting ? '撤回退出未完成' : '自动共享已开启') : '先检查连接，确认后再共享';
  const cache = config && state.cache?.base === config.base && state.cache?.table === config.table ? state.cache : null;
  const hasFriends = comparison(config, cache, local);
  if (!config) {
    $('#open-table').removeAttribute('href');
    $('#sharing-member').textContent = '';
    return;
  }
  $('#open-table').href = config.url + '?table=' + encodeURIComponent(config.table);
  $('#sharing-member').textContent = '我的昵称 · ' + config.name;
  $('#sharing-state').textContent = config.disconnecting ? '撤回退出尚未完成，请重试撤回，或重新连接恢复共享。'
    : '自动共享已投递及后续阶段的公司名，含已结束和已归档的投递。' + (config.shareCollected ? '同时共享仅收藏的公司。' : '不共享仅收藏的公司。');
  const loading = refreshing || status?.busy;
  const failed = failedRefresh || status?.failed || status?.quota || status?.policy;
  $('#sync').disabled = Boolean(busy || loading || config.disconnecting);
  $('#sync-state').textContent = config.disconnecting ? '撤回未完成' : interrupted ? '操作中断'
    : loading ? '同步中…' : failed ? (cache ? '更新失败，显示缓存' : '同步失败') : '已连接';
  $('#sync-state').dataset.tone = config.disconnecting || interrupted ? 'warning' : loading ? 'busy' : failed ? 'error' : 'success';
  $('#freshness').textContent = cache?.at ? '上次同步 ' + displayTime(cache.at) : '';
  $('#waiting').hidden = hasFriends;
  $('#open-invite').hidden = !hasFriends || Boolean(config.disconnecting) || interrupted;
  $('#empty-invite').hidden = hasFriends || !cache || Boolean(config.disconnecting) || interrupted;
  if (!hasFriends) {
    $('#waiting-title').textContent = config.disconnecting ? '正在退出共享' : interrupted ? '请先处理上次操作'
      : cache ? '还没有好友的公司记录' : loading ? '正在获取公司清单…' : '还未获取公司清单';
    $('#empty').textContent = config.disconnecting ? '在「共享设置」中重试撤回，或重新连接恢复共享。'
      : interrupted ? '请按上方提示核对后重试。' : !cache ? (loading ? '连接成功后会自动显示对比结果。' : '请检查连接后点击「同步并刷新」。')
      : '邀请好友加入同一张表。双方各共享至少一条记录后，点击「同步并刷新」即可对比。';
  }
}
async function run(work, report = false) {
  if (busy || guide.checking) return;
  // 同步不影响浏览、筛选、切换页签或关闭教程。
  const buttons = document.querySelectorAll('#connect-form button:not([data-shot-preview], :disabled), #sync, #edit-settings, #withdraw, #forget, #open-invite, #empty-invite, #invite');
  busy = true; buttons.forEach(button => { button.disabled = true; });
  try { await work(); }
  catch (error) {
    message(error.message || '操作失败，请重试。', true);
    try { state = await request('STATE'); } catch {}
    if (report) throw error;
  }
  finally { busy = false; buttons.forEach(button => { button.disabled = false; }); render(); }
}
async function refresh() {
  refreshing = true;
  failedRefresh = false;
  message('正在同步自己的公司并获取好友清单，已有结果仍可查看…', false, 'busy');
  render();
  try {
    await loadLocal();
    state = await request('SYNC');
    lastRefresh = Date.now();
    message(state.status?.message || '已更新好友清单。', state.status?.failed, state.status?.busy ? 'busy' : 'success');
  } catch (error) {
    failedRefresh = true;
    throw error;
  } finally { refreshing = false; }
}
const guide = globalThis.OfferShareSetup({
  getLocal: () => sourceRows,
  isBusy: () => busy,
  async inspect(payload) {
    try {
      if (!await requestApiAccess()) throw new Error('还没有允许访问飞书。再点「检查连接」，在浏览器提示中选择「允许」。');
      return await inspectConnection(backgroundRequest, payload);
    } catch (error) {
      if (connectionError(error)) throw new Error(reloadHelp);
      throw error;
    }
  },
  async connect(payload) {
    await run(async () => {
      message('正在连接共享表，核对应用权限…', false, 'busy');
      state = await request('CONNECT', payload);
      if (!state.config) throw new Error('没有收到连接结果，请重新打开岗位共享页核对。');
      resetSetup();
    }, true);
    await run(refresh);
  }
});
$('#sync').addEventListener('click', () => void run(() => refresh()));
const inviteDialog = $('#invite-dialog'), copy = $('#invite'), feedback = $('#invite-feedback');
let trigger, copying = false, pressedOutside = false;
for (const button of [$('#open-invite'), $('#empty-invite')]) {
  button.addEventListener('click', () => {
    if (!state.config || state.config.disconnecting) return;
    trigger = button;
    feedback.textContent = '';
    copy.textContent = '复制加密连接配置';
    inviteDialog.showModal();
  });
}
function closeInvite() { if (!copying) inviteDialog.close(); }
$('#invite-close').addEventListener('click', closeInvite);
$('#invite-done').addEventListener('click', closeInvite);
inviteDialog.addEventListener('cancel', event => { event.preventDefault(); closeInvite(); });
inviteDialog.addEventListener('pointerdown', event => { pressedOutside = event.target === inviteDialog; });
inviteDialog.addEventListener('click', event => {
  if (pressedOutside && event.target === inviteDialog) closeInvite();
  pressedOutside = false;
});
inviteDialog.addEventListener('close', () => {
  pressedOutside = false;
  (trigger.hidden ? $('#share-settings') : trigger).focus({ preventScroll: true });
});
copy.addEventListener('click', async () => {
  if (!inviteDialog.open || copying || busy || guide.checking) return;
  copying = true;
  copy.disabled = $('#invite-close').disabled = $('#invite-done').disabled = true;
  feedback.dataset.tone = 'busy';
  feedback.textContent = '正在加密连接配置…';
  try {
    const result = await backgroundRequest('INVITE');
    if (!F.isEncryptedInvitation(result?.invitation)) throw new Error('后台未返回加密配置，请重新加载插件后重试。');
    try { await navigator.clipboard.writeText(result.invitation); }
    catch { throw new Error('剪贴板不可用，未复制连接配置。请保持本页在前台并再次点击复制。'); }
    feedback.dataset.tone = 'success';
    feedback.textContent = '已复制。请只私发给信任的好友。';
    copy.textContent = '再次复制';
  } catch (error) {
    feedback.dataset.tone = 'error';
    feedback.textContent = error.message || '复制失败，请重试。';
  } finally {
    copying = false;
    copy.disabled = $('#invite-close').disabled = $('#invite-done').disabled = false;
    copy.focus();
  }
});
function withdraw() {
  if (!confirm('撤回当前成员的全部飞书共享记录并退出共享？本机连接配置与缓存会清除，本地投递记录和好友记录会保留。')) return;
  void run(async () => { state = await request('WITHDRAW'); resetSetup(); message(state.status.message); });
}
function forget() {
  if (!confirm('清除本机飞书凭证和缓存？飞书中的共享记录仍保留；如果需要删除共享记录，请先使用「撤回并退出共享」。')) return;
  void run(async () => { state = await request('FORGET'); resetSetup(); message('本机配置已清除，飞书中的共享记录仍保留。'); });
}
$('#withdraw').addEventListener('click', withdraw);
$('#forget').addEventListener('click', forget);
$('#retry-job').addEventListener('click', () => {
  if (busy || guide.checking || state.job?.phase !== 'interrupted') return;
  if (state.job.type === 'FORGET') return forget();
  if (!state.config || state.job.type === 'CONNECT') {
    editSettings(true);
    message('请核对下方信息，再点「检查连接」。已保存的同一应用密钥可留空，尚未保存时请重新填写或粘贴配置。');
    return;
  }
  if (state.config.disconnecting || state.job.type === 'WITHDRAW') return withdraw();
  void run(() => refresh());
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.offerCompanyBookmarks) void loadLocal().then(render).catch(error => message(error.message, true));
  if (changes.offerFeishuJob) {
    state.job = changes.offerFeishuJob.newValue || null;
    if (state.job?.phase === 'interrupted' && !busy) showRecovery();
    render();
  }
  if (changes.offerFeishuCache) { state.cache = changes.offerFeishuCache.newValue; render(); }
  if (changes.offerFeishuStatus) {
    state.status = changes.offerFeishuStatus.newValue || {};
    failedRefresh = false;
    if (state.job?.phase === 'interrupted' && !busy) showRecovery();
    else message(state.status.message || '共享状态已更新。', state.status.failed, state.status.busy ? 'busy' : 'success');
    render();
  }
});
window.addEventListener('focus', () => { if (!busy && !inviteDialog.open && state.config && !state.config.disconnecting && state.job?.phase !== 'interrupted' && !state.status?.quota && !state.status?.policy && Date.now() - lastRefresh > 60000) void run(() => refresh()); });
void run(async () => {
  state = await request('STATE'); await loadLocal();
  if (state.job?.phase === 'running') {
    message('后台正在完成上次共享操作，正在查询进度…');
    try { state = await waitForJob(state.job.id); }
    catch (error) {
      state = await request('STATE');
      if (state.job?.phase !== 'interrupted') throw error;
    }
  }
  if (state.config) {
    resetSetup();
    render();
    if (state.job?.phase === 'interrupted') showRecovery();
    else if (state.config.disconnecting) message('撤回退出尚未完成，请重试撤回，或重新连接恢复共享。', true);
    else if (state.status?.quota || state.status?.policy) message(state.status.message, true);
    else await refresh();
  } else if (state.job?.phase === 'interrupted') showRecovery();
  else if (state.status?.policy) message(state.status.message, true);
  else message('');
});
})();
