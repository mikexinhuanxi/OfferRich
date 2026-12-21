import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';

const files = ['resume-schema.js', 'attachment-schema.js', 'content/matcher.js', 'content/page-dom.js', 'content/task-planner.js', 'content/site-mappings.js', 'content/recruitment-systems.js', 'content/control-adapters.js', 'content/content.js', 'content/floating-ui.js', 'message-protocol.js'];
const sources = Object.fromEntries(await Promise.all(files.map(async name => [name, await readFile(new URL('../' + name, import.meta.url), 'utf8')])));

test('旧注入清单缺少新模块时明确报错，补齐后可重新初始化且只注册一次监听', () => {
  let listeners = 0;
  const context = vm.createContext({ chrome: { runtime: { onMessage: { addListener() { listeners++; } } } } });
  for (const name of files.slice(0, 3)) vm.runInContext(sources[name], context);
  assert.throws(() => vm.runInContext(sources['content/content.js'], context), /模块未完整加载.*OfferControlAdapters/);
  assert.equal(context.__OfferSequentialAutofillLoaded, undefined);
  assert.equal(context.OfferAutofillRuntime, undefined);
  for (const name of files.slice(3, 8)) vm.runInContext(sources[name], context);
  vm.runInContext(sources['message-protocol.js'], context);
  vm.runInContext(sources['content/content.js'], context);
  assert.equal(typeof context.OfferAutofillRuntime.prepare, 'function');
  assert.equal(context.__OfferSequentialAutofillLoaded, true);
  vm.runInContext(sources['content/content.js'], context);
  assert.equal(listeners, 1);
});

test('引擎缺失时浮窗显示重新加载指引，不进入虚假的识别状态或标记初始化成功', () => {
  const notices = [];
  const context = vm.createContext({ document: {
    getElementById: () => notices[0],
    createElement: () => ({ style: {}, setAttribute() {} }),
    documentElement: { append: node => notices.push(node) }
  } });
  vm.runInContext(sources['content/floating-ui.js'], context);
  vm.runInContext(sources['content/floating-ui.js'], context);
  assert.equal(notices.length, 1);
  assert.match(notices[0].textContent, /重新加载.*刷新/);
  assert.equal(context.__OfferFloatingUiLoaded, undefined);
});

function statusHarness() {
  const messages = [];
  const nodes = new Map();
  const context = vm.createContext({
    root: { querySelector(selector) {
      if (!nodes.has(selector)) nodes.set(selector, { style: {}, textContent: '', disabled: false, dataset: {},
        querySelector: child => context.root.querySelector(selector + ' ' + child) });
      return nodes.get(selector);
    }, querySelectorAll(selector) { return [this.querySelector(selector)]; } },
    selectedPageSection: null, pickingSection: false, currentTab: 'auto',
    startError: '',
    statusLabels: status => status,
    renderDiagnostics() {}, updateReviewPanel() {}, updateUnusedProfileMarkers() {},
    setMessage: (text, error) => messages.push({ text, error })
  });
  const source = sources['content/floating-ui.js'];
  vm.runInContext(source.slice(source.indexOf('const escapeHtml ='), source.indexOf('function loadProfile(')), context);
  vm.runInContext(source.slice(source.indexOf('function applyStatus(status)'), source.indexOf('function setMessage(')), context);
  return { context, messages, nodes };
}

test('隐藏AI入口后，已启用的旧配置不自动勾选或发起语义请求', async () => {
  const messages = [];
  const choice = { checked: true, disabled: false, dataset: {}, closest() { return { hidden: true }; } };
  const badge = { classList: { toggle() {} } };
  const context = vm.createContext({
    root: { querySelector(selector) { return selector === '[data-use-ai]' ? choice : badge; } },
    aiStatus: {},
    async runtimeMessage(message) {
      messages.push(message.type);
      return { enabled: true, configured: true, provider: 'aliyun', model: 'qwen-plus' };
    },
    engine: { buildAiContext() { assert.fail('隐藏入口不应构建AI上下文'); } },
    setMessage() { assert.fail('隐藏入口不应显示AI进度'); }
  });
  const source = sources['content/floating-ui.js'];
  vm.runInContext(source.slice(source.indexOf('async function loadAiStatus()'), source.indexOf('function sectionMarkup(')), context);
  vm.runInContext(source.slice(source.indexOf('async function requestAiSemantics('), source.indexOf('async function fillManualValue(')), context);
  await context.loadAiStatus();
  assert.equal(choice.checked, false);
  assert.equal(choice.disabled, true);
  choice.checked = true;
  const options = await context.requestAiSemantics({ basicInfo: { name: '测试资料' } });
  assert.equal(options.useAiSemantics, false);
  assert.deepEqual(Array.from(options.aiMappings), []);
  assert.deepEqual(messages, ['OFFER_AI_STATUS']);
});

