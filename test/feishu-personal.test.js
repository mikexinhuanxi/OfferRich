import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import '../company-bookmarks.js';
import '../feishu-core.js';
import '../feishu-personal.js';

const B = globalThis.OfferCompanyBookmarks, F = globalThis.OfferFeishu, P = globalThis.OfferPersonalFeishu;
const local = (extra = {}) => B.normalizeBookmark({
  id: 'bm_1', company: '甲公司', position: '工程师', location: '北京', stage: 'submitted',
  companyType: 'state_owned', applicationType: 'spring_recruitment', createdAt: 1770000000123,
  url: 'https://jobs.example/post?jobId=31&ticket=private#session', note: '私有备注',
  noteImages: { test: 'data:image/png;base64,AAAA' },
  interviewFlow: { nodes: [{ id: 'n', title: '私有面试记录' }] }, ...extra
});
const connect = { appId: 'cli_example', secret: 'example-only', target: 'https://demo.feishu.cn/base/exampleBase?table=tblOtherTable' };
function fixture() {
  const item = local();
  const { create, pairs } = P.planSync([item], []);
  const record = { record_id: 'recTest', fields: create[0].fields };
  pairs[0].recordId = record.record_id;
  return { item, record, pairs };
}
test('个人同步字段采用白名单，原生单选、日期和链接，保留同公司不同岗位与归档', () => {
  const plan = P.planSync([local(), local({ id: 'bm_2', position: '运营', phase: 'archived' })], []);
  assert.equal(plan.create.length, 2);
  const fields = plan.create[0].fields;
  assert.deepEqual(Object.keys(fields).sort(), P.schema.fields.map(f => f.field_name).sort());
  assert.deepEqual(P.schema.fields.map(f => f.type), [1, 1, 1, 3, 3, 3, 3, 5, 15, 1]);
  assert.deepEqual(P.schema.fields[3].property.options, B.STAGE_OPTIONS.map(({ label }) => ({ name: label })));
  assert.equal(fields.企业类型, '国企');
  assert.equal(fields.投递类型, '春招');
  assert.equal(fields.投递链接.link, 'https://jobs.example/post?jobId=31');
  assert.equal(plan.create[1].fields.记录状态, '已归档');
  assert.doesNotMatch(JSON.stringify([plan.create, plan.pairs]), /private|session|私有|note|AAAA|interviewFlow|history/);
  assert.equal(P.project(local({ url: 'https://user:pass@example.org/' })).url, '');
  assert.equal(P.project(local({ stage: undefined, phase: undefined, status: 'rejected' })).phase, 'ended');
});
test('飞书新增自动补标识和默认状态，忽略空行，支持富文本格式，重跑不回写', () => {
  const record = { record_id: 'recNew', created_time: 1769999999000, fields: { 公司名称: [{ text: '某' }, { text: '公司' }] } };
  const result = P.planSync([], [record, { record_id: 'recBlank', fields: {} }]);
  assert.equal(result.local.length, 1);
  assert.equal(result.local[0].company, '某公司');
  assert.equal(result.local[0].stage, 'collected');
  assert.deepEqual(result.update[0].fields, { 当前阶段: '已收藏', 记录状态: '进行中', 记录标识: 'bm_fs_recNew', 收录时间: record.created_time });
  Object.assign(record.fields, result.update[0].fields);
  const again = P.planSync(result.local, [record], result.pairs);
  assert.equal(again.pulled + again.create.length + again.update.length + again.conflicts.length, 0);
});
test('不同字段三向合并，保留本地备注、历史和完整原链接，清空可选列仅写 null', () => {
  const { item, record, pairs } = fixture();
  Object.assign(record.fields, { 当前阶段: '面试中', 记录状态: '已结束', 投递岗位: '开发', 企业类型: null });
  const plan = P.planSync([{ ...item, location: '' }], [record], pairs);
  assert.deepEqual(plan.update[0].fields, { 工作地点: null });
  const saved = plan.local[0];
  assert.equal(saved.stage, 'interview');
  assert.equal(saved.position, '开发');
  assert.equal(saved.companyType, '');
  assert.deepEqual(saved.history.map(e => e.type), ['stage', 'phase']);
  for (const key of ['note', 'noteImages', 'interviewFlow', 'url', 'createdAt']) assert.deepEqual(saved[key], item[key]);
  record.fields.工作地点 = null;
  const again = P.planSync(plan.local, [record], plan.pairs);
  assert.equal(again.pulled, 0);
  assert.equal(again.update.length, 0);
});
test('同字段冲突逐项确认，未决保留，旧选择不能覆盖新变化', () => {
  const { item, record, pairs } = fixture();
  item.location = '上海'; item.stage = 'screening';
  record.fields.工作地点 = '深圳'; record.fields.当前阶段 = 'Offer';
  const plan = P.planSync([item], [record], pairs);
  assert.equal(plan.conflicts.length, 2);
  assert.equal(plan.pulled + plan.update.length, 0);
  const takeLocal = { ...plan.conflicts[0], side: 'local' };
  const a = P.planSync([item], [record], plan.pairs, takeLocal);
  assert.deepEqual(a.update[0].fields, { 工作地点: '上海' });
  assert.equal(a.conflicts.length, 1);
  const b = P.planSync([item], [record], pairs, { ...plan.conflicts[1], side: 'remote' });
  assert.equal(b.local[0].stage, 'offer');
  record.fields.工作地点 = '杭州';
  assert.equal(P.planSync([item], [record], pairs, takeLocal).conflicts.length, 2);
});
test('删除不跨端、不复活，标识丢失可按飞书行修复，重复标识停止', () => {
  const { item, record, pairs } = fixture();
  for (const plan of [P.planSync([], [record], pairs), P.planSync([item], [], pairs)]) {
    assert.equal(plan.detached, 1);
    assert.equal(plan.remove.length + plan.pulled + plan.create.length, 0);
  }
  assert.throws(() => P.planSync([item], [record, { ...record, record_id: 'recB' }], pairs), /标识/);
  delete record.fields.记录标识;
  assert.equal(P.planSync([item], [record], pairs).update[0].fields.记录标识, item.id);
});
test('非法链接、超长内容与未知阶段不覆盖本地，其他有效行照常同步', () => {
  for (const values of [{ 投递链接: { link: 'javascript:alert(1)' } }, { 当前阶段: '未知' }, { 公司名称: 'x'.repeat(81) }, { 公司名称: '' }]) {
    const { item, record, pairs } = fixture();
    Object.assign(record.fields, values);
    const plan = P.planSync([item], [record, { record_id: 'recOther', fields: { 公司名称: '乙公司' } }], pairs);
    assert.equal(plan.issues.length, 1);
    assert.deepEqual(plan.local[0], item);
    assert.equal(plan.pulled, 1);
  }
});
test('打开详情时仅更新未编辑的输入，不重置草稿', () => {
  const fields = { stage: { value: 'submitted' }, location: { value: '深圳' }, note: { value: '草稿' } };
  B.applySyncedFields({ oldValue: [local()], newValue: [local({ location: '上海', stage: 'interview', note: '' })] }, 'bm_1', fields);
  assert.deepEqual(fields, { stage: { value: 'interview' }, location: { value: '深圳' }, note: { value: '草稿' } });
});

