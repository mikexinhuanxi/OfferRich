import test from 'node:test';
import assert from 'node:assert/strict';
import '../resume-schema.js';
import '../content/matcher.js';
import '../content/page-dom.js';
import '../content/task-planner.js';
import '../content/site-mappings.js';
import '../content/control-adapters.js';

const dom = globalThis.OfferPageDom;
const mappings = globalThis.OfferSiteMappings;
const planner = globalThis.OfferTaskPlanner;
const adapters = globalThis.OfferControlAdapters;
const matcher = globalThis.OfferFieldMatcher;
const schema = globalThis.OfferResumeSchema.RESUME_SCHEMA;
const task = (id, entryKey, top) => ({ target: { key: id, top, left: 0 }, entry: { key: entryKey } });
const target = label => ({ top: 0, left: 0, metadata: { label, controlType: 'input', inputType: 'text' } });
const entries = basicInfo => matcher.buildProfileEntries({ basicInfo }, schema);
function node(tag = 'DIV') {
  return { tagName: tag, matches: () => false, closest: () => null, querySelectorAll: () => [] };
}

test('动态规划补入新字段，保留视觉顺序，排除已完成、失败尝试及重复任务', () => {
  const attempted = task('old', 'basicInfo.0.name', 0);
  const done = task('redrawn', 'basicInfo.0.email', 10);
  const late = task('late', 'basicInfo.0.phone', 100);
  const first = task('first', 'basicInfo.0.gender', 30);
  const result = planner.reconcile([late, done, attempted, first, late], new Set([planner.key(attempted)]), new Set(['basicInfo.0.email']));
  assert.deepEqual(result, [first, late]);
});

test('扫描递归进入开放 Shadow DOM 和同源 iframe，报告不可读 iframe', () => {
  const control = node('INPUT');
  const nested = { querySelectorAll: () => [control] };
  const shadowHost = { ...node(), shadowRoot: nested };
  const child = { documentElement: {}, querySelectorAll: () => [shadowHost] };
  const frame = { ...node('IFRAME'), contentDocument: child };
  const blocked = { ...node('IFRAME'), get contentDocument() { throw new Error('cross origin'); } };
  const root = { querySelectorAll: () => [frame, blocked] };
  const scan = dom.snapshot(root);
  assert.equal(scan.roots.length, 3);
  assert.deepEqual(scan.blockedFrames, [blocked]);
  assert.ok(dom.queryAll('input', scan).includes(control));
});

test('扫描不进入插件自己的 Shadow DOM', () => {
  const host = { ...node(), matches: () => true, shadowRoot: { querySelectorAll() { throw new Error('must not enter'); } } };
  assert.equal(dom.snapshot({ querySelectorAll: () => [host] }).roots.length, 1);
});

test('iframe 中元素坐标包含边框与缩放，事件使用所属窗口构造器', () => {
  class ChildEvent { constructor(type, init) { this.type = type; this.init = init; } }
  const topView = {};
  const frame = { offsetWidth: 200, offsetHeight: 100, clientLeft: 2, clientTop: 2,
    getBoundingClientRect: () => ({ left: 100, top: 200, width: 400, height: 200 }), ownerDocument: { defaultView: topView } };
  const element = { ownerDocument: { defaultView: { frameElement: frame, Event: ChildEvent } },
    getBoundingClientRect: () => ({ left: 10, top: 20, width: 50, height: 10 }) };
  assert.deepEqual(dom.rect(element), { left: 124, top: 244, width: 100, height: 20, right: 224, bottom: 264 });
  assert.ok(dom.event(element, 'input') instanceof ChildEvent);
  assert.equal(dom.event(element, 'input').init.composed, true);
});

test('所属 Shadow root 优先解析相同 id 的标签', () => {
  const local = {};
  const other = {};
  assert.equal(dom.byId({ getRootNode: () => ({ getElementById: () => local }), ownerDocument: { getElementById: () => other } }, 'name'), local);
});

test('隐藏 iframe 内的控件不参与填写', () => {
  const topView = { getComputedStyle: () => ({ display: 'none', visibility: 'visible', opacity: '1' }) };
  const frame = { isConnected: true, getRootNode: () => ({}), ownerDocument: { defaultView: topView }, getBoundingClientRect: () => ({ width: 100, height: 100 }) };
  const element = { isConnected: true, getRootNode: () => ({}), ownerDocument: { defaultView: {
    frameElement: frame, getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1' })
  } }, getBoundingClientRect: () => ({ width: 100, height: 20 }) };
  assert.equal(dom.visible(element), false);
});

test('本地映射仅保存页面结构和字段引用，不包含简历值与 URL 查询参数', () => {
  const entry = entries({ name: 'PRIVATE_NAME' })[0];
  const field = target('姓名');
  field.metadata.currentValue = 'PRIVATE_OLD_VALUE';
  const rule = mappings.makeRule('https://example.test/apply?token=SECRET#private', [field], field, entry);
  const serialized = JSON.stringify(rule);
  for (const value of ['PRIVATE_NAME', 'PRIVATE_OLD_VALUE', 'SECRET', '#private']) assert.ok(!serialized.includes(value));
  assert.deepEqual(rule.field, { sectionId: 'basicInfo', fieldId: 'name', subfield: '' });
});

test('本地映射随路径、字段数量或控件类型变化失效', () => {
  const field = target('姓名');
  const rule = mappings.makeRule('https://example.test/apply', [field], field, entries({ name: '样例' })[0]);
  assert.equal(mappings.lookup([rule], 'https://example.test/apply?page=2', [field]).length, 1);
  assert.equal(mappings.lookup([rule], 'https://example.test/other', [field]).length, 0);
  assert.equal(mappings.lookup([rule], 'https://example.test/apply', [field, field]).length, 0);
  assert.equal(mappings.lookup([rule], 'https://example.test/apply', [{ metadata: { ...field.metadata, inputType: 'date' } }]).length, 0);
});

