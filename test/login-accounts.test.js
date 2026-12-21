import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { webcrypto } from 'node:crypto';
import '../login-vault.js';
const vaultApi = globalThis.OfferLoginVault;
const origin = 'https://jobs.example.test';
const sources = Object.fromEntries(await Promise.all(['login-background.js', 'content/login-autofill.js', 'login-accounts.js', 'login-accounts.html'].map(async name => [name, await readFile(new URL('../' + name, import.meta.url), 'utf8')])));
function databaseHarness() {
  const stores = { key: new Map(), accounts: new Map() };
  const database = async (store, operation, value, id) => {
    const items = stores[store];
    if (operation === 'get') return structuredClone(items.get(value));
    if (operation === 'getAll') return structuredClone([...items.values()]);
    if (operation === 'put') { items.set(id || value.origin, structuredClone(value)); return; }
    if (operation === 'delete') items.delete(value);
  };
  return { stores, database, vault: vaultApi.createVault(database) };
}
test('账号按完整HTTPS origin隔离，拒绝明文HTTP、URL凭据和危险协议', () => {
  assert.equal(vaultApi.originOf(origin + '/login?next=1'), origin);
  assert.equal(vaultApi.originOf('https://JOBS.example.test:8443/login'), origin + ':8443');
  assert.equal(vaultApi.permissionFor(origin + ':8443'), origin + '/*');
  for (const value of ['http://jobs.example.test', 'https://user:secret@jobs.example.test', 'javascript:alert(1)', 'file:///test']) assert.throws(() => vaultApi.originOf(value));
});
test('本地记录不含账号密码明文，密钥不可导出，重新创建vault可解密', async () => {
  const { stores, database, vault } = databaseHarness();
  await vault.save({ origin, username: 'demo-user', password: 'dummy-password', autoFill: true });
  const record = stores.accounts.get(origin);
  assert.equal(record.username, undefined); assert.equal(record.password, undefined);
  assert.ok(record.data instanceof ArrayBuffer); assert.equal(stores.key.get('aes').extractable, false);
  await assert.rejects(() => webcrypto.subtle.exportKey('raw', stores.key.get('aes')));
  const reopened = vaultApi.createVault(database);
  assert.deepEqual(await reopened.get(origin), { origin, username: 'demo-user', password: 'dummy-password', autoFill: true });
  assert.equal(await reopened.get('https://other.example.test'), null);
  assert.equal(await reopened.get(origin + ':8443'), null);
  assert.deepEqual(await reopened.list(), [{ origin, username: 'demo-user', autoFill: true }]);
});
test('密文不能移到其他origin使用，也不能篡改', async () => {
  const key = await webcrypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const record = await vaultApi.seal(key, origin, { password: 'dummy' });
  await assert.rejects(() => vaultApi.unseal(key, 'https://evil.example.test', record));
  new Uint8Array(record.data)[0] ^= 1;
  await assert.rejects(() => vaultApi.unseal(key, origin, record));
});
test('并发保存不覆盖其他网站；密码留空保留原值，删除即时生效', async () => {
  const { vault, database } = databaseHarness();
  await Promise.all([vault.save({ origin, username: 'a', password: 'dummy-a', autoFill: true }), vault.save({ origin: 'https://second.example.test', username: 'b', password: 'dummy-b' })]);
  await vault.save({ origin, username: 'new-a', password: '', autoFill: false });
  assert.equal((await vault.get(origin)).password, 'dummy-a'); assert.equal((await vault.get(origin)).autoFill, false);
  assert.equal((await vault.list()).length, 2);
  await vault.remove(origin);
  assert.equal(await vault.get(origin), null);
  assert.equal(await vaultApi.createVault(database).get(origin), null);
  await assert.rejects(() => vault.save({ origin, username: 'a', password: '' }), /密码/);
});

