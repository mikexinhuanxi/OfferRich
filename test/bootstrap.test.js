import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';

const files = ['resume-schema.js', 'attachment-schema.js', 'content/matcher.js', 'content/page-dom.js', 'content/task-planner.js', 'content/site-mappings.js', 'content/control-adapters.js', 'content/content.js', 'content/floating-ui.js', 'message-protocol.js'];
const sources = Object.fromEntries(await Promise.all(files.map(async name => [name, await readFile(new URL('../' + name, import.meta.url), 'utf8')])));

test('旧注入清单缺少新模块时明确报错，补齐后可重新初始化且只注册一次监听', () => {
  let listeners = 0;
  const context = vm.createContext({ chrome: { runtime: { onMessage: { addListener() { listeners++; } } } } });
  for (const name of files.slice(0, 3)) vm.runInContext(sources[name], context);
  assert.throws(() => vm.runInContext(sources['content/content.js'], context), /模块未完整加载.*OfferControlAdapters/);
  assert.equal(context.__OfferSequentialAutofillLoaded, undefined);
  assert.equal(context.OfferAutofillRuntime, undefined);
  for (const name of files.slice(3, 7)) vm.runInContext(sources[name], context);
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
      if (!nodes.has(selector)) nodes.set(selector, { style: {}, textContent: '', disabled: false });
      return nodes.get(selector);
    }, querySelectorAll(selector) { return [this.querySelector(selector)]; } },
    selectedPageSection: null, pickingSection: false,
    startError: '',
    statusLabels: status => status,
    renderDiagnostics() {}, updateReviewPanel() {}, updateUnusedProfileMarkers() {},
    setMessage: (text, error) => messages.push({ text, error })
  });
  const source = sources['content/floating-ui.js'];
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


test('半自动完成状态显示保存提醒和本分区未用字段，不把整体流程当作已保存', () => {
  const h = statusHarness();
  h.context.selectedPageSection = { id: 'chosen' };
  h.context.applyStatus({ status: 'completed', filled: 2, sectionRun: { pageTitle: '个人资料', resumeTitle: '基本信息' },
    unusedEntries: [{ itemIndex: 0, label: '手机号' }] });
  assert.match(h.messages.at(-1).text, /自行保存.*下一部分/);
  assert.match(h.nodes.get('[data-section-unused]').textContent, /手机号/);
  assert.equal(h.nodes.get('[data-section-start]').disabled, false);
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
