import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
const files = ['background.js', 'jev-mapping.js', 'update-log.js', 'message-protocol.js', 'popup/unsupported.js'];
const sources = Object.fromEntries(await Promise.all(files.map(async file => [file, await readFile(new URL('../' + file, import.meta.url), 'utf8')])));
function harness() {
  const state = { tab: { id: 7, url: 'https://example.test/apply', status: 'complete' }, injected: [], messages: [], gates: 0 };
  let listener; let click;
  const runtime = { id: 'extension-id', getManifest: () => ({ version: '1.10.0' }),
    onInstalled: { addListener() {} }, onMessage: { addListener(fn) { listener = fn; } },
    sendMessage(message, done) { listener(message, { id: runtime.id }, done); } };
  const context = vm.createContext({ URL, setTimeout, clearTimeout, console: { warn() {} },
    chrome: { runtime, action: {
      onClicked: { addListener(fn) { click = fn; } },
      openPopup: async () => { state.gates++; }, setPopup: (_options, done) => done()
    }, tabs: { query: (_options, done) => done([state.activeTab || state.tab]), get: (_id, done) => done(state.tab),
      sendMessage(_id, message, _options, done) { state.messages.push(message); done({ ...message, ok: true, result: { visible: true } }); }
    }, scripting: { executeScript(options, done) {
      if (state.error) { runtime.lastError = { message: state.error }; done(); delete runtime.lastError; return; }
      if (options.files) state.injected.push(options.files);
      if (state.page && options.func && !options.args) {
        const result = vm.runInNewContext(`(${options.func})()`, state.page);
        done([{ result }]);
        return;
      }
      done([{ result: state.stale ? { moduleLoaded: true, bundleVersion: '1.9.0' } : {} }]);
    } } }
  });
  context.importScripts = (...names) => names.forEach(name => vm.runInContext(sources[name], context));
  vm.runInContext(sources['background.js'], context);
  return { state, click: () => click(state.tab), probe: (payload = {}) => context.OfferMessages.request('popup', 'OFFER_PROBE_TAB', payload) };
}

test('后台区分加载中和受限页面，两者均不注入填写脚本', async () => {
  const h = harness();
  h.state.tab.status = 'loading';
  assert.equal((await h.probe()).state, 'loading');
  h.state.tab.url = 'https://chromewebstore.google.com/detail/example';
  assert.equal((await h.probe()).state, 'unsupported');
  assert.equal(h.state.injected.length, 0);
});

test('正常点击切换面板，恢复重试仅显示面板且协议先于引擎注入', async () => {
  const h = harness();
  await h.click();
  assert.equal(h.state.messages[0].type, 'OFFER_FLOATING_UI_TOGGLE');
  assert.equal((await h.probe()).state, 'ready');
  assert.equal(h.state.messages[1].type, 'OFFER_FLOATING_UI_SHOW');
  assert.equal(h.state.injected[0][0], 'message-protocol.js');
  assert.equal(h.state.messages.some(message => message.type === 'OFFER_AUTOFILL_START'), false);
  h.state.activeTab = { id: 8, url: 'chrome-extension://extension-id/popup/unsupported.html' };
  assert.equal((await h.probe({ tabId: 7 })).state, 'ready');
});

test('启动注入失败有恢复入口，旧脚本不会继续叠加注入', async () => {
  const h = harness();
  h.state.error = 'Cannot access contents of this page';
  await h.click();
  assert.equal(h.state.gates, 1);
  await assert.rejects(h.probe(), /Cannot access/);
  h.state.error = null;
  h.state.stale = true;
  await assert.rejects(h.probe(), /请刷新/);
  assert.equal(h.state.injected.length, 0);
});