test('准备失败后底部展示错误原因并恢复开始按钮，不残留识别中提示', () => {
  const h = statusHarness();
  h.context.applyStatus({ status: 'stopped', currentLabel: '填写准备失败', failedFields: ['控件扫描失败'] });
  assert.deepEqual(h.messages.at(-1), { text: '控件扫描失败', error: true });
  assert.equal(h.nodes.get('[data-start]').disabled, false);
  assert.equal(h.nodes.get('[data-stop]').disabled, true);
});

test('启动异常会停止任务并在后续状态轮询中保留错误提示', async () => {
  const h = statusHarness();
  const stopped = { status: 'stopped', currentLabel: '已停止填写' };
  let stops = 0;
  h.context.engine = { stop() { stops++; return stopped; } };
  h.context.runAutofillPreparation = async () => { throw new Error('Extension context invalidated'); };
  const source = sources['content/floating-ui.js'];
  vm.runInContext(source.slice(source.indexOf('async function startAutofill()'), source.indexOf('async function runAutofillPreparation()')), h.context);
  await h.context.startAutofill();
  h.context.applyStatus(stopped);
  assert.equal(stops, 1);
  assert.match(h.messages.at(-1).text, /无法开始填写.*Extension context invalidated/);
  assert.equal(h.messages.at(-1).error, true);
});


test('国聘在浮窗滚动区外分组提示必填、核对及其他空白，等待保存时保持可见', () => {
  const h = statusHarness();
  const status = { status: 'running', dialogRun: { inline: true, awaitingClose: true, title: '工作/实习经历 · 第 2 条 · ',
    requiredBlanks: ['工作地区', '单位性质'], reviewLabels: ['所属行业'], otherBlanks: ['汇报对象', '<备注>'] } };
  h.context.applyStatus(status);
  const item = key => h.nodes.get('[data-guopin-' + key + ']');
  assert.equal(item('review').hidden, false);
  assert.equal(item('title').textContent, '工作/实习经历 · 第 2 条');
  assert.match(item('next').textContent, /核对.*补全必填项.*国聘「保存」.*自动继续/);
  assert.match(h.nodes.get('[data-guopin-required] span').innerHTML, /工作地区.*单位性质/);
  assert.match(h.nodes.get('[data-guopin-check] span').innerHTML, /所属行业/);
  assert.match(h.nodes.get('[data-guopin-other] span').innerHTML, /汇报对象.*&lt;备注&gt;/);
  assert.equal(item('more').open, false);
  item('more').open = true;
  item('list').scrollTop = 48;
  h.context.applyStatus({ ...status, status: 'paused' });
  assert.equal(item('more').open, true);
  assert.equal(item('list').scrollTop, 48);
  assert.match(item('next').textContent, /点插件「继续」/);
  assert.doesNotMatch(item('next').textContent, /自动继续/);
  h.context.applyStatus({ status: 'running', dialogRun: { ...status.dialogRun, title: '项目经历 · 第 1 条 · ', requiredBlanks: [], otherBlanks: [] } });
  assert.equal(item('required').hidden, true);
  assert.equal(item('more').hidden, true);
  assert.equal(item('more').open, false);
  assert.equal(item('list').scrollTop, 0);
  assert.ok(sources['content/floating-ui.js'].indexOf('class="gp-review"') < sources['content/floating-ui.js'].indexOf('class="panel auto-panel"'));
});

test('国聘即使没有空白也明确等待保存，切换页签不丢提醒，关闭、停止或普通弹窗时撤下', () => {
  const h = statusHarness();
  const dialogRun = { inline: true, awaitingClose: true, title: '基本信息 · ' };
  const panel = h.context.root.querySelector('[data-guopin-review]');
  h.context.currentTab = 'manual';
  h.context.applyStatus({ status: 'running', dialogRun });
  assert.equal(panel.hidden, false);
  assert.match(h.nodes.get('[data-guopin-next]').textContent, /核对.*国聘「保存」/);
  assert.equal(h.messages.length, 0);
  for (const status of [{ status: 'running', dialogRun: { ...dialogRun, awaitingClose: false } },
    { status: 'stopped', dialogRun }, { status: 'running', dialogRun: { ...dialogRun, inline: false } }, { status: 'completed' }]) {
    h.context.applyStatus(status);
    assert.equal(panel.hidden, true);
  }
});

