import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import '../update-log.js';

const background = await readFile(new URL('../background.js', import.meta.url), 'utf8');
const ball = await readFile(new URL('../content/floating-ball.js', import.meta.url), 'utf8');
const settings = await readFile(new URL('../floating-ball-settings.js', import.meta.url), 'utf8');
const flush = () => new Promise(resolve => setImmediate(resolve));
function backgroundHarness({ enabled = false, granted = false } = {}) {
  const state = { stored: { offerFloatingBallEnabled: enabled }, granted, scripts: [], injected: [], messages: [] };
  const callbacks = {};
  const event = key => ({ addListener(fn) { callbacks[key] = fn; } });
  let handlers;
  const context = vm.createContext({ URL, console, importScripts() {},
    OfferAiPermissions: {}, OfferUpdateLog: { getUpdateLog() {} },
    OfferMessages: { listen(value) { handlers = value; }, async request(...args) { state.messages.push(args); } },
    chrome: {
      runtime: { getManifest: () => ({ version: '1.12.0' }), getURL: path => 'chrome-extension://id/' + path,
        onStartup: event('startup'), onInstalled: event('installed') },
      permissions: { contains(_q, done) { done(state.granted); }, onAdded: event('added'), onRemoved: event('removed') },
      storage: { onChanged: event('changed'), local: {
        get(_q, done) { done(state.stored); }, set(value, done) { Object.assign(state.stored, value); done(); }
      } },
      action: { onClicked: event('clicked') },
      tabs: { query(_q, done) { done([{ id: 1, url: 'https://jobs.example/form' }, { id: 2, url: 'chrome://settings' }]); } },
      scripting: {
        getRegisteredContentScripts(_q, done) { done(state.scripts); },
        registerContentScripts(scripts, done) { state.scripts = scripts; done(); },
        unregisterContentScripts(_q, done) { state.scripts = []; done(); },
        executeScript(options, done) { state.injected.push(options); done([{ result: {} }]); }
      }
    }
  });
  vm.runInContext(background, context);
  return { state, callbacks, handlers, context };
}

test('小球默认不自动注册，有开关且有授权时才持久注册轻量顶层入口', async () => {
  for (const config of [{}, { enabled: true }, { granted: true }]) {
    const h = backgroundHarness(config); await flush();
    assert.equal(h.state.scripts.length, 0);
    assert.equal(h.state.injected.length, 0);
  }
  const h = backgroundHarness({ enabled: true, granted: true }); await flush();
  const script = h.state.scripts[0];
  assert.deepEqual(Array.from(script.js), ['message-protocol.js', 'content/floating-ball.js']);
  assert.equal(script.allFrames, false);
  assert.equal(script.persistAcrossSessions, true);
  assert.ok(script.excludeMatches.includes('https://chromewebstore.google.com/*'));
  assert.equal(h.state.messages.length, 0);
});

test('开启小球只向当前普通网页注入入口，关闭和撤销权限注销入口', async () => {
  const h = backgroundHarness({ enabled: true, granted: true }); await flush();
  await h.handlers.OFFER_FLOATING_BALL_SYNC({}, { url: 'chrome-extension://id/index.html#resume', tab: { id: 9 } });
  assert.equal(h.state.injected.length, 1);
  assert.deepEqual(Array.from(h.state.injected[0].files), ['message-protocol.js', 'content/floating-ball.js']);
  h.state.stored.offerFloatingBallEnabled = false;
  h.callbacks.changed({ offerFloatingBallEnabled: { newValue: false } }, 'local'); await flush();
  assert.equal(h.state.scripts.length, 0);
  h.state.stored.offerFloatingBallEnabled = true;
  h.callbacks.changed({ offerFloatingBallEnabled: { newValue: true } }, 'local'); await flush();
  h.state.granted = false;
  h.callbacks.removed(); await flush();
  assert.equal(h.state.scripts.length, 0);
  assert.equal(h.state.stored.offerFloatingBallEnabled, false);
});

