import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../message-protocol.js', import.meta.url), 'utf8');
function harness() {
  let listener;
  let transport;
  const runtime = { id: 'extension-id', onMessage: { addListener(fn) { listener = fn; } },
    sendMessage(message, done) { transport(message, done); } };
  const context = vm.createContext({ chrome: { runtime }, setTimeout, clearTimeout, console });
  vm.runInContext(source, context);
  return { api: context.OfferMessages, runtime,
    transport(fn) { transport = fn; },
    receive(message, sender = { id: runtime.id }) { return new Promise(resolve => listener(message, sender, resolve)); },
    connect() { transport = (message, done) => listener(message, { id: runtime.id }, done); } };
}
const envelope = (extra = {}) => ({ channel: 'offerrich', version: 1, source: 'popup', type: 'RUN',
  requestId: 'one', payload: {}, deadline: Date.now() + 10000, ...extra });

test('协议关联成功响应和异步异常，并保留错误码', async () => {
  const h = harness();
  h.api.listen({ RUN: ({ n }) => n * 2, FAIL: async () => { throw Object.assign(new Error('失败样例'), { code: 'SAMPLE' }); } }, ['popup']);
  h.connect();
  assert.equal(await h.api.request('popup', 'RUN', { n: 3 }), 6);
  await assert.rejects(h.api.request('popup', 'FAIL'), error => error.code === 'SAMPLE' && error.message === '失败样例');
});

test('拒绝不同扩展、非法来源、旧版本和过期请求，处理器不执行', async () => {
  const h = harness(); let calls = 0;
  h.api.listen({ RUN: () => { calls++; } }, ['popup']);
  for (const [message, sender] of [
    [envelope(), { id: 'other-extension' }], [envelope({ source: 'page' })],
    [envelope({ version: 2 })], [envelope({ deadline: Date.now() - 1 })],
    [envelope({ payload: [] })], [envelope({ requestId: '' })]
  ]) assert.equal((await h.receive(message, sender)).ok, false);
  assert.equal(calls, 0);
});

test('同一请求不会重复执行网页动作', async () => {
  const h = harness(); let calls = 0;
  h.api.listen({ RUN: () => ++calls }, ['popup']);
  const message = envelope();
  assert.equal((await h.receive(message)).result, 1);
  assert.equal((await h.receive(message)).error.code, 'DUPLICATE_OR_BUSY');
  assert.equal(calls, 1);
});

test('错配响应不能作为成功；超时不重发，迟到响应不影响下一次请求', async () => {
  const h = harness(); let calls = 0; let late;
  h.transport((message, done) => { calls++; late = () => done({ ...message, ok: true, result: 7 }); });
  await assert.rejects(h.api.request('popup', 'RUN', {}, { timeout: 5 }), error => error.code === 'TIMEOUT');
  assert.equal(calls, 1);
  late();
  h.transport((message, done) => done({ ...message, requestId: 'wrong', ok: true }));
  await assert.rejects(h.api.request('popup', 'RUN'), error => error.code === 'INVALID_RESPONSE');
  h.transport((message, done) => done({ ...message, ok: true, result: 9 }));
  assert.equal(await h.api.request('popup', 'RUN'), 9);
});

test('扩展上下文失效和无接收端均可结束请求', async () => {
  const h = harness();
  h.transport(() => { throw new Error('Extension context invalidated'); });
  await assert.rejects(h.api.request('popup', 'RUN'), /invalidated/);
  h.transport((_message, done) => { h.runtime.lastError = { message: 'No receiver' }; done(); delete h.runtime.lastError; });
  await assert.rejects(h.api.request('popup', 'RUN'), error => error.code === 'CONNECTION_FAILED');
});