test('国聘定位只调用查看入口，位置消失时提供明确反馈', () => {
  const h = statusHarness();
  const calls = [];
  h.context.engine = { locateGuopinItem(name) { calls.push(name); return name !== '旧字段'; } };
  const locate = guopinLocate => h.context.locateGuopinItem({ target: { closest: () => ({ dataset: { guopinLocate } }) } });
  locate('旧字段');
  assert.match(h.nodes.get('[data-guopin-error]').textContent, /未找到/);
  locate('单位名称');
  locate('');
  assert.equal(h.nodes.get('[data-guopin-error]').textContent, '');
  assert.deepEqual(calls, ['旧字段', '单位名称', '']);
});
test('半自动完成状态显示保存提醒和本分区未用字段，不把整体流程当作已保存', () => {
  const h = statusHarness();
  h.context.selectedPageSection = { id: 'chosen' };
  h.context.applyStatus({ status: 'completed', filled: 2, sectionRun: { pageTitle: '个人资料', resumeTitle: '基本信息' },
    unusedEntries: [{ itemIndex: 0, label: '手机号' }] });
  assert.match(h.messages.at(-1).text, /自行保存.*下一部分/);
  assert.match(h.nodes.get('[data-section-unused]').textContent, /手机号/);
  assert.equal(h.nodes.get('[data-section-start]').disabled, false);
});
test('国聘荣誉奖励区分保留和新写入，提示无奖项类别控件及奖牌对应其他', () => {
  const h = statusHarness();
  const sectionRun = { pageTitle: '荣誉奖励', resumeTitle: '获奖经历', guopinAward: true };
  const category = { key: 'award.0.category', label: '奖项类别', itemIndex: 0 };
  h.context.applyStatus({ status: 'completed', sectionRun, filled: 0, skippedExisting: 1,
    unusedEntries: [category, { key: 'award.0.name', label: '奖项名称', itemIndex: 0 }] });
  assert.match(h.messages.at(-1).text, /保留网页已有内容 1 项.*自行保存/);
  assert.doesNotMatch(h.messages.at(-1).text, /成功 0|未使用|已选「其他」/);
  assert.match(h.nodes.get('[data-section-unused]').textContent, /没有「奖项类别」输入框.*未写入「奖项名称」/);
  h.context.applyStatus({ status: 'completed', filled: 5, sectionRun: { ...sectionRun, medalAsOther: true }, unusedEntries: [category] });
  assert.match(h.messages.at(-1).text, /新写入 5 项.*获奖等级已选「其他」/);
  assert.doesNotMatch(h.nodes.get('[data-section-unused]').textContent, /奖项名称/);
  const dialogRun = { inline: true, awaitingClose: true, title: '荣誉奖励', medalAsOther: true };
  h.context.applyStatus({ status: 'running', dialogRun });
  assert.match(h.nodes.get('[data-guopin-next]').textContent, /获奖等级已选「其他」.*国聘「保存」/);
  h.context.applyStatus({ status: 'running', dialogRun: { ...dialogRun, medalAsOther: false } });
  assert.doesNotMatch(h.nodes.get('[data-guopin-next]').textContent, /已选「其他」/);
});
test('手动填写和投递记录的操作反馈不会被已结束任务的轮询覆盖', () => {
  const h = statusHarness();
  for (const tab of ['manual', 'bookmarks']) {
    h.context.currentTab = tab;
    h.context.applyStatus({ status: 'completed', filled: 2, unusedEntries: [{ label: '手机' }] });
    assert.equal(h.messages.length, 0);
    assert.equal(h.nodes.get('[data-filled]').textContent, '2');
  }
  h.context.currentTab = 'auto';
  h.context.applyStatus({ status: 'completed', filled: 2, unusedEntries: [{ label: '手机' }] });
  assert.match(h.messages.at(-1).text, /未用资料/);
});

test('半自动进度显示实际选择的记录序号', () => {
  const h = statusHarness();
  h.context.applyStatus({ status: 'completed', filled: 1,
    sectionRun: { pageTitle: '奖励信息', resumeTitle: '获奖经历', recordIndex: 1 } });
  assert.match(h.nodes.get('[data-section-run]').textContent, /获奖经历 · 第 2 条记录/);
});
test('自动与半自动两处进度、暂停和停止共享同一任务状态', () => {
  const h = statusHarness(); const second = new Map(); const root = h.context.root;
  root.querySelectorAll = selector => {
    if (!second.has(selector)) second.set(selector, { style: {}, textContent: '', disabled: false });
    return [root.querySelector(selector), second.get(selector)];
  };
  h.context.selectedPageSection = { id: 'chosen' };
  h.context.applyStatus({ status: 'paused', processed: 1, total: 2 });
  assert.equal(h.nodes.get('[data-progress]').textContent, '1 / 2');
  assert.equal(second.get('[data-progress]').textContent, '1 / 2');
  assert.equal(second.get('[data-pause]').textContent, '继续');
  assert.equal(second.get('[data-stop]').disabled, false);
  assert.equal(h.nodes.get('[data-section-start]').disabled, true);
  assert.equal(h.nodes.get('[data-pick-section]').disabled, true);
});