test('网页不能修改自动入口设置，只有顶层小球点击才显示面板且不开始填写', async () => {
  const h = backgroundHarness(); await flush();
  await assert.rejects(h.handlers.OFFER_FLOATING_BALL_SYNC({}, { url: 'https://jobs.example/index.html' }), /设置页/);
  for (const sender of [{}, { tab: { id: 1 }, frameId: 1, url: 'https://jobs.example/form' },
    { tab: { id: 1 }, frameId: 0, url: 'chrome://settings' }]) {
    await assert.rejects(h.handlers.OFFER_FLOATING_BALL_OPEN({}, sender), /无法打开/);
  }
  await h.handlers.OFFER_FLOATING_BALL_OPEN({}, { tab: { id: 1 }, frameId: 0, url: 'https://jobs.example/form' });
  assert.equal(h.state.messages.length, 1);
  assert.equal(h.state.messages[0][1], 'OFFER_FLOATING_UI_SHOW');
});

function ballHarness() {
  const nodes = [], requests = [], writes = [], reads = [];
  let changed, resize;
  const makeNode = () => ({ style: {}, events: {}, attrs: new Set(), isConnected: false,
    setAttribute(name) { this.attrs.add(name); }, removeAttribute(name) { this.attrs.delete(name); },
    hasAttribute(name) { return this.attrs.has(name); }, setPointerCapture() {},
    addEventListener(type, fn) { this.events[type] = fn; }, remove() { this.isConnected = false; },
    getBoundingClientRect() { return { left: parseFloat(this.style.left) || 0, top: parseFloat(this.style.top) || 0 }; }
  });
  const context = vm.createContext({ location: { protocol: 'https:', hostname: 'jobs.example', pathname: '/form' },
    OfferMessages: { async request(...args) { requests.push(args); } },
    document: { getElementById: id => nodes.find(({ host }) => host.id === id && host.isConnected)?.host, createElement() {
      const host = makeNode(), button = makeNode(), status = makeNode();
      host.attachShadow = () => host.shadowRoot = { querySelector: q => q === 'button' ? button : status };
      nodes.push({ host, button, status }); return host;
    }, documentElement: { append(node) { node.isConnected = true; } } },
    chrome: { runtime: {}, storage: { onChanged: { addListener(fn) { changed = fn; } }, local: {
      get(keys, done) { reads.push(keys); done({}); }, set(value, done) { writes.push(value); done(); }
    } } }
  });
  context.window = context;
  context.top = context;
  context.innerWidth = 1000; context.innerHeight = 800;
  context.addEventListener = (_type, fn) => { resize = fn; };
  vm.runInContext(ball, context);
  return { nodes, requests, writes, reads, context, change: (...args) => changed(...args), resize: () => resize() };
}

test('自动小球不读取简历，重复注入不叠加，点击显示面板，关闭恢复入口', async () => {
  const h = ballHarness();
  assert.deepEqual(Array.from(h.reads[0]), ['offerFloatingBallPosition']);
  assert.equal(h.requests.length, 0);
  vm.runInContext(ball, h.context);
  assert.equal(h.nodes.length, 1);
  const { host, button } = h.nodes[0];
  button.events.click({ detail: 1 }); await flush();
  assert.equal(h.requests[0][1], 'OFFER_FLOATING_BALL_OPEN');
  assert.equal(host.style.display, 'none');
  h.context.OfferFloatingBall.setPanelVisible(false);
  assert.equal(host.style.display, 'block');
  h.change({ offerFloatingBallEnabled: { newValue: false } }, 'local');
  assert.equal(host.isConnected, false);
});

