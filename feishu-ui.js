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
const backgroundRequest = (type, payload = {}) => globalThis.OfferMessages.request('popup', 'OFFER_FEISHU_' + type, payload, { timeout: 10000 });
const connectionError = error => ['CONNECTION_FAILED', 'TIMEOUT', 'INVALID_RESPONSE'].includes(error?.code) || /message port closed|receiving end does not exist|context invalidated/i.test(error?.message || '');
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
let state = {}, local = [], busy = false, lastRefresh = 0;
const permissionJSON = JSON.stringify({ scopes: { tenant: ['bitable:app'], user: [] } }, null, 2);
$('#permissions-json').value = permissionJSON;
function message(value, error = false) { $('#notice').textContent = value; $('#notice').classList.toggle('error', error); }
const call = action => new Promise((resolve, reject) => action(value => {
  const error = chrome.runtime.lastError; error ? reject(new Error(error.message)) : resolve(value);
}));
async function loadLocal() {
  const values = await call(done => chrome.storage.local.get(B.STORAGE_KEY, done));
  if (values[B.STORAGE_KEY] !== undefined && !Array.isArray(values[B.STORAGE_KEY])) throw new Error('本地投递记录格式异常，请回到投递页检查。');
  local = (values[B.STORAGE_KEY] || []).map(row => B.normalizeBookmark(row));
}
function displayTime(at) { return at ? new Date(at).toLocaleString('zh-CN', { hour12: false }) : '尚未获取'; }
function render() {
  const config = state.config;
  $('#connected').hidden = !config;
  $('#connection-label').textContent = config ? `${config.name} · ${config.disconnecting ? '撤回退出未完成' : '自动共享已开启'}` : '发起人配置一次，好友用同一应用加入';
  if (!config) return;
  $('#open-table').href = config.url + '?table=' + encodeURIComponent(config.table);
  $('#sharing-state').textContent = config.disconnecting ? '撤回退出尚未完成，请重试撤回，或重新连接恢复共享。' : '人人为我，我为人人。连接后自动共享公司名称，本地投递记录变化后自动同步。';
  $('#sync').disabled = busy || state.status?.busy === true || config.disconnecting;
  const cache = state.cache?.base === config.base && state.cache?.table === config.table ? state.cache : null;
  $('#freshness').textContent = `上次成功获取：${displayTime(cache?.at)}${state.status?.failed ? ' · 最新刷新未成功，以下为缓存' : ''}`;
  const selected = $('#friend').value;
  const names = new Map();
  for (const row of cache?.rows || []) if (row.owner !== config.owner) names.set(row.owner, row.name || '未命名好友');
  $('#friend').replaceChildren();
  for (const [id, name] of names) { const option = document.createElement('option'); option.value = id; option.textContent = `${name} · ${id.slice(-6)}`; $('#friend').append(option); }
  if (names.has(selected)) $('#friend').value = selected;
  $('#empty').textContent = names.size ? '' : cache ? '还没有可比较的好友记录。点击「复制加密连接配置」发给好友，好友粘贴后自动解密、填写自己的昵称并同步后会出现在这里；至少有一条共享记录的成员才会显示。' : '尚未成功获取清单，点击「同步并刷新」重试。';
  const results = names.size ? F.compare(local, cache.rows, $('#friend').value, { includeCollected: $('#include-collected').checked }) : [];
  const query = $('#search').value.trim().toLowerCase();
  for (const kind of ['friend', 'mine', 'both']) {
    const rows = results.filter(row => row.kind === kind && row.company.toLowerCase().includes(query));
    $('#' + kind + '-count').textContent = String(rows.length);
    const list = $('#' + kind + '-list'); list.replaceChildren();
    for (const row of rows) {
      const node = document.createElement('article'); node.className = 'company';
      const title = document.createElement('strong'); title.textContent = row.company; node.append(title);
      list.append(node);
    }
    if (!rows.length) { const empty = document.createElement('p'); empty.className = 'company muted'; empty.textContent = names.size ? '当前条件下暂无公司' : '等待好友加入'; list.append(empty); }
  }
}
async function run(work) {
  if (busy) return;
  const actionButtons = () => document.querySelectorAll('button:not([data-shot-preview]):not(#image-preview-close)');
  busy = true; actionButtons().forEach(button => { button.disabled = true; });
  try { await work(); }
  catch (error) { message(error.message || '操作失败，请重试。', true); try { state = await request('STATE'); } catch {} }
  finally { busy = false; actionButtons().forEach(button => { button.disabled = false; }); render(); }
}
async function refresh() {
  await loadLocal();
  message('正在同步自己的公司并获取好友清单，已有结果仍可查看…');
  state = await request('SYNC'); lastRefresh = Date.now();
  message(state.status?.message || '已更新好友清单。');
}
async function copy(value, success, sensitive = false) {
  try { await navigator.clipboard.writeText(value); message(success); }
  catch {
    if (sensitive) { message('剪贴板不可用，未复制连接配置。请保持本页在前台并再次点击复制；密钥未显示在页面中。', true); return; }
    message('剪贴板不可用，请手动复制下方文本。'); const area = document.createElement('textarea'); area.value = value; area.readOnly = true; $('#notice').append(area); area.focus(); area.select();
  }
}
$('#copy-permissions').addEventListener('click', () => void copy(permissionJSON, '已复制权限配置，在飞书「权限管理 → 批量处理 → 批量导入/导出权限」中粘贴，再发布应用。'));
$('#app-id').addEventListener('input', () => { const id = $('#app-id').value.trim(); $('#app-console').href = /^cli_[A-Za-z0-9_-]+$/.test(id) ? 'https://open.feishu.cn/app/' + id : 'https://open.feishu.cn/app'; });
let targetRevision = 0, decryptingTarget = false;
function targetPreview() {
  const revision = ++targetRevision, source = $('#target').value;
  decryptingTarget = false;
  if (F.isEncryptedInvitation(source)) {
    decryptingTarget = true;
    $('#app-secret').value = '';
    $('#target-open').hidden = true;
    $('#target-hint').textContent = '正在本机解密连接配置…';
    void F.decryptInvitation(source).then(target => {
      // A newer paste or edit must never receive an obsolete async result.
      if (revision !== targetRevision || $('#target').value !== source) return;
      $('#app-id').value = target.appId;
      $('#app-secret').value = target.secret;
      $('#target').value = F.invitation(target);
      targetPreview();
      $('#target-hint').textContent = '已自动解密并填入 App ID 和 App Secret，密钥保持隐藏。填写自己的昵称即可连接。';
    }).catch(() => {
      if (revision !== targetRevision || $('#target').value !== source) return;
      $('#target-hint').textContent = '加密配置无法解密或版本不支持，请好友重新复制，并确认双方已更新插件。';
    }).finally(() => { if (revision === targetRevision) decryptingTarget = false; });
    return;
  }
  try {
    const target = F.parseConnection($('#target').value);
    if (target.appId) {
      if ($('#app-id').value.trim() && $('#app-id').value.trim() !== target.appId) $('#app-secret').value = '';
      $('#app-id').value = target.appId;
      $('#app-console').href = 'https://open.feishu.cn/app/' + target.appId;
    }
    if (target.secret) {
      $('#app-secret').value = target.secret;
      // Remove the plaintext secret from the visible target field immediately.
      $('#target').value = F.invitation(target);
    }
    $('#target-open').href = target.url + (target.table ? '?table=' + encodeURIComponent(target.table) : '');
    $('#target-open').hidden = false;
    $('#target-hint').textContent = target.table
      ? target.secret ? '已填入 App ID 和 App Secret，密钥保持隐藏。填写自己的昵称即可连接，无需创建或添加应用。'
        : `已识别共享表${target.appId ? '并填入共用 App ID' : '（旧版邀请码，请向发起人获取共用 App ID）'}。旧版邀请码还需填写共用 Secret；新版加密配置解密后只需昵称，无需创建或添加应用。`
      : '已识别多维表格。发起人先将共用应用设为「可管理」，连接并同步成功后复制加密连接配置给信任的好友，无需设置密码。';
  } catch { $('#target-open').hidden = true; $('#target-hint').textContent = '请粘贴含 /base/ 的飞书链接或完整邀请码。'; }
}
$('#target').addEventListener('input', targetPreview);
$('#connect-form').addEventListener('submit', event => {
  event.preventDefault();
  if (busy) return;
  if (decryptingTarget || F.isEncryptedInvitation($('#target').value)) { message('请等待配置自动解密成功后再连接；失败时请好友重新复制。', true); return; }
  // Request optional permission directly within the user's submit gesture.
  const permission = call(done => chrome.permissions.request({ origins: [F.PERMISSION] }, done));
  void run(async () => {
    if (!await permission) throw new Error('未授权访问飞书，配置未启用。点击连接可重新授权。');
    const payload = { name: $('#member-name').value, appId: $('#app-id').value.trim(), secret: $('#app-secret').value, target: $('#target').value, shareCollected: $('#share-collected').checked };
    F.parseTarget(payload.target);
    message('正在检查凭证、表格权限和字段，缺少专用共享表时自动建立…');
    state = await request('CONNECT', payload);
    $('#app-secret').value = ''; $('#app-secret').placeholder = '已加密保存，留空保留；更换 App ID 需重新填写';
    $('#target').value = F.invitation(state.config); targetPreview(); $('#setup').open = false;
    render(); await refresh();
  });
});
$('#sync').addEventListener('click', () => void run(() => refresh()));
$('#invite').addEventListener('click', () => void run(async () => {
  message('正在加密连接配置…');
  const result = await backgroundRequest('INVITE');
  if (!F.isEncryptedInvitation(result?.invitation)) throw new Error('后台未返回加密配置，请重新加载插件后重试。');
  await copy(result.invitation, '已复制加密连接配置。仅发给信任的好友，好友粘贴后自动解密、填写昵称即可连接，无需密码。', true);
}));
$('#withdraw').addEventListener('click', () => {
  if (!confirm('撤回当前成员的全部飞书共享记录并退出共享？本机连接配置与缓存会清除，本地投递记录和好友记录会保留。')) return;
  void run(async () => { state = await request('WITHDRAW'); $('#connect-form').reset(); targetPreview(); $('#setup').open = true; message(state.status.message); });
});
$('#forget').addEventListener('click', () => {
  if (!confirm('清除本机飞书凭证和缓存？飞书中的共享记录仍保留；如果需要删除共享记录，请先使用「撤回并退出共享」。')) return;
  void run(async () => { state = await request('FORGET'); $('#connect-form').reset(); targetPreview(); $('#setup').open = true; message('本机配置已清除，飞书中的共享记录仍保留。'); });
});
for (const selector of ['#friend', '#include-collected', '#search']) $(selector).addEventListener(selector === '#search' ? 'input' : 'change', render);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.offerCompanyBookmarks) void loadLocal().then(render).catch(error => message(error.message, true));
  if (changes.offerFeishuCache) { state.cache = changes.offerFeishuCache.newValue; render(); }
  if (changes.offerFeishuStatus) { state.status = changes.offerFeishuStatus.newValue || {}; message(state.status.message || '共享状态已更新。', state.status.failed); render(); }
});
window.addEventListener('focus', () => { if (!busy && state.config && !state.config.disconnecting && state.job?.phase !== 'interrupted' && !state.status?.quota && !state.status?.policy && Date.now() - lastRefresh > 60000) void run(() => refresh()); });
void run(async () => {
  state = await request('STATE'); await loadLocal();
  if (state.job?.phase === 'running') {
    message('后台正在完成上次共享操作，正在查询进度…');
    state = await waitForJob(state.job.id);
  }
  if (state.config) {
    $('#member-name').value = state.config.name; $('#app-id').value = state.config.appId; $('#share-collected').checked = state.config.shareCollected === true;
    $('#app-console').href = 'https://open.feishu.cn/app/' + state.config.appId;
    $('#target').value = F.invitation(state.config); targetPreview(); $('#app-secret').placeholder = '已加密保存，留空保留'; $('#setup').open = false;
    render();
    if (state.job?.phase === 'interrupted') message(state.job.message, true);
    else if (state.config.disconnecting) message('撤回退出尚未完成，请重试撤回，或重新连接恢复共享。', true);
    else if (state.status?.quota || state.status?.policy) message(state.status.message, true);
    else await refresh();
  } else if (state.job?.phase === 'interrupted') message(state.job.message, true);
  else if (state.status?.policy) message(state.status.message, true);
  else message('按角色标记配置一次：发起人创建一个共用应用；好友粘贴加密配置后自动解密、填自己的昵称即可加入。');
});
})();
