import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import '../feishu-core.js';
import '../feishu-vault.js';
import '../feishu-service.js';
import '../feishu-jobs.js';
const F = globalThis.OfferFeishu;
const S = globalThis.OfferFeishuService;
const config = () => ({ appId: 'cli_abcdef123', secret: 'not-a-real-secret', name: '小明', owner: 'owner-123456', base: 'baseabcdef123',
  table: 'tblabcdef123', url: 'https://test.feishu.cn/base/baseabcdef123', enabled: true });
// Legacy fixture is intentionally plaintext to exercise v1/v2 import compatibility.
const legacyInvitation = c => 'offerrich-feishu:' + encodeURIComponent(JSON.stringify({ v: 2,
  base: c.base, table: c.table, url: c.url, appId: c.appId, secret: c.secret }));
const settleCrypto = async h => {
  for (let i = 0; i < 400; i++) {
    await h.flush();
    if (!h.nodes.get('#invite').disabled && !h.nodes.get('#target-hint').textContent.includes('正在本机解密')) return;
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  assert.fail('crypto UI operation did not settle');
};
const bookmark = (id = 'bm1', company = '腾讯', stage = 'submitted') => ({ id, company, stage, position: '工程师', phase: 'active', updatedAt: 1234,
  note: '不应上传的备注', url: 'https://jobs.example/?token=private', password: '不应上传的密码' });
const record = (row = bookmark(), c = config(), id = 'recabcdef') => ({ record_id: id, fields: F.projection(row, c) });
const ok = data => ({ ok: true, status: 200, json: async () => ({ code: 0, data }) });
const auth = () => ({ ok: true, status: 200, json: async () => ({ code: 0, tenant_access_token: 'test-token', expire: 7200 }) });

test('飞书链接只解析Base，防止误写用户原表；拒绝伪域名、凭据、端口和不支持链接', () => {
  assert.deepEqual(F.parseTarget('https://test.feishu.cn/base/baseabcdef123?table=tblunrelated'), { base: 'baseabcdef123', table: '', url: config().url });
  for (const value of ['https://feishu.cn.evil.test/base/abcdefg', 'http://test.feishu.cn/base/abcdefg', 'https://x:y@test.feishu.cn/base/abcdefg',
    'https://test.feishu.cn:444/base/abcdefg', 'https://test.feishu.cn/wiki/abcdefg', 'javascript:alert(1)', 'not a link']) assert.throws(() => F.parseTarget(value));
});
test('邀请码白名单仅含表位置和公开App ID，完整解析且不含成员身份与密钥', () => {
  const invite = F.invitation({ ...config(), extra: 'secret' });
  const decoded = JSON.parse(decodeURIComponent(invite.split(':').slice(1).join(':')));
  assert.deepEqual(Object.keys(decoded).sort(), ['appId', 'base', 'table', 'url', 'v']);
  assert.deepEqual(F.parseTarget(invite), { base: config().base, table: config().table, url: config().url, appId: config().appId });
  assert.doesNotMatch(invite, /not-a-real|owner|secret|小明/);
  for (const value of ['offerrich-feishu:%', 'offerrich-feishu:null', 'offerrich-feishu:{}', 'offerrich-feishu:' + encodeURIComponent(JSON.stringify({ ...decoded, url: 'https://test.feishu.cn/base/otherbase' }))]) assert.throws(() => F.parseTarget(value));
});
test('共享投影只发送公司与必要同步标识六字段，空公司与非法阶段不发送', () => {
  const fields = F.projection(bookmark(), config());
  assert.deepEqual(Object.keys(fields), ['格式', '成员标识', '记录标识', '成员', '公司', '更新时间']);
  assert.doesNotMatch(JSON.stringify(fields), /password|不应上传|https|private|工程师|岗位|阶段|记录状态/);
  assert.equal(F.projection(bookmark('1', ''), config()), null);
  assert.equal(F.projection(bookmark('1', '公司', 'unknown'), config()), null);
});
test('比较按公司去重，本地默认排除仅收藏，不按岗位拆分且不合并子公司', () => {
  const local = [bookmark('1'), bookmark('2', ' 腾讯 '), bookmark('3', '华为', 'collected'), bookmark('4', '腾讯子公司')];
  const remote = [F.remoteRow(record(bookmark('f1', '华为'), { ...config(), owner: 'friend' })), F.remoteRow(record(bookmark('f2', '腾讯'), { ...config(), owner: 'friend' }))];
  const result = F.compare(local, remote, 'friend');
  assert.equal(result.filter(row => row.kind === 'both').length, 1);
  assert.equal(result.find(row => row.company === '华为').kind, 'friend');
  assert.equal(result.find(row => row.company === '腾讯子公司').kind, 'mine');
  assert.equal(F.compare(local, remote, 'friend', { includeCollected: true }).find(row => row.company === '华为').kind, 'both');
  remote[1].position = '另一岗位';
  assert.equal(F.compare(local, remote, 'friend', { mode: 'position' }).filter(row => row.kind === 'both').length, 1);
});
test('同步按成员和记录ID更新，重试去重，只删除自己的受管记录', () => {
  const records = [record(bookmark('old'), config(), 'recold'), record(bookmark('1')), record(bookmark('1'), config(), 'recduplicate'),
    record(bookmark('friend'), { ...config(), owner: 'friend' }, 'recfriend'), { record_id: 'recmanual', fields: { 公司: '手填' } }];
  const plan = F.planSync([bookmark('1'), bookmark('2')], records, config());
  assert.equal(plan.create.length, 1); assert.equal(plan.update.length, 0);
  assert.deepEqual(plan.remove.sort(), ['recold', 'recduplicate'].sort());
  assert.ok(!plan.remove.includes('recfriend') && !plan.remove.includes('recmanual'));
  assert.equal(F.planSync([bookmark('1')], [record(bookmark('1'))], config()).create.length, 0);
  assert.equal(F.planSync([{ ...bookmark('1'), company: '新公司' }], [record(bookmark('1'))], config()).update.length, 1);
  assert.equal(F.planSync([{ ...bookmark('1'), position: '其他岗位', stage: 'offer', phase: 'ended' }], [record(bookmark('1'))], config()).update.length, 0);
});
test('旧共享行清空自己的岗位与进度，保留好友和手填行，重复同步无额外写入', () => {
  const own = record(bookmark()), friend = record(bookmark('f1'), { ...config(), owner: 'friend' }, 'recfriend');
  for (const row of [own, friend]) Object.assign(row.fields, { 岗位: [{ text: '旧岗位' }], 阶段: 'interview', 记录状态: 'ended' });
  const manual = { record_id: 'recmanual', fields: { 公司: '手填', 岗位: '保留' } };
  const records = [own, friend, manual], before = structuredClone(records);
  const plan = F.planSync([bookmark()], records, config());
  assert.deepEqual(plan.update, [{ record_id: own.record_id, fields: { ...F.projection(bookmark(), config()), 岗位: '', 阶段: '', 记录状态: '' } }]);
  assert.deepEqual(plan.create, []); assert.deepEqual(plan.remove, []);
  assert.deepEqual(records, before, '规划不修改原始输入');
  assert.doesNotMatch(JSON.stringify(F.remoteRow(friend)), /旧岗位|position|stage|phase/);
  const migrated = { ...own, fields: { ...own.fields, ...plan.update[0].fields } };
  assert.equal(F.planSync([bookmark()], [migrated, friend, manual], config()).update.length, 0);
});
test('旧表与六字段新表均可用，API只发送公司白名单及旧字段清空值', async () => {
  const legacy = record(); Object.assign(legacy.fields, { 岗位: '私密岗位', 阶段: 'offer', 记录状态: 'active' });
  for (const fieldNames of [F.FIELDS, [...F.FIELDS, '岗位', '阶段', '记录状态']]) {
    const writes = [];
    const client = F.createClient(config(), { fetcher: async (url, options) => {
      if (url.endsWith('/internal')) return auth();
      if (url.includes('/fields')) return ok({ items: fieldNames.map(field_name => ({ field_name, type: 1 })) });
      const body = JSON.parse(options.body); writes.push(body); return ok({ records: body.records });
    } });
    await client.validateTable();
    await client.apply(F.planSync([bookmark()], fieldNames.length === 6 ? [] : [legacy], config()));
    assert.doesNotMatch(JSON.stringify(writes), /工程师|私密岗位|"offer"|"active"/);
    const fields = writes[0].records[0].fields;
    assert.equal(fields['公司'], '腾讯');
    assert.equal(fields['岗位'], fieldNames.length === 6 ? undefined : '');
  }
});
test('API固定飞书域名、不发送Cookie、不跟随跳转，token复用；完整读取分页', async () => {
  const calls = [], c = config();
  const client = F.createClient(c, { fetcher: async (url, options) => {
    calls.push({ url, options });
    if (url.endsWith('/internal')) return auth();
    return ok(url.includes('page_token=') ? { items: [record(bookmark('2'))], has_more: false } : { items: [record(bookmark('1'))], has_more: true, page_token: 'page&2' });
  } });
  assert.equal((await client.records()).length, 2);
  assert.equal(calls.length, 3);
  assert.ok(calls[2].url.includes('page_token=page%262'));
  assert.ok(calls.every(({ url, options }) => url.startsWith(F.API) && options.credentials === 'omit' && options.redirect === 'error'));
  assert.equal(calls[1].options.headers.Authorization, 'Bearer test-token');
});
test('建表一次创建全部文本字段，重连复用专用表，不改用户原始表', async () => {
  const c = { ...config(), table: '' }, calls = [];
  const client = F.createClient(c, { fetcher: async (url, options) => {
    calls.push({ url, options });
    if (url.endsWith('/internal')) return auth();
    if (url.includes('/fields')) return ok({ items: F.FIELDS.map(field_name => ({ field_name, type: 1 })) });
    if (options.method === 'POST') {
      const body = JSON.parse(options.body); assert.equal(body.table.name, F.TABLE_NAME); assert.equal(body.table.fields.length, 6);
      return ok({ table_id: config().table });
    }
    return ok({ items: [{ name: '用户原表', table_id: 'tbloriginal' }] });
  } });
  await client.setup(); await client.setup();
  assert.equal(c.table, config().table);
  assert.equal(calls.filter(call => call.options.method === 'POST' && !call.url.endsWith('/internal')).length, 1);
  assert.ok(!calls.some(call => call.url.includes('tbloriginal')));
});
test('邀请码已指定表时校验字段类型，拒绝不完整schema', async () => {
  const client = F.createClient(config(), { fetcher: async url => url.endsWith('/internal') ? auth() : ok({ items: [{ field_name: '公司', type: 1 }] }) });
  await assert.rejects(client.setup(), /字段不匹配/);
});
test('重复分页令牌和残缺分页响应中止，不当作完整清单', async () => {
  let mode = 'repeat';
  const client = F.createClient(config(), { fetcher: async url => url.endsWith('/internal') ? auth() : ok(mode === 'repeat' ? { items: [], has_more: true, page_token: 'same' } : {}) });
  await assert.rejects(client.records(), /分页异常/); mode = 'missing'; await assert.rejects(client.records(), /不完整/);
});
test('配额错误不盲重试，不回显服务端敏感内容', async () => {
  let calls = 0;
  const client = F.createClient(config(), { fetcher: async url => { calls++; return url.endsWith('/internal') ? auth() : { ok: false, status: 429,
    json: async () => ({ code: 99991403, msg: 'sensitive token and app secret' }) }; } });
  await assert.rejects(client.records(), error => error.code === 'FEISHU_QUOTA' && !error.message.includes('secret'));
  assert.equal(calls, 2);
});
test('写入不确定失败不重试，批量返回缺失或删除未确认均报错', async () => {
  let mode = 'write'; let writes = 0;
  const client = F.createClient(config(), { fetcher: async (url, options) => {
    if (url.endsWith('/internal')) return auth();
    if (options.method === 'POST') writes++;
    return ok(mode === 'write' ? { records: [] } : { records: [{ record_id: 'recabc', deleted: false }] });
  } });
  await assert.rejects(client.apply({ create: [{ fields: {} }], update: [], remove: [] }), /未确认/);
  assert.equal(writes, 1); mode = 'delete';
  await assert.rejects(client.apply({ create: [], update: [], remove: ['recabc'] }), /删除/);
});
test('取消请求不继续后续网络操作', async () => {
  const controller = new AbortController(); controller.abort();
  const client = F.createClient(config(), { signal: controller.signal, fetcher: async () => assert.fail('已取消不能请求') });
  await assert.rejects(client.records(), /取消/);
});
test('飞书凭证加密保存，非可导出密钥、唯一IV、可读取及清除', async () => {
  const db = new Map(), vault = globalThis.OfferFeishuVault.createVault(async (op, value, key) => {
    if (op === 'get') return db.get(value); if (op === 'delete') return db.delete(value); db.set(key, value);
  });
  await vault.save(config()); const previous = db.get('config');
  assert.equal(db.get('aes').extractable, false);
  assert.ok(previous.data instanceof ArrayBuffer);
  assert.ok(!new TextDecoder().decode(previous.data).includes('not-a-real-secret'));
  assert.deepEqual(await vault.get(), config()); await vault.save(config());
  assert.notDeepEqual(previous.iv, db.get('config').iv);
  await vault.clear(); assert.equal(await vault.get(), null);
});
function serviceHarness(initial = config()) {
  let current = initial, permission = true, fail = false;
  const stored = { offerCompanyBookmarks: [bookmark()] }, applied = [];
  let records = [record(bookmark()), record(bookmark('f1', '华为'), { ...config(), owner: 'friend' }, 'recfriend')];
  const clientFactory = () => ({ setup: async () => {}, validateTable: async () => {}, records: async () => { if (fail) throw new Error('模拟断网'); return structuredClone(records); },
    apply: async plan => { applied.push(plan); records = records.filter(r => !plan.remove.includes(r.record_id)); } });
  const dependencies = { vault: { get: async () => current && structuredClone(current), save: async value => { current = structuredClone(value); }, clear: async () => { current = null; } },
    get: async keys => Object.fromEntries(keys.filter(key => key in stored).map(key => [key, structuredClone(stored[key])])),
    set: async value => Object.assign(stored, structuredClone(value)), remove: async keys => { for (const key of Array.isArray(keys) ? keys : [keys]) delete stored[key]; },
    hasPermission: async () => permission, clientFactory, uuid: () => 'new-owner' };
  const service = S.createService(dependencies);
  return { service, stored, applied, setPermission: v => { permission = v; }, fail: (value = true) => { fail = value; }, config: () => current,
    restart: () => S.createService(dependencies) };
}
test('状态不泄漏Secret；同步只读本地投递，失败保留成功缓存', async () => {
  const h = serviceHarness(); await h.service.sync();
  const cached = structuredClone(h.stored[S.CACHE_KEY]);
  assert.ok(!JSON.stringify(await h.service.state()).includes('not-a-real-secret'));
  h.fail(); await assert.rejects(h.service.sync(), /断网/);
  assert.deepEqual(h.stored[S.CACHE_KEY], cached); assert.equal(h.stored[S.STATUS_KEY].failed, true);
  assert.deepEqual(h.stored.offerCompanyBookmarks, [bookmark()]);
});
test('离线时旧缓存不再返回岗位和进度，刷新后缓存仅含公司与同步标识', async () => {
  const h = serviceHarness();
  h.stored[S.CACHE_KEY] = { base: config().base, table: config().table, at: 1,
    rows: [{ ...F.remoteRow(record()), position: '缓存岗位', stage: 'offer', phase: 'active' }] };
  const snapshot = await h.service.state();
  assert.equal(snapshot.cache.at, 1);
  assert.doesNotMatch(JSON.stringify(snapshot.cache), /缓存岗位|position|stage|phase/);
  await h.service.sync();
  assert.doesNotMatch(JSON.stringify(h.stored[S.CACHE_KEY]), /position|stage|phase/);
  assert.deepEqual(h.stored.offerCompanyBookmarks, [bookmark()]);
});
test('连接默认自动共享，旧暂停标记不再阻止上传，后台重启后同样生效', async () => {
  for (const enabled of [true, false, undefined]) {
    const h = serviceHarness({ ...config(), enabled });
    assert.equal(h.service.pause, undefined);
    await h.service.sync({ automatic: true }); assert.equal(h.applied.length, 1);
    await h.restart().sync({ automatic: true }); assert.equal(h.applied.length, 2);
    assert.equal((await h.service.state()).config.enabled, undefined);
    assert.deepEqual(h.stored.offerCompanyBookmarks, [bookmark()]);
  }
});
test('撤回仅删除自己记录并退出共享，清除凭证缓存且不再自动上传或读取好友', async () => {
  const h = serviceHarness();
  await h.service.withdraw();
  assert.deepEqual(h.applied[0].remove, ['recabcdef']);
  assert.equal(h.config(), null); assert.equal(h.stored[S.CACHE_KEY], undefined);
  assert.equal((await h.service.state()).config, null);
  await h.service.sync({ automatic: true }); assert.equal(h.applied.length, 1);
  await assert.rejects(h.service.sync(), /先连接/);
  assert.deepEqual(h.stored.offerCompanyBookmarks, [bookmark()]);
});
test('撤回失败或后台重启保留退出意图，不重新上传；用户可重试撤回或重连恢复', async () => {
  const h = serviceHarness(); h.fail();
  await assert.rejects(h.service.withdraw(), /断网/);
  assert.equal(h.config().disconnecting, true); h.fail(false);
  const restarted = h.restart();
  await restarted.sync({ automatic: true }); assert.equal(h.applied.length, 0);
  await assert.rejects(restarted.sync(), /撤回退出尚未完成/);
  await restarted.withdraw(); assert.equal(h.config(), null);
  const other = serviceHarness(); other.fail(); await assert.rejects(other.service.withdraw(), /断网/); other.fail(false);
  await other.service.connect({ ...config(), target: F.invitation(config()) });
  assert.equal(other.config().disconnecting, undefined);
  await other.service.sync({ automatic: true }); assert.equal(other.applied.length, 1);
});
test('未授权不调用API；本地清单缺失或损坏不误删远端记录', async () => {
  const h = serviceHarness(); h.setPermission(false);
  await assert.rejects(h.service.sync(), /未授权/); assert.equal(h.applied.length, 0);
  h.setPermission(true); delete h.stored.offerCompanyBookmarks;
  await assert.rejects(h.service.sync(), /未读取到/); assert.equal(h.applied.length, 0);
  h.stored.offerCompanyBookmarks = {};
  await assert.rejects(h.service.sync(), /格式异常/); assert.equal(h.applied.length, 0);
});
test('额度耗尽停止自动请求，清除配置不删除本地投递', async () => {
  const h = serviceHarness(); h.stored[S.STATUS_KEY] = { quota: true }; h.fail();
  await h.service.sync({ automatic: true }); assert.equal(h.applied.length, 0);
  await h.service.forget(); assert.equal(h.config(), null);
  assert.deepEqual(h.stored.offerCompanyBookmarks, [bookmark()]); assert.equal(h.stored[S.CACHE_KEY], undefined);
});
test('连接沿用同项目成员身份，Secret留空保留；不同App不能沿用旧Secret', async () => {
  const h = serviceHarness();
  await h.service.connect({ appId: config().appId, secret: '', name: '新昵称', target: F.invitation(config()) });
  assert.equal(h.config().owner, config().owner); assert.equal(h.config().secret, config().secret);
  assert.equal(h.applied.length, 0, '连接和首次同步分开请求，避免超过消息期限');
  await assert.rejects(h.service.connect({ appId: 'cli_other123', name: '昵称', target: F.invitation(config()) }), /Secret/);
});
test('后台所有飞书消息仅接受扩展好友页，网页伪装popup也被拒绝', async () => {
  const source = await readFile(new URL('../feishu-background.js', import.meta.url), 'utf8');
  let handlers;
  const noop = () => {};
  const context = vm.createContext({ setTimeout, clearTimeout,
    OfferFeishu: F, OfferFeishuJobs: { createJobs: () => ({ state: async () => ({ safe: true }), start: async () => ({}) }) }, OfferFeishuVault: { createVault: noop }, OfferFeishuService: { createService: () => ({ state: async () => ({ safe: true }), invite: async () => ({ invitation: await F.connectionInvitation(config()) }) }) },
    OfferMessages: { listen: value => { handlers = value; } },
    chrome: { runtime: { id: 'extension-id', getURL: file => 'chrome-extension://extension-id/' + file, onStartup: { addListener: noop } },
      storage: { onChanged: { addListener: noop } }, permissions: { onRemoved: { addListener: noop } } }
  });
  vm.runInContext(source, context);
  assert.equal(handlers.OFFER_FEISHU_PAUSE, undefined);
  for (const handler of Object.values(handlers)) assert.throws(() => handler({}, { id: 'extension-id', url: 'https://jobs.test' }), /岗位共享页/);
  assert.deepEqual(await handlers.OFFER_FEISHU_STATE({}, { id: 'extension-id', url: 'chrome-extension://extension-id/feishu.html' }), { safe: true });
  const exported = await handlers.OFFER_FEISHU_INVITE({}, { id: 'extension-id', url: 'chrome-extension://extension-id/feishu.html' });
  assert.equal((await F.decryptInvitation(exported.invitation)).secret, config().secret);
  for (const sender of [{ id: 'extension-id', url: 'chrome-extension://extension-id/index.html' },
    { id: 'other-extension', url: 'chrome-extension://extension-id/feishu.html' }]) assert.throws(() => handlers.OFFER_FEISHU_INVITE({}, sender), /岗位共享页/);
});
test('后台刷新好友也同步自己，自动触发传入自动标记，撤销权限仅中止在途请求', async () => {
  const source = await readFile(new URL('../feishu-background.js', import.meta.url), 'utf8');
  let handlers, changed, startup, removed, timer, canceled = 0;
  const calls = [], noop = () => {};
  const context = vm.createContext({ setTimeout: fn => { timer = fn; }, clearTimeout: noop, OfferFeishu: F,
    OfferFeishuJobs: { createJobs: () => ({ start: (_type, _payload, action) => action() }) },
    OfferFeishuVault: { createVault: noop }, OfferFeishuService: { createService: () => ({ sync: async options => { calls.push(options); }, cancel: () => { canceled++; } }) },
    OfferMessages: { listen: value => { handlers = value; } },
    chrome: { runtime: { id: 'extension-id', getURL: file => 'chrome-extension://extension-id/' + file, onStartup: { addListener: fn => { startup = fn; } } },
      storage: { onChanged: { addListener: fn => { changed = fn; } } }, permissions: { onRemoved: { addListener: fn => { removed = fn; } } } }
  });
  vm.runInContext(source, context);
  await handlers.OFFER_FEISHU_REFRESH({}, { id: 'extension-id', url: 'chrome-extension://extension-id/feishu.html' });
  assert.equal(calls[0], undefined, '刷新不能只读取好友');
  changed({ offerCompanyBookmarks: {} }, 'local'); timer();
  await new Promise(resolve => setImmediate(resolve)); assert.equal(calls[1].automatic, true);
  startup(); timer(); await new Promise(resolve => setImmediate(resolve)); assert.equal(calls[2].automatic, true);
  removed({ origins: [F.PERMISSION] }); assert.equal(canceled, 1);
  removed({ origins: ['https://other.test/*'] }); assert.equal(canceled, 1);
});

test('旧status记录继续参与共享筛选，不上传阶段与结束状态', () => {
  const legacy = { ...bookmark(), stage: undefined, phase: undefined, status: 'rejected' };
  const projected = F.projection(legacy, config());
  assert.equal(projected['公司'], legacy.company);
  assert.equal(projected['阶段'], undefined); assert.equal(projected['记录状态'], undefined);
});
test('网络同步在等待时仍能读取缓存状态，避免页面空白等待', async () => {
  let release, entered;
  const started = new Promise(resolve => { entered = resolve; });
  const network = new Promise(resolve => { release = resolve; });
  const stored = { offerCompanyBookmarks: [], [S.CACHE_KEY]: { at: 1, rows: [] } };
  const service = S.createService({ vault: { get: async () => config() }, get: async keys => Object.fromEntries(keys.map(key => [key, stored[key]])),
    set: async values => Object.assign(stored, values), remove: async () => {}, hasPermission: async () => true,
    clientFactory: () => ({ validateTable: async () => { entered(); await network; }, records: async () => [], apply: async () => {} }) });
  const syncing = service.sync(); await started;
  const snapshot = await service.state();
  assert.equal(snapshot.cache.at, 1); assert.equal(snapshot.status.busy, true);
  const skipped = await service.sync(); assert.equal(skipped.status.busy, true);
  release(); await syncing;
});

class Element {
  constructor(tag = 'div') { this.tag = tag; this.value = ''; this.checked = false; this.children = []; this.events = {}; this.disabled = false; this.hidden = false; this.classes = new Set(); this.classList = { toggle: (name, on) => on ? this.classes.add(name) : this.classes.delete(name) }; }
  addEventListener(type, callback) { this.events[type] = callback; }
  append(node) { this.children.push(node); }
  replaceChildren() { this.children = []; if (this.tag === 'select') this.value = ''; }
  focus() { this.focused = true; } select() {} reset() {}
  showModal() { this.open = true; }
  close() { this.open = false; this.events.close?.({ target: this }); }
  removeAttribute(name) { delete this[name]; }
  querySelector(selector) { return selector === 'img' ? this.image : null; }
}
async function uiHarness(initial, respond, feishu = F) {
  const html = await readFile(new URL('../feishu.html', import.meta.url), 'utf8');
  const source = await readFile(new URL('../feishu-ui.js', import.meta.url), 'utf8');
  const nodes = new Map();
  for (const match of html.matchAll(/<(\w+)[^>]*\bid="([^"]+)"/g)) nodes.set('#' + match[2], new Element(match[1]));
  const shots = [...html.matchAll(/<button\b[^>]*\bdata-shot-preview[^>]*>(<img[^>]+>)<\/button>/g)].map(match => {
    const node = new Element('button'); node.image = new Element('img');
    node.image.src = match[1].match(/src="([^"]+)"/)[1]; node.image.alt = match[1].match(/alt="([^"]*)"/)[1];
    return node;
  });
  const body = new Element('body');
  const originalAppend = Element.prototype.append;
  nodes.get('#friend').append = function(node) { originalAppend.call(this, node); if (!this.value) this.value = node.value; };
  const calls = [], storageListeners = [], windowEvents = {};
  let current = structuredClone(initial), failure = '', permission = true, clipboardFailure = false;
  const local = [bookmark()];
  const context = vm.createContext({
    OfferFeishu: feishu, OfferCompanyBookmarks: { STORAGE_KEY: 'offerCompanyBookmarks', normalizeBookmark: value => value,
      STAGE_OPTIONS: F.STAGES.map(value => ({ value, label: value })) },
    OfferMessages: { request: async (_source, type, payload) => {
      calls.push({ type, payload });
      if (respond) return respond(type, payload, current);
      if (type.endsWith('INVITE')) return { invitation: await F.connectionInvitation(config()) };
      if (type.endsWith('CONNECT')) {
        if (failure === 'CONNECT') throw new Error('权限不足，请发布应用');
        current = { ...current, config: { ...config(), name: payload.name } };
      }
      if ((type.endsWith('SYNC') || type.endsWith('REFRESH')) && failure === 'SYNC') throw new Error('模拟刷新失败');
      return structuredClone(current);
    } },
    chrome: { runtime: {}, permissions: { request(_p, callback) { calls.push({ type: 'PERMISSION' }); callback(permission); } },
      storage: { local: { get(_key, callback) { callback({ offerCompanyBookmarks: local }); } }, onChanged: { addListener(callback) { storageListeners.push(callback); } } } },
    document: { body, querySelector: key => nodes.get(key), querySelectorAll: selector => selector === '[data-shot-preview]' ? shots
      : [...nodes.entries()].filter(([id, node]) => node.tag === 'button' && !(selector.includes(':not(#image-preview-close)') && id === '#image-preview-close')).map(([, node]) => node), createElement: tag => new Element(tag) },
    navigator: { clipboard: { writeText: async value => { if (clipboardFailure) throw new Error('clipboard denied'); calls.push({ type: 'COPY', value }); } } }, window: { addEventListener(type, callback) { windowEvents[type] = callback; } },
    confirm: () => true, setTimeout, clearTimeout
  });
  vm.runInContext(source, context);
  const flush = async () => { for (let i = 0; i < 6; i++) await new Promise(resolve => setImmediate(resolve)); };
  await flush();
  return { nodes, shots, body, calls, flush, fail: value => { failure = value; }, setClipboardFailure: value => { clipboardFailure = value; }, setPermission: value => { permission = value; },
    async click(id, type = 'click') { nodes.get('#' + id).events[type]({ preventDefault() {} }); await flush(); },
    storageListeners, windowEvents, setState: value => { current = value; } };
}
test('16张打码截图在同页弹窗预览，关闭按钮和Esc清理图片并恢复入口焦点', async () => {
  const h = await uiHarness({ config: null });
  const dialog = h.nodes.get('#image-preview'), image = h.nodes.get('#image-preview-image');
  assert.equal(h.shots.length, 16);
  for (const shot of h.shots) {
    shot.events.click();
    assert.equal(dialog.open, true); assert.ok(h.body.classes.has('image-preview-open'));
    assert.equal(image.src, shot.image.src); assert.match(image.src, /^assets\/feishu-guide\/[^?]+\.webp\?privacy=20261015$/);
    assert.equal(image.alt, shot.image.alt); assert.equal(h.nodes.get('#image-preview-caption').textContent, shot.image.alt);
    await h.click('image-preview-close');
    assert.equal(dialog.open, false); assert.equal(image.src, undefined); assert.equal(shot.focused, true);
    assert.ok(!h.body.classes.has('image-preview-open'));
  }
  h.shots[0].events.click(); let prevented = false;
  dialog.events.cancel({ preventDefault() { prevented = true; } });
  assert.equal(prevented, true); assert.equal(dialog.open, false);
  assert.equal(h.nodes.get('#image-preview-caption').textContent, '');
});
test('后台同步期间仍可预览和关闭，点击图片或从图片拖到遮罩不关闭，直接点击遮罩关闭', async () => {
  let release; const pending = new Promise(resolve => { release = resolve; });
  const h = await uiHarness({}, async type => type.endsWith('SYNC') ? pending : { config: config() });
  try {
    assert.equal(h.nodes.get('#sync').disabled, true);
    assert.equal(h.shots[0].disabled, false); assert.equal(h.nodes.get('#image-preview-close').disabled, false);
    const dialog = h.nodes.get('#image-preview'), image = h.nodes.get('#image-preview-image');
    h.shots[0].events.click();
    dialog.events.pointerdown({ target: image }); dialog.events.click({ target: image });
    assert.equal(dialog.open, true);
    dialog.events.pointerdown({ target: image }); dialog.events.click({ target: dialog });
    assert.equal(dialog.open, true);
    dialog.events.pointerdown({ target: dialog }); dialog.events.click({ target: dialog });
    assert.equal(dialog.open, false);
    h.shots[0].events.click(); await h.click('image-preview-close'); assert.equal(dialog.open, false);
  } finally { release({ config: config(), status: { message: '同步完成' } }); await h.flush(); }
});
test('配置页自动展示指引，邀请码粘贴后可直接打开正确表格授权', async () => {
  const h = await uiHarness({ config: null });
  assert.match(h.nodes.get('#notice').textContent, /配置一次/);
  h.nodes.get('#target').value = F.invitation(config());
  await h.click('target', 'input');
  assert.equal(h.nodes.get('#target-open').hidden, false);
  assert.equal(h.nodes.get('#target-open').href, config().url + '?table=' + config().table);
  h.nodes.get('#target').value = 'https://evil.test'; await h.click('target', 'input');
  assert.equal(h.nodes.get('#target-open').hidden, true);
});
test('连接授权在用户手势发起；失败保留输入并恢复按钮，拒绝授权不连接', async () => {
  const h = await uiHarness({ config: null });
  h.nodes.get('#member-name').value = '小明'; h.nodes.get('#app-id').value = config().appId;
  h.nodes.get('#app-secret').value = config().secret; h.nodes.get('#target').value = config().url;
  h.fail('CONNECT'); h.calls.length = 0;
  await h.click('connect-form', 'submit');
  assert.equal(h.calls[0].type, 'PERMISSION');
  assert.equal(h.nodes.get('#app-secret').value, config().secret);
  assert.equal(h.nodes.get('#connect').disabled, false);
  assert.match(h.nodes.get('#notice').textContent, /权限不足/);
  h.setPermission(false); h.calls.length = 0;
  await h.click('connect-form', 'submit');
  assert.ok(!h.calls.some(call => call.type.endsWith('CONNECT')));
});
test('已连接页从缓存比较，刷新失败保留结果，远端名称按文本渲染', async () => {
  const shared = F.remoteRow(record(bookmark('f1', '<img src=x onerror=alert(1)>'), { ...config(), owner: 'friend' }));
  const h = await uiHarness({ config: config(), cache: { base: config().base, table: config().table, at: 1, rows: [shared] }, status: { message: '同步完成' } });
  assert.equal(h.nodes.get('#friend-count').textContent, '1');
  assert.equal(h.nodes.get('#friend-list').children[0].children[0].textContent, shared.company);
  h.fail('SYNC'); await h.click('sync');
  assert.equal(h.nodes.get('#friend-count').textContent, '1'); assert.match(h.nodes.get('#notice').textContent, /刷新失败/);
  await h.click('invite'); await settleCrypto(h); const invite = h.calls.find(call => call.type === 'COPY').value;
  assert.equal((await F.decryptInvitation(invite)).secret, config().secret);
});
test('公司共享页只显示和搜索公司，旧缓存岗位不显示也不参与搜索', async () => {
  const shared = { ...F.remoteRow(record(bookmark('f1'), { ...config(), owner: 'friend' })), position: '旧岗位', stage: 'interview' };
  const h = await uiHarness({ config: config(), cache: { base: config().base, table: config().table, at: 1, rows: [shared] } });
  assert.equal(h.nodes.has('#compare-mode'), false);
  const card = h.nodes.get('#both-list').children[0];
  assert.equal(card.children.length, 1); assert.equal(card.children[0].textContent, '腾讯');
  h.nodes.get('#search').value = '旧岗位'; await h.click('search', 'input');
  assert.equal(h.nodes.get('#both-count').textContent, '0');
  h.nodes.get('#search').value = '腾讯'; await h.click('search', 'input');
  assert.equal(h.nodes.get('#both-count').textContent, '1');
});
test('共享页没有暂停入口，旧暂停配置打开即同步，撤回后退出且失败可重试', async () => {
  let withdrawn = false;
  const h = await uiHarness({}, async type => {
    if (type.endsWith('WITHDRAW')) withdrawn = true;
    return { config: withdrawn ? null : { ...config(), enabled: false }, status: { message: withdrawn ? '已退出共享' : '同步完成' } };
  });
  assert.equal(h.nodes.has('#pause'), false);
  assert.ok(h.calls.some(call => call.type.endsWith('SYNC')));
  assert.match(h.nodes.get('#sharing-state').textContent, /人人为我，我为人人/);
  await h.click('withdraw');
  assert.equal(h.nodes.get('#connected').hidden, true); assert.equal(h.nodes.get('#setup').open, true);
  assert.equal(h.nodes.get('#notice').textContent, '已退出共享');
  h.calls.length = 0; h.windowEvents.focus(); await h.flush(); assert.equal(h.calls.length, 0);
  const failed = await uiHarness({ config: { ...config(), disconnecting: true }, status: { failed: true } });
  assert.ok(!failed.calls.some(call => /SYNC|REFRESH/.test(call.type)));
  assert.equal(failed.nodes.get('#sync').disabled, true); assert.equal(failed.nodes.get('#withdraw').disabled, false);
  failed.windowEvents.focus(); await failed.flush(); assert.ok(!failed.calls.some(call => /SYNC|REFRESH/.test(call.type)));
});

test('默认不上传仅收藏记录，开启后共享，关闭后只撤回自己的收藏', () => {
  const collected = bookmark('saved', '收藏公司', 'collected');
  assert.equal(F.planSync([collected], [], config()).create.length, 0);
  assert.equal(F.planSync([collected], [], { ...config(), shareCollected: true }).create.length, 1);
  const plan = F.planSync([collected], [record(collected), record(collected, { ...config(), owner: 'friend' }, 'recfriend')], config());
  assert.deepEqual(plan.remove, ['recabcdef']);
});

test('本地清单损坏仍能撤回自己共享，不依赖本地资料可读', async () => {
  const h = serviceHarness(); h.stored.offerCompanyBookmarks = {};
  await h.service.withdraw(); assert.deepEqual(h.applied[0].remove, ['recabcdef']);
});
test('API额度耗尽后页面自动获取停止，手动刷新仍可重试', async () => {
  const h = await uiHarness({ config: config(), status: { quota: true, message: '额度耗尽' } });
  assert.ok(!h.calls.some(call => call.type.endsWith('SYNC') || call.type.endsWith('REFRESH')));
  h.windowEvents.focus(); await h.flush();
  assert.ok(!h.calls.some(call => /SYNC|REFRESH/.test(call.type)));
  await h.click('sync'); assert.ok(h.calls.some(call => call.type.endsWith('SYNC')));
});

test('后台长操作立即确认接受，状态查询不等待网络，不持久化凭证载荷', async () => {
  let complete; const pending = new Promise(resolve => { complete = resolve; }); const stored = {};
  const jobs = globalThis.OfferFeishuJobs.createJobs({ service: { state: async () => ({ config: null }) },
    get: async () => structuredClone(stored), set: async values => Object.assign(stored, structuredClone(values)) });
  const result = await jobs.start('CONNECT', { operationId: 'job_test_1234', secret: 'never-persist' }, () => pending);
  assert.equal(result.accepted, true); assert.equal((await jobs.state()).job.phase, 'running');
  assert.ok(!JSON.stringify(stored).includes('never-persist'));
  await assert.rejects(jobs.start('SYNC', { operationId: 'another_job_1234' }, () => {}), /正在进行/);
  const duplicate = await jobs.start('CONNECT', { operationId: 'job_test_1234' }, () => assert.fail('不得重复写入'));
  assert.equal(duplicate.accepted, true);
  complete(); for (let i = 0; i < 3; i++) await Promise.resolve();
  assert.equal((await jobs.state()).job.phase, 'done');
});
test('后台重启将未完成任务标记中断，不自动重放写入', async () => {
  const stored = { offerFeishuJob: { id: 'old_job_1234', type: 'CONNECT', phase: 'running' } };
  const jobs = globalThis.OfferFeishuJobs.createJobs({ service: { state: async () => ({ status: { busy: true } }) },
    get: async () => structuredClone(stored), set: async values => Object.assign(stored, structuredClone(values)) });
  const state = await jobs.state();
  assert.equal(state.job.phase, 'interrupted'); assert.equal(state.status.busy, false);
  assert.match(state.job.message, /核对记录/);
});
test('后台任务异步失败可查询，接受回执不会假装操作成功', async () => {
  const stored = {};
  const jobs = globalThis.OfferFeishuJobs.createJobs({ service: { state: async () => ({}) },
    get: async () => stored, set: async value => Object.assign(stored, structuredClone(value)) });
  assert.equal((await jobs.start('CONNECT', { operationId: 'job_failed_1234' }, async () => { throw new Error('权限不足'); })).accepted, true);
  for (let i = 0; i < 5; i++) await Promise.resolve();
  const state = await jobs.state(); assert.equal(state.job.phase, 'failed'); assert.equal(state.job.message, '权限不足');
});


test('连接回执丢失后只查任务状态，成功后首次同步且不重发连接', async () => {
  let job, connected = false;
  const h = await uiHarness({ config: null }, async (type, payload) => {
    if (type.endsWith('CONNECT')) {
      connected = true; job = { id: payload.operationId, phase: 'done' };
      throw Object.assign(new Error('The message port closed before a response was received.'), { code: 'CONNECTION_FAILED' });
    }
    if (type.endsWith('SYNC')) { job = { id: payload.operationId, phase: 'done' }; return { accepted: true }; }
    return { config: connected ? config() : null, job, status: { message: '同步完成' } };
  });
  h.nodes.get('#app-secret').value = config().secret; h.nodes.get('#target').value = config().url;
  await h.click('connect-form', 'submit');
  assert.equal(h.calls.filter(c => c.type.endsWith('CONNECT')).length, 1);
  assert.equal(h.calls.filter(c => c.type.endsWith('SYNC')).length, 1);
  assert.equal(h.nodes.get('#app-secret').value, '');
  assert.equal(h.nodes.get('#notice').textContent, '同步完成');
});
test('连接失败且查不到已接受任务时保留输入，提示重载插件，不自动重发', async () => {
  const h = await uiHarness({ config: null }, async type => {
    if (type.endsWith('CONNECT')) throw new Error('The message port closed before a response was received.');
    return { config: null };
  });
  h.nodes.get('#app-secret').value = config().secret; h.nodes.get('#target').value = config().url;
  await h.click('connect-form', 'submit');
  assert.equal(h.calls.filter(c => c.type.endsWith('CONNECT')).length, 1);
  assert.equal(h.nodes.get('#app-secret').value, config().secret);
  assert.match(h.nodes.get('#notice').textContent, /重新加载 OfferRich/);
  assert.equal(h.nodes.get('#connect').disabled, false);
});
test('重开页面等待已接受任务，不另起刷新；任务中断后不自动同步或切回刷新', async () => {
  let reads = 0;
  const pending = await uiHarness({}, async () => ({ config: config(),
    job: { id: 'pending_job_123', phase: ++reads === 1 ? 'running' : 'interrupted', message: '请手动核对' } }));
  assert.ok(!pending.calls.some(c => /SYNC|REFRESH/.test(c.type)));
  assert.match(pending.nodes.get('#notice').textContent, /手动核对/);
  pending.windowEvents.focus(); await pending.flush();
  assert.ok(!pending.calls.some(c => /SYNC|REFRESH/.test(c.type)));
});
test('已完成任务在原后台和重启后均按相同标识查重，不重复执行', async () => {
  const stored = {}; let calls = 0;
  const deps = { service: { state: async () => ({}) }, get: async () => structuredClone(stored),
    set: async value => Object.assign(stored, structuredClone(value)) };
  const jobs = globalThis.OfferFeishuJobs.createJobs(deps);
  const payload = { operationId: 'stable_job_1234' };
  await jobs.start('CONNECT', payload, async () => { calls++; });
  for (let i = 0; i < 8; i++) await Promise.resolve();
  await jobs.start('CONNECT', payload, () => { calls++; });
  const restarted = globalThis.OfferFeishuJobs.createJobs(deps);
  await restarted.start('CONNECT', payload, () => { calls++; });
  assert.equal(calls, 1);
});
test('并发接受不同任务时仅执行一项，接受锁不等待网络', async () => {
  let release; const network = new Promise(resolve => { release = resolve; }); const stored = {};
  const jobs = globalThis.OfferFeishuJobs.createJobs({ service: { state: async () => ({}) },
    get: async () => structuredClone(stored), set: async value => Object.assign(stored, structuredClone(value)) });
  const results = await Promise.allSettled([
    jobs.start('CONNECT', { operationId: 'parallel_job_1' }, () => network),
    jobs.start('CONNECT', { operationId: 'parallel_job_2' }, () => assert.fail('不得并发写入'))
  ]);
  assert.equal(results[0].status, 'fulfilled'); assert.equal(results[1].status, 'rejected'); release();
});


test('后台完整导入登录和飞书模块，所有消息监听均成功注册', async () => {
  const names = ['background.js', 'jev-mapping.js', 'update-log.js', 'message-protocol.js', 'login-vault.js', 'login-background.js',
    'feishu-core.js', 'feishu-vault.js', 'feishu-service.js', 'feishu-jobs.js', 'feishu-background.js', 'qr-background.js', 'qr-core.js', 'vendor/jsqr/jsQR.js'];
  const sources = Object.fromEntries(await Promise.all(names.map(async name => [name, await readFile(new URL('../' + name, import.meta.url), 'utf8')])));
  const listeners = []; const event = () => ({ addListener() {} });
  const context = vm.createContext({ URL, TextEncoder, TextDecoder, AbortController, setTimeout, clearTimeout,
    indexedDB: { open: () => ({}) },
    chrome: { runtime: { id: 'test-extension', getURL: file => 'chrome-extension://test-extension/' + file, onMessage: { addListener: fn => listeners.push(fn) }, onInstalled: event(), onStartup: event() },
      windows: { onRemoved: event() }, action: { onClicked: event() }, scripting: {}, permissions: { onRemoved: event() }, storage: { onChanged: event() } }
  });
  context.importScripts = (...files) => files.forEach(name => { assert.ok(sources[name], '未模拟导入 ' + name); vm.runInContext(sources[name], context, { filename: name }); });
  vm.runInContext(sources['background.js'], context);
  assert.equal(listeners.length, 4);
  assert.equal(typeof context.OfferFeishuJobs.createJobs, 'function');
});

test('飞书错误分类区分接口范围、表格授权、高级权限、令牌与套餐限制', () => {
  assert.match(F.apiError(99991672, 403), /接口的权限范围/);
  for (const code of [99991664, 99991665]) assert.match(F.apiError(code, 403), /访问令牌无效/);
  assert.match(F.apiError(91403, 403), /App ID.*base/);
  assert.match(F.apiError(1254302, 403), /高级权限/);
  assert.match(F.apiError(1254306, 403), /套餐权益/);
  assert.doesNotMatch(F.apiError(1254306, 403), /导入/);
});
test('API失败包含具体步骤、数字错误码及安全请求ID，不泄露响应正文和令牌', async () => {
  let calls = 0;
  const client = F.createClient({ ...config(), table: '' }, { fetcher: async (_url, options) => {
    if (++calls === 1) return auth();
    if (options.method === 'GET') return ok({ items: [], has_more: false });
    return { ok: false, status: 403, json: async () => ({ code: 1254302, msg: config().secret,
      error: { message: 'Bearer private-token', log_id: '20261015_SAFE_REQUEST_1234' } }) };
  } });
  await assert.rejects(client.setup(), error => {
    assert.match(error.message, /创建专用共享表/); assert.match(error.message, /1254302/);
    assert.match(error.message, /可管理/); assert.match(error.message, /文档协作者/);
    assert.match(error.message, /HTTP 403/); assert.match(error.message, /20261015_SAFE_REQUEST_1234/);
    assert.ok(error.message.includes(config().appId));
    assert.doesNotMatch(error.message, /private-token|not-a-real-secret/); return true;
  });
  assert.equal(calls, 3);
});
test('错误诊断不回显非法请求ID或未验证的App ID', async () => {
  const client = F.createClient({ ...config(), appId: 'secret-in-app-id' }, { fetcher: async () => ({ ok: false, status: 403,
    json: async () => ({ code: 99991672, error: { log_id: 'Bearer secret-in-log-id' } }) }) });
  await assert.rejects(client.records(), error => {
    assert.match(error.message, /获取应用令牌/); assert.match(error.message, /99991672/);
    assert.doesNotMatch(error.message, /secret-in/); return true;
  });
});


test('同为1254302，读取记录失败提示角色范围，不要求好友无条件升级管理权限', async () => {
  let calls = 0;
  const client = F.createClient(config(), { fetcher: async () => ++calls === 1 ? auth() : ({ ok: false, status: 403,
    json: async () => ({ code: 1254302 }) }) });
  await assert.rejects(client.records(), error => {
    assert.match(error.message, /读取共享记录/); assert.match(error.message, /角色/);
    assert.doesNotMatch(error.message, /设为「可管理」/); return true;
  });
});

test('新建空记录表明确total为0且无后续页时允许省略items，其他残缺列表仍拒绝', async () => {
  let data;
  const client = F.createClient(config(), { fetcher: async url => url.endsWith('/internal') ? auth() : ok(data) });
  for (const empty of [{ has_more: false, total: 0 }, { items: null, has_more: false, total: 0 }]) {
    data = empty; assert.deepEqual(await client.records(), []);
  }
  for (const partial of [{}, { has_more: false }, { has_more: false, total: 1 }, { has_more: true, total: 0 },
    { has_more: false, total: '0' }, { has_more: false, total: 0, items: {} }]) {
    data = partial; await assert.rejects(client.records(), /列表不完整.*读取共享记录/);
  }
  data = { has_more: false, total: 0 };
  await assert.rejects(client.validateTable(), /列表不完整.*检查共享字段/);
});
test('真实客户端可从缺items的空记录响应完成首次上传，残缺后续分页不能误当空表', async () => {
  let created = [], writes = 0;
  const client = F.createClient(config(), { fetcher: async (url, options) => {
    if (url.endsWith('/internal')) return auth();
    if (url.includes('/batch_create')) { writes++; created = JSON.parse(options.body).records.map((row, i) => ({ ...row, record_id: 'recnew' + i })); return ok({ records: created }); }
    if (url.includes('/fields')) return ok({ items: F.FIELDS.map(field_name => ({ field_name, type: 1 })) });
    return ok(created.length ? { items: created, has_more: false, total: created.length } : { total: 0, has_more: false });
  } });
  const stored = { offerCompanyBookmarks: [bookmark()] };
  const service = S.createService({ vault: { get: async () => config() }, get: async keys => Object.fromEntries(keys.map(k => [k, stored[k]])),
    set: async values => Object.assign(stored, values), remove: async () => {}, hasPermission: async () => true, clientFactory: () => client });
  await service.sync(); assert.equal(writes, 1); assert.equal(stored.offerFeishuCache.rows.length, 1);
  const partialClient = F.createClient(config(), { fetcher: async url => url.endsWith('/internal') ? auth()
    : ok(url.includes('page_token=') ? { total: 0, has_more: false } : { items: [record()], has_more: true, page_token: 'page2' }) });
  await assert.rejects(partialClient.records(), /列表不完整/);
});

test('21001在认证阶段分类为平台访问策略限制，不访问表格、不重试、不泄漏响应', async () => {
  let calls = 0;
  const client = F.createClient(config(), { fetcher: async url => {
    calls++; assert.ok(url.endsWith('/tenant_access_token/internal'));
    return { ok: true, status: 200, json: async () => ({ code: 21001, msg: 'private response ' + config().secret }) };
  } });
  await assert.rejects(client.setup(), error => {
    assert.equal(error.code, 'FEISHU_POLICY'); assert.match(error.message, /获取应用令牌/);
    assert.match(error.message, /访问控制策略/); assert.match(error.message, /修改表格授权.*不能解决/);
    assert.doesNotMatch(error.message, /private response|not-a-real-secret/); return true;
  });
  assert.equal(calls, 1);
});
test('访问策略拒绝后停止自动同步，手动重试仍需真实通过认证', async () => {
  const stored = { offerCompanyBookmarks: [bookmark()] }; let requests = 0;
  const service = S.createService({ vault: { get: async () => config() }, get: async keys => Object.fromEntries(keys.map(k => [k, stored[k]])),
    set: async values => Object.assign(stored, values), remove: async () => {}, hasPermission: async () => true,
    clientFactory: () => ({ validateTable: async () => { requests++; throw Object.assign(new Error('策略拒绝'), { code: 'FEISHU_POLICY' }); } }) });
  await assert.rejects(service.sync(), /策略拒绝/); assert.equal(stored.offerFeishuStatus.policy, true);
  await service.sync({ automatic: true }); assert.equal(requests, 1);
  await assert.rejects(service.sync(), /策略拒绝/); assert.equal(requests, 2);
  assert.equal(stored.offerFeishuCache, undefined);
});
test('策略限制页面打开和切回不自动请求，首次连接未保存时仍显示限制原因', async () => {
  const status = { policy: true, failed: true, message: '平台访问控制策略拒绝' };
  const h = await uiHarness({ config: config(), status });
  assert.ok(!h.calls.some(c => /SYNC|REFRESH/.test(c.type)));
  assert.match(h.nodes.get('#notice').textContent, /访问控制策略/);
  h.windowEvents.focus(); await h.flush();
  assert.ok(!h.calls.some(c => /SYNC|REFRESH/.test(c.type)));
  await h.click('sync'); assert.ok(h.calls.some(c => c.type.endsWith('SYNC')));
  const fresh = await uiHarness({ config: null, status });
  assert.match(fresh.nodes.get('#notice').textContent, /访问控制策略/);
});

test('共用应用邀请码兼容旧码，校验App ID且忽略注入的Secret和成员ID', () => {
  const data = JSON.parse(decodeURIComponent(F.invitation(config()).split(':')[1]));
  const invite = value => 'offerrich-feishu:' + encodeURIComponent(JSON.stringify(value));
  const legacy = { ...data }; delete legacy.appId;
  assert.deepEqual(F.parseTarget(invite(legacy)), { base: data.base, table: data.table, url: data.url });
  for (const appId of ['wrong', [data.appId], 12, null]) assert.throws(() => F.parseTarget(invite({ ...data, appId })), /App ID/);
  assert.deepEqual(F.parseTarget(invite({ ...data, secret: 'injected-secret', owner: 'initiator-owner' })),
    { base: data.base, table: data.table, url: data.url, appId: data.appId });
});
test('受邀页兼容旧邀请码自动填App ID；显式复制新版密文可由插件解密', async () => {
  const h = await uiHarness({ config: null });
  h.nodes.get('#member-name').value = '我的昵称';
  h.nodes.get('#app-id').value = 'cli_previous123'; h.nodes.get('#app-secret').value = 'old-entered-secret';
  h.nodes.get('#target').value = F.invitation(config()); await h.click('target', 'input');
  assert.equal(h.nodes.get('#app-id').value, config().appId);
  assert.equal(h.nodes.get('#app-secret').value, '');
  assert.equal(h.nodes.get('#member-name').value, '我的昵称');
  assert.match(h.nodes.get('#target-hint').textContent, /无需创建或添加应用/);
  h.nodes.get('#app-secret').value = config().secret; await h.click('target', 'input');
  assert.equal(h.nodes.get('#app-secret').value, config().secret, '同应用不清除已输入的Secret');
  await h.click('connect-form', 'submit');
  const payload = h.calls.find(call => call.type.endsWith('CONNECT')).payload;
  assert.equal(payload.appId, config().appId); assert.equal(payload.secret, config().secret); assert.equal(payload.name, '我的昵称');
  await h.click('invite'); await settleCrypto(h);
  const copied = h.calls.find(call => call.type === 'COPY').value;
  assert.equal((await F.decryptInvitation(copied)).appId, config().appId); assert.equal((await F.decryptInvitation(copied)).secret, config().secret);
  assert.doesNotMatch(copied, /owner/);
});
test('同一应用双端各自产生成员，重叠本地记录ID不互覆盖，改名和撤回仅影响自己', async () => {
  let records = [], seq = 0;
  function member(owner, name, bookmarks) {
    let current = null;
    const stored = { offerCompanyBookmarks: bookmarks };
    const service = S.createService({
      vault: { get: async () => structuredClone(current), save: async value => { current = structuredClone(value); }, clear: async () => { current = null; } },
      get: async keys => Object.fromEntries(keys.filter(key => key in stored).map(key => [key, structuredClone(stored[key])])),
      set: async values => Object.assign(stored, structuredClone(values)), remove: async keys => { for (const key of [keys].flat()) delete stored[key]; },
      hasPermission: async () => true, uuid: () => owner,
      clientFactory: c => ({ setup: async () => { c.table = config().table; }, validateTable: async () => {}, records: async () => structuredClone(records),
        apply: async plan => {
          records = records.filter(row => !plan.remove.includes(row.record_id));
          for (const row of plan.update) records[records.findIndex(old => old.record_id === row.record_id)] = structuredClone(row);
          records.push(...plan.create.map(row => ({ ...structuredClone(row), record_id: 'recnew' + ++seq })));
        } })
    });
    return { service, stored, join: async (newName = name) => service.connect({ ...config(), name: newName, target: F.invitation(config()) }) };
  }
  const a = member('member-a', '甲', [bookmark('same-id', '甲公司'), bookmark('both', '共同公司')]);
  const b = member('member-b', '乙', [bookmark('same-id', '乙公司'), bookmark('both', '共同公司')]);
  await a.join(); await b.join(); await a.service.sync(); await b.service.sync(); await a.service.sync();
  const ac = (await a.service.state()).config, bc = (await b.service.state()).config;
  assert.equal(ac.appId, bc.appId); assert.notEqual(ac.owner, bc.owner); assert.equal(records.length, 4);
  const comparison = F.compare(a.stored.offerCompanyBookmarks, a.stored[S.CACHE_KEY].rows, bc.owner);
  assert.deepEqual(comparison.map(row => row.kind).sort(), ['both', 'friend', 'mine']);
  await b.join('甲'); await b.service.sync();
  assert.equal((await b.service.state()).config.owner, bc.owner, '昵称改为同名也保留身份');
  assert.equal(records.length, 4); assert.ok(records.every(row => row.fields['成员'] === '甲'));
  await b.service.withdraw(); assert.equal(records.length, 2);
  assert.ok(records.every(row => row.fields['成员标识'] === ac.owner));
});
test('已连接成员换为共用应用后保留同表身份，不把旧Secret或邀请码App ID覆盖到新凭证', async () => {
  const h = serviceHarness();
  await h.service.connect({ appId: 'cli_shared123', secret: 'shared-new-secret', name: '新昵称', target: F.invitation(config()) });
  assert.equal(h.config().owner, config().owner); assert.equal(h.config().appId, 'cli_shared123'); assert.equal(h.config().secret, 'shared-new-secret');
  await h.service.sync();
  assert.equal(h.applied[0].create.length, 0); assert.equal(h.applied[0].update.length, 1);
  await h.service.connect({ appId: 'cli_shared123', name: '新昵称', target: F.invitation({ ...config(), table: 'tblother123' }) });
  assert.equal(h.config().owner, 'new-owner', '换共享表不继承另一张表的身份');
});

test('旧v2解析只采纳位置与凭证白名单；普通地址解析始终不带Secret', () => {
  const value = 'offerrich-feishu:' + encodeURIComponent(JSON.stringify({ ...config(), v: 2, privateField: 'private-field', token: 'token-value' }));
  assert.deepEqual(Object.keys(F.parseConnection(value)).sort(), ['appId', 'base', 'secret', 'table', 'url']);
  assert.equal(F.parseConnection(value).secret, config().secret);
  assert.doesNotMatch(JSON.stringify(F.parseTarget(value)), /secret|not-a-real|owner|private-field|token-value/);
  assert.equal(F.parseConnection(F.invitation(config())).secret, undefined);
  assert.equal(F.parseConnection(config().url).secret, undefined);
});
test('含密钥的连接配置校验完整字段与长度，拒绝缺失/非法值且错误不回显密钥', () => {
  const data = JSON.parse(decodeURIComponent(legacyInvitation(config()).split(':')[1]));
  for (const change of [{ secret: null }, { secret: ['sensitive-value'] }, { secret: 'short' }, { secret: 'a'.repeat(513) },
    { appId: undefined }, { url: legacyInvitation(config()) }]) {
    const value = 'offerrich-feishu:' + encodeURIComponent(JSON.stringify({ ...data, ...change }));
    for (const parse of [F.parseTarget, F.parseConnection]) assert.throws(() => parse(value), error => !error.message.includes(config().secret));
  }
  assert.throws(() => F.parseConnection('x'.repeat(8193)), /过长/);
});
test('只有专用复制调用返回可解密密文，普通状态/缓存无Secret，复制不写任务或存储、不调用网络', async () => {
  const h = serviceHarness(), before = structuredClone(h.stored);
  const result = await h.service.invite();
  assert.equal((await F.decryptInvitation(result.invitation)).secret, config().secret);
  assert.deepEqual(h.stored, before); assert.equal(h.applied.length, 0);
  assert.doesNotMatch(JSON.stringify(await h.service.state()), /not-a-real/);
  await h.service.forget(); await assert.rejects(h.service.invite(), /先连接/);
});
test('完整配置粘贴后密钥移入密码框、位置文本去密钥，只填本人昵称可连接；复制失败不明文回显', async () => {
  const h = await uiHarness({ config: null });
  assert.equal(h.calls.filter(call => call.type.endsWith('INVITE')).length, 0, '页面打开不自动读取含密钥配置');
  h.nodes.get('#member-name').value = '受邀成员';
  h.nodes.get('#target').value = legacyInvitation(config()); await h.click('target', 'input');
  assert.equal(h.nodes.get('#app-id').value, config().appId); assert.equal(h.nodes.get('#app-secret').value, config().secret);
  assert.doesNotMatch(h.nodes.get('#target').value, /not-a-real|secret/);
  assert.match(h.nodes.get('#target-hint').textContent, /填写自己的昵称即可连接/);
  await h.click('connect-form', 'submit');
  const payload = h.calls.find(call => call.type.endsWith('CONNECT')).payload;
  assert.equal(payload.secret, config().secret); assert.equal(payload.name, '受邀成员');
  assert.doesNotMatch(payload.target, /not-a-real|secret/);
  assert.equal(h.nodes.get('#app-secret').value, '');
  h.setClipboardFailure(true); await h.click('invite'); await settleCrypto(h);
  assert.equal(h.calls.filter(call => call.type.endsWith('INVITE')).length, 1);
  assert.match(h.nodes.get('#notice').textContent, /未复制/);
  assert.doesNotMatch(h.nodes.get('#notice').textContent, /not-a-real/);
  assert.equal(h.nodes.get('#notice').children.length, 0);
});


test('v3默认复制密文且每次随机IV；插件无密码解密，白名单不含成员身份与令牌', async () => {
  const c = { ...config(), secret: '测试 Secret with unicode 🔒', privateField: 'private-field', token: 'private-token' };
  const first = await F.connectionInvitation(c), second = await F.connectionInvitation(c);
  assert.notEqual(first, second);
  assert.ok(F.isEncryptedInvitation(first));
  assert.doesNotMatch(first, /测试 Secret with unicode|cli_abcdef123|baseabcdef123|owner-123456|private-field|private-token/);
  const envelope = JSON.parse(first.slice(first.indexOf(':') + 1));
  assert.deepEqual(Object.keys(envelope).sort(), ['data', 'iv', 'v']);
  assert.equal(envelope.v, 3);
  assert.equal(Buffer.from(envelope.iv, 'base64').length, 12);
  const decoded = await F.decryptInvitation('  ' + first + '\n');
  assert.deepEqual(decoded, { base: c.base, table: c.table, url: c.url, appId: c.appId, secret: c.secret });
  assert.throws(() => F.parseConnection(first), '普通同步解析器不解密或接纳密文');
  assert.equal(F.parseConnection(legacyInvitation(config())).secret, config().secret);
});

test('密文被篡改或格式/版本/长度异常时拒绝且不回显内容', async () => {
  const value = await F.connectionInvitation(config()), prefix = value.slice(0, value.indexOf(':') + 1);
  const data = JSON.parse(value.slice(prefix.length));
  for (const field of ['iv', 'data']) {
    const bytes = Buffer.from(data[field], 'base64'); bytes[0] ^= 1;
    await assert.rejects(F.decryptInvitation(prefix + JSON.stringify({ ...data, [field]: bytes.toString('base64') })), /解密失败/);
  }
  for (const altered of [null, [], { ...data, v: 4 }, { ...data, extra: 'private-value' }, { ...data, iv: 'AA==' },
    { ...data, data: '!!!' }, { ...data, data: 'AAAA' }, { ...data, data: null }]) {
    await assert.rejects(F.decryptInvitation(prefix + JSON.stringify(altered)), /格式无效或版本不支持/);
  }
  for (const invalid of ['', 'https://example.com', prefix + 'not-json', prefix + 'a'.repeat(16384)]) {
    await assert.rejects(F.decryptInvitation(invalid), error => !error.message.includes(config().secret) && /格式无效/.test(error.message));
  }
});

test('粘贴密文自动解密到遮罩框，转为无密钥位置码，保留昵称并可连接', async () => {
  const h = await uiHarness({ config: null });
  h.nodes.get('#member-name').value = '受邀成员';
  h.nodes.get('#target').value = await F.connectionInvitation(config());
  await h.click('target', 'input'); await settleCrypto(h);
  assert.equal(h.nodes.get('#app-id').value, config().appId);
  assert.equal(h.nodes.get('#app-secret').value, config().secret);
  assert.equal(h.nodes.get('#member-name').value, '受邀成员');
  assert.equal(F.parseConnection(h.nodes.get('#target').value).secret, undefined);
  assert.match(h.nodes.get('#target-hint').textContent, /已自动解密/);
  assert.ok(!h.calls.some(c => c.type === 'PERMISSION' || c.type.endsWith('CONNECT')));
  await h.click('connect-form', 'submit');
  assert.equal(h.calls.find(c => c.type.endsWith('CONNECT')).payload.secret, config().secret);
});

test('解密期间更改输入不应用旧结果；失败及连接未解密配置不触发授权或写入', async () => {
  const ciphertext = await F.connectionInvitation(config());
  const decoded = await F.decryptInvitation(ciphertext);
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  const h = await uiHarness({ config: null }, undefined, { ...F, decryptInvitation: source => source === ciphertext ? pending : F.decryptInvitation(source) });
  h.nodes.get('#target').value = ciphertext;
  // Dispatch both edits synchronously before the asynchronous crypto reply.
  h.nodes.get('#target').events.input();
  h.nodes.get('#target').value = 'https://other.feishu.cn/base/baseother123';
  h.nodes.get('#target').events.input();
  release(decoded); await h.flush();
  assert.equal(h.nodes.get('#app-secret').value, '');
  assert.match(h.nodes.get('#target').value, /baseother123/);
  h.nodes.get('#target').value = 'offerrich-feishu-encrypted:broken';
  await h.click('target', 'input'); await settleCrypto(h);
  assert.equal(h.nodes.get('#app-secret').value, '');
  assert.match(h.nodes.get('#target-hint').textContent, /无法解密/);
  assert.equal(h.nodes.get('#target-open').hidden, true);
  await h.click('connect-form', 'submit');
  assert.ok(!h.calls.some(c => c.type === 'PERMISSION' || c.type.endsWith('CONNECT')));
});


test('后台仍返回旧明文时拒绝复制，提示重载，不回显Secret', async () => {
  const h = await uiHarness({ config: null }, type => type.endsWith('INVITE') ? { invitation: legacyInvitation(config()) } : { config: null });
  await h.click('invite');
  assert.ok(!h.calls.some(c => c.type === 'COPY'));
  assert.match(h.nodes.get('#notice').textContent, /未返回加密配置/);
  assert.doesNotMatch(h.nodes.get('#notice').textContent, /not-a-real/);
});
