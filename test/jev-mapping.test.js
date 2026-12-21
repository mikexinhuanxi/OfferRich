import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import '../jev-mapping.js';
import '../resume-schema.js';
import '../content/matcher.js';
import { fixture } from '../scripts/fixtures/jev-semantics.mjs';
const Jev = globalThis.OfferJevMapping;
const answerFor = (question, choice) => ({ type: 'choice', choice, confidence: 0.99,
  probabilities: Object.fromEntries(Object.keys(question.criteria).map(key => [key, key === choice ? 1 : 0])) });
const simple = () => ({ fields: [{ entryKey: 'basicInfo.0.email', sectionId: 'basicInfo', section: '基本信息', fieldId: 'email', label: '邮箱', fieldType: 'text' }],
  targets: [{ targetIndex: 7, targetSignature: 'sig', label: '电子邮箱', section: '基本信息', inputType: 'email', controlType: 'input' }], pageSections: [], repeatableSections: [] });

const samplePhone = '138' + '0'.repeat(8);

test('Jev上下文只保留结构并移除常见敏感文字，不发送资料或控件当前值', () => {
  const raw = simple();
  raw.fields[0].value = 'SECRET_RESUME_CONTENT';
  raw.targets[0].currentValue = 'SECRET_FORM_CONTENT';
  raw.targets[0].options = ['person@example.test', samplePhone, 'apikey_example_private'];
  raw.profile = { secret: 'SECRET_PROFILE_CONTENT' };
  const serialized = JSON.stringify(Jev.buildPlan(raw).body);
  for (const value of ['SECRET_RESUME_CONTENT', 'SECRET_FORM_CONTENT', 'SECRET_PROFILE_CONTENT', 'person@example.test', samplePhone, 'apikey_example_private']) assert.ok(!serialized.includes(value));
  assert.match(serialized, /已移除/);
});

test('同一字段的多条经历合并语义候选，模型不选择记录序号，日期两端独立', () => {
  const raw = fixture();
  raw.fields.push({ ...raw.fields.find(f => f.fieldId === 'schoolName'), entryKey: 'education.1.schoolName' });
  const plan = Jev.buildPlan(raw);
  assert.equal(plan.groups.get('education_schoolName_').length, 2);
  assert.ok(plan.groups.has('internship_dateRange_startDate'));
  assert.ok(plan.groups.has('internship_dateRange_endDate'));
  const answers = Object.fromEntries(Object.entries(plan.body.questions).map(([id, q]) => [id, answerFor(q, 'none')]));
  answers.field_10 = answerFor(plan.body.questions.field_10, 'education_schoolName_');
  const decoded = Jev.decode(plan, { answers });
  assert.deepEqual(decoded.mappings.map(m => m.entryKey), ['education.0.schoolName', 'education.1.schoolName']);
  assert.equal(decoded.mappings[0].targetIndex, 10);
});

for (const [name, mutate] of [
  ['未知候选', a => { a.choice = 'unexpected'; }],
  ['none', a => { a.choice = 'none'; }],
  ['低置信度', a => { a.confidence = 0.7; }],
  ['伪造超高置信度', a => { a.confidence = 1.2; }],
  ['NaN', a => { a.confidence = NaN; }],
  ['字符串概率', a => { a.probabilities.basicInfo_email_ = '1'; }],
  ['缺少概率', a => { delete a.probabilities.none; }],
  ['额外概率', a => { a.probabilities.extra = 0; }],
  ['负概率', a => { a.probabilities.none = -1; }],
  ['概率不归一', a => { a.probabilities.none = 0.4; }],
  ['赢家不是最高概率', a => { a.probabilities = { none: 0.7, basicInfo_email_: 0.3 }; }],
  ['类型不一致', a => { a.type = 'score'; }],
  ['置信度与选中概率冲突', a => { a.probabilities = { none: 0.2, basicInfo_email_: 0.8 }; }]
]) test(`Jev拒绝${name}，不生成可执行映射`, () => {
  const plan = Jev.buildPlan(simple()); const q = plan.body.questions.field_7;
  const answer = answerFor(q, 'basicInfo_email_'); mutate(answer);
  assert.equal(Jev.decode(plan, { answers: { field_7: answer } }).mappings.length, 0);
});

test('分区阈值高于字段阈值，普通字段标签不能直接形成经历映射', () => {
  const plan = Jev.buildPlan(fixture());
  const q = plan.body.questions.section_0;
  const a = answerFor(q, 'education'); a.confidence = 0.9;
  assert.equal(Jev.decode(plan, { answers: { section_0: a } }).sectionMappings.length, 0);
});