function formHarness() {
  let nodes;
  const events = [];
  class Input {
    constructor(type, name, value = '') { this.type = type; this.name = name; this._value = value; this.isConnected = true; this.autocomplete = ''; this.labels = []; this.id = ''; this.placeholder = ''; }
    get value() { return this._value; } set value(value) { this._value = value; }
    getClientRects() { return this.hidden ? [] : [{}]; }
    getAttribute() { return ''; }
    closest() { return null; }
    dispatchEvent(event) { events.push([this.name, event.type]); this.onEvent?.(event); }
  }
  const scope = { action: origin + '/login', actions: ['登录'], querySelectorAll(selector) {
    if (selector === 'input') return nodes;
    return this.actions.map(textContent => ({ textContent }));
  } };
  const username = new Input('text', 'username'); const password = new Input('password', 'password');
  nodes = [username, password]; nodes.forEach(input => { input.form = scope; });
  const window = {}; window.top = window;
  let requests = 0;
  let observer;
  const context = vm.createContext({ window, location: { protocol: 'https:', origin, href: origin + '/login' },
    document: { documentElement: {}, querySelectorAll: () => nodes.filter(input => input.type === 'password') },
    HTMLInputElement: Input, Event: class { constructor(type) { this.type = type; } }, URL,
    getComputedStyle: () => ({ visibility: 'visible' }), setTimeout: fn => { fn(); return 1; }, clearTimeout() {},
    MutationObserver: class { constructor(callback) { observer = callback; } observe() {} },
    OfferMessages: { request() { requests++; return Promise.resolve({}); } }
  });
  vm.runInContext(sources['content/login-autofill.js'], context);
  return { context, api: context.OfferLoginAutofill, username, password, scope, events, nodes,
    setNodes(value) { nodes = value; }, observe: () => observer(), requests: () => requests };
}
const account = { origin, username: 'demo', password: 'dummy' };
test('确认登录表单后按账号、密码顺序写入事件，不点击登录、不覆盖已有值', () => {
  const h = formHarness();
  assert.equal(h.api.fill(account).filled, 2);
  assert.equal(h.username.value, 'demo'); assert.equal(h.password.value, 'dummy');
  assert.deepEqual(h.events, [['username', 'input'], ['username', 'change'], ['password', 'input'], ['password', 'change']]);
  assert.equal(h.api.fill(account).filled, 0);
  const other = formHarness(); other.username.value = 'another-account';
  assert.equal(other.api.fill(account).filled, 0); assert.equal(other.password.value, '');
  const existing = formHarness(); existing.password.value = 'existing';
  assert.equal(existing.api.fill(account).filled, 1); assert.equal(existing.password.value, 'existing');
});
test('注册、改密、跨域form、多密码、验证码与多候选账号均不写入', () => {
  for (const change of [h => { h.password.autocomplete = 'new-password'; }, h => { h.scope.actions = ['注册', '登录']; },
    h => { h.scope.actions = ['修改密码']; }, h => { h.scope.action = 'https://evil.example.test/login'; },
    h => { h.nodes.push(h.password); }, h => { h.username.name = 'phone-captcha'; }, h => { h.nodes.push(h.username); },
    h => { h.password.hidden = true; }, h => { h.password.readOnly = true; }, h => { h.context.window.top = {}; }]) {
    const h = formHarness(); change(h); assert.equal(h.api.fill(account).filled, 0); assert.equal(h.password.value, '');
  }
});
test('动态表单只在目标变化时请求；input导致重绘或账号改变时停止密码写入', () => {
  const h = formHarness(); assert.equal(h.requests(), 1);
  h.observe(); h.observe(); assert.equal(h.requests(), 1);
  h.setNodes([]); h.observe(); h.setNodes(h.nodes); h.observe(); assert.equal(h.requests(), 2);
  h.username.onEvent = () => { h.password.isConnected = false; };
  assert.equal(h.api.fill(account).filled, 1); assert.equal(h.password.value, '');
  const changed = formHarness(); changed.username.onEvent = () => { changed.username.value = 'someone-else'; };
  assert.equal(changed.api.fill(account).filled, 1); assert.equal(changed.password.value, '');
  const cross = formHarness(); assert.equal(cross.api.fill({ ...account, origin: 'https://other.example.test' }).filled, 0);
});
test('无form标签的登录容器向上确认账号及登录动作，不接受只有输入框的模糊区域', () => {
  const h = formHarness();
  h.username.form = null; h.password.form = null;
  h.scope.actions = ['立即登陆'];
  h.password.parentElement = { parentElement: h.scope, querySelectorAll: () => [] };
  assert.equal(h.api.fill(account).filled, 2);
  const unknown = formHarness(); unknown.scope.actions = [];
  assert.equal(unknown.api.fill(account).filled, 0);
});