test('国聘等待保存时收起面板仍有提醒，下一条清除且不覆盖打开失败的提示', () => {
  const h = ballHarness(), { status } = h.nodes[0];
  const ball = h.context.OfferFloatingBall;
  ball.setPanelVisible(true);
  ball.setReviewPending(true);
  ball.setPanelVisible(false);
  assert.match(status.textContent, /国聘待保存.*检查并补填/);
  assert.ok(status.hasAttribute('data-review'));
  ball.setReviewPending(false);
  assert.equal(status.textContent, '');
  status.textContent = '打开失败';
  ball.setReviewPending(false);
  assert.equal(status.textContent, '打开失败');
  assert.equal(h.requests.length, 0);
});

test('国聘复用 Edge 已注册的旧小球，补齐提醒且不重复挂载或打开浮窗', () => {
  const h = ballHarness();
  const { mount, setPanelVisible } = h.context.OfferFloatingBall;
  h.context.OfferFloatingBall = Object.freeze({ mount, setPanelVisible });
  vm.runInContext(ball, h.context);
  h.context.OfferFloatingBall.setReviewPending(true);
  const { status } = h.nodes[0];
  assert.match(status.textContent, /国聘待保存/);
  status.textContent = '';
  h.context.OfferFloatingBall.setPanelVisible(false);
  assert.match(status.textContent, /补填/);
  assert.equal(h.nodes.length, 1);
  assert.equal(h.requests.length, 0);
  h.context.OfferFloatingBall.setReviewPending(false);
  assert.equal(status.textContent, '');
});

test('拖动贴边与位置保存，拖动后的点击不打开，视口缩小仍留在屏幕内', async () => {
  const h = ballHarness(), { host, button } = h.nodes[0];
  button.events.pointerdown({ button: 0, isPrimary: true, pointerId: 1, clientX: 950, clientY: 500 });
  button.events.pointermove({ pointerId: 1, clientX: 50, clientY: 700 });
  button.events.pointerup({ pointerId: 1 });
  assert.equal(host.style.left, '10px');
  assert.equal(h.writes[0].offerFloatingBallPosition.side, 'left');
  button.events.click({ detail: 1 }); await flush();
  assert.equal(h.requests.length, 0);
  button.events.click({ detail: 0 }); await flush();
  assert.equal(h.requests.length, 1);
  h.context.innerHeight = 240; h.resize();
  assert.ok(parseFloat(host.style.top) <= 240 - 48 - 10);
});

test('开启设置在用户操作中先请求权限；拒绝授权不保存开启也不注册脚本', async () => {
  let change;
  const sequence = [];
  const toggle = { checked: false, addEventListener(_type, fn) { change = fn; } };
  const status = {};
  const context = vm.createContext({ document: { querySelector: q => q === '#floating-ball-enabled' ? toggle : status },
    OfferMessages: { async request() { sequence.push('sync'); return { enabled: true }; } },
    chrome: { runtime: {}, permissions: {
      contains(_q, done) { done(false); }, request(_q, done) { sequence.push('permission'); done(false); }
    }, storage: { local: { get(_q, done) { done({}); }, set(_q, done) { sequence.push('save'); done(); } } } }
  });
  vm.runInContext(settings, context); await flush();
  toggle.checked = true;
  const pending = change();
  assert.deepEqual(sequence, ['permission']);
  await pending;
  assert.equal(toggle.checked, false);
  assert.equal(toggle.disabled, false);
  assert.match(status.textContent, /未授权/);
  context.chrome.permissions.request = (_q, done) => { sequence.push('permission'); done(true); };
  toggle.checked = true; await change();
  assert.deepEqual(sequence, ['permission', 'permission', 'save', 'sync']);
  assert.equal(toggle.checked, true);
});

test('1.12.0更新日志只说明本版授权和小球功能', () => {
  const log = globalThis.OfferUpdateLog.getUpdateLog('1.12.0');
  assert.ok(log.items.some(item => item.includes('小球')));
  assert.ok(log.items.some(item => item.includes('授权网站访问')));
  assert.ok(!log.items.some(item => item.includes('半自动')));
  assert.ok(!log.items.some(item => item.includes('1.2.0')));
});