test('重复控件编号、重复资料键和不一致分区拒绝；未知分区不借用其他标签', () => {
  const raw = simple(); raw.targets.push({ ...raw.targets[0] });
  assert.throws(() => Jev.buildPlan(raw), /重复/);
  const fields = simple(); fields.fields.push({ ...fields.fields[0] });
  assert.throws(() => Jev.buildPlan(fields), /重复/);
  const mismatch = simple(); mismatch.fields[0].sectionId = 'education';
  assert.throws(() => Jev.buildPlan(mismatch), /不一致/);
  const unscoped = simple(); unscoped.targets[0].section = ''; unscoped.targets.push({ ...unscoped.targets[0], targetIndex: 8 });
  assert.equal(Jev.buildPlan(unscoped).body.questions.field_7.instructions.neighborFields.length, 0);
});

test('请求固定官方地址与模型，不把密钥放入正文，拒绝跳转', async () => {
  const result = await Jev.request(simple(), { apiKey: 'test-only-key', fetchImpl: async (url, init) => {
    assert.equal(url, Jev.ENDPOINT); assert.equal(init.redirect, 'error');
    assert.equal(init.headers.Authorization, 'Bearer test-only-key');
    assert.ok(!init.body.includes('test-only-key'));
    const body = JSON.parse(init.body); assert.equal(body.model, 'jev-latest');
    return { ok: true, json: async () => ({ answers: { field_7: answerFor(body.questions.field_7, 'basicInfo_email_') } }) };
  } });
  assert.equal(result.mappings[0].entryKey, 'basicInfo.0.email');
  assert.equal(result.mappings[0].targetSignature, 'sig');
});

test('多批次最多两个并发，保留稀疏控件编号，答案不完整拒绝整个结果', async () => {
  const raw = simple(); raw.targets = Array.from({ length: 29 }, (_, index) => ({ ...raw.targets[0], targetIndex: index * 3 }));
  let running = 0; let peak = 0; let calls = 0;
  const result = await Jev.request(raw, { apiKey: 'test-only', fetchImpl: async (_url, init) => {
    running++; calls++; peak = Math.max(peak, running);
    const body = JSON.parse(init.body); assert.ok(Object.keys(body.questions).length <= 12);
    await new Promise(resolve => setImmediate(resolve)); running--;
    return { ok: true, json: async () => ({ answers: Object.fromEntries(Object.entries(body.questions).map(([id, q]) => [id, answerFor(q, 'basicInfo_email_')])) }) };
  } });
  assert.equal(calls, 3); assert.equal(peak, 2); assert.equal(result.mappings.length, 29); assert.equal(result.mappings.at(-1).targetIndex, 84);
  await assert.rejects(Jev.request(simple(), { apiKey: 'test-only', fetchImpl: async () => ({ ok: true, json: async () => ({ answers: {} }) }) }), /不完整/);
});

test('401与限流不透传服务端原始错误或密钥，超时和取消结束请求', async () => {
  await assert.rejects(Jev.request(simple(), { apiKey: 'test-only', fetchImpl: async () => { throw new TypeError('private-upstream-detail'); } }), /网络请求失败/);
  await assert.rejects(Jev.request(simple(), { apiKey: 'test-only', fetchImpl: async () => ({ ok: true, json: async () => { throw new SyntaxError('private-response-detail'); } }) }), /不是有效 JSON/);
  for (const [status, message] of [[401, /无效/], [429, /受限/], [500, /HTTP 500/]]) {
    await assert.rejects(Jev.request(simple(), { apiKey: 'test-only', fetchImpl: async () => ({ ok: false, status,
      json() { assert.fail('不应读取可能包含密钥的原始错误'); } }) }), message);
  }
  const waiting = (_url, init) => new Promise((_resolve, reject) => {
    const abort = () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    if (init.signal.aborted) abort(); else init.signal.addEventListener('abort', abort, { once: true });
  });
  await assert.rejects(Jev.request(simple(), { apiKey: 'test-only', timeoutMs: 5, fetchImpl: waiting }), /超时/);
  const controller = new AbortController(); controller.abort();
  await assert.rejects(Jev.request(simple(), { apiKey: 'test-only', signal: controller.signal, fetchImpl: waiting }), /取消/);
});

