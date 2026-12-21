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
test('共享三类清单按加入时间倒序，同公司取最新加入记录，编辑旧记录不置顶', () => {
  const local = [
    { ...bookmark('old', '阿里'), createdAt: 10, updatedAt: 9000 },
    { ...bookmark('new', '字节'), createdAt: 30 },
    { ...bookmark('same-old', '共同甲'), createdAt: 5 },
    { ...bookmark('same-new', '共同甲'), createdAt: 60 },
    { ...bookmark('same-b', '共同乙'), createdAt: 20 },
    { ...bookmark('collected', '仅收藏', 'collected'), createdAt: 100 }
  ];
  const remote = [
    { owner: 'friend', company: '百度', createdAt: 15, updatedAt: 9000 },
    { owner: 'friend', company: '网易', createdAt: 40 },
    { owner: 'friend', company: '共同甲', createdAt: 25 },
    { owner: 'friend', company: '共同乙', createdAt: 50 },
    { owner: 'friend', company: ' 网易 ', createdAt: 70 },
    { owner: 'someone-else', company: '无关成员', createdAt: 1000 }
  ];
  const before = structuredClone({ local, remote });
  const result = F.compare(local, remote, 'friend');
  for (const [kind, expected] of Object.entries({ mine: ['字节', '阿里'], friend: [' 网易 ', '百度'], both: ['共同甲', '共同乙'] })) {
    assert.deepEqual(result.filter(row => row.kind === kind).map(row => row.company), expected);
  }
  assert.equal(F.compare(local, remote, 'friend', { includeCollected: true })[0].company, '仅收藏');
  assert.deepEqual({ local, remote }, before);
});
test('旧缓存回退更新时间，无效时间排末尾，同时间按公司名称稳定排序', () => {
  const remote = [
    { owner: 'friend', company: '旧缓存', updatedAt: 30 },
    { owner: 'friend', company: 'B', createdAt: 10 },
    { owner: 'friend', company: 'A', createdAt: 10 },
    ...[NaN, Infinity, -1, '100', 8640000000000001].map((createdAt, i) => ({ owner: 'friend', company: `无效${i}`, createdAt }))
  ];
  assert.deepEqual(F.compare([], remote, 'friend').slice(0, 3).map(row => row.company), ['旧缓存', 'A', 'B']);
  assert.ok(F.compare([], remote, 'friend').slice(3).every(row => row.createdAt === 0));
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
  assert.ok(calls.slice(1).every(({ url }) => new URL(url).searchParams.get('automatic_fields') === 'true'));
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
test('共享表创建时间经远端解析与缓存状态保留，不暴露系统人员信息', async () => {
  const remote = { ...record(), created_time: 123, created_by: { name: '不应返回的创建者' } };
  const row = F.remoteRow(remote);
  assert.equal(row.createdAt, 123);
  assert.equal(F.remoteRow({ ...remote, created_time: Infinity }).createdAt, 0);
  const h = serviceHarness();
  h.stored[S.CACHE_KEY] = { base: config().base, table: config().table, at: 1, rows: [row] };
  const snapshot = await h.service.state();
  assert.equal(snapshot.cache.rows[0].createdAt, 123);
  assert.doesNotMatch(JSON.stringify(snapshot.cache), /created_by|不应返回的创建者/);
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
    OfferFeishuJobs: { createJobs: () => ({ state: async () => ({}), start: (_type, _payload, action) => action() }) },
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
  dataset = {};
  constructor(tag = 'div') { this.tag = tag; this.value = ''; this.checked = false; this.children = []; this.events = {}; this.disabled = false; this.hidden = false; this.classes = new Set(); this.classList = { toggle: (name, on) => on ? this.classes.add(name) : this.classes.delete(name) }; }
  addEventListener(type, callback) { this.events[type] = callback; }
  append(node) { this.children.push(node); node.parentElement = this; }
  replaceChildren(...nodes) { this.children = []; for (const node of nodes) this.append(node); if (this.tag === 'select') this.value = ''; }
  get offsetHeight() { return this.tag === 'a' ? 48 : 0; }
  get offsetTop() { return (this.parentElement?.children.indexOf(this) || 0) * this.offsetHeight; }
  contains(node) { return node === this || this.children.some(child => child.contains(node)); }
  focus() { this.focused = true; if (this.ownerDocument) this.ownerDocument.activeElement = this; } select() {} reset() {}
  scrollIntoView() {}
  setAttribute(key, value) { this[key] = value; }
  showModal() { this.open = true; }
  close() { this.open = false; this.events.close?.({ target: this }); }
  removeAttribute(name) { delete this[name]; }
  querySelector(selector) { return selector === 'img' ? this.image : selector === 'h3' ? this : null; }
}
async function uiHarness(initial, respond, feishu = F, intercept) {
  const html = await readFile(new URL('../feishu.html', import.meta.url), 'utf8');
  const source = await readFile(new URL('../feishu-ui.js', import.meta.url), 'utf8');
  const nodes = new Map();
  for (const match of html.matchAll(/<(\w+)[^>]*\bid="([^"]+)"/g)) nodes.set('#' + match[2], new Element(match[1]));
  const compact = { matches: false, addEventListener(type, listener) { this[type] = listener; } };
  for (const kind of ['friend','mine','both']) nodes.get('#' + kind + '-column').append(nodes.get('#' + kind + '-list'));
  nodes.get('#setup').open = true;
  const formButtons = new Set([...html.slice(html.indexOf('<form'), html.indexOf('</form>')).matchAll(/<button\b[^>]*\bid="([^"]+)"/g)].map(match => '#' + match[1]));
  const shots = [...html.matchAll(/<button\b[^>]*\bdata-shot-preview[^>]*>(<img[^>]+>)<\/button>/g)].map(match => {
    const node = new Element('button'); node.image = new Element('img');
    node.image.src = match[1].match(/src="([^"]+)"/)[1]; node.image.alt = match[1].match(/alt="([^"]*)"/)[1];
    return node;
  });
  const body = new Element('body');
  const originalAppend = Element.prototype.append;
  nodes.get('#friend').append = function(node) { originalAppend.call(this, node); if (!this.value) this.value = node.value; };
  const calls = [], storageListeners = [], windowEvents = {};
  let current = structuredClone(initial), failure = '', permission = true, clipboardFailure = false, confirmation = true;
  const confirmations = [];
  const local = [bookmark()];
  let paste = '';
  const checks = F.createChecks({ inspect: async input => ({ name: '好友投递清单', exists: Boolean(F.parseTarget(input.target).table) }) });
  const sender = { documentId: 'test-sharing-page', frameId: 0 };
  const context = vm.createContext({
    crypto,
    OfferFeishu: feishu, OfferCompanyBookmarks: { STORAGE_KEY: 'offerCompanyBookmarks', normalizeBookmark: value => value,
      STAGE_OPTIONS: F.STAGES.map(value => ({ value, label: value })) },
    OfferMessages: { request: async (_source, type, payload) => {
      calls.push({ type, payload });
      if (type === 'OFFER_FEISHU_CHECK' || type === 'OFFER_FEISHU_CHECK_STATUS') {
        const task = type.endsWith('CHECK') ? checks.start(payload, sender) : checks.status(payload, sender);
        return intercept ? intercept(type, task, payload) : task;
      }
      if (respond) return respond(type, payload, current);
      if (type.endsWith('INVITE')) return { invitation: await F.connectionInvitation(config()) };
      if (type.endsWith('CONNECT')) {
        if (failure === 'CONNECT') throw new Error('权限不足，请发布应用');
        current = { ...current, config: { ...config(), name: payload.name } };
      }
      if ((type.endsWith('SYNC') || type.endsWith('REFRESH')) && failure === 'SYNC') throw new Error('模拟刷新失败');
      if (type.endsWith('SYNC') && current.config && !current.cache) current.cache = comparisonState([]).cache;
      return structuredClone(current);
    } },
    chrome: { runtime: {}, permissions: { async request() { calls.push({ type: 'PERMISSION' }); return permission; } },
      storage: { local: { get(_key, callback) { callback({ offerCompanyBookmarks: local }); } }, onChanged: { addListener(callback) { storageListeners.push(callback); } } } },
    document: { body, getElementById: id => nodes.get('#' + id), querySelector: key => nodes.get(key), querySelectorAll: selector => selector === '[data-shot-preview]' ? shots
      : [...nodes.entries()].filter(([id, node]) => node.tag === 'button' && (formButtons.has(id) || selector.split(', ').includes(id))).map(([, node]) => node),
      createElement: tag => Object.assign(new Element(tag), { ownerDocument: context.document }) },
    navigator: { clipboard: { readText: async () => { if (clipboardFailure) throw new Error('denied'); return paste; }, writeText: async value => { if (clipboardFailure) throw new Error('clipboard denied'); calls.push({ type: 'COPY', value }); } } }, window: { matchMedia: () => compact, addEventListener(type, callback) { windowEvents[type] = callback; } },
    confirm: text => { confirmations.push(text); return confirmation; }, setTimeout: fn => setImmediate(fn), clearTimeout
  });
  for (const node of nodes.values()) node.ownerDocument = context.document;
  for (const file of ['feishu-check.js', 'feishu-share-setup.js', 'feishu-comparison.js']) {
    vm.runInContext(await readFile(new URL('../' + file, import.meta.url), 'utf8'), context);
  }
  vm.runInContext(source, context);
  const flush = async () => { for (let i = 0; i < 6; i++) await new Promise(resolve => setImmediate(resolve)); };
  await flush();
  return { nodes, shots, body, calls, local, setPaste: value => { paste = value; }, flush, fail: value => { failure = value; }, setClipboardFailure: value => { clipboardFailure = value; }, setPermission: value => { permission = value; },
    async click(id, type = 'click') { nodes.get('#' + id).events[type]({ preventDefault() {} }); await flush(); },
    resize(narrow) { compact.matches = narrow; compact.change(); },
    storageListeners, windowEvents, confirmations, setConfirmation: value => { confirmation = value; }, setState: value => { current = value; } };
}
test('11张操作示意图在同页弹窗预览，关闭按钮和Esc清理图片并恢复入口焦点', async () => {
  const h = await uiHarness({ config: null });
  const dialog = h.nodes.get('#image-preview'), image = h.nodes.get('#image-preview-image');
  assert.equal(h.shots.length, 11);
  for (const shot of h.shots) {
    shot.events.click();
    assert.equal(dialog.open, true); assert.ok(h.body.classes.has('image-preview-open'));
    assert.equal(image.src, shot.image.src); assert.match(image.src, /^assets\/feishu-guide\/[^?]+\.svg$/);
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
  assert.equal(h.nodes.get('#guide-roles').hidden, false);
  assert.equal(h.nodes.get('#share-intro').hidden, false);
  await h.click('start-guest');
  h.nodes.get('#target').value = F.invitation(config());
  await h.click('target', 'input');
  assert.equal(h.nodes.get('#target-open').hidden, false);
  assert.equal(h.nodes.get('#target-open').href, config().url + '?table=' + config().table);
  h.nodes.get('#target').value = 'https://evil.test'; await h.click('target', 'input');
  assert.equal(h.nodes.get('#target-open').hidden, true);
});
test('连接授权在用户手势发起；失败保留输入并恢复按钮，拒绝授权不连接', async () => {
  const h = await uiHarness({ config: null });
  await h.click('start-quick');
  h.nodes.get('#member-name').value = '小明'; h.nodes.get('#app-id').value = config().appId;
  h.nodes.get('#app-secret').value = config().secret; h.nodes.get('#target').value = config().url;
  h.fail('CONNECT'); h.calls.length = 0;
  await h.click('connect-form', 'submit');
  assert.equal(h.calls[0].type, 'PERMISSION');
  await h.click('connect');
  assert.equal(h.nodes.get('#app-secret').value, config().secret);
  assert.equal(h.nodes.get('#connect').disabled, false);
  assert.match(h.nodes.get('#notice').textContent, /权限不足/);
  assert.equal(h.nodes.get('#notice').dataset.tone, 'error');
  h.setPermission(false); h.calls.length = 0;
  await h.click('connect-form', 'submit');
  assert.match(h.nodes.get('#guide-feedback').textContent, /允许访问飞书/);
  assert.ok(!h.calls.some(call => call.type.endsWith('CONNECT')));
});
test('已连接页从缓存比较，刷新失败保留结果，远端名称按文本渲染', async () => {
  const shared = F.remoteRow(record(bookmark('f1', '<img src=x onerror=alert(1)>'), { ...config(), owner: 'friend' }));
  const h = await uiHarness({ config: config(), cache: { base: config().base, table: config().table, at: 1, rows: [shared] }, status: { message: '同步完成' } });
  assert.equal(h.nodes.get('#friend-count').textContent, '1');
  assert.equal(h.nodes.get('#friend-list').children[0].children[0].textContent, shared.company);
  h.fail('SYNC'); await h.click('sync');
  assert.equal(h.nodes.get('#friend-count').textContent, '1'); assert.match(h.nodes.get('#notice').textContent, /刷新失败/);
  await h.click('open-invite'); await h.click('invite'); await settleCrypto(h); const invite = h.calls.find(call => call.type === 'COPY').value;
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
test('共享清单各栏公司条目均为新标签招聘搜索链接，关键词安全编码', async () => {
  const remote = ['远方&子公司', '腾讯'].map((name, i) => F.remoteRow(record(bookmark('f' + i, name), { ...config(), owner: 'friend' })));
  const h = await uiHarness({ config: config(), cache: { base: config().base, table: config().table, at: 1, rows: remote } });
  for (const [list, expected] of [['friend', '远方&子公司'], ['both', '腾讯']]) {
    const link = h.nodes.get('#' + list + '-list').children[0];
    assert.equal(link.tag, 'a'); assert.equal(link.children[0].textContent, expected);
    assert.equal(link.href, 'https://www.bing.com/search?q=' + encodeURIComponent(expected + ' 招聘'));
    assert.equal(link.target, '_blank'); assert.equal(link.rel, 'noopener noreferrer');
  }
  const other = await uiHarness({ config: config(), cache: { base: config().base, table: config().table, at: 1, rows: [remote[0]] } });
  const mine = other.nodes.get('#mine-list').children[0];
  assert.equal(mine.tag, 'a'); assert.equal(mine.href, 'https://www.bing.com/search?q=' + encodeURIComponent('腾讯 招聘'));
});
test('共享页渲染和搜索保留时间倒序，刷新失败仍按缓存加入时间展示', async () => {
  const rows = [
    { owner: 'friend', company: '阿里岗位', createdAt: 10, updatedAt: 9999 },
    { owner: 'friend', company: '字节岗位', createdAt: 30 },
    { owner: 'friend', company: '百度岗位', createdAt: 20 }
  ];
  const h = await uiHarness({ config: config(), cache: { base: config().base, table: config().table, at: 1, rows } });
  const titles = () => Array.from(h.nodes.get('#friend-list').children, node => node.children[0].textContent);
  assert.deepEqual(titles(), ['字节岗位', '百度岗位', '阿里岗位']);
  h.nodes.get('#search').value = '岗位'; await h.click('search', 'input');
  assert.deepEqual(titles(), ['字节岗位', '百度岗位', '阿里岗位']);
  h.fail('SYNC'); await h.click('sync');
  assert.deepEqual(titles(), ['字节岗位', '百度岗位', '阿里岗位']);
});
test('共享页没有暂停入口，旧暂停配置打开即同步，撤回后退出且失败可重试', async () => {
  let withdrawn = false;
  const h = await uiHarness({}, async type => {
    if (type.endsWith('WITHDRAW')) withdrawn = true;
    return { config: withdrawn ? null : { ...config(), enabled: false }, status: { message: withdrawn ? '已退出共享' : '同步完成' } };
  });
  assert.equal(h.nodes.has('#pause'), false);
  assert.ok(h.calls.some(call => call.type.endsWith('SYNC')));
  assert.match(h.nodes.get('#sharing-state').textContent, /自动共享.*不共享仅收藏/);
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
test('中断恢复写入与新任务接受串行，不覆盖手动重试的任务', async () => {
  const stored = { offerFeishuJob: { id: 'old_job_1234', phase: 'running' } };
  let releaseRecovery, releaseNetwork;
  const recovery = new Promise(resolve => { releaseRecovery = resolve; });
  const network = new Promise(resolve => { releaseNetwork = resolve; });
  const jobs = globalThis.OfferFeishuJobs.createJobs({ service: { state: async () => ({}) },
    get: async () => structuredClone(stored), set: async values => {
      if (values.offerFeishuJob.phase === 'interrupted') await recovery;
      Object.assign(stored, structuredClone(values));
    } });
  const reading = jobs.state();
  const starting = jobs.start('SYNC', { operationId: 'retry_job_1234' }, () => network);
  releaseRecovery(); await reading; await starting;
  assert.equal(stored.offerFeishuJob.id, 'retry_job_1234');
  assert.equal(stored.offerFeishuJob.phase, 'running');
  releaseNetwork();
});
test('共享服务只在实际执行期间保活，排队不重复保活，成功失败均释放', async () => {
  let release, starts = 0, stops = 0, active = 0;
  const network = new Promise(resolve => { release = resolve; });
  const service = S.createService({ vault: { get: async () => config(), clear: async () => { throw new Error('clear failed'); } },
    get: async () => ({}), set: async () => {}, remove: async () => {}, hasPermission: async () => true,
    clientFactory: () => ({ validateTable: () => network, records: async () => [], apply: async () => {} }),
    keepAlive: () => { starts++; active++; assert.equal(active, 1); return () => { stops++; active--; }; } });
  const syncing = service.sync({ automatic: true });
  const forgetting = assert.rejects(service.forget(), /clear failed/);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(starts, 1); assert.equal(stops, 0);
  release(); await syncing; await forgetting;
  assert.equal(starts, 2); assert.equal(stops, 2); assert.equal(active, 0);
});
test('后台保活独立于共享页，20秒调用本机API，完成或上限到期停止', async () => {
  const source = await readFile(new URL('../feishu-background.js', import.meta.url), 'utf8');
  const intervals = new Map(), timeouts = new Map(); let options, next = 0, pulses = 0;
  const event = { addListener() {} };
  const context = vm.createContext({
    setInterval: (fn, ms) => { const id = ++next; intervals.set(id, { fn, ms }); return id; },
    clearInterval: id => intervals.delete(id),
    setTimeout: (fn, ms) => { const id = ++next; timeouts.set(id, { fn, ms }); return id; },
    clearTimeout: id => timeouts.delete(id),
    OfferFeishu: F, OfferFeishuVault: { createVault() {} },
    OfferFeishuService: { createService: value => { options = value; return {}; } },
    OfferFeishuJobs: { createJobs: () => ({}) }, OfferMessages: { listen() {} },
    chrome: { runtime: { getPlatformInfo: done => { pulses++; done({}); } },
      storage: { onChanged: event }, permissions: { onRemoved: event } }
  });
  vm.runInContext(source, context);
  assert.equal(intervals.size, 0, '空闲后台不得常驻保活');
  const stop = options.keepAlive(); assert.equal(pulses, 1);
  const pulse = [...intervals.values()][0]; assert.equal(pulse.ms, 20000);
  pulse.fn(); assert.equal(pulses, 2);
  stop(); assert.equal(intervals.size, 0); assert.equal(timeouts.size, 0);
  options.keepAlive();
  const ceiling = [...timeouts.values()][0]; assert.equal(ceiling.ms, 180000);
  ceiling.fn(); assert.equal(intervals.size, 0); assert.equal(timeouts.size, 0);
});
test('后台启动或本地变更遇到未完成旧任务时先标记中断，不自动访问飞书', async () => {
  const source = await readFile(new URL('../feishu-background.js', import.meta.url), 'utf8');
  for (const phase of ['running', 'interrupted']) {
    const stored = { offerFeishuJob: { id: 'previous_job_1234', phase } };
    let startup, changed, timer, handlers, syncs = 0;
    const service = { state: async () => ({}), sync: async () => { syncs++; } };
    const context = vm.createContext({ setTimeout: fn => { timer = fn; }, clearTimeout() {},
      OfferFeishu: F, OfferFeishuVault: { createVault() {} }, OfferFeishuJobs: globalThis.OfferFeishuJobs,
      OfferFeishuService: { createService: () => service }, OfferMessages: { listen: value => { handlers = value; } },
      chrome: { runtime: { id: 'extension-id', getURL: file => 'chrome-extension://extension-id/' + file,
        onStartup: { addListener: fn => { startup = fn; } } },
        storage: { local: { get: (_keys, done) => done(structuredClone(stored)),
          set: (values, done) => { Object.assign(stored, structuredClone(values)); done(); } },
          onChanged: { addListener: fn => { changed = fn; } } }, permissions: { onRemoved: { addListener() {} } } }
    });
    vm.runInContext(source, context);
    startup(); timer(); await new Promise(resolve => setImmediate(resolve));
    changed({ offerCompanyBookmarks: {} }, 'local'); timer(); await new Promise(resolve => setImmediate(resolve));
    assert.equal(stored.offerFeishuJob.phase, 'interrupted'); assert.equal(syncs, 0);
    await handlers.OFFER_FEISHU_SYNC({ operationId: 'manual_retry_1234' },
      { id: 'extension-id', url: 'chrome-extension://extension-id/feishu.html' });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(syncs, 1, '显式手动重试仍可执行');
    assert.equal(stored.offerFeishuJob.phase, 'done');
  }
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
  await h.click('start-quick');
  h.nodes.get('#member-name').value = '小明'; h.nodes.get('#app-id').value = config().appId;
  h.nodes.get('#app-secret').value = config().secret; h.nodes.get('#target').value = config().url;
  await h.click('connect-form', 'submit');
  await h.click('connect');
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
  await h.click('start-quick');
  h.nodes.get('#member-name').value = '小明'; h.nodes.get('#app-id').value = config().appId;
  h.nodes.get('#app-secret').value = config().secret; h.nodes.get('#target').value = config().url;
  await h.click('connect-form', 'submit');
  await h.click('connect');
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
  assert.match(pending.nodes.get('#notice').textContent, /后台现已恢复/);
  assert.equal(pending.nodes.get('#member-name').value, config().name, '等待期间中断仍须恢复连接表单');
  pending.windowEvents.focus(); await pending.flush();
  assert.ok(!pending.calls.some(c => /SYNC|REFRESH/.test(c.type)));
});
test('已持久化的旧中断文案迁移一次，不重放任务，也不再要求反复重载', async () => {
  const oldMessage = '插件后台在操作期间中断，请重新加载 OfferRich 并重新打开岗位共享页，再手动重试。';
  const stored = { offerFeishuJob: { id: 'legacy_job_1234', type: 'SYNC', phase: 'interrupted', message: oldMessage },
    offerFeishuStatus: { busy: false, failed: true, message: oldMessage } };
  let writes = 0;
  const jobs = globalThis.OfferFeishuJobs.createJobs({ service: { state: async () => ({ status: structuredClone(stored.offerFeishuStatus) }) },
    get: async () => structuredClone(stored), set: async values => { writes++; Object.assign(stored, structuredClone(values)); } });
  const snapshot = await jobs.state();
  assert.match(snapshot.job.message, /后台现已恢复/); assert.doesNotMatch(snapshot.job.message, /重新加载/);
  assert.equal(stored.offerFeishuStatus.message, snapshot.job.message);
  assert.equal(snapshot.job.id, 'legacy_job_1234'); assert.equal(snapshot.job.phase, 'interrupted');
  await jobs.state(); assert.equal(writes, 1);
});
test('打开页面的旧中断显示恢复说明与同步入口，点击后完成核对并收起入口', async () => {
  let snapshot = { config: config(), job: { id: 'legacy_job_1234', type: 'SYNC', phase: 'interrupted', message: '请重新加载 OfferRich' } };
  const h = await uiHarness(snapshot, async (type, payload) => {
    if (type.endsWith('SYNC')) {
      snapshot = { config: config(), job: { id: payload.operationId, type: 'SYNC', phase: 'done' }, status: { message: '同步完成。' } };
      return { accepted: true, operationId: payload.operationId };
    }
    return structuredClone(snapshot);
  });
  assert.equal(h.calls.filter(c => /SYNC|REFRESH|CONNECT/.test(c.type)).length, 0);
  assert.equal(h.nodes.get('#job-recovery').hidden, false);
  assert.equal(h.nodes.get('#retry-job').textContent, '重新核对并同步');
  assert.match(h.nodes.get('#notice').textContent, /后台现已恢复/);
  assert.doesNotMatch(h.nodes.get('#notice').textContent, /重新加载/);
  assert.equal(h.nodes.get('#notice').classes.has('error'), false);
  assert.equal(h.nodes.get('#notice').dataset.tone, 'warning');
  await h.click('retry-job');
  assert.equal(h.calls.filter(c => c.type.endsWith('SYNC')).length, 1);
  assert.equal(h.nodes.get('#job-recovery').hidden, true);
  assert.equal(h.nodes.get('#notice').textContent, '同步完成。');
});
test('首次连接中断尚未保存配置时，恢复入口只展开表单，不重发连接或请求权限', async () => {
  for (const savedConfig of [null, { ...config(), disconnecting: true }]) {
    const h = await uiHarness({ config: savedConfig, job: { id: 'connect_job_1234', type: 'CONNECT', phase: 'interrupted' } });
    h.nodes.get('#member-name').value = '保留的昵称'; h.nodes.get('#app-secret').value = 'draft-secret';
    assert.equal(h.nodes.get('#retry-job').textContent, '继续连接');
    await h.click('retry-job');
    assert.equal(h.nodes.get('#setup').open, true); assert.equal(h.nodes.get(savedConfig ? '#guide-base' : '#guide-roles').focused, true);
    assert.equal(h.nodes.get('#member-name').value, '保留的昵称'); assert.equal(h.nodes.get('#app-secret').value, 'draft-secret');
    assert.ok(!h.calls.some(c => /SYNC|REFRESH|CONNECT|WITHDRAW|PERMISSION/.test(c.type)));
  }
});
test('撤回和清除任务的恢复入口沿用对应确认与操作，不误触同步上传', async () => {
  for (const type of ['WITHDRAW', 'FORGET']) {
    let snapshot = { config: { ...config(), disconnecting: type === 'WITHDRAW' },
      job: { id: 'exit_job_1234', type, phase: 'interrupted' } };
    const h = await uiHarness(snapshot, async (requestType, payload) => {
      if (requestType.endsWith(type)) {
        snapshot = { config: null, job: { id: payload.operationId, type, phase: 'done' }, status: { message: '已完成退出' } };
        return { accepted: true, operationId: payload.operationId };
      }
      return structuredClone(snapshot);
    });
    assert.match(h.nodes.get('#retry-job').textContent, type === 'WITHDRAW' ? /撤回/ : /清除/);
    h.setConfirmation(false); await h.click('retry-job');
    assert.equal(h.confirmations.length, 1); assert.ok(!h.calls.some(c => c.type.endsWith(type)));
    h.setConfirmation(true);
    await h.click('retry-job');
    assert.equal(h.calls.filter(c => c.type.endsWith(type)).length, 1);
    assert.ok(!h.calls.some(c => /SYNC|REFRESH/.test(c.type))); assert.equal(h.nodes.get('#job-recovery').hidden, true);
  }
});
test('其他页面开始或完成任务时通过存储事件收起旧恢复入口', async () => {
  const h = await uiHarness({ config: config(), job: { id: 'old_job_1234', type: 'SYNC', phase: 'interrupted' } });
  assert.equal(h.nodes.get('#job-recovery').hidden, false);
  h.storageListeners[0]({ offerFeishuStatus: { newValue: { failed: true, message: '请重新加载 OfferRich' } } }, 'local');
  assert.match(h.nodes.get('#notice').textContent, /后台现已恢复/);
  assert.doesNotMatch(h.nodes.get('#notice').textContent, /重新加载/);
  h.storageListeners[0]({ offerFeishuJob: { newValue: { id: 'new_job_1234', type: 'SYNC', phase: 'running' } } }, 'local');
  assert.equal(h.nodes.get('#job-recovery').hidden, true);
  await h.click('retry-job'); assert.ok(!h.calls.some(c => /SYNC|REFRESH/.test(c.type)));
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
    'company-bookmarks.js', 'feishu-core.js', 'feishu-personal.js', 'feishu-vault.js', 'feishu-service.js', 'feishu-jobs.js', 'feishu-background.js', 'qr-background.js', 'qr-core.js', 'vendor/jsqr/jsQR.js'];
  const sources = Object.fromEntries(await Promise.all(names.map(async name => [name, await readFile(new URL('../' + name, import.meta.url), 'utf8')])));
  const listeners = []; const event = () => ({ addListener() {} });
  const context = vm.createContext({ URL, TextEncoder, TextDecoder, AbortController, setTimeout, clearTimeout,
    indexedDB: { open: () => ({}) },
    chrome: { runtime: { id: 'test-extension', getURL: file => 'chrome-extension://test-extension/' + file, onMessage: { addListener: fn => listeners.push(fn) }, onInstalled: event(), onStartup: event() },
      alarms: { onAlarm: event() }, windows: { onRemoved: event() }, action: { onClicked: event() }, scripting: {}, permissions: { onRemoved: event() }, storage: { onChanged: event() } }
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
  await h.click('start-guest');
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
  await h.click('connect');
  const payload = h.calls.find(call => call.type.endsWith('CONNECT')).payload;
  assert.equal(payload.appId, config().appId); assert.equal(payload.secret, config().secret); assert.equal(payload.name, '我的昵称');
  await h.click('empty-invite'); await h.click('invite'); await settleCrypto(h);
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
  await h.click('start-guest');
  h.nodes.get('#member-name').value = '受邀成员';
  h.nodes.get('#target').value = legacyInvitation(config()); await h.click('target', 'input');
  assert.equal(h.nodes.get('#app-id').value, config().appId); assert.equal(h.nodes.get('#app-secret').value, config().secret);
  assert.doesNotMatch(h.nodes.get('#target').value, /not-a-real|secret/);
  assert.match(h.nodes.get('#target-hint').textContent, /填写自己的昵称即可连接/);
  await h.click('connect-form', 'submit');
  await h.click('connect');
  const payload = h.calls.find(call => call.type.endsWith('CONNECT')).payload;
  assert.equal(payload.secret, config().secret); assert.equal(payload.name, '受邀成员');
  assert.doesNotMatch(payload.target, /not-a-real|secret/);
  assert.equal(h.nodes.get('#app-secret').value, '');
  h.setClipboardFailure(true); await h.click('empty-invite'); await h.click('invite'); await settleCrypto(h);
  assert.equal(h.calls.filter(call => call.type.endsWith('INVITE')).length, 1);
  assert.match(h.nodes.get('#invite-feedback').textContent, /未复制/);
  assert.doesNotMatch(h.nodes.get('#invite-feedback').textContent, /not-a-real/);
  assert.equal(h.nodes.get('#invite-feedback').children.length, 0);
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
  await h.click('start-guest');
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
  await h.click('connect');
  assert.equal(h.calls.find(c => c.type.endsWith('CONNECT')).payload.secret, config().secret);
});

test('解密期间更改输入不应用旧结果；失败及连接未解密配置不触发授权或写入', async () => {
  const ciphertext = await F.connectionInvitation(config());
  const decoded = await F.decryptInvitation(ciphertext);
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  const h = await uiHarness({ config: null }, undefined, { ...F, decryptInvitation: source => source === ciphertext ? pending : F.decryptInvitation(source) });
  await h.click('start-quick');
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
  const h = await uiHarness({}, type => type.endsWith('INVITE') ? { invitation: legacyInvitation(config()) } : comparisonState([]));
  await h.click('empty-invite');
  await h.click('invite');
  assert.ok(!h.calls.some(c => c.type === 'COPY'));
  assert.match(h.nodes.get('#invite-feedback').textContent, /未返回加密配置/);
  assert.doesNotMatch(h.nodes.get('#invite-feedback').textContent, /not-a-real/);
});

test('发起共享六步按顺序展示图解，确认前不连接，按公司去重预览并支持选择收藏', async () => {
  const h = await uiHarness({ config: null });
  const el = id => h.nodes.get('#' + id), submit = () => h.click('connect-form', 'submit');
  const paste = async (id, text) => { h.setPaste(text); await h.click('paste-' + id); };
  h.local.push(bookmark('bm2'), bookmark('bm3', '仅收藏公司', 'collected'));
  assert.equal(el('guide-roles').hidden, false);
  assert.equal(el('guide-base').hidden, true);
  await submit();
  await h.click('start-host');
  assert.equal(el('guest-help').hidden, true);
  await submit();
  assert.equal(el('guide-base').hidden, false);
  await paste('target', 'https://demo.feishu.cn/wiki/exampleWiki');
  assert.match(el('guide-feedback').textContent, /\/base\/.*\/wiki\//);
  await paste('target', '我的好友表格 ' + config().url + '?table=tblPrivate');
  assert.equal(el('target').value, config().url);
  await submit();
  assert.equal(el('guide-create').hidden, false);
  assert.equal(el('guide-progress').value, 2);
  await h.click('guide-back');
  assert.equal(el('target').value, config().url);
  await submit();
  await submit();
  assert.equal(el('guide-app').hidden, false);
  await paste('app', config().secret);
  assert.equal(el('app-id').value, '');
  assert.doesNotMatch(el('guide-feedback').textContent, /not-a-real/);
  await paste('app', config().appId);
  await paste('secret', config().secret);
  await submit();
  assert.equal(el('guide-permission').hidden, false);
  assert.equal(el('guide-auth-link').href, 'https://open.feishu.cn/app/' + config().appId + '/auth?q=bitable:app&op_from=openapi');
  await h.click('copy-permissions');
  assert.deepEqual(JSON.parse(h.calls.at(-1).value), { scopes: { tenant: ['bitable:app'], user: [] } });
  await submit();
  assert.equal(el('guide-publish').hidden, false);
  await submit();
  assert.equal(el('guide-add').hidden, false);
  assert.equal(el('guide-open-base').href, config().url);
  await h.click('show-manage');
  assert.equal(el('shot-menu').hidden, true);
  assert.equal(el('shot-manage').hidden, false);
  assert.ok(!h.calls.some(c => /PERMISSION|CHECK|CONNECT/.test(c.type)));
  await submit();
  assert.equal(el('guide-confirm').hidden, false);
  assert.equal(el('check-name').textContent, '好友投递清单');
  assert.match(el('check-action').textContent, /新建/);
  assert.equal(el('check-count').textContent, '1 家公司 · 2 条记录');
  el('share-collected').checked = true;
  await h.click('share-collected', 'change');
  assert.equal(el('check-count').textContent, '2 家公司 · 3 条记录');
  await h.click('connect');
  assert.equal(el('member-name').focused, true);
  el('member-name').value = '小红';
  await submit();
  assert.ok(!h.calls.some(c => /CONNECT|SYNC/.test(c.type)));
  await h.click('connect');
  const writes = h.calls.filter(c => /CONNECT|SYNC/.test(c.type));
  assert.deepEqual(writes.map(c => c.type), ['OFFER_FEISHU_CONNECT', 'OFFER_FEISHU_SYNC']);
  assert.equal(writes[0].payload.shareCollected, true);
  assert.equal(writes[0].payload.name, '小红');
  assert.equal(el('app-secret').value, '');
  assert.equal(el('setup').open, false);
});

test('受邀路径仅粘贴和确认两步，普通链接不能用来加入，返回修改保留隐藏凭证，切换身份清除凭证', async () => {
  const h = await uiHarness({ config: null });
  const el = id => h.nodes.get('#' + id);
  await h.click('start-guest');
  assert.equal(el('guide-progress').max, 2);
  assert.equal(el('guide-app').hidden, true);
  assert.equal(el('host-help').hidden, true);
  h.setPaste(config().url);
  await h.click('paste-target');
  assert.match(el('guide-feedback').textContent, /好友发来/);
  await h.click('connect-form', 'submit');
  assert.ok(!h.calls.some(c => c.type === 'PERMISSION'));
  h.setPaste(await F.connectionInvitation(config()));
  await h.click('paste-target');
  await settleCrypto(h);
  assert.equal(el('target-entry').hidden, true);
  assert.equal(el('guide-app').hidden, true);
  assert.doesNotMatch(el('target-hint').textContent, /not-a-real|cli_/);
  await h.click('connect-form', 'submit');
  assert.equal(el('guide-confirm').hidden, false);
  assert.equal(el('guide-progress').value, 2);
  assert.match(el('check-action').textContent, /已有/);
  await h.click('guide-back');
  assert.equal(el('guide-app').hidden, true);
  assert.equal(el('app-secret').value, config().secret);
  await h.click('guide-switch');
  assert.equal(el('app-secret').value, '');
  assert.equal(el('target').value, '');
  await h.click('start-host');
  await h.click('paste-target');
  await settleCrypto(h);
  assert.equal(el('guest-help').hidden, false);
  assert.equal(el('guide-app').hidden, true);
  assert.ok(!h.calls.some(c => /CONNECT|SYNC/.test(c.type)));
});

async function quickCheck(intercept) {
  const h = await uiHarness({ config: null }, undefined, F, intercept);
  await h.click('start-quick');
  h.nodes.get('#target').value = config().url;
  h.nodes.get('#app-id').value = config().appId;
  h.nodes.get('#app-secret').value = config().secret;
  await h.click('connect-form', 'submit');
  return h;
}

test('共享检查丢失回执和一次状态响应后只按编号查询，确认前改动凭证不能沿用检查', async () => {
  let failures = 0;
  const h = await quickCheck((_type, task) => {
    if (++failures < 3) throw new Error('The message port closed before a response was received.');
    return task;
  });
  const calls = h.calls.filter(c => c.type.includes('CHECK'));
  assert.equal(calls.filter(c => c.type.endsWith('CHECK')).length, 1);
  assert.ok(calls.length >= 3);
  for (const c of calls.slice(1)) {
    assert.deepEqual(Object.keys(c.payload), ['operationId']);
    assert.equal(c.payload.operationId, calls[0].payload.operationId);
  }
  assert.equal(h.nodes.get('#guide-confirm').hidden, false);
  h.nodes.get('#member-name').value = '小张';
  h.nodes.get('#target').value = 'https://test.feishu.cn/base/anotherExample';
  await h.click('connect');
  assert.ok(!h.calls.some(c => /CONNECT|SYNC/.test(c.type)));
  assert.match(h.nodes.get('#guide-feedback').textContent, /重新检查/);
});

test('共享检查的应用权限问题可以定位到图解，检查中断后不误用旧结果', async () => {
  const h = await quickCheck((type, task) => type.endsWith('CHECK') ? task :
    { operationId: task.operationId, phase: 'failed', error: { code: 'CHECK_SCOPE', message: '请开通权限并发布' } });
  assert.match(h.nodes.get('#guide-feedback').textContent, /开通权限/);
  assert.equal(h.nodes.get('#guide-fix').hidden, false);
  await h.click('guide-fix');
  assert.equal(h.nodes.get('#guide-permission').hidden, false);
  assert.equal(h.nodes.get('#app-secret').value, config().secret);
  const lost = await quickCheck((type, task) => type.endsWith('CHECK') ? task : { operationId: task.operationId, phase: 'missing' });
  assert.equal(lost.nodes.get('#guide-confirm').hidden, true);
  assert.match(lost.nodes.get('#guide-feedback').textContent, /已保留填写内容/);
  assert.ok(!lost.calls.some(c => /CONNECT|SYNC/.test(c.type)));
});

test('已连接的共享表复用同应用本机凭据，原有昵称和收藏选择带到确认页', async () => {
  const h = await uiHarness({ config: { ...config(), hasSecret: true, shareCollected: true } });
  assert.equal(h.nodes.get('#setup').open, false);
  assert.equal(h.nodes.get('#app-secret').value, '');
  h.calls.length = 0;
  await h.click('connect-form', 'submit');
  assert.equal(h.nodes.get('#guide-confirm').hidden, false);
  assert.equal(h.nodes.get('#member-name').value, config().name);
  assert.equal(h.nodes.get('#share-collected').checked, true);
  assert.ok(!h.calls.some(c => /CONNECT|SYNC/.test(c.type)));
  await h.click('guide-back');
  h.nodes.get('#app-id').value = 'cli_newAppExample';
  await h.click('app-id', 'input');
  await h.click('connect-form', 'submit');
  assert.match(h.nodes.get('#guide-feedback').textContent, /密钥/);
  assert.equal(h.calls.filter(c => c.type.endsWith('CHECK')).length, 1);
});

test('只读检查只查元数据和结构，邀请锁定原表，新建入口忽略网址中的业务表，无数据与配置写入', async () => {
  const calls = [];
  const service = S.createService({
    vault: { get: async () => config() },
    hasPermission: async () => true,
    checkSeparation: async item => assert.equal(item.base, config().base),
    clientFactory: (c, options) => F.createClient(c, { ...options, fetcher: async (url, init) => {
      const path = new URL(url).pathname;
      calls.push(path);
      if (path.endsWith('/internal')) {
        assert.equal(JSON.parse(init.body).app_secret, config().secret);
        return auth();
      }
      assert.equal(init.method, 'GET');
      if (path.endsWith('/' + c.base)) return ok({ app: { app_token: c.base, name: '好友的表' } });
      if (path.endsWith('/tables')) return ok({ items: [], has_more: false });
      if (path.endsWith('/' + config().table + '/fields')) return ok({ items: F.FIELDS.map(field_name => ({ field_name, type: 1 })), has_more: false });
      assert.fail('检查不应访问 ' + path);
    } })
  });
  const base = { target: config().url + '?table=tblBusiness', appId: config().appId, secret: '' };
  assert.deepEqual(await service.inspect(base), { name: '好友的表', exists: false });
  assert.ok(calls.at(-1).endsWith('/tables'));
  calls.length = 0;
  assert.deepEqual(await service.inspect({ ...base, target: F.invitation(config()) }), { name: '好友的表', exists: true });
  assert.equal(calls.length, 3);
  assert.ok(calls.at(-1).endsWith('/' + config().table + '/fields'));
  await assert.rejects(service.inspect({ ...base, appId: 'cli_otherABC' }), /Secret/);
});

test('岗位共享检查在飞书请求前拒绝个人同步应用或个人表，缺少权限时返回修正位置', async () => {
  let attempts = 0;
  const service = S.createService({
    vault: { get: async () => null }, hasPermission: async () => true,
    checkSeparation: async item => {
      if (item.appId === 'cli_privateExample' || item.base === 'privateBase') throw new Error('不能使用个人表和应用');
    },
    clientFactory: (c, options) => F.createClient(c, { ...options, fetcher: async url => {
      attempts++;
      if (url.endsWith('/internal')) return auth();
      return { ok: false, status: 403, json: async () => ({ code: 99991672 }) };
    } })
  });
  const base = { target: config().url, appId: config().appId, secret: config().secret };
  await assert.rejects(service.inspect({ ...base, appId: 'cli_privateExample' }), /个人表/);
  await assert.rejects(service.inspect({ ...base, target: 'https://demo.feishu.cn/base/privateBase' }), /个人表/);
  assert.equal(attempts, 0);
  await assert.rejects(service.inspect(base), error => error.code === 'CHECK_SCOPE' && error.message.includes('99991672'));
  assert.equal(attempts, 2);
});

function comparisonState(rows) {
  const { base, table } = config();
  return { config: config(), cache: { base, table, rows, at: Date.now() } };
}

test('对比区保留选中好友，同名才显示成员尾号，搜索不重建选项或调用飞书', async () => {
  const rows = [
    { owner: 'friend-000001', name: '阿明', company: '公司甲' },
    { owner: 'friend-000002', name: '阿明', company: '公司乙' },
    { owner: 'friend-000003', name: '林林', company: '公司丙' },
    { owner: config().owner, name: '我', company: '腾讯' }
  ];
  const h = await uiHarness(comparisonState(rows)), el = id => h.nodes.get('#' + id);
  assert.equal(el('waiting').hidden, true);
  assert.equal(el('compare-board').hidden, false);
  const options = el('friend').children;
  assert.deepEqual([...options].map(n => n.textContent), ['阿明 · 000001', '阿明 · 000002', '林林']);
  h.calls.length = 0;
  el('friend').value = rows[1].owner;
  await h.click('friend', 'change');
  assert.equal(el('friend-list').children[0].children[0].textContent, '公司乙');
  assert.equal(el('friend-avatar').textContent, '阿');
  el('search').value = '公司';
  await h.click('search', 'input');
  assert.equal(el('friend').children, options);
  assert.equal(el('result-count').textContent, '匹配 1 / 2 家公司');
  h.storageListeners[0]({ offerFeishuCache: { newValue: comparisonState(rows.slice(1)).cache } }, 'local');
  assert.equal(el('friend').value, rows[1].owner);
  assert.equal(el('friend').children[0].textContent, '阿明');
  assert.equal(el('search').value, '公司');
  assert.equal(h.calls.length, 0);
});

test('近期筛选只看真实加入时间，排除更新时间回退、未来日期，双方重复记录取最新有效加入时间', async () => {
  const now = Date.now(), owner = 'friend', old = now - 8 * 86400000;
  const h = await uiHarness(comparisonState([
    { owner, company: '旧记录', updatedAt: now },
    { owner, company: '上周加入', createdAt: old, updatedAt: now },
    { owner, company: '未来', createdAt: now + 86400000 },
    { owner, company: '新公司', createdAt: now - 20000 },
    { owner, company: '新公司', updatedAt: now },
    { owner, company: '腾讯', createdAt: now - 1000 }
  ])), el = id => h.nodes.get('#' + id);
  const recent = list => [...el(list).children].filter(item => item.children[1]?.textContent === '最近加入').map(item => item.children[0].textContent);
  assert.deepEqual(recent('friend-list'), ['新公司']);
  assert.deepEqual(recent('both-list'), ['腾讯']);
  el('recent-only').checked = true;
  await h.click('recent-only', 'change');
  assert.equal(el('friend-count').textContent, '1');
  assert.equal(el('result-count').textContent, '匹配 2 / 5 家公司');
  el('search').value = '不存在';
  await h.click('search', 'input');
  assert.match(el('friend-list').children[0].textContent, /筛选/);
  assert.equal(el('waiting').hidden, true);
  await h.click('reset-filters');
  assert.equal(el('recent-only').checked, false);
  assert.equal(el('search').value, '');
  assert.equal(el('search').focused, true);
  assert.equal(el('reset-filters').hidden, true);
  assert.equal(el('friend-count').textContent, '4');
});

test('对比计入收藏只影响本机分类，数据回流与搜索不会改共享设置或触发同步', async () => {
  const h = await uiHarness(comparisonState([{ owner: 'friend', company: '橙子公司' }]));
  const el = id => h.nodes.get('#' + id);
  h.calls.length = 0;
  h.local.push(bookmark('saved', '橙子公司', 'collected'));
  h.storageListeners[0]({ offerCompanyBookmarks: {} }, 'local');
  await h.flush();
  assert.equal(el('friend-count').textContent, '1');
  el('include-collected').checked = true;
  await h.click('include-collected', 'change');
  assert.equal(el('friend-count').textContent, '0');
  assert.equal(el('both-count').textContent, '1');
  await h.click('share-settings');
  assert.equal(el('setup').open, true);
  assert.equal(el('connect-form').hidden, true);
  await h.click('edit-settings');
  assert.equal(el('connect-form').hidden, false);
  assert.equal(el('share-collected').checked, false);
  assert.match(el('sharing-state').textContent, /不共享仅收藏/);
  assert.equal(h.calls.length, 0);
});

test('窄屏保留各栏位置，按键循环切换，搜索自动切到有匹配的栏，恢复宽屏可同时查看', async () => {
  const h = await uiHarness(comparisonState([{ owner: 'friend', company: '腾讯' }, { owner: 'friend', company: '好友公司' }]));
  const el = id => h.nodes.get('#' + id);
  h.resize(true);
  assert.equal(el('compare-tabs').hidden, false);
  assert.equal(el('friend-column').hidden, false);
  assert.equal(el('mine-column').hidden, true);
  assert.equal(el('friend-total').textContent, '1');
  el('friend-list').scrollTop = 95;
  let prevented = false;
  el('friend-tab').events.keydown({ key: 'ArrowLeft', preventDefault() { prevented = true; } });
  assert.ok(prevented);
  assert.equal(el('both-tab')['aria-selected'], 'true');
  assert.equal(el('both-tab').focused, true);
  assert.equal(el('both-column').hidden, false);
  el('both-list').scrollTop = 44;
  await h.click('friend-tab');
  assert.equal(el('friend-list').scrollTop, 95);
  el('search').value = '腾讯';
  await h.click('search', 'input');
  assert.equal(el('both-column').hidden, false);
  assert.equal(el('friend-total').textContent, '0');
  el('search').value = '';
  await h.click('search', 'input');
  assert.equal(el('friend-column').hidden, false);
  h.resize(false);
  assert.equal(el('compare-tabs').hidden, true);
  assert.equal(el('both-list').scrollTop, 44);
  for (const key of ['friend', 'mine', 'both']) {
    assert.equal(el(key + '-column').hidden, false);
    assert.equal(el(key + '-column').role, undefined);
  }
});

test('同一好友清单在筛选、切换好友后还原，后台新增记录按可见公司补偿滚动', async () => {
  const rows = [
    { owner: 'a', company: '甲', createdAt: 300 },
    { owner: 'a', company: '乙', createdAt: 200 },
    { owner: 'a', company: '丙', createdAt: 100 },
    { owner: 'b', company: '丁', createdAt: 400 }
  ];
  const h = await uiHarness(comparisonState(rows)), el = id => h.nodes.get('#' + id);
  const list = el('friend-list'), link = list.children[1];
  // 模拟 48px 行高和插入新公司后的布局变化。
  list.scrollTop = 55;
  h.storageListeners[0]({ offerFeishuStatus: { newValue: { busy: true } } }, 'local');
  assert.equal(list.children[1], link);
  h.storageListeners[0]({ offerFeishuCache: { newValue: comparisonState([{ owner: 'a', company: '新增', createdAt: 500 }, ...rows]).cache } }, 'local');
  assert.equal(list.children[2], link);
  assert.equal(list.scrollTop, 103);
  el('search').value = '丙';
  await h.click('search', 'input');
  assert.equal(list.scrollTop, 0);
  el('search').value = '';
  await h.click('search', 'input');
  assert.equal(list.scrollTop, 103);
  el('friend').value = 'b';
  await h.click('friend', 'change');
  assert.equal(list.scrollTop, 0);
  el('friend').value = 'a';
  await h.click('friend', 'change');
  assert.equal(list.scrollTop, 103);
});

test('对比区键盘上下及首尾键移动，Tab 跳过长清单，链接保持原生 Enter 行为', async () => {
  const h = await uiHarness(comparisonState(['甲', '乙', '丙'].map((company, i) => ({ owner: 'friend', company, createdAt: 4 - i }))));
  const list = h.nodes.get('#friend-list');
  const [a, b, c] = list.children;
  assert.deepEqual([a.tabIndex, b.tabIndex, c.tabIndex], [0, -1, -1]);
  let handled = 0;
  function key(target, key) { list.events.keydown({ target, key, preventDefault() { handled++; } }); }
  key(a, 'ArrowDown');
  assert.equal(b.focused, true);
  list.events.focusin({ target: b });
  assert.deepEqual([a.tabIndex, b.tabIndex, c.tabIndex], [-1, 0, -1]);
  key(b, 'End');
  assert.equal(c.focused, true);
  key(c, 'Home');
  assert.equal(a.focused, true);
  key(a, 'Tab');
  key(a, 'Enter');
  assert.equal(handled, 3);
});

test('空清单只显示邀请入口，弹窗不自动复制，遮罩拖动不误关，关闭后焦点回原处', async () => {
  const h = await uiHarness(comparisonState([])), el = id => h.nodes.get('#' + id);
  assert.equal(el('compare-board').hidden, true);
  assert.equal(el('waiting').hidden, false);
  assert.equal(el('empty-invite').hidden, false);
  assert.equal(el('open-invite').hidden, true);
  await h.click('empty-invite');
  const dialog = el('invite-dialog');
  assert.equal(dialog.open, true);
  assert.ok(!h.calls.some(c => /INVITE|COPY/.test(c.type)));
  dialog.events.pointerdown({ target: el('invite-title') });
  dialog.events.click({ target: dialog });
  assert.equal(dialog.open, true);
  await h.click('invite');
  await settleCrypto(h);
  assert.equal(h.calls.filter(c => c.type === 'COPY').length, 1);
  assert.match(el('invite-feedback').textContent, /已复制/);
  assert.doesNotMatch(el('invite-feedback').textContent, /offerrich-|secret/);
  await h.click('invite-dialog', 'cancel');
  assert.equal(dialog.open, false);
  assert.equal(el('empty-invite').focused, true);
  await h.click('empty-invite');
  assert.equal(el('invite-feedback').textContent, '');
  await h.click('invite-done');
  assert.equal(dialog.open, false);
});

test('首次获取失败不误报无人加入，缓存仅用于当前表，刷新失败保留搜索结果和原始错误', async () => {
  const snap = comparisonState([{ owner: 'friend', company: '测试公司' }]);
  const wrongTable = await uiHarness({ ...snap, cache: { ...snap.cache, table: 'tblAnother' }, status: { failed: true, message: '失败' } });
  assert.equal(wrongTable.nodes.get('#compare-board').hidden, true);
  assert.match(wrongTable.nodes.get('#waiting-title').textContent, /还未获取/);
  assert.equal(wrongTable.nodes.get('#empty-invite').hidden, true);
  const h = await uiHarness(snap), el = id => h.nodes.get('#' + id);
  el('search').value = '测试';
  await h.click('search', 'input');
  h.fail('SYNC');
  await h.click('sync');
  assert.equal(el('notice').hidden, false);
  assert.match(el('sync-state').textContent, /缓存/);
  assert.match(el('freshness').textContent, /上次同步/);
  assert.equal(el('friend-count').textContent, '1');
  await h.click('open-invite');
  await h.click('invite');
  await settleCrypto(h);
  assert.match(el('notice').textContent, /刷新失败/);
});

test('向导步骤可回到已走过的步骤，不能直接跳过凭证或确认', async () => {
  const h = await uiHarness({ config: null }), el = id => h.nodes.get('#' + id);
  assert.equal(el('step-nav').hidden, true);
  await h.click('start-host');
  assert.equal(el('step-nav').children.length, 6);
  assert.equal(el('step-nav').children[0]['aria-current'], 'step');
  assert.equal(el('step-nav').children[5].tag, 'span');
  el('target').value = config().url;
  await h.click('connect-form', 'submit');
  await h.click('connect-form', 'submit');
  assert.equal(el('step-nav').children[2]['aria-current'], 'step');
  el('step-nav').children[0].events.click();
  assert.equal(el('guide-base').hidden, false);
  assert.equal(el('target').value, config().url);
  await h.click('guide-switch');
  await h.click('start-guest');
  assert.equal(el('step-nav').children.length, 2);
  assert.ok(!h.calls.some(c => /PERMISSION|INVITE|CHECK|CONNECT|SYNC/.test(c.type)));
});

test('三千条记录中搜索和重置，按好友及筛选范围恢复阅读位置，旧查询不会带到另一张表', async () => {
  const now = Date.now();
  const rows = Array.from({ length: 3000 }, (_, i) => ({
    owner: 'friend', company: '示例公司' + i, createdAt: i < 1500 ? now - i : now - 8 * 86400000 - i
  }));
  const h = await uiHarness(comparisonState(rows)), el = id => h.nodes.get('#' + id);
  const list = el('friend-list');
  assert.equal(list.children.length, 3000);
  h.calls.length = 0;
  list.scrollTop = 10100;
  el('recent-only').checked = true;
  await h.click('recent-only', 'change');
  assert.equal(list.children.length, 1500);
  list.scrollTop = 3000;
  el('search').value = '示例公司１４９９';
  await h.click('search', 'input');
  assert.equal(list.children.length, 1);
  assert.equal(list.children[0].children[0].textContent, '示例公司1499');
  el('search').value = '';
  await h.click('search', 'input');
  assert.equal(list.scrollTop, 3000);
  await h.click('reset-filters');
  assert.equal(list.scrollTop, 10100);
  assert.equal(h.calls.length, 0);
  el('search').value = '示例公司';
  await h.click('search', 'input');
  h.setState({ config: { ...config(), table: 'tblNextTable' }, cache: { ...comparisonState(rows).cache, table: 'tblNextTable' } });
  await h.click('sync');
  assert.equal(el('search').value, '');
  assert.equal(list.scrollTop, 0);
});
