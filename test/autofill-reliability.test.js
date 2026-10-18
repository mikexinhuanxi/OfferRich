import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';

const scripts = await Promise.all(['message-protocol.js', 'resume-schema.js', 'attachment-schema.js', 'content/matcher.js', 'content/page-dom.js', 'content/task-planner.js', 'content/site-mappings.js', 'content/control-adapters.js', 'content/content.js'].map(path => readFile(new URL(`../${path}`, import.meta.url), 'utf8')));

// 执行真实脚本；仅替代浏览器边界和时钟，不替代匹配、填写或任务循环。
function harness() {
  let now = 0;
  let tick = () => {};
  let timerId = 0;
  const timers = new Set();
  const nodes = new Map();
  const panels = [];
  const options = [];
  const overlayNode = { textContent: '' };
  const overlay = { isConnected: true, shadowRoot: { querySelector: () => overlayNode } };
  class Element {
    constructor(attrs = {}) {
      this.attrs = attrs; this.style = {}; this.isConnected = true; this.visible = true;
      this.textContent = ''; this.children = []; this.parentElement = null; this.className = attrs.class || '';
      this.tagName = 'DIV'; this.events = []; this.clicks = 0;
    }
    getAttribute(name) { return this.attrs[name] ?? null; }
    hasAttribute(name) { return name in this.attrs; }
    getBoundingClientRect() { return { top: 0, left: 0, width: this.visible ? 100 : 0, height: this.visible ? 30 : 0 }; }
    matches(selector) {
      return selector.split(',').some(part => {
        const s = part.trim();
        if (s === '*') return true;
        if (/^[a-z][a-z0-9-]*$/i.test(s)) return this.tagName === s.toUpperCase();
        if (s === 'input') return this.tagName === 'INPUT';
        if (s.startsWith('input:not(')) return this.tagName === 'INPUT'
          && ![...s.matchAll(/:not\(\[type="([^"]+)"\]\)/g)].some(match => this.type === match[1]);
        if (s === 'select') return this.tagName === 'SELECT';
        if (s === 'textarea') return this.tagName === 'TEXTAREA';
        if (s.startsWith('.')) return this.className.split(' ').includes(s.slice(1));
        const classContains = s.match(/^\[class\*=['"]([^'"]+)['"]\]$/);
        if (classContains) return this.className.includes(classContains[1]);
        const attr = s.match(/^\[([\w-]+)(?:=['"]?([^\]'"=]+)['"]?)?\]$/);
        return attr ? this.hasAttribute(attr[1]) && (!attr[2] || this.getAttribute(attr[1]) === attr[2]) : false;
      });
    }
    querySelectorAll(selector) {
      if (selector.includes(':scope >')) return this.children.filter(child => child.matches(selector.replaceAll(':scope >', '')));
      return this.children.flatMap(child => [...(child.matches(selector) ? [child] : []), ...child.querySelectorAll(selector)]);
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    closest(selector) { for (let n = this; n; n = n.parentElement) if (n.matches(selector)) return n; return null; }
    contains(node) { return node === this || this.children.some(child => child.contains(node)); }
    append(child) { child.parentElement = this; this.children.push(child); }
    getRootNode() { return this.ownerDocument || document; }
    compareDocumentPosition(other) {
      const all = document.body.querySelectorAll('*');
      const a = all.indexOf(this); const b = all.indexOf(other);
      return a < 0 || b < 0 || a === b ? 0 : a < b ? 4 : 2;
    }
    focus() {} scrollIntoView() {}
    dispatchEvent(event) { this.events.push(event.type); this.onEvent?.(event); return true; }
    click() { this.clicks++; this.onClick?.(); }
  }
  class Input extends Element {
    constructor(attrs = {}) { super(attrs); this.tagName = 'INPUT'; this._value = ''; this.type = attrs.type || 'text'; }
    get value() { return this._value; }
    set value(value) { this._value = String(value); }
  }
  class Select extends Input { constructor(attrs) { super(attrs); this.tagName = 'SELECT'; } }
  class Textarea extends Input { constructor(attrs) { super(attrs); this.tagName = 'TEXTAREA'; } }
  const document = {
    getElementById: id => id === 'offer-sequential-autofill-overlay' ? overlay : nodes.get(id) || null,
    querySelectorAll: selector => selector.includes('role="option"') ? options : selector.includes('listbox') || selector.includes('dropdown') || selector.includes('cascader') ? panels : [],
    querySelector: () => null,
    body: new Element(),
  };
  const context = vm.createContext({
    console, URL, location: { href: 'https://example.test/apply' }, AbortController, Event, MouseEvent: Event, KeyboardEvent: Event,
    HTMLInputElement: Input, HTMLSelectElement: Select, HTMLTextAreaElement: Textarea,
    chrome: { runtime: { onMessage: { addListener() {} } }, storage: { local: { get(_keys, cb) { cb({}); }, set(_data, cb) { cb(); } } } }, document,
    Date: class extends Date { static now() { return now; } },
    window: {
      getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1' }),
      setTimeout(fn, ms) { const id = ++timerId; timers.add(id); queueMicrotask(() => { if (!timers.delete(id)) return; now += ms; tick(ms); fn(); }); return id; },
      clearTimeout(id) { timers.delete(id); }, scrollY: 0, scrollX: 0,
    },
  });
  for (const source of scripts.slice(0, -1)) vm.runInContext(source, context);
  const expose = 'globalThis.testApi = {activeFormDialog, formDialogForElement, dialogEntryPoints, dialogRecordIndexes, runDialogSequence, waitForDialogClose, configureSequentialRun, selectSection, startSection, scopedEntries, scopedTargets, validateSectionScope, beforeWrite, sectionContains, proxyChoiceControl, formattedDateInput, dateFormatHint, metadataFor, refreshCurrentAnalysis, acknowledgeVerifiedWrite, analysisIsCurrent, ensureRepeatableTargets, resolveCurrentTaskTarget, findRepeatableAddControl, reviewDeleteControl, reviewDelete, waitForRepeatableRefresh, runtime, pendingRepeatableEntries, repeatGroupKeyForElement, fillTarget, fillCustomCombobox, targetReflectsValue, waitForValueReflection, hasExistingValue, runSequentially, publicStatus, stop, pause, resume, navigateCalendar, analyze, collectTargets, createCalendarScope, visibleCalendar, dateGranularity, findCalendarPeriod, fillCustomDatePicker, findCalendarDay, dateRangeLabel, focusField, rememberField, retryField};';
  vm.runInContext(scripts.at(-1).replace(/\}\)\(\);\s*$/, `${expose}\nglobalThis.testApi.refreshTaskQueue = refreshTaskQueue;\n})();`), context);
  function target(element, kind = 'input') { return { element, elements: [element], kind, metadata: { inputType: element.type } }; }
  return { context, api: context.testApi, matcher: context.OfferFieldMatcher, Element, Input, Select, Textarea, target, nodes, panels, options, elapsed: () => now, setTick(fn) { tick = fn; } };
}

test('单页应用切换到其他表单后，旧任务在写入前停止', async () => {
  const h = harness();
  const input = new h.Input();
  const operation = { controller: new AbortController(), automatic: true,
    pageScope: h.context.OfferSiteMappings.executionScope(h.context.location.href) };
  h.context.location.href = 'https://example.test/apply#/other';
  await assert.rejects(h.api.fillTarget(h.target(input), { value: '不应写入', fieldType: 'text' }, operation), /页面已切换/);
  assert.equal(input.value, '');
  assert.equal(operation.controller.signal.aborted, true);
});

for (const [wanted, actual] of [['123456', '123'], ['同意', '不同意'], ['北京大学', '北京大学医学部'], ['a.b@example.com', 'ab@example.com']]) {
  test(`值比较不能把 ${wanted} 与 ${actual} 当作相等`, () => {
    assert.equal(harness().matcher.valueMatches(wanted, actual), false);
  });
}
test('值比较保留明确枚举和行政区后缀等价', () => {
  const { valueMatches } = harness().matcher;
  assert.equal(valueMatches('CET-6（六级）', '英语六级'), true);
  assert.equal(valueMatches('河北省', '河北'), true);
  assert.equal(valueMatches('邯郸市', '邯郸'), true);
  assert.equal(valueMatches('市中区', '市中'), false);
});
test('已有数字零必须保留', () => {
  const h = harness(); const input = new h.Input({ type: 'number' }); input.value = '0';
  assert.equal(h.api.hasExistingValue(h.target(input)), true);
});
test('搜索框中输入了关键字不等于已选中下拉选项', () => {
  const h = harness(); const input = new h.Input({ role: 'combobox' }); input.value = '北京大学';
  assert.equal(h.api.targetReflectsValue(h.target(input, 'combobox'), '北京大学'), false);
});
test('普通输入必须检查实际值，不能拿父容器文字证明成功', () => {
  const h = harness(); const input = new h.Input(); input.textContent = '123456'; input.value = '123';
  assert.equal(h.api.targetReflectsValue(h.target(input), '123456'), false);
});
test('网页校验不通过不能计为成功', () => {
  const h = harness(); const input = new h.Input({ 'aria-invalid': 'true' }); input.value = '123456';
  assert.equal(h.api.targetReflectsValue(h.target(input), '123456'), false);
});
test('值必须保持稳定，不能在随后被页面清空时提前成功', async () => {
  const h = harness(); const input = new h.Input(); input.value = '123456';
  h.setTick(() => { input.value = ''; });
  assert.equal(await h.api.waitForValueReflection(h.target(input), '123456', 300), false);
});
test('下拉选择只使用 aria-controls 关联的面板', async () => {
  const h = harness(); const input = new h.Input({ role: 'combobox', 'aria-controls': 'own-panel' });
  const wrongPanel = new h.Element({ role: 'listbox' }); const ownPanel = new h.Element({ role: 'listbox' });
  const wrong = new h.Element({ role: 'option' }); const right = new h.Element({ role: 'option' });
  wrong.textContent = right.textContent = '北京大学'; wrongPanel.append(wrong); ownPanel.append(right);
  h.panels.push(wrongPanel, ownPanel); h.options.push(wrong, right); h.nodes.set('own-panel', ownPanel);
  right.onClick = () => { input.attrs['aria-valuetext'] = '北京大学'; };
  await h.api.fillCustomCombobox(h.target(input, 'combobox'), '北京大学');
  assert.equal(wrong.clicks, 0); assert.equal(right.clicks, 1);
});
test('多个无归属的已打开面板不能猜选', async () => {
  const h = harness(); const input = new h.Input({ role: 'combobox' });
  for (let i = 0; i < 2; i++) {
    const panel = new h.Element({ role: 'listbox' }); const option = new h.Element({ role: 'option' });
    option.textContent = '北京大学'; panel.append(option); h.panels.push(panel); h.options.push(option);
  }
  assert.equal(await h.api.fillCustomCombobox(h.target(input, 'combobox'), '北京大学'), false);
  assert.equal(h.options.reduce((n, option) => n + option.clicks, 0), 0);
});
function task(h, input) {
  return { target: h.target(input), entry: { key: 'basicInfo.0.name', value: '资料姓名', fieldType: 'text', sectionTitle: '基本信息', label: '姓名' } };
}
test('扫描后出现的已有值，在执行前再次检查并跳过', async () => {
  const h = harness(); const input = new h.Input(); const pending = task(h, input);
  input.value = '用户刚输入'; Object.assign(h.api.runtime, { tasks: [pending], status: 'running', overwrite: false });
  await h.api.runSequentially();
  assert.equal(input.value, '用户刚输入'); assert.equal(h.api.runtime.skippedExisting, 1); assert.equal(h.api.runtime.filled, 0);
});
test('滚动等待期间填入的内容也不能覆盖', async () => {
  const h = harness(); const input = new h.Input();
  Object.assign(h.api.runtime, { tasks: [task(h, input)], status: 'running', overwrite: false });
  h.setTick(() => { if (!input.value) input.value = '用户刚输入'; });
  await h.api.runSequentially();
  assert.equal(input.value, '用户刚输入'); assert.equal(h.api.runtime.skippedExisting, 1);
});
test('停止等待中的任务后不能继续写入，也不记录填写失败', async () => {
  const h = harness(); const input = new h.Input();
  Object.assign(h.api.runtime, { tasks: [task(h, input)], status: 'running' });
  h.setTick(() => h.api.stop());
  await h.api.runSequentially();
  assert.equal(input.value, ''); assert.equal(h.api.runtime.failedFields.length, 0); assert.equal(h.api.runtime.status, 'stopped');
});
test('失败总数独立于最近六条摘要', () => {
  const h = harness(); h.api.runtime.failedFields = Array.from({ length: 10 }, (_, index) => `失败 ${index}`);
  const status = h.api.publicStatus();
  assert.equal(status.failedCount, 10); assert.equal(status.failedFields.length, 6);
});

test('停止准备流程不能返回可继续填写的状态', async () => {
  const h = harness();
  const pending = h.context.OfferAutofillRuntime.prepare({ basicInfo: { name: '资料姓名' } });
  h.api.stop();
  assert.equal((await pending).status, 'stopped');
});
test('准备阶段停止后，旧 operationId 不能重新启动填写', async () => {
  const h = harness(); const engine = h.context.OfferAutofillRuntime;
  const prepared = await engine.prepare({ basicInfo: { name: '资料姓名' } });
  assert.equal(typeof prepared.operationId, 'number');
  h.api.stop();
  assert.equal((await engine.start({}, { operationId: prepared.operationId })).status, 'stopped');
});
test('用户显式覆盖仍然可以替换已有值', async () => {
  const h = harness(); const input = new h.Input(); input.value = '旧值';
  Object.assign(h.api.runtime, { tasks: [task(h, input)], status: 'running', overwrite: true });
  await h.api.runSequentially();
  assert.equal(input.value, '资料姓名'); assert.equal(h.api.runtime.filled, 1);
});
test('手动填写不受上一次自动任务停止状态影响', async () => {
  const h = harness(); const input = new h.Input(); h.api.stop();
  assert.equal(await h.api.fillTarget(h.target(input), task(h, input).entry), true);
  assert.equal(input.value, '资料姓名');
});
test('等待禁用控件时停止，启用后也不再填写', async () => {
  const h = harness(); const input = new h.Input(); input.disabled = true;
  Object.assign(h.api.runtime, { tasks: [task(h, input)], status: 'running' });
  let elapsed = 0;
  h.setTick(ms => { elapsed += ms; if (elapsed >= 200) { input.disabled = false; h.api.stop(); } });
  await h.api.runSequentially();
  assert.equal(input.value, ''); assert.equal(h.api.runtime.failedFields.length, 0);
});
test('原生 month 按月写入并验证，完整日期仍要求日期完整', async () => {
  const h = harness(); const input = new h.Input({ type: 'month' });
  assert.equal(await h.api.fillTarget(h.target(input), { value: '2020-09-18', fieldType: 'date' }), true);
  assert.equal(input.value, '2020-09');
  input.type = 'date';
  assert.equal(h.api.targetReflectsValue(h.target(input), '2020-09-18'), false);
});
test('日期格式归一化可以接受同一天，但不接受同年不同月', () => {
  const h = harness(); const input = new h.Input(); const target = { ...h.target(input), expectedFieldType: 'date' };
  input.value = '2020/9/18'; assert.equal(h.api.targetReflectsValue(target, '2020-09-18'), true);
  input.value = '2020/8/18'; assert.equal(h.api.targetReflectsValue(target, '2020-09-18'), false);
});
test('长文本保留正文标点，少字不能算成功', () => {
  const h = harness(); const input = new h.Textarea(); input.value = '完成A项目';
  assert.equal(h.api.targetReflectsValue(h.target(input, 'textarea'), '完成A、B项目'), false);
});

test('单选组的显示标签与内部值分开匹配', async () => {
  const h = harness(); const wrapper = new h.Element();
  const radio = new h.Input({ type: 'radio' }); radio.value = 'M'; radio.labels = [{ textContent: '男' }];
  wrapper.append(radio); radio.onClick = () => { radio.checked = true; };
  assert.equal(await h.api.fillTarget(h.target(radio, 'radio'), { value: '男', fieldType: 'radio' }), true);
  assert.equal(radio.checked, true);
});
test('Ant 下拉框读取组件内的选中标签，不能只停在搜索 input', () => {
  const h = harness(); const component = new h.Element({ class: 'ant-select' });
  const input = new h.Input({ role: 'combobox' }); const selected = new h.Element({ class: 'ant-select-selection-item' });
  selected.textContent = '北京大学'; component.append(input); component.append(selected);
  assert.equal(h.api.targetReflectsValue(h.target(input, 'combobox'), '北京大学'), true);
});
test('只有本次新打开的唯一面板可作为无 ARIA 的回退', async () => {
  const h = harness(); const input = new h.Input({ role: 'combobox' });
  const other = new h.Element({ role: 'listbox' }); h.panels.push(other);
  const panel = new h.Element({ role: 'listbox' }); panel.visible = false; h.panels.push(panel);
  const option = new h.Element({ role: 'option' }); option.textContent = '北京大学'; panel.append(option); h.options.push(option);
  input.onClick = () => { panel.visible = true; };
  option.onClick = () => { input.attrs['aria-valuetext'] = '北京大学'; };
  assert.equal(await h.api.fillCustomCombobox(h.target(input, 'combobox'), '北京大学'), true);
  assert.equal(option.clicks, 1);
});
test('等待远程选项时停止后不能点击后来出现的选项', async () => {
  const h = harness(); const input = new h.Input({ role: 'combobox', 'aria-controls': 'panel' });
  const panel = new h.Element({ role: 'listbox' }); const option = new h.Element({ role: 'option' }); option.textContent = '资料姓名';
  h.nodes.set('panel', panel); h.panels.push(panel); input.onClick = () => { h.setTick(() => { panel.append(option); h.api.stop(); }); };
  Object.assign(h.api.runtime, { tasks: [{ ...task(h, input), target: h.target(input, 'combobox') }], status: 'running' });
  await h.api.runSequentially();
  assert.equal(option.clicks, 0); assert.equal(input.value, ''); assert.equal(h.api.runtime.failedFields.length, 0);
});
test('同一面板有重复匹配项时也不盲选', async () => {
  const h = harness(); const input = new h.Input({ role: 'combobox', 'aria-controls': 'panel' });
  const panel = new h.Element({ role: 'listbox' }); h.nodes.set('panel', panel);
  for (let i = 0; i < 2; i++) { const option = new h.Element({ role: 'option' }); option.textContent = '北京大学'; panel.append(option); }
  assert.equal(await h.api.fillCustomCombobox(h.target(input, 'combobox'), '北京大学'), false);
  assert.equal(panel.children.reduce((sum, node) => sum + node.clicks, 0), 0);
});
test('自动停止后重新准备，旧任务的结束不能覆盖新任务状态', async () => {
  const h = harness(); const engine = h.context.OfferAutofillRuntime;
  const old = engine.prepare({ basicInfo: { name: '旧资料' } }); h.api.stop();
  const current = engine.prepare({ basicInfo: { name: '新资料' } });
  const [oldStatus, newStatus] = await Promise.all([old, current]);
  assert.equal(oldStatus.status, 'stopped'); assert.equal(newStatus.status, 'prepared');
  assert.equal(engine.publicStatus().operationId, newStatus.operationId);
  assert.equal(engine.publicStatus().status, 'prepared');
});

test('日历翻年等待中停止后不能继续翻页', async () => {
  const h = harness(); const calendar = new h.Element(); const nextYear = new h.Element(); let year = 2020;
  calendar.querySelector = selector => selector.includes('year-select') ? { textContent: String(year) } : nextYear;
  nextYear.onClick = () => { year++; };
  h.setTick(() => h.api.stop());
  await assert.rejects(h.api.navigateCalendar(calendar, { year: 2026, month: 9, day: 1 }, { automatic: true }), { name: 'AbortError' });
  assert.equal(nextYear.clicks, 1);
});
test('省市区逐级选择中停止后不能再点下一级', async () => {
  const h = harness(); const input = new h.Input({ role: 'combobox', 'aria-controls': 'panel' });
  const panel = new h.Element({ role: 'listbox' }); const province = new h.Element({ role: 'option' }); const city = new h.Element({ role: 'option' });
  province.textContent = '河北省'; city.textContent = '邯郸市'; panel.append(province); h.nodes.set('panel', panel);
  province.onClick = () => { panel.append(city); h.setTick(() => h.api.stop()); };
  await assert.rejects(h.api.fillTarget(h.target(input, 'combobox'), { value: '河北省邯郸市', regionParts: ['河北省', '邯郸市'], fieldType: 'region', fieldId: 'nativePlace' }, { automatic: true }), { name: 'AbortError' });
  assert.equal(province.clicks, 1); assert.equal(city.clicks, 0);
});
test('暂停期间不执行后续点击，继续后可以完成', async () => {
  const h = harness(); const input = new h.Input();
  Object.assign(h.api.runtime, { tasks: [task(h, input)], status: 'running' });
  let ticks = 0;
  h.setTick(() => { ticks++; if (ticks === 1) h.api.pause(); if (ticks > 1 && ticks < 5) assert.equal(input.value, ''); if (ticks === 5) h.api.resume(); });
  await h.api.runSequentially();
  assert.equal(input.value, '资料姓名'); assert.equal(h.api.runtime.filled, 1);
});

test('搜索下拉只发送输入事件，不能提前 blur 关闭候选面板', async () => {
  const h = harness(); const input = new h.Input({ role: 'combobox', 'aria-controls': 'panel' });
  const panel = new h.Element({ role: 'listbox' }); h.nodes.set('panel', panel);
  const option = new h.Element({ role: 'option' }); option.textContent = '北京大学';
  input.onEvent = event => { if (event.type === 'input') panel.append(option); else if (event.type === 'blur') panel.visible = false; };
  option.onClick = () => { input.attrs['aria-valuetext'] = '北京大学'; };
  assert.equal(await h.api.fillCustomCombobox(h.target(input, 'combobox'), '北京大学'), true);
  assert.equal(input.events.includes('blur'), false);
});
test('地区最终显示异步更新时等待完整路径确认', async () => {
  const h = harness(); const input = new h.Input({ role: 'combobox', 'aria-controls': 'panel' });
  const panel = new h.Element({ role: 'listbox' }); const province = new h.Element({ role: 'option' }); const city = new h.Element({ role: 'option' });
  province.textContent = '河北省'; city.textContent = '邯郸市'; panel.append(province); h.nodes.set('panel', panel);
  province.onClick = () => { panel.append(city); input.attrs['aria-valuetext'] = '河北省'; };
  city.onClick = () => { let elapsed = 0; h.setTick(ms => { elapsed += ms; if (elapsed >= 220) input.attrs['aria-valuetext'] = '河北省 / 邯郸市'; }); };
  assert.equal(await h.api.fillTarget(h.target(input, 'combobox'), { value: '河北省邯郸市', regionParts: ['河北省', '邯郸市'], fieldType: 'region', fieldId: 'nativePlace' }), true);
});

test('等待下拉结果时原字段被移除，不点击迟到的选项', async () => {
  const h = harness(); const input = new h.Input({ role: 'combobox', 'aria-controls': 'panel' });
  const panel = new h.Element({ role: 'listbox' }); const option = new h.Element({ role: 'option' }); option.textContent = '资料姓名'; h.nodes.set('panel', panel);
  input.onClick = () => { h.setTick(() => { input.isConnected = false; if (!panel.children.length) panel.append(option); }); };
  Object.assign(h.api.runtime, { tasks: [{ ...task(h, input), target: h.target(input, 'combobox') }], status: 'running' });
  await h.api.runSequentially();
  assert.equal(option.clicks, 0); assert.equal(h.api.runtime.filled, 0);
});

test('旧复核 AI 结果不能继续一个后来开始的新复核流程', async () => {
  const h = harness(); const engine = h.context.OfferAutofillRuntime;
  const old = await engine.prepare({}); h.api.stop();
  const current = await engine.prepare({});
  Object.assign(h.api.runtime, { status: 'reviewing', profile: {}, review: { items: [], index: 0 } });
  const result = await engine.continueReview({ operationId: old.operationId });
  assert.equal(result.status, 'stopped');
  assert.equal(engine.publicStatus().status, 'reviewing');
  assert.equal(engine.publicStatus().operationId, current.operationId);
});

function applicationPage(h, fields) {
  h.context.document.querySelectorAll = selector => selector === '*' || selector.includes('input:not') ? fields.filter(field => field.visible) : [];
  h.api.runtime.profile = { basicInfo: { name: '样例', phone: '13800000000' } };
  h.api.runtime.options = { overwrite: false };
  h.api.runtime.delay = 300;
  h.api.runtime.status = 'running';
}

function observePage(h) {
  const observers = new Set();
  const created = [];
  h.context.MutationObserver = class {
    constructor(callback) { this.callback = callback; this.records = []; this.observations = new Map(); created.push(this); }
    observe(node, options) { observers.add(this); this.observations.set(node, options); }
    disconnect() { observers.delete(this); }
    takeRecords() { return this.records.splice(0); }
  };
  const mutate = (record, deliver = false) => {
    for (const observer of [...observers]) {
      const kind = record.type === 'attributes' ? 'attributes' : record.type === 'characterData' ? 'characterData' : 'childList';
      const element = record.target.parentElement && record.target.nodeType === 3 ? record.target.parentElement : record.target;
      if (![...observer.observations].some(([node, options]) => options[kind]
        && (kind !== 'attributes' || !options.attributeFilter || options.attributeFilter.includes(record.attributeName))
        && (node === record.target || options.subtree && (node === h.context.document || node.contains?.(element))))) continue;
      if (deliver) observer.callback([record]); else observer.records.push(record);
    }
  };
  mutate.created = created;
  mutate.active = () => [...observers];
  return mutate;
}

function regionalPage(h) {
  const doc = h.context.document;
  let rootQueries = 0;
  doc.querySelectorAll = selector => { rootQueries++; return doc.body.querySelectorAll(selector); };
  doc.contains = node => doc.body.contains(node);
  const loadHandlers = new Set();
  doc.addEventListener = (type, handler) => { if (type === 'load') loadHandlers.add(handler); };
  doc.removeEventListener = (type, handler) => { if (type === 'load') loadHandlers.delete(handler); };
  function section(title) {
    const scope = new h.Element(); const heading = new h.Element(); heading.tagName = 'H2'; heading.textContent = title;
    scope.append(heading); doc.body.append(scope); return { scope, heading };
  }
  function field(scope, label, value = '') {
    const row = new h.Element({ class: 'field' }); const text = new h.Element(); text.tagName = 'LABEL'; text.textContent = label;
    const input = new h.Input({ 'aria-label': label }); input.labels = [text]; input.value = value;
    row.append(text); row.append(input); scope.append(row); return input;
  }
  const basic = section('基本信息'); const education = section('教育经历');
  const name = field(basic.scope, '姓名');
  const record = new h.Element({ class: 'education-record' }); education.scope.append(record);
  const school = field(record, '学校名称'); const major = field(record, '专业名称');
  Object.assign(h.api.runtime, { profile: { basicInfo: { name: '样例', phone: '13800000000' },
    education: [{ schoolName: '甲大学', major: '计算机' }] }, options: { overwrite: false }, delay: 0, status: 'running' });
  return { basic, education, name, school, major, record, section, field,
    resetQueries: () => { rootQueries = 0; }, rootQueries: () => rootQueries,
    load: () => { for (const handler of [...loadHandlers]) handler(); } };
}

test('局部新增字段只采集基本信息，教育字段复用并保留全局匹配', () => {
  const h = harness(); const mutate = observePage(h); const page = regionalPage(h);
  const first = h.api.analyze(h.api.runtime.profile);
  assert.equal(first.targets.length, 3);
  const phone = page.field(page.basic.scope, '手机号码');
  mutate({ type: 'childList', target: page.basic.scope, addedNodes: [phone.parentElement], removedNodes: [] });
  page.resetQueries();
  const next = h.api.refreshCurrentAnalysis();
  assert.equal(page.rootQueries(), 0, '局部刷新不能重新查询全页控件或分区');
  assert.equal(h.api.runtime.timing.fullAnalysisCount, 1); assert.equal(h.api.runtime.timing.localAnalysisCount, 1);
  assert.equal(h.api.runtime.timing.collectedTargets, 5);
  assert.ok(next.matches.some(match => match.target.element === phone && match.entry.fieldId === 'phone'));
  assert.ok(next.matches.some(match => match.target.element === page.major && match.entry.sectionId === 'education'));
});

test('分区明确时根只监听增删和标签身份，导航文字和属性变化不重新识别', () => {
  const h = harness(); const mutate = observePage(h); const page = regionalPage(h);
  const nav = new h.Element(); nav.tagName = 'NAV'; const badge = new h.Element(); badge.textContent = '导航计数'; nav.append(badge); h.context.document.body.append(nav);
  const first = h.api.analyze(h.api.runtime.profile);
  const config = mutate.active()[0].observations.get(h.context.document);
  assert.equal(config.childList, true); assert.equal(config.attributes, true); assert.equal(config.characterData, undefined);
  assert.deepEqual(Array.from(config.attributeFilter), ['id', 'for']);
  assert.equal(mutate.active()[0].observations.get(page.basic.scope).attributes, true);
  mutate({ type: 'attributes', attributeName: 'class', target: badge });
  mutate({ type: 'characterData', target: { nodeType: 3, parentElement: badge } });
  mutate({ type: 'childList', target: badge, addedNodes: [{ nodeType: 3, parentElement: badge }], removedNodes: [] }, true);
  page.resetQueries();
  assert.equal(h.api.refreshCurrentAnalysis(), first); assert.equal(page.rootQueries(), 0);
});

test('分区标题改名和祖先样式变化强制全扫，不保留旧教育归属', () => {
  for (const change of ['heading', 'ancestor']) {
    const h = harness(); const mutate = observePage(h); const page = regionalPage(h);
    h.api.analyze(h.api.runtime.profile);
    if (change === 'heading') {
      page.education.heading.textContent = '实习经历';
      mutate({ type: 'characterData', target: { nodeType: 3, parentElement: page.education.heading } });
    } else mutate({ type: 'attributes', attributeName: 'class', target: h.context.document.body });
    const next = h.api.refreshCurrentAnalysis();
    assert.equal(h.api.runtime.timing.fullAnalysisCount, 2); assert.equal(h.api.runtime.timing.localAnalysisCount, 0);
    if (change === 'heading') assert.ok(!next.matches.some(match => match.target.element === page.school && match.entry.sectionId === 'education'));
  }
});

test('两个分区的直接值变化合并为一次局部刷新，不能吞掉跨区域联动', () => {
  const h = harness(); observePage(h); const page = regionalPage(h);
  h.api.analyze(h.api.runtime.profile);
  page.name.value = '用户姓名'; page.school.value = '甲大学';
  page.resetQueries(); const next = h.api.refreshCurrentAnalysis();
  assert.equal(page.rootQueries(), 0);
  assert.equal(h.api.runtime.timing.localAnalysisCount, 1);
  assert.equal(h.api.runtime.timing.collectedTargets, 6);
  assert.ok(!next.tasks.some(task => task.target.element === page.name || task.target.element === page.school));
});

test('局部移除和重新绘制经历记录保留唯一证据，写入目标重新定位', () => {
  const h = harness(); const mutate = observePage(h); const page = regionalPage(h);
  page.school.value = '甲大学'; const first = h.api.analyze(h.api.runtime.profile);
  const task = first.tasks.find(task => task.target.element === page.major); assert.ok(task);
  page.education.scope.children = [page.education.heading]; page.record.isConnected = false;
  page.school.isConnected = false; page.major.isConnected = false;
  const record = new h.Element({ class: 'education-record' }); page.education.scope.append(record);
  page.field(record, '学校名称', '甲大学'); const major = page.field(record, '专业名称');
  mutate({ type: 'childList', target: page.education.scope, addedNodes: [record], removedNodes: [page.record] });
  assert.equal(h.api.resolveCurrentTaskTarget(task).element, major);
  assert.equal(h.api.runtime.timing.localAnalysisCount, 1);
});

test('整段分区替换、外部新增控件及iframe/Shadow拓扑变化回退全扫', () => {
  for (const change of ['section', 'control', 'iframe', 'shadow']) {
    const h = harness(); const mutate = observePage(h); const page = regionalPage(h);
    h.api.analyze(h.api.runtime.profile);
    let added;
    if (change === 'section') { page.basic.scope.isConnected = false; added = page.section('基本信息').scope; }
    if (change === 'control') { added = new h.Input({ 'aria-label': '手机号码' }); h.context.document.body.append(added); }
    if (change === 'iframe') { added = new h.Element(); added.tagName = 'IFRAME'; h.context.document.body.append(added); }
    if (change === 'shadow') { added = new h.Element(); added.shadowRoot = { querySelectorAll: () => [] }; h.context.document.body.append(added); }
    mutate({ type: 'childList', target: h.context.document.body, addedNodes: [added], removedNodes: [] });
    h.api.refreshCurrentAnalysis(); assert.equal(h.api.runtime.timing.fullAnalysisCount, 2, change);
  }
});

test('外部ARIA标签文本仍受监听，标签变化后不得继续旧匹配', () => {
  const h = harness(); const mutate = observePage(h); const page = regionalPage(h);
  const label = new h.Element(); label.textContent = '姓名'; h.context.document.body.append(label); h.nodes.set('external-label', label);
  delete page.name.attrs['aria-label']; page.name.attrs['aria-labelledby'] = 'external-label'; page.name.labels = [];
  const first = h.api.analyze(h.api.runtime.profile); assert.ok(first.matches.some(match => match.target.element === page.name));
  assert.equal(mutate.active()[0].observations.get(label).characterData, true);
  label.textContent = '未知外部字段'; mutate({ type: 'characterData', target: { nodeType: 3, parentElement: label } }, true);
  h.api.refreshCurrentAnalysis(); assert.equal(h.api.runtime.timing.fullAnalysisCount, 2);
});

test('同签名跨分区出现时全扫，避免局部生成重复控件身份', () => {
  const h = harness(); const mutate = observePage(h); const page = regionalPage(h);
  const duplicate = page.section('基本信息'); page.field(duplicate.scope, '姓名');
  h.api.analyze(h.api.runtime.profile);
  mutate({ type: 'attributes', attributeName: 'placeholder', target: page.name });
  const next = h.api.refreshCurrentAnalysis();
  assert.equal(h.api.runtime.timing.fullAnalysisCount, 2);
  assert.equal(new Set(next.targets.map(target => target.key)).size, next.targets.length);
});

test('没有明确分区或含未归属隐藏控件时保留全根监听', () => {
  const h = harness(); const mutate = observePage(h); const page = regionalPage(h);
  const hidden = new h.Input({ 'aria-label': '手机号码' }); hidden.visible = false; h.context.document.body.append(hidden);
  h.api.analyze(h.api.runtime.profile);
  assert.equal(mutate.active()[0].observations.get(h.context.document).attributes, true);
  hidden.visible = true; mutate({ type: 'attributes', attributeName: 'class', target: hidden });
  assert.ok(h.api.refreshCurrentAnalysis().targets.some(target => target.element === hidden));
  assert.equal(h.api.runtime.timing.fullAnalysisCount, 2);
});

test('局部队列等待只观察受影响分区，仍遵守稳定等待', async () => {
  const h = harness(); const mutate = observePage(h); const page = regionalPage(h);
  h.api.analyze(h.api.runtime.profile);
  const phone = page.field(page.basic.scope, '手机号码');
  mutate({ type: 'childList', target: page.basic.scope, addedNodes: [phone.parentElement], removedNodes: [] });
  const priorObservers = mutate.created.length;
  await h.api.refreshTaskQueue({ automatic: true, controller: new AbortController() });
  const settling = mutate.created[priorObservers];
  assert.deepEqual([...settling.observations.keys()], [page.basic.scope]);
  assert.equal(h.elapsed(), 160); assert.equal(h.api.runtime.timing.localAnalysisCount, 1);
});

test('frame加载仍使窄范围监听失效并全扫', () => {
  const h = harness(); observePage(h); const page = regionalPage(h);
  h.api.analyze(h.api.runtime.profile); page.load(); h.api.refreshCurrentAnalysis();
  assert.equal(h.api.runtime.timing.fullAnalysisCount, 2);
});

test('局部更新与完整扫描的匹配结果一致，全局资料争用仍按视觉顺序处理', () => {
  const h = harness(); const mutate = observePage(h); const page = regionalPage(h);
  const duplicate = page.section('基本信息'); const otherName = page.field(duplicate.scope, '真实姓名');
  h.api.analyze(h.api.runtime.profile);
  page.name.attrs.placeholder = '请输入姓名';
  mutate({ type: 'attributes', attributeName: 'placeholder', target: page.name }, true);
  const partial = h.api.refreshCurrentAnalysis();
  assert.equal(h.api.runtime.timing.localAnalysisCount, 1);
  const project = analysis => analysis.matches.map(match => `${match.target.element === page.name ? 'first' : match.target.element === otherName ? 'second' : match.target.metadata.ariaLabel}|${match.sourceKey || match.entry.key}`);
  const expected = project(partial);
  assert.deepEqual(project(h.api.analyze(h.api.runtime.profile)), expected);
  assert.equal(partial.matches.filter(match => match.entry.fieldId === 'name').length, 1);
});

test('完整任务循环局部补入字段，跨区已有值仍保留且不重复填写', async () => {
  const h = harness(); const mutate = observePage(h); const page = regionalPage(h);
  Object.assign(h.context.window, { innerWidth: 800, innerHeight: 600 });
  let phone;
  page.name.onEvent = event => {
    if (event.type === 'change' && !phone) {
      phone = page.field(page.basic.scope, '手机号码');
      page.school.value = '甲大学';
      mutate({ type: 'childList', target: page.basic.scope, addedNodes: [phone.parentElement], removedNodes: [] });
    }
  };
  h.api.runtime.tasks = h.api.analyze(h.api.runtime.profile).tasks;
  await h.api.runSequentially({ automatic: true, controller: new AbortController() });
  assert.equal(h.api.runtime.status, 'completed');
  assert.equal(page.name.value, '样例'); assert.equal(phone.value, '13800000000');
  assert.equal(page.school.value, '甲大学'); assert.equal(page.major.value, '计算机');
  assert.equal(h.api.runtime.filled, 3);
  assert.equal(page.name.events.filter(type => type === 'input').length, 1);
  assert.equal(h.api.runtime.timing.fullAnalysisCount, 1);
  assert.ok(h.api.runtime.timing.localAnalysisCount >= 1);
});

test('尾部发现窗口仍能局部发现迟到的字段', async () => {
  const h = harness(); const mutate = observePage(h); const page = regionalPage(h);
  const phone = page.field(page.basic.scope, '手机号码'); phone.visible = false;
  h.api.runtime.profile = { basicInfo: { phone: '13800000000' } };
  const first = h.api.analyze(h.api.runtime.profile); assert.equal(first.tasks.length, 0);
  h.api.runtime.tasks = first.tasks;
  h.setTick(() => { if (!phone.visible) { phone.visible = true; mutate({ type: 'attributes', attributeName: 'class', target: phone }); } });
  await h.api.runSequentially({ automatic: true, controller: new AbortController() });
  assert.equal(phone.value, '13800000000'); assert.equal(h.api.runtime.filled, 1);
  assert.equal(h.api.runtime.timing.fullAnalysisCount, 1); assert.equal(h.api.runtime.timing.localAnalysisCount, 1);
});

test('局部稳定等待期间停止后不重扫也不写入', async () => {
  const h = harness(); const mutate = observePage(h); const page = regionalPage(h);
  const first = h.api.analyze(h.api.runtime.profile);
  mutate({ type: 'attributes', attributeName: 'placeholder', target: page.name });
  h.api.runtime.tasks = first.tasks; h.setTick(() => h.api.stop());
  const operation = { automatic: true, controller: new AbortController() }; h.api.runtime.operation = operation;
  await assert.rejects(h.api.refreshTaskQueue(operation), { name: 'AbortError' });
  assert.equal(page.name.value, ''); assert.equal(h.api.runtime.timing.analysisCount, 1);
});

test('外部标签id/for改动仍由发现哨兵捕获', () => {
  const h = harness(); const mutate = observePage(h); const page = regionalPage(h);
  const label = new h.Element(); label.tagName = 'LABEL'; h.context.document.body.append(label);
  h.api.analyze(h.api.runtime.profile);
  mutate({ type: 'attributes', attributeName: 'for', target: label });
  h.api.refreshCurrentAnalysis(); assert.equal(h.api.runtime.timing.fullAnalysisCount, 2);
  label.attrs.id = 'new-label'; mutate({ type: 'attributes', attributeName: 'id', target: label }, true);
  h.api.refreshCurrentAnalysis(); assert.equal(h.api.runtime.timing.fullAnalysisCount, 3);
});

test('无关密码/隐藏类型/导航搜索控件不扩大分区属性监听', () => {
  const h = harness(); const mutate = observePage(h); regionalPage(h);
  for (const type of ['hidden', 'password', 'file']) h.context.document.body.append(new h.Input({ type }));
  const nav = new h.Element(); nav.tagName = 'NAV'; nav.append(new h.Input({ type: 'search' })); h.context.document.body.append(nav);
  h.api.analyze(h.api.runtime.profile);
  assert.deepEqual(Array.from(mutate.active()[0].observations.get(h.context.document).attributeFilter), ['id', 'for']);
});

test('旧section-title标记被移除仍使全页识别失效', () => {
  const h = harness(); const mutate = observePage(h); const page = regionalPage(h);
  page.education.heading.tagName = 'DIV'; page.education.heading.className = 'section-title';
  h.api.analyze(h.api.runtime.profile);
  page.education.heading.className = '';
  mutate({ type: 'attributes', attributeName: 'class', oldValue: 'section-title', target: page.education.heading });
  h.api.refreshCurrentAnalysis(); assert.equal(h.api.runtime.timing.fullAnalysisCount, 2);
});

test('已有iframe属性和外部样式文本变化仍触发全扫', () => {
  for (const change of ['frame', 'style']) {
    const h = harness(); const mutate = observePage(h); regionalPage(h);
    const node = new h.Element(); node.tagName = change === 'frame' ? 'IFRAME' : 'STYLE';
    h.context.document.body.append(node); h.api.analyze(h.api.runtime.profile);
    mutate(change === 'frame' ? { type: 'attributes', attributeName: 'src', target: node }
      : { type: 'characterData', target: { nodeType: 3, parentElement: node } });
    h.api.refreshCurrentAnalysis(); assert.equal(h.api.runtime.timing.fullAnalysisCount, 2, change);
  }
});

test('Shadow分区局部扫描保留根身份，宿主祖先仍受属性监听', () => {
  const h = harness(); const mutate = observePage(h); const page = regionalPage(h);
  const host = new h.Element();
  const scopes = [page.basic.scope, page.education.scope];
  h.context.document.body.children = [host]; host.parentElement = h.context.document.body;
  const shadow = { host, querySelectorAll: selector => scopes.flatMap(scope =>
    [...(scope.matches(selector) ? [scope] : []), ...scope.querySelectorAll(selector)]) };
  host.shadowRoot = shadow;
  for (const scope of scopes) {
    scope.parentElement = null;
    for (const node of [scope, ...scope.querySelectorAll('*')]) node.getRootNode = () => shadow;
  }
  h.api.analyze(h.api.runtime.profile);
  assert.equal(mutate.active()[0].observations.get(host).attributes, true);
  page.name.value = '用户姓名';
  const local = h.api.refreshCurrentAnalysis();
  assert.equal(h.api.runtime.timing.localAnalysisCount, 1);
  assert.ok(local.targets.every(target => target.metadata.rootContext.includes('shadow:0')));
  mutate({ type: 'attributes', attributeName: 'class', target: host });
  h.api.refreshCurrentAnalysis(); assert.equal(h.api.runtime.timing.fullAnalysisCount, 2);
});

test('同源iframe局部扫描保留文档身份与路径，框架属性变化仍全扫', () => {
  const h = harness(); const mutate = observePage(h); const page = regionalPage(h);
  const frame = new h.Element(); frame.tagName = 'IFRAME';
  const childBody = new h.Element();
  const childDoc = { documentElement: {}, body: childBody, querySelectorAll: selector => childBody.querySelectorAll(selector) };
  childDoc.defaultView = { ...h.context.window, frameElement: frame, document: childDoc };
  frame.contentDocument = childDoc;
  h.context.document.body.children = []; h.context.document.body.append(frame);
  childBody.append(page.basic.scope); childBody.append(page.education.scope);
  for (const node of [childBody, ...childBody.querySelectorAll('*')]) node.ownerDocument = childDoc;
  h.api.analyze(h.api.runtime.profile);
  page.name.value = '用户姓名'; const next = h.api.refreshCurrentAnalysis();
  assert.equal(h.api.runtime.timing.localAnalysisCount, 1);
  assert.ok(next.targets.every(target => target.metadata.rootContext.includes('frame:0')));
  mutate({ type: 'attributes', attributeName: 'src', target: frame });
  h.api.refreshCurrentAnalysis(); assert.equal(h.api.runtime.timing.fullAnalysisCount, 2);
});

test('跨分区ARIA标签改字或移除时重新识别所有依赖字段', () => {
  for (const change of ['text', 'remove']) {
    const h = harness(); const mutate = observePage(h); const page = regionalPage(h);
    const label = new h.Element(); label.textContent = '姓名'; page.education.scope.append(label); h.nodes.set('cross-label', label);
    delete page.name.attrs['aria-label']; page.name.attrs['aria-labelledby'] = 'cross-label';
    h.api.analyze(h.api.runtime.profile);
    if (change === 'text') {
      label.textContent = '新标签'; mutate({ type: 'characterData', target: { nodeType: 3, parentElement: label } });
    } else {
      page.education.scope.children = page.education.scope.children.filter(node => node !== label);
      label.isConnected = false; h.nodes.delete('cross-label');
      mutate({ type: 'childList', target: page.education.scope, addedNodes: [], removedNodes: [label] });
    }
    const next = h.api.refreshCurrentAnalysis();
    assert.equal(h.api.runtime.timing.fullAnalysisCount, 2, change);
    assert.equal(next.targets.find(target => target.element === page.name).metadata.ariaLabel, change === 'text' ? '新标签' : '');
  }
});

test('视觉标签跨越分区或ARIA引用尚未解析时保留全根监听', () => {
  for (const change of ['visual', 'missing-aria']) {
    const h = harness(); const mutate = observePage(h); const page = regionalPage(h);
    if (change === 'visual') {
      const label = new h.Element(); label.tagName = 'LABEL'; label.textContent = '跨区候选'; page.education.scope.append(label);
      label.getBoundingClientRect = () => ({ top: 0, left: 120, width: 20, height: 30 });
      page.name.getBoundingClientRect = () => ({ top: 0, left: 150, width: 100, height: 30 });
    } else page.name.attrs['aria-labelledby'] = 'not-loaded-yet';
    h.api.analyze(h.api.runtime.profile);
    assert.equal(mutate.active()[0].observations.get(h.context.document).attributeFilter, undefined, change);
  }
});

test('稳定双字段完整填写只扫描一次，保留160ms验证和尾部三轮等待', async () => {
  const h = harness(); observePage(h);
  Object.assign(h.context.window, { innerWidth: 800, innerHeight: 600 });
  const name = new h.Input({ 'aria-label': '姓名' });
  const phone = new h.Input({ 'aria-label': '手机号码' });
  for (const input of [name, phone]) input.scrollIntoView = () => assert.fail('视口内字段不应滚动');
  applicationPage(h, [name, phone]); h.api.runtime.delay = 100;
  const first = h.api.analyze(h.api.runtime.profile);
  h.api.runtime.tasks = first.tasks;
  await h.api.runSequentially({ automatic: true, controller: new AbortController() });
  assert.equal(name.value, '样例'); assert.equal(phone.value, '13800000000');
  assert.equal(h.api.runtime.filled, 2);
  assert.equal(h.api.runtime.latestAnalysis, first);
  assert.equal(h.api.runtime.scanCount, 0);
  // 两项各160ms验证+100ms间隔，尾部三轮各160ms；不再有140ms滚动或重扫等待。
  assert.equal(h.elapsed(), 1000);
  const timing = h.api.publicStatus().timing;
  assert.equal(timing.analysisCount, 1);
  assert.equal(timing.scrollMs, 0); assert.equal(timing.fillMs, 320);
  assert.equal(timing.intervalMs, 200); assert.equal(timing.queueMs, 480);
  assert.ok(Object.values(timing).every(value => typeof value === 'number' && value >= 0));
  timing.analysisCount = 999;
  assert.equal(h.api.publicStatus().timing.analysisCount, 1);
});

test('自己的成功写入不能接纳其他字段的直接值变化', async () => {
  const h = harness(); observePage(h);
  const name = new h.Input({ 'aria-label': '姓名' });
  const phone = new h.Input({ 'aria-label': '手机号码' });
  name.onEvent = event => { if (event.type === 'change') phone.value = '用户已有号码'; };
  applicationPage(h, [name, phone]);
  const first = h.api.analyze(h.api.runtime.profile); h.api.runtime.tasks = first.tasks;
  await h.api.runSequentially({ automatic: true, controller: new AbortController() });
  assert.equal(name.value, '样例'); assert.equal(phone.value, '用户已有号码');
  assert.equal(h.api.runtime.filled, 1);
  assert.notEqual(h.api.runtime.latestAnalysis, first);
});

test('成功写入后的结构变化仍重扫并补入新字段', async () => {
  const h = harness(); const mutate = observePage(h);
  const name = new h.Input({ 'aria-label': '姓名' });
  const phone = new h.Input({ 'aria-label': '手机号码' }); phone.visible = false;
  name.onEvent = event => {
    if (event.type === 'change') {
      phone.visible = true;
      mutate({ type: 'attributes', attributeName: 'class', target: phone });
    }
  };
  applicationPage(h, [name, phone]);
  const first = h.api.analyze(h.api.runtime.profile); h.api.runtime.tasks = first.tasks;
  await h.api.runSequentially({ automatic: true, controller: new AbortController() });
  assert.equal(name.value, '样例'); assert.equal(phone.value, '13800000000');
  assert.equal(h.api.runtime.filled, 2);
  assert.notEqual(h.api.runtime.latestAnalysis, first);
});

test('成功写入不会掩盖待派发标题修改、节点替换或其他字段失效', () => {
  for (const change of ['label', 'replace', 'hidden', 'disconnected']) {
    const h = harness(); const mutate = observePage(h);
    const name = new h.Input({ 'aria-label': '姓名' });
    const phone = new h.Input({ 'aria-label': '手机号码' });
    applicationPage(h, [name, phone]); h.api.analyze(h.api.runtime.profile);
    const target = h.api.runtime.latestAnalysis.targets.find(item => item.element === name);
    name.value = '样例';
    if (change === 'label') {
      name.attrs['aria-label'] = '未知字段';
      mutate({ type: 'attributes', attributeName: 'aria-label', target: name });
    }
    if (change === 'replace') {
      name.isConnected = false;
      mutate({ type: 'childList', target: h.context.document.body });
    }
    if (change === 'hidden') phone.visible = false;
    if (change === 'disconnected') phone.isConnected = false;
    h.api.acknowledgeVerifiedWrite(target);
    assert.equal(h.api.analysisIsCurrent(), false, change);
  }
});

test('成功后更晚的改值仍使缓存失效，失败的回显不会被接纳', async () => {
  const h = harness(); observePage(h);
  const name = new h.Input({ 'aria-label': '姓名' });
  applicationPage(h, [name]);
  const first = h.api.analyze(h.api.runtime.profile); const pending = first.tasks[0];
  assert.equal(await h.api.fillTarget(pending.target, pending.entry), true);
  h.api.acknowledgeVerifiedWrite(pending.target);
  assert.equal(h.api.analysisIsCurrent(), true);
  name.value = '稍后清空或修改';
  assert.equal(h.api.analysisIsCurrent(), false);

  const failed = harness(); observePage(failed);
  const invalid = new failed.Input({ 'aria-label': '姓名', 'aria-invalid': 'true' });
  applicationPage(failed, [invalid]);
  const analysis = failed.api.analyze(failed.api.runtime.profile); failed.api.runtime.tasks = analysis.tasks;
  await failed.api.runSequentially({ automatic: true, controller: new AbortController() });
  assert.equal(failed.api.runtime.filled, 0);
  assert.notEqual(failed.api.runtime.latestAnalysis, analysis);
});

test('视口外字段仍滚动等待140ms，随后才写入', async () => {
  const h = harness(); Object.assign(h.context.window, { innerWidth: 800, innerHeight: 600 });
  const input = new h.Input(); let scrolls = 0; let writtenAt = 0;
  input.getBoundingClientRect = () => ({ top: 700, left: 0, width: 100, height: 30 });
  input.scrollIntoView = () => { scrolls++; };
  input.onEvent = event => { if (event.type === 'input') writtenAt = h.elapsed(); };
  Object.assign(h.api.runtime, { tasks: [task(h, input)], status: 'running', delay: 0 });
  await h.api.runSequentially();
  assert.equal(scrolls, 1); assert.equal(writtenAt, 140);
  assert.equal(h.elapsed(), 300); assert.equal(h.api.runtime.filled, 1);
  assert.equal(h.api.publicStatus().timing.scrollMs, 140);
});

test('省略滚动的路径仍在写入前保护已有值和停止信号', async () => {
  for (const change of ['existing', 'stop']) {
    const h = harness(); Object.assign(h.context.window, { innerWidth: 800, innerHeight: 600 });
    const input = new h.Input();
    input.scrollIntoView = () => assert.fail('不应滚动');
    Object.defineProperty(input.style, 'outline', { set() {
      if (change === 'existing') input.value = '用户刚输入'; else h.api.stop();
    } });
    Object.assign(h.api.runtime, { tasks: [task(h, input)], status: 'running', delay: 0 });
    await h.api.runSequentially();
    assert.equal(input.value, change === 'existing' ? '用户刚输入' : '');
    assert.equal(h.api.runtime.filled, 0);
    if (change === 'stop') assert.equal(h.api.runtime.failedFields.length, 0);
    else assert.equal(h.api.runtime.skippedExisting, 1);
  }
});

test('稳定页面复用识别结果，待派发结构变化和直接改值均使缓存失效', async () => {
  const h = harness();
  let observer;
  h.context.MutationObserver = class {
    constructor() { this.records = []; observer = this; }
    observe() {}
    disconnect() {}
    takeRecords() { return this.records.splice(0); }
  };
  const name = new h.Input({ 'aria-label': '姓名' });
  applicationPage(h, [name]);
  const first = h.api.analyze(h.api.runtime.profile);
  const task = first.tasks[0];
  h.api.resolveCurrentTaskTarget(task);
  h.api.resolveCurrentTaskTarget(task);
  assert.equal(h.api.runtime.latestAnalysis, first);
  h.setTick(() => assert.fail('稳定页面不应追加队列等待'));
  await h.api.refreshTaskQueue({ automatic: true });
  assert.equal(h.api.runtime.latestAnalysis, first);
  name.value = '用户输入';
  h.api.resolveCurrentTaskTarget(task);
  assert.notEqual(h.api.runtime.latestAnalysis, first);
  const second = h.api.runtime.latestAnalysis;
  observer.records.push({ type: 'attributes', attributeName: 'class', target: name });
  h.api.resolveCurrentTaskTarget(task);
  assert.notEqual(h.api.runtime.latestAnalysis, second);
  name.attrs['aria-label'] = '未知字段';
  observer.records.push({ type: 'attributes', attributeName: 'aria-label', target: name });
  assert.throws(() => h.api.resolveCurrentTaskTarget(task), /无法唯一确认/);
});

test('完整顺序循环重新扫描动态显现字段，不重复填写已完成字段', async () => {
  const h = harness();
  const name = new h.Input({ 'aria-label': '姓名' });
  const phone = new h.Input({ 'aria-label': '手机号码' });
  phone.visible = false;
  name.onEvent = event => { if (event.type === 'change') phone.visible = true; };
  applicationPage(h, [name, phone]);
  const first = h.api.analyze(h.api.runtime.profile);
  assert.equal(first.tasks.length, 1);
  h.api.runtime.tasks = first.tasks;
  await h.api.runSequentially({ automatic: true });
  assert.equal(name.value, '样例');
  assert.equal(phone.value, '13800000000');
  assert.equal(h.api.runtime.filled, 2);
  assert.equal(h.api.runtime.status, 'completed');
});

test('当前页无匹配但稍后显现字段时，尾部重扫仍补入任务', async () => {
  const h = harness();
  const phone = new h.Input({ 'aria-label': '手机号码' });
  phone.visible = false;
  applicationPage(h, [phone]);
  let waited = 0;
  h.setTick(ms => { waited += ms; if (waited >= 300) phone.visible = true; });
  h.api.runtime.tasks = [];
  await h.api.runSequentially({ automatic: true });
  assert.equal(phone.value, '13800000000');
  assert.equal(h.api.runtime.filled, 1);
});

test('保存纠正映射不写网页，显式重试只填写对应字段', async () => {
  const h = harness();
  const name = new h.Input({ 'aria-label': '未知项目' });
  const phone = new h.Input({ 'aria-label': '手机号码' });
  applicationPage(h, [name, phone]);
  h.api.runtime.status = 'completed';
  const analysis = h.api.analyze(h.api.runtime.profile);
  const field = analysis.targets.find(item => item.element === name);
  const status = await h.api.rememberField(field.key, 'basicInfo.0.name');
  assert.equal(name.value, '');
  assert.equal(status.fields.length, 1);
  assert.match(status.fields[0].reason, /映射已保存/);
  await h.api.retryField(field.key);
  assert.equal(name.value, '样例');
  assert.equal(phone.value, '');
});

test('纠正后重试仍保护用户刚填写的已有内容', async () => {
  const h = harness();
  const name = new h.Input({ 'aria-label': '姓名' });
  applicationPage(h, [name]);
  h.api.runtime.status = 'completed';
  const field = h.api.analyze(h.api.runtime.profile).targets[0];
  name.value = '用户输入';
  const status = await h.api.retryField(field.key);
  assert.equal(name.value, '用户输入');
  assert.match(status.fields[0].reason, /已有/);
});

test('单项重试失败后成功时移除旧失败计数', async () => {
  const h = harness();
  const name = new h.Input({ 'aria-label': '姓名' });
  applicationPage(h, [name]);
  h.api.runtime.status = 'completed';
  const field = h.api.analyze(h.api.runtime.profile).targets[0];
  name.readOnly = true;
  assert.equal((await h.api.retryField(field.key)).failedCount, 1);
  name.readOnly = false;
  await h.api.rememberField(field.key, 'basicInfo.0.name');
  assert.equal((await h.api.retryField(field.key)).failedCount, 0);
});

test('页面单选组扫描使用跨文档坐标工具且不抛异常', () => {
  const h = harness();
  const radio = new h.Input({ type: 'radio', 'aria-label': '性别' });
  radio.name = 'gender';
  h.context.document.querySelectorAll = selector => selector === '*' || selector === 'input[type="radio"]' ? [radio] : [];
  assert.equal(h.api.collectTargets()[0].kind, 'radio');
});

test('日历只接管唯一新面板，拒绝多个同时出现的日历', () => {
  const h = harness();
  const old = new h.Element();
  const added = new h.Element();
  const second = new h.Element();
  let calendars = [old];
  h.context.document.querySelectorAll = () => calendars;
  const input = new h.Input();
  const scope = h.api.createCalendarScope(input);
  calendars = [old, added];
  assert.equal(h.api.visibleCalendar(scope), added);
  calendars = [old, added, second];
  assert.equal(h.api.visibleCalendar(scope), null);
});

test('月份与年份控件按实际粒度验证，日期控件不接受截短日期', () => {
  const h = harness();
  const input = new h.Input({ placeholder: '选择月份' });
  assert.equal(h.api.dateGranularity(h.target(input)), 'month');
  input.value = '2024-06';
  assert.equal(h.api.targetReflectsValue({ ...h.target(input), expectedFieldType: 'date', dateGranularity: 'month' }, '2024-06-01'), true);
  assert.equal(h.api.targetReflectsValue({ ...h.target(input), expectedFieldType: 'date' }, '2024-06-01'), false);
  input.value = '2024';
  assert.equal(h.api.targetReflectsValue({ ...h.target(input), expectedFieldType: 'date', dateGranularity: 'year' }, '2024-06-01'), true);
});

test('月份面板选择后只点击对应日历的确认按钮并核对实际月份', async () => {
  const h = harness();
  const surface = new h.Element({ class: 'ant-picker' });
  const input = new h.Input({ placeholder: '选择月份' }); input.readOnly = true;
  surface.append(input);
  const panel = new h.Element();
  const cell = new h.Element(); cell.textContent = '六月';
  const year = new h.Element(); year.textContent = '2024';
  const confirm = new h.Element(); confirm.textContent = '确定';
  let open = false;
  input.onClick = () => { open = true; };
  cell.onClick = () => { input.value = '2024-06'; };
  panel.querySelectorAll = () => [cell];
  panel.querySelector = selector => selector.includes('ok') ? confirm : year;
  h.context.document.querySelectorAll = () => open ? [panel] : [];
  assert.equal(await h.api.fillCustomDatePicker({ ...h.target(input), expectedFieldType: 'date' }, '2024-06-01'), true);
  assert.equal(confirm.clicks, 1);
});

test('日期范围两个输入框获得不同的开始结束语义', () => {
  const h = harness();
  const range = new h.Element({ class: 'ant-picker-range' });
  const start = new h.Input(); const end = new h.Input();
  range.append(start); range.append(end);
  assert.match(h.api.dateRangeLabel(start, '在校时间'), /开始日期/);
  assert.match(h.api.dateRangeLabel(end, '在校时间'), /结束日期/);
});

test('已有自定义多选标签不会因为搜索框为空而被覆盖', () => {
  const h = harness();
  const surface = new h.Element({ class: 'ant-select ant-select-multiple' });
  const input = new h.Input();
  const chip = new h.Element({ class: 'ant-select-selection-item', title: '上海' });
  surface.append(input); surface.append(chip);
  assert.equal(h.api.hasExistingValue(h.target(input)), true);
});

test('Semi Select 读取实际选择文本，忽略空占位文本', () => {
  const h = harness();
  const surface = new h.Element({ class: 'semi-select' });
  const selected = new h.Element({ class: 'semi-select-selection-text' });
  selected.textContent = '是';
  surface.append(selected);
  assert.equal(h.api.targetReflectsValue(h.target(surface, 'combobox'), '是'), true);

  selected.className = 'semi-select-selection-text semi-select-selection-placeholder semi-select-selection-text-inactive';
  selected.textContent = '请选择';
  assert.equal(h.api.targetReflectsValue(h.target(surface, 'combobox'), '请选择'), false);
});

test('自定义下拉点击包含 pointer 与 mouse 事件序列', async () => {
  const h = harness();
  const input = new h.Input({ role: 'combobox', 'aria-controls': 'popup' });
  const panel = new h.Element({ role: 'listbox' });
  const option = new h.Element({ role: 'option' });
  option.textContent = '是';
  panel.append(option);
  h.nodes.set('popup', panel);
  h.panels.push(panel);
  option.onClick = () => { input.readOnly = true; input.value = '是'; };
  assert.equal(await h.api.fillCustomCombobox(h.target(input, 'combobox'), '是'), true);
  assert.deepEqual(option.events.slice(0, 4), ['pointerdown', 'mousedown', 'pointerup', 'mouseup']);
});

test('Semi Select 父选项未触发选择时补点文字节点', async () => {
  const h = harness();
  const surface = new h.Element({ class: 'semi-select', role: 'combobox', 'aria-controls': 'popup' });
  const selection = new h.Element({ class: 'semi-select-selection-text semi-select-selection-placeholder semi-select-selection-text-inactive' });
  surface.append(selection);
  const panel = new h.Element({ role: 'listbox' });
  const option = new h.Element({ class: 'semi-select-option', role: 'option' });
  const text = new h.Element({ class: 'semi-select-option-text' });
  text.textContent = '否';
  option.textContent = '否';
  option.append(text); panel.append(option);
  h.nodes.set('popup', panel); h.panels.push(panel);
  text.onClick = () => {
    selection.className = 'semi-select-selection-text';
    selection.textContent = '否';
  };
  assert.equal(await h.api.fillCustomCombobox(h.target(surface, 'combobox'), '否'), true);
  assert.equal(option.clicks, 1);
  assert.equal(text.clicks, 1);
});

function dropdownFixture({ semi = false, search = false } = {}) {
  const h = harness();
  const surface = new h.Element({ role: 'combobox', 'aria-controls': 'owned', ...(semi ? { class: 'semi-select' } : {}) });
  const panel = new h.Element({ role: 'listbox' });
  h.nodes.set('owned', panel); h.panels.push(panel);
  const input = search ? new h.Input() : null;
  if (input) panel.append(input);
  const target = h.target(surface, 'combobox');
  const add = (label = '北京大学') => { const option = new h.Element({ role: 'option' }); option.textContent = label; panel.append(option); return option; };
  return { h, surface, panel, input, target, add };
}
for (const [kind, expected] of [['missing', 'POPUP_NOT_FOUND'], ['empty', 'OPTIONS_NOT_LOADED'], ['absent', 'OPTION_NOT_FOUND'], ['duplicate', 'OPTION_AMBIGUOUS'], ['ineffective', 'CLICK_NOT_EFFECTIVE']]) {
  test(`下拉失败明确报告 ${expected} 并保留驱动标识`, async () => {
    const { h, target, add } = dropdownFixture();
    if (kind === 'missing') h.nodes.clear();
    if (kind === 'absent') add('另一学校');
    if (kind === 'duplicate') { add(); add(); }
    if (kind === 'ineffective') add();
    await assert.rejects(h.api.fillTarget(target, { value: '北京大学', fieldType: 'select' }), { code: expected, driver: 'generic-select' });
  });
}
test('弹层内搜索输入触发异步选项后才选择，使用 searchable 驱动', async () => {
  const { h, surface, input, target, add } = dropdownFixture({ search: true });
  input.onEvent = event => { if (event.type === 'input' && input.value === '北京大学') h.setTick(() => {
    h.setTick(() => {}); const option = add(); option.onClick = () => { surface.attrs['aria-valuetext'] = '北京大学'; };
  }); };
  assert.equal(await h.api.fillTarget(target, { value: '北京大学' }), true);
  assert.equal(surface.attrs['aria-valuetext'], '北京大学');
});
test('搜索失败恢复原搜索词，搜索词与活动选项均不能冒充选中', async () => {
  const { h, surface, input, target } = dropdownFixture({ search: true });
  input.value = '原搜索'; surface.attrs['aria-activedescendant'] = 'active';
  await assert.rejects(h.api.fillTarget(target, { value: '北京大学' }), { code: 'OPTIONS_NOT_LOADED', driver: 'searchable-select' });
  assert.equal(input.value, '原搜索');
  assert.equal(h.api.targetReflectsValue(target, '北京大学'), false);
});
test('已有展开状态不再点击触发器关闭弹层', async () => {
  const { h, surface, target, add } = dropdownFixture();
  surface.attrs['aria-expanded'] = 'true';
  add().onClick = () => { surface.attrs['aria-valuetext'] = '北京大学'; };
  assert.equal(await h.api.fillTarget(target, { value: '北京大学' }), true);
  assert.equal(surface.clicks, 0);
});
test('aria-busy 未解除时不点击列表中的旧候选', async () => {
  const { h, panel, target, add } = dropdownFixture();
  panel.attrs['aria-busy'] = 'true'; const option = add();
  await assert.rejects(h.api.fillTarget(target, { value: '北京大学' }), { code: 'OPTIONS_NOT_LOADED' });
  assert.equal(option.clicks, 0);
});
test('虚拟列表只滚动所属唯一容器，重新读取渲染后的候选', async () => {
  const { h, surface, panel, target, add } = dropdownFixture();
  panel.clientHeight = 100; panel.scrollHeight = 400; panel.scrollTop = 0;
  h.context.window.getComputedStyle = () => ({ display: 'block', visibility: 'visible', opacity: '1', overflowY: 'auto' });
  add('其他学校');
  panel.onEvent = event => { if (event.type === 'scroll' && panel.children.length === 1) add().onClick = () => { surface.attrs['aria-valuetext'] = '北京大学'; }; };
  assert.equal(await h.api.fillTarget(target, { value: '北京大学' }), true);
  assert.ok(panel.scrollTop > 0);
});
test('打开后用户写入已有值，选择前仍保护用户内容', async () => {
  const { h, surface, target, add } = dropdownFixture(); const option = add();
  surface.onClick = () => { surface.attrs['aria-valuetext'] = '用户所选'; };
  await assert.rejects(h.api.fillTarget(target, { value: '北京大学' }, { protectExisting: true, written: false }), { name: 'ExistingValueError' });
  assert.equal(option.clicks, 0);
  assert.equal(surface.attrs['aria-valuetext'], '用户所选');
});
test('失败原因码与驱动标识进入待处理记录', async () => {
  const { h, target } = dropdownFixture(); target.key = 'school';
  Object.assign(h.api.runtime, { tasks: [{ target, entry: { value: '北京大学', label: '学校', sectionTitle: '教育', key: 'education.0.school' } }], status: 'running' });
  await h.api.runSequentially();
  const record = h.api.runtime.fieldResults.get('school');
  assert.equal(record.code, 'OPTIONS_NOT_LOADED');
  assert.equal(record.driver, 'generic-select');
  assert.match(record.reason, /选项尚未就绪/);
});
test('搜索等待中停止后不恢复搜索词、不点选项、不发送关闭事件', async () => {
  const { h, surface, input, target } = dropdownFixture({ search: true });
  const controller = new AbortController();
  input.onEvent = event => { if (event.type === 'input') controller.abort(); };
  await assert.rejects(h.api.fillTarget(target, { value: '北京大学' }, { controller }), { name: 'AbortError' });
  assert.equal(input.value, '北京大学');
  assert.equal(surface.events.includes('keydown'), false);
});
test('通用驱动不会使用其他组件的 Semi 文字补点', async () => {
  const { h, target, add } = dropdownFixture(); const option = add();
  const text = new h.Element({ class: 'semi-select-option-text' }); option.append(text);
  await assert.rejects(h.api.fillTarget(target, { value: '北京大学' }), { code: 'CLICK_NOT_EFFECTIVE', driver: 'generic-select' });
  assert.equal(text.clicks, 0);
});

test('Semi 选项外层和内部文字同时命中选择器时只作为一个候选', async () => {
  const { h, surface, panel, target } = dropdownFixture({ semi: true });
  panel.className = 'semi-select-option-list';
  const option = new h.Element({ class: 'semi-select-option', role: 'option' }); option.textContent = '男';
  const text = new h.Element({ class: 'semi-select-option-text' }); text.textContent = '男'; option.append(text); panel.append(option);
  option.onClick = () => { surface.attrs['aria-valuetext'] = '男'; };
  assert.equal(await h.api.fillTarget(target, { value: '男' }), true);
  assert.equal(option.clicks, 1); assert.equal(text.clicks, 0);
});
test('两个独立 Semi 同名选项去重后仍然拒绝猜选', async () => {
  const { h, panel, target } = dropdownFixture({ semi: true });
  for (let i = 0; i < 2; i++) {
    const option = new h.Element({ class: 'semi-select-option', role: 'option' }); option.textContent = '男';
    const text = new h.Element({ class: 'semi-select-option-text' }); text.textContent = '男'; option.append(text); panel.append(option);
  }
  await assert.rejects(h.api.fillTarget(target, { value: '男' }), { code: 'OPTION_AMBIGUOUS' });
  assert.equal(panel.children.reduce((sum, option) => sum + option.clicks, 0), 0);
});

for (const actual of ['2001年03月24日', '2001/3/24', '2001-03-24T00:00:00', '2001-03-24T00:00:00Z']) {
  test(`日期语义验证接受 ${actual}`, () => {
    const h = harness(); const input = new h.Input(); input.value = actual;
    assert.equal(h.api.targetReflectsValue({ ...h.target(input), expectedFieldType: 'date' }, '2001-03-24'), true);
    input.value = actual.replace('2001', '2021');
    assert.equal(h.api.targetReflectsValue({ ...h.target(input), expectedFieldType: 'date' }, '2001-03-24'), false);
  });
}
test('日期拒绝不存在的日期与额外文本', () => {
  const h = harness(); const input = new h.Input();
  const target = { ...h.target(input), expectedFieldType: 'date' };
  for (const actual of ['2023-02-29', '2024-02-29 extra', '2024-02']) {
    input.value = actual; assert.equal(h.api.targetReflectsValue(target, '2024-02-29'), false);
  }
});
test('Semi 日期可输入路径按格式写入并等待回显，无需打开日历', async () => {
  const h = harness(); const surface = new h.Element({ class: 'semi-datepicker' });
  const input = new h.Input({ placeholder: 'yyyy/MM/dd' }); surface.append(input);
  assert.equal(await h.api.fillTarget(h.target(input), { value: '2001-03-24', fieldType: 'date' }), true);
  assert.equal(input.value, '2001/03/24'); assert.equal(input.clicks, 0);
});
test('日期输入被网页异步清空时不能误报成功', async () => {
  const h = harness(); const surface = new h.Element({ class: 'semi-datepicker' });
  const input = new h.Input(); surface.append(input);
  h.setTick(() => { input.value = ''; });
  await assert.rejects(h.api.fillTarget(h.target(input), { value: '2001-03-24', fieldType: 'date' }), { code: 'VERIFY_FAILED' });
});
test('地区分隔符保留无行政区后缀的层级', () => {
  const h = harness();
  for (const value of ['河北/石家庄/长安区', '河北 石家庄 长安区', '河北 → 石家庄 → 长安区']) {
    assert.deepEqual(Array.from(h.matcher.splitRegionValue(value)), ['河北', '石家庄', '长安区']);
  }
});
function regionFixture(h, selected, leafOnly = true) {
  const surface = new h.Element({ class: 'semi-cascader', 'aria-controls': 'regions' });
  const input = new h.Input(); surface.append(input);
  const panel = new h.Element({ class: 'semi-cascader-popover' }); h.nodes.set('regions', panel);
  const names = ['河北省', '石家庄市', '长安区']; const nodes = [];
  function add(depth) {
    const column = new h.Element({ class: 'semi-cascader-option-list' });
    const option = new h.Element({ class: 'semi-cascader-option' }); option.textContent = names[depth];
    column.append(option); panel.append(column); nodes.push(option);
    option.onClick = () => {
      if (selected) option.attrs['aria-selected'] = 'true';
      if (depth < 2) add(depth + 1);
      else input.attrs['aria-valuetext'] = leafOnly ? names[2] : names.join(' / ');
    };
  }
  add(0);
  return { input, nodes, entry: { fieldType: 'region', fieldId: 'birthPlace', value: names.join('/') } };
}
test('Semi 三级地区选择按列执行，末级显示需要每层选中证据', async () => {
  const h = harness(); const { input, nodes, entry } = regionFixture(h, true);
  assert.equal(await h.api.fillTarget(h.target(input), entry), true);
  assert.deepEqual(nodes.map(node => node.clicks), [1, 1, 1]);
});
test('地区仅有末级文字而无选中证据时保守失败', async () => {
  const h = harness(); const { input, entry } = regionFixture(h, false);
  await assert.rejects(h.api.fillTarget(h.target(input), entry), { code: 'VERIFY_FAILED', driver: 'region-cascader' });
});
test('地区完整回显不依赖组件选中 class', async () => {
  const h = harness(); const { input, entry } = regionFixture(h, false, false);
  assert.equal(await h.api.fillTarget(h.target(input), entry), true);
});
test('日历无完整标题时只接受当前月唯一日期，排除相邻月份', () => {
  const h = harness(); const panel = new h.Element();
  const day = new h.Element({ class: 'ant-picker-cell ant-picker-cell-in-view', role: 'gridcell' }); day.textContent = '24';
  const adjacent = new h.Element({ class: 'ant-picker-cell', role: 'gridcell' }); adjacent.textContent = '24';
  panel.append(day); panel.append(adjacent);
  assert.equal(h.api.findCalendarDay(panel, { year: 2001, month: 3, day: 24 }), day);
  day.attrs['aria-disabled'] = 'true';
  assert.equal(h.api.findCalendarDay(panel, { year: 2001, month: 3, day: 24 }), null);
});
test('只读日期从年面板到月面板再选日期并最终验证', async () => {
  const h = harness(); const surface = new h.Element({ class: 'ant-picker' });
  const input = new h.Input(); input.readOnly = true; surface.append(input);
  const panel = new h.Element(); let stage = 'day'; let year = 2026; let month = 9; let open = false;
  const header = new h.Element(); const monthHeader = new h.Element();
  const yearCell = new h.Element(); yearCell.textContent = '2001';
  const monthCell = new h.Element(); monthCell.textContent = '三月';
  const day = new h.Element({ class: 'ant-picker-cell ant-picker-cell-in-view', title: '2001-03-24' });
  input.onClick = () => { open = true; };
  header.onClick = () => { stage = 'year'; };
  yearCell.onClick = () => { year = 2001; stage = 'month'; };
  monthCell.onClick = () => { month = 3; stage = 'day'; };
  day.onClick = () => { input.value = '2001年3月24日'; open = false; };
  panel.querySelectorAll = selector => selector.includes('year-panel') ? (stage === 'year' ? [yearCell] : [])
    : selector.includes('month-panel') ? (stage === 'month' ? [monthCell] : []) : stage === 'day' ? [day] : [];
  panel.querySelector = selector => {
    header.textContent = String(year); monthHeader.textContent = String(month);
    if (selector.includes('ok')) return null;
    return selector.includes('year') || selector.includes('decade') ? header : monthHeader;
  };
  h.context.document.querySelectorAll = () => open ? [panel] : [];
  assert.equal(await h.api.fillTarget(h.target(input), { fieldType: 'date', value: '2001-03-24' }), true);
  assert.deepEqual([header.clicks, yearCell.clicks, monthCell.clicks, day.clicks], [1, 1, 1, 1]);
});
test('日期直接输入后的等待阶段停止，不再打开日历', async () => {
  const h = harness(); const surface = new h.Element({ class: 'ant-picker' });
  const input = new h.Input(); surface.append(input);
  h.setTick(() => h.api.stop());
  await assert.rejects(h.api.fillTarget(h.target(input), { fieldType: 'date', value: '2001-03-24' }, { automatic: true }), { name: 'AbortError' });
  assert.equal(input.clicks, 0); assert.equal(surface.clicks, 0);
});


test('显式控件 name 索引把乱序字段归入同一网页记录，不直接绑定本地序号', () => {
  const h = harness();
  const school = new h.Input({ name: 'education[7].schoolName' });
  const major = new h.Input({ name: 'education[7].major' });
  const other = new h.Input({ name: 'education[2].major' });
  assert.equal(h.api.repeatGroupKeyForElement(school), h.api.repeatGroupKeyForElement(major));
  assert.notEqual(h.api.repeatGroupKeyForElement(school), h.api.repeatGroupKeyForElement(other));
});
test('记录内部普通布局 row 不拆断父级经历记录', () => {
  const h = harness(); const record = new h.Element({ class: 'education-record' });
  const rowA = new h.Element({ class: 'form-row' }); const rowB = new h.Element({ class: 'form-row' });
  record.append(rowA); record.append(rowB);
  const school = new h.Input(); const major = new h.Input(); const start = new h.Input(); const end = new h.Input();
  rowA.append(school); rowA.append(major); rowB.append(start); rowB.append(end);
  assert.equal(h.api.repeatGroupKeyForElement(school), record);
  assert.equal(h.api.repeatGroupKeyForElement(start), record);
});

test('已有记录结构未确认时不把未匹配资料当成缺少经历而自动新增', () => {
  const h = harness();
  const analysis = { entries: [{ key: 'education.0.schoolName', sectionId: 'education', value: '甲大学' }], matches: [],
    targets: [{ metadata: { label: '学校', sectionContext: '教育经历' }, structure: { binding: 'unresolved' } }] };
  assert.equal(h.api.pendingRepeatableEntries(analysis, { id: 'education', title: '教育经历' }).length, 0);
});

test('节点仍连接但重扫已无对应字段时禁止复用旧目标', () => {
  const h = harness(); const input = new h.Input();
  h.api.runtime.profile = { basicInfo: { name: '张三' } };
  assert.throws(() => h.api.resolveCurrentTaskTarget({ target: h.target(input), entry: { key: 'basicInfo.0.name', value: '张三' } }), /无法唯一确认/);
  assert.equal(input.value, '');
});
test('同名新增入口不按 DOM 顺序猜选，禁用入口不点击', () => {
  const h = harness(); const a = new h.Element({ role: 'button' }); a.textContent = '新增教育经历';
  const b = new h.Element({ role: 'button' }); b.textContent = '新增教育经历';
  let nodes = [a]; h.context.document.querySelectorAll = () => nodes;
  const section = { id: 'education', title: '教育经历' };
  assert.equal(h.api.findRepeatableAddControl(section), a);
  nodes = [a, b]; assert.equal(h.api.findRepeatableAddControl(section), null);
  b.attrs['aria-disabled'] = 'true'; assert.equal(h.api.findRepeatableAddControl(section), a);
  a.attrs['aria-disabled'] = 'true'; assert.equal(h.api.findRepeatableAddControl(section), null);
});
function deletionFixture(h) {
  const record = new h.Element({ class: 'education-record' });
  const school = new h.Input({ name: 'education[0].schoolName' }); const major = new h.Input({ name: 'education[0].major' });
  const button = new h.Element({ role: 'button', 'aria-label': '删除' });
  record.append(school); record.append(major); record.append(button);
  return { record, button, item: { targets: [h.target(school), h.target(major)] } };
}
test('删除入口严格限定当前整段记录，多个候选和禁用按钮均拒绝', () => {
  const h = harness(); const { record, button, item } = deletionFixture(h);
  assert.equal(h.api.reviewDeleteControl(item).control, button);
  button.attrs['aria-disabled'] = 'true'; assert.equal(h.api.reviewDeleteControl(item), null);
  delete button.attrs['aria-disabled'];
  const duplicate = new h.Element({ role: 'button' }); duplicate.textContent = '删除'; record.append(duplicate);
  assert.equal(h.api.reviewDeleteControl(item), null);
});
test('复核区域跨两段记录时不能把删除绑定第一段', () => {
  const h = harness(); const a = deletionFixture(h); const b = deletionFixture(h);
  assert.equal(h.api.reviewDeleteControl({ targets: [...a.item.targets, ...b.item.targets] }), null);
});
test('未在复核状态或已经停止时删除操作不点击网页', async () => {
  const h = harness(); const { button, item } = deletionFixture(h);
  h.api.runtime.review = { items: [item], index: 0 };
  await h.api.reviewDelete(); assert.equal(button.clicks, 0);
  h.api.runtime.status = 'reviewing'; h.api.runtime.stopRequested = true;
  await h.api.reviewDelete(); assert.equal(button.clicks, 0);
});
test('用户点击复核删除才触发当前记录按钮，重扫后仍等待复核', async () => {
  const h = harness(); const { record, button, item } = deletionFixture(h);
  h.api.runtime.review = { items: [item], index: 0 }; h.api.runtime.status = 'reviewing';
  h.api.runtime.profile = {};
  button.onClick = () => { record.isConnected = false; };
  await h.api.reviewDelete();
  assert.equal(button.clicks, 1); assert.equal(h.api.runtime.status, 'reviewing');
  assert.match(h.api.runtime.currentLabel, /已点击删除并重新扫描/);
});

test('滚动等待期间整页替换控件，顺序任务只写重扫后的新节点', async () => {
  const h = harness(); const old = new h.Input({ 'aria-label': '姓名' }); const fresh = new h.Input({ 'aria-label': '姓名' });
  h.context.document.body.append(old); h.context.document.body.append(fresh);
  let live = old;
  h.context.document.querySelectorAll = selector => selector.startsWith('input:not(') ? [live] : [];
  const profile = { basicInfo: { name: '张三' } };
  h.api.runtime.profile = profile;
  const analysis = h.api.analyze(profile);
  assert.equal(analysis.tasks.length, 1);
  Object.assign(h.api.runtime, { tasks: analysis.tasks, status: 'running', delay: 0 });
  h.setTick(() => { live = fresh; old.isConnected = false; });
  await h.api.runSequentially({ automatic: true, singleTarget: true });
  assert.equal(old.value, ''); assert.equal(fresh.value, '张三'); assert.equal(h.api.runtime.filled, 1);
});
test('新增等待不把普通字段位移当成记录已经增加，停止会中断等待', async () => {
  const h = harness();
  h.setTick(() => h.api.stop());
  await assert.rejects(h.api.waitForRepeatableRefresh({}, {}, { targets: [] }, { automatic: true }, 'education'), { name: 'AbortError' });
});

test('网页一条教育经历按实际新增结果补到三条，逐次重扫而不重复点击', async () => {
  const h = harness(); const section = new h.Element(); const heading = new h.Element(); heading.textContent = '教育经历';
  h.context.document.body.append(section);
  section.querySelector = selector => selector.includes(':scope > h1') ? heading : null;
  const add = new h.Element({ role: 'button' }); add.textContent = '新增教育经历'; section.append(add);
  const inputs = [];
  function appendRecord() {
    const record = new h.Element({ class: 'education-record', 'data-record-id': String(inputs.length) }); section.append(record);
    for (const label of ['学校', '专业']) { const input = new h.Input({ 'aria-label': label }); record.append(input); inputs.push(input); }
  }
  appendRecord(); add.onClick = appendRecord;
  h.context.document.querySelectorAll = selector => selector.startsWith('input:not(') ? inputs : selector.startsWith('button,a,') ? [add] : [];
  const profile = { education: [0, 1, 2].map(index => ({ schoolName: `大学${index}`, major: `专业${index}` })) };
  h.api.runtime.profile = profile;
  const analysis = await h.api.ensureRepeatableTargets(profile, {}, { automatic: true });
  assert.equal(add.clicks, 2); assert.equal(inputs.length, 6);
  assert.equal(new Set(analysis.matches.map(match => match.target.structure.sourceRecord)).size, 3);
});

test('React 暂时卸载整个分区时保留上一轮记录快照', () => {
  const h = harness(); h.api.runtime.profile = {};
  const snapshot = { sectionId: 'education', root: 'root:1', sourceRecord: 'education.1', fields: [] };
  h.api.runtime.recordHistory = [snapshot];
  h.api.analyze(h.api.runtime.profile);
  assert.equal(h.api.runtime.recordHistory.length, 1);
  assert.equal(h.api.runtime.recordHistory[0], snapshot);
});

function splitRegionGroup(h, label, count = 2) {
  const group = new h.Element(); const title = new h.Element({ class: 'field-label' }); title.textContent = label; group.append(title);
  const targets = Array.from({ length: count }, (_, index) => {
    const element = new h.Input({ role: 'combobox' }); group.append(element);
    return { ...h.target(element, 'combobox'), top: 0, left: index * 120, metadata: { controlType: 'combobox', placeholder: index ? '请选择城市' : '请选择省份' } };
  });
  return { group, targets };
}
function regionEntries(h, values) {
  return h.matcher.buildProfileEntries({ basicInfo: values }, h.context.OfferResumeSchema.RESUME_SCHEMA);
}
test('同标签省市组继承语义并隔离籍贯、现居住地与生源地', () => {
  const h = harness(); const targets = ['籍贯', '现居住地', '生源地'].flatMap(label => splitRegionGroup(h, label).targets);
  const matches = h.matcher.matchEntriesToTargets(regionEntries(h, { nativePlace: '河北省石家庄市', currentCity: '江苏省南京市', collegeEntrancePlace: '安徽省合肥市' }), targets);
  assert.deepEqual(Array.from(matches, m => m.entry.value), ['河北省', '石家庄市', '江苏省', '南京市', '安徽省', '合肥市']);
  assert.ok(matches.every(m => m.entry.regionParts.length === 1));
});
test('只有省级资料时省单独填写，城市报告缺失而非歧义', () => {
  const h = harness(); const { targets } = splitRegionGroup(h, '籍贯');
  const matches = h.matcher.matchEntriesToTargets(regionEntries(h, { nativePlace: '河北省' }), targets);
  assert.equal(matches.length, 1); assert.equal(matches[0].entry.regionParts.length, 1);
  assert.equal(targets[1].matchIssueCode, 'REGION_DATA_MISSING');
});
test('三级地区不受任务遍历顺序影响，重建后仍按局部层级分配', () => {
  const h = harness(); const entries = regionEntries(h, { nativePlace: '河北省石家庄市长安区' });
  for (let scan = 0; scan < 2; scan++) {
    const { targets } = splitRegionGroup(h, '籍贯', 3);
    const matches = h.matcher.matchEntriesToTargets(entries, [...targets].reverse());
    assert.deepEqual(Array.from(matches, m => m.entry.value), ['长安区', '石家庄市', '河北省']);
    assert.deepEqual(Array.from(matches, m => m.entry.key.split('.').at(-1)), ['2', '1', '0']);
  }
});
test('两个同义地区组不按顺序猜测，AI 也不能绕过歧义', () => {
  const h = harness(); const targets = [...splitRegionGroup(h, '籍贯').targets, ...splitRegionGroup(h, '籍贯').targets];
  const entries = regionEntries(h, { nativePlace: '河北省石家庄市' });
  const matches = h.matcher.matchEntriesToTargets(entries, targets);
  assert.equal(matches.length, 0);
  assert.equal(h.matcher.mergeAiMappings(entries, targets, matches, [{ targetIndex: 0, entryKey: entries[0].key, confidence: 1 }]).length, 0);
});
test('没有明确地区组标签不根据相邻位置给空城市控件借标签', () => {
  const h = harness(); const { targets } = splitRegionGroup(h, '个人信息');
  assert.equal(h.matcher.matchEntriesToTargets(regionEntries(h, { nativePlace: '河北省石家庄市' }), targets).length, 0);
});
test('真实扫描在城市节点替换后重新定位到同组市级任务', () => {
  const h = harness(); const { group, targets } = splitRegionGroup(h, '籍贯');
  let controls = targets.map(t => t.element);
  controls.forEach((element, i) => { element.getBoundingClientRect = () => ({ top: 0, left: i * 120, width: 100, height: 30 }); });
  h.context.document.querySelectorAll = selector => selector.startsWith('input:not(') ? controls : [];
  const profile = { basicInfo: { nativePlace: '河北省石家庄市' } }; h.api.runtime.profile = profile;
  const task = h.api.analyze(profile).matches.find(m => m.entry.value === '石家庄市');
  assert.ok(task);
  const replacement = new h.Input({ role: 'combobox' }); replacement.getBoundingClientRect = controls[1].getBoundingClientRect;
  controls[1].isConnected = false; group.children = group.children.filter(n => n !== controls[1]); group.append(replacement); controls = [controls[0], replacement];
  assert.equal(h.api.resolveCurrentTaskTarget(task).element, replacement);
});

test('没有nav语义的职位搜索框也排除在自动采集外', () => {
  const h = harness(); const page = regionalPage(h);
  const search = new h.Input({ placeholder: '搜索职位关键词' }); h.context.document.body.append(search);
  const analysis = h.api.analyze(h.api.runtime.profile);
  assert.equal(analysis.targets.some(t => t.element === search), false);
  assert.equal(analysis.targets.length, 3);
});
test('Phoenix独立form记录覆盖全部字段，不把学校和日期拆段', () => {
  const h = harness(); const page = regionalPage(h);
  const host = new h.Element({ class: 'ux-standard-form' }); const record = new h.Element({ class: 'form' });
  const body = new h.Element({ class: 'form-part-body' }); host.append(record); record.append(body); page.education.scope.append(host);
  const school = page.field(body, '学校名称'); school.parentElement.className = 'form-item';
  const start = page.field(body, '开始时间'); start.parentElement.className = 'form-item';
  assert.equal(h.api.repeatGroupKeyForElement(school), record);
  assert.equal(h.api.repeatGroupKeyForElement(start), record);
});
function phoenixSelectFixture() {
  const h = harness(); const surface = new h.Element({ class: 'phoenix-select' }); const input = new h.Input(); surface.append(input);
  const tip = new h.Element({ class: 'phoenix-select__tipEle' }); surface.append(tip);
  const panel = new h.Element({ class: 'constant-main-selector-container' }); panel.visible = false;
  const option = new h.Element({ class: 'list-item-container' }); option.textContent = '汉族';
  const icon = new h.Element({ class: 'icon-container' }); option.append(icon); panel.append(option);
  const selected = new h.Element({ class: 'select-text-label' }); selected.textContent = '汉族';
  const confirm = new h.Element({ class: 'phoenix-button' }); confirm.textContent = '确定'; panel.append(confirm);
  const cancel = new h.Element({ class: 'phoenix-button' }); cancel.textContent = '取消'; panel.append(cancel);
  surface.onClick = () => { panel.visible = true; };
  icon.onClick = () => { panel.append(selected); };
  confirm.onClick = () => { tip.textContent = '汉族'; input.value = '汉族'; panel.visible = false; };
  cancel.onClick = () => { panel.visible = false; };
  h.context.document.querySelectorAll = () => [panel];
  return { h, surface, input, tip, panel, option, icon, selected, confirm, cancel, entry: { value: '汉族', fieldType: 'select' } };
}
test('Phoenix必须点击图标并核对已选项，再确定和验证回显', async () => {
  const f = phoenixSelectFixture();
  assert.equal(await f.h.api.fillTarget(f.h.target(f.input), f.entry), true);
  assert.equal(f.option.clicks, 0); assert.equal(f.icon.clicks, 1); assert.equal(f.confirm.clicks, 1);
  assert.equal(f.cancel.clicks, 0); assert.ok(f.h.elapsed() >= 160);
});
test('Phoenix输入中的搜索词不能冒充选中值或日期', () => {
  const f = phoenixSelectFixture(); f.input.value = '汉族';
  assert.equal(f.h.api.targetReflectsValue({ ...f.h.target(f.input), verifyAsCombobox: true }, '汉族'), false);
  f.input.value = '2001-03-24';
  assert.equal(f.h.api.targetReflectsValue({ ...f.h.target(f.input), expectedFieldType: 'date' }, '2001-03-24'), false);
});
test('Phoenix点击未选中时不点确定，取消弹层并报告失败', async () => {
  const f = phoenixSelectFixture(); f.icon.onClick = () => {};
  await assert.rejects(f.h.api.fillTarget(f.h.target(f.input), f.entry), { code: 'CLICK_NOT_EFFECTIVE' });
  assert.equal(f.confirm.clicks, 0); assert.equal(f.cancel.clicks, 1);
});
test('Phoenix同名独立候选保留歧义，不按文字去重', async () => {
  const f = phoenixSelectFixture(); const other = new f.h.Element({ class: 'list-item-container' }); other.textContent = '汉族'; f.panel.append(other);
  await assert.rejects(f.h.api.fillTarget(f.h.target(f.input), f.entry), { code: 'OPTION_AMBIGUOUS' });
  assert.equal(f.icon.clicks, 0); assert.equal(f.confirm.clicks, 0);
});
test('Phoenix省级选择不截短县级资料，不确认半条地区路径', async () => {
  const f = phoenixSelectFixture(); f.panel.className = 'area-selector-container';
  await assert.rejects(f.h.api.fillTarget(f.h.target(f.input), { value: '河北省邯郸市磁县', fieldId: 'nativePlace', fieldType: 'region' }), { code: 'OPTION_NOT_FOUND', driver: 'phoenix-region' });
  assert.equal(f.confirm.clicks, 0);
});
test('Phoenix停止后不再点击确认或取消', async () => {
  const f = phoenixSelectFixture(); const operation = { controller: new AbortController() };
  f.icon.onClick = () => { operation.controller.abort(); };
  await assert.rejects(f.h.api.fillTarget(f.h.target(f.input), f.entry, operation), { name: 'AbortError' });
  assert.equal(f.confirm.clicks, 0); assert.equal(f.cancel.clicks, 0);
});
test('Phoenix月历按实际年月选格，不能直接写输入框冒充成功', async () => {
  const h = harness(); const surface = new h.Element({ class: 'phoenix-select' }); const input = new h.Input(); surface.append(input);
  const tip = new h.Element({ class: 'phoenix-select__tipEle' }); surface.append(tip);
  const panel = new h.Element({ class: 'phoenix-date-picker' }); panel.visible = false;
  panel.append(new h.Element({ class: 'phoenix-calendar-month-calendar' }));
  const year = new h.Element({ class: 'phoenix-calendar-month-panel-year-select-content' }); year.textContent = '2026'; panel.append(year);
  const prev = new h.Element({ class: 'phoenix-calendar-month-panel-prev-year-btn' }); panel.append(prev);
  prev.onClick = () => { year.textContent = String(Number(year.textContent) - 1); };
  const cell = new h.Element({ class: 'phoenix-calendar-month-panel-cell' }); cell.textContent = '9月';
  const anchor = new h.Element({ class: 'phoenix-calendar-month-panel-month' }); cell.append(anchor); panel.append(cell);
  anchor.onClick = () => { tip.textContent = `${year.textContent}-09`; input.value = tip.textContent; panel.visible = false; };
  input.onClick = () => { panel.visible = true; };
  h.context.document.querySelectorAll = () => panel.visible ? [panel] : [];
  assert.equal(await h.api.fillTarget(h.target(input), { value: '2024-09-01', fieldType: 'date' }), true);
  assert.equal(prev.clicks, 2); assert.equal(anchor.clicks, 1); assert.equal(input.events.includes('input'), false);
});

test('Phoenix等待异步加载选项，不能在空列表时立即放弃', async () => {
  const f = phoenixSelectFixture(); f.panel.children = f.panel.children.filter(x => x !== f.option);
  let elapsed = 0; f.h.setTick(ms => { elapsed += ms; if (elapsed >= 300 && !f.panel.children.includes(f.option)) f.panel.append(f.option); });
  assert.equal(await f.h.api.fillTarget(f.h.target(f.input), f.entry), true);
  assert.equal(f.confirm.clicks, 1);
});
test('Phoenix内联列表直接点唯一选项，并以真实选中标签验证', async () => {
  const f = phoenixSelectFixture(); f.panel.className = 'phoenix-selectList'; f.option.className = 'phoenix-selectList__listItem';
  f.option.onClick = () => { f.tip.textContent = '汉族'; f.panel.visible = false; };
  assert.equal(await f.h.api.fillTarget(f.h.target(f.input), f.entry), true);
  assert.equal(f.option.clicks, 1); assert.equal(f.confirm.clicks, 0);
});
test('Phoenix只读输入和错误控件不能冒充已接受的选项', () => {
  const f = phoenixSelectFixture(); f.input.readOnly = true; f.input.value = '汉族';
  assert.equal(f.h.api.targetReflectsValue({ ...f.h.target(f.input), verifyAsCombobox: true }, '汉族'), false);
  f.tip.textContent = '汉族'; f.surface.className += ' phoenix-select--error';
  assert.equal(f.h.api.targetReflectsValue({ ...f.h.target(f.input), verifyAsCombobox: true }, '汉族'), false);
});
test('Phoenix地区按省市名称导航、核对面包屑后选县区图标', async () => {
  const f = phoenixSelectFixture(); f.panel.className = 'area-selector-container'; f.option.className = 'area-item-container'; f.option.textContent = '乙县';
  f.selected.className = 'select-area-text-label'; f.selected.textContent = '乙县';
  const add = (name) => { const n = new f.h.Element({class:'area-item-container'}); n.textContent = name; const label = new f.h.Element({class:'area-text-label'}); n.append(label); n.append(new f.h.Element({class:'area-icon-right'})); return {n,label}; };
  const province = add('甲省'), city = add('甲市');
  const all = new f.h.Element({class:'phoenix-breadcrumb-text'}); all.textContent = '全部省市'; f.panel.append(all);
  const crumb = name => { const n = new f.h.Element({class:'phoenix-breadcrumb-text'}); n.textContent = name; f.panel.append(n); };
  f.panel.children = f.panel.children.filter(n => n !== f.option); f.panel.append(province.n);
  province.label.onClick = () => { crumb('甲省'); f.panel.children = f.panel.children.filter(n => n !== province.n); f.panel.append(city.n); };
  city.label.onClick = () => { crumb('甲市'); f.panel.children = f.panel.children.filter(n => n !== city.n); f.panel.append(f.option); };
  f.confirm.onClick = () => { f.tip.textContent = '乙县'; f.panel.visible = false; };
  assert.equal(await f.h.api.fillTarget(f.h.target(f.input), { value:'甲省甲市乙县', fieldType:'region', fieldId:'nativePlace'}), true);
  assert.equal(province.label.clicks, 1); assert.equal(city.label.clicks, 1); assert.equal(f.icon.clicks, 1); assert.equal(f.confirm.clicks, 1);
});
test('Phoenix地区跳转未得到对应面包屑时不能确认县区', async () => {
  const f = phoenixSelectFixture(); f.panel.className = 'area-selector-container'; f.option.className = 'area-item-container'; f.option.textContent = '甲省';
  const label = new f.h.Element({class:'area-text-label'}); f.option.append(label); f.option.append(new f.h.Element({class:'area-icon-right'}));
  await assert.rejects(f.h.api.fillTarget(f.h.target(f.input), {value:'甲省甲市乙县',fieldType:'region',fieldId:'nativePlace'}), {code:'CLICK_NOT_EFFECTIVE'});
  assert.equal(f.confirm.clicks, 0); assert.equal(f.icon.clicks, 0);
});

test('Phoenix图标的点击监听在SVG上时不能只点击外层span', async () => {
  const f = phoenixSelectFixture(); f.icon.onClick = () => {};
  const svg = new f.h.Element(); svg.tagName = 'SVG'; svg.click = undefined;
  svg.onEvent = event => { if (event.type === 'click') f.panel.append(f.selected); }; f.icon.append(svg);
  assert.equal(await f.h.api.fillTarget(f.h.target(f.input), f.entry), true);
  assert.equal(f.icon.clicks, 0); assert.ok(svg.events.includes('click')); assert.equal(f.confirm.clicks, 1);
});
test('Phoenix嵌套控件从完整字段获取明确标签，学历不会与专业分类竞争', () => {
  const h = harness(); const field = new h.Element({class:'form-item form-item--phoenix'});
  const label = new h.Element(); label.tagName = 'LABEL'; label.textContent = '学历'; field.append(label);
  const control = new h.Element({class:'form-item__control'}); field.append(control);
  let parent = control;
  for (let i=0;i<6;i++) { const n = new h.Element(); parent.append(n); parent = n; }
  const input = new h.Input(); parent.append(input);
  const metadata = h.api.metadataFor(input, 'text');
  assert.equal(metadata.label, '学历');
  const entries = h.matcher.buildProfileEntries({education:[{educationLevel:'硕士',majorCategory:'工学',educationForm:'统招全日制'}]},h.context.OfferResumeSchema.RESUME_SCHEMA);
  const target = { ...h.target(input), metadata: {...metadata,sectionContext:'教育经历'},repeatGroupKey:field,repeatPhysicalKey:field };
  const matches = entries.map(entry => ({entry,score:h.matcher.scoreMatch(entry,target.metadata)})).filter(x => x.score >= 70);
  assert.equal(matches.length,1,JSON.stringify(matches.map(x=>({field:x.entry.fieldId,aliases:x.entry.aliases,score:x.score})))); assert.equal(matches[0].entry.fieldId,'educationLevel');
});

test('Phoenix确认按钮必须点击真实内容节点，外壳点击不能冒充确认', async () => {
  const f = phoenixSelectFixture(); const content = new f.h.Element({class:'phoenix-button__content'}); content.textContent = '确定'; f.confirm.append(content);
  content.onClick = f.confirm.onClick; f.confirm.onClick = () => {};
  assert.equal(await f.h.api.fillTarget(f.h.target(f.input), f.entry), true);
  assert.equal(f.confirm.clicks, 0); assert.equal(content.clicks, 1);
});

function proxyFixture(h, kind = 'combobox') {
  const parent = new h.Element();
  const root = new h.Element({ class: kind === 'radio' ? 'radioChoices' : 'dropdownWidget' });
  const input = new h.Input({ name: 'choiceCode' }); input.style.display = 'none'; input.visible = false;
  const trigger = new h.Element({ class: 'toggle-button' }); trigger.textContent = '请选择';
  const panel = new h.Element(); panel.tagName = 'UL'; panel.visible = kind === 'radio';
  const options = ['甲', '乙'].map((text, i) => {
    const option = new h.Element({ value: String(i + 1) });
    option.tagName = kind === 'radio' ? 'LABEL' : 'LI'; option.textContent = text;
    option.onClick = () => { input.value = option.getAttribute('value'); trigger.textContent = text; panel.visible = false; };
    return option;
  });
  if (kind === 'radio') options.forEach(option => root.append(option));
  else { root.append(trigger); root.append(panel); options.forEach(option => panel.append(option)); }
  parent.append(root); parent.append(input); h.context.document.body.append(parent);
  trigger.onClick = () => { panel.visible = true; };
  return { root, input, trigger, panel, options };
}

test('隐藏编码选择控件按唯一局部结构采集，不依赖站点或固定类名', () => {
  const h = harness(); const f = proxyFixture(h);
  h.context.document.querySelectorAll = selector => h.context.document.body.querySelectorAll(selector);
  const targets = h.api.collectTargets();
  assert.equal(targets.length, 1);
  assert.equal(targets[0].kind, 'combobox');
  assert.equal(targets[0].metadata.name, 'choiceCode');
});

test('隐藏编码下拉通过真实选项点击写入，编码和显示文字都必须一致', async () => {
  const h = harness(); const f = proxyFixture(h);
  const target = h.target(f.root, 'combobox');
  assert.equal(await h.api.fillTarget(target, { value: '乙', fieldType: 'select' }), true);
  assert.equal(f.input.value, '2');
  assert.equal(f.options[1].clicks, 1);
  f.trigger.textContent = '甲';
  assert.equal(h.api.targetReflectsValue(target, '乙'), false);
  f.input.value = ''; f.trigger.textContent = '乙';
  assert.equal(h.api.targetReflectsValue(target, '乙'), false);
});

test('隐藏编码单选通过选项编码验证并保留已有选中值', async () => {
  const h = harness(); const f = proxyFixture(h, 'radio');
  const target = { ...h.target(f.root, 'radio'), elements: f.options };
  assert.equal(await h.api.fillTarget(target, { value: '甲', fieldType: 'select' }), true);
  assert.equal(f.input.value, '1');
  assert.equal(h.api.hasExistingValue(target), true);
  f.input.value = '2';
  assert.equal(h.api.targetReflectsValue(target, '甲'), false);
});

test('隐藏编码控件有多个输入、重复编码或无完整选项时拒绝识别', () => {
  const h = harness(); const f = proxyFixture(h);
  f.options[1].attrs.value = '1';
  assert.equal(h.api.proxyChoiceControl(f.root), null);
  f.options[1].attrs.value = '2';
  delete f.options[1].attrs.value;
  assert.equal(h.api.proxyChoiceControl(f.root), null);
  f.options[1].attrs.value = '2';
  f.root.parentElement.append(new h.Input());
  assert.equal(h.api.proxyChoiceControl(f.root), null);
});

test('隐藏编码下拉同名选项保持歧义，不点击或直接修改隐藏输入', async () => {
  const h = harness(); const f = proxyFixture(h); f.options[1].textContent = '甲';
  const target = h.target(f.root, 'combobox');
  await assert.rejects(h.api.fillTarget(target, { value: '甲', fieldType: 'select' }), error => error.code === 'OPTION_AMBIGUOUS');
  assert.equal(f.input.value, '');
  assert.equal(f.options.reduce((n, option) => n + option.clicks, 0), 0);
});

test('普通日期输入读取关联触发器的斜杠格式并通过真实事件验证', async () => {
  const h = harness(); const parent = new h.Element(); const input = new h.Input(); input.id = 'birthday';
  const trigger = new h.Element({ onclick: "calendar({elem:'#birthday',format:'YYYY/MM/DD'})" });
  parent.append(input); parent.append(trigger);
  input.onEvent = () => { input.attrs['aria-invalid'] = /^\d{4}\/\d{2}\/\d{2}$/.test(input.value) ? 'false' : 'true'; };
  assert.equal(await h.api.fillTarget(h.target(input), { value: '2000-02-29', fieldType: 'date' }), true);
  assert.equal(input.value, '2000/02/29');
});

test('日期格式不能从不关联或互相冲突的触发器借用，原生日期仍用ISO', () => {
  const h = harness(); const parent = new h.Element(); const input = new h.Input(); input.id = 'date'; parent.append(input);
  const other = new h.Element({ onclick: "calendar({elem:'#other',format:'YYYY/MM/DD'})" }); parent.append(other);
  assert.equal(h.api.formattedDateInput(h.target(input), '2000-02-29'), '2000-02-29');
  other.attrs.onclick = "calendar({elem:'#date',format:'YYYY/MM/DD'})";
  parent.append(new h.Element({ onclick: "calendar({elem:'#date',format:'YYYY-MM-DD'})" }));
  assert.equal(h.api.dateFormatHint(input), '');
  input.type = 'date'; input.attrs['data-format'] = 'YYYY/MM/DD';
  assert.equal(h.api.formattedDateInput(h.target(input), '2000-02-29'), '2000-02-29');
});


test('隐藏编码控件已有值保护和停止阻止任何后续点击', async () => {
  const h = harness(); const f = proxyFixture(h); const target = h.target(f.root, 'combobox');
  f.input.value = '1'; f.trigger.textContent = '甲';
  await assert.rejects(h.api.fillTarget(target, { value: '乙', fieldType: 'select' }, { protectExisting: true }), error => error.name === 'ExistingValueError');
  assert.equal(f.trigger.clicks, 0); assert.equal(f.input.value, '1');
  const controller = new AbortController(); controller.abort();
  await assert.rejects(h.api.fillTarget(target, { value: '乙', fieldType: 'select' }, { controller }), error => error.name === 'AbortError');
  assert.equal(f.trigger.clicks, 0); assert.equal(f.input.value, '1');
});


function sectionHarness() {
  const h = harness(); const doc = h.context.document;
  doc.body.tagName = 'BODY';
  doc.querySelectorAll = selector => doc.body.querySelectorAll(selector);
  function block(title, labels, headingTag = 'H2') {
    const container = new h.Element();
    const heading = new h.Element(); heading.tagName = headingTag; heading.textContent = title;
    container.append(heading);
    const inputs = labels.map(label => { const input = new h.Input({ 'aria-label': label }); container.append(input); return input; });
    doc.body.append(container); return { container, heading, inputs };
  }
  async function finish() {
    for (let i = 0; i < 2500 && ['running', 'preparing'].includes(h.api.runtime.status); i++) await Promise.resolve();
    assert.equal(h.api.runtime.status, 'completed', JSON.stringify(h.api.publicStatus().failedFields));
  }
  return { ...h, block, finish };
}
test('半自动暂停时手动标题定位不改变任务缓存、范围或监听，继续后仍填完', async () => {
  const source = await readFile(new URL('../content/floating-ui.js', import.meta.url), 'utf8');
  const h = sectionHarness(); const mutate = observePage(h);
  const a = h.block('基本信息', ['姓名', '手机号']);
  const selected = h.api.selectSection(a.heading);
  const profile = { basicInfo: { name: '测试姓名', phone: '13800000000' } };
  await h.api.startSection(profile, { selectionId: selected.id, sectionId: 'basicInfo', delay: 300 });
  h.api.pause();
  const before = h.api.runtime.latestAnalysis;
  const history = h.api.runtime.recordHistory;
  const timing = JSON.stringify(h.api.runtime.timing);
  const watchers = mutate.active();
  h.context.profile = profile;
  h.context.engine = h.context.OfferAutofillRuntime;
  h.context.directTargetNearTitle = () => a.inputs[0];
  vm.runInContext(source.slice(source.indexOf('function chooseTitleMatch('), source.indexOf('function focusMatchedEntry(')), h.context);
  const chosen = h.context.chooseTitleMatch([{ entry: before.entries[0], score: 100 }], a.heading);
  assert.equal(chosen.target, a.inputs[0]);
  assert.equal(h.api.runtime.latestAnalysis, before);
  assert.equal(h.api.runtime.recordHistory, history);
  assert.equal(JSON.stringify(h.api.runtime.timing), timing);
  assert.deepEqual(mutate.active(), watchers);
  assert.ok(before.matches.every(match => match.target.sectionStableKey === selected.id));
  h.api.resume(); await h.finish();
  assert.deepEqual(a.inputs.map(input => input.value), ['测试姓名', '13800000000']);
  assert.equal(h.api.publicStatus().failedCount, 0);
});

test('手动定位扫描失败也恢复自动任务的采集上下文和监听', async () => {
  const h = sectionHarness(); const mutate = observePage(h);
  const a = h.block('基本信息', ['姓名']);
  h.api.runtime.profile = { basicInfo: { name: '测试姓名' } };
  const before = h.api.analyze(h.api.runtime.profile);
  const watchers = mutate.active(); const query = h.context.document.querySelectorAll;
  h.context.document.querySelectorAll = () => { throw new Error('扫描失败'); };
  assert.throws(() => h.context.OfferAutofillRuntime.manualMatches(h.api.runtime.profile), /扫描失败/);
  h.context.document.querySelectorAll = query;
  assert.equal(h.api.runtime.latestAnalysis, before);
  assert.deepEqual(mutate.active(), watchers);
  assert.equal(h.api.resolveCurrentTaskTarget(before.tasks[0]).element, a.inputs[0]);
  a.inputs[0].attrs['aria-label'] = '未知含义';
  mutate({ type: 'attributes', attributeName: 'aria-label', target: a.inputs[0] });
  assert.throws(() => h.api.resolveCurrentTaskTarget(before.tasks[0]), /无法唯一确认/);
});

test('未开始自动任务也能独立匹配手动资料，不发布分析缓存', () => {
  const h = sectionHarness(); const a = h.block('基本信息', ['姓名']);
  const matches = h.context.OfferAutofillRuntime.manualMatches({ basicInfo: { name: '测试姓名' } });
  assert.equal(matches[0].target.element, a.inputs[0]);
  assert.equal(matches[0].entry.value, '测试姓名');
  assert.equal(h.api.runtime.latestAnalysis, null);
  assert.equal(h.api.runtime.timing.collectedTargets, 0);
});

test('半自动仅填写选中的网页实例和简历分区，诊断与未使用资料也受限', async () => {
  const h = sectionHarness();
  const a = h.block('基本信息', ['姓名', '手机号', '不支持的说明']);
  const b = h.block('基本信息', ['姓名']);
  const selected = h.api.selectSection(a.heading);
  await h.api.startSection({ basicInfo: { name: '测试姓名', phone: '13800000000' }, education: [{ schoolName: '其他分区' }] },
    { selectionId: selected.id, sectionId: 'basicInfo', delay: 0, autoUpload: true });
  await h.finish();
  assert.equal(a.inputs[0].value, '测试姓名'); assert.equal(a.inputs[1].value, '13800000000');
  assert.equal(b.inputs[0].value, ''); assert.equal(a.inputs[2].value, '');
  const status = h.api.publicStatus();
  assert.equal(status.filled, 2); assert.equal(status.fields.length, 1);
  assert.ok(status.fieldChoices.every(choice => choice.key.startsWith('basicInfo.')));
  assert.ok(status.unusedEntries.every(entry => entry.sectionId === 'basicInfo'));
  assert.match(status.currentLabel, /自行保存/);
  assert.equal(h.api.runtime.options.autoUpload, false);
});
test('半自动接受未知网页标题的用户对应关系，但不跨越同级大标题', async () => {
  const h = sectionHarness(); const a = h.block('个人资料编辑', ['姓名']);
  const boundary = new h.Element(); boundary.tagName = 'H2'; boundary.textContent = '下一部分';
  const outside = new h.Input({ 'aria-label': '手机号' }); a.container.append(boundary); a.container.append(outside);
  const selected = h.api.selectSection(a.heading);
  assert.equal(selected.controls, 1);
  await h.api.startSection({ basicInfo: { name: '本部分', phone: '13800000000' } }, { selectionId: selected.id, sectionId: 'basicInfo' });
  await h.finish(); assert.equal(a.inputs[0].value, '本部分'); assert.equal(outside.value, '');
});
test('半自动显式选第2条经历，不新增、不保存、不写另一资料记录', async () => {
  const h = sectionHarness(); const a = h.block('教育经历', ['学校名称', '专业']);
  const add = new h.Element(); add.tagName = 'BUTTON'; add.textContent = '新增'; a.container.append(add);
  const save = new h.Element(); save.tagName = 'BUTTON'; save.textContent = '保存'; a.container.append(save);
  const selected = h.api.selectSection(a.heading);
  await h.api.startSection({ education: [{ schoolName: '第一所', major: '第一专业' }, { schoolName: '第二所', major: '第二专业' }] },
    { selectionId: selected.id, sectionId: 'education', recordIndex: 1 });
  await h.finish();
  assert.equal(a.inputs[0].value, '第二所'); assert.equal(a.inputs[1].value, '第二专业');
  assert.equal(add.clicks, 0); assert.equal(save.clicks, 0);
  assert.ok(h.api.publicStatus().fieldChoices.every(choice => choice.key.startsWith('education.1.')));
});
test('半自动单条获奖表单清空后依次填写下一条，耗尽后拒绝重复第一条', async () => {
  const h = sectionHarness(); const a = h.block('获奖经历', ['奖项名称', '颁发单位']);
  const profile = { award: [
    { name: '第一奖项', awardingUnit: '第一单位' },
    { name: '第二奖项', awardingUnit: '第二单位' },
    { name: '第三奖项', awardingUnit: '第三单位' }
  ] };
  for (let index = 0; index < 3; index++) {
    a.inputs.forEach(input => { input.value = ''; });
    const selected = h.api.selectSection(a.heading);
    await h.api.startSection(profile, { selectionId: selected.id, sectionId: 'award', delay: 0 }); await h.finish();
    assert.deepEqual(a.inputs.map(input => input.value), [profile.award[index].name, profile.award[index].awardingUnit]);
    assert.equal(h.api.publicStatus().sectionRun.recordIndex, index);
    assert.ok(h.api.publicStatus().fieldChoices.every(choice => choice.key.startsWith(`award.${index}.`)));
  }
  a.inputs.forEach(input => { input.value = ''; });
  const selected = h.api.selectSection(a.heading);
  await assert.rejects(h.api.startSection(profile, { selectionId: selected.id, sectionId: 'award' }), /已逐条填写完毕/);
  assert.deepEqual(a.inputs.map(input => input.value), ['', '']);
});
test('半自动保存后替换整个弹窗仍延续记录，同一非空表单重填保持原记录', async () => {
  const h = sectionHarness(); const page = dialogPage(h);
  const profile = { education: [{ schoolName: '第一学校', major: '第一专业' }, { schoolName: '第二学校', major: '第二专业' }] };
  const a = page.dialog('教育经历', ['学校名称', '专业']);
  let selected = h.api.selectSection(a.head);
  await h.api.startSection(profile, { selectionId: selected.id, sectionId: 'education' }); await h.finish();
  await h.api.startSection(profile, { selectionId: selected.id, sectionId: 'education', overwrite: true }); await h.finish();
  assert.deepEqual(a.inputs.map(input => input.value), ['第一学校', '第一专业']);
  page.close(a.node);
  const b = page.dialog('教育经历', ['学校名称', '专业']);
  await h.api.startSection(profile, { selectionId: selected.id, sectionId: 'education' }); await h.finish();
  assert.deepEqual(b.inputs.map(input => input.value), ['第二学校', '第二专业']);
});
test('半自动同分区弹窗连续重建无需重选标题，仍绑定完整的下一条', async () => {
  const h = sectionHarness(); const page = dialogPage(h);
  const profile = { familyMember: [
    { name: '成员甲', employer: '单位甲', position: '职务甲' },
    { name: '成员乙', employer: '单位乙', position: '职务乙' },
    { name: '成员丙', employer: '单位丙', position: '职务丙' }
  ] };
  let dialog = page.dialog('家庭成员', ['姓名', '工作单位', '职务']);
  const selected = h.api.selectSection(dialog.head);
  for (let i = 0; i < 3; i++) {
    await h.api.startSection(profile, { selectionId: selected.id, sectionId: 'familyMember' }); await h.finish();
    assert.deepEqual(dialog.inputs.map(input => input.value), [profile.familyMember[i].name, profile.familyMember[i].employer, profile.familyMember[i].position]);
    assert.equal(h.api.publicStatus().sectionRun.recordIndex, i);
    if (i < 2) { page.close(dialog.node); dialog = page.dialog('家庭成员', ['姓名', '工作单位', '职务']); }
  }
});
test('半自动旧弹窗被隐藏后可重新绑定唯一同标题的新弹窗', async () => {
  const h = sectionHarness(); const page = dialogPage(h);
  const a = page.dialog('教育经历', ['学校名称']); const selected = h.api.selectSection(a.head);
  const profile = { education: [{ schoolName: '第一学校' }, { schoolName: '第二学校' }] };
  await h.api.startSection(profile, { selectionId: selected.id, sectionId: 'education' }); await h.finish();
  for (const node of [a.node, ...a.node.querySelectorAll('*')]) node.visible = false;
  const b = page.dialog('教育经历', ['学校名称']);
  await h.api.startSection(profile, { selectionId: selected.id, sectionId: 'education' }); await h.finish();
  assert.equal(b.inputs[0].value, '第二学校'); assert.equal(a.inputs[0].value, '第一学校');
});
test('半自动新弹窗跨分区、跨路由或存在多个候选时不自动换范围', async () => {
  for (const kind of ['section', 'route', 'multiple', 'still-open']) {
    const h = sectionHarness(); const page = dialogPage(h);
    const a = page.dialog('教育经历', ['学校名称']); const selected = h.api.selectSection(a.head);
    if (kind !== 'still-open') page.close(a.node);
    else a.head.isConnected = false;
    const b = page.dialog(kind === 'section' ? '实习经历' : '教育经历', ['学校名称']);
    if (kind === 'multiple') page.dialog('教育经历', ['学校名称']);
    if (kind === 'route') h.context.location.href = 'https://example.test/apply#/other';
    await assert.rejects(h.api.startSection({ education: [{ schoolName: '不能跨范围' }] },
      { selectionId: selected.id, sectionId: 'education' }), /分区已变化/);
    assert.equal(b.inputs[0].value, '');
  }
});
test('半自动填写过程中弹窗被替换仍停止，不将运行任务迁移到新弹窗', async () => {
  const h = sectionHarness(); const page = dialogPage(h);
  const a = page.dialog('教育经历', ['学校名称', '专业']); const selected = h.api.selectSection(a.head);
  await h.api.startSection({ education: [{ schoolName: '第一学校', major: '第一专业' }] },
    { selectionId: selected.id, sectionId: 'education', delay: 300 });
  h.api.pause(); page.close(a.node);
  const b = page.dialog('教育经历', ['学校名称', '专业']); h.api.resume();
  for (let i = 0; i < 2500 && ['running', 'preparing', 'paused'].includes(h.api.runtime.status); i++) await Promise.resolve();
  assert.equal(h.api.runtime.status, 'stopped');
  assert.deepEqual(b.inputs.map(input => input.value), ['', '']);
});
test('半自动手动指定记录优先，之后自动选择尚未填写记录', async () => {
  const h = sectionHarness(); const a = h.block('教育经历', ['学校名称']);
  const profile = { education: [{ schoolName: '第一学校' }, { schoolName: '第二学校' }] };
  const selected = h.api.selectSection(a.heading);
  await h.api.startSection(profile, { selectionId: selected.id, sectionId: 'education', recordIndex: 1 }); await h.finish();
  assert.equal(a.inputs[0].value, '第二学校'); a.inputs[0].value = '';
  await h.api.startSection(profile, { selectionId: selected.id, sectionId: 'education' }); await h.finish();
  assert.equal(a.inputs[0].value, '第一学校'); a.inputs[0].value = '';
  await h.api.startSection(profile, { selectionId: selected.id, sectionId: 'education', recordIndex: 0 }); await h.finish();
  assert.equal(a.inputs[0].value, '第一学校');
});
test('半自动填写失败不消耗记录序号', async () => {
  const h = sectionHarness(); const a = h.block('教育经历', ['学校名称', '专业']);
  const profile = { education: [{ schoolName: '第一学校', major: '第一专业' }, { schoolName: '第二学校', major: '第二专业' }] };
  const selected = h.api.selectSection(a.heading);
  a.inputs[1].onEvent = () => { a.inputs[1].value = ''; };
  await h.api.startSection(profile, { selectionId: selected.id, sectionId: 'education' }); await h.finish();
  assert.ok(h.api.publicStatus().failedCount > 0);
  a.inputs.forEach(input => { input.value = ''; }); a.inputs[1].onEvent = null;
  await h.api.startSection(profile, { selectionId: selected.id, sectionId: 'education' }); await h.finish();
  assert.deepEqual(a.inputs.map(input => input.value), ['第一学校', '第一专业']);
});
test('半自动部分字段失败后，关闭第一条再开弹窗自动填写第二条', async () => {
  const h = sectionHarness(); const page = dialogPage(h);
  const profile = { education: [{ schoolName: '第一学校', major: '第一专业' }, { schoolName: '第二学校', major: '第二专业' }] };
  const a = page.dialog('教育经历', ['学校名称', '专业']); const selected = h.api.selectSection(a.head);
  a.inputs[1].onEvent = () => { a.inputs[1].value = ''; };
  await h.api.startSection(profile, { selectionId: selected.id, sectionId: 'education' }); await h.finish();
  assert.equal(a.inputs[0].value, '第一学校'); assert.ok(h.api.publicStatus().failedCount > 0);
  page.close(a.node); const b = page.dialog('教育经历', ['学校名称', '专业']);
  await h.api.startSection(profile, { selectionId: selected.id, sectionId: 'education' }); await h.finish();
  assert.deepEqual(b.inputs.map(input => input.value), ['第二学校', '第二专业']);
  assert.equal(h.api.publicStatus().sectionRun.recordIndex, 1);
});
test('半自动新的页面运行读取已保存的第一条，自动选择第二条而不需手动指定', async () => {
  const h = sectionHarness(); const page = dialogPage(h);
  const point = page.entry('家庭信息', () => {});
  const list = new h.Element({ class: 'hc-list-detail' }); const row = new h.Element({ 'ng-repeat': 'item in list' });
  row.textContent = '成员甲 单位甲 职务甲'; list.append(row); point.block.append(list);
  const dialog = page.dialog('家庭成员', ['姓名', '工作单位', '职务']); const selected = h.api.selectSection(dialog.head);
  const profile = { familyMember: [{ name: '成员甲', employer: '单位甲', position: '职务甲' },
    { name: '成员乙', employer: '单位乙', position: '职务乙' }] };
  await h.api.startSection(profile, { selectionId: selected.id, sectionId: 'familyMember' }); await h.finish();
  assert.deepEqual(dialog.inputs.map(input => input.value), ['成员乙', '单位乙', '职务乙']);
  assert.equal(h.api.publicStatus().sectionRun.recordIndex, 1);
  assert.equal(point.add.clicks, 0);
});
test('半自动网页既有记录无法确认时不按数量跳过或重新填写第一条', async () => {
  const h = sectionHarness(); const page = dialogPage(h);
  const point = page.entry('家庭信息', () => {});
  const list = new h.Element({ class: 'hc-list-detail' }); const row = new h.Element({ 'ng-repeat': 'item in list' });
  row.textContent = '另一个家庭成员'; list.append(row); point.block.append(list);
  const dialog = page.dialog('家庭成员', ['姓名']); const selected = h.api.selectSection(dialog.head);
  const profile = { familyMember: [{ name: '成员甲' }, { name: '成员乙' }] };
  await assert.rejects(h.api.startSection(profile, { selectionId: selected.id, sectionId: 'familyMember' }), /无法确认/);
  assert.equal(dialog.inputs[0].value, '');
  await h.api.startSection(profile, { selectionId: selected.id, sectionId: 'familyMember', recordIndex: 0 }); await h.finish();
  assert.equal(dialog.inputs[0].value, '成员甲');
});
test('半自动所有字段均失败时，打开新弹窗仍重试第一条', async () => {
  const h = sectionHarness(); const page = dialogPage(h);
  const profile = { education: [{ schoolName: '第一学校' }, { schoolName: '第二学校' }] };
  const a = page.dialog('教育经历', ['学校名称']); const selected = h.api.selectSection(a.head);
  a.inputs[0].onEvent = () => { a.inputs[0].value = ''; };
  await h.api.startSection(profile, { selectionId: selected.id, sectionId: 'education' }); await h.finish();
  assert.equal(h.api.publicStatus().filled, 0);
  page.close(a.node); const b = page.dialog('教育经历', ['学校名称']);
  await h.api.startSection(profile, { selectionId: selected.id, sectionId: 'education' }); await h.finish();
  assert.equal(b.inputs[0].value, '第一学校');
});
test('半自动停止不消耗记录，重新开始仍填写当前条', async () => {
  const h = sectionHarness(); const a = h.block('教育经历', ['学校名称', '专业']);
  const profile = { education: [{ schoolName: '第一学校', major: '第一专业' }, { schoolName: '第二学校', major: '第二专业' }] };
  const selected = h.api.selectSection(a.heading);
  await h.api.startSection(profile, { selectionId: selected.id, sectionId: 'education', delay: 300 });
  h.api.stop();
  for (let i = 0; i < 100; i++) await Promise.resolve();
  a.inputs.forEach(input => { input.value = ''; });
  await h.api.startSection(profile, { selectionId: selected.id, sectionId: 'education' }); await h.finish();
  assert.deepEqual(a.inputs.map(input => input.value), ['第一学校', '第一专业']);
});
test('半自动分区进度互不干扰，资料或路由变化重置序号', async () => {
  const h = sectionHarness(); const a = h.block('教育经历', ['学校名称']); const b = h.block('获奖经历', ['奖项名称']);
  let profile = { education: [{ schoolName: '第一学校' }, { schoolName: '第二学校' }], award: [{ name: '第一奖项' }, { name: '第二奖项' }] };
  async function fill(block, sectionId) {
    block.inputs[0].value = ''; const selected = h.api.selectSection(block.heading);
    await h.api.startSection(profile, { selectionId: selected.id, sectionId }); await h.finish();
  }
  await fill(a, 'education'); await fill(b, 'award'); assert.equal(b.inputs[0].value, '第一奖项');
  await fill(a, 'education'); assert.equal(a.inputs[0].value, '第二学校');
  profile = { ...profile, education: [{ schoolName: '修改后第一学校' }, { schoolName: '修改后第二学校' }] };
  await fill(a, 'education'); assert.equal(a.inputs[0].value, '修改后第一学校');
  h.context.location.href = 'https://example.test/apply#/new';
  await fill(a, 'education'); assert.equal(a.inputs[0].value, '修改后第一学校');
});
test('半自动多条同时展开仍匹配全部记录，不限制为下一条', async () => {
  const h = sectionHarness(); const a = h.block('教育经历', ['学校名称', '学校名称']);
  const selected = h.api.selectSection(a.heading);
  await h.api.startSection({ education: [{ schoolName: '第一学校' }, { schoolName: '第二学校' }] },
    { selectionId: selected.id, sectionId: 'education' }); await h.finish();
  assert.deepEqual(a.inputs.map(input => input.value), ['第一学校', '第二学校']);
  assert.equal(h.api.publicStatus().sectionRun.recordIndex, undefined);
});
test('半自动空表单中的选择提示不阻止下一条记录推进', async () => {
  const h = sectionHarness(); const page = dialogPage(h);
  const a = page.dialog('获奖经历', ['奖项类别', '奖项名称']);
  const profile = { award: [{ name: '第一奖项' }, { name: '第二奖项' }] };
  const selected = h.api.selectSection(a.head);
  for (const item of profile.award) {
    a.inputs[0].value = '请选择奖项类别'; a.inputs[1].value = '';
    await h.api.startSection(profile, { selectionId: selected.id, sectionId: 'award' }); await h.finish();
    assert.equal(a.inputs[1].value, item.name);
    assert.equal(a.inputs[0].value, '请选择奖项类别');
  }
});
test('半自动分区保留已有值，只有显式覆盖才重写', async () => {
  const h = sectionHarness(); const a = h.block('基本信息', ['姓名']); a.inputs[0].value = '网页已有姓名';
  const selected = h.api.selectSection(a.heading);
  const profile = { basicInfo: { name: '本地姓名' } };
  await h.api.startSection(profile, { selectionId: selected.id, sectionId: 'basicInfo' }); await h.finish();
  assert.equal(a.inputs[0].value, '网页已有姓名');
  await h.api.startSection(profile, { selectionId: selected.id, sectionId: 'basicInfo', overwrite: true }); await h.finish();
  assert.equal(a.inputs[0].value, '本地姓名');
});
test('半自动不覆盖已知标题的冲突选择，拒绝自定义信息和空资料', async () => {
  const h = sectionHarness(); const a = h.block('项目经历', ['项目名称']); const selected = h.api.selectSection(a.heading);
  await assert.rejects(h.api.startSection({ education: [{ schoolName: '学校' }] }, { selectionId: selected.id, sectionId: 'education' }), /含义冲突/);
  await assert.rejects(h.api.startSection({}, { selectionId: selected.id, sectionId: 'customInfo' }), /有效的简历分区/);
  await assert.rejects(h.api.startSection({}, { selectionId: selected.id, sectionId: 'project' }), /没有可自动填写/);
  assert.equal(a.inputs[0].value, '');
});
test('半自动不把字段标题、导航标题或未展开分区当作可填范围', () => {
  const h = sectionHarness(); const a = h.block('基本信息', ['姓名']);
  assert.throws(() => h.api.selectSection(a.inputs[0]), /大标题/);
  const nav = new h.Element(); nav.tagName = 'NAV'; a.container.children.splice(0, 1); nav.append(a.heading); a.container.append(nav);
  assert.throws(() => h.api.selectSection(a.heading), /导航/);
  const empty = h.block('教育经历', []);
  assert.throws(() => h.api.selectSection(empty.heading), /边界/);
});
test('半自动标题替换、移动及同级边界变化均停止，不自动改选整页', async () => {
  for (const change of ['detach', 'move', 'boundary', 'rename']) {
    const h = sectionHarness(); const a = h.block('基本信息', ['姓名']); const selected = h.api.selectSection(a.heading);
    if (change === 'detach') a.heading.isConnected = false;
    if (change === 'move') { const other = new h.Element(); a.container.append(other); a.heading.parentElement = other; }
    if (change === 'boundary') { const next = new h.Element(); next.tagName = 'H2'; next.textContent = '下一部分'; a.container.append(next); }
    if (change === 'rename') a.heading.textContent = '教育经历';
    await assert.rejects(h.api.startSection({ basicInfo: { name: '不应填写' } }, { selectionId: selected.id, sectionId: 'basicInfo' }), /分区已变化/);
    assert.equal(a.inputs[0].value, '');
  }
});
test('半自动异步写入前复查选中分区，目标移出后拒绝写入', async () => {
  const h = sectionHarness(); const a = h.block('基本信息', ['姓名']); const b = h.block('基本信息', ['姓名']);
  const selected = h.api.selectSection(a.heading);
  await h.api.startSection({ basicInfo: { name: '本分区' } }, { selectionId: selected.id, sectionId: 'basicInfo' }); await h.finish();
  const scope = h.api.runtime.options.sectionScope;
  a.container.children.splice(a.container.children.indexOf(a.inputs[0]), 1); b.container.append(a.inputs[0]); a.inputs[0].value = '';
  await assert.rejects(h.api.fillTarget(h.target(a.inputs[0]), { value: '不能越界', fieldType: 'text' }, { sectionScope: scope }), /移出所选分区/);
  assert.equal(a.inputs[0].value, '');
});
test('半自动单项重试也不能逃出所选网页和简历分区', async () => {
  const h = sectionHarness(); const a = h.block('基本信息', ['姓名']); const b = h.block('基本信息', ['手机号']);
  const selected = h.api.selectSection(a.heading);
  await h.api.startSection({ basicInfo: { name: '本分区', phone: '13800000000' } }, { selectionId: selected.id, sectionId: 'basicInfo' }); await h.finish();
  const target = h.api.collectTargets().find(target => target.element === b.inputs[0]);
  await assert.rejects(h.api.retryField(target.key), /结构已变化/);
  assert.equal(b.inputs[0].value, '');
});
test('半自动不把更深层的其他经历标题内字段归入所选分区', async () => {
  const h = sectionHarness(); const a = h.block('教育经历', ['学校名称']);
  const nested = new h.Element(); nested.tagName = 'H3'; nested.textContent = '项目经历'; a.container.append(nested);
  const outside = new h.Input({ 'aria-label': '学校名称' }); a.container.append(outside);
  const selected = h.api.selectSection(a.heading);
  await h.api.startSection({ education: [{ schoolName: '正确学校' }] }, { selectionId: selected.id, sectionId: 'education' }); await h.finish();
  assert.equal(a.inputs[0].value, '正确学校'); assert.equal(outside.value, '');
});
test('半自动选择期间不允许抢占运行中的任务，停止后可重新选择', () => {
  const h = sectionHarness(); const a = h.block('基本信息', ['姓名']);
  h.api.runtime.status = 'running'; assert.throws(() => h.api.selectSection(a.heading), /先停止/);
  h.api.stop(); assert.equal(h.api.selectSection(a.heading).title, '基本信息');
});


test('半自动不从所选范围外借字段标签猜填无标题控件', async () => {
  const h = sectionHarness();
  const outsideLabel = new h.Element(); outsideLabel.tagName = 'LABEL'; outsideLabel.textContent = '姓名'; h.context.document.body.append(outsideLabel);
  const a = h.block('当前资料编辑', ['']);
  const selected = h.api.selectSection(a.heading);
  await h.api.startSection({ basicInfo: { name: '不应猜填' } }, { selectionId: selected.id, sectionId: 'basicInfo' }); await h.finish();
  assert.equal(a.inputs[0].value, '');
  assert.equal(h.api.publicStatus().fields.length, 1);
});
test('半自动选定标题后切换SPA路由必须重新选择', async () => {
  const h = sectionHarness(); const a = h.block('基本信息', ['姓名']); const selected = h.api.selectSection(a.heading);
  h.context.location.href = 'https://example.test/apply#/next';
  await assert.rejects(h.api.startSection({ basicInfo: { name: '不应填写' } }, { selectionId: selected.id, sectionId: 'basicInfo' }), /分区已变化/);
  assert.equal(a.inputs[0].value, '');
});
test('仅有隐藏编码选择控件的分区也能选择，不要求原生可见输入', () => {
  const h = sectionHarness(); const fixture = proxyFixture(h);
  const heading = new h.Element(); heading.tagName = 'H2'; heading.textContent = '基本信息';
  const container = fixture.root.parentElement;
  container.children.unshift(heading); heading.parentElement = container;
  const selected = h.api.selectSection(heading);
  assert.equal(selected.controls, 1);
});

function dialogPage(h) {
  const doc = h.context.document;
  doc.querySelectorAll = selector => doc.body.querySelectorAll(selector);
  function field(parent, label, value = '') {
    const wrapper = new h.Element({ class: 'hc-form-field' });
    const input = new h.Input({ 'aria-label': label }); input.value = value;
    wrapper.append(input); parent.append(wrapper); return input;
  }
  function dialog(title, labels) {
    const node = new h.Element({ class: 'hc-dialog' });
    const head = new h.Element({ class: 'hc-dialog-title' }); head.textContent = title;
    const form = new h.Element({ class: 'hc-form' }); form.tagName = 'FORM';
    node.append(head); node.append(form); doc.body.append(node);
    const inputs = labels.map(label => field(form, label));
    return { node, head, form, inputs };
  }
  function close(node) {
    for (const child of [node, ...node.querySelectorAll('*')]) child.isConnected = false;
    doc.body.children = doc.body.children.filter(child => child !== node);
  }
  function entry(title, onOpen) {
    const block = new h.Element({ class: 'rec-multi-content' });
    const heading = new h.Element({ class: 'rec-profile-block-title' }); heading.textContent = title;
    const add = new h.Element({ class: 'operate-bottom' }); add.textContent = '添加'; add.onClick = onOpen;
    block.append(heading); block.append(add); doc.body.append(block); return { block, add };
  }
  return { field, dialog, close, entry };
}

test('顶层表单弹窗隔离背景和下层表单，选择器弹层不改变填写范围', () => {
  const h = harness(); const page = dialogPage(h);
  const outside = page.field(h.context.document.body, '姓名');
  const lower = page.dialog('基本信息', ['姓名']);
  const top = page.dialog('实习经历', ['公司名称', '开始时间', '结束时间']);
  const selector = new h.Element({ class: 'hc-dialog' });
  selector.append(new h.Element({ class: 'selector-panel' })); h.context.document.body.append(selector);
  const targets = h.api.collectTargets();
  assert.equal(h.api.activeFormDialog(), top.node);
  assert.ok(!targets.some(target => [outside, ...lower.inputs].includes(target.element)));
  assert.equal(targets.length, 3);
  assert.ok(targets.every(target => target.recordContainer === top.node));
  assert.equal(new Set(targets.map(target => target.sectionInstanceKey)).size, 1);
});

test('打开表单后准备阶段不再补建其他经历弹窗', async () => {
  const h = harness(); const page = dialogPage(h);
  const add = page.entry('实习经历', () => { throw new Error('不应再打开弹窗'); }).add;
  page.dialog('基本信息', ['姓名']);
  const profile = { basicInfo: { name: '样例' }, internship: [{ companyName: '公司甲' }, { companyName: '公司乙' }] };
  await h.api.ensureRepeatableTargets(profile, {}, { automatic: true });
  assert.equal(add.clicks, 0);
});

test('单个经历弹窗整组绑定指定资料，日期和公司不会跨记录', async () => {
  const h = harness(); const page = dialogPage(h);
  const d = page.dialog('实习经历', ['公司名称', '任职部门', '开始时间', '结束时间']);
  const profile = { internship: [
    { companyName: '公司甲', department: '部门甲', dateRange: { startDate: '2022-01-01', endDate: '2022-08-01' } },
    { companyName: '公司乙', department: '部门乙', dateRange: { startDate: '2023-02-01', endDate: '2023-09-01' } }
  ] };
  const options = { dialogBinding: { dialog: d.node, sectionId: 'internship', recordIndex: 1 } };
  Object.assign(h.api.runtime, { profile, options });
  const analysis = h.api.analyze(profile, options);
  assert.equal(analysis.tasks.length, 4);
  assert.ok(analysis.tasks.every(task => (task.sourceKey || task.entry.key).startsWith('internship.1.')));
  h.api.configureSequentialRun(analysis, options);
  await h.api.runSequentially({ automatic: true, dialogContext: d.node });
  assert.deepEqual(d.inputs.map(input => input.value), ['公司乙', '部门乙', '2023-02-01', '2023-09-01']);
});

test('教育日期别名在同一弹窗内匹配指定记录，毕业日期不借用其他资料', () => {
  const h = harness(); const page = dialogPage(h);
  const d = page.dialog('教育经历', ['入学时间', '毕业（肆业）时间']);
  const profile = { education: [{ schoolName: '甲大学', dateRange: { startDate: '2020-09-01', endDate: '2024-06-01' } }] };
  const analysis = h.api.analyze(profile, { dialogBinding: { dialog: d.node, sectionId: 'education', recordIndex: 0 } });
  assert.equal(analysis.matches.length, 2);
  assert.deepEqual(Array.from(analysis.matches, match => match.entry.value), ['2020-09-01', '2024-06-01']);
});

test('半自动弹窗大标题覆盖内部子标题，联系方式标题可识别基本信息', () => {
  const h = harness(); const page = dialogPage(h);
  const d = page.dialog('基本信息', ['姓名']);
  const nested = new h.Element({ class: 'title' }); nested.textContent = '联系方式'; d.form.append(nested);
  page.field(d.form, '电子邮箱');
  const selection = h.api.selectSection(d.head);
  assert.equal(selection.controls, 2);
  assert.equal(h.api.repeatGroupKeyForElement(d.inputs[0], true), d.node);
  const self = page.dialog('自我评价', ['自我评价']);
  assert.equal(h.api.selectSection(self.head).controls, 1);
});

test('关闭旧弹窗或出现另一表单时阻止旧任务继续写入', async () => {
  const h = harness(); const page = dialogPage(h);
  const old = page.dialog('基本信息', ['姓名']);
  page.dialog('教育经历', ['学校名称']);
  await assert.rejects(h.api.beforeWrite(h.target(old.inputs[0]), { automatic: true, dialogContext: old.node }), /弹窗.*关闭或切换/);
  assert.equal(old.inputs[0].value, '');
});

test('弹窗序列逐条填写，等待用户关闭才打开下一条，不点击保存', async () => {
  const h = harness(); const page = dialogPage(h); const opened = [];
  const entry = page.entry('实习经历', () => { opened.push(page.dialog('实习经历', ['公司名称', '开始时间', '结束时间'])); });
  const profile = { internship: [
    { companyName: '公司甲', dateRange: { startDate: '2022-01-01', endDate: '2022-08-01' } },
    { companyName: '公司乙', dateRange: { startDate: '2023-02-01', endDate: '2023-09-01' } }
  ] };
  const operation = { automatic: true, controller: new AbortController() };
  Object.assign(h.api.runtime, { profile, operation });
  let maxOpen = 0; let waits = 0;
  h.setTick(() => {
    maxOpen = Math.max(maxOpen, opened.filter(d => d.node.isConnected).length);
    if (operation.dialogFlow?.awaitingClose && opened.at(-1).node.isConnected) {
      waits++;
      assert.equal(entry.add.clicks, opened.length, '等待中没有提前打开下一条');
      assert.equal(h.api.publicStatus().dialogRun.awaitingClose, true);
      const current = opened.at(-1);
      assert.ok(current.inputs.every(input => input.value));
      page.close(current.node); // 模拟用户检查并关闭，不替代插件执行保存。
    }
  });
  await h.api.runDialogSequence(profile, {}, operation);
  assert.equal(h.api.runtime.status, 'completed');
  assert.equal(entry.add.clicks, 2); assert.equal(waits, 2); assert.equal(maxOpen, 1);
  assert.deepEqual(opened.map(d => d.inputs.map(input => input.value)), [
    ['公司甲', '2022-01-01', '2022-08-01'], ['公司乙', '2023-02-01', '2023-09-01']
  ]);
});

test('等待用户保存期间停止，不再打开下一条；当前弹窗和资料保留', async () => {
  const h = harness(); const page = dialogPage(h); let current;
  const entry = page.entry('实习经历', () => { current = page.dialog('实习经历', ['公司名称']); });
  const profile = { internship: [{ companyName: '公司甲' }, { companyName: '公司乙' }] };
  const operation = { automatic: true, controller: new AbortController() };
  Object.assign(h.api.runtime, { profile, operation });
  h.setTick(() => { if (operation.dialogFlow?.awaitingClose) h.api.stop(); });
  await h.api.runDialogSequence(profile, {}, operation);
  assert.equal(h.api.runtime.status, 'stopped');
  assert.equal(entry.add.clicks, 1); assert.equal(current.inputs[0].value, '公司甲');
  assert.ok(current.node.isConnected);
});

test('等待关闭期间暂停，即使用户关闭也不能打开下一条，继续后恢复', async () => {
  const h = harness(); const page = dialogPage(h); const opened = [];
  const entry = page.entry('实习经历', () => opened.push(page.dialog('实习经历', ['公司名称'])));
  const profile = { internship: [{ companyName: '公司甲' }, { companyName: '公司乙' }] };
  const operation = { automatic: true, controller: new AbortController() };
  Object.assign(h.api.runtime, { profile, operation });
  let paused = false; let resumed = false;
  h.setTick(() => {
    if (operation.dialogFlow?.awaitingClose && !paused) {
      paused = true; h.api.pause(); page.close(opened[0].node);
    } else if (h.api.runtime.pauseRequested) {
      assert.equal(entry.add.clicks, 1); resumed = true; h.api.resume();
    } else if (operation.dialogFlow?.awaitingClose && opened.at(-1).node.isConnected) page.close(opened.at(-1).node);
  });
  await h.api.runDialogSequence(profile, {}, operation);
  assert.ok(paused && resumed); assert.equal(entry.add.clicks, 2); assert.equal(h.api.runtime.status, 'completed');
});

test('HC选择器只接受真实选中回显，唯一新面板的选项不进入经历记录', async () => {
  const h = harness(); const page = dialogPage(h);
  const d = page.dialog('基本信息', []);
  const wrapper = new h.Element({ class: 'hc-form-field' });
  const host = new h.Element({ placeholder: '请输入民族', 'aria-label': '民族' }); host.tagName = 'HC-SUPER-SELECTOR';
  const label = new h.Element({ class: 'component-input-inner placeholder' }); label.textContent = '请输入民族';
  const trigger = new h.Element({ class: "component-container" });
  trigger.append(label); host.append(trigger); wrapper.append(host); d.form.append(wrapper);
  const panel = new h.Element({ class: 'selector-panel' });
  const option = new h.Element({ class: 'selector-item' }); option.textContent = '汉族'; panel.append(option);
  trigger.onClick = () => { h.context.document.body.append(panel); };
  option.onClick = () => { label.className = 'component-input-inner'; label.textContent = '汉族'; page.close(panel); };
  const targets = h.api.collectTargets();
  assert.equal(targets.length, 1); assert.equal(targets[0].kind, 'combobox');
  assert.equal(h.api.hasExistingValue(targets[0]), false);
  assert.equal(await h.api.fillCustomCombobox(targets[0], '汉族'), true);
  assert.equal(h.api.targetReflectsValue(targets[0], '汉族'), true);
  assert.equal(option.clicks, 1); assert.equal(h.api.hasExistingValue(targets[0]), true);
});


test('入口弹窗标题异步渲染后才绑定分区，不将空标题误判为冲突', async () => {
  const h = harness(); const page = dialogPage(h); let current; let titled = false;
  const entry = page.entry('实习经历', () => { current = page.dialog('', ['公司名称']); });
  const profile = { internship: [{ companyName: '公司甲' }] };
  const operation = { automatic: true, controller: new AbortController() };
  Object.assign(h.api.runtime, { profile, operation });
  h.setTick(() => {
    if (current && !titled) { current.node.querySelector('.hc-dialog-title').textContent = '实习经历'; titled = true; }
    if (operation.dialogFlow?.awaitingClose && current.node.isConnected) page.close(current.node);
  });
  await h.api.runDialogSequence(profile, {}, operation);
  assert.ok(titled); assert.equal(entry.add.clicks, 1);
  assert.equal(current.inputs[0].value, '公司甲'); assert.equal(h.api.runtime.status, 'completed');
});

test('填写未完成就关闭弹窗会停止序列，不能自动新增下一条', async () => {
  const h = harness(); const page = dialogPage(h); let current;
  const entry = page.entry('实习经历', () => { current = page.dialog('实习经历', ['公司名称']); });
  const profile = { internship: [{ companyName: '公司甲' }, { companyName: '公司乙' }] };
  const operation = { automatic: true, controller: new AbortController() };
  Object.assign(h.api.runtime, { profile, operation });
  h.setTick(() => { if (operation.dialogContext && !operation.dialogFlow?.awaitingClose) page.close(current.node); });
  await h.api.runDialogSequence(profile, {}, operation);
  assert.equal(entry.add.clicks, 1); assert.equal(h.api.runtime.status, 'stopped');
});


test('表单内嵌选择面板不能取消当前弹窗隔离', () => {
  const h = harness(); const page = dialogPage(h);
  const background = new h.Input({ 'aria-label': '姓名' }); h.context.document.body.append(background);
  const d = page.dialog('基本信息', ['姓名']);
  d.form.append(new h.Element({ class: 'selector-panel' }));
  assert.equal(h.api.activeFormDialog(), d.node);
  assert.deepEqual(Array.from(h.api.collectTargets(), target => target.element), d.inputs);
});

test('每个弹窗重新请求仅含当前记录结构的AI上下文，不携带简历值', async () => {
  const h = harness(); const page = dialogPage(h); const opened = []; const requests = [];
  page.entry('实习经历', () => opened.push(page.dialog('实习经历', ['未知控件'])));
  const profile = { internship: [{ companyName: '保密公司甲' }, { companyName: '保密公司乙' }] };
  const operation = { automatic: true, controller: new AbortController() };
  Object.assign(h.api.runtime, { profile, operation });
  h.context.OfferMessages = { async request(source, type, payload) {
    requests.push({ source, type, payload }); return { ok: true, mappings: [], sectionMappings: [] };
  } };
  h.setTick(() => { if (operation.dialogFlow?.awaitingClose && opened.at(-1).node.isConnected) page.close(opened.at(-1).node); });
  await h.api.runDialogSequence(profile, { useAiSemantics: true }, operation);
  assert.equal(requests.length, 2);
  for (const [index, request] of requests.entries()) {
    assert.equal(request.source, 'content'); assert.equal(request.type, 'OFFER_AI_MATCH');
    assert.ok(request.payload.context.fields.every(field => field.entryKey.startsWith(`internship.${index}.`)));
    assert.doesNotMatch(JSON.stringify(request.payload), /保密公司/);
  }
  assert.equal(h.api.runtime.status, 'completed');
});

function hcChoice(h, labels = ['汉族']) {
  const page = dialogPage(h); const d = page.dialog('基本信息', []);
  const host = new h.Element({ 'aria-label': '民族' }); host.tagName = 'HC-SUPER-SELECTOR';
  const trigger = new h.Element({ class: 'component-container' });
  const display = new h.Element({ class: 'component-input-inner placeholder' }); display.textContent = '请选择';
  trigger.append(display); host.append(trigger); d.form.append(host);
  const popup = new h.Element({ class: 'hc-dialog' });
  const mask = new h.Element({ class: 'hc-dialog-mask mask_close' });
  const panel = new h.Element({ class: 'selector-panel' }); popup.append(mask); popup.append(panel);
  const options = labels.map(text => { const option = new h.Element({ class: 'selector-item' }); option.textContent = text; panel.append(option);
    option.onClick = () => { display.className = 'component-input-inner'; display.textContent = text; page.close(popup); }; return option; });
  trigger.onClick = () => h.context.document.body.append(popup);
  mask.onClick = () => page.close(popup);
  return { page, d, host, trigger, display, popup, mask, panel, options, target: h.target(host, 'combobox') };
}
test('HC称谓下拉双向匹配父亲/父子和母亲/母子，并验证实际选中回显', async () => {
  for (const [source, label] of [['父亲', '父子'], ['母亲', '母子'], ['父子', '父亲'], ['母子', '母亲']]) {
    const h = harness(); const c = hcChoice(h, [label, source.includes('父') ? '母亲' : '父亲']);
    c.host.attrs['aria-label'] = '称谓';
    assert.equal(await h.api.fillTarget(c.target, { value: source, fieldType: 'text', sectionId: 'familyMember', fieldId: 'relationship' }), true);
    assert.equal(c.display.textContent, label);
    assert.equal(h.api.targetReflectsValue(c.target, source), true);
    assert.equal(c.options[0].clicks, 1); assert.equal(c.options[1].clicks, 0);
  }
});
test('称谓存在多个等价候选时保留歧义保护，不随意选择', async () => {
  const h = harness(); const c = hcChoice(h, ['父亲', '父子']);
  await assert.rejects(h.api.fillTarget(c.target, { value: '爸爸', fieldType: 'text', fieldId: 'relationship' }), { code: 'OPTION_AMBIGUOUS' });
  assert.equal(c.options[0].clicks, 0); assert.equal(c.options[1].clicks, 0);
});
test('原生称谓下拉支持显示文字与编码分离的亲子关系选项', async () => {
  const h = harness(); const select = new h.Select();
  select.options = ['父子', '母子'].map((text, index) => {
    const option = new h.Element(); option.textContent = text; option.value = String(index + 1); return option;
  });
  Object.defineProperty(select, 'selectedOptions', { get() { return select.options.filter(option => option.value === select.value); } });
  assert.equal(await h.api.fillTarget(h.target(select, 'select'), { value: '母亲', fieldType: 'text', fieldId: 'relationship' }), true);
  assert.equal(select.value, '2'); assert.equal(h.api.targetReflectsValue(h.target(select, 'select'), '母亲'), true);
});

test('HC未匹配下拉值时只关闭所属选择面板，保留表单，不叠开下一面板', async () => {
  const h = harness(); const c = hcChoice(h);
  assert.equal(await h.api.fillCustomCombobox(c.target, '不存在'), false);
  assert.equal(c.mask.clicks, 1); assert.equal(c.popup.isConnected, false); assert.ok(c.d.node.isConnected);
  assert.equal(c.options[0].clicks, 0); assert.equal(c.display.textContent, '请选择');
});

test('HC已打开选择面板时拒绝再次打开，不能把已有面板当作新字段', async () => {
  const h = harness(); const c = hcChoice(h); h.context.document.body.append(c.popup);
  await assert.rejects(h.api.fillCustomCombobox(c.target, '汉族'), error => error.code === 'CHOICE_PANEL_OPEN');
  assert.equal(c.trigger.clicks, 0); assert.equal(c.mask.clicks, 0); assert.equal(c.options[0].clicks, 0);
});

test('HC平面地区选择器找不到完整地区时不写入省份，不把部分地区算成功', async () => {
  const h = harness(); const c = hcChoice(h, ['河北省']);
  await assert.rejects(h.api.fillTarget(c.target, { value: '河北省', regionValue: '河北省/邯郸市/复兴区', fieldType: 'region', regionParts: ['河北省','邯郸市','复兴区'] }), error => error.code === 'OPTION_NOT_FOUND');
  assert.equal(c.options[0].clicks, 0); assert.equal(c.mask.clicks, 1); assert.equal(c.display.textContent, '请选择');
});

test('明确证件与政治面貌等价不扩展到其他证件或成员身份', () => {
  const { valueMatches } = harness().matcher;
  assert.ok(valueMatches('身份证', '居民身份证')); assert.ok(valueMatches('共青团员', '中国共产主义青年团团员'));
  assert.ok(valueMatches('中共党员', '中国共产党党员')); assert.equal(valueMatches('身份证', '港澳台居民居住证'), false);
  assert.equal(valueMatches('中共党员', '中共预备党员'), false);
});
