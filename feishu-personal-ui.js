(() => {
'use strict';
const { columns, schema, STATUS, parseTableLink } = globalThis.OfferPersonalFeishu;
const $ = id => document.getElementById(id);
const host = window.frameElement;
if (host) {
  document.body.classList.add('is-embedded');
}
const request = (name, payload = {}, timeout = 110000) => globalThis.OfferMessages.request('popup', 'OFFER_PERSONAL_' + name, payload, { timeout });
const { channelLost, reloadHelp, requestApiAccess, inspectConnection } = globalThis.OfferFeishuCheck;
const element = (tag, text) => {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
};
for (const { field_name, type } of schema.fields) {
  const column = element('div', field_name);
  column.append(element('small', { 1: '文本', 3: '单选', 5: '日期', 15: '超链接' }[type]));
  $('columns').append(column);
}
function notice(message, failed = false, tone = 'busy') {
  $('notice').textContent = message;
  $('notice').dataset.tone = failed ? 'error' : tone;
  $('notice').classList.toggle('error', failed);
}
function showConflict(conflict) {
  const section = document.createElement('div');
  section.append(element('p', conflict.title + ' · ' + conflict.name));
  const actions = document.createElement('div');
  actions.className = 'actions';
  const options = columns.find(([key]) => key === conflict.key)?.[3];
  for (const side of ['local', 'remote']) {
    const value = conflict[side];
    const label = conflict.key === 'createdAt' ? new Date(value).toLocaleString() : options?.find(item => item.value === value)?.label || value || '空白';
    const button = element('button', (side === 'local' ? '保留插件值 · ' : '保留飞书值 · ') + label);
    button.className = 'ghost-button';
    button.addEventListener('click', () => run('SYNC', { resolution: { ...conflict, side } }));
    actions.append(button);
  }
  section.append(actions);
  $('review').append(section);
}
let pending = false, revision = 0;
const syncTarget = $('target');
let newCopy = '', creating, uncertain = false;
$('copy-permissions').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('permissions-json').value);
    $('copy-result').textContent = '已复制，可在飞书导入';
  } catch {
    $('permission-help').open = true;
    $('permissions-json').focus();
    $('permissions-json').select();
    $('copy-result').textContent = '请手动复制下方配置';
  }
});

function syncHint() {
  const raw = syncTarget.value.trim();
  let wiki = false;
  try { wiki = new URL(parseTableLink(raw, true)).pathname.startsWith('/wiki/'); }
  catch { /* 等待完整输入。 */ }
  const scopes = wiki ? ['bitable:app', 'wiki:node:read'] : ['bitable:app'];
  $('template-details').hidden = !$('use-template').checked;
  $('create-template').hidden = Boolean(newCopy && raw === newCopy && $('use-template').checked);
  $('create-template').textContent = newCopy ? '使用刚创建的表' : '一键创建求职表';
  const json = JSON.stringify({ scopes: { tenant: scopes, user: [] } }, null, 2);
  if ($('permissions-json').value !== json) $('copy-result').textContent = '';
  $('permissions-json').value = json;
  $('wiki-permission').hidden = !wiki;
  const saved = syncTarget.defaultValue;
  $('sync-target-hint').textContent = (saved && saved === raw ? '已填入上次打开的表格。' : '直接打开后会在本机加密保存链接。') + (wiki
    ? '已识别知识库链接。同步需额外开通第 4 步的节点读取权限。'
    : '同步请选个人专用表，不能与岗位共享共用一张表。');
  const canPaste = !raw && typeof globalThis.navigator?.clipboard?.readText === 'function';
  $('paste-open').hidden = !canPaste;
  $('embed-submit').hidden = canPaste;
  $('embed-submit').textContent = saved && raw !== saved ? '保存并打开原表，不同步' : '只打开原表，不同步';
}
// 切回窗口时，保留用户尚未提交的链接草稿。
function renderLinks(saved, connected) {
  if (connected || syncTarget.value === syncTarget.defaultValue) syncTarget.value = saved;
  syncTarget.defaultValue = saved;
  syncHint();
}
function fieldError(input, message) {
  input.setCustomValidity(message);
  input.reportValidity();
}
function openTable() {
  if (host) host.dispatchEvent(new Event('personal-table-open'));
  else window.location.assign('index.html#bookmarks/feishu');
}
$('open-table').addEventListener('click', openTable);
function render({ connected, url, status }) {
  $('embed-remove').hidden = !url || connected;
  renderLinks(connected ? '' : url || '', connected);
  $('setup').hidden = connected;
  $('connected').hidden = !connected;
  $('sync-guide').hidden = !connected;
  if (connected) guide.reset();
  const time = status.at ? new Date(status.at).toLocaleString() + ' · ' : '';
  const attention = status.paused || status.conflicts?.length || status.issues?.length;
  const tone = status.busy ? 'busy' : attention ? 'warning' : connected ? 'success' : 'ready';
  notice(time + (status.message || (connected ? '已连接个人表。' : ''))
    + (connected && status.paused ? ' 自动同步已暂停，请处理后点击「立即同步」。' : ''), status.failed, tone);
  $('review').replaceChildren();
  for (const item of status.conflicts || []) showConflict(item);
  for (const message of status.issues || []) $('review').append(element('div', message));
  $('review').hidden = !$('review').childElementCount;
  for (const button of document.querySelectorAll('main button')) button.disabled = Boolean(status.busy);
}
async function refresh() {
  const id = ++revision;
  try {
    const state = await request('STATE');
    if (!pending && revision === id) render(state);
  } catch { notice('无法读取连接状态，请重新加载插件并打开此页。', true); }
}
async function run(name, payload) {
  if (pending) return;
  pending = true;
  ++revision;
  for (const button of document.querySelectorAll('main button')) button.disabled = true;
  const needsApi = name === 'CONNECT' || name === 'SYNC';
  notice(needsApi ? '正在核对插件与飞书记录…' : name === 'EMBED' ? '正在更新表格链接…' : '正在断开…');
  try {
    if (name === 'SYNC' && !await requestApiAccess()) throw new Error('需要允许访问飞书接口才能同步。');
    const state = await request(name, payload);
    if (name === 'CONNECT' && state.connected) {
      newCopy = '';
      uncertain = false;
      $('template-creation').hidden = $('connected-creation').hidden = true;
      $('open-template-copy').hidden = $('open-connected-copy').hidden = true;
      $('create-connected').hidden = false;
    }
    render(state);
    if (name === 'EMBED') {
      syncTarget.value = state.url;
      syncHint();
      if (state.url) openTable();
      else notice('已移除本机链接，飞书原表不受影响。', false, 'success');
    }
  } catch (error) {
    let state;
    try { state = await request('STATE'); render(state); } catch { /* Keep the original diagnostic. */ }
    if (channelLost(error)) error = new Error(state
      ? '未收到这次操作的完整结果，请核对当前连接状态。插件没有重复提交。'
      : reloadHelp);
    if (name === 'EMBED' || (name === 'CONNECT' && !state?.connected)) throw error;
    if (!state?.status?.paused) notice(error.message || '操作失败，请稍后重试。', true);
  } finally {
    pending = false;
    for (const button of document.querySelectorAll('main button')) button.disabled = false;
  }
}
const guide = globalThis.OfferFeishuSetup({
  fieldError, syncHint, embed: target => run('EMBED', { target }),
  async check(payload) {
    if (pending) throw new Error('另一项操作还未完成，请稍后重试。');
    pending = true;
    ++revision;
    try {
      const granted = await requestApiAccess();
      if (!granted) throw new Error('还没有允许访问飞书。再点「检查连接」，在浏览器提示中选择「允许」。');
      return await inspectConnection(request, payload);
    } catch (error) {
      if (channelLost(error)) throw new Error(reloadHelp);
      throw error;
    } finally { pending = false; }
  },
  connect: payload => run('CONNECT', payload)
});

