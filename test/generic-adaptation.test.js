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

function viewportNode(bounds, view) {
  return { isConnected: true, ownerDocument: { defaultView: view },
    getBoundingClientRect: () => bounds };
}
function viewportView() {
  return { innerWidth: 800, innerHeight: 600, getComputedStyle: node => node.style || {} };
}
test('滚动判断要求控件完整位于自身窗口，未知尺寸按需要滚动处理', () => {
  const view = viewportView();
  const bounds = { top: 10, left: 10, width: 100, height: 30 };
  const field = viewportNode(bounds, view);
  assert.equal(dom.inViewport(field), true);
  bounds.top = 580; assert.equal(dom.inViewport(field), false);
  bounds.top = 10; bounds.left = -1; assert.equal(dom.inViewport(field), false);
  bounds.left = 10; view.innerHeight = 0; assert.equal(dom.inViewport(field), false);
  view.innerHeight = 600; field.isConnected = false; assert.equal(dom.inViewport(field), false);
});
test('滚动判断考虑滚动容器的边框、缩放和裁切范围', () => {
  const view = viewportView();
  const bounds = { top: 100, left: 100, width: 50, height: 30 };
  const field = viewportNode(bounds, view);
  const container = viewportNode({ top: 80, left: 80, width: 204, height: 104 }, view);
  Object.assign(container, { style: { overflowY: 'auto', overflowX: 'hidden' },
    offsetWidth: 102, offsetHeight: 52, clientLeft: 1, clientTop: 1, clientWidth: 100, clientHeight: 50 });
  field.parentElement = container;
  assert.equal(dom.inViewport(field), true);
  bounds.top = 160; assert.equal(dom.inViewport(field), false);
  bounds.top = 100; bounds.left = 250; assert.equal(dom.inViewport(field), false);
});
test('开放Shadow内控件仍检查宿主外的滚动裁切', () => {
  const view = viewportView();
  const host = viewportNode({ top: 0, left: 0, width: 100, height: 50 }, view);
  Object.assign(host, { style: { overflow: 'hidden' }, clientWidth: 100, clientHeight: 50 });
  const field = viewportNode({ top: 60, left: 10, width: 50, height: 20 }, view);
  field.getRootNode = () => ({ host });
  assert.equal(dom.inViewport(field), false);
});
test('同源iframe要求内部控件和外部框架都在视口内，无法读取时保守滚动', () => {
  const top = viewportView(); const child = viewportView();
  const frameBounds = { top: 100, left: 100, width: 400, height: 300 };
  const frame = viewportNode(frameBounds, top); child.frameElement = frame;
  const bounds = { top: 20, left: 20, width: 100, height: 30 };
  const field = viewportNode(bounds, child);
  assert.equal(dom.inViewport(field), true);
  frameBounds.top = 500; assert.equal(dom.inViewport(field), false);
  frameBounds.top = 100; child.innerHeight = 40; assert.equal(dom.inViewport(field), false);
  child.innerHeight = 600;
  Object.defineProperty(child, 'frameElement', { get() { throw new Error('不可读取'); } });
  assert.equal(dom.inViewport(field), false);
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
  source[0] = { ...source[0], aliases: ['候选人昵称'] };
  source[1] = { ...source[1], aliases: ['候选人昵称'] };
  const field = target('候选人昵称');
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

function educationFields(specs) {
  return specs.map(([label, value = '', record, root = 'page', section]) => ({
    ...target(label), repeatGroupKey: record, sectionInstanceKey: section,
    metadata: { ...target(label).metadata, sectionContext: '教育经历', currentValue: value, rootContext: root }
  }));
}
const educationEntries = records => matcher.buildProfileEntries({ education: records }, schema);

test('结构模型记录 Section、Record、Field 及绑定来源，不带资料值', () => {
  const fields = educationFields([['学校', '', 'a'], ['专业', '', 'a'], ['学校', '', 'b'], ['专业', '', 'b']]);
  const source = educationEntries([{ schoolName: '甲大学', major: '计算机' }, { schoolName: '乙大学', major: '数学' }]);
  matcher.matchEntriesToTargets(source, fields);
  const graph = matcher.formStructure(fields);
  assert.equal(graph.length, 1); assert.equal(graph[0].records.length, 2);
  assert.deepEqual(graph[0].records.map(record => record.sourceRecord), ['education.0', 'education.1']);
  assert.deepEqual(graph[0].records[1].fields.map(field => field.sourceField), ['education.1.schoolName', 'education.1.major']);
  assert.equal(JSON.stringify(graph).includes('甲大学'), false);
});
test('部分字段无容器不推翻其余物理记录，也不按邻近位置跨记录绑定', () => {
  const fields = educationFields([['专业', '', 'a'], ['专业', '', 'b'], ['开始时间']]);
  const matches = matcher.matchEntriesToTargets(educationEntries([{ major: '计算机' }, { major: '数学' }]), fields);
  assert.deepEqual(matches.map(match => match.sourceKey), ['education.0.major', 'education.1.major']);
  assert.equal(fields[2].repeatSkip, true);
});
test('不同 iframe 使用同一记录键仍拆为独立记录', () => {
  const fields = educationFields([['专业', '', 'record', 'frame:a'], ['专业', '', 'record', 'frame:b']]);
  const matches = matcher.matchEntriesToTargets(educationEntries([{ major: '计算机' }, { major: '数学' }]), fields);
  assert.deepEqual(matches.map(match => match.entry.value), ['计算机', '数学']);
  assert.equal(matcher.formStructure(fields).length, 2);
});
test('同标题的独立分区保留实例边界，不把字段合进另一分区记录', () => {
  const fields = educationFields([['学校', '', null, 'page', 'first'], ['专业', '', null, 'page', 'second']]);
  const matches = matcher.matchEntriesToTargets(educationEntries([{ schoolName: '甲大学', major: '计算机' }]), fields);
  assert.deepEqual(matches.map(match => match.entry.fieldId), ['schoolName']);
  assert.equal(fields[1].repeatSkip, true);
});
test('已有经历顺序颠倒时整组随证据绑定而非按网页序号', () => {
  const fields = educationFields([['学校', '乙大学', 'a'], ['专业', '', 'a'], ['学校', '甲大学', 'b'], ['专业', '', 'b']]);
  const matches = matcher.matchEntriesToTargets(educationEntries([{ schoolName: '甲大学', major: '计算机' }, { schoolName: '乙大学', major: '数学' }]), fields);
  assert.deepEqual(matches.map(match => match.entry.value), ['乙大学', '数学', '甲大学', '计算机']);
});
test('同段学校与专业分别指向不同资料时整段跳过', () => {
  const fields = educationFields([['学校', '甲大学', 'a'], ['专业', '数学', 'a']]);
  assert.equal(matcher.matchEntriesToTargets(educationEntries([{ schoolName: '甲大学', major: '计算机' }, { schoolName: '乙大学', major: '数学' }]), fields).length, 0);
  assert.ok(fields.every(field => field.repeatSkip));
});
test('两个网页记录争用同一资料时不将次优资料塞给后一条，也不挪给空记录', () => {
  const fields = educationFields([['学校', '甲大学', 'a'], ['学校', '甲大学', 'b'], ['学校', '', 'c']]);
  const matches = matcher.matchEntriesToTargets(educationEntries([{ schoolName: '甲大学' }, { schoolName: '乙大学' }]), fields);
  assert.deepEqual(matches.map(match => match.entry.value), ['乙大学']);
  assert.ok(fields.slice(0, 2).every(field => field.repeatSkip));
});
test('缺少记录边界的日期不能绕过结构绑定由 AI 猜选', () => {
  const fields = educationFields([['开始时间']]);
  const source = educationEntries([{ dateRange: { startDate: '2020-09-01' } }]);
  const rules = matcher.matchEntriesToTargets(source, fields);
  const merged = matcher.mergeAiMappings(source, fields, rules, [{ targetIndex: 0, entryKey: 'education.0.dateRange.startDate', confidence: 1 }]);
  assert.equal(merged.length, 0); assert.equal(fields[0].repeatSkip, true);
});
test('结构重扫不会沿用已变更的网页记录绑定', () => {
  const source = educationEntries([{ schoolName: '甲大学' }, { schoolName: '乙大学' }]);
  const fields = educationFields([['学校', '甲大学', 'a']]);
  matcher.matchEntriesToTargets(source, fields);
  assert.equal(fields[0].structure.sourceRecord, 'education.0');
  fields[0].metadata.currentValue = '乙大学';
  matcher.matchEntriesToTargets(source, fields);
  assert.equal(fields[0].structure.sourceRecord, 'education.1');
});

test('两个重复开始日期不冒充开始和结束双证据', () => {
  const fields = educationFields([['开始时间', '2020-09-01', 'a'], ['开始时间', '2020-09-01', 'a']]);
  const source = educationEntries([{ dateRange: { startDate: '2020-09-01', endDate: '2024-06-30' } }]);
  assert.equal(matcher.matchEntriesToTargets(source, fields).length, 0);
});

test('旧映射不能绕过明确含义，把自我介绍代填为兴趣爱好', () => {
  const source = matcher.buildProfileEntries({ selfIntroduction: { content: '测试介绍' } }, schema);
  const field = target('兴趣爱好');
  const rule = mappings.makeRule('https://example.test/apply', [field], field, source[0]);
  assert.equal(matcher.matchEntriesToTargets(source, [field], 70, { localRules: [rule] }).length, 0);
});

test('旧映射不能绕过特长与兴趣爱好的独立字段边界', () => {
  for (const [profile, label] of [[{ hobbies: '摄影' }, '特长'], [{ specialties: '钢琴演奏' }, '兴趣爱好']]) {
    const source = entries(profile);
    const field = target(label);
    const rule = mappings.makeRule('https://example.test/apply', [field], field, source[0]);
    assert.equal(matcher.matchEntriesToTargets(source, [field], 70, { localRules: [rule] }).length, 0);
  }
});

test('普通节点无须查找插件祖先，原地挂载的开放组件仍能发现', () => {
  let lookups = 0;
  const nodes = Array.from({ length: 1000 }, () => ({ ...node(), closest() { lookups++; } }));
  const root = { querySelectorAll: () => nodes };
  assert.equal(dom.snapshot(root).roots.length, 1);
  assert.equal(lookups, 0);
  nodes[42].shadowRoot = node();
  assert.equal(dom.snapshot(root).roots[1].root, nodes[42].shadowRoot);
  assert.equal(lookups, 1);
});

test('旧网站记忆不能覆盖当前视觉标题、歧义和独立国籍问题', () => {
  const source = entries({ email: 'test@example.test' });
  const field = target('');
  const rule = mappings.makeRule('https://example.test/apply', [field], field, source[0]);
  for (const visualLabel of ['手机号', '国籍', '邮箱']) {
    Object.assign(field.metadata, { visualLabel, labelAmbiguous: visualLabel === '邮箱' });
    assert.equal(matcher.matchEntriesToTargets(source, [field], 70, { localRules: [rule] }).length, 0);
  }
});