function harness() {
  let config, shared, embed, failure, beforeReply, schema = null, inspection;
  const store = { [B.STORAGE_KEY]: [local()], offerCompanyBookmarkGroups: [{ id: 'g', bookmarkIds: ['bm_1'] }] };
  const calls = [], schedule = [], rows = [];
  const fetcher = async (url, options) => {
    const path = new URL(url).pathname;
    const body = options.body && JSON.parse(options.body);
    calls.push({ path, body, query: new URL(url).search });
    const ok = data => ({ ok: true, status: 200, json: async () => ({ code: 0, data }) });
    const list = items => ok({ items: structuredClone(items), total: items.length, has_more: false });
    if (failure && (!inspection || !path.endsWith('/internal')) && (!inspection?.failCreateOnly || body?.table)) return { ok: false, status: 403, json: async () => ({ code: failure }) };
    if (path.endsWith('/internal')) return { ok: true, json: async () => ({ code: 0, tenant_access_token: 'mock', expire: 3600 }) };
    if (path.endsWith('/wiki/v2/spaces/get_node')) {
      return ok({ node: inspection?.node || { node_token: 'exampleWiki', obj_type: 'bitable', obj_token: 'exampleBase' } });
    }
    if (path.endsWith('/apps/exampleBase') && !body) return ok({ app: inspection?.app || { app_token: 'exampleBase', name: '我的投递表' } });
    if (path.endsWith('/tables') && !body) return list(inspection?.tables || [{ table_id: 'tblOtherTable', name: '其他业务表' }]);
    if (path.endsWith('/tables')) { schema = body.table; return ok({ table_id: 'tblPersonal' }); }
    assert.ok(path.includes('/tblPersonal/'));
    if (path.endsWith('/fields')) return list(inspection?.fields || schema.fields);
    if (path.endsWith('/records')) return list(rows);
    if (path.endsWith('/batch_create')) {
      const records = body.records.map((row, index) => ({ ...row, record_id: 'rec' + (rows.length + index) }));
      rows.push(...records);
      beforeReply?.();
      return ok({ records });
    }
    assert.ok(path.endsWith('/batch_update'));
    for (const row of body.records) Object.assign(rows.find(r => r.record_id === row.record_id).fields, row.fields);
    beforeReply?.();
    return ok({ records: body.records });
  };
  const deps = {
    vault: { get: async () => config, save: async next => { config = next; }, clear: async () => { config = null; } },
    sharedVault: { get: async () => shared },
    embedVault: { get: async () => embed, save: async value => { embed = value; }, clear: async () => { embed = null; } },
    get: async keys => structuredClone(Object.fromEntries(keys.map(key => [key, store[key]]))),
    set: async values => Object.assign(store, structuredClone(values)),
    remove: async keys => keys.forEach(key => delete store[key]),
    hasPermission: async () => true, keepAlive: () => () => {},
    clientFactory: (cfg, options) => F.createClient(cfg, { ...options, fetcher }),
    schedule: async enabled => { if (schedule.at(-1) !== enabled) schedule.push(enabled); }
  };
  return { deps, service: P.createService(deps), store, rows, calls, schedule, fail: code => { failure = code; },
    inspectWith: value => { inspection = value; }, sharing: value => { shared = value; }, hook: fn => { beforeReply = fn; } };
}
test('模拟真实 API 路径：建专表、存量上传、后续双向增改、重新启动、无回声与断开', async () => {
  const h = harness();
  await h.service.sync({ automatic: true });
  assert.equal(h.calls.length, 0);
  const state = await h.service.sync({ connect });
  assert.ok(state.url.endsWith('?table=tblPersonal'));
  assert.deepEqual(h.calls.find(call => call.body?.table).body.table, P.schema);
  assert.equal(h.rows.length, 1);
  assert.doesNotMatch(JSON.stringify([state, h.store[P.STATUS], h.store[P.BASELINE]]), /example-only|私有|ticket/);
  h.rows[0].fields.当前阶段 = '筛选沟通';
  h.rows.push({ record_id: 'recOther', fields: { 公司名称: '乙公司', 投递岗位: '产品' } });
  h.store[B.STORAGE_KEY][0].location = '南京';
  h.store[B.STORAGE_KEY].push(local({ id: 'bm_other', position: '算法' }));
  await P.createService(h.deps).sync({ automatic: true });
  assert.equal(h.rows.length, 3);
  assert.equal(h.rows[0].fields.工作地点, '南京');
  assert.equal(h.store[B.STORAGE_KEY][0].stage, 'screening');
  assert.equal(h.store[B.STORAGE_KEY][2].position, '产品');
  assert.deepEqual(h.store.offerCompanyBookmarkGroups[0].bookmarkIds, ['bm_1']);
  const size = h.calls.length;
  await h.service.sync();
  assert.equal(h.calls.slice(size).filter(call => call.path.includes('batch_')).length, 0);
  await h.service.disconnect();
  assert.deepEqual(h.schedule, [true, false]);
  assert.equal(h.store[P.BASELINE], undefined);
  assert.equal(h.store[B.STORAGE_KEY].length, 3);
  assert.equal(h.rows.length, 3);
});
test('个人连接拒绝共用应用、同一 Base 与邀请配置，未授权不联网', async () => {
  const h = harness();
  for (const shared of [{ appId: connect.appId }, { base: 'exampleBase' }]) {
    h.sharing(shared);
    await assert.rejects(h.service.sync({ connect }), /不同/);
  }
  h.sharing(null);
  await assert.rejects(h.service.sync({ connect: { ...connect, target: 'offerrich-feishu:test' } }), /不接受共享配置/);
  h.deps.hasPermission = async () => false;
  await assert.rejects(P.createService(h.deps).sync({ connect }), /权限/);
  assert.equal(h.calls.length, 0);
});
test('飞书写入已成功但响应丢失时重读行标识，不重复创建；配额与中断暂停自动请求', async () => {
  const h = harness();
  h.hook(() => { throw new TypeError('network'); });
  await assert.rejects(h.service.sync({ connect }), /无法连接/);
  h.hook(null);
  await h.service.sync();
  assert.equal(h.rows.length, 1);
  h.fail(99991403);
  await assert.rejects(h.service.sync(), /额度/);
  const count = h.calls.length;
  await h.service.sync({ automatic: true });
  h.store[P.STATUS] = { busy: true };
  assert.equal((await h.service.state()).status.paused, true);
  await h.service.sync({ automatic: true });
  assert.equal(h.calls.length, count);
});
test('网络等待时新写入的本地备注受保护，重新核对后仍能拉回阶段', async () => {
  const h = harness();
  await h.service.sync({ connect });
  h.store[B.STORAGE_KEY][0].location = '重庆';
  h.rows[0].fields.当前阶段 = '面试中';
  h.hook(() => { h.store[B.STORAGE_KEY][0].note = '刚刚编辑'; });
  await assert.rejects(h.service.sync(), /本地记录已变化/);
  await h.service.sync();
  assert.equal(h.store[B.STORAGE_KEY][0].note, '刚刚编辑');
  assert.equal(h.store[B.STORAGE_KEY][0].stage, 'interview');
});
test('个人入口、独立后台消息、定时拉取及防回声接线', async t => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /id="bookmark-feishu"[^>]+aria-controls="personal-table-dialog"/);
  assert.match(html, /id="personal-table-settings">同步设置/);
  const h = harness(), handlers = {}, events = {}, alarms = [];
  const event = name => ({ addListener: listener => { events[name] = listener; } });
  globalThis.chrome = {
    runtime: { id: 'ext', getURL: file => 'chrome-extension://ext/' + file, onStartup: event('startup'), onInstalled: event('install') },
    alarms: { onAlarm: event('alarm'), get: async () => null, create: async (...args) => alarms.push(args), clear: async () => {} },
    storage: { onChanged: event('change') }, permissions: { onRemoved: event('removed') }
  };
  t.after(() => { delete globalThis.chrome; });
  P.register(h.deps, handlers);
  const sender = { id: 'ext', url: chrome.runtime.getURL('feishu-personal.html') };
  for (const [name, handler] of Object.entries(handlers)) {
    const isBoard = ['OFFER_PERSONAL_OPEN_TABLE', 'OFFER_PERSONAL_BOARD_RETURN'].includes(name);
    assert.throws(() => handler({}, { ...sender, url: chrome.runtime.getURL('feishu.html') }), isBoard ? /投递记录页/ : /个人飞书同步页/);
    assert.throws(() => handler({}, { ...sender, url: chrome.runtime.getURL(isBoard ? 'feishu-personal.html' : 'index.html') }));
  }
  await handlers.OFFER_PERSONAL_CONNECT(connect, sender);
  assert.deepEqual(alarms, [[P.ALARM, { periodInMinutes: 5 }]]);
  h.rows[0].fields.工作地点 = '深圳';
  events.alarm({ name: P.ALARM });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.store[B.STORAGE_KEY][0].location, '深圳');
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() });
  const count = h.calls.length;
  events.change({ [B.STORAGE_KEY]: {}, [P.BASELINE]: {} }, 'local');
  t.mock.timers.tick(2000);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.calls.length, count);
  h.store[B.STORAGE_KEY][0].position = '研发';
  events.change({ [B.STORAGE_KEY]: {} }, 'local');
  t.mock.timers.tick(1800);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.rows[0].fields.投递岗位, '研发');
  const original = h.store[B.STORAGE_KEY].map(row => ({ ...row, phase: 'ended' }));
  const { records, saved } = B.planBookmarkAddition(original, { ...original[0], applicationType: 'autumn_recruitment' });
  h.store[B.STORAGE_KEY] = records;
  events.change({ [B.STORAGE_KEY]: { oldValue: original, newValue: records } }, 'local');
  t.mock.timers.tick(9999);
  const status = await handlers.OFFER_PERSONAL_SYNC({}, sender);
  assert.match(status.status.message, /撤销期/);
  assert.equal(h.rows.length, 1);
  assert.equal(h.store[P.BASELINE].pairs.length, 1);
  t.mock.timers.tick(2001);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.rows.length, 2);
  assert.equal(h.rows[1].fields.记录标识, saved.id);
  assert.equal(h.store[P.BASELINE].pairs.length, 2);
});
test('飞书字段在写入前再次变化，停止覆盖并在下次同步显示冲突', async () => {
  const h = harness();
  await h.service.sync({ connect });
  h.store[B.STORAGE_KEY][0].location = '重庆';
  const make = h.deps.clientFactory;
  let reads = 0;
  const guarded = P.createService({ ...h.deps, clientFactory(...args) {
    const client = make(...args);
    return { ...client, records() {
      if (++reads === 2) h.rows[0].fields.工作地点 = '武汉';
      return client.records();
    } };
  } });
  await assert.rejects(guarded.sync(), /刚刚有人修改/);
  assert.equal(h.rows[0].fields.工作地点, '武汉');
  const state = await guarded.sync();
  assert.equal(state.status.conflicts[0].local, '重庆');
  assert.equal(state.status.conflicts[0].remote, '武汉');
});
test('两轮同名岗位首次同步、飞书单独改阶段、插件修改和重试均按行隔离', async () => {
  const h = harness();
  const autumn = local({ id: 'bm_old', applicationType: 'autumn_recruitment', phase: 'ended', stage: 'interview' });
  const spring = local({ id: 'bm_new', createdAt: autumn.createdAt + 90 * 86400000, note: '本轮记录' });
  h.store[B.STORAGE_KEY] = [autumn, spring];
  await h.service.sync({ connect });
  assert.deepEqual(h.rows.map(row => row.fields.记录标识), ['bm_old', 'bm_new']);
  const original = structuredClone(h.rows[0]);
  h.rows[1].fields.当前阶段 = '测评 / 笔试';
  h.store[B.STORAGE_KEY][1].location = '杭州';
  await h.service.sync();
  await h.service.sync();
  assert.equal(h.rows.length, 2);
  assert.deepEqual(h.rows[0], original);
  assert.equal(h.rows[1].fields.工作地点, '杭州');
  assert.deepEqual(h.store[B.STORAGE_KEY][0], autumn);
  assert.equal(h.store[B.STORAGE_KEY][1].stage, 'assessment');
  assert.equal(h.store[B.STORAGE_KEY][1].note, '本轮记录');
  assert.equal(h.store[P.BASELINE].pairs.length, 2);
  assert.doesNotMatch(JSON.stringify(h.rows), /本轮记录|私有备注|noteImages|interviewFlow/);
});