// 创建只交给本地向导。即使新表已打开，也不会调用 CONNECT、保存密钥或切换已有连接。
async function createCopy(connected) {
  if (pending || $(connected ? 'connected' : 'setup').hidden) return;
  if (newCopy) {
    if (!connected) guide.useCopy(newCopy);
    return;
  }
  if (uncertain && !confirm('上次可能已经创建成功。请先查看飞书，仍要再建一张空表吗？')) return;
  const button = $(connected ? 'create-connected' : 'create-template');
  const stop = $(connected ? 'cancel-connected' : 'cancel-template');
  const link = $(connected ? 'open-connected-copy' : 'open-template-copy');
  const result = $(connected ? 'connected-creation' : 'template-creation');
  const draft = syncTarget.value;
  const report = message => { result.hidden = false; result.textContent = message; };
  pending = true;
  ++revision;
  creating = new AbortController();
  guide.setCreating(true);
  button.disabled = $('sync').disabled = $('disconnect').disabled = $('open-table').disabled = true;
  stop.hidden = false;
  result.classList.toggle('error', false);
  report('正在请求飞书网站访问权限…');
  try {
    const url = await globalThis.OfferFeishuTemplate.create(report, creating.signal);
    newCopy = parseTableLink(url);
    link.href = newCopy;
    link.hidden = false;
    button.hidden = true;
    if (connected) report('新表已创建，点「查看新表」即可打开。原连接保持不变。');
    else if (draft !== syncTarget.value) {
      syncHint();
      report('新表已创建。已保留你刚修改的链接，点「使用刚创建的表」可切换。');
    } else {
      guide.useCopy(newCopy);
      report('新表已创建，链接已填好。可以只打开原表，或继续设置同步。');
    }
  } catch (error) {
    uncertain = Boolean(error.submitted);
    result.classList.toggle('error', true);
    report(/[\u4e00-\u9fa5]/.test(error.message) ? error.message : '未能自动创建，请检查飞书登录状态和网站权限，或手动导入。');
    if (!uncertain && !creating.signal.aborted) $(connected ? 'connected-help' : 'manual-template').open = true;
  } finally {
    stop.hidden = true;
    creating = null;
    pending = false;
    guide.setCreating(false);
    button.disabled = $('sync').disabled = $('disconnect').disabled = $('open-table').disabled = false;
    if (connected) void refresh();
  }
}
$('create-template').addEventListener('click', () => createCopy(false));
$('create-connected').addEventListener('click', () => createCopy(true));
for (const id of ['cancel-template', 'cancel-connected']) $(id).addEventListener('click', () => creating?.abort());
$('sync').addEventListener('click', () => run('SYNC'));
$('disconnect').addEventListener('click', async () => {
  if (pending || !confirm('断开后停止自动同步并清除本机个人连接与同步基准。两端已有记录都会保留。')) return;
  await run('DISCONNECT');
  if (newCopy && !$('setup').hidden) {
    guide.useCopy(newCopy);
    $('open-template-copy').href = newCopy;
    $('open-template-copy').hidden = false;
  }
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (!pending && area === 'local' && changes[STATUS]) void refresh();
});
window.addEventListener('focus', () => { if (!pending) void refresh(); });
void refresh();
})();