test('Jev映射仍经过本地字段冲突约束，不替换规则已匹配目标', () => {
  const matcher = globalThis.OfferFieldMatcher;
  const entries = matcher.buildProfileEntries({ basicInfo: { phone: 'synthetic-phone', specialties: 'synthetic-specialty' } }, globalThis.OfferResumeSchema.RESUME_SCHEMA);
  const targets = [{ metadata: { label: '职位搜索', controlType: 'input', inputType: 'text' } }];
  const phone = entries.find(e => e.fieldId === 'phone');
  assert.equal(matcher.mergeAiMappings(entries, targets, [], [{ targetIndex: 0, entryKey: phone.key, confidence: 0.99 }]).length, 0);
  const valid = [{ metadata: { label: '联系电话', controlType: 'input', inputType: 'text' } }];
  const rules = [{ target: valid[0], entry: phone, sourceKey: phone.key }];
  assert.equal(matcher.mergeAiMappings(entries, valid, rules, [{ targetIndex: 0, entryKey: phone.key, confidence: 0.99 }]).length, 1);
});

const backgroundSource = await readFile(new URL('../background.js', import.meta.url), 'utf8');
const jevSource = await readFile(new URL('../jev-mapping.js', import.meta.url), 'utf8');
function backgroundHarness(config, { failCache = false } = {}) {
  const state = { offerAiConfig: config }; let calls = 0; let handlers;
  const runtime = { onInstalled: { addListener() {} }, lastError: undefined };
  const context = vm.createContext({ URL, setTimeout, clearTimeout, AbortController, console: { warn() {} },
    OfferUpdateLog: {}, OfferMessages: { listen(h) { handlers = h; } },
    chrome: { runtime, scripting: {}, action: { onClicked: { addListener() {} } }, storage: { local: {
      get(_keys, done) { done(state); }, set(values, done) {
        if (failCache) runtime.lastError = { message: 'quota' }; else Object.assign(state, values);
        done(); runtime.lastError = undefined;
      }
    } } },
    fetch: async (_url, init) => {
      calls++; const body = JSON.parse(init.body);
      return { ok: true, json: async () => ({ answers: Object.fromEntries(Object.entries(body.questions).map(([id, q]) => [id, answerFor(q, 'basicInfo_email_')])) }) };
    }, importScripts() {}
  });
  vm.runInContext(jevSource, context); vm.runInContext(backgroundSource, context);
  return { state, handlers, calls: () => calls };
}

test('旧服务商密钥与旧缓存不能被用于Jev，状态不泄露密钥', async () => {
  const h = backgroundHarness({ provider: 'aliyun', enabled: true, accessToken: 'legacy-secret' });
  const status = await h.handlers.OFFER_AI_STATUS();
  assert.equal(status.enabled, false); assert.equal(status.configured, false);
  assert.ok(!JSON.stringify(status).includes('legacy-secret'));
  assert.equal((await h.handlers.OFFER_AI_MATCH({ context: simple() })).disabled, true); assert.equal(h.calls(), 0);
});

test('Jev缓存复用必须上下文完全相同且未过期；字段变化重新请求', async () => {
  const h = backgroundHarness({ provider: 'jev', enabled: true, accessToken: 'test-only' });
  await h.handlers.OFFER_AI_MATCH({ context: simple() });
  assert.equal((await h.handlers.OFFER_AI_MATCH({ context: simple() })).cached, true); assert.equal(h.calls(), 1);
  Object.values(h.state.offerAiMappingCache)[0].createdAt = Date.now() - 86400001;
  await h.handlers.OFFER_AI_MATCH({ context: simple() }); assert.equal(h.calls(), 2);
  const changed = simple(); changed.targets[0].label = '联系邮箱';
  await h.handlers.OFFER_AI_MATCH({ context: changed }); assert.equal(h.calls(), 3);
});

test('缓存写入失败仍返回已验证映射；显式禁用不会发起请求', async () => {
  const h = backgroundHarness({ provider: 'jev', enabled: true, accessToken: 'test-only' }, { failCache: true });
  const result = await h.handlers.OFFER_AI_MATCH({ context: simple() }); assert.equal(result.mappings.length, 1);
  const disabled = backgroundHarness({ provider: 'jev', enabled: false, accessToken: 'test-only' });
  assert.equal((await disabled.handlers.OFFER_AI_MATCH({ context: simple() })).disabled, true); assert.equal(disabled.calls(), 0);
});

