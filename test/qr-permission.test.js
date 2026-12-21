import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
const source = await readFile(new URL('../qr-permission.js', import.meta.url), 'utf8');
function harness(search = '?tab=7') {
  const elements = Object.fromEntries(['#authorize', '#return', '#status'].map(id => [id, { events: {}, addEventListener(type, fn) { this.events[type] = fn; } }]));
  const state = { requested: [], updated: [], granted: true };
  const runtime = {};
  vm.runInNewContext(source, { URLSearchParams, location: { search }, document: { querySelector: selector => elements[selector] }, chrome: {
    runtime, permissions: { request(options, done) { state.requested.push(options); if (state.error) runtime.lastError = { message: 'blocked' }; done(state.granted); delete runtime.lastError; } },
    tabs: { update(id, options, done) { state.updated.push({ id, options }); if (state.closed) runtime.lastError = { message: 'tab closed' }; done({}); delete runtime.lastError; } }
  } });
  return { state, elements };
}
test('授权页只在点击时直接请求可选权限，成功、拒绝及失败状态明确且不自动截图', async () => {
  const h = harness(); assert.equal(h.state.requested.length, 0);
  const pending = h.elements['#authorize'].events.click();
  assert.equal(h.state.requested.length, 1); // Must precede any awaited work.
  assert.deepEqual(Array.from(h.state.requested[0].origins), ['<all_urls>']);
  await pending;
  assert.match(h.elements['#status'].textContent, /已授权/);
  assert.equal(h.state.updated.length, 0);
  h.state.granted = false; await h.elements['#authorize'].events.click();
  assert.match(h.elements['#status'].textContent, /未授权/);
  h.state.error = true; await h.elements['#authorize'].events.click();
  assert.match(h.elements['#status'].textContent, /授权失败/);
  assert.equal(h.elements['#authorize'].disabled, false);
});
test('返回只激活固定来源标签；非法参数与已关闭网页有可用提示', async () => {
  const h = harness(); await h.elements['#return'].events.click();
  assert.equal(h.state.updated[0].id, 7); assert.equal(h.state.updated[0].options.active, true);
  h.state.closed = true; await h.elements['#return'].events.click();
  assert.match(h.elements['#status'].textContent, /已关闭/);
  for (const search of ['', '?tab=javascript:alert(1)', '?tab=-1', '?tab=1.1', '?tab=999999999999999999999']) {
    const invalid = harness(search); await invalid.elements['#return'].events.click();
    assert.equal(invalid.state.updated.length, 0); assert.match(invalid.elements['#status'].textContent, /手动/);
  }
});