function backgroundHarness() {
  const { vault } = databaseHarness();
  const handlers = {};
  const scripts = [];
  const executions = [];
  const tab = { id: 10, url: origin + '/login' };
  let permission = true;
  const runtime = { getURL: path => 'chrome-extension://test/' + path, onInstalled: { addListener() {} }, onStartup: { addListener() {} } };
  const context = vm.createContext({ OfferLoginVault: { ...vaultApi, createVault: () => vault },
    OfferMessages: { listen(value) { Object.assign(handlers, value); } },
    chrome: { runtime, permissions: { contains: (_value, done) => done(permission), onAdded: { addListener() {} }, onRemoved: { addListener() {} } },
      tabs: { get: (_id, done) => done(tab) }, windows: { create: (_value, done) => done({}) },
      scripting: { getRegisteredContentScripts: (_value, done) => done(scripts),
        registerContentScripts: (value, done) => { scripts.push(...value); done(); },
        updateContentScripts: (value, done) => { Object.assign(scripts[0], value[0]); done(); },
        unregisterContentScripts: (_value, done) => { scripts.splice(0); done(); },
        executeScript: (value, done) => { executions.push(value); done([{ documentId: 'current-doc', result: { filled: 2 } }]); }
      }
    }
  });
  vm.runInContext(sources['login-background.js'], context);
  return { handlers, vault, scripts, executions, tab, setPermission(value) { permission = value; }, trusted: { url: 'chrome-extension://test/login-accounts.html?tabId=10' },
    content: { tab: { id: 10 }, url: origin + '/login', frameId: 0, documentId: 'original-doc' } };
}
test('网页不能读取列表、保存或删除密码；只能对自身主文档请求自动填写', async () => {
  const h = backgroundHarness();
  for (const type of ['OFFER_LOGIN_LIST', 'OFFER_LOGIN_SAVE', 'OFFER_LOGIN_DELETE', 'OFFER_LOGIN_FILL'])
    await assert.rejects(() => h.handlers[type]({ origin }, h.content), /扩展的登录账号窗口/);
  await h.handlers.OFFER_LOGIN_SAVE({ ...account, autoFill: true }, h.trusted);
  const result = await h.handlers.OFFER_LOGIN_AUTOFILL({ origin: 'https://evil.example.test' }, h.content);
  assert.equal(result.filled, 2); assert.equal(result.password, undefined);
  const execution = h.executions.at(-1);
  assert.deepEqual(Array.from(execution.target.documentIds), ['original-doc']); assert.equal(execution.args[0].origin, origin);
  await assert.rejects(() => h.handlers.OFFER_LOGIN_AUTOFILL({}, { ...h.content, frameId: 2 }), /主框架/);
  h.tab.url = 'https://evil.example.test';
  await assert.rejects(() => h.handlers.OFFER_LOGIN_AUTOFILL({}, h.content), /网页已变化/);
});
test('自动填写需保存开关及网站权限；关闭、删除后不再自动写入', async () => {
  const h = backgroundHarness();
  await h.handlers.OFFER_LOGIN_SAVE({ ...account, autoFill: true }, h.trusted);
  assert.deepEqual(Array.from(h.scripts[0].matches), [origin + '/*']);
  h.setPermission(false);
  const count = h.executions.length;
  assert.equal((await h.handlers.OFFER_LOGIN_AUTOFILL({}, h.content)).filled, 0);
  assert.equal(h.executions.length, count);
  await assert.rejects(() => h.handlers.OFFER_LOGIN_SAVE({ ...account, autoFill: true }, h.trusted), /尚未授权/);
  await h.handlers.OFFER_LOGIN_SAVE({ ...account, password: '', autoFill: false }, h.trusted);
  assert.equal(h.scripts.length, 0);
  h.setPermission(true);
  assert.equal((await h.handlers.OFFER_LOGIN_AUTOFILL({}, h.content)).filled, 0);
  await h.handlers.OFFER_LOGIN_DELETE({ origin }, h.trusted);
  assert.equal(await h.vault.get(origin), null);
});
test('手动填写拒绝换站；账号管理只返回账号摘要，不返回密码', async () => {
  const h = backgroundHarness(); await h.handlers.OFFER_LOGIN_SAVE(account, h.trusted);
  const list = await h.handlers.OFFER_LOGIN_LIST({ tabId: 10 }, h.trusted);
  assert.equal(list.currentOrigin, origin); assert.equal(list.accounts[0].password, undefined);
  await assert.rejects(() => h.handlers.OFFER_LOGIN_FILL({ tabId: 10, origin: 'https://other.example.test' }, h.trusted), /不一致/);
  const result = await h.handlers.OFFER_LOGIN_FILL({ tabId: 10, origin }, h.trusted);
  assert.equal(result.filled, 2);
  assert.deepEqual(Array.from(h.executions.at(-1).target.documentIds), ['current-doc']);
});