test('同名岗位未关联时提醒核对，禁止再次创建相同岗位', () => {
  const plan = P.planSync([local()], [{ record_id: 'recOther', fields: { 公司名称: '甲公司', 投递岗位: '工程师' } }]);
  assert.equal(plan.issues.length, 1);
  assert.equal(plan.create.length + plan.pulled, 0);
});
test('个人专用表不接管共享表、拒绝不完整分页和类型不匹配', async () => {
  const client = (items, total = items.length) => F.createClient({ base: 'exampleBase', table: 'tblPersonal' }, {
    schema: P.schema, fetcher: async url => ({ ok: true, json: async () => url.endsWith('/internal')
      ? { code: 0, tenant_access_token: 'mock', expire: 3600 }
      : { code: 0, data: { items, has_more: false, total } } })
  });
  await assert.rejects(client(F.FIELDS.map(field_name => ({ field_name, type: 1 }))).validateTable(), /公司名称/);
  await assert.rejects(client([], 1).records(), /分页数据不完整/);
  await assert.rejects(client([]).apply({ remove: ['recA'] }), /不执行删除/);
});
async function setupPage(clipboard, intercept, createTemplate) {
  const vm = await import('node:vm');
  const guide = await readFile(new URL('../feishu-setup.js', import.meta.url), 'utf8');
  const source = await readFile(new URL('../feishu-personal-ui.js', import.meta.url), 'utf8');
  const html = await readFile(new URL('../feishu-personal.html', import.meta.url), 'utf8');
  function element() {
    return { value: '', defaultValue: '', children: [], dataset: {}, classList: { toggle() {} },
      addEventListener(type, fn) { this[type] = fn; },
      querySelector() { return this; }, scrollIntoView() {},
      focus() { this.focused = true; }, select() { this.selected = true; },
      setCustomValidity(message) { this.validationMessage = message; }, reportValidity() { this.reported = true; },
      removeAttribute(name) { delete this[name]; },
      append(...nodes) { this.children.push(...nodes); }, replaceChildren() { this.children = []; },
      get childElementCount() { return this.children.length; } };
  }
  const elements = Object.fromEntries([...html.matchAll(/ id="([^"]+)"/g)].map(([, id]) => [id, element()]));
  const document = { createElement: element, getElementById: id => elements[id], querySelectorAll: () => [] };
  const h = harness();
  elements['connect-form'].reset = () => { elements.secret.value = ''; };
  const actions = { permissions: 0, embeds: [], checks: 0, lookups: 0 };
  const checks = P.createChecks(h.service);
  const sender = { documentId: 'test-settings', frameId: 2 };
  const window = Object.assign(element(), { location: { assign: url => { actions.opened = url; } } });
  const context = vm.createContext({
    OfferPersonalFeishu: P, OfferFeishu: F, OfferFeishuTemplate: { create: createTemplate },
    window, document, URL, crypto, AbortController, setTimeout: fn => setImmediate(fn), navigator: { clipboard }, confirm: () => true,
    chrome: { storage: { onChanged: { addListener() {} } }, permissions: { request: async ({ origins }) => { actions.permissions++; return origins[0] === F.PERMISSION; } } },
    OfferMessages: { request: async (source, name, payload) => {
      assert.equal(source, 'popup');
      if (name === 'OFFER_PERSONAL_STATE') return h.service.state();
      if (name === 'OFFER_PERSONAL_EMBED') { actions.embeds.push(payload.target); return h.service.setEmbed(payload.target); }
      if (name === 'OFFER_PERSONAL_CHECK') {
        actions.checks++;
        const receipt = checks.start(payload, sender);
        return intercept ? intercept(name, receipt, actions) : receipt;
      }
      if (name === 'OFFER_PERSONAL_CHECK_STATUS') {
        assert.deepEqual(Object.keys(payload), ['operationId']);
        actions.lookups++;
        const status = checks.status(payload, sender);
        return intercept ? intercept(name, status, actions) : status;
      }
      if (name === 'OFFER_PERSONAL_CONNECT') return h.service.sync({ connect: payload });
      if (name === 'OFFER_PERSONAL_DISCONNECT') return h.service.disconnect();
      return h.service.sync(payload);
    } }
  });
  vm.runInContext(await readFile(new URL('../feishu-check.js', import.meta.url), 'utf8'), context);
  vm.runInContext(guide, context);
  vm.runInContext(source, context);
  const flush = () => new Promise(resolve => setImmediate(resolve));
  await flush();
  return { elements, h, actions, flush, window, permissions: context.chrome.permissions };
}

test('个人同步页模拟连接、明文清理、冲突选择和断开，飞书值只作为文本展示', async () => {
  const { elements, h, actions, flush, window } = await setupPage();
  assert.equal(elements.setup.hidden, false);
  assert.equal(elements.notice.dataset.tone, 'ready');
  assert.equal(elements.columns.childElementCount, 10);
  assert.equal(elements['guide-base'].hidden, false);
  assert.equal(elements['paste-open'].hidden, true);
  assert.equal(elements['embed-submit'].hidden, false);
  elements.target.value = connect.target;
  elements['embed-submit'].click();
  await flush();
  assert.equal(actions.permissions, 0);
  assert.equal(actions.opened, 'index.html#bookmarks/feishu');
  assert.equal(elements['embed-remove'].hidden, false);
  elements.target.value = 'https://inprogress.invalid';
  window.focus();
  await flush();
  assert.equal(elements.target.value, 'https://inprogress.invalid');
  await elements['embed-remove'].click();
  assert.equal(elements.target.value, '');
  assert.equal(actions.permissions, 0);
  elements.target.value = connect.target;
  elements['app-id'].value = connect.appId;
  elements.secret.value = connect.secret;
  elements['guide-fast'].click();
  await elements['connect-form'].submit({ preventDefault() {} });
  assert.equal(elements['guide-confirm'].hidden, false);
  assert.equal(elements['check-name'].textContent, '我的投递表');
  assert.equal(elements['check-count'].textContent, '1 条');
  assert.equal(h.rows.length, 0);
  await elements['guide-connect'].click();
  assert.equal(actions.permissions, 1);
  assert.equal(elements.setup.hidden, true);
  assert.equal(elements.secret.value, '');
  assert.equal(elements.connected.hidden, false);
  assert.equal(elements.notice.dataset.tone, 'success');
  h.store[B.STORAGE_KEY][0].location = '本地修改';
  h.rows[0].fields.工作地点 = '<新疆>';
  await elements.sync.click();
  const buttons = elements.review.children[0].children[1].children;
  assert.equal(elements.notice.dataset.tone, 'warning');
  assert.equal(buttons[1].className, 'ghost-button');
  assert.equal(buttons[1].textContent, '保留飞书值 · <新疆>');
  await buttons[1].click();
  assert.equal(elements.review.hidden, true);
  assert.equal(h.store[B.STORAGE_KEY][0].location, '<新疆>');
  elements.disconnect.click();
  await flush();
  assert.equal(elements.connected.hidden, true);
  assert.equal(elements['open-table'].href, undefined);
  assert.equal(elements.notice.dataset.tone, 'ready');
});

function boardHarness(t) {
  const h = harness(), handlers = {}, tabs = [];
  const event = { addListener() {} };
  globalThis.chrome = {
    runtime: { id: 'ext', getURL: file => 'chrome-extension://ext/' + file, onStartup: event, onInstalled: event },
    tabs: { create: async config => tabs.push(config) },
    alarms: { onAlarm: event, get: async () => null, create: async () => {}, clear: async () => {} },
    storage: { onChanged: event }, permissions: { onRemoved: event }
  };
  t.after(() => { delete globalThis.chrome; });
  P.register(h.deps, handlers);
  const sender = { id: 'ext', url: chrome.runtime.getURL('index.html#bookmarks'), frameId: 0 };
  return { ...h, tabs, handlers, sender,
    open: (payload = {}) => handlers.OFFER_PERSONAL_OPEN_TABLE(payload, sender),
    refresh: () => handlers.OFFER_PERSONAL_BOARD_RETURN({}, sender) };
}

test('原表入口只向投递页返回连接状态和专表地址，不返回凭据或新建标签页', async t => {
  const h = boardHarness(t);
  const forged = { url: 'https://other.invalid/', connect, resolution: { side: 'local' } };
  assert.deepEqual(await h.open(forged), { connected: false, url: '' });
  assert.deepEqual(h.tabs, []);
  assert.deepEqual(await h.refresh(), { refreshed: false });
  assert.equal(h.calls.length, 0);
  await h.service.sync({ connect });
  const count = h.calls.length;
  assert.deepEqual(await h.open(forged), { connected: true, url: 'https://demo.feishu.cn/base/exampleBase?table=tblPersonal' });
  assert.equal(h.calls.length, count);
  assert.deepEqual(h.tabs, []);
  await h.service.disconnect();
  assert.deepEqual(await h.open(), { connected: false, url: '' });
  assert.deepEqual(h.tabs, []);
});

test('原表入口拒绝网页、子框架和篡改的飞书目标，忽略网址附带的其他视图与查询参数', async t => {
  const h = boardHarness(t);
  for (const invalid of [{ id: 'other' }, { frameId: 5 }, { url: 'https://demo.feishu.cn/base/exampleBase' },
    { url: 'chrome-extension://ext/index.html.invalid' }]) {
    for (const name of ['OFFER_PERSONAL_OPEN_TABLE', 'OFFER_PERSONAL_BOARD_RETURN']) {
      assert.throws(() => h.handlers[name]({}, { ...h.sender, ...invalid }), /投递记录页/);
    }
  }
  const config = { base: 'exampleBase', table: 'tblPersonal', url: connect.target };
  for (const invalid of [{ url: 'https://feishu.cn.example.org/base/exampleBase' }, { base: 'otherBase' },
    { url: 'https://user:pass@demo.feishu.cn/base/exampleBase' }, { table: 'tblPersonal&extra=bad' }]) {
    await h.deps.vault.save({ ...config, ...invalid });
    await assert.rejects(h.open());
  }
  assert.equal(h.tabs.length, 0);
  await h.deps.vault.save(config);
  assert.equal((await h.open()).url, 'https://demo.feishu.cn/base/exampleBase?table=tblPersonal');
  assert.deepEqual(h.tabs, []);
});

test('关闭内嵌原表后按既有基准合并，保留备注和分组，暂停或断开后不再发请求', async t => {
  const h = boardHarness(t);
  await h.service.sync({ connect });
  await h.open();
  h.rows[0].fields.当前阶段 = '面试中';
  h.store[B.STORAGE_KEY][0].location = '南京';
  assert.deepEqual(await h.refresh(), { refreshed: true });
  assert.equal(h.rows[0].fields.工作地点, '南京');
  const [record] = h.store[B.STORAGE_KEY];
  assert.equal(record.stage, 'interview');
  assert.equal(record.note, '私有备注');
  assert.deepEqual(h.store.offerCompanyBookmarkGroups[0].bookmarkIds, ['bm_1']);
  h.rows[0].fields.工作地点 = '北京';
  h.store[B.STORAGE_KEY][0].location = '武汉';
  await h.refresh();
  assert.equal(h.store[P.STATUS].conflicts.length, 1);
  assert.equal(h.rows[0].fields.工作地点, '北京');
  assert.equal(h.store[B.STORAGE_KEY][0].location, '武汉');
  const count = h.calls.length;
  h.store[P.STATUS].paused = true;
  assert.deepEqual(await h.refresh(), { refreshed: false });
  await h.service.disconnect();
  assert.deepEqual(await h.refresh(), { refreshed: false });
  assert.equal(h.calls.length, count);
});


test('只嵌入原表时仅保存地址、表和视图，重启和返回不连接飞书接口，不上传投递', async t => {
  const h = boardHarness(t);
  const before = structuredClone(h.store);
  const settings = { id: 'ext', url: chrome.runtime.getURL('feishu-personal.html'), frameId: 1 };
  const save = target => h.handlers.OFFER_PERSONAL_EMBED({ target }, settings);
  const url = connect.target + '&view=vewOriginal';
  assert.throws(() => h.handlers.OFFER_PERSONAL_EMBED({ target: url }, h.sender), /个人飞书同步页/);
  await save(url + '&extra=unrelated#fragment');
  assert.deepEqual(await h.deps.embedVault.get(), { url });
  assert.deepEqual(await h.open({ url: 'https://other.invalid/' }), { connected: false, url });
  assert.equal((await P.createService(h.deps).state()).url, url);
  assert.deepEqual(await h.refresh(), { refreshed: false });
  await save('https://demo.feishu.cn/base/exampleBase/?source=share');
  assert.equal((await h.open()).url, 'https://demo.feishu.cn/base/exampleBase');
  await save('');
  assert.deepEqual(await h.open(), { connected: false, url: '' });
  assert.deepEqual(h.store, before);
  assert.deepEqual(h.calls, []);
  assert.deepEqual(h.schedule, []);
  assert.deepEqual(h.tabs, []);
});

test('直接嵌入拒绝非飞书、凭据、邀请配置、短链和异常表 ID，失败保留原链接', async t => {
  const h = boardHarness(t);
  await h.service.setEmbed(connect.target);
  for (const value of ['offerrich-feishu:invalid', 'https://demo.feishu.cn/wiki/exampleBase',
    'https://user:pass@demo.feishu.cn/base/exampleBase', 'https://feishu.cn.evil.test/base/exampleBase',
    'http://demo.feishu.cn/base/exampleBase', 'https://demo.feishu.cn:8080/base/exampleBase',
    'https://demo.feishu.cn/base/exampleBase?table=tblExample%26key%3Dprivate', null]) {
    await assert.rejects(h.service.setEmbed(value));
    assert.equal((await h.open()).url, connect.target);
  }
  assert.equal(h.calls.length, 0);
});

test('选择双向同步后只打开关联专表，禁止只用链接更换同步目标，断开不恢复旧地址', async t => {
  const h = boardHarness(t);
  await h.service.setEmbed(connect.target);
  await h.service.sync({ connect });
  assert.equal(await h.deps.embedVault.get(), null);
  await assert.rejects(h.service.setEmbed(connect.target), /先断开/);
  assert.deepEqual(await h.open(), { connected: true, url: 'https://demo.feishu.cn/base/exampleBase?table=tblPersonal' });
  await h.service.disconnect();
  assert.deepEqual(await h.open(), { connected: false, url: '' });
});

test('本机从单个分享链接提取原表与视图，拒绝多链接、非飞书域名和共享邀请码', () => {
  const base = 'https://demo.feishu.cn/base/exampleBase';
  const url = connect.target + '&view=vewOriginal';
  for (const value of ['【飞书】个人投递\n' + url + '&from=copy#section', '[岗位](' + url + ')',
    '请打开「' + url + '」，查看表格。', '复制链接：' + url]) {
    assert.equal(P.parseTableLink(value), url);
    assert.equal(P.parseTableLink(value, true), base);
  }
  for (const value of [url + '\n' + base, url + '&other=' + base, 'offerrich-feishu:abc ' + url,
    'https://demo.feishu.cn.evil.test/base/exampleBase', 'https://demo.feishu.cn/share/link',
    'https://user:pass@demo.feishu.cn/base/exampleBase', 'https://demo.feishu.cn/wiki/exampleWiki/invalid',
    'http://demo.feishu.cn/base/exampleBase', 'a'.repeat(8193) + base]) {
    assert.throws(() => P.parseTableLink(value));
  }
});

test('知识库可以直接打开指定数据表，开启同步前必须核对实际的多维表格', async t => {
  const h = boardHarness(t);
  const url = 'https://demo.feishu.cn/wiki/exampleWiki?table=tblExample&view=vewOriginal';
  assert.equal(P.parseTableLink('投递记录 ' + url), url);
  assert.equal(P.parseTableLink(url, true), url.split('?')[0]);
  await h.service.setEmbed(url + '&unexpected=ignored');
  assert.deepEqual(await h.open(), { connected: false, url });
  await assert.rejects(h.service.sync({ connect: { ...connect, target: url } }), /知识库/);
  assert.deepEqual(h.calls, []);
});

test('首次粘贴仅在点击后读取，后台只收到规范链接，自动带入同步位置且保留用户改写', async () => {
  let reads = 0;
  const { elements, actions, window, flush, h } = await setupPage({
    readText: async () => { reads++; return '分享文字\n' + connect.target + '&source=unrelated'; }
  });
  assert.equal(reads, 0);
  assert.equal(elements['paste-open'].hidden, false);
  assert.equal(elements['embed-submit'].hidden, true);
  await elements['paste-open'].click();
  assert.equal(reads, 1);
  assert.deepEqual(actions.embeds, [connect.target]);
  assert.equal(actions.permissions, 0);
  assert.deepEqual(h.calls, []);
  assert.equal(elements.target.value, connect.target);
  assert.match(elements['sync-target-hint'].textContent, /上次打开/);
  elements.target.value = 'https://demo.feishu.cn/base/different';
  elements.target.input();
  window.focus();
  await flush();
  assert.equal(elements.target.value, 'https://demo.feishu.cn/base/different');
  assert.equal(reads, 1);
});

test('拒绝读取或剪贴板内容无关时保留手动输入，不回显剪贴板原文，手动粘贴带标题也可用', async () => {
  for (const readText of [async () => { throw new Error('unrelated-private'); }, async () => 'unrelated-private']) {
    const { elements, actions } = await setupPage({ readText });
    const input = elements.target;
    await elements['paste-open'].click();
    assert.equal(input.focused, true);
    assert.equal(input.value, '');
    assert.doesNotMatch(elements['guide-feedback'].textContent, /unrelated-private/);
    assert.equal(actions.permissions, 0);
    assert.deepEqual(actions.embeds, []);
    let prevented = false;
    input.paste({ clipboardData: { getData: () => '投递链接\n' + connect.target }, preventDefault() { prevented = true; } });
    assert.equal(prevented, true);
    assert.equal(input.value, connect.target);
    assert.equal(elements['embed-submit'].hidden, false);
    await elements['embed-submit'].click();
    assert.deepEqual(actions.embeds, [connect.target]);
  }
});

test('复制权限配置仅包含多维表格，失败可手动复制，格式错误在申请接口权限前提示', async () => {
  let copied;
  const clipboard = { writeText: async value => { copied = value; } };
  const { elements, actions } = await setupPage(clipboard);
  await elements['copy-permissions'].click();
  assert.deepEqual(JSON.parse(copied), { scopes: { tenant: ['bitable:app'], user: [] } });
  clipboard.writeText = async () => { throw new Error('blocked'); };
  await elements['copy-permissions'].click();
  assert.equal(elements['permission-help'].open, true);
  assert.equal(elements['permissions-json'].selected, true);
  elements['guide-fast'].click();
  const submit = () => elements['connect-form'].submit({ preventDefault() {} });
  elements.target.value = connect.target;
  elements['app-id'].value = 'not-an-app-id';
  await submit();
  assert.match(elements['app-id'].validationMessage, /App ID/);
  elements['app-id'].value = connect.appId;
  elements['app-id'].input();
  assert.equal(elements['app-id'].validationMessage, '');
  elements.secret.value = connect.appId;
  await submit();
  assert.match(elements.secret.validationMessage, /App Secret/);
  assert.equal(actions.permissions, 0);
});

test('检查连接只获取应用凭证与表结构，不读写记录、不持久化、不改动原表入口或定时任务', async () => {
  const h = harness();
  await h.service.setEmbed(connect.target);
  const before = structuredClone(h.store);
  const original = await h.service.state();
  const result = await h.service.inspect(connect);
  assert.deepEqual(result, { name: '我的投递表', count: 1, exists: false, sharing: false });
  assert.deepEqual(h.calls.map(call => call.path.split('/').at(-1)), ['internal', 'exampleBase', 'tables']);
  assert.ok(h.calls.slice(1).every(call => !call.body));
  assert.deepEqual(await h.service.state(), original);
  assert.deepEqual(h.store, before);
  assert.deepEqual(h.schedule, []);
  assert.equal(await h.deps.vault.get(), undefined);
  assert.equal(h.rows.length, 0);
  assert.doesNotMatch(JSON.stringify(result), /example-only|cli_|exampleBase|甲公司|私有/);
  h.store[B.STORAGE_KEY] = null;
  await assert.rejects(h.service.inspect(connect), /本机投递记录/);
});

test('只读检查核对现有表头、Base 身份与岗位共享隔离，遇到同名或共享表会停止', async () => {
  const h = harness();
  const table = { name: P.schema.name, table_id: 'tblPersonal' };
  h.sharing({ appId: 'cli_another', base: 'separate' });
  h.inspectWith({ tables: [table], fields: P.schema.fields });
  assert.deepEqual(await h.service.inspect(connect), { name: '我的投递表', count: 1, exists: true, checkedTable: table.table_id, sharing: true });
  assert.equal(h.calls.at(-1).path.endsWith('/fields'), true);
  h.inspectWith({ tables: [table], fields: [] });
  await assert.rejects(h.service.inspect(connect), /列缺失/);
  h.inspectWith({ tables: [table, table] });
  await assert.rejects(h.service.inspect(connect), /多个同名/);
  h.inspectWith({ tables: [{ ...table, name: F.TABLE_NAME }] });
  await assert.rejects(h.service.inspect(connect), /岗位共享/);
  h.inspectWith({ app: { app_token: 'otherToken', name: '不同表' } });
  await assert.rejects(h.service.inspect(connect), /表格名称/);
  const count = h.calls.length;
  h.sharing({ appId: connect.appId });
  await assert.rejects(h.service.inspect(connect), /岗位共享/);
  h.sharing({ base: 'exampleBase' });
  await assert.rejects(h.service.inspect(connect), /岗位共享/);
  assert.equal(h.calls.length, count);
  assert.ok(h.calls.every(call => !call.body || call.path.endsWith('/internal')));
  assert.ok(h.calls.every(call => !call.path.includes('/records')));
});

test('检查仅限个人设置页，拒绝错误来源、未授权、共享邀请码和非飞书地址', async t => {
  const h = boardHarness(t);
  const check = h.handlers.OFFER_PERSONAL_CHECK;
  const sender = { ...h.sender, url: chrome.runtime.getURL('feishu-personal.html'), frameId: 4 };
  assert.throws(() => check(connect, h.sender), /个人飞书同步页/);
  assert.throws(() => check(connect, { ...sender, id: 'unknown' }), /个人飞书同步页/);
  const status = h.handlers.OFFER_PERSONAL_CHECK_STATUS;
  assert.throws(() => status({}, h.sender), /个人飞书同步页/);
  assert.throws(() => check(connect, sender), /过期/);
  for (const target of ['offerrich-feishu:test', 'https://demo.feishu.cn.invalid/base/exampleBase']) {
    const operationId = crypto.randomUUID();
    const receipt = check({ ...connect, target, operationId }, sender);
    assert.deepEqual(receipt, { operationId, accepted: true });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(status(receipt, sender).phase, 'failed');
  }
  const denied = P.createService({ ...h.deps, hasPermission: async () => false });
  await assert.rejects(denied.inspect(connect), /允许/);
  assert.equal(h.calls.length, 0);
  const receipt = check({ ...connect, operationId: crypto.randomUUID() }, sender);
  assert.equal(status(receipt, sender).phase, 'running');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(status(receipt, sender).result.name, '我的投递表');
});

test('预检错误区分账号策略、额度、凭证、未发布权限和表格授权，不回传凭据', async () => {
  for (const [code, reason] of [[20069, 'PUBLISH'], [21001, 'POLICY'], [99991403, 'LIMIT'], [99991672, 'SCOPE'],
    [99991663, 'APP'], [91403, 'TABLE'], [1254040, 'BASE'], [1254302, 'TABLE'], [1254306, 'LIMIT'], [111111, 'OTHER']]) {
    const h = harness();
    h.inspectWith({});
    h.fail(code);
    await assert.rejects(h.service.inspect(connect), error => {
      assert.equal(error.code, 'CHECK_' + reason);
      assert.doesNotMatch(error.message, /cli_example|example-only|exampleBase/);
      if (code === 21001) assert.doesNotMatch(error.message, /重新复制|添加文档应用/);
      return true;
    });
    assert.equal((await h.service.state()).connected, false);
    assert.equal(h.store[P.STATUS], undefined);
  }
});

const templateTables = [
  { name: P.schema.name, table_id: 'tblPersonal' },
  { name: 'OfferRich 面试与笔试', table_id: 'tblEvents' }
];

test('一键创建只回填模板链接，重复点击、切回页面和回车不会重复创建或开启同步', async () => {
  let resolve, calls = 0;
  const { elements: el, h, actions, window } = await setupPage(null, null, (report, signal) => {
    assert.equal(signal.aborted, false);
    calls++;
    report('正在创建');
    return new Promise(done => { resolve = done; });
  });
  el.target.value = connect.target;
  const click = el['create-template'].click();
  await el['create-template'].click();
  window.focus();
  await el['connect-form'].submit({ preventDefault() {} });
  assert.equal(el['template-creation'].textContent, '正在创建');
  assert.equal(el['guide-base'].hidden, false);
  assert.equal(el['guide-next'].disabled, true);
  const copy = 'https://demo.feishu.cn/base/templateCopy';
  resolve(copy);
  await click;
  assert.equal(el['guide-next'].disabled, false);
  assert.equal(el.target.value, copy);
  assert.equal(el['open-template-copy'].href, copy);
  assert.equal(el['use-template'].checked, true);
  assert.equal(el['create-template'].hidden, true);
  el.target.value = connect.target;
  el.target.input();
  await el['create-template'].click();
  assert.equal(el.target.value, copy);
  assert.equal(calls, 1);
  assert.equal(h.calls.length + actions.checks + actions.embeds.length, 0);
  assert.equal((await h.service.state()).connected, false);
});

test('自动创建被拒绝、停止或链接已修改时保留输入，不把结果当作连接授权', async () => {
  for (const reason of ['refused', 'cancel', 'updated']) {
    const { elements: el, h } = await setupPage(null, null, async (report, signal) => {
      await Promise.resolve();
      if (reason === 'refused') throw new Error('未获权限');
      if (signal.aborted) throw new Error('已停止创建');
      return 'https://demo.feishu.cn/base/otherCopy';
    });
    el.target.value = connect.target;
    const op = el['create-template'].click();
    if (reason === 'cancel') el['cancel-template'].click();
    if (reason === 'updated') el.target.value += '&view=vewAnother';
    await op;
    assert.equal(el.target.value, connect.target + (reason === 'updated' ? '&view=vewAnother' : ''));
    assert.equal(el['create-template'].disabled, false);
    assert.equal(el['cancel-template'].hidden, true);
    if (reason === 'refused') assert.equal(el['manual-template'].open, true);
    assert.equal(h.calls.length, 0);
  }
});

test('已连接时另建空表不替换旧连接，明确断开后才带入新表链接', async () => {
  const copy = 'https://demo.feishu.cn/base/otherCopy';
  const { elements: el, h, flush } = await setupPage(null, null, async () => copy);
  el.target.value = connect.target;
  el['app-id'].value = connect.appId;
  el.secret.value = connect.secret;
  el['guide-fast'].click();
  await el['connect-form'].submit({ preventDefault() {} });
  await el['guide-connect'].click();
  const before = await h.service.state(), count = h.calls.length;
  await el['create-connected'].click();
  await flush();
  assert.equal(el['open-connected-copy'].href, copy);
  assert.equal((await h.service.state()).url, before.url);
  assert.equal(h.calls.length, count);
  await el.disconnect.click();
  assert.equal((await h.service.state()).connected, false);
  assert.equal(el.target.value, copy);
  assert.equal(el['use-template'].checked, true);
  assert.equal(el.secret.value, '');
});

test('下载原生模板后可粘贴求职总览链接，检查不写入，确认仅复用投递表，不请求额外权限', async () => {
  const { elements: el, h, actions } = await setupPage();
  const url = 'https://demo.feishu.cn/base/exampleBase?table=blkDashboard';
  const permissions = el['permissions-json'].value;
  el['download-template'].click();
  assert.equal(el['use-template'].checked, true);
  assert.equal(el['template-details'].hidden, false);
  assert.equal(actions.permissions, 0);
  assert.equal(h.calls.length, 0);
  assert.equal(P.parseTableLink(url + '&from=copy#private'), url);
  assert.throws(() => P.parseTableLink(url + '%26secret%3Dprivate'), /选中数据表/);
  el.target.value = url;
  el['app-id'].value = connect.appId;
  el.secret.value = connect.secret;
  el['guide-fast'].click();
  h.inspectWith({ tables: templateTables, fields: P.schema.fields });
  await el['connect-form'].submit({ preventDefault() {} });
  assert.equal(el['permissions-json'].value, permissions);
  assert.equal(el['template-review'].hidden, false);
  assert.equal(el['template-open'].href, url);
  assert.equal(el['guide-connect'].hidden, false);
  assert.ok(!h.calls.some(call => call.body?.table || call.path.includes('/records')));
  assert.equal((await h.service.state()).connected, false);
  await el['guide-connect'].click();
  assert.equal((await h.service.state()).url, connect.target.replace('tblOtherTable', 'tblPersonal'));
  assert.equal(h.rows.length, 1);
  assert.ok(!h.calls.some(call => call.body?.table || /tblEvents|views|dashboards/.test(call.path)));
  assert.equal(el['use-template'].checked, false);
  assert.equal(el['template-open'].href, undefined);
});

test('模板模式拒绝缺表并引导回到选表，取消勾选后仍能连接普通空表', async () => {
  const { elements: el, h } = await setupPage();
  const next = () => el['connect-form'].submit({ preventDefault() {} });
  el['import-template'].click();
  el.target.value = connect.target;
  el['app-id'].value = connect.appId;
  el.secret.value = connect.secret;
  el['guide-fast'].click();
  for (const tables of [[], [templateTables[0]], [templateTables[1]]]) {
    h.inspectWith({ tables, fields: P.schema.fields });
    await next();
    assert.equal(el['guide-confirm'].hidden, true);
    assert.match(el['guide-feedback'].textContent, /求职模板/);
    assert.equal(el['guide-fix'].hidden, false);
  }
  assert.ok(!h.calls.some(call => call.body?.table || call.path.includes('/records')));
  el['guide-fix'].click();
  assert.equal(el['guide-base'].hidden, false);
  el['use-template'].checked = false;
  el['use-template'].change();
  assert.equal(el['template-details'].hidden, true);
  el['guide-fast'].click();
  await next();
  assert.equal(el['template-review'].hidden, true);
  assert.match(el['check-action'].textContent, /新建/);
  await el['guide-connect'].click();
  assert.equal(h.calls.filter(call => call.body?.table).length, 1);
});

test('检查后投递表被同名替换、删除或模板模式变化时不建表、不写记录、不保存凭证', async () => {
  for (const change of ['replaced', 'missing', 'mode']) {
    const { elements: el, h } = await setupPage();
    el['download-template'].click();
    el.target.value = connect.target;
    el['app-id'].value = connect.appId;
    el.secret.value = connect.secret;
    el['guide-fast'].click();
    h.inspectWith({ tables: templateTables, fields: P.schema.fields });
    await el['connect-form'].submit({ preventDefault() {} });
    assert.equal(el['guide-confirm'].hidden, false);
    if (change === 'mode') el['use-template'].checked = false;
    else h.inspectWith({ tables: change === 'missing' ? [] : [
      { ...templateTables[0], table_id: 'tblReplaced' }, templateTables[1]
    ] });
    await el['guide-connect'].click();
    assert.match(el['guide-feedback'].textContent, /重新检查|求职模板/);
    assert.equal((await h.service.state()).connected, false);
    assert.ok(!h.calls.some(call => call.body?.table || call.path.includes('/records')));
  }
  const h = harness();
  await assert.rejects(h.service.sync({ connect: { ...connect, template: true } }), /先检查/);
  assert.equal(h.calls.length, 0);
});

test('六步向导保留输入，检查前不申请权限，检查后回车不上传，改表后需再次检查', async () => {
  const { elements: el, actions, h, flush, window } = await setupPage();
  const next = () => el['connect-form'].submit({ preventDefault() {} });
  assert.equal(el['guide-base'].hidden, false);
  assert.equal(el['guide-back'].hidden, true);
  el.target.value = 'https://demo.feishu.cn/docx/exampleDoc';
  await next();
  assert.match(el.target.validationMessage, /多维表格/);
  el.target.value = '【表格】' + connect.target;
  el.target.input();
  await next();
  assert.equal(el['guide-create'].hidden, false);
  await next();
  assert.equal(el['guide-app'].hidden, false);
  el['app-id'].value = connect.appId;
  el.secret.value = connect.secret;
  await next();
  assert.equal(el['guide-auth-link'].href, 'https://open.feishu.cn/app/cli_example/auth?q=bitable:app&op_from=openapi');
  assert.equal(el['guide-permission'].hidden, false);
  el['guide-back'].click();
  assert.equal(el.secret.value, connect.secret);
  await next();
  await next();
  assert.equal(el['guide-publish'].hidden, false);
  await next();
  assert.equal(el.target.value, connect.target);
  assert.equal(el['guide-add'].hidden, false);
  assert.equal(actions.permissions, 0);
  assert.deepEqual(h.calls, []);
  await Promise.all([next(), next()]);
  assert.equal(actions.permissions, 1);
  assert.equal(el['guide-confirm'].hidden, false);
  window.focus();
  await flush();
  assert.equal(el.secret.value, connect.secret);
  await next();
  assert.equal(h.rows.length, 0);
  el.target.value = 'https://demo.feishu.cn/base/otherTable';
  await el['guide-connect'].click();
  assert.match(el['guide-feedback'].textContent, /重新检查/);
  assert.equal(h.rows.length, 0);
  el.target.value = connect.target;
  await next();
  el['guide-back'].click();
  await el['guide-connect'].click();
  assert.equal(h.rows.length, 0);
  await next();
  await Promise.all([el['guide-connect'].click(), el['guide-connect'].click()]);
  assert.equal(h.rows.length, 1);
  assert.equal(el.secret.value, '');
  assert.equal(el['sync-guide'].hidden, false);
});

test('新手检查失败可直接回到正确步骤，保留已填内容并避免把策略问题当作密钥问题', async () => {
  const { elements: el, h } = await setupPage();
  const next = () => el['connect-form'].submit({ preventDefault() {} });
  el['guide-fast'].click();
  el['app-id'].value = connect.appId;
  el.secret.value = connect.secret;
  el.target.value = connect.target;
  h.fail(21001);
  await next();
  assert.equal(el['guide-fix'].hidden, true);
  assert.match(el['guide-feedback'].textContent, /21001/);
  h.fail(99991672);
  await next();
  assert.equal(el['guide-fix'].hidden, false);
  el['guide-fix'].click();
  assert.equal(el['guide-permission'].hidden, false);
  assert.equal(el.secret.value, connect.secret);
  el['guide-fast'].click();
  h.fail(10003);
  await next();
  el['guide-fix'].click();
  assert.equal(el['guide-app'].hidden, false);
  assert.equal(el.target.value, connect.target);
  assert.deepEqual(h.rows, []);
  h.fail(null);
  await next();
  assert.equal(el['guide-confirm'].hidden, false);
  assert.deepEqual(h.rows, []);
});


test('将密钥误粘贴到应用编号栏时不展示明文，正常粘贴会清理空格', async () => {
  const { elements, actions } = await setupPage();
  const app = elements['app-id'];
  const paste = value => app.paste({ clipboardData: { getData: () => value }, preventDefault() {} });
  paste(connect.secret);
  assert.equal(app.value, '');
  assert.doesNotMatch(elements['guide-feedback'].textContent, /example-only/);
  paste('  ' + connect.appId + '\n');
  assert.equal(app.value, connect.appId);
  assert.equal(elements['guide-feedback'].hidden, true);
  assert.equal(actions.permissions, 0);
});

test('检查期间修改输入或失去接口授权均不能继续，首次同步失败不清空草稿', async () => {
  const { elements: el, h } = await setupPage();
  const next = () => el['connect-form'].submit({ preventDefault() {} });
  el['guide-fast'].click();
  el['app-id'].value = connect.appId;
  el.secret.value = connect.secret;
  el.target.value = connect.target;
  const waiting = next();
  el.secret.value = 'changed-input';
  await waiting;
  assert.match(el['guide-feedback'].textContent, /重新检查/);
  await el['guide-connect'].click();
  assert.equal(h.rows.length, 0);
  el.secret.value = connect.secret;
  await next();
  assert.equal(el['guide-confirm'].hidden, false);
  h.inspectWith({ failCreateOnly: true });
  h.fail(1254302);
  await el['guide-connect'].click();
  assert.ok(h.calls.at(-1).body.table);
  assert.equal(el.secret.value, connect.secret);
  assert.equal(el['guide-confirm'].hidden, true);
  assert.match(el['guide-feedback'].textContent, /可管理/);
  assert.doesNotMatch(el['guide-feedback'].textContent, /example-only|cli_example|HTTP/);
  assert.equal((await h.service.state()).connected, false);
  assert.equal(h.rows.length, 0);
});

test('知识库节点只读解析到真实多维表格，确认后复核并绑定原节点，后续同步使用已核对的表格', async t => {
  const h = boardHarness(t);
  const target = 'https://demo.feishu.cn/wiki/exampleWiki';
  const input = { ...connect, target };
  const probe = await h.service.inspect(input);
  assert.deepEqual(probe, { name: '我的投递表', count: 1, exists: false, sharing: false, checkedBase: 'exampleBase' });
  assert.ok(h.calls[1].path.endsWith('/wiki/v2/spaces/get_node'));
  assert.equal(h.calls[1].query, '?token=exampleWiki');
  assert.ok(h.calls[2].path.endsWith('/apps/exampleBase'));
  assert.ok(h.calls.slice(1).every(call => !call.body));
  assert.equal(await h.deps.vault.get(), undefined);
  const state = await h.service.sync({ connect: { ...input, checkedBase: probe.checkedBase } });
  assert.equal(state.url, target + '?table=tblPersonal');
  assert.equal((await h.open()).url, state.url);
  assert.equal(h.rows.length, 1);
  assert.equal(h.store[P.BASELINE].base, 'exampleBase');
  await h.service.sync();
  assert.equal(h.calls.filter(call => call.path.endsWith('/get_node')).length, 2);
  assert.ok(h.calls.every(call => !call.path.includes('exampleWiki')));
  assert.equal(h.rows.length, 1);
});

test('知识库类型错误、链接发生变化、实际表已用于共享或应用不能读节点时拒绝写入', async () => {
  const h = harness();
  const input = { ...connect, target: 'https://demo.feishu.cn/wiki/exampleWiki?table=tblExample' };
  const node = { node_token: 'exampleWiki', obj_type: 'bitable', obj_token: 'exampleBase' };
  for (const patch of [{ obj_type: 'docx' }, { obj_type: 'sheet' }, { obj_token: 'bad/value' }, { node_token: 'swapped' }]) {
    h.inspectWith({ node: { ...node, ...patch } });
    await assert.rejects(h.service.inspect(input), { code: 'CHECK_BASE' });
  }
  h.inspectWith({ node });
  h.fail(99991672);
  await assert.rejects(h.service.inspect(input), { code: 'CHECK_WIKI' });
  h.fail(131006);
  await assert.rejects(h.service.inspect(input), { code: 'CHECK_BASE' });
  h.fail(null);
  h.sharing({ appId: 'cli_another', base: node.obj_token });
  await assert.rejects(h.service.inspect(input), /岗位共享/);
  await assert.rejects(h.service.sync({ connect: { ...input, checkedBase: node.obj_token } }), /岗位共享/);
  h.sharing(null);
  const probe = await h.service.inspect(input);
  h.inspectWith({ node: { ...node, obj_token: 'anotherBase' } });
  await assert.rejects(h.service.sync({ connect: { ...input, checkedBase: probe.checkedBase } }), /已变化/);
  assert.equal(await h.deps.vault.get(), undefined);
  assert.ok(h.calls.every(call => !call.body || call.path.endsWith('/internal')));
  assert.equal(h.rows.length, 0);
});

test('同一个选表输入框按链接生成权限，切回普通表不申请知识库权限，确认后才能同步知识库表', async () => {
  let copied;
  const { elements: el, actions, h } = await setupPage({ writeText: async value => { copied = JSON.parse(value); } });
  const target = 'https://demo.feishu.cn/wiki/exampleWiki';
  const paste = text => el.target.paste({ clipboardData: { getData: () => text }, preventDefault() {} });
  paste('投递表格 ' + target);
  assert.equal(el.target.value, target);
  assert.equal(el['wiki-permission'].hidden, false);
  assert.match(el['sync-target-hint'].textContent, /知识库/);
  await el['copy-permissions'].click();
  assert.deepEqual(copied.scopes.tenant, ['bitable:app', 'wiki:node:read']);
  paste(connect.target);
  assert.equal(el['wiki-permission'].hidden, true);
  await el['copy-permissions'].click();
  assert.deepEqual(copied.scopes.tenant, ['bitable:app']);
  assert.equal(actions.permissions, 0);
  assert.equal(h.calls.length, 0);
  paste(target);
  el['guide-fast'].click();
  el['app-id'].value = connect.appId;
  el.secret.value = connect.secret;
  await el['connect-form'].submit({ preventDefault() {} });
  assert.equal(el['guide-confirm'].hidden, false);
  assert.equal(h.rows.length, 0);
  await el['guide-connect'].click();
  assert.equal(h.rows.length, 1);
  assert.equal((await h.service.state()).url, target + '?table=tblPersonal');
});

const lostPort = () => Object.assign(new Error('The message port closed before a response was received.'), { code: 'CONNECTION_FAILED' });
function quickCheck(el) {
  el['guide-fast'].click();
  el.target.value = connect.target;
  el['app-id'].value = connect.appId;
  el.secret.value = connect.secret;
  return el['connect-form'].submit({ preventDefault() {} });
}

test('检查回执和首次进度查询同时丢失，只按编号查原任务，不重发密钥或自动同步', async () => {
  const { elements: el, actions, h } = await setupPage(null, (name, result, counts) => {
    if (name === 'OFFER_PERSONAL_CHECK' || counts.lookups === 1) throw lostPort();
    return result;
  });
  await quickCheck(el);
  assert.equal(el['guide-confirm'].hidden, false);
  assert.equal(el['check-name'].textContent, '我的投递表');
  assert.equal(actions.permissions, 1);
  assert.equal(actions.checks, 1);
  assert.ok(actions.lookups >= 2);
  assert.equal(h.calls.filter(call => call.path.endsWith('/internal')).length, 1);
  assert.deepEqual(h.rows, []);
  assert.equal(await h.deps.vault.get(), undefined);
});

test('后台重启、错误编号或持续断线不采纳其它结果，提示中文恢复步骤并保留输入', async () => {
  for (const failure of ['missing', 'mismatch', 'offline']) {
    const { elements: el, actions, h } = await setupPage(null, (name, result) => {
      if (failure === 'offline') throw lostPort();
      if (name === 'OFFER_PERSONAL_CHECK') return result;
      if (failure === 'missing') return { operationId: result.operationId, phase: 'missing' };
      return { operationId: 'wrong', phase: 'done', result: { name: 'wrong-result' } };
    });
    await quickCheck(el);
    assert.equal(el['guide-confirm'].hidden, true);
    assert.equal(el['guide-next'].disabled, false);
    assert.match(el['guide-feedback'].textContent, failure === 'offline' ? /管理扩展.*重新加载/ : /再点一次/);
    assert.doesNotMatch(el['guide-feedback'].textContent, /message port|example-only|cli_example|wrong-result/);
    assert.equal(el.secret.value, connect.secret);
    assert.equal(el.target.value, connect.target);
    assert.equal(actions.checks, 1);
    assert.equal(actions.lookups, failure === 'offline' ? 3 : 1);
    assert.equal(h.rows.length, 0);
  }
});

test('检查任务立即回执、按页面隔离、同号去重，完成后一分钟清除内存结果', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let finish, count = 0;
  const jobs = P.createChecks({ inspect() {
    count++;
    return new Promise(resolve => { finish = resolve; });
  } });
  const sender = { tab: { id: 12 }, frameId: 3, documentId: 'original' };
  const payload = { ...connect, operationId: 'probe_123456789' };
  const receipt = jobs.start(payload, sender);
  assert.deepEqual(receipt, { accepted: true, operationId: payload.operationId });
  assert.deepEqual(jobs.start(payload, sender), receipt);
  assert.equal(count, 1);
  assert.throws(() => jobs.start({ ...payload, operationId: 'another_probe' }, sender), /正在进行/);
  assert.deepEqual(jobs.status(receipt, sender), { operationId: payload.operationId, phase: 'running' });
  finish({ name: '我的投递表', exists: false, count: 2 });
  await new Promise(resolve => setImmediate(resolve));
  for (const patch of [{ frameId: 1 }, { documentId: 'another' }, { tab: { id: 13 } }]) {
    assert.equal(jobs.status(receipt, { ...sender, ...patch }).phase, 'missing');
  }
  const result = jobs.status(receipt, sender);
  assert.equal(result.phase, 'done');
  assert.equal(result.result.name, '我的投递表');
  assert.doesNotMatch(JSON.stringify([receipt, result]), /cli_example|example-only|demo.feishu/);
  t.mock.timers.tick(60000);
  assert.equal(jobs.status(receipt, sender).phase, 'missing');
});

