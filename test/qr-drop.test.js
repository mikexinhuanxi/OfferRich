import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { compileFile } from '../scripts/build.mjs';
import '../qr-core.js';
const { linkFor, scanPixels } = globalThis.OfferQr;
const sources = Object.fromEntries(await Promise.all(['vendor/jsqr/jsQR.js', 'qr-background.js', 'content/qr-drop.js', 'content/floating-ui.js'].map(async file => [file, await readFile(new URL('../' + file, import.meta.url), 'utf8')])));
const context = vm.createContext({ Uint8ClampedArray });
vm.runInContext(sources['vendor/jsqr/jsQR.js'], context);
const fixtures = JSON.parse(await readFile(new URL('fixtures/qr-matrices.json', import.meta.url), 'utf8'));
function paint(codes, { inverted = false, rotated = false, vertical = false } = {}) {
  const scale = 5, margin = 28, width = vertical ? 240 : codes.length * 240, height = vertical ? codes.length * 240 : 240;
  const pixels = new Uint8ClampedArray(width * height * 4).fill(inverted ? 0 : 255);
  for (let i = 3; i < pixels.length; i += 4) pixels[i] = 255;
  codes.forEach((code, index) => code.rows.forEach((row, r) => [...row].forEach((bit, c) => {
    if (bit !== '1') return;
    for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) {
      let x = margin + c * scale + dx, y = margin + r * scale + dy;
      if (rotated) [x, y] = [240 - y - 1, x];
      if (vertical) y += index * 240;
      else x += index * 240;
      const offset = (y * width + x) * 4;
      pixels.fill(inverted ? 255 : 0, offset, offset + 3);
    }
  })));
  return { pixels, width, height };
}
test('真实内置解码库读取链接、专用协议与HTML文本，支持反色和旋转', () => {
  for (const fixture of fixtures) for (const options of [{}, { inverted: true }, { rotated: true }]) {
    const { pixels, width, height } = paint([fixture], options);
    assert.deepEqual(scanPixels(pixels, width, height, context.jsQR).values, [fixture.value]);
  }
});
test('发布版 jsQR 保留普通、反色、旋转及多码识别', async () => {
  const name = 'vendor/jsqr/jsQR.js';
  const output = await compileFile(name, Buffer.from(sources[name]));
  assert.ok(output.length < Buffer.byteLength(sources[name]));
  const built = vm.createContext({ Uint8ClampedArray });
  vm.runInContext(output.toString(), built);
  for (const options of [{}, { inverted: true }, { rotated: true }, { vertical: true }]) {
    const { pixels, width, height } = paint(fixtures, options);
    const result = scanPixels(pixels, width, height, built.jsQR);
    assert.deepEqual(new Set(result.values), new Set(fixtures.map(f => f.value)));
    assert.deepEqual(result, scanPixels(pixels, width, height, context.jsQR));
  }
});
test('一张图片中识别多个二维码且去重，不修改原图片像素', () => {
  const { pixels, width, height } = paint([fixtures[0], fixtures[1], fixtures[0]]);
  const before = pixels.slice();
  const result = scanPixels(pixels, width, height, context.jsQR);
  assert.deepEqual(new Set(result.values), new Set([fixtures[0].value, fixtures[1].value]));
  assert.deepEqual(pixels, before);
  assert.equal(result.limited, false);
});
test('空图、异常尺寸与多码上限受控', () => {
  assert.deepEqual(scanPixels(new Uint8ClampedArray(100 * 100 * 4).fill(255), 100, 100, context.jsQR).values, []);
  assert.throws(() => scanPixels([], 0, 1), /尺寸/);
  assert.throws(() => scanPixels([], 5000, 5000), /尺寸/);
  assert.throws(() => scanPixels([], 2, 2), /尺寸/);
  let calls = 0;
  const result = scanPixels(new Uint8ClampedArray(400), 10, 10, () => ({ data: `item-${++calls}`, location: { topLeftCorner: { x: 1, y: 1 }, topRightCorner: { x: 3, y: 1 }, bottomLeftCorner: { x: 1, y: 3 }, bottomRightCorner: { x: 3, y: 3 } } }));
  assert.equal(calls, 12); assert.equal(result.limited, true);
});
test('仅普通HTTP(S)链接可打开，凭据、脚本、专用协议与伪链接只保留文本', () => {
  assert.equal(linkFor(' https://example.com/jobs?x=1&y=2 '), 'https://example.com/jobs?x=1&y=2');
  assert.equal(linkFor('http://example.org'), 'http://example.org/');
  for (const value of ['javascript:alert(1)', 'data:text/html,test', '//example.com', 'https://user:pass@example.com', 'https://example.com\n.evil.test', '<img src=x onerror=alert(1)>', 'weixin://test', 'https://', null]) assert.equal(linkFor(value), null);
});
function backgroundHarness() {
  let handlers;
  const state = { tab: { id: 7, windowId: 9, url: 'https://example.com/jobs' }, focused: true, captures: [], fetched: [], canvases: [], closed: 0, draws: [], opened: [] };
  const runtime = { getURL: path => `chrome-extension://test/${path}` };
  class Canvas {
    constructor(width, height) { this.width = width; this.height = height; state.canvases.push(this); }
    getContext() { return { fillRect() {}, drawImage(...args) { state.draws.push(args); }, getImageData: () => ({ data: paint([fixtures[0]]).pixels }) }; }
  }
  state.clock = 0; state.pauses = [];
  const context = vm.createContext({ URL, Blob, Response, AbortSignal, OffscreenCanvas: Canvas,
    Date: { now: () => state.clock }, setTimeout(fn, ms) { state.pauses.push(ms); state.clock += ms; state.onPause?.(); queueMicrotask(fn); },
    OfferQr: { linkFor, scanPixels: pixels => { state.decoded = pixels; return { values: [fixtures[0].value], limited: false }; } },
    OfferMessages: { listen(value) { handlers = value; }, async request(source, type, payload, options) { state.ready = { source, type, payload, options }; if (state.readyError) throw new Error('disconnected'); } },
    async createImageBitmap() { if (state.holdBitmap) await new Promise(resolve => { state.releaseBitmap = resolve; }); return { width: state.width || 400, height: state.height || 300, close() { state.closed++; } }; },
    async fetch(url, options) {
      state.fetched.push({ url, options }); if (state.fetchError) throw new Error('CORS');
      return new Response(new Uint8Array(state.bodySize || 20), { status: 200, headers: { 'content-type': state.mime || 'image/png', ...(state.contentLength ? { 'content-length': state.contentLength } : {}) } });
    },
    chrome: { runtime, tabs: { create(options, done) {
      if (state.openError) runtime.lastError = { message: 'cannot open tab' };
      else state.opened.push(options);
      done({ id: 100 + state.opened.length }); delete runtime.lastError;
    }, query: (_options, done) => done([state.tab]), captureVisibleTab(id, options, done) {
      state.captures.push({ id, options, at: state.clock });
      const error = state.captureErrors?.shift() || state.captureError;
      if (error) runtime.lastError = { message: error === true ? 'activeTab missing' : error };
      done('data:image/png;base64,local'); delete runtime.lastError;
      if (state.switchTab) state.tab = { ...state.tab, id: 99 };
    } }, windows: { get: (_id, done) => done({ focused: state.focused }) } }
  });
  vm.runInContext(sources['qr-background.js'], context);
  return { state, handlers, sender: () => ({ frameId: 0, tab: { id: 7, windowId: 9 }, url: 'https://example.com/jobs' }), rect: { x: 10, y: 20, width: 100, height: 100, viewportWidth: 1000, viewportHeight: 600 } };
}
test('后台读取拖入图片、限制尺寸并清理位图和画布，不创建窗口', async () => {
  const h = backgroundHarness(); h.state.width = 3200; h.state.height = 1600;
  const result = await h.handlers.OFFER_QR_DROP_DECODE({ url: 'https://example.com/qr.png' }, h.sender());
  assert.equal(result.values[0], fixtures[0].value);
  assert.equal(h.state.fetched[0].options.credentials, 'omit'); assert.equal(h.state.fetched[0].options.referrerPolicy, 'no-referrer');
  assert.equal(h.state.draws[0][7], 1600); assert.equal(h.state.draws[0][8], 800);
  assert.equal(h.state.closed, 1); assert.equal(h.state.canvases[0].width, 0); assert.equal(h.state.canvases[0].height, 0);
  assert.equal(h.state.captures.length, 0);
});
test('拒绝非法来源、危险地址、非图片与超限响应，同页请求不会并发解码', async () => {
  const h = backgroundHarness();
  await assert.rejects(h.handlers.OFFER_QR_DROP_DECODE({}, { ...h.sender(), frameId: 1 }), /普通网页/);
  for (const message of [{ url: 'file:///tmp/image.png' }, { url: 'https://user:pass@example.com/a.png' }, { dataUrl: 'data:text/html;base64,AA==' }]) await assert.rejects(h.handlers.OFFER_QR_DROP_DECODE(message, h.sender()));
  h.state.mime = 'text/html'; await assert.rejects(h.handlers.OFFER_QR_DROP_DECODE({ url: 'https://example.com' }, h.sender()), /无法读取/);
  h.state.mime = 'image/png'; h.state.contentLength = '11000000';
  await assert.rejects(h.handlers.OFFER_QR_DROP_DECODE({ url: 'https://example.com/a.png' }, h.sender()), /10MB/);
  delete h.state.contentLength; h.state.holdBitmap = true;
  const pending = h.handlers.OFFER_QR_DROP_DECODE({ dataUrl: 'data:image/png;base64,AA==' }, h.sender());
  await new Promise(resolve => setImmediate(resolve));
  await assert.rejects(h.handlers.OFFER_QR_DROP_DECODE({ url: 'https://example.com/a.png' }, h.sender()), /正在识别/);
  h.state.releaseBitmap(); await pending;
});
test('无Content-Length的超限图片及过大像素拒绝，失败后释放同页锁', async () => {
  const h = backgroundHarness(); h.state.bodySize = 11 * 1024 * 1024;
  await assert.rejects(h.handlers.OFFER_QR_DROP_DECODE({ url: 'https://example.com/a.png' }, h.sender()), /10MB/);
  h.state.bodySize = 20; h.state.width = 10000; h.state.height = 10000;
  await assert.rejects(h.handlers.OFFER_QR_DROP_DECODE({ url: 'https://example.com/a.png' }, h.sender()), /分辨率/);
  assert.equal(h.state.closed, 1);
  h.state.width = 400; h.state.height = 300;
  assert.equal((await h.handlers.OFFER_QR_DROP_DECODE({ url: 'https://example.com/a.png' }, h.sender())).values.length, 1);
});
test('跨域图片备用读取只裁切指定可见图片，页面切换和权限失败会拒绝', async () => {
  const h = backgroundHarness(); h.state.width = 2000; h.state.height = 1200;
  await h.handlers.OFFER_QR_DROP_CAPTURE({ rect: h.rect }, h.sender());
  assert.equal(h.state.captures[0].id, 9);
  assert.deepEqual(h.state.draws[0].slice(1, 5), [20, 40, 200, 200]);
  for (const change of [x => { x.state.tab.id = 99; }, x => { x.state.focused = false; }, x => { x.rect.x = -1; }]) {
    const h = backgroundHarness(); change(h);
    await assert.rejects(h.handlers.OFFER_QR_DROP_CAPTURE({ rect: h.rect }, h.sender())); assert.equal(h.state.captures.length, 0);
  }
  const switched = backgroundHarness(); switched.state.switchTab = true;
  await assert.rejects(switched.handlers.OFFER_QR_DROP_CAPTURE({ rect: switched.rect }, switched.sender()), /页面已切换/);
  assert.equal(switched.state.closed, 0);
  const denied = backgroundHarness(); denied.state.captureError = true;
  await assert.rejects(denied.handlers.OFFER_QR_DROP_CAPTURE({ rect: denied.rect }, denied.sender()), error => error.code === 'QR_CAPTURE_PERMISSION' && /授权网页扫码/.test(error.message));
});
test('连续截图按全扩展配额排队，不因快速拖动误报缺少授权', async () => {
  const h = backgroundHarness();
  for (let i = 0; i < 4; i++) {
    h.state.tab.id = 7 + i;
    const sender = { ...h.sender(), tab: { id: 7 + i, windowId: 9 } };
    await h.handlers.OFFER_QR_DROP_CAPTURE({ rect: h.rect }, sender);
  }
  assert.deepEqual(h.state.captures.map(item => item.at), [0, 600, 1200, 1800]);
  assert.deepEqual(h.state.pauses, [600, 600, 600]);
});
test('截图配额异常仅自动重试一次，其他错误准确分类且不泄漏原始内容', async () => {
  const h = backgroundHarness(); h.state.captureErrors = ['MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND quota exceeded'];
  await h.handlers.OFFER_QR_DROP_CAPTURE({ rect: h.rect }, h.sender());
  assert.deepEqual(h.state.captures.map(item => item.at), [0, 1100]);
  for (const [raw, code] of [['MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND', 'QR_CAPTURE_RATE'], ['activeTab missing', 'QR_CAPTURE_PERMISSION'], ['Capture disabled by policy', 'QR_CAPTURE_BLOCKED'], ['Unable to capture private-page-details', 'QR_CAPTURE_FAILED']]) {
    const failed = backgroundHarness(); failed.state.captureError = raw;
    await assert.rejects(failed.handlers.OFFER_QR_DROP_CAPTURE({ rect: failed.rect }, failed.sender()), error => error.code === code && !error.message.includes(raw));
    assert.equal(failed.state.captures.length, code === 'QR_CAPTURE_RATE' ? 2 : 1);
  }
});
test('等待截图配额后重新核对标签、URL与焦点，切页不截图且不阻塞后续任务', async () => {
  for (const change of [state => { state.tab.id = 99; }, state => { state.tab.url = 'https://example.org/'; }, state => { state.focused = false; }]) {
    const h = backgroundHarness();
    await h.handlers.OFFER_QR_DROP_CAPTURE({ rect: h.rect }, h.sender());
    h.state.onPause = () => change(h.state);
    await assert.rejects(h.handlers.OFFER_QR_DROP_CAPTURE({ rect: h.rect }, h.sender()), /回到/);
    assert.equal(h.state.captures.length, 1);
    delete h.state.onPause; h.state.tab = { id: 7, url: h.sender().url }; h.state.focused = true;
    await h.handlers.OFFER_QR_DROP_CAPTURE({ rect: h.rect }, h.sender());
    assert.equal(h.state.captures.length, 2);
  }
});
test('授权入口只打开固定扩展页，拒绝非顶层普通网页来源', async () => {
  const h = backgroundHarness();
  await h.handlers.OFFER_QR_CAPTURE_SETTINGS({ url: 'https://evil.test/' }, h.sender());
  assert.equal(h.state.opened[0].url, 'chrome-extension://test/qr-permission.html?tab=7');
  assert.equal(h.state.captures.length, 0);
  await assert.rejects(h.handlers.OFFER_QR_CAPTURE_SETTINGS({}, { ...h.sender(), frameId: 1 }));
  assert.equal(h.state.opened.length, 1);
});
test('后台在来源窗口直接打开去重后的二维码链接，首个激活，其他留在后台', async () => {
  const h = backgroundHarness();
  const result = await h.handlers.OFFER_QR_DROP_OPEN({ urls: ['https://example.org', 'https://example.org/', 'http://example.com/job'] }, h.sender());
  assert.equal(result.opened, 2);
  assert.deepEqual(h.state.opened.map(tab => ({ ...tab })), [
    { url: 'https://example.org/', active: true, windowId: 9, openerTabId: 7 },
    { url: 'http://example.com/job', active: false, windowId: 9, openerTabId: 7 }
  ]);
});
test('自动打开入口拒绝非法来源、协议、凭据和数量，标签创建失败上报错误', async () => {
  const h = backgroundHarness();
  await assert.rejects(h.handlers.OFFER_QR_DROP_OPEN({ urls: ['https://example.com'] }, { ...h.sender(), frameId: 1 }));
  for (const urls of [null, [], Array(13).fill('https://example.com'), ['javascript:alert(1)'], ['https://user:pass@example.com'], ['https://example.com', 'weixin://test']]) {
    await assert.rejects(h.handlers.OFFER_QR_DROP_OPEN({ urls }, h.sender()));
  }
  assert.equal(h.state.opened.length, 0);
  h.state.openError = true;
  await assert.rejects(h.handlers.OFFER_QR_DROP_OPEN({ urls: ['https://example.com'] }, h.sender()), /cannot open tab/);
});
function dropHarness() {
  const listeners = new WeakMap();
  function add(target, key, fn) {
    if (!listeners.has(target)) listeners.set(target, new Map());
    const map = listeners.get(target);
    if (!map.has(key)) map.set(key, new Set());
    map.get(key).add(fn);
    target[key] = (...args) => Promise.all([...(map.get(key) || [])].map(listener => listener(...args)));
  }
  function remove(target, key, fn) {
    const map = listeners.get(target); map?.get(key)?.delete(fn);
    if (!map?.get(key)?.size) { map?.delete(key); delete target[key]; }
  }
  class Element {
    constructor(tag = 'div') { this.tag = tag; this.children = []; this.events = {}; this.hidden = true; this.props = new Map(); this.style = { getPropertyValue: key => this.props.get(key)?.[0] || '', getPropertyPriority: key => this.props.get(key)?.[1] || '', setProperty: (key, ...value) => this.props.set(key, value), removeProperty: key => this.props.delete(key) }; }
    addEventListener(key, fn) { add(this.events, key, fn); }
    removeEventListener(key, fn) { remove(this.events, key, fn); }
    contains(node) { return this === node || this.children.some(child => child.contains(node)); }
    setPointerCapture(id) { this.pointerId = id; }
    hasPointerCapture(id) { return this.pointerId === id; }
    releasePointerCapture() { this.pointerId = null; }
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren() { this.children = []; }
    setAttribute(key, value) { this[key] = value; }
    removeAttribute(key) { delete this[key]; }
    focus() { this.focused = true; } select() { this.selected = true; }
  }
  const nodes = Object.fromEntries(['data-qr-drop-hint', 'data-qr-result', 'data-qr-status', 'data-qr-values', 'data-qr-dismiss', 'data-drag-handle', 'data-qr-scan-hint', 'data-qr-drag-toggle'].map(key => [key, new Element()]));
  const root = new Element(); root.querySelector = selector => nodes[selector.slice(1, -1)]; root.contains = node => node.internal;
  const host = new Element(); const state = { doc: {}, window: {}, requests: [], copied: [], rect: { left: 600, top: 20, width: 380, height: 500 } };
  host.getBoundingClientRect = () => ({ ...state.rect, left: Number.parseFloat(host.style.left ?? state.rect.left), top: Number.parseFloat(host.style.top ?? state.rect.top) });
  nodes['data-drag-handle'].getBoundingClientRect = () => ({ bottom: host.getBoundingClientRect().top + 64 });
  nodes['data-qr-scan-hint'].textContent = '拖动浮窗覆盖二维码 · 松开扫描';
  class FileReader { readAsDataURL(file) { this.result = file.type ? `data:${file.type};base64,AA==` : 'data:application/octet-stream;base64,AA=='; this.onload(); } }
  const context = vm.createContext({ URL, Blob, FileReader, AbortSignal, crypto: globalThis.crypto,
    OfferQr: globalThis.OfferQr,
    OfferMessages: { listen(handlers, allowed) { state.handlers = handlers; state.allowed = allowed; }, async request(_source, type, payload) { state.requests.push({ type, payload }); if (type === 'OFFER_QR_DROP_OPEN') { if (state.openError) throw new Error('cannot open tab'); return {}; } if (type === 'OFFER_QR_DROP_CAPTURE') { state.captureVisibility = host.style.getPropertyValue('visibility'); state.scanning = host['data-qr-scanning']; if (state.captureError) throw Object.assign(new Error('网页扫码尚未授权，请点击工具栏或授权网页扫码'), { code: state.captureCode || 'QR_CAPTURE_PERMISSION' }); } if (state.wait) return new Promise(resolve => { state.release = resolve; }); if (type === 'OFFER_QR_DROP_DECODE' && state.failRead) throw new Error('CORS'); return state.result || { values: [fixtures[0].value], limited: false }; } },
    document: { removeEventListener: (key, fn) => remove(state.doc, key, fn), addEventListener: (key, fn) => add(state.doc, key, fn), createElement: tag => {
      const element = new Element(tag);
      if (tag === 'template') element.content = { querySelector: () => ({ getAttribute: () => state.htmlSrc }) };
      return element;
    } },
    window: { innerWidth: 1000, innerHeight: 600, addEventListener: (key, fn) => add(state.window, key, fn), removeEventListener: (key, fn) => remove(state.window, key, fn) },
    navigator: { clipboard: { async writeText(value) { if (state.copyError) throw new Error('denied'); state.copied.push(value); } } },
    requestAnimationFrame: fn => fn()
  });
  vm.runInContext(sources['content/qr-drop.js'], context);
  const api = context.OfferQrDrop; const controller = api.bind(root, host);
  function transfer(options = {}) { return { files: [], types: ['text/uri-list'], getData: type => type === 'text/uri-list' ? 'https://example.com/qr.png' : '', ...options }; }
  function event(dt = transfer(), options = {}) { return { isTrusted: true, dataTransfer: dt, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; }, stopImmediatePropagation() { this.stopped = true; }, ...options }; }
  function bindWindowDrag(enabled = false) {
    Object.assign(context, { root, host, qrDrop: controller, windowDragCleanup: null, dragScanEnabled: enabled });
    const floating = sources['content/floating-ui.js'];
    vm.runInContext(floating.slice(floating.indexOf('function setDragScanEnabled('), floating.indexOf('async function startAutofill()')), context);
    context.bindDragScanToggle();
    context.bindDrag();
    return (type, x = 650, y = 40, options = {}) => nodes['data-drag-handle'].events[type]?.(event(undefined, { button: 0, pointerId: 1, clientX: x, clientY: y, target: { closest: () => null }, ...options }));
  }
  return { nodes, root, host, state, api, controller, transfer, event, context, bindWindowDrag };
}
const flush = () => new Promise(resolve => setImmediate(resolve));
test('网页图片拖入浮窗识别后立即打开链接，无需再次点击，原图优先且保留结果', async () => {
  const h = dropHarness();
  const image = { tagName: 'IMG', currentSrc: 'https://cdn.example.com/qr.png', isConnected: true };
  h.state.doc.dragstart({ isTrusted: true, composedPath: () => [image] });
  const over = h.event(); h.root.events.dragover(over);
  assert.equal(over.prevented, true); assert.equal(h.nodes['data-qr-drop-hint'].hidden, false);
  const drop = h.event(); h.root.events.drop(drop); await flush();
  assert.equal(drop.prevented, true); assert.equal(drop.stopped, true);
  assert.equal(h.state.requests[0].payload.url, image.currentSrc);
  assert.equal(h.nodes['data-qr-result'].hidden, false); assert.equal(h.nodes['data-qr-drop-hint'].hidden, true);
  const card = h.nodes['data-qr-values'].children[0];
  assert.equal(card.children[0].value, fixtures[0].value);
  assert.equal(card.children[1].children[0].href, fixtures[0].value);
  assert.equal(h.state.requests[1].type, 'OFFER_QR_DROP_OPEN');
  assert.deepEqual(Array.from(h.state.requests[1].payload.urls), [fixtures[0].value]);
  assert.match(h.nodes['data-qr-status'].textContent, /打开 1 个链接/);
});
test('本地图片支持空MIME扩展名识别，不接受多文件、非图片和超限输入', async () => {
  const h = dropHarness();
  for (const files of [[{ name: 'x.pdf', type: 'application/pdf', size: 10 }], [{ name: 'x.png', type: 'image/png', size: 11 * 1024 * 1024 }], [{}, {}]]) assert.throws(() => h.api.droppedImage(h.transfer({ files }), null));
  h.root.events.drop(h.event(h.transfer({ types: ['Files'], files: [{ name: 'qr.jpg', type: '', size: 10 }] })));
  await flush();
  assert.equal(h.state.requests[0].payload.dataUrl, 'data:image/jpeg;base64,AA==');
  assert.equal(h.state.requests.length, 2);
});
test('跨标签图片HTML提取原图；危险URL、普通文本和非真实拖放不会触发识别', async () => {
  const h = dropHarness(); h.state.htmlSrc = 'https://cdn.example.com/image.png';
  const transfer = h.transfer({ getData: type => type === 'text/html' ? '<a href="https://example.com"><img src="https://cdn.example.com/image.png"></a>' : 'https://example.com' });
  assert.equal(h.api.droppedImage(transfer).url, h.state.htmlSrc);
  for (const value of ['javascript:alert(1)', 'data:text/html,test', 'https://user:pass@example.com/a.png']) assert.equal(h.api.imageUrl(value), '');
  const untrusted = h.event(h.transfer(), { isTrusted: false }); h.root.events.drop(untrusted);
  const text = h.event(h.transfer({ types: ['text/plain'] })); h.root.events.dragover(text); h.root.events.drop(text);
  await flush(); assert.equal(h.state.requests.length, 0); assert.equal(text.prevented, undefined); assert.equal(untrusted.prevented, undefined);
});
test('跨域读取失败自动从原图可见位置识别，恢复浮窗样式后自动打开链接', async () => {
  const h = dropHarness(); h.state.failRead = true;
  h.host.style.setProperty('visibility', 'visible', 'important');
  const image = { tagName: 'IMG', currentSrc: 'https://cdn.example.com/qr.png', isConnected: true, getBoundingClientRect: () => ({ left: 10, top: 20, width: 150, height: 150 }) };
  h.state.doc.dragstart({ isTrusted: true, composedPath: () => [image] });
  h.root.events.drop(h.event()); await flush();
  assert.deepEqual(h.state.requests.map(item => item.type), ['OFFER_QR_DROP_DECODE', 'OFFER_QR_DROP_CAPTURE', 'OFFER_QR_DROP_OPEN']);
  assert.equal(h.state.requests[1].payload.rect.x, 10);
  assert.equal(h.host.style.getPropertyValue('visibility'), 'visible'); assert.equal(h.host.style.getPropertyPriority('visibility'), 'important');
});
test('结果文本不解析HTML，专用协议不提供链接，复制失败可手动选择', async () => {
  const h = dropHarness(); h.state.result = { values: fixtures.map(item => item.value), limited: false };
  h.root.events.drop(h.event()); await flush();
  const cards = h.nodes['data-qr-values'].children;
  assert.equal(cards.length, 4);
  assert.equal(cards[3].children[0].value, fixtures[3].value);
  assert.equal(cards[3].children[1].children.length, 1);
  assert.equal(cards[0].children[1].children[0].rel, 'noopener noreferrer');
  await cards[0].children[1].children[1].events.click(); assert.equal(h.state.copied[0], fixtures[0].value);
  h.state.copyError = true; await cards[3].children[1].children[0].events.click(); assert.equal(cards[3].children[0].selected, true);
});
test('多码自动打开有效链接且去重，空结果和纯文本或专用协议不触发打开', async () => {
  const h = dropHarness();
  h.state.result = { values: ['https://example.org', 'https://example.org/', 'http://example.com/job', 'weixin://test', '普通文本'], limited: false };
  h.root.events.drop(h.event()); await flush();
  assert.deepEqual(Array.from(h.state.requests[1].payload.urls), ['https://example.org/', 'http://example.com/job']);
  for (const values of [[], ['普通文本', 'weixin://test', 'javascript:alert(1)', 'https://user:pass@example.com']]) {
    const text = dropHarness(); text.state.result = { values, limited: false };
    text.root.events.drop(text.event()); await flush();
    assert.equal(text.state.requests.length, 1);
  }
});
test('自动打开失败保留识别结果和手动链接，不重试解码或触发截图', async () => {
  const h = dropHarness(); h.state.openError = true;
  h.root.events.drop(h.event()); await flush();
  assert.deepEqual(h.state.requests.map(item => item.type), ['OFFER_QR_DROP_DECODE', 'OFFER_QR_DROP_OPEN']);
  assert.match(h.nodes['data-qr-status'].textContent, /自动打开失败/);
  assert.equal(h.nodes['data-qr-values'].children[0].children[1].children[0].href, fixtures[0].value);
});
test('重复拖入被串行保护，收起或关闭浮窗后不回显过期结果', async () => {
  for (const close of [h => h.controller.reset(), h => h.nodes['data-qr-dismiss'].events.click(), h => h.state.window.pagehide()]) {
    const h = dropHarness(); h.state.wait = true;
    h.root.events.drop(h.event()); await flush();
    h.root.events.drop(h.event()); assert.equal(h.state.requests.length, 1);
    close(h); h.state.release({ values: [fixtures[0].value], limited: false }); await flush();
    assert.equal(h.nodes['data-qr-values'].children.length, 0); assert.equal(h.nodes['data-qr-result'].hidden, true);
    assert.equal(h.state.requests.length, 1);
  }
});
test('拖动标题栏时轻微透明，松开扫描最终覆盖区域，保留标题栏和外框完成本机解码并打开链接', async () => {
  const h = dropHarness(), pointer = h.bindWindowDrag(true);
  h.host.style.setProperty('opacity', '0.95', 'important');
  pointer('pointerdown'); pointer('pointermove', 250, 140);
  assert.equal(h.host.style.getPropertyValue('opacity'), '0.72');
  assert.equal(h.state.requests.length, 0);
  pointer('pointerup', 270, 160); await flush();
  assert.deepEqual(h.state.requests.map(item => item.type), ['OFFER_QR_DROP_CAPTURE', 'OFFER_QR_DROP_OPEN']);
  assert.deepEqual({ ...h.state.requests[0].payload.rect }, { x: 222, y: 204, width: 376, height: 396, viewportWidth: 1000, viewportHeight: 600 });
  assert.equal(h.state.captureVisibility, ''); assert.equal(h.state.scanning, '');
  assert.equal(h.host.style.getPropertyValue('visibility'), '');
  assert.equal(h.host.style.getPropertyValue('opacity'), '0.95');
  assert.equal(h.host.style.getPropertyPriority('opacity'), 'important');
  assert.equal(h.nodes['data-drag-handle'].pointerId, null);
  assert.equal(h.state.doc.keydown, undefined);
  assert.match(h.nodes['data-qr-status'].textContent, /打开 1 个链接/);
});
test('标题栏单击、微小抖动、按钮、右键、非真实或第二指针不会扫码', async () => {
  for (const options of [{}, { button: 2 }, { isTrusted: false }, { isPrimary: false }, { target: { closest: () => ({}) } }]) {
    const h = dropHarness(), pointer = h.bindWindowDrag(true);
    pointer('pointerdown', 650, 40, options); pointer('pointermove', 652, 41); pointer('pointerup', 652, 41); await flush();
    assert.equal(h.state.requests.length, 0); assert.equal(h.host.style.getPropertyValue('opacity'), '');
  }
  const h = dropHarness(), pointer = h.bindWindowDrag(true);
  pointer('pointerdown'); pointer('pointermove', 250, 140, { pointerId: 2 }); pointer('pointerup', 250, 140, { pointerId: 2 });
  assert.equal(h.host.style.left, undefined); assert.equal(h.state.requests.length, 0);
  h.context.windowDragCleanup();
});
test('Esc、失焦、缩放、指针中断、关闭和离开页面恢复透明度并取消扫码', async () => {
  for (const cancel of [(h) => h.state.doc.keydown(h.event(undefined, { key: 'Escape' })), h => h.state.window.resize(), h => h.state.window.blur(), (_h, pointer) => pointer('pointercancel'), (_h, pointer) => pointer('lostpointercapture'), h => { h.context.windowDragCleanup(); h.controller.reset(); }, h => h.state.window.pagehide()]) {
    const h = dropHarness(), pointer = h.bindWindowDrag(true);
    pointer('pointerdown'); pointer('pointermove', 250, 140); cancel(h, pointer); await flush();
    assert.equal(h.host.style.getPropertyValue('opacity'), ''); assert.equal(h.state.requests.length, 0);
    assert.equal(h.state.doc.keydown, undefined); assert.equal(h.state.window.resize, undefined);
    assert.equal(h.context.windowDragCleanup, null);
    pointer('pointerup', 300, 180); assert.equal(h.state.requests.length, 0);
  }
});
test('扫码裁切到视口，空结果不打开链接，权限失败恢复浮窗并提示', async () => {
  const h = dropHarness(); h.state.result = { values: [] };
  h.controller.scanCovered({ left: -20, top: -10, width: 250, height: 200 }); await flush();
  assert.deepEqual({ ...h.state.requests[0].payload.rect }, { x: 0, y: 0, width: 230, height: 190, viewportWidth: 1000, viewportHeight: 600 });
  assert.equal(h.state.requests.length, 1); assert.match(h.nodes['data-qr-status'].textContent, /未识别/);
  h.controller.scanCovered({ left: 2000, top: 800, width: 10, height: 10 }); await flush();
  assert.equal(h.state.requests.length, 1);
  const failed = dropHarness(); failed.state.captureError = true;
  failed.controller.scanCovered(failed.state.rect); await flush();
  assert.equal(failed.host.style.getPropertyValue('visibility'), ''); assert.match(failed.nodes['data-qr-status'].textContent, /工具栏/);
});
test('缺少权限提供授权入口，其他截图失败不显示授权按钮，重扫与关闭清理旧入口', async () => {
  const h = dropHarness(); h.state.captureError = true;
  h.controller.scanCovered(h.state.rect); await flush();
  const button = h.nodes['data-qr-values'].children[0].children[0];
  assert.equal(button.textContent, '授权网页扫码');
  assert.equal(h.host['data-qr-scanning'], undefined);
  assert.equal(h.state.requests.length, 1);
  await button.events.click();
  assert.equal(h.state.requests[1].type, 'OFFER_QR_CAPTURE_SETTINGS');
  assert.equal(h.state.requests.length, 2); // Opening settings never captures or opens QR links.
  h.controller.reset(); assert.equal(h.nodes['data-qr-values'].children.length, 0);
  h.state.captureCode = 'QR_CAPTURE_BLOCKED';
  h.controller.scanCovered(h.state.rect); await flush();
  assert.equal(h.nodes['data-qr-values'].children.length, 0);
});
test('连续拖动只处理最新选区并串行截图，旧任务不恢复新任务样式或打开旧结果', async () => {
  const h = dropHarness(), pointer = h.bindWindowDrag(true); h.state.wait = true;
  pointer('pointerdown'); pointer('pointermove', 250, 140); pointer('pointerup', 250, 140); await flush();
  assert.equal(h.state.requests.length, 1);
  pointer('pointerdown', 250, 140); pointer('pointermove', 350, 240); pointer('pointerup', 350, 240); await flush();
  assert.equal(h.state.requests.length, 1);
  h.state.release({ values: ['https://old.example/'] }); await flush();
  assert.equal(h.state.requests.length, 2); assert.equal(h.state.requests[1].type, 'OFFER_QR_DROP_CAPTURE');
  h.state.release({ values: ['https://latest.example/'] }); await flush();
  assert.equal(h.state.requests.length, 3); assert.deepEqual(Array.from(h.state.requests[2].payload.urls), ['https://latest.example/']);
  assert.equal(h.host.style.getPropertyValue('visibility'), ''); assert.equal(h.host.style.getPropertyValue('opacity'), '');
});
test('关闭浮窗后忽略尚未完成的覆盖区域识别', async () => {
  const h = dropHarness(); h.state.wait = true;
  h.controller.scanCovered(h.state.rect); await flush();
  h.controller.reset(); h.state.release({ values: [fixtures[0].value] }); await flush();
  assert.equal(h.state.requests.length, 1); assert.equal(h.nodes['data-qr-result'].hidden, true);
  assert.equal(h.host.style.getPropertyValue('visibility'), '');
});
test('慢速截图和解码期间浮窗主体不隐藏，截图就绪立即恢复内部控件', async () => {
  const h = dropHarness(); h.state.wait = true;
  assert.doesNotThrow(() => h.state.handlers.OFFER_QR_CAPTURE_READY({}));
  h.controller.scanCovered(h.state.rect); await flush();
  const captureId = h.state.requests[0].payload.captureId;
  assert.equal(h.host.style.getPropertyValue('visibility'), '');
  assert.equal(h.host['data-qr-scanning'], '');
  assert.match(h.nodes['data-qr-scan-hint'].textContent, /正在扫码/);
  assert.deepEqual(Array.from(h.state.allowed), ['background']);
  h.state.handlers.OFFER_QR_CAPTURE_READY({ captureId: 'unrelated' });
  assert.equal(h.host['data-qr-scanning'], '');
  h.state.handlers.OFFER_QR_CAPTURE_READY({ captureId });
  assert.equal(h.host['data-qr-scanning'], undefined);
  assert.equal(h.nodes['data-qr-scan-hint'].textContent, '拖动浮窗覆盖二维码 · 松开扫描');
  assert.equal(h.state.requests.length, 1);
  h.state.release({ values: [] }); await flush();
  assert.equal(h.host.style.getPropertyValue('visibility'), '');
  assert.match(sources['content/floating-ui.js'], /:host\(\[data-qr-scanning\]\) \.window\{background:transparent!important;box-shadow:none!important\}/);
  assert.match(sources['content/floating-ui.js'], /\.window>:not\(\.titlebar\).*visibility:hidden!important/);
});
test('旧截图就绪通知不清除新扫描状态，关闭后延迟通知不恢复旧界面', async () => {
  const h = dropHarness(); h.state.wait = true;
  h.controller.scanCovered(h.state.rect); await flush();
  const oldId = h.state.requests[0].payload.captureId;
  h.controller.reset(); h.controller.scanCovered(h.state.rect);
  h.state.release({ values: [] }); await flush();
  const newId = h.state.requests[1].payload.captureId;
  assert.notEqual(oldId, newId);
  h.state.handlers.OFFER_QR_CAPTURE_READY({ captureId: oldId });
  assert.equal(h.host['data-qr-scanning'], '');
  h.controller.reset();
  h.state.handlers.OFFER_QR_CAPTURE_READY({ captureId: newId });
  h.state.release({ values: [] }); await flush();
  assert.equal(h.host['data-qr-scanning'], undefined);
  assert.equal(h.nodes['data-qr-result'].hidden, true);
  assert.equal(h.host.style.getPropertyValue('visibility'), '');
});
test('后台完成截图即通知恢复界面，不等待解码；通知失败仍释放识别资源', async () => {
  for (const readyError of [false, true]) {
    const h = backgroundHarness(); h.state.holdBitmap = true; h.state.readyError = readyError;
    const pending = h.handlers.OFFER_QR_DROP_CAPTURE({ rect: h.rect, captureId: 'capture-test' }, h.sender());
    await flush();
    assert.equal(h.state.ready.type, 'OFFER_QR_CAPTURE_READY');
    assert.equal(h.state.ready.source, 'background');
    assert.equal(h.state.ready.payload.captureId, 'capture-test');
    assert.equal(h.state.ready.options.tabId, 7);
    assert.equal(h.state.ready.options.frameId, 0);
    assert.equal(h.state.decoded, undefined);
    h.state.releaseBitmap(); await pending;
    assert.equal(h.state.closed, 1);
  }
});
test('拖动扫码默认关闭，关闭时仅移动浮窗，开启后才透明并识别', async () => {
  const h = dropHarness(), pointer = h.bindWindowDrag();
  const toggle = h.nodes['data-qr-drag-toggle'];
  assert.equal(toggle['aria-checked'], 'false');
  assert.match(h.nodes['data-qr-scan-hint'].textContent, /拖动此处移动/);
  pointer('pointerdown'); pointer('pointermove', 250, 140);
  assert.equal(h.host.style.getPropertyValue('opacity'), '');
  pointer('pointerup', 250, 140); await flush();
  assert.equal(h.host.style.left, '200px'); assert.equal(h.state.requests.length, 0);
  await toggle.events.click();
  assert.equal(toggle['aria-checked'], 'true');
  pointer('pointerdown', 250, 140); pointer('pointermove', 350, 240);
  assert.equal(h.host.style.getPropertyValue('opacity'), '0.72');
  pointer('pointerup', 350, 240); await flush();
  assert.deepEqual(h.state.requests.map(item => item.type), ['OFFER_QR_DROP_CAPTURE', 'OFFER_QR_DROP_OPEN']);
  await toggle.events.click();
  assert.equal(toggle['aria-checked'], 'false');
  pointer('pointerdown', 350, 240); pointer('pointermove', 450, 340); pointer('pointerup', 450, 340); await flush();
  assert.equal(h.host.style.getPropertyValue('opacity'), ''); assert.equal(h.state.requests.length, 2);
  assert.match(sources['content/floating-ui.js'], /role="switch" aria-checked="false" data-qr-drag-toggle>[\s\S]*?<\/button><button type="button" data-edit>编辑资料/);
});
test('关闭开关立即取消拖动扫码，清理扫描状态且旧结果不自动打开', async () => {
  const h = dropHarness(), pointer = h.bindWindowDrag(true); h.state.wait = true;
  pointer('pointerdown'); pointer('pointermove', 250, 140); pointer('pointerup', 250, 140); await flush();
  const captureId = h.state.requests[0].payload.captureId;
  assert.equal(h.host['data-qr-scanning'], '');
  await h.nodes['data-qr-drag-toggle'].events.click();
  assert.equal(h.host['data-qr-scanning'], undefined);
  assert.match(h.nodes['data-qr-scan-hint'].textContent, /拖动此处移动/);
  h.state.handlers.OFFER_QR_CAPTURE_READY({ captureId });
  h.state.release({ values: [fixtures[0].value] }); await flush();
  assert.equal(h.nodes['data-qr-result'].hidden, true); assert.equal(h.state.requests.length, 1);
  await h.nodes['data-qr-drag-toggle'].events.click();
  pointer('pointerdown', 250, 140); pointer('pointermove', 350, 240);
  await h.nodes['data-qr-drag-toggle'].events.click();
  assert.equal(h.host.style.getPropertyValue('opacity'), ''); assert.equal(h.context.windowDragCleanup, null);
  pointer('pointerup', 350, 240); await flush();
  assert.equal(h.state.requests.length, 1);
});
test('拖动扫码开关不影响图片拖入和正在进行的图片识别', async () => {
  const h = dropHarness(); h.bindWindowDrag(); h.state.wait = true;
  h.root.events.drop(h.event()); await flush();
  await h.nodes['data-qr-drag-toggle'].events.click();
  await h.nodes['data-qr-drag-toggle'].events.click();
  h.state.release({ values: [fixtures[0].value] }); await flush();
  assert.deepEqual(h.state.requests.map(item => item.type), ['OFFER_QR_DROP_DECODE', 'OFFER_QR_DROP_OPEN']);
  assert.equal(h.nodes['data-qr-result'].hidden, false);
});