test('同版浮窗复用已装载的脚本，残留外壳、小球被移除或模块缺失时仍走注入检查', async () => {
  const h = harness();
  let ball = true;
  const version = '1.10.0';
  const page = h.state.page = {
    document: { getElementById: id => id === 'offer-floating-ball' ? ball : { dataset: { offerVersion: version } } }
  };
  await h.click();
  assert.equal(h.state.injected.length, 1);
  Object.assign(page, {
    __OfferRichBundleVersion: version, __OfferRichRuntimeVersion: version, __OfferFloatingUiVersion: version,
    __OfferSequentialAutofillLoaded: true, __OfferFloatingUiLoaded: true,
    OfferAutofillRuntime: {}, OfferMessages: {}, OfferResumeSchema: {}, OfferCompanyBookmarks: {},
    OfferBookmarkNotes: {}, OfferQr: {}, OfferQrDrop: {}, OfferFloatingBall: {}
  });
  await h.click();
  await h.probe();
  assert.equal(h.state.injected.length, 1);
  assert.deepEqual(h.state.messages.map(m => m.type), ['OFFER_FLOATING_UI_TOGGLE', 'OFFER_FLOATING_UI_TOGGLE', 'OFFER_FLOATING_UI_SHOW']);
  ball = false;
  await h.click();
  assert.equal(h.state.injected.length, 2);
  ball = true;
  delete page.OfferQrDrop;
  await h.click();
  assert.equal(h.state.injected.length, 3);
  page.OfferQrDrop = {};
  page.__OfferRichRuntimeVersion = '1.9.0';
  await assert.rejects(h.probe(), /请刷新/);
  assert.equal(h.state.injected.length, 3);
  assert.equal(h.state.messages.length, 5);
});

test('恢复页显示真实错误并允许重试，成功才关闭窗口', async () => {
  const nodes = new Map(); let calls = 0; let closed = 0;
  const node = id => {
    if (!nodes.has(id)) nodes.set(id, { hidden: false, disabled: false, addEventListener(_type, fn) { this.click = fn; } });
    return nodes.get(id);
  };
  const context = vm.createContext({ URL, location: { href: 'chrome-extension://extension-id/popup/unsupported.html?tabId=7' },
    document: { querySelector: node }, window: { close() { closed++; } },
    OfferMessages: { async request() { if (++calls === 1) throw new Error('测试启动失败'); return { supported: true }; } }
  });
  vm.runInContext(sources['popup/unsupported.js'], context);
  await new Promise(resolve => setImmediate(resolve));
  assert.match(node('#gate-tip').textContent, /测试启动失败/);
  assert.equal(node('#gate-retry').disabled, false);
  node('#gate-retry').click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(closed, 1);
});

test('兼容弹窗恢复复核帧，去重并跳过失效帧，开始和控制动作只发给选中帧', async () => {
  const nodes = new Map(), calls = [];
  function querySelector(key) {
    if (!nodes.has(key)) nodes.set(key, { style: {}, classList: { toggle() {} }, addEventListener(type, fn) { this[type] = fn; } });
    return nodes.get(key);
  }
  const context = vm.createContext({
    document: { querySelector }, window: { setInterval(fn) { this.poll = fn; } },
    chrome: {
      runtime: { getManifest: () => ({ version: '1.0.0' }) },
      storage: { local: { get: (_keys, cb) => cb({ offerResumeProfile: {} }) } },
      tabs: { query: (_options, cb) => cb([{ id: 5, url: 'https://example.test' }]) },
      scripting: { executeScript: ({ files }, cb) => cb(files ? [0, 2, 3, 2].map(frameId => ({ frameId })) : []) }
    },
    OfferAttachmentSchema: { normalizeAttachments: () => ({}) },
    OfferMessages: { async request(source, type, payload, { frameId }) {
      calls.push([type, frameId, payload.diagnostics]);
      if (frameId === 3) throw new Error('frame detached');
      const status = { OFFER_AUTOFILL_START: 'running', OFFER_AUTOFILL_PAUSE: 'paused', OFFER_AUTOFILL_RESUME: 'running', OFFER_AUTOFILL_STOP: 'stopped' };
      return { status: status[type] || (frameId ? 'reviewing' : 'completed'), total: frameId ? 1 : 5, matched: 1, detected: 1 };
    } }
  });
  vm.runInContext(await readFile(new URL('../popup/popup.js', import.meta.url), 'utf8'), context);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls.splice(0), [0, 2, 3].map(id => ['OFFER_AUTOFILL_STATUS', id, false]));
  for (const key of ['review-prev', 'review-next', 'review-continue', 'start-fill', 'pause-fill', 'pause-fill', 'stop-fill']) {
    await querySelector('#' + key).click();
  }
  await context.window.poll();
  assert.deepEqual(calls.map(([type, id]) => type.slice('OFFER_AUTOFILL_'.length) + '/' + id), [
    'REVIEW_PREVIOUS/2', 'REVIEW_NEXT/2', 'REVIEW_CONTINUE/2', 'INSPECT/0', 'INSPECT/2', 'INSPECT/3',
    'START/0', 'PAUSE/0', 'RESUME/0', 'STOP/0', 'STATUS/0'
  ]);
  assert.equal(calls.at(-1)[2], false);
});
