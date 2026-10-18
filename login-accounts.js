(() => {
const { originOf, permissionFor } = globalThis.OfferLoginVault;
const tabId = Number(new URL(location.href).searchParams.get('tabId')) || undefined;
const $ = selector => document.querySelector(selector);
const request = (type, payload = {}) => globalThis.OfferMessages.request('popup', type, payload);
let accounts = [];
let currentOrigin = '';
let busy = false;
const message = (text, error = false) => { $('#message').textContent = text; $('#message').classList.toggle('error', error); };
function select(origin = currentOrigin) {
  const account = accounts.find(item => item.origin === origin);
  $('#origin').value = origin;
  $('#username').value = account?.username || '';
  $('#password').value = '';
  $('#password').required = !account;
  $('#auto-fill').checked = account ? account.autoFill : true;
  $('#form-title').textContent = account ? '修改网站账号' : '保存网站账号';
  $('#password-help').textContent = account ? '留空保留原密码；填写新密码则替换。' : '请在此窗口输入密码，插件不会采集网页密码。';
  $('#fill-now').disabled = !tabId || !account || origin !== currentOrigin;
}
async function load(selectOrigin) {
  const data = await request('OFFER_LOGIN_LIST', { tabId });
  accounts = data.accounts;
  currentOrigin = data.currentOrigin;
  $('#accounts').replaceChildren();
  if (!accounts.length) {
    const empty = document.createElement('p'); empty.className = 'empty'; empty.textContent = '还没有保存账号。'; $('#accounts').append(empty);
  }
  for (const account of accounts) {
    const row = document.createElement('div'); row.className = 'account';
    const info = document.createElement('div');
    const title = document.createElement('strong'); title.textContent = account.origin;
    const detail = document.createElement('small'); detail.textContent = `${account.username} · ${account.autoFill ? '自动填写已开启' : '仅手动填写'}`;
    info.append(title, detail); row.append(info);
    const edit = document.createElement('button'); edit.type = 'button'; edit.textContent = '修改'; edit.onclick = () => { select(account.origin); $('#origin').focus(); };
    const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = '删除';
    remove.onclick = () => void run(async () => {
      await request('OFFER_LOGIN_DELETE', { origin: account.origin }); await load(); message('已删除该网站的本地账号。');
    });
    row.append(edit, remove); $('#accounts').append(row);
  }
  select(selectOrigin || currentOrigin);
}
async function run(work) {
  if (busy) return;
  busy = true;
  document.querySelectorAll('button').forEach(button => { button.disabled = true; });
  try { await work(); } catch (error) { message(error.message || '操作失败，请重试。', true); }
  finally {
    busy = false; document.querySelectorAll('button').forEach(button => { button.disabled = false; });
    $('#fill-now').disabled = !tabId || !accounts.some(account => account.origin === $('#origin').value) || $('#origin').value !== currentOrigin;
  }
}
$('#account-form').addEventListener('submit', event => {
  event.preventDefault();
  if (busy) return;
  // Keep permissions.request in the user gesture, before the first asynchronous operation.
  let origin;
  let permission;
  try {
    origin = originOf($('#origin').value);
    permission = $('#auto-fill').checked ? chrome.permissions.request({ origins: [permissionFor(origin)] }) : Promise.resolve(true);
  } catch (error) { message(error.message, true); return; }
  const account = { origin, username: $('#username').value, password: $('#password').value, autoFill: $('#auto-fill').checked };
  void run(async () => {
    const granted = await permission;
    if (!granted && account.autoFill) throw new Error('未获得网站权限，账号尚未保存。可取消自动填写后保存。');
    const result = await request('OFFER_LOGIN_SAVE', account);
    $('#password').value = '';
    await load(origin);
    message(result.warning || '账号已保存在本机。可点击“填写当前网页”，下次访问会按设置自动填写。');
  });
});
$('#fill-now').addEventListener('click', () => void run(async () => {
  const result = await request('OFFER_LOGIN_FILL', { tabId, origin: $('#origin').value }); message(result.reason, !result.filled);
}));
$('#new-account').addEventListener('click', () => { select(''); $('#origin').focus(); });
$('#origin').addEventListener('change', () => {
  try { select(originOf($('#origin').value)); } catch { $('#fill-now').disabled = true; }
});
void load().catch(error => message(error.message, true));
})();
