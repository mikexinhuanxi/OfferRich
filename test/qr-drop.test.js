import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import '../qr-core.js';
const { linkFor, scanPixels } = globalThis.OfferQr;
const sources = Object.fromEntries(await Promise.all(['vendor/jsqr/jsQR.js', 'qr-background.js', 'content/qr-drop.js', 'content/floating-ui.js'].map(async file => [file, await readFile(new URL('../' + file, import.meta.url), 'utf8')])));
const context = vm.createContext({ Uint8ClampedArray });
vm.runInContext(sources['vendor/jsqr/jsQR.js'], context);
const fixtures = JSON.parse(await readFile(new URL('fixtures/qr-matrices.json', import.meta.url), 'utf8'));
function paint(codes, { inverted = false, rotated = false } = {}) {
  const scale = 5, margin = 28, width = codes.length * 240, height = 240;
  const pixels = new Uint8ClampedArray(width * height * 4).fill(inverted ? 0 : 255);
  for (let i = 3; i < pixels.length; i += 4) pixels[i] = 255;
  codes.forEach((code, index) => code.rows.forEach((row, r) => [...row].forEach((bit, c) => {
    if (bit !== '1') return;
    for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) {
      let x = margin + c * scale + dx, y = margin + r * scale + dy;
      if (rotated) [x, y] = [height - y - 1, x];
      const offset = (y * width + index * 240 + x) * 4;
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
  const runtime = {};
  class Canvas {
    constructor(width, height) { this.width = width; this.height = height; state.canvases.push(this); }
    getContext() { return { fillRect() {}, drawImage(...args) { state.draws.push(args); }, getImageData: () => ({ data: paint([fixtures[0]]).pixels }) }; }
  }
  const context = vm.createContext({ URL, Blob, Response, AbortSignal, OffscreenCanvas: Canvas,
    OfferQr: { linkFor, scanPixels: pixels => { state.decoded = pixels; return { values: [fixtures[0].value], limited: false }; } },
    OfferMessages: { listen(value) { handlers = value; } },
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
      state.captures.push({ id, options }); if (state.captureError) runtime.lastError = { message: 'activeTab missing' };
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
  await assert.rejects(denied.handlers.OFFER_QR_DROP_CAPTURE({ rect: denied.rect }, denied.sender()), /工具栏/);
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
  class Element {
    constructor(tag = 'div') { this.tag = tag; this.children = []; this.events = {}; this.hidden = true; this.props = new Map(); this.style = { getPropertyValue: key => this.props.get(key)?.[0] || '', getPropertyPriority: key => this.props.get(key)?.[1] || '', setProperty: (key, ...value) => this.props.set(key, value), removeProperty: key => this.props.delete(key) }; }
    addEventListener(key, fn) { this.events[key] = fn; }
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren() { this.children = []; }
    setAttribute(key, value) { this[key] = value; }
    focus() { this.focused = true; } select() { this.selected = true; }
  }
  const nodes = Object.fromEntries(['data-qr-drop-hint', 'data-qr-result', 'data-qr-status', 'data-qr-values', 'data-qr-dismiss'].map(key => [key, new Element()]));
  const root = new Element(); root.querySelector = selector => nodes[selector.slice(1, -1)]; root.contains = node => node.internal;
  const host = new Element(); const state = { doc: {}, window: {}, requests: [], copied: [] };
  class FileReader { readAsDataURL(file) { this.result = file.type ? `data:${file.type};base64,AA==` : 'data:application/octet-stream;base64,AA=='; this.onload(); } }
  const context = vm.createContext({ URL, Blob, FileReader, AbortSignal,
    OfferQr: globalThis.OfferQr,
    OfferMessages: { async request(_source, type, payload) { state.requests.push({ type, payload }); if (type === 'OFFER_QR_DROP_OPEN') { if (state.openError) throw new Error('cannot open tab'); return {}; } if (state.wait) return new Promise(resolve => { state.release = resolve; }); if (type === 'OFFER_QR_DROP_DECODE' && state.failRead) throw new Error('CORS'); return state.result || { values: [fixtures[0].value], limited: false }; } },
    document: { addEventListener: (key, fn) => { state.doc[key] = fn; }, createElement: tag => {
      const element = new Element(tag);
      if (tag === 'template') element.content = { querySelector: () => ({ getAttribute: () => state.htmlSrc }) };
      return element;
    } },
    window: { innerWidth: 1000, innerHeight: 600, addEventListener: (key, fn) => { state.window[key] = fn; } },
    navigator: { clipboard: { async writeText(value) { if (state.copyError) throw new Error('denied'); state.copied.push(value); } } },
    requestAnimationFrame: fn => fn()
  });
  vm.runInContext(sources['content/qr-drop.js'], context);
  const api = context.OfferQrDrop; const controller = api.bind(root, host);
  function transfer(options = {}) { return { files: [], types: ['text/uri-list'], getData: type => type === 'text/uri-list' ? 'https://example.com/qr.png' : '', ...options }; }
  function event(dt = transfer(), options = {}) { return { isTrusted: true, dataTransfer: dt, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; }, ...options }; }
  return { nodes, root, host, state, api, controller, transfer, event };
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