test('映射存储替换相同页面字段，最多保留 200 项', () => {
  const rules = Array.from({ length: 210 }, (_, index) => ({ site: '/a', signature: String(index) }));
  assert.equal(mappings.put(rules, { site: '/a', signature: 'new' }).length, 200);
  assert.equal(mappings.put([{ site: '/a', signature: 'name', field: 'old' }], { site: '/a', signature: 'name', field: 'new' }).length, 1);
});

test('明确的本地映射可纠正未知字段，但不能把姓名写进日期控件', () => {
  const source = entries({ name: '样例' });
  const field = target('Applicant identifier');
  const rule = mappings.makeRule('https://example.test/apply', [field], field, source[0]);
  assert.equal(matcher.matchEntriesToTargets(source, [field], 70, { localRules: [rule] })[0].source, 'local');
  field.metadata.inputType = 'date';
  const invalidRule = mappings.makeRule('https://example.test/apply', [field], field, source[0]);
  assert.equal(matcher.matchEntriesToTargets(source, [field], 70, { localRules: [invalidRule] }).length, 0);
});

test('同分但不同字段的候选不会按先后顺序盲填', () => {
  const source = entries({ name: '样例', fullNamePinyin: 'YANG LI' }).slice(0, 2);
  source[1] = { ...source[0], key: 'basicInfo.0.aliasName', fieldId: 'aliasName', order: 1 };
  const field = target('姓名');
  assert.equal(matcher.matchEntriesToTargets(source, [field]).length, 0);
  assert.match(field.matchIssue, /多个字段/);
});

test('同名学校的已有经历无法唯一绑定时整条留待处理', () => {
  const source = matcher.buildProfileEntries({ education: [
    { schoolName: '样例大学', major: '计算机' }, { schoolName: '样例大学', major: '数学' }
  ] }, schema);
  const school = target('学校名称');
  const major = target('专业');
  for (const field of [school, major]) { field.repeatGroupKey = 'card'; field.metadata.sectionContext = '教育经历'; }
  school.metadata.currentValue = '样例大学';
  assert.equal(matcher.matchEntriesToTargets(source, [school, major]).length, 0);
});

test('多选集合验证不能让重复值掩盖缺少的选项', () => {
  assert.equal(adapters.sameSet(['A', 'A'], ['A', 'B']), false);
  assert.equal(adapters.sameSet(['B', 'A'], ['A', 'B']), true);
  assert.deepEqual(adapters.values('上海，北京；深圳'), ['上海', '北京', '深圳']);
});

test('原生多选只写唯一的所有候选，并核对完整选中集合', async () => {
  let writes = 0;
  const options = ['A', 'B', 'C'].map(value => ({ value, selected: value === 'C' }));
  const element = { multiple: true, options };
  const adapter = adapters.create({
    optionMatches: (option, value) => option.value === value,
    beforeWrite: async () => { writes++; },
    events() {},
    verify: async target => adapters.sameSet(element.options.filter(item => item.selected).map(item => item.value), target.expectedValues)
  }).find(item => item.id === 'native-select');
  assert.equal(await adapter.fill({ element }, { value: 'A,B' }), true);
  assert.equal(writes, 1);
  assert.deepEqual(options.map(option => option.selected), [true, true, false]);
  await assert.rejects(adapter.fill({ element }, { value: 'A,D' }), { code: 'OPTION_NOT_FOUND', driver: 'native-select' });
  assert.equal(writes, 1);
});

test('复选框组全部选项匹配后才写入；候选重名时不点击', async () => {
  const elements = ['A', 'B', 'C'].map(value => ({ value, checked: value === 'C' }));
  let clicks = 0;
  const adapter = adapters.create({
    checked: option => option.checked, optionMatches: (option, value) => option.value === value,
    beforeWrite: async () => {}, surface: option => option,
    click: async option => { clicks++; option.checked = !option.checked; },
    verify: async target => adapters.sameSet(elements.filter(option => option.checked).map(option => option.value), target.expectedValues)
  }).find(item => item.id === 'checkbox-group');
  assert.equal(await adapter.fill({ elements }, { value: 'A,B' }), true);
  assert.equal(clicks, 3);
  elements.push({ value: 'A', checked: false });
  assert.equal(await adapter.fill({ elements }, { value: 'A,B' }), false);
  assert.equal(clicks, 3);
});

test('动态重扫保留本次已写入节点的经历绑定，节点或值改变则失效', () => {
  const source = matcher.buildProfileEntries({ education: [{ schoolName: '样例大学', major: '计算机', educationForm: '统招全日制' }] }, schema);
  const form = target('教育形式');
  const school = target('学校名称');
  const node = {};
  for (const field of [form, school]) { field.repeatGroupKey = 'record'; field.metadata.sectionContext = '教育经历'; }
  form.element = node;
  form.metadata.currentValue = '统招全日制';
  const binding = { sectionId: 'education', itemIndex: 0, signature: matcher.targetSignature(form.metadata), value: '统招全日制' };
  const confirmedBindings = new WeakMap([[node, binding]]);
  assert.ok(matcher.matchEntriesToTargets(source, [form, school], 70, { confirmedBindings }).some(match => match.entry.fieldId === 'schoolName'));
  form.element = {};
  assert.equal(matcher.matchEntriesToTargets(source, [form, school], 70, { confirmedBindings }).length, 0);
  form.element = node;
  form.metadata.currentValue = '其他';
  assert.equal(matcher.matchEntriesToTargets(source, [form, school], 70, { confirmedBindings }).length, 0);
});