const appSource = await readFile(new URL('../app.js', import.meta.url), 'utf8');
function settingsHarness({ failed = false, granted = true, testFailed = false } = {}) {
  let writes = 0; const runtime = {};
  const nodes = { aiSaveButton: {}, aiTestButton: {}, aiAccessToken: { value: 'test-only' }, aiEnabled: { checked: true },
    aiSaveStatus: { classList: { add() {}, remove() {} } } };
  const context = vm.createContext({ ...nodes, storedAiAccessToken: '', AI_CONFIG_KEY: 'offerAiConfig', JEV_ENDPOINT: Jev.ENDPOINT,
    requestAiPermission: async () => ({ granted, error: '权限被拒绝' }),
    OfferMessages: { request: async () => { if (testFailed) throw new Error('Jev API Key 无效或无权限'); return {}; } },
    chrome: { runtime, storage: { local: { set(_value, done) {
      writes++; runtime.lastError = failed ? { message: 'quota' } : undefined; done(); runtime.lastError = undefined;
    } } } }
  });
  vm.runInContext(appSource.slice(appSource.indexOf('async function saveAiConfig('), appSource.indexOf('function persistProfile(')), context);
  return { context, nodes, writes: () => writes };
}

test('设置保存失败保留输入密钥和旧内存状态，按钮可重试', async () => {
  const h = settingsHarness({ failed: true }); await h.context.saveAiConfig();
  assert.match(h.nodes.aiSaveStatus.textContent, /保存失败/); assert.equal(h.nodes.aiAccessToken.value, 'test-only');
  assert.equal(h.context.storedAiAccessToken, ''); assert.equal(h.nodes.aiSaveButton.disabled, false);
});

test('权限拒绝不写配置；连接测试失败明确提示但保留已保存配置', async () => {
  const denied = settingsHarness({ granted: false }); await denied.context.saveAiConfig(); assert.equal(denied.writes(), 0);
  const h = settingsHarness({ testFailed: true }); await h.context.saveAiConfig({ testConnection: true });
  assert.match(h.nodes.aiSaveStatus.textContent, /无效/); assert.equal(h.context.storedAiAccessToken, 'test-only');
  assert.equal(h.nodes.aiAccessToken.value, ''); assert.equal(h.nodes.aiTestButton.disabled, false);
});

const uiSource = await readFile(new URL('../content/floating-ui.js', import.meta.url), 'utf8');
function semanticsHarness({ unavailable = false } = {}) {
  const choice = { checked: false, disabled: false, dataset: {}, closest: () => ({ hidden: false }) };
  const badge = { classList: { toggle() {} } }; const notices = []; const calls = [];
  const context = vm.createContext({ aiStatus: {}, root: { querySelector: selector => selector === '[data-use-ai]' ? choice : badge },
    engine: { buildAiContext: () => ({ context: simple() }) }, setMessage: text => notices.push(text),
    runtimeMessage: async message => {
      calls.push(message.type);
      if (message.type === 'OFFER_AI_STATUS') return { enabled: true, configured: true, provider: 'jev', model: 'jev-latest' };
      if (unavailable) throw new Error('Jev 请求额度或频率受限');
      return { ok: true, mappings: [{ targetIndex: 7, entryKey: 'basicInfo.0.email', confidence: 0.99 }], sectionMappings: [] };
    }
  });
  vm.runInContext(uiSource.slice(uiSource.indexOf('async function loadAiStatus()'), uiSource.indexOf('function sectionMarkup(')), context);
  vm.runInContext(uiSource.slice(uiSource.indexOf('async function requestAiSemantics('), uiSource.indexOf('async function fillManualValue(')), context);
  return { context, choice, notices, calls, badge };
}

test('配置并启用Jev后浮窗默认选中，可取消；识别结果传入本地引擎选项', async () => {
  const h = semanticsHarness(); await h.context.loadAiStatus();
  assert.equal(h.choice.disabled, false); assert.equal(h.choice.checked, true); assert.match(h.badge.textContent, /Jev/);
  const options = await h.context.requestAiSemantics({});
  assert.equal(options.useAiSemantics, true); assert.equal(options.aiMappings[0].entryKey, 'basicInfo.0.email');
  h.choice.checked = false;
  assert.equal((await h.context.requestAiSemantics({})).useAiSemantics, false);
  assert.deepEqual(h.calls, ['OFFER_AI_STATUS', 'OFFER_AI_MATCH']);
});

test('Jev连接失败浮窗仍返回空AI映射，保留规则填写入口并说明原因', async () => {
  const h = semanticsHarness({ unavailable: true }); await h.context.loadAiStatus();
  const options = await h.context.requestAiSemantics({});
  assert.equal(options.aiMappings.length, 0); assert.equal(options.aiSectionMappings.length, 0);
  assert.match(h.notices.at(-1), /只使用规则填写.*受限/);
});