async function uiHarness() {
  const nodes = new Map();
  function node() {
    return { value: '', checked: false, disabled: false, children: [], listeners: {}, classList: { toggle() {} },
      addEventListener(type, fn) { this.listeners[type] = fn; }, append(...items) { this.children.push(...items); },
      replaceChildren() { this.children = []; }, focus() {} };
  }
  for (const id of ['origin', 'username', 'password', 'auto-fill', 'form-title', 'password-help', 'fill-now', 'accounts', 'message', 'account-form', 'new-account']) nodes.set('#' + id, node());
  const records = [];
  const calls = [];
  let permission = true;
  let failure = false;
  const context = vm.createContext({ OfferLoginVault: vaultApi, URL, location: { href: 'chrome-extension://test/login-accounts.html?tabId=10' },
    document: { querySelector: selector => nodes.get(selector), querySelectorAll: () => [], createElement: node },
    chrome: { permissions: { request() { calls.push('permission'); return Promise.resolve(permission); } } },
    OfferMessages: { async request(_source, type, payload) {
      calls.push(type);
      if (type === 'OFFER_LOGIN_LIST') return { accounts: [...records], currentOrigin: origin };
      if (type === 'OFFER_LOGIN_SAVE') {
        if (failure) throw new Error('本地保存失败');
        records.splice(0, records.length, { origin: payload.origin, username: payload.username, autoFill: payload.autoFill });
        return { saved: true };
      }
      if (type === 'OFFER_LOGIN_DELETE') records.splice(0);
      return {};
    } }
  });
  vm.runInContext(sources['login-accounts.js'], context);
  const flush = () => new Promise(resolve => setImmediate(resolve));
  await flush();
  return { nodes, calls, records, flush, setPermission(value) { permission = value; }, setFailure(value) { failure = value; },
    submit() { nodes.get('#account-form').listeners.submit({ preventDefault() {} }); } };
}
test('账号窗口在用户手势内申请权限，拒绝授权不保存、成功保存清空密码', async () => {
  const h = await uiHarness();
  h.nodes.get('#username').value = 'demo'; h.nodes.get('#password').value = 'dummy';
  h.setPermission(false); h.submit(); await h.flush();
  assert.equal(h.records.length, 0); assert.equal(h.nodes.get('#password').value, 'dummy');
  assert.match(h.nodes.get('#message').textContent, /未获得网站权限/);
  h.setPermission(true); h.calls.splice(0); h.submit();
  assert.equal(h.calls[0], 'permission'); await h.flush();
  assert.equal(h.calls[1], 'OFFER_LOGIN_SAVE'); assert.equal(h.records.length, 1);
  assert.equal(h.nodes.get('#password').value, ''); assert.equal(h.nodes.get('#password').required, false);
  assert.equal(h.nodes.get('#fill-now').disabled, false);
  assert.equal(h.nodes.get('#accounts').children[0].children[0].children[0].textContent, origin);
});
test('账号窗口保存失败保留输入可重试；关闭自动填写无需申请权限', async () => {
  const h = await uiHarness();
  h.nodes.get('#username').value = 'demo'; h.nodes.get('#password').value = 'dummy'; h.nodes.get('#auto-fill').checked = false;
  h.calls.splice(0); h.setFailure(true); h.submit(); h.submit(); await h.flush();
  assert.equal(h.calls.filter(type => type === 'OFFER_LOGIN_SAVE').length, 1);
  assert.ok(!h.calls.includes('permission')); assert.equal(h.nodes.get('#password').value, 'dummy');
  assert.match(h.nodes.get('#message').textContent, /本地保存失败/);
  h.setFailure(false); h.submit(); await h.flush(); assert.equal(h.records.length, 1);
  h.nodes.get('#accounts').children[0].children[2].onclick(); await h.flush();
  assert.equal(h.records.length, 0); assert.equal(h.nodes.get('#fill-now').disabled, true);
});
