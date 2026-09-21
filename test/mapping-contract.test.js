import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import '../content/site-mappings.js';
const mappings = globalThis.OfferSiteMappings;
const field = { metadata: { label: '姓名', controlType: 'input' } };
const entry = { sectionId: 'basicInfo', fieldId: 'name', key: 'basicInfo.0.name' };
const rule = () => mappings.makeRule('https://example.test/apply', [field], field, entry);

test('旧映射可读取，未来版本、损坏字段和过期映射不生效', () => {
  const old = rule(); delete old.version; delete old.route;
  assert.equal(mappings.lookup([old], old.site, [field]).length, 1);
  for (const patch of [{ version: 99 }, { field: null }, { updatedAt: 0 }, { site: old.site + '?secret=1' }])
    assert.equal(mappings.lookup([{ ...old, ...patch }], old.site, [field]).length, 0);
});

test('SPA 路由隔离且不保存原始片段与查询参数；旧映射不迁移到未知路由', () => {
  const url = 'https://example.test/apply#/education?token=SECRET';
  const r = mappings.makeRule(url, [field], field, entry);
  assert.equal(mappings.lookup([r], url, [field]).length, 1);
  assert.equal(mappings.lookup([r], url.replace('education', 'work'), [field]).length, 0);
  assert.equal(mappings.lookup([rule()], url, [field]).length, 0);
  assert.doesNotMatch(JSON.stringify(r), /SECRET|education/);
  assert.equal(mappings.executionScope('https://example.test/apply#name'), 'https://example.test/apply');
  assert.notEqual(mappings.executionScope(url), mappings.executionScope(url.replace('SECRET', 'NEW')));
});

test('冲突映射及同结构多控件不能选取第一个猜填', () => {
  const r = rule();
  assert.equal(mappings.lookup([r, { ...r, field: { ...r.field, fieldId: 'phone' } }], r.site, [field]).length, 0);
  assert.throws(() => mappings.makeRule(r.site, [field, field], field, entry), /多个相同结构/);
});

const source = await readFile(new URL('../content/site-mappings.js', import.meta.url), 'utf8');
function storageHarness(set) {
  const runtime = {};
  const context = vm.createContext({ URL, setTimeout, chrome: { runtime, storage: { local: {
    set(values, done) { set(values, done, runtime); },
    get(_keys, done) { runtime.lastError = { message: 'read failed' }; done({}); delete runtime.lastError; }
  } } } });
  vm.runInContext(source, context);
  return context.OfferSiteMappings;
}

test('本地保存队列串行重试，保存前去除额外值，失败不会阻塞下一项', async () => {
  const writes = []; let calls = 0;
  const m = storageHarness((values, done, runtime) => {
    calls++;
    if (calls === 1) runtime.lastError = { message: 'temporary error' };
    else writes.push(values[m.STORAGE_KEY]);
    done(); delete runtime.lastError;
  });
  await Promise.all([m.save([{ ...rule(), value: 'PRIVATE' }]), m.save([])]);
  assert.equal(calls, 3);
  assert.equal(writes[0].length, 1);
  assert.doesNotMatch(JSON.stringify(writes), /PRIVATE/);
  assert.equal(writes.at(-1).length, 0);
  await assert.rejects(m.load(), /读取本地映射失败/);
});

test('配额错误不盲目重试且后续保存仍可成功', async () => {
  let calls = 0;
  const m = storageHarness((_values, done, runtime) => {
    if (++calls === 1) runtime.lastError = { message: 'QUOTA_BYTES exceeded' };
    done(); delete runtime.lastError;
  });
  await assert.rejects(m.save([rule()]), /本地映射未保存/);
  assert.equal(calls, 1);
  await m.save([]);
  assert.equal(calls, 2);
});