test('检查回执断开后仍能保留真正的飞书报错和对应的修正入口', async () => {
  const { elements: el, actions, h } = await setupPage(null, (name, result) => {
    if (name === 'OFFER_PERSONAL_CHECK') throw lostPort();
    return result;
  });
  h.fail(99991672);
  await quickCheck(el);
  assert.match(el['guide-feedback'].textContent, /应用身份/);
  assert.equal(actions.checks, 1);
  el['guide-fix'].click();
  assert.equal(el['guide-permission'].hidden, false);
  assert.deepEqual(h.rows, []);
});

test('授权回执中断时只核对实际授权，未授权时不发起飞书检查', async () => {
  for (const granted of [true, false]) {
    const { elements: el, actions, h, permissions } = await setupPage();
    let requests = 0, reads = 0;
    permissions.request = async () => { requests++; throw lostPort(); };
    permissions.contains = async ({ origins }) => { reads++; assert.equal(origins[0], F.PERMISSION); return granted; };
    await quickCheck(el);
    assert.equal(requests, 1);
    assert.equal(reads, 1);
    assert.equal(actions.checks, Number(granted));
    assert.equal(el['guide-confirm'].hidden, !granted);
    if (!granted) {
      assert.match(el['guide-feedback'].textContent, /允许访问飞书/);
      assert.deepEqual(h.calls, []);
    }
  }
});