test('只在诊断区展示期间请求和渲染诊断详情', () => {
  const { context } = statusHarness();
  const source = sources['content/floating-ui.js'];
  const requested = [];
  let renders = 0;
  context.engine = { publicStatus({ diagnostics }) {
    requested.push(diagnostics);
    return { status: 'completed', fields: diagnostics ? [] : undefined };
  } };
  context.renderDiagnostics = () => renders++;
  vm.runInContext(source.slice(source.indexOf('function refreshVisibleStatus('), source.indexOf('async function show()')), context);
  const query = context.root.querySelector;
  for (const visible of [false, true, false]) {
    context.root.querySelector = selector => selector === '[data-diagnostics]:not([hidden])' ? visible : query(selector);
    context.refreshVisibleStatus();
  }
  assert.deepEqual(requested, [false, true, false]);
  assert.equal(renders, 1);
});

test('手动预览保留记录序号和转义，未用标记只在变化或重绘后更新', () => {
  const source = sources['content/floating-ui.js'];
  const preview = {}, badge = {};
  let updates = 0;
  const link = { dataset: { sectionLink: 'education' }, classList: { toggle() { updates++; } }, querySelector: () => badge };
  const entry = { sectionId: 'education', key: 'education.1.schoolName', itemIndex: 1, label: '学校' };
  const context = vm.createContext({
    profile: {}, RESUME_EDITOR_SCHEMA: [{ id: 'education', title: '教育', repeatable: true }, { id: 'other', title: '其他' }],
    buildProfileEntries: () => [{ ...entry, value: '<示例&学校>' }],
    root: { querySelector: key => key === '[data-resume-preview]' ? preview : {},
      querySelectorAll: key => key === '[data-section-link]' ? [link] : [] }
  });
  vm.runInContext(source.slice(source.indexOf('const escapeHtml ='), source.indexOf('function loadProfile('))
    + source.slice(source.indexOf('function sectionMarkup('), source.indexOf('function statusLabels(')), context);
  context.renderManualProfile();
  assert.match(preview.innerHTML, /第 2 条[^]*data-entry-key="education.1.schoolName"[^]*&lt;示例&amp;学校&gt;/);
  assert.match(preview.innerHTML, /暂无已填写内容/);
  const status = { status: 'completed', unusedEntries: [entry] };
  context.updateUnusedProfileMarkers(status);
  context.updateUnusedProfileMarkers(structuredClone(status));
  assert.equal(updates, 1);
  assert.equal(badge.textContent, '未用 1');
  assert.match(link.title, /第 2 条 · 学校/);
  context.renderManualProfile();
  context.updateUnusedProfileMarkers(status);
  assert.equal(updates, 2);
  context.updateUnusedProfileMarkers({ status: 'running' });
  assert.equal(badge.textContent, '');
});

test('进度统计保留已有值与未确认项分列，只有完成后才显示未用资料快捷入口', () => {
  const { context, nodes, messages } = statusHarness();
  const status = { status: 'running', processed: 3, total: 6, filled: 2, skippedExisting: 4, skipped: 5,
    failedCount: 1, failedFields: ['样例字段未确认'], unusedEntries: [{ key: 'basicInfo.0.name' }] };
  context.applyStatus(status);
  assert.equal(nodes.get('[data-filled]').textContent, '2');
  assert.equal(nodes.get('[data-preserved]').textContent, '4');
  assert.equal(nodes.get('[data-unconfirmed]').textContent, '1');
  assert.equal(nodes.get('[data-show-unused]').hidden, true);
  context.applyStatus({ ...status, status: 'completed' });
  assert.equal(nodes.get('[data-show-unused]').hidden, false);
  assert.match(nodes.get('[data-show-unused]').textContent, /未使用资料（1）/);
  assert.match(nodes.get('[data-status]').textContent, /请检查/);
  assert.equal(messages.at(-1).error, true);
  context.applyStatus({ status: 'completed', unusedEntries: [] });
  assert.equal(nodes.get('[data-show-unused]').hidden, true);
  assert.equal(nodes.get('[data-unconfirmed]').textContent, '0');
});
