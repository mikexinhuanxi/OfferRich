import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';

const samplePhone = '138' + '0'.repeat(8);

const scripts = await Promise.all(['message-protocol.js', 'resume-schema.js', 'attachment-schema.js', 'content/matcher.js', 'content/page-dom.js', 'content/task-planner.js', 'content/site-mappings.js', 'content/recruitment-systems.js', 'content/control-adapters.js', 'content/content.js'].map(path => readFile(new URL(`../${path}`, import.meta.url), 'utf8')));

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
  const expose = 'globalThis.testApi = {findAttachmentFileInput, activeFormDialog, formDialogForElement, dialogEntryPoints, dialogRecordIndexes, runDialogSequence, waitForDialogClose, configureSequentialRun, selectSection, startSection, scopedEntries, scopedTargets, validateSectionScope, beforeWrite, sectionContains, proxyChoiceControl, formattedDateInput, dateFormatHint, metadataFor, refreshCurrentAnalysis, acknowledgeVerifiedWrite, analysisIsCurrent, ensureRepeatableTargets, resolveCurrentTaskTarget, findRepeatableAddControl, reviewDeleteControl, reviewDelete, waitForRepeatableRefresh, runtime, pendingRepeatableEntries, repeatGroupKeyForElement, fillTarget, fillCustomCombobox, targetReflectsValue, waitForValueReflection, hasExistingValue, runSequentially, publicStatus, stop, pause, resume, navigateCalendar, analyze, collectTargets, createCalendarScope, visibleCalendar, dateGranularity, findCalendarPeriod, fillCustomDatePicker, findCalendarDay, dateRangeLabel, focusField, rememberField, retryField};';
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
  assert.equal(valueMatches('石家庄市', '石家庄'), true);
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
  province.textContent = '河北省'; city.textContent = '石家庄市'; panel.append(province); h.nodes.set('panel', panel);
  province.onClick = () => { panel.append(city); h.setTick(() => h.api.stop()); };
  await assert.rejects(h.api.fillTarget(h.target(input, 'combobox'), { value: '河北省石家庄市', regionParts: ['河北省', '石家庄市'], fieldType: 'region', fieldId: 'nativePlace' }, { automatic: true }), { name: 'AbortError' });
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
  province.textContent = '河北省'; city.textContent = '石家庄市'; panel.append(province); h.nodes.set('panel', panel);
  province.onClick = () => { panel.append(city); input.attrs['aria-valuetext'] = '河北省'; };
  city.onClick = () => { let elapsed = 0; h.setTick(ms => { elapsed += ms; if (elapsed >= 220) input.attrs['aria-valuetext'] = '河北省 / 石家庄市'; }); };
  assert.equal(await h.api.fillTarget(h.target(input, 'combobox'), { value: '河北省石家庄市', regionParts: ['河北省', '石家庄市'], fieldType: 'region', fieldId: 'nativePlace' }), true);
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
  h.api.runtime.profile = { basicInfo: { name: '样例', phone: samplePhone } };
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
  Object.assign(h.api.runtime, { profile: { basicInfo: { name: '样例', phone: samplePhone },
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
  assert.equal(page.name.value, '样例'); assert.equal(phone.value, samplePhone);
  assert.equal(page.school.value, '甲大学'); assert.equal(page.major.value, '计算机');
  assert.equal(h.api.runtime.filled, 3);
  assert.equal(page.name.events.filter(type => type === 'input').length, 1);
  assert.equal(h.api.runtime.timing.fullAnalysisCount, 1);
  assert.ok(h.api.runtime.timing.localAnalysisCount >= 1);
});

test('尾部发现窗口仍能局部发现迟到的字段', async () => {
  const h = harness(); const mutate = observePage(h); const page = regionalPage(h);
  const phone = page.field(page.basic.scope, '手机号码'); phone.visible = false;
  h.api.runtime.profile = { basicInfo: { phone: samplePhone } };
  const first = h.api.analyze(h.api.runtime.profile); assert.equal(first.tasks.length, 0);
  h.api.runtime.tasks = first.tasks;
  h.setTick(() => { if (!phone.visible) { phone.visible = true; mutate({ type: 'attributes', attributeName: 'class', target: phone }); } });
  await h.api.runSequentially({ automatic: true, controller: new AbortController() });
  assert.equal(phone.value, samplePhone); assert.equal(h.api.runtime.filled, 1);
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
  assert.equal(name.value, '样例'); assert.equal(phone.value, samplePhone);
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
  assert.equal(name.value, '样例'); assert.equal(phone.value, samplePhone);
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
  assert.equal(phone.value, samplePhone);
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
  assert.equal(phone.value, samplePhone);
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
test('可输入的 Semi 日期在直接输入后的等待阶段停止，不再打开日历', async () => {
  const h = harness(); const surface = new h.Element({ class: 'semi-datepicker' });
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
test('同一资料匹配多个控件时用仍连接的原节点消歧，节点替换后仍拒绝猜测', () => {
  const h = harness();
  h.context.MutationObserver = class { observe() {} disconnect() {} takeRecords() { return []; } };
  const a = new h.Input({ 'aria-label': '姓名' });
  const b = new h.Input({ 'aria-label': '姓名' }); applicationPage(h, [a]);
  const analysis = h.api.analyze(h.api.runtime.profile);
  const task = analysis.tasks[0];
  analysis.matches.push({ ...analysis.matches[0], target: { ...task.target, element: b } });
  assert.equal(h.api.resolveCurrentTaskTarget(task).element, a);
  const detached = new h.Input(); detached.isConnected = false;
  assert.throws(() => h.api.resolveCurrentTaskTarget({ ...task, target: { ...task.target, element: detached } }), /无法唯一确认/);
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
  await assert.rejects(f.h.api.fillTarget(f.h.target(f.input), { value: '河北省石家庄市示例县', fieldId: 'nativePlace', fieldType: 'region' }), { code: 'OPTION_NOT_FOUND', driver: 'phoenix-region' });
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
test('北京地铁学习形式与工作年限使用已核对的选项并验证回显', async () => {
  for (const [label, stored, shown] of [['工作年限', '应届生', '应届毕业生'], ['学习形式', '统招全日制', '全国普通高等院校全日制']]) {
    const f = phoenixSelectFixture(); f.h.context.location.href = 'https://bjsubway.zhiye.com/form';
    f.panel.className = 'phoenix-selectList'; f.option.className = 'phoenix-selectList__listItem'; f.option.textContent = shown;
    f.option.onClick = () => { f.tip.textContent = shown; f.panel.visible = false; };
    const target = f.h.target(f.input); target.metadata.label = label;
    assert.equal(await f.h.api.fillTarget(target, { value: stored, fieldType: 'select' }), true);
    assert.equal(f.option.clicks, 1);
  }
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
  const profile = { basicInfo: { name: '测试姓名', phone: samplePhone } };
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
  assert.deepEqual(a.inputs.map(input => input.value), ['测试姓名', samplePhone]);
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
  await h.api.startSection({ basicInfo: { name: '测试姓名', phone: samplePhone }, education: [{ schoolName: '其他分区' }] },
    { selectionId: selected.id, sectionId: 'basicInfo', delay: 0, autoUpload: true });
  await h.finish();
  assert.equal(a.inputs[0].value, '测试姓名'); assert.equal(a.inputs[1].value, samplePhone);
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
  await h.api.startSection({ basicInfo: { name: '本部分', phone: samplePhone } }, { selectionId: selected.id, sectionId: 'basicInfo' });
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
  await h.api.startSection({ basicInfo: { name: '本分区', phone: samplePhone } }, { selectionId: selected.id, sectionId: 'basicInfo' }); await h.finish();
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
  await assert.rejects(h.api.fillTarget(c.target, { value: '河北省', regionValue: '河北省/石家庄市/长安区', fieldType: 'region', regionParts: ['河北省','石家庄市','长安区'] }), error => error.code === 'OPTION_NOT_FOUND');
  assert.equal(c.options[0].clicks, 0); assert.equal(c.mask.clicks, 1); assert.equal(c.display.textContent, '请选择');
});

test('明确证件与政治面貌等价不扩展到其他证件或成员身份', () => {
  const { valueMatches } = harness().matcher;
  assert.ok(valueMatches('身份证', '居民身份证')); assert.ok(valueMatches('共青团员', '中国共产主义青年团团员'));
  assert.ok(valueMatches('中共党员', '中国共产党党员')); assert.equal(valueMatches('身份证', '港澳台居民居住证'), false);
  assert.equal(valueMatches('中共党员', '中共预备党员'), false);
});

// 以下为合成DOM契约夹具；类名对照公开资源，资料为测试样例，不冒充登录页验收。
const recruitmentCases = [
  ['beisen', 'https://beisen.zhiye.com/form?fromPage=editMyResume', 'form-item--phoenix', 'form-item__title'],
  ['zhaopin', 'https://campusapply.zhaopin.com/apply', 'ant-form-item', 'ant-form-item-label'],
  ['iguopin', 'https://c.iguopin.com/resume', 'ant-form-item', 'ant-form-item-label'],
  ['51job', 'https://xyz.51job.com/External/Apply.aspx?CtmID=123', 'form-group', 'form-label']
];
function recruitmentPage(spec, title = '基本信息') {
  const h = harness(); h.context.location.href = spec[1];
  const section = new h.Element();
  const heading = new h.Element({ class: 'module-title' }); heading.textContent = title;
  section.append(heading); h.context.document.body.append(section);
  h.context.document.querySelectorAll = selector => h.context.document.body.querySelectorAll(selector);
  function field(label, attrs = {}, parent = section) {
    const container = new h.Element({ class: spec[2] });
    const labelNode = new h.Element({ class: spec[3] }); labelNode.textContent = label;
    const input = new h.Input(attrs); container.append(labelNode); container.append(input); parent.append(container);
    return { input, container, labelNode };
  }
  return { h, section, heading, field };
}
for (const spec of recruitmentCases) {
  test(`${spec[0]}：采集系统与局部标签、按明确分区别名填写并报告系统`, async () => {
    const { h, field } = recruitmentPage(spec);
    const f = field('* 电子邮件：', { type: 'email' });
    const analysis = h.api.analyze({ basicInfo: { email: 'sample@example.test' } });
    assert.equal(analysis.targets.length, 1);
    const target = analysis.targets[0];
    assert.equal(target.metadata.recruitmentSystem, spec[0]);
    assert.equal(target.metadata.systemField, 'basicInfo.email');
    assert.equal(analysis.tasks.length, 1);
    assert.equal(await h.api.fillTarget(target, analysis.tasks[0].entry), true);
    assert.equal(f.input.value, 'sample@example.test');
    h.api.runtime.latestAnalysis = analysis;
    assert.equal(h.api.publicStatus().recruitmentSystems.length, 1);
  });
  test(`${spec[0]}：选中组件整体采集一次，内部search框不重复或漏掉`, () => {
    const { h, field } = recruitmentPage(spec);
    const f = field('性别');
    const component = new h.Element({ class: 'ant-select' });
    f.container.children.pop(); f.input.parentElement = component;
    f.input.type = 'search'; component.append(f.input); f.container.append(component);
    const selected = new h.Element({ class: 'ant-select-selection-item' }); selected.textContent = '女'; component.append(selected);
    const targets = h.api.collectTargets();
    assert.equal(targets.length, 1); assert.equal(targets[0].element, component);
    assert.equal(targets[0].metadata.currentValue, '女');
    assert.equal(h.api.hasExistingValue(targets[0]), true);
    assert.equal(h.api.targetReflectsValue(targets[0], '男'), false);
  });
  test(`${spec[0]}：可见字段错误禁止成功，隐藏旧错误不影响真实回显`, () => {
    const { h, field } = recruitmentPage(spec); const f = field('邮箱');
    f.input.value = 'sample@example.test';
    const error = new h.Element({ class: spec[0] === 'beisen' ? 'form-item__error' : 'ant-form-item-explain-error' });
    error.textContent = '此字段未通过校验'; f.container.append(error);
    assert.equal(h.api.targetReflectsValue(h.target(f.input), f.input.value), false);
    error.visible = false;
    assert.equal(h.api.targetReflectsValue(h.target(f.input), f.input.value), true);
  });
  test(`${spec[0]}：招聘搜索筛选与验证码排除，不修改表单外控件`, () => {
    const { h, field, section } = recruitmentPage(spec);
    const filter = new h.Element({ class: 'job-filter' }); section.append(filter);
    field('电子邮件', {}, filter);
    field('验证码', { placeholder: '请输入短信验证码', name: 'smsCode' });
    const real = field('电子邮件');
    const targets = h.api.collectTargets();
    assert.equal(targets.length, 1); assert.equal(targets[0].element, real.input);
  });
}
test('系统域名匹配要求完整后缀，查询参数、品牌文字与伪造域名不触发', () => {
  const systems = harness().context.OfferRecruitmentSystems;
  for (const [url, id] of [['https://genomics.zhiye.com/form', 'beisen'], ['https://sdlt.zhaopin.com/', 'zhaopin'], ['https://sinopharm2027.iguopin.com/job', 'iguopin'], ['https://campus.51job.com/cofco/', '51job']]) {
    assert.equal(systems.hostSystem(url).id, id);
  }
  for (const url of ['https://zhiye.com.example.test', 'https://fakeiguopin.com', 'https://example.test?next=https://xyz.51job.com', 'ftp://c.iguopin.com', 'https://example.test/#北森']) assert.equal(systems.hostSystem(url), null);
});
test('同源iframe按自身文档识别系统，不沿用外层站点', () => {
  const h = harness(); h.context.location.href = recruitmentCases[0][1];
  const input = new h.Input();
  input.ownerDocument = { location: { href: 'https://c.iguopin.com/resume' } };
  assert.equal(h.context.OfferRecruitmentSystems.detect(input).id, 'iguopin');
});
test('51job旧式多列表格按紧邻标签取值，同一行电话和邮箱不混用', () => {
  const { h, section } = recruitmentPage(recruitmentCases[3]);
  const row = new h.Element(); row.tagName = 'TR'; section.append(row);
  const inputs = [];
  for (const label of ['本人手机号码', '电子邮件']) {
    const title = new h.Element(); title.tagName = 'TD'; title.textContent = label;
    const cell = new h.Element(); cell.tagName = 'TD'; cell.previousElementSibling = title;
    const input = new h.Input(); cell.append(input); row.append(title); row.append(cell); inputs.push(input);
  }
  const analysis = h.api.analyze({ basicInfo: { phone: samplePhone, email: 'sample@example.test' } });
  assert.deepEqual(Array.from(analysis.matches, match => match.entry.fieldId), ['phone', 'email']);
  assert.deepEqual(Array.from(analysis.targets, target => target.element), inputs);
});
test('国聘Ant卡片中多条教育经历保持整条记录与来源一致', () => {
  const { h, field, section } = recruitmentPage(recruitmentCases[2], '教育背景');
  const cards = [];
  for (let i = 0; i < 2; i++) {
    const card = new h.Element({ class: 'ant-card' }); cards.push(card); section.append(card);
    field('毕业学校', {}, card); field('就读专业', {}, card);
  }
  const analysis = h.api.analyze({ education: [{ schoolName: '测试大学甲', major: '计算机' }, { schoolName: '测试大学乙', major: '数学' }] });
  assert.equal(analysis.matches.length, 4);
  for (const card of cards) {
    const matches = analysis.matches.filter(match => match.target.recordContainer === card);
    assert.equal(matches.length, 2);
    assert.equal(new Set(matches.map(match => match.entry.key.split('.')[1])).size, 1);
  }
  assert.equal(new Set(analysis.matches.map(match => match.entry.key)).size, 4);
});
test('北森真实类名的重复form与head-title归在同一分区，不把每行拆成经历', () => {
  const { h, section, heading, field } = recruitmentPage(recruitmentCases[0], '教育背景');
  section.children.length = 0; heading.parentElement = null;
  const group = new h.Element({ class: 'ux-standard-form' }); section.append(group);
  for (let i = 0; i < 2; i++) {
    const record = new h.Element({ class: 'form' }); group.append(record);
    const head = new h.Element({ class: 'head-title' }); head.textContent = '教育背景'; record.append(head);
    const body = new h.Element({ class: 'form-part-body' }); record.append(body);
    for (const label of ['毕业学校', '就读专业']) { const f = field(label, {}, body); f.container.className += ' form-item'; }
  }
  const analysis = h.api.analyze({ education: [{ schoolName: '测试大学甲', major: '计算机' }, { schoolName: '测试大学乙', major: '数学' }] });
  assert.equal(analysis.matches.length, 4);
  assert.equal(new Set(analysis.targets.map(target => target.sectionInstanceKey)).size, 1);
  assert.equal(new Set(analysis.targets.map(target => target.recordContainer)).size, 2);
  assert.equal(new Set(analysis.matches.map(match => match.entry.key)).size, 4);
});
test('系统别名受分区和日期侧限制，学历学位及无关自定义问题不臆测映射', () => {
  const h = harness(); const systems = h.context.OfferRecruitmentSystems;
  assert.equal(systems.fieldKey('iguopin', '毕业学校', 'education'), 'education.schoolName');
  assert.equal(systems.fieldKey('iguopin', '毕业学校', 'internship'), '');
  assert.equal(systems.fieldKey('51job', '学历学位', 'education'), '');
  assert.equal(systems.fieldKey('51job', '请说明你的报考理由', 'basicInfo'), '');
  assert.equal(systems.fieldKey('unknown', '电子邮件', 'basicInfo'), '');
  const entries = h.matcher.buildProfileEntries({ education: [{ dateRange: { startDate: '2020-09-01', endDate: '2024-06-01' } }] }, h.context.OfferResumeSchema.RESUME_SCHEMA);
  const metadata = { label: '离校时间', systemField: systems.fieldKey('beisen', '离校时间', 'education'), sectionContext: '教育背景' };
  assert.equal(entries.filter(entry => h.matcher.scoreMatch(entry, metadata) >= 70).length, 1);
  assert.ok(entries.find(entry => h.matcher.scoreMatch(entry, metadata) >= 70).key.endsWith('.endDate'));
});

// 只重现北京地铁实页的标签、包装层和记录结构，不保存个人值、租户字段编号或用户参数。
function subwayPage() {
  const page = recruitmentPage(['beisen', 'https://bjsubway.zhiye.com/form', 'form-item form-item--phoenix', 'form-item__title']);
  const { h, section, heading, field } = page;
  section.children.length = 0; heading.parentElement = null;
  function module(title, count = 1) {
    const block = new h.Element(); section.append(block);
    const titleNode = new h.Element(); titleNode.id = 'fixture_Recruitment_module'; titleNode.textContent = title; block.append(titleNode);
    const body = new h.Element(); block.append(body);
    const records = [];
    for (let i = 0; i < count; i++) {
      let wrapper = body;
      for (let d = 0; d < 4; d++) { const child = new h.Element(); wrapper.append(child); wrapper = child; }
      const group = new h.Element({ class: 'ux-standard-form' }); wrapper.append(group);
      const record = new h.Element({ class: 'form' }); group.append(record);
      let fields = record;
      for (const cls of ['form-part', 'form-part-body', 'fields-row', 'fields-col']) {
        const child = new h.Element({ class: cls }); fields.append(child); fields = child;
      }
      records.push({ record, field(label, deep = false) {
        const f = field(label, {}, fields);
        if (deep) {
          f.container.children.pop(); let wrapper = f.container;
          for (let d = 0; d < 8; d++) { const child = new h.Element(); wrapper.append(child); wrapper = child; }
          wrapper.append(f.input);
        }
        return f;
      } });
    }
    return { block, records };
  }
  return { ...page, module };
}

test('北京地铁外置纯文本标题、每条独立ux表单及深层日期共享分区和整条来源', () => {
  const { h, module } = subwayPage();
  const education = module('教育经历', 2);
  for (const r of education.records) {
    r.field('学校名称', true); r.field('专业名称'); r.field('开始时间', true); r.field('结束时间', true);
  }
  const analysis = h.api.analyze({ education: [
    { schoolName: '测试大学甲', major: '计算机', dateRange: { startDate: '2020-09-01', endDate: '2024-06-01' } },
    { schoolName: '测试大学乙', major: '数学', dateRange: { startDate: '2024-09-01', endDate: '2027-06-01' } }
  ] });
  assert.equal(analysis.matches.length, 8);
  assert.equal(new Set(analysis.targets.map(t => t.sectionInstanceKey)).size, 1);
  assert.ok(analysis.targets.every(t => t.analysisScope === education.block && t.metadata.sectionContext === '教育经历'));
  for (const r of education.records) {
    const matches = analysis.matches.filter(m => m.target.recordContainer === r.record);
    assert.equal(matches.length, 4);
    assert.equal(new Set(matches.map(m => m.entry.key.split('.')[1])).size, 1);
  }
  assert.equal(new Set(analysis.matches.map(m => m.entry.key)).size, 8);
});

test('北京地铁在校职务日期与职务保持同条，工作/实习/未知模块不借用相邻标题', () => {
  const { h, module } = subwayPage();
  const work = module('工作经历'); work.records[0].field('公司名称'); work.records[0].field('工作职责');
  const campus = module('在校职务', 2);
  for (const r of campus.records) { r.field('职务名称'); r.field('职务描述'); r.field('开始时间', true); r.field('结束时间', true); }
  const intern = module('实习经历'); intern.records[0].field('单位名称'); intern.records[0].field('实习内容');
  const other = module('其他信息'); other.records[0].field('兴趣爱好'); other.records[0].field('特长');
  const analysis = h.api.analyze({ campusPosition: [
    { positionName: '测试职务甲', description: '测试描述甲', dateRange: { startDate: '2020-09-01', endDate: '2021-06-01' } },
    { positionName: '测试职务乙', description: '测试描述乙', dateRange: { startDate: '2021-09-01', endDate: '2022-06-01' } }
  ], basicInfo: { hobbies: '测试爱好', specialties: '测试特长' } });
  for (const r of campus.records) {
    const matches = analysis.matches.filter(m => m.target.recordContainer === r.record);
    assert.equal(matches.length, 4);
    assert.equal(new Set(matches.map(m => m.entry.key.split('.')[1])).size, 1);
  }
  assert.ok(analysis.targets.filter(t=>t.analysisScope===work.block).every(t=>t.metadata.sectionContext==='实习经历'));
  assert.equal(analysis.targets.filter(t=>t.analysisScope===intern.block).length, 2);
  const others = analysis.targets.filter(t=>t.analysisScope===other.block);
  assert.equal(others.length, 2); assert.ok(others.every(t=>t.metadata.sectionContext==='其他信息'));
  assert.equal(analysis.matches.filter(m=>others.includes(m.target)).length, 2);
});

test('北京地铁无一一对应资料的独立及汇总字段拒绝规则、旧映射与AI猜填', () => {
  const { h, module } = subwayPage(); const basic = module('个人信息');
  for (const label of ['毕业时间', '最高的学历', '意向单位']) basic.records[0].field(label);
  const education = module('教育经历');
  for (const label of ['学位']) education.records[0].field(label);
  const other = module('其他信息');
  for (const label of ['获得荣誉', '学术专著', '专利成果', '特殊技能']) other.records[0].field(label);
  const analysis = h.api.analyze({ basicInfo: { homeCity: '河北省石家庄市', specialties: '测试特长' }, education: [{ educationLevel: '本科', educationForm: '统招全日制', dateRange: { endDate: '2024-06-01' } }], patent: [{ name: '测试专利' }] });
  assert.equal(analysis.targets.length, 8);
  assert.ok(analysis.targets.every(t => t.metadata.systemFieldUnsupported));
  const entry = analysis.entries.find(e => e.fieldId === 'specialties');
  const rules = analysis.targets.map(t=>({signature:h.context.OfferSiteMappings.signature(t.metadata),field:{sectionId:'basicInfo',fieldId:'specialties',subfield:''}}));
  assert.equal(h.matcher.matchEntriesToTargets(analysis.entries, analysis.targets, 70, {localRules:rules}).length, 0);
  const ai = analysis.targets.map((t,targetIndex)=>({targetIndex,entryKey:entry.key,confidence:1}));
  assert.equal(h.matcher.mergeAiMappings(analysis.entries, analysis.targets, [], ai).length, 0);
  const control = { ...h.target(new h.Input()), metadata: { label: '特长', sectionContext: '基本信息' } };
  const mapping = [{targetIndex:0,entryKey:entry.key,confidence:1}];
  assert.equal(h.matcher.mergeAiMappings(analysis.entries, [control], [], mapping).length, 1);
  control.metadata.systemFieldUnsupported = true;
  assert.equal(h.matcher.mergeAiMappings(analysis.entries, [control], [], mapping).length, 0);
});

test('北京地铁专业类别和是否服从分配只绑定现有精确字段，租户限制不传播到其他企业', () => {
  const { h, module } = subwayPage();
  module('个人信息').records[0].field('是否服从分配');
  const education = module('教育经历'); education.records[0].field('学校名称'); education.records[0].field('专业类别');
  const analysis = h.api.analyze({ basicInfo: { acceptJobTransfer: '是' }, education: [{ schoolName: '测试大学', educationLevel: '本科', majorSubcategory: '电子信息科学类' }] });
  assert.deepEqual(Array.from(analysis.matches, m=>m.entry.fieldId), ['acceptJobTransfer', 'schoolName', 'majorSubcategory']);
  h.context.location.href = 'https://beisen.zhiye.com/form';
  assert.equal(h.context.OfferRecruitmentSystems.unsupportedField(new h.Input(), '培养方式', 'education', '教育经历'), false);
});
test('北京地铁新增户籍类型、培养方式和专业类别使用各自资料，空值不推断', () => {
  const { h, module } = subwayPage();
  module('个人信息').records[0].field('家庭户籍类型');
  const ed = module('教育经历'); ed.records[0].field('学校名称'); ed.records[0].field('培养方式'); ed.records[0].field('专业类别');
  const profile = { basicInfo: { householdType: '农村' }, education: [{ schoolName: '测试大学', educationLevel: '本科', trainingMode: '定向', majorSubcategory: '电子信息科学类' }] };
  const matches = h.api.analyze(profile).matches;
  assert.deepEqual(Array.from(matches, m => m.entry.fieldId), ['householdType', 'schoolName', 'trainingMode', 'majorSubcategory']);
  const empty = h.api.analyze({ basicInfo: {}, education: [{ schoolName: '测试大学', educationLevel: '本科', majorCategory: '工学' }] });
  assert.equal(empty.matches.some(m => ['householdType', 'trainingMode', 'majorSubcategory'].includes(m.entry.fieldId)), false);
});
test('明确系统字段不能被AI或旧本地映射纠正为另一种资料', () => {
  const h = harness();
  const entries = h.matcher.buildProfileEntries({ basicInfo: { phone: samplePhone, email: 'sample@example.test' } }, h.context.OfferResumeSchema.RESUME_SCHEMA);
  const target = { ...h.target(new h.Input()), metadata: { label: '电子邮件', recruitmentSystem: 'zhaopin', systemField: 'basicInfo.email' } };
  const rules = [{ signature: h.context.OfferSiteMappings.signature(target.metadata), field: { sectionId: 'basicInfo', fieldId: 'phone', subfield: '' } }];
  const matches = h.matcher.matchEntriesToTargets(entries, [target], 70, { localRules: rules });
  assert.equal(matches.length, 1); assert.equal(matches[0].entry.fieldId, 'email');
});
test('四类系统的组件日期缺少日历时保留空值，不直接写字符串报成功', async () => {
  for (const spec of recruitmentCases) {
    const { h, field } = recruitmentPage(spec);
    const f = field('出生日期'); const picker = new h.Element({ class: 'ant-picker' });
    f.container.children.pop(); picker.append(f.input); f.container.append(picker);
    await assert.rejects(h.api.fillTarget(h.target(f.input), { value: '2000-01-02', fieldType: 'date' }), error => error.code === 'VERIFY_FAILED');
    assert.equal(f.input.value, '');
  }
});
for (const spec of recruitmentCases) {
  test(`${spec[0]}：组件根节点展开所属下拉，点击真实选项并等待稳定选中`, async () => {
    const { h, field, section } = recruitmentPage(spec); const f = field('性别');
    const component = new h.Element({ class: 'ant-select', 'aria-controls': 'system-options' });
    f.container.children.pop(); component.append(f.input); f.container.append(component);
    const selected = new h.Element({ class: 'ant-select-selection-item' }); component.append(selected);
    const panel = new h.Element({ role: 'listbox' }); panel.visible = false; section.append(panel);
    h.nodes.set('system-options', panel);
    const option = new h.Element({ role: 'option' }); option.textContent = '女'; panel.append(option);
    component.onClick = () => { panel.visible = true; };
    option.onClick = () => { selected.textContent = '女'; panel.visible = false; };
    const target = h.api.collectTargets()[0];
    assert.equal(await h.api.fillTarget(target, { fieldType: 'select', fieldId: 'gender', value: '女' }), true);
    assert.equal(option.clicks, 1); assert.equal(f.input.value, '');
    assert.equal(h.api.targetReflectsValue(target, '女'), true);
  });
}
test('国聘真实edit-section容器作为整条经历，不把内部form-item视作记录', () => {
  const { h, field, section } = recruitmentPage(recruitmentCases[2], '工作经历');
  const editor = new h.Element({ class: 'edit-section work-edit-section' }); section.append(editor);
  const company = field('所在单位', {}, editor); field('工作职位', {}, editor);
  assert.equal(h.api.repeatGroupKeyForElement(company.input, true), editor);
  const analysis = h.api.analyze({ internship: [{ companyName: '测试公司', position: '测试岗位' }] });
  assert.equal(analysis.matches.length, 2);
  assert.equal(new Set(analysis.matches.map(match => match.target.recordContainer)).size, 1);
});

test('浮窗精简状态跳过诊断，未用字段随当前记录、进度及下次启动更新', async () => {
  const { api, context } = harness();
  const { runtime } = api;
  runtime.profile = { education: [{ schoolName: '甲校' }, { schoolName: '乙校' }] };
  let reads = 0;
  runtime.latestAnalysis = { get targets() { reads++; return []; }, matches: [], entries: [] };
  const compact = () => api.publicStatus({ diagnostics: false });
  const first = compact();
  assert.equal(reads, 0);
  assert.equal('fields' in first, false);
  const schools = first.unusedEntries.filter(entry => entry.key.endsWith('.schoolName'));
  assert.equal(schools.length, 2);
  assert.ok(first.unusedEntries.every(entry => !('value' in entry)));
  schools[1].label = '外部修改';
  runtime.options.dialogBinding = { sectionId: 'education', recordIndex: 1 };
  const current = compact().unusedEntries;
  assert.ok(current.every(entry => entry.key.startsWith('education.1.')));
  const school = current.find(entry => entry.key === 'education.1.schoolName');
  assert.notEqual(school.label, '外部修改');
  runtime.usedEntryKeys.add(school.key);
  assert.equal(compact().unusedEntries.length, current.length - 1);
  assert.ok(!compact().unusedEntries.some(entry => entry.key === school.key));
  assert.ok(Array.isArray(api.publicStatus().fields));
  assert.ok(reads > 0);
  await context.OfferAutofillRuntime.start({ basicInfo: { name: '新简历' } });
  const fresh = compact().unusedEntries;
  assert.ok(fresh.some(entry => entry.key === 'basicInfo.0.name'));
  assert.ok(!fresh.some(entry => entry.sectionId === 'education'));
});

// 通用布局夹具显式给出矩形。运行页面采集、规则匹配和填写引擎，不借用招聘系统策略。
function layoutPage() {
  const h = harness(); const doc = h.context.document;
  doc.body.tagName = 'BODY';
  doc.querySelectorAll = selector => doc.body.querySelectorAll(selector);
  doc.querySelector = selector => doc.querySelectorAll(selector)[0] || null;
  const form = new h.Element(); form.tagName = 'FORM'; doc.body.append(form);
  function add(node, left, top, width, parent = form, height = 28) {
    node.getBoundingClientRect = () => ({ left, top, width: node.visible ? width : 0, height: node.visible ? height : 0 });
    parent.append(node); return node;
  }
  function title(text, x, y, parent = form, tag = 'SPAN', attrs = {}) {
    const node = new h.Element(attrs); node.tagName = tag; node.textContent = text;
    return add(node, x, y, 70, parent);
  }
  function field(id, x, y, parent = form, attrs = {}) {
    const input = new h.Input({ id, name: id, ...attrs }); input.id = id;
    return add(input, x, y, 160, parent);
  }
  const profile = { basicInfo: { name: '测试', email: 'sample@example.test', phone: '10000000000', currentCity: '示例市' } };
  return { h, form, add, title, field, profile };
}

test('随机字母输入框按左侧同行及正上方同列标题匹配，按视觉顺序逐项写入', async () => {
  const { h, title, field, profile } = layoutPage();
  title('基本信息', 0, 0, undefined, 'H2');
  title('手机号', 300, 40); const phone = field('b', 390, 40);
  title('姓名', 0, 40); const name = field('a', 90, 40);
  title('国籍', 300, 92); title('电子邮箱', 0, 92);
  const nationality = field('c', 300, 128); const email = field('d', 0, 128);
  const analysis = h.api.analyze(profile);
  assert.deepEqual(Array.from(analysis.targets, t => t.metadata.visualLabel), ['姓名', '手机号', '电子邮箱', '国籍']);
  assert.deepEqual(Array.from(analysis.tasks, t => t.target.element), [name, phone, email]);
  Object.assign(h.api.runtime, { tasks: analysis.tasks, status: 'running', delay: 0 });
  await h.api.runSequentially({ automatic: true });
  assert.deepEqual([name.value, phone.value, email.value, nationality.value], ['测试', '10000000000', 'sample@example.test', '']);
});

test('多列共用父容器不能都取第一个 label，未标注的末列保持为空', () => {
  const { h, title, field, form, add, profile } = layoutPage();
  const row = add(new h.Element({ class: 'form-group' }), 0, 0, 750);
  title('手机号', 0, 100, row, 'LABEL'); field('a', 80, 100, row);
  title('邮箱', 260, 100, row, 'LABEL'); field('b', 340, 100, row);
  field('c', 530, 100, row);
  const analysis = h.api.analyze(profile);
  assert.deepEqual(Array.from(analysis.targets, t => t.metadata.label || t.metadata.visualLabel), ['手机号', '邮箱', '']);
  assert.deepEqual(Array.from(analysis.tasks, t => t.entry.fieldId), ['phone', 'email']);
  assert.equal(row.parentElement, form);
});

test('左右相邻列、上下相邻行不能隔着其他输入框借标题', () => {
  const { h, title, field, profile } = layoutPage();
  title('邮箱', 0, 20); field('p', 90, 20, undefined, { 'aria-label': '手机号' }); field('q', 270, 20);
  title('姓名', 10, 100); field('r', 10, 135, undefined, { 'aria-label': '国家' }); field('s', 10, 175);
  const analysis = h.api.analyze(profile);
  assert.deepEqual(Array.from(analysis.tasks, t => t.entry.fieldId), ['phone']);
  assert.ok(analysis.targets.every(t => !t.metadata.visualLabel));
});

test('左侧和上方均有不同标题时跳过，明确关联的标题不被旁边的文字替换', () => {
  const { h, title, field, profile } = layoutPage();
  title('邮箱', 0, 50); title('手机号码', 90, 10); field('email', 90, 50);
  const explicit = title('姓名', 0, 140, undefined, 'LABEL');
  title('电话', 90, 105); field('b', 90, 140).labels = [explicit];
  const analysis = h.api.analyze(profile);
  assert.equal(analysis.targets[0].matchIssueCode, 'FIELD_AMBIGUOUS');
  assert.deepEqual(Array.from(analysis.tasks, t => t.entry.fieldId), ['name']);
});

test('同一表单里相邻的分区大标题形成视觉边界，后段不能借前段的标题', () => {
  const { h, title, field, profile } = layoutPage();
  title('基本信息', 0, 0, undefined, 'H2'); title('姓名', 0, 45);
  title('教育经历', 200, 48, undefined, 'H2'); field('a', 0, 98);
  const analysis = h.api.analyze(profile);
  assert.equal(analysis.targets[0].metadata.sectionContext, '教育经历');
  assert.equal(analysis.targets[0].metadata.visualLabel, '');
  assert.equal(analysis.tasks.length, 0);
});

test('不同字段块的提示、错误消息与已绑定给其他控件的标签不能提供标题', () => {
  const { h, add, title, field, profile } = layoutPage();
  const other = add(new h.Element({ class: 'field' }), 0, 0, 90);
  title('邮箱', 0, 20, other); title('手机号', 10, 20, undefined, 'LABEL', { for: 'elsewhere' });
  title('姓名', 100, 0, undefined, 'SPAN', { role: 'alert' }); field('a', 100, 28);
  assert.equal(h.api.analyze(profile).matches.length, 0);
});

for (const [componentClass, triggerClass, displayClass] of [
  ['ant-select', 'ant-select-selector', 'ant-select-selection-item'],
  ['el-select', 'el-select__wrapper', 'el-select__selected-item'],
  ['semi-select', 'semi-select-selection', 'semi-select-selection-text'],
  ['arco-select', 'arco-select-view', 'arco-select-view-value']
]) {
  test('未登记域名上的 ' + componentClass + ' 识别为一项，使用内部触发器、关联弹层与稳定回显', async () => {
    const { h, add, title, field } = layoutPage();
    title('性别', 0, 40);
    const surface = add(new h.Element({ class: componentClass }), 100, 40, 160);
    const trigger = add(new h.Element({ class: triggerClass }), 100, 40, 160, surface);
    const query = field('k', 100, 40, trigger, { type: 'search', role: 'combobox', 'aria-controls': 'items', placeholder: '搜索' });
    const display = add(new h.Element({ class: displayClass }), 100, 40, 160, trigger);
    const panel = add(new h.Element({ role: 'listbox' }), 100, 72, 160);
    h.nodes.set('items', panel); panel.visible = false;
    field('x', 100, 72, panel, { 'aria-label': '邮箱' });
    const option = title('女', 100, 120, panel, 'DIV', { role: 'option' });
    trigger.onClick = () => { panel.visible = true; };
    option.onClick = () => { display.textContent = '女'; };
    const profile = { basicInfo: { gender: '女', email: 'test@example.test' } };
    const analysis = h.api.analyze(profile);
    assert.equal(analysis.targets.length, 1);
    assert.equal(analysis.targets[0].element, surface);
    assert.equal(analysis.targets[0].metadata.recruitmentSystem, '');
    assert.equal(analysis.tasks.length, 1);
    assert.equal(await h.api.fillTarget(analysis.tasks[0].target, analysis.tasks[0].entry), true);
    assert.equal(trigger.clicks, 1); assert.equal(option.clicks, 1); assert.equal(query.value, '');
    assert.equal(h.api.analyze(profile).tasks.length, 0);
    assert.equal(h.api.collectTargets().length, 1);
  });
}

test('未登记域名的列表补全框可以先查询再出现候选，输入事件本身不算填写成功', async () => {
  const { h, field, profile } = layoutPage();
  const input = field('k', 100, 30, undefined, { type: 'search', role: 'combobox', 'aria-label': '邮箱',
    'aria-controls': 'remote-panel', 'aria-autocomplete': 'list' });
  const panel = new h.Element({ role: 'listbox' }); const candidate = new h.Element({ role: 'option' });
  candidate.textContent = profile.basicInfo.email; panel.append(candidate);
  input.onEvent = event => { if (event.type === 'input' && input.value) h.nodes.set('remote-panel', panel); };
  const task = h.api.analyze(profile).tasks[0];
  await assert.rejects(h.api.fillTarget(task.target, task.entry), { code: 'CLICK_NOT_EFFECTIVE' });
  assert.equal(candidate.clicks, 1); assert.equal(input.value, '');
  candidate.onClick = () => { input.attrs['aria-valuetext'] = candidate.textContent; };
  assert.equal(await h.api.fillTarget(task.target, task.entry), true);
});

test('下拉同一字段关联到两个独立面板时两个都不点', async () => {
  const { h, target, surface, add } = dropdownFixture();
  const correct = add(); surface.attrs['aria-controls'] = 'owned other';
  const other = new h.Element({ role: 'listbox' }); h.nodes.set('other', other);
  await assert.rejects(h.api.fillTarget(target, { value: '北京大学' }), { code: 'POPUP_NOT_FOUND' });
  assert.equal(correct.clicks, 0);
});

test('候选迟到重名、滚动时改名或嵌套列表仍在加载，都不点击旧节点', async () => {
  for (const reason of ['duplicate', 'redraw', 'busy']) {
    const { h, target, add, panel } = dropdownFixture();
    const option = add();
    if (reason === 'duplicate') h.setTick(() => { h.setTick(() => {}); add(); });
    if (reason === 'redraw') option.scrollIntoView = () => { option.textContent = '另一个学校'; };
    if (reason === 'busy') panel.append(new h.Element({ 'aria-busy': 'true' }));
    const codes = { duplicate: 'OPTION_AMBIGUOUS', redraw: 'OPTION_NOT_FOUND', busy: 'OPTIONS_NOT_LOADED' };
    await assert.rejects(h.api.fillTarget(target, { value: '北京大学' }), { code: codes[reason] });
    assert.equal(option.clicks, 0, reason);
  }
});

test('未知网站的完整组件保护既有查询，忽略隐藏回显和列表内选项，校验内部输入与字段错误', () => {
  const { h, add, field, title } = layoutPage();
  const row = add(new h.Element({ class: 'el-form-item' }), 0, 50, 320);
  title('姓名', 0, 50, row, 'LABEL');
  const surface = add(new h.Element({ class: 'el-select' }), 80, 50, 160, row);
  const query = field('z', 80, 50, surface, { type: 'search' });
  const display = title('测试', 80, 50, surface, 'SPAN', { class: 'el-select__selected-item' });
  display.visible = false;
  const panel = add(new h.Element({ role: 'listbox' }), 80, 80, 160, surface);
  title('测试', 80, 80, panel, 'DIV', { role: 'option', 'aria-selected': 'true' });
  const target = h.api.collectTargets()[0];
  assert.equal(h.api.hasExistingValue(target), false);
  query.value = '测试';
  assert.ok(h.api.hasExistingValue(target));
  assert.equal(h.api.targetReflectsValue(target, '测试'), false);
  query.value = ''; display.visible = true;
  assert.equal(h.api.targetReflectsValue(target, '测试'), true);
  query.attrs['aria-invalid'] = 'true';
  assert.equal(h.api.targetReflectsValue(target, '测试'), false);
  delete query.attrs['aria-invalid'];
  const error = title('请选择正确项', 0, 90, row, 'DIV', { class: 'el-form-item__error' });
  assert.equal(h.api.targetReflectsValue(target, '测试'), false);
  error.visible = false;
  assert.equal(h.api.targetReflectsValue(target, '测试'), true);
});

test('查询期间用户改字不继续点选或恢复旧查询', async () => {
  const { h, target, input, add } = dropdownFixture({ search: true });
  let option;
  input.onEvent = () => { option = add(); input.value = '用户修改'; };
  await assert.rejects(h.api.fillTarget(target, { value: '北京大学' }), { code: 'CONTROL_UNAVAILABLE' });
  assert.equal(option.clicks, 0); assert.equal(input.value, '用户修改');
});

test('通用多选先核对全部候选，每次点击后确认中间集合，缺项和未生效时不继续点', async () => {
  for (const mode of ['complete', 'missing', 'rejected', 'redraw']) {
    const { h, target, surface, add, panel } = dropdownFixture();
    surface.attrs['aria-multiselectable'] = 'true';
    const first = add('甲'); const second = mode === 'missing' ? null : add('乙');
    function chip(value) { surface.append(new h.Element({ 'data-selected-value': value })); }
    let fresh;
    first.onClick = () => {
      if (mode === 'rejected') return;
      chip('甲');
      if (mode === 'redraw') {
        panel.children.pop(); second.isConnected = false;
        fresh = add('乙'); fresh.onClick = () => chip('乙');
      }
    };
    if (second) second.onClick = () => chip('乙');
    const fill = h.api.fillTarget(target, { value: '甲,乙' }, { protectExisting: true });
    if (mode === 'complete' || mode === 'redraw') {
      assert.equal(await fill, true);
      assert.equal(first.clicks, 1); assert.equal((fresh || second).clicks, 1);
      if (fresh) assert.equal(second.clicks, 0);
    } else {
      await assert.rejects(fill, { code: mode === 'missing' ? 'OPTION_NOT_FOUND' : 'CLICK_NOT_EFFECTIVE' });
      if (mode === 'missing') assert.equal(first.clicks, 0);
      else assert.equal(second.clicks, 0);
    }
  }
});

test('原生单选下拉拒绝不同选项共用相同编码或写入后显示名称被替换', async () => {
  for (const duplicate of [true, false]) {
    const h = harness(); const element = new h.Select();
    const option = new h.Element(); option.value = '1'; option.textContent = '甲';
    const other = new h.Element(); other.value = duplicate ? '1' : '2'; other.textContent = '乙';
    element.options = [other, option];
    Object.defineProperty(element, 'selectedOptions', { get: () => element.options.filter(item => item.value === element.value) });
    element.onEvent = () => { option.textContent = '替换后的名称'; };
    await assert.rejects(h.api.fillTarget(h.target(element, 'select'), { value: '甲' }),
      { code: duplicate ? 'OPTION_AMBIGUOUS' : 'VERIFY_FAILED' });
    if (duplicate) assert.equal(element.value, '');
  }
});

test('复选组有禁用目标时不部分点击，单选组不接受两个已选项', async () => {
  const h = harness();
  const nodes = ['甲', '乙'].map(text => new h.Element({ role: 'checkbox', 'aria-label': text }));
  nodes[1].disabled = true;
  await assert.rejects(h.api.fillTarget({ element: nodes[0], elements: nodes, kind: 'checkbox-group' }, { value: '甲,乙' }),
    { code: 'VERIFY_FAILED' });
  assert.deepEqual(nodes.map(node => node.clicks), [0, 0]);
  for (const node of nodes) Object.assign(node.attrs, { role: 'radio', 'aria-checked': 'true' });
  assert.equal(h.api.targetReflectsValue({ element: nodes[0], elements: nodes, kind: 'radio' }, '甲'), false);
});

test('ARIA 单选组选用整组的问题，不以第一项的选项值作为标题', async () => {
  const { h, add, title } = layoutPage();
  const row = add(new h.Element({ role: 'radiogroup', 'aria-label': '性别' }), 0, 10, 320);
  const male = title('男', 0, 10, row, 'DIV', { role: 'radio', 'aria-label': '男' });
  const female = title('女', 100, 10, row, 'DIV', { role: 'radio', 'aria-label': '女' });
  female.onClick = () => { female.attrs['aria-checked'] = 'true'; };
  const analysis = h.api.analyze({ basicInfo: { gender: '女' } });
  assert.equal(analysis.tasks.length, 1);
  const task = analysis.tasks[0];
  assert.equal(await h.api.fillTarget(task.target, task.entry), true);
  assert.equal(female.clicks, 1); assert.equal(male.clicks, 0);
});

test('通用日期组件不能直接写字冒充日历操作，指定的日历缺失时不借用其他新面板', async () => {
  for (const name of ['ant-picker', 'el-date-editor']) {
    const h = harness(); const surface = new h.Element({ class: name });
    const input = new h.Input({ 'aria-controls': 'expected-calendar' }); surface.append(input);
    const other = new h.Element({ class: 'ant-picker-panel' });
    h.context.document.querySelectorAll = () => input.clicks ? [other] : [];
    const scope = h.api.createCalendarScope(input);
    await assert.rejects(h.api.fillTarget(h.target(input), { value: '2001-03-24', fieldType: 'date' }), { code: 'VERIFY_FAILED' });
    assert.equal(input.value, ''); assert.equal(h.api.visibleCalendar(scope), null);
  }
});

test('可编辑的普通年月和年份输入按声明格式写入并以同一粒度回读', async () => {
  for (const [format, expected] of [['YYYY.MM', '2001.03'], ['yyyy年MM月', '2001年3月'], ['YYYY', '2001'], ['yyyy年MM月dd日', '2001年3月24日']]) {
    const h = harness(); const input = new h.Input({ 'data-format': format });
    assert.equal(await h.api.fillTarget(h.target(input), { fieldType: 'date', value: '2001-03-24' }), true);
    assert.equal(input.value, expected);
  }
});

test('顺序任务跳过未选中的组件并继续填写下一项，错误原因可核查', async () => {
  const { h, target, add } = dropdownFixture(); add('甲'); add('甲'); target.key = 'first';
  const second = new h.Input();
  Object.assign(h.api.runtime, { delay: 0, status: 'running', tasks: [
    { target, entry: { key: 'basicInfo.0.gender', sectionTitle: '基本信息', label: '性别', value: '甲' } },
    task(h, second)
  ] });
  await h.api.runSequentially({ automatic: true });
  assert.equal(h.api.runtime.filled, 1); assert.equal(h.api.runtime.skipped, 1);
  assert.equal(h.api.runtime.fieldResults.get('first').code, 'OPTION_AMBIGUOUS');
  assert.equal(second.value, '资料姓名');
});

test('北森 Phoenix 纯触发器按整项采集，已有占位不算选中，复用已关联的列表', async () => {
  const { h, section, field } = recruitmentPage(recruitmentCases[0]);
  const f = field('性别'); f.container.children.pop();
  const surface = new h.Element({ class: 'phoenix-select', 'aria-controls': 'own-list' });
  const tip = new h.Element({ class: 'phoenix-select__tipEle' }); tip.textContent = '请选择性别';
  surface.append(tip); f.container.append(surface);
  const lists = ['own-list', 'other-list'].map(id => {
    const panel = new h.Element({ class: 'phoenix-selectList' });
    const option = new h.Element({ class: 'phoenix-selectList__listItem' }); option.textContent = '女';
    panel.append(option); section.append(panel); h.nodes.set(id, panel);
    return { panel, option };
  });
  const analysis = h.api.analyze({ basicInfo: { gender: '女' } });
  assert.equal(analysis.tasks.length, 1); const task = analysis.tasks[0];
  assert.equal(task.target.element, surface);
  lists[0].panel.attrs['aria-busy'] = 'true';
  h.setTick(() => { lists[0].panel.attrs['aria-busy'] = 'false'; });
  lists[0].option.onClick = () => { tip.textContent = '女'; };
  assert.equal(await h.api.fillTarget(task.target, task.entry), true);
  assert.equal(lists[0].option.clicks, 1); assert.equal(lists[1].option.clicks, 0);
  assert.equal(surface.clicks, 0); assert.equal(h.api.hasExistingValue(task.target), true);
});

test('北森指定面板缺失时拒绝其他新弹层，查找失败保留用户先前打开的面板', async () => {
  for (const existing of [false, true]) {
    const f = phoenixSelectFixture();
    f.surface.attrs['aria-controls'] = 'expected';
    if (existing) { f.h.nodes.set('expected', f.panel); f.panel.visible = true; }
    await assert.rejects(f.h.api.fillTarget(f.h.target(f.input), { value: '其他', fieldType: 'select' }),
      { code: existing ? 'OPTION_NOT_FOUND' : 'POPUP_NOT_FOUND' });
    assert.equal(f.cancel.clicks, 0); assert.equal(f.icon.clicks, 0);
    if (existing) assert.equal(f.surface.clicks, 0);
  }
});

test('国聘通用问题外壳与内嵌 Ant 输入统一读取外层标题，按编辑块绑定两条教育', () => {
  const { h, section } = recruitmentPage(recruitmentCases[2], '教育经历');
  const blocks = [];
  for (let i = 0; i < 2; i++) {
    const block = new h.Element({ class: 'edit-section' }); section.append(block); blocks.push(block);
    for (const title of ['毕业学校', '就读专业']) {
      const item = new h.Element({ class: 'resume-common-form-item' }); block.append(item);
      const label = new h.Element({ class: 'form-label' }); label.textContent = title; item.append(label);
      const nested = new h.Element({ class: 'ant-form-item' }); item.append(nested);
      nested.append(new h.Input());
    }
  }
  const analysis = h.api.analyze({ education: [{ schoolName: '示例大学甲', major: '数学' }, { schoolName: '示例大学乙', major: '物理' }] });
  assert.equal(analysis.matches.length, 4);
  for (const block of blocks) {
    const group = analysis.matches.filter(m => m.target.recordContainer === block);
    assert.deepEqual(Array.from(group, m => m.entry.fieldId), ['schoolName', 'major']);
    assert.equal(new Set(group.map(m => m.entry.key.split('.')[1])).size, 1);
  }
});

test('国聘一层问题包裹的单个 Ant 输入不能单独构成一条经历', () => {
  const { h, section, field } = recruitmentPage(recruitmentCases[2], '教育经历');
  const editor = new h.Element({ class: 'edit-section' }); section.append(editor);
  const item = new h.Element({ class: 'resume-common-form-item' }); editor.append(item);
  const f = field('毕业学校', {}, item);
  assert.equal(h.context.OfferRecruitmentSystems.recordContainer(f.input, () => '教育经历'), null);
});

test('智联平铺模块按最近标题分区，未知问题截断前一模块，视觉与 ARIA 别名都可受分区约束', () => {
  const { h, form, title, field } = layoutPage();
  h.context.location.href = recruitmentCases[1][1];
  title('基本信息', 0, 0, form, 'DIV', { class: 'module-title' });
  title('本人手机号码', 0, 40); field('x', 85, 40);
  title('教育经历', 0, 90, form, 'DIV', { class: 'module-title' });
  field('y', 85, 130, form, { 'aria-label': '毕业学校' });
  title('企业附加问题', 0, 180, form, 'DIV', { class: 'module-title' });
  field('z', 85, 220, form, { 'aria-label': '毕业学校' });
  const analysis = h.api.analyze({ basicInfo: { phone: '10000000000' }, education: [{ schoolName: '示例大学' }] });
  assert.deepEqual(Array.from(analysis.targets, t => t.metadata.sectionContext), ['基本信息', '教育经历', '企业附加问题']);
  assert.deepEqual(Array.from(analysis.targets, t => t.metadata.systemField), ['basicInfo.phone', 'education.schoolName', '']);
  assert.deepEqual(Array.from(analysis.matches, m => m.entry.fieldId), ['phone', 'schoolName']);
});

test('智联定制问卷出现两个冲突的专项字段别名时拒绝规则和 AI', () => {
  const { h, field } = recruitmentPage(recruitmentCases[1]);
  field('本人手机号码', { 'aria-label': '常用邮箱' });
  const analysis = h.api.analyze({ basicInfo: { phone: '10000000000', email: 'test@example.test' } },
    { aiMappings: [{ targetIndex: 0, entryKey: 'basicInfo.0.phone', confidence: 1 }] });
  assert.equal(analysis.matches.length, 0);
  assert.equal(analysis.targets[0].metadata.systemFieldUnsupported, true);
});

test('应届生与前程无忧共享网申识别，登录路由、验证码与伪造后缀不进入简历任务', () => {
  const { h, field } = recruitmentPage(recruitmentCases[3]);
  field('电子邮件'); field('手机号码', { autocomplete: 'one-time-code', placeholder: '短信验证码' });
  const systems = h.context.OfferRecruitmentSystems;
  assert.equal(systems.hostSystem('https://young.yingjiesheng.com/apply').id, '51job');
  assert.equal(systems.hostSystem('https://young.yingjiesheng.com.example.test/'), null);
  for (const url of ['https://young.yingjiesheng.com/xyzlogin?from=apply', 'https://xyz.51job.com/login.aspx']) {
    h.context.location.href = url;
    assert.equal(h.api.collectTargets().length, 0);
  }
  h.context.location.href = 'https://young.yingjiesheng.com/apply';
  assert.deepEqual(Array.from(h.api.collectTargets(), t => t.metadata.systemField), ['basicInfo.email']);
});

test('应届生和 51job 使用同表的唯一列头，拒绝跨列、合并及重复表头', () => {
  for (const mode of ['normal', 'merged', 'repeated']) {
    const { h, section } = recruitmentPage(recruitmentCases[3]);
    if (mode === 'normal') h.context.location.href = 'https://young.yingjiesheng.com/apply';
    const table = new h.Element(); table.tagName = 'TABLE'; section.append(table);
    function makeRow() { const row = new h.Element(); row.tagName = 'TR'; table.append(row); return row; }
    for (let i = 0; i < (mode === 'repeated' ? 2 : 1); i++) {
      const header = makeRow();
      for (const title of ['本人手机号码', '常用邮箱']) {
        const cell = new h.Element({ scope: 'col' }); cell.tagName = 'TH'; cell.textContent = title;
        if (mode === 'merged') cell.colSpan = 2;
        header.append(cell);
      }
    }
    const row = makeRow();
    for (const id of ['a', 'c']) {
      const cell = new h.Element(); cell.tagName = 'TD'; const input = new h.Input({ id }); input.id = id;
      cell.append(input); row.append(cell);
    }
    const analysis = h.api.analyze({ basicInfo: { phone: '10000000000', email: 'test@example.test' } });
    assert.deepEqual(Array.from(analysis.tasks, task => task.entry.fieldId), mode === 'normal' ? ['phone', 'email'] : [], mode);
  }
});

test('同一次扫描不为每个输入框重新读取整段结构，下一次扫描不复用旧标题', () => {
  function measure(count) {
    const { h, form, add, title, field, profile } = layoutPage();
    const area = add(new h.Element(), 0, 0, 900, form);
    title('基本信息', 0, 0, area, 'H2');
    let reads = 0;
    const query = h.Element.prototype.querySelectorAll;
    h.Element.prototype.querySelectorAll = function(selector) { reads++; return query.call(this, selector); };
    const labels = [];
    for (let i = 0; i < count; i++) {
      const x = i % 2 * 340; const y = 40 + Math.floor(i / 2) * 48;
      const row = add(new h.Element({ class: 'field' }), x, y, 300, area);
      labels.push(title(['姓名', '手机号码', '邮箱'][i] || '其他问题', x, y, row));
      field('q' + i, x + 90, y, row);
    }
    const first = h.api.analyze(profile);
    const total = reads;
    assert.deepEqual(Array.from(first.tasks, t => t.entry.fieldId), ['name', 'phone', 'email']);
    labels[0].textContent = '国籍';
    assert.deepEqual(Array.from(h.api.analyze(profile).tasks, t => t.entry.fieldId), ['phone', 'email']);
    return total;
  }
  const small = measure(25); const large = measure(100);
  assert.ok(large < small * 6, '25 与 100 项采集查询次数为 ' + small + ' 和 ' + large);
});

test('同一段教育的两个年月框按起止侧分开写入，AI 不能调换两端', async () => {
  const { h, form, add, title, field } = layoutPage();
  title('教育经历', 0, 0, form, 'H2');
  const row = add(new h.Element({ class: 'education-record' }), 0, 32, 600);
  const range = add(new h.Element({ 'data-date-range': 'true' }), 0, 32, 600, row);
  const from = field('k', 0, 32, range, { type: 'month' }); const to = field('v', 180, 32, range, { type: 'month' });
  const analysis = h.api.analyze({ education: [{ dateRange: { startDate: '2020-09-01', endDate: '2024-06-30' } }] });
  assert.equal(analysis.tasks.length, 2);
  const reversed = analysis.tasks.map((t, index) => ({ targetIndex: 1 - index, entryKey: t.entry.key, confidence: 1 }));
  assert.equal(h.matcher.mergeAiMappings(analysis.entries, analysis.targets, [], reversed).length, 0);
  for (const task of analysis.tasks) assert.equal(await h.api.fillTarget(task.target, task.entry), true);
  assert.deepEqual([from.value, to.value], ['2020-09', '2024-06']);
});

test('提交按钮即使带有列表角色也不作为自动填写目标，冲突的关联标签不使用旧值推断', () => {
  const { h, add, title, field, profile } = layoutPage();
  const submit = new h.Element({ role: 'combobox', 'aria-haspopup': 'listbox', 'aria-label': '性别' });
  submit.tagName = 'BUTTON'; submit.type = 'submit'; add(submit, 0, 8, 160);
  const input = field('email', 100, 58);
  input.labels = [title('邮箱', 0, 58, undefined, 'LABEL'), title('电话', 0, 58, undefined, 'LABEL')];
  const analysis = h.api.analyze(profile);
  assert.equal(analysis.targets.length, 1);
  assert.equal(analysis.targets[0].matchIssueCode, 'FIELD_AMBIGUOUS');
  assert.equal(analysis.tasks.length, 0);
});

test('多选框首项为空但其他项有值时也按已有内容保护', () => {
  const h = harness(); const select = new h.Select(); select.multiple = true;
  select.selectedOptions = [{ value: '' }, { value: 'A' }];
  assert.ok(h.api.hasExistingValue(h.target(select, 'select')));
});

// 国聘个人中心的「编辑/添加」是标题右侧的按钮，点击后只在该区展开一条编辑记录。
function guopinPage() {
  const h = sectionHarness();
  const doc = h.context.document;
  h.context.location.href = 'https://c.iguopin.com/resume?id=test';
  doc.querySelector = s => doc.body.querySelector(s);
  function node(parent, cls, text = '', tag = 'DIV') {
    const el = new h.Element({ class: cls });
    el.tagName = tag; el.textContent = text; parent.append(el); return el;
  }
  const root = node(doc.body, 'resume-left-content');
  const opened = [];
  const sections = [];
  function section(name, action, labels, top = 0) {
    const block = node(root, name === '基本信息' ? 'base' : 'item-section');
    const header = node(node(block, 'section-title'), 'section-title-content');
    const heading = node(node(header, 'title-info'), '', name, 'H2');
    heading.getBoundingClientRect = () => ({ top, left: 12, width: 90, height: 25 });
    const right = node(header, 'title-right');
    const button = node(right, 'ant-btn', action, 'BUTTON'); button.type = 'button';
    const content = node(block, 'item-section-content');
    function open() {
      button.visible = false;
      const editor = node(content, 'edit-section');
      const form = node(editor, 'ant-form', '', 'FORM');
      const inputs = labels.map(label => {
        const wrapper = node(form, 'ant-form-item');
        node(wrapper, 'ant-form-item-label', label);
        const input = new h.Input(); wrapper.append(input); return input;
      });
      const save = node(form, 'submit-btn', '保存', 'BUTTON');
      const cancel = node(form, 'cancel-btn', '取消', 'BUTTON');
      const close = () => {
        [editor, ...editor.querySelectorAll('*')].forEach(el => { el.isConnected = false; });
        content.children = content.children.filter(el => el !== editor); button.visible = true;
      };
      const record = { name, editor, form, inputs, close, save, cancel };
      opened.push(record);
      return record;
    }
    button.onClick = open;
    const point = { block, heading, button, open, content, right };
    sections.push(point); return point;
  }
  const engine = h.context.OfferAutofillRuntime;
  async function start(profile, onWait = r => r.close(), options = {}) {
    const prepared = await engine.prepare(profile, { autoUpload: true });
    assert.ok(prepared.perEditor);
    assert.equal(sections.reduce((n, s) => n + s.button.clicks, 0), 0, '准备阶段不能点添加');
    let ticks = 0;
    h.setTick(() => {
      if (++ticks > 3500) { h.api.stop(); return; }
      const active = opened.filter(r => r.editor.isConnected);
      assert.ok(active.length <= 1);
      if (h.api.runtime.operation.dialogFlow?.awaitingClose && active.length) onWait(active[0], h);
    });
    await engine.start(profile, { operationId: prepared.operationId, delay: 0, ...options });
    for (let n = 0; n < 70000; n++) {
      const runtime = h.api.runtime;
      if (runtime.status === 'stopped' || runtime.status === 'completed' && !runtime.operation.dialogFlow) break;
      await Promise.resolve();
    }
    const status = engine.publicStatus();
    if (status.status === 'running' || status.status === 'paused') h.api.stop();
    return status;
  }
  return { h, doc, node, root, opened, section, start };
}

test('国聘按视觉顺序打开右上角编辑和添加，等待用户关闭才逐条继续，绝不点保存或附件', async () => {
  const p = guopinPage();
  const project = p.section('项目经历', '添加', ['项目名称', '项目介绍', '项目职责'], 300);
  const base = p.section('基本信息', '编辑', ['姓名', '手机号', '紧急联系人电话'], 50);
  const work = p.section('工作/实习经历', '添加', ['单位名称', '职位名称', '部门', '税前月薪'], 200);
  const attachment = p.section('附件', '编辑', [], 150);
  const side = p.node(p.root, 'manager', '添加', 'BUTTON');
  const status = await p.start({ basicInfo: { name: '用户甲', phone: samplePhone },
    internship: [{ companyName: '单位甲', position: '职位甲', department: '部门甲' }, { companyName: '单位乙', position: '职位乙' }],
    project: [{ projectName: '项目甲', details: '介绍甲', responsibilities: '职责甲' }] }, (record, h) => {
    assert.equal(h.api.publicStatus().dialogRun.inline, true);
    assert.match(h.api.runtime.currentLabel, /保存或取消/);
    record.close();
  });
  assert.equal(status.status, 'completed', status.failedFields.join());
  assert.deepEqual(p.opened.map(r => r.inputs.map(i => i.value)), [
    ['用户甲', samplePhone, ''], ['单位甲', '职位甲', '部门甲', ''], ['单位乙', '职位乙', '', ''], ['项目甲', '介绍甲', '职责甲']]);
  assert.deepEqual([base, work, project, attachment].map(s => s.button.clicks), [1, 2, 1, 0]);
  assert.ok(p.opened.every(r => !r.save.clicks && !r.cancel.clicks)); assert.equal(side.clicks, 0);
});
test('国聘已有草稿优先且默认保留，停止时不打开其他分区也不退出草稿', async () => {
  const p = guopinPage();
  const first = p.section('基本信息', '编辑', ['姓名']);
  const work = p.section('工作/实习经历', '添加', ['单位名称', '职位名称']);
  const draft = work.open();
  draft.inputs[0].value = '第二单位';
  const status = await p.start({ basicInfo: { name: '甲' }, internship: [{ companyName: '第一单位', position: '职位甲' },
    { companyName: '第二单位', position: '职位乙' }] }, (r, h) => h.api.stop());
  assert.equal(status.status, 'stopped');
  assert.deepEqual(draft.inputs.map(i => i.value), ['第二单位', '职位乙']);
  assert.equal(first.button.clicks + work.button.clicks, 0);
  assert.ok(draft.editor.isConnected);
});
test('国聘输入框为空但外层已有脱敏联系方式时保留，必填星号不影响填写', async () => {
  const p = guopinPage();
  const record = p.section('基本信息', '编辑', ['手机号', '邮箱', '紧急联系人电话', '紧急联系人姓名']).open();
  record.inputs.forEach((input, index) => {
    const field = input.parentElement;
    field.className += ' resume-common-form-item';
    field.innerText = ['***', '•••', '***', '*'][index];
  });
  const status = await p.start({ basicInfo: { phone: '12345678901', email: 'test@example.org',
    emergencyPhone: '11111111111', emergencyContact: '甲' } });
  assert.deepEqual(record.inputs.map(i => i.value), ['', '', '', '甲']);
  assert.equal(status.skippedExisting, 3);
});
test('国聘零间隔覆盖不逐个等待锁定实名项，相同内容保留，后续不同字段仍更新', async () => {
  const p = guopinPage();
  const r = p.section('基本信息', '编辑', ['姓名', '出生日期', '手机号', '邮箱', '身高', '兴趣爱好']).open();
  for (const input of r.inputs.slice(0, 4)) { input.disabled = true; input.value = '已锁定'; }
  r.inputs[4].value = '170';
  r.inputs[5].value = '旧爱好';
  let elapsed = 0;
  const status = await p.start({ basicInfo: { name: '甲', birthday: '2000-01-01', phone: '11111111111',
    email: 'person@example.org', height: '170', hobbies: '新爱好' } }, rec => {
    elapsed = p.h.elapsed(); rec.close();
  }, { overwrite: true, delay: 0 });
  assert.equal(status.status, 'completed');
  assert.equal(status.skippedExisting, 5);
  assert.equal(status.filled, 1);
  assert.equal(status.failedCount, 0);
  assert.ok(r.inputs.slice(0, 5).every(input => input.events.length === 0));
  assert.equal(r.inputs[5].value, '新爱好');
  assert.ok(elapsed < 2600, '完成所有字段的耗时应小于原来一个禁用控件的超时');
});
function guopinExamArea({ title = '请选择请选择高考时所在地区', missing = false, reset = false } = {}) {
  const p = guopinPage();
  const record = p.section('基本信息', '编辑', []).open();
  const field = p.node(record.form, 'ant-form-item resume-common-form-item');
  p.node(field, 'ant-form-item-label', '生源地');
  const surface = p.node(field, 'ant-select ant-cascader');
  const trigger = p.node(surface, 'ant-select-selector');
  const selected = p.node(trigger, 'ant-select-selection-item', '中国 / 浙江 / 杭州 / 上城区');
  const later = p.node(record.form, 'ant-form-item');
  p.node(later, 'ant-form-item-label', '兴趣爱好');
  const after = new p.h.Input(); later.append(after);
  const modal = p.node(p.doc.body, 'ant-modal cascader-modal');
  modal.visible = false;
  p.node(modal, 'ant-modal-title', title);
  const close = p.node(modal, 'ant-modal-close', '', 'BUTTON');
  close.onClick = () => { modal.visible = false; };
  trigger.onClick = () => { modal.visible = true; };
  const province = p.node(p.node(modal, 'flat-left'), 'level-item', '浙江');
  const right = p.node(modal, 'flat-right');
  const label = p.node(right, 'label-path');
  const city = p.node(right, 'leaf-item', '杭州');
  const district = p.node(right, 'leaf-item', missing ? '其他地区' : '西湖区');
  city.visible = district.visible = false;
  province.onClick = () => { label.textContent = '浙江'; city.visible = true; };
  city.onClick = () => { label.textContent = '浙江/杭州'; city.visible = false; district.visible = true; };
  district.onClick = () => {
    modal.visible = false;
    if (!reset) selected.textContent = '中国 / 浙江 / 杭州 / 西湖区';
  };
  const run = () => p.start({ basicInfo: { collegeEntrancePlace: '浙江省杭州市西湖区', hobbies: '阅读' } },
    undefined, { overwrite: true, delay: 0 });
  return { run, selected, trigger, modal, close, province, city, district, after };
}
test('国聘生源地识别高考时所在地区，逐级验证，覆盖后继续到下一个字段', async () => {
  const form = guopinExamArea();
  const status = await form.run();
  assert.equal(status.status, 'completed', status.failedFields.join());
  assert.equal(status.filled, 2, status.failedFields.join());
  assert.deepEqual([form.province, form.city, form.district].map(node => node.clicks), [1, 1, 1]);
  assert.equal(form.after.value, '阅读');
  assert.equal(form.modal.visible, false);
  assert.equal(form.close.clicks, 0);
});
test('国聘既有完整路径一致不打开弹窗，区县不一致不会按前两级当成相同', async () => {
  const form = guopinExamArea();
  form.selected.textContent = '中国 / 浙江 / 杭州 / 西湖区';
  const status = await form.run();
  assert.equal(form.trigger.clicks, 0);
  assert.equal(status.skippedExisting, 1);
  assert.equal(status.filled, 1);
});
test('国聘找不到正确区县或页面没有保留选择，只记录未确认并继续其余字段', async () => {
  for (const scenario of [{ missing: true }, { reset: true }]) {
    const form = guopinExamArea(scenario);
    const status = await form.run();
    assert.equal(status.status, 'completed');
    assert.equal(status.failedCount, 1);
    assert.match(status.failedFields.join(), /生源地.*(手动|核对)/);
    assert.equal(form.after.value, '阅读');
    assert.equal(form.close.clicks, scenario.missing ? 1 : 0);
    assert.equal(form.modal.visible, false);
  }
});
test('国聘拒绝操作不属于生源地的窗口，显示字段和弹窗原因，不误报最终值', async () => {
  const form = guopinExamArea({ title: '请选择现居住地' });
  const status = await form.run();
  assert.equal(status.status, 'stopped');
  assert.match(status.failedFields.join(), /生源地.*选择窗口/);
  assert.doesNotMatch(status.failedFields.join(), /最终值未通过验证/);
  assert.equal(form.close.clicks + form.province.clicks, 0);
  assert.equal(form.after.value, '');
});
test('国聘招聘来源搜索明确为空时尽快回退，保留旧选项和搜索框', async () => {
  const { h, target, surface, input, panel } = dropdownFixture({ search: true });
  h.context.location.href = 'https://c.iguopin.com/resume';
  const editor = new h.Element({ class: 'edit-section' });
  editor.append(surface);
  surface.attrs['aria-valuetext'] = '原有渠道';
  Object.assign(target.metadata, { recruitmentSystem: 'iguopin', systemField: 'basicInfo.recruitmentSource' });
  panel.append(new h.Element({ class: 'ant-empty' }));
  await assert.rejects(h.api.fillTarget(target, { fieldType: 'select', value: '招聘网站' }), { code: 'OPTION_NOT_FOUND' });
  assert.ok(h.elapsed() < 900);
  assert.equal(input.value, '');
  assert.equal(surface.attrs['aria-valuetext'], '原有渠道');
});
test('国聘下拉列表仍在加载时不会快速判空，也不选旧候选', async () => {
  const { h, target, surface, panel, add } = dropdownFixture({ search: true });
  h.context.location.href = 'https://c.iguopin.com/resume';
  new h.Element({ class: 'edit-section' }).append(surface);
  Object.assign(target.metadata, { recruitmentSystem: 'iguopin', systemField: 'basicInfo.recruitmentSource' });
  panel.attrs['aria-busy'] = 'true';
  panel.append(new h.Element({ class: 'ant-empty' }));
  const old = add('其他');
  h.setTick(() => {
    if (h.elapsed() < 600) return;
    h.setTick(() => {});
    panel.attrs['aria-busy'] = 'false';
    old.visible = false;
    add('其他').onClick = () => { surface.attrs['aria-valuetext'] = '其他'; };
  });
  assert.equal(await h.api.fillTarget(target, { fieldType: 'select', value: '其他' }), true);
  assert.equal(old.clicks, 0);
  assert.equal(surface.attrs['aria-valuetext'], '其他');
});
test('国聘填写结束时只列出可见的空白必填题，去重且不计写入失败', async () => {
  const p = guopinPage();
  const work = p.section('工作/实习经历', '添加', ['单位名称', '工作性质', '税前月薪', '税前月薪', '单位性质', '下属人数', '所属行业']);
  const record = work.open();
  record.inputs.slice(0, 6).forEach((input, i) => {
    const label = input.parentElement.querySelector('.ant-form-item-label');
    label.className += ' ant-form-item-required';
    if (i === 4) label.visible = false;
    if (i === 5) {
      input.disabled = true;
      input.parentElement.className += ' right-none-group';
      const none = new p.h.Input({ type: 'checkbox' });
      none.id = 'count_none';
      none.checked = true;
      input.parentElement.append(none);
    }
  });
  let blanks = [];
  const status = await p.start({ internship: [{ companyName: '单位甲' }] }, (r, h) => {
    blanks = Array.from(h.api.publicStatus().dialogRun.requiredBlanks);
    r.close();
  });
  assert.deepEqual(blanks, ['工作性质', '税前月薪']);
  assert.equal(status.failedCount, 0);
  assert.equal(status.filled, 1);
});
test('国聘按当前表单实时区分必填和其他空白，补填或清空后刷新，错误和空白只提示一次', async () => {
  const p = guopinPage();
  const work = p.section('工作/实习经历', '添加', ['单位名称', '单位性质', '所属行业', '工作地区', '部门', '下属人数']);
  const record = work.open();
  for (const i of [1, 3]) {
    const label = record.inputs[i].parentElement.querySelector('.ant-form-item-label');
    p.node(label, 'ant-form-item-required', '', 'LABEL');
  }
  record.inputs[5].parentElement.querySelector('.ant-form-item-label').visible = false;
  const engine = p.h.context.OfferAutofillRuntime;
  const read = () => engine.publicStatus({ diagnostics: false }).dialogRun;
  const status = await p.start({ internship: [{ companyName: '单位甲' }] }, (r, h) => {
    h.api.runtime.failedFields.push('工作地区：资料不完整', '所属行业：选项不符', '所属行业：未确认');
    const first = read();
    assert.deepEqual(Array.from(first.requiredBlanks), ['单位性质', '工作地区']);
    assert.deepEqual(Array.from(first.otherBlanks), ['部门']);
    assert.deepEqual(Array.from(first.reviewLabels), ['所属行业']);
    assert.ok(!JSON.stringify(first).includes('单位甲'));
    r.inputs[1].value = '已补充';
    r.inputs[3].value = '用户选择';
    r.inputs[4].value = '已补充';
    const error = p.node(r.inputs[1].parentElement, 'ant-form-item-explain-error', '格式有误');
    assert.deepEqual(Array.from(read().requiredBlanks), []);
    assert.deepEqual(Array.from(read().reviewLabels), ['工作地区', '所属行业', '单位性质']);
    assert.deepEqual(Array.from(read().otherBlanks), []);
    error.visible = false;
    r.inputs[1].value = '';
    assert.deepEqual(Array.from(read().requiredBlanks), ['单位性质']);
    const followUp = p.node(r.form, 'ant-form-item');
    p.node(followUp, 'ant-form-item-label ant-form-item-required', '补充说明');
    const input = new h.Input();
    followUp.append(input);
    assert.deepEqual(Array.from(read().requiredBlanks), ['单位性质', '补充说明']);
    input.value = '已补充';
    assert.deepEqual(Array.from(read().requiredBlanks), ['单位性质']);
    r.close();
  });
  assert.equal(status.status, 'completed');
  assert.equal(status.dialogRun, null);
});

test('国聘定位高亮当前问题和唯一保存按钮，绝不点击、聚焦或跨分区操作', async () => {
  const p = guopinPage();
  const work = p.section('工作/实习经历', '添加', ['单位名称', '工作性质']);
  const record = work.open();
  const located = [];
  const row = record.inputs[1].parentElement;
  const engine = p.h.context.OfferAutofillRuntime;
  const outside = p.node(p.root, 'submit-btn', '保存', 'BUTTON');
  assert.equal(engine.locateGuopinItem('工作性质'), false);
  const status = await p.start({ internship: [{ companyName: '单位甲' }] }, r => {
    for (const el of [row, r.save, outside]) {
      el.scrollIntoView = () => located.push(el);
      el.focus = () => assert.fail('不能改变焦点');
    }
    assert.equal(engine.locateGuopinItem('工作性质'), true);
    assert.match(row.style.outline, /solid/);
    assert.equal(engine.locateGuopinItem('缺失'), false);
    r.save.textContent = '保 存';
    assert.equal(engine.locateGuopinItem(''), true);
    assert.match(r.save.style.outline, /solid/);
    assert.equal(row.style.outline, undefined);
    const extra = p.node(r.form, 'submit-btn', '保存', 'BUTTON');
    assert.equal(engine.locateGuopinItem(''), false);
    assert.equal(extra.clicks + outside.clicks + r.save.clicks + r.cancel.clicks, 0);
    r.close();
    assert.equal(engine.locateGuopinItem(''), false);
  });
  assert.equal(status.status, 'completed', status.failedFields.join());
  assert.deepEqual(located, [row, record.save]);
  assert.equal(engine.locateGuopinItem('工作性质'), false);
});

test('国聘已保存记录只按唯一名称排除，不按显示位置猜测空缺', async () => {
  const p = guopinPage();
  const s = p.section('教育经历', '添加', ['学校名称', '专业名称']);
  p.node(s.content, 'item-section-manager', '学校乙');
  const status = await p.start({ education: [{ schoolName: '学校甲', major: '专业甲' }, { schoolName: '学校乙', major: '专业乙' }] });
  assert.equal(status.status, 'completed', status.failedFields.join());
  assert.deepEqual(p.opened.map(r => r.inputs.map(i => i.value)), [['学校甲', '专业甲']]);
});
test('国聘半自动的自动匹配同样排除已保存记录，明确选择记录时保留用户选择', async () => {
  for (const recordIndex of [undefined, 0]) {
    const p = guopinPage();
    const section = p.section('教育经历', '添加', ['学校名称', '专业名称']);
    p.node(section.content, 'item-section-manager', '学校甲');
    const record = section.open();
    const profile = { education: [{ schoolName: '学校甲', major: '专业甲' }, { schoolName: '学校乙', major: '专业乙' }] };
    const selectionId = p.h.api.selectSection(section.heading).id;
    await p.h.api.startSection(profile, { sectionId: 'education', selectionId, recordIndex, delay: 0 });
    await p.h.finish();
    assert.deepEqual(record.inputs.map(i => i.value), recordIndex === 0 ? ['学校甲', '专业甲'] : ['学校乙', '专业乙']);
  }
});
test('国聘添加后若回显另一条记录，即使勾选覆盖也不混填', async () => {
  const p = guopinPage();
  const section = p.section('工作/实习经历', '添加', ['单位名称', '职位名称']);
  section.button.onClick = () => { section.open().inputs[0].value = '其他单位'; };
  const status = await p.start({ internship: [{ companyName: '单位甲', position: '职位甲' }] }, undefined, { overwrite: true });
  assert.equal(status.status, 'stopped');
  assert.match(status.failedFields.join(), /记录与所选资料不一致/);
  assert.deepEqual(p.opened[0].inputs.map(i => i.value), ['其他单位', '']);
});
test('国聘不点击作用不符的编辑、默认值空记录或只有未支持问题的分区', async () => {
  const p = guopinPage();
  const points = [p.section('教育经历', '添加', ['统招']), p.section('项目经历', '编辑', ['项目名称']),
    p.section('求职意向', '添加', ['薪资']), p.section('语言能力', '添加', ['成绩'])];
  const status = await p.start({ education: [{}], project: [{ projectName: '甲' }],
    jobExpectation: { expectedSalary: '5000' }, englishAbility: { score: '100' } });
  assert.equal(status.status, 'completed');
  assert.ok(points.every(point => !point.button.clicks));
});
test('国聘不抢点多个入口、未知已有记录、无本地资料或退出确认框', async () => {
  const p = guopinPage();
  const family = p.section('家庭成员', '添加', ['姓名', '关系']);
  p.node(family.content, 'item-section-manager', '未知记录');
  const work = p.section('工作/实习经历', '添加', ['单位名称', '职位名称']);
  const extra = p.node(work.right, 'ant-btn', '编辑', 'BUTTON');
  const project = p.section('项目经历', '添加', ['项目名称']);
  const status = await p.start({ familyMember: [{ name: '亲属甲' }], internship: [{ companyName: '单位甲' }] });
  assert.equal(status.status, 'completed');
  assert.equal(family.button.clicks + work.button.clicks + extra.clicks + project.button.clicks, 0);
  const q = guopinPage();
  const base = q.section('基本信息', '编辑', ['姓名']);
  q.node(q.doc.body, 'ant-modal-confirm', '有内容没有保存，确定退出编辑吗？');
  assert.equal((await q.start({ basicInfo: { name: '甲' } })).status, 'stopped');
  assert.equal(base.button.clicks, 0);
});
test('国聘打开错误编辑区或入口失效时中止，不向其他区写入', async () => {
  const p = guopinPage(); const base = p.section('基本信息', '编辑', ['姓名']);
  const other = p.section('家庭成员', '添加', ['姓名', '关系']);
  base.button.onClick = other.open;
  const status = await p.start({ basicInfo: { name: '本人' }, familyMember: [{ name: '亲属' }] });
  assert.equal(status.status, 'stopped'); assert.match(status.failedFields.join(), /不一致/);
  assert.equal(other.button.clicks, 0); assert.equal(p.opened[0].inputs[0].value, '');
  const q = guopinPage(); q.section('基本信息', '编辑', ['姓名']).button.onClick = () => {};
  assert.equal((await q.start({ basicInfo: { name: '甲' } })).status, 'stopped');
});

test('国聘家庭关系搜索使用下拉框的父母称谓，仍按原资料验证，其他关系不改写', async () => {
  for (const [source, expected] of [['父子', '父亲'], ['母子', '母亲'], ['爸爸', '父亲'], ['妈妈', '母亲'], ['儿子', '儿子'], ['姐姐', '姐姐']]) {
    const { h, surface, target, input, add } = dropdownFixture({ search: true });
    h.context.location.href = 'https://c.iguopin.com/resume';
    new h.Element({ class: 'edit-section' }).append(surface);
    Object.assign(target.metadata, { recruitmentSystem: 'iguopin', systemField: 'familyMember.relationship' });
    const queries = [];
    input.onEvent = ({ type }) => {
      if (type !== 'input' || !input.value) return;
      queries.push(input.value);
      if (input.value === expected) add(expected).onClick = () => { surface.attrs['aria-valuetext'] = expected; };
    };
    const entry = { sectionId: 'familyMember', fieldId: 'relationship', fieldType: 'text', value: source };
    assert.equal(await h.api.fillTarget(target, entry), true);
    assert.deepEqual(queries, [expected]);
    assert.equal(entry.value, source);
    assert.equal(h.api.targetReflectsValue(target, source), true);
  }
});

test('国聘关系搜索不替其他问题改词，多个候选或亲属回显错误时不能报成功', async () => {
  for (const mode of ['unrelated', 'duplicate', 'wrong']) {
    const { h, surface, target, input, add } = dropdownFixture({ search: true });
    h.context.location.href = 'https://c.iguopin.com/resume';
    new h.Element({ class: 'edit-section' }).append(surface);
    target.metadata.systemField = mode === 'unrelated' ? 'basicInfo.recruitmentSource' : 'familyMember.relationship';
    const queries = [];
    input.onEvent = ({ type }) => {
      if (type !== 'input' || !input.value) return;
      queries.push(input.value);
      if (mode === 'duplicate') { add('父亲'); add('父亲'); }
      if (mode === 'wrong') add('父亲').onClick = () => { surface.attrs['aria-valuetext'] = '儿子'; };
    };
    const code = mode === 'duplicate' ? 'OPTION_AMBIGUOUS' : mode === 'wrong' ? 'CLICK_NOT_EFFECTIVE' : 'OPTIONS_NOT_LOADED';
    await assert.rejects(h.api.fillTarget(target, { fieldType: 'text', value: '父子' }), { code });
    assert.deepEqual(queries, [mode === 'unrelated' ? '父子' : '父亲']);
    assert.equal(input.value, '');
  }
});

function awardMenu(p, title = '自定义添加') {
  const menu = p.node(p.doc.body, 'self-section-menu');
  p.node(menu, '', title, 'H2');
  const item = p.node(p.node(menu, 'menu-list'), '', '', 'LI');
  const icon = p.node(item, '', '', 'SPAN');
  icon.attrs['aria-label'] = 'plus-circle';
  const label = p.node(item, '', '荣誉奖励', 'P');
  return { menu, item, icon, label };
}

test('国聘首次从自定义添加展开荣誉奖励，后续沿用正文入口，每条只填本条获奖经历', async () => {
  const p = guopinPage();
  p.section('自我评价', '编辑', ['自我评价'], 200);
  const { label } = awardMenu(p);
  const nav = awardMenu(p, '简历目录');
  label.onClick = () => p.section('荣誉奖励', '添加', ['奖励名称', '颁发机构', '描述'], 300).open();
  const status = await p.start({ selfIntroduction: { content: '评价' }, award: [
    { name: '奖项甲', awardingUnit: '机构甲', description: '说明甲' },
    { name: '奖项乙', awardingUnit: '机构乙' }
  ] });
  assert.equal(status.status, 'completed', status.failedFields.join());
  assert.deepEqual(p.opened.map(r => r.inputs.map(i => i.value)), [
    ['评价'], ['奖项甲', '机构甲', '说明甲'], ['奖项乙', '机构乙', '']
  ]);
  assert.equal(label.clicks, 1);
  assert.equal(nav.label.clicks, 0);
  assert.ok(p.opened.every(r => !r.save.clicks && !r.cancel.clicks));
});

test('国聘荣誉奖励没有明确添加入口、已有同名记录或只有奖项类别时不打开新记录', async () => {
  for (const mode of ['duplicate', 'no-icon', 'disabled', 'category', 'ambiguous']) {
    const p = guopinPage();
    p.section('基本信息', '编辑', ['姓名']);
    const { label, item, icon } = awardMenu(p);
    if (mode === 'duplicate') awardMenu(p);
    if (mode === 'no-icon') delete icon.attrs['aria-label'];
    if (mode === 'disabled') item.attrs['aria-disabled'] = 'true';
    if (mode === 'ambiguous') {
      const section = p.section('荣誉奖励', '添加', ['奖励名称']);
      p.node(section.content, 'item-section-manager', '同名奖');
    }
    const award = mode === 'category' ? [{ category: '竞赛获奖' }] : [{ name: '同名奖' }, { name: '同名奖' }];
    const status = await p.start({ award });
    assert.equal(status.status, 'completed', mode);
    assert.equal(label.clicks, 0, mode);
    assert.equal(p.opened.length, 0, mode);
  }
});

test('国聘自定义添加荣誉奖励展开了错误分区时停止，不写入其他表单', async () => {
  const p = guopinPage();
  const section = p.section('项目经历', '添加', ['项目名称']);
  awardMenu(p).label.onClick = section.open;
  const status = await p.start({ award: [{ name: '奖项甲' }] });
  assert.equal(status.status, 'stopped');
  assert.match(status.failedFields.join(), /不一致/);
  assert.equal(p.opened[0].inputs[0].value, '');
});

test('国聘荣誉奖励按名称排除倒序保存的记录，已有草稿按奖励名称绑定', async () => {
  for (const draft of [false, true]) {
    const p = guopinPage();
    const s = p.section('荣誉奖励', '添加', ['奖励名称', '颁发机构']);
    const award = [{ name: '奖项甲', awardingUnit: '单位甲' }, { name: '奖项乙', awardingUnit: '单位乙' }];
    if (draft) s.open().inputs[0].value = '奖项乙';
    else p.node(s.content, 'item-section-manager', '奖项乙');
    const status = await p.start({ award }, (record, h) => draft ? h.api.stop() : record.close());
    assert.equal(status.status, draft ? 'stopped' : 'completed', status.failedFields.join());
    assert.deepEqual(p.opened.map(r => r.inputs.map(i => i.value)), [draft ? ['奖项乙', '单位乙'] : ['奖项甲', '单位甲']]);
  }
});

test('国聘荣誉奖励半自动指定获奖经历，六个字段独立匹配，获得时间只选该条年月', async () => {
  const p = guopinPage();
  const s = p.section('荣誉奖励', '添加', ['奖励名称', '获得时间', '奖励级别', '获奖等级', '颁发机构', '描述', '奖项类别']);
  const record = s.open();
  const input = record.inputs[1];
  const item = input.parentElement;
  item.children = item.children.filter(child => child !== input);
  p.node(item, 'ant-picker').append(input);
  input.attrs.placeholder = '请选择获得时间';
  input.readOnly = true;
  const panel = p.node(p.doc.body, 'ant-picker-panel-container');
  panel.visible = false;
  const month = p.node(p.node(panel, 'ant-picker-month-panel'), 'ant-picker-cell ant-picker-cell-in-view', '5月', 'TD');
  month.attrs.title = '2025-05';
  input.onClick = () => { panel.visible = true; };
  month.onClick = () => { input.value = month.attrs.title; panel.visible = false; };
  const profile = { certificate: [{ name: '证书', date: '2020-08-11' }], award: [
    { name: '奖项甲', date: '2024-04-10', grade: '一等奖' },
    { name: '奖项乙', date: '2025-05-06', level: '国家级', grade: '二等奖', awardingUnit: '机构乙',
      description: '说明乙', category: '竞赛获奖' }
  ] };
  const selectionId = p.h.api.selectSection(s.heading).id;
  await p.h.api.startSection(profile, { selectionId, sectionId: 'award', recordIndex: 1, delay: 0 });
  await p.h.finish();
  const status = p.h.api.publicStatus();
  assert.deepEqual(record.inputs.map(i => i.value), ['奖项乙', '2025-05', '国家级', '二等奖', '机构乙', '说明乙', '']);
  assert.equal(status.sectionRun.guopinAward, true);
  assert.equal(status.sectionRun.medalAsOther, false);
  assert.equal(status.filled, 6);
  assert.equal(status.failedCount, 0);
  assert.deepEqual(Array.from(status.unusedEntries, e => e.label), ['奖项类别']);
  assert.equal(profile.award[1].date, '2025-05-06');
  assert.equal(panel.visible, false);
});

function awardDropdown(fieldId, labels) {
  const { h, surface, target, add } = dropdownFixture();
  h.context.location.href = 'https://c.iguopin.com/resume';
  new h.Element({ class: 'edit-section' }).append(surface);
  Object.assign(target.metadata, { recruitmentSystem: 'iguopin', systemField: 'award.' + fieldId });
  const choices = labels.map(label => {
    const option = add(label);
    option.onClick = () => { surface.attrs['aria-valuetext'] = label; };
    return option;
  });
  return { h, surface, target, choices };
}

test('国聘荣誉奖励区分级别和等级，优先原文，金银铜奖仅在固定五个选项中归入其他', async () => {
  const grades = ['特等奖', '一等奖', '二等奖', '三等奖', '其他'];
  for (const [fieldId, value, expected, labels] of [
    ['level', '省级', '省部级', ['省部级', '学校级']], ['level', '校级', '学校级', ['省部级', '学校级']],
    ['grade', '一等奖学金', '一等奖', grades], ['grade', '特等奖', '特等奖', grades],
    ['grade', '金奖', '其他', grades], ['grade', '银牌', '其他', grades], ['grade', '竞赛铜奖', '其他', grades],
    ['grade', '金奖', '金奖', [...grades, '金奖']]
  ]) {
    const { h, surface, target } = awardDropdown(fieldId, labels);
    const entry = { sectionId: 'award', fieldId, fieldType: 'text', value };
    assert.equal(await h.api.fillTarget(target, entry), true);
    assert.equal(surface.attrs['aria-valuetext'], expected, value);
    assert.equal(entry.value, value);
  }
});

test('国聘荣誉奖励不猜混合等级、不从其他下拉中任选，也不把错误回显算成功', async () => {
  const grades = ['特等奖', '一等奖', '二等奖', '三等奖', '其他'];
  for (const [fieldId, value, labels] of [
    ['grade', '金奖、银奖', grades], ['grade', '一等奖或金奖', grades], ['grade', '金奖', ['其他']],
    ['grade', '银牌', [...grades, '优秀奖']], ['level', '金奖', grades], ['grade', '省级', ['省部级']]
  ]) {
    const { h, target, choices } = awardDropdown(fieldId, labels);
    await assert.rejects(h.api.fillTarget(target, { fieldType: 'text', value }), { code: 'OPTION_NOT_FOUND' });
    assert.ok(choices.every(o => !o.clicks));
  }
  const { h, target, surface, choices } = awardDropdown('grade', grades);
  choices.at(-1).onClick = () => { surface.attrs['aria-valuetext'] = '一等奖'; };
  await assert.rejects(h.api.fillTarget(target, { fieldType: 'text', value: '金奖' }), { code: 'CLICK_NOT_EFFECTIVE' });
});

test('国聘荣誉奖励等获奖等级列表展开，不提前输入奖牌原文过滤掉其他选项', async () => {
  const { h, target, surface, choices } = awardDropdown('grade', ['特等奖', '一等奖', '二等奖', '三等奖', '其他']);
  const panel = choices[0].parentElement;
  panel.visible = false;
  const input = new h.Input({ 'aria-autocomplete': 'list', 'aria-controls': 'owned' });
  surface.append(input);
  input.onEvent = event => { if (event.type === 'input') assert.fail('不能用奖牌称谓过滤列表'); };
  let elapsed = 0;
  h.setTick(ms => { elapsed += ms; if (elapsed >= 300) panel.visible = true; });
  assert.ok(await h.api.fillTarget(target, { fieldType: 'text', value: '银奖' }));
  assert.equal(surface.attrs['aria-valuetext'], '其他');
});

test('国聘荣誉奖励排除零尺寸列表中的朗读副本，仍拒绝可见的重复选项', async () => {
  for (const value of ['一等奖', '金奖', '重复']) {
    const labels = ['特等奖', '一等奖', '二等奖', '三等奖', '其他'];
    if (value === '重复') labels.push('一等奖');
    const { h, surface, target, choices } = awardDropdown('grade', labels);
    const panel = choices[0].parentElement;
    panel.className = 'ant-select-dropdown';
    delete panel.attrs.role;
    const hidden = new h.Element({ role: 'listbox' });
    hidden.visible = false;
    panel.append(hidden);
    h.nodes.set('owned', hidden);
    for (const label of labels.slice(0, 2)) {
      const copy = new h.Element({ role: 'option', 'aria-label': label });
      copy.textContent = 'id-' + label;
      hidden.append(copy);
    }
    for (const option of choices) {
      option.className = 'ant-select-item ant-select-item-option';
      delete option.attrs.role;
    }
    const fill = h.api.fillTarget(target, { fieldType: 'text', value: value === '重复' ? '一等奖' : value });
    if (value === '重复') await assert.rejects(fill, { code: 'OPTION_AMBIGUOUS' });
    else {
      assert.equal(await fill, true);
      assert.equal(surface.attrs['aria-valuetext'], value === '金奖' ? '其他' : value);
    }
    assert.ok(hidden.children.every(copy => !copy.clicks));
  }
});

// 与国聘家庭成员页一致，文案为「出生日期」，实际面板仅支持年和月。
function familyMonthFixture({ disabled = '', duplicate = '', wrong = false, stall = false } = {}) {
  const p = guopinPage();
  const section = p.section('家庭成员', '添加', ['关系', '姓名']);
  const record = section.open();
  const item = p.node(record.form, 'ant-form-item');
  p.node(item, 'ant-form-item-label ant-form-item-required', '出生日期');
  const input = new p.h.Input({ placeholder: '请选择出生日期' });
  input.readOnly = true;
  p.node(item, 'ant-picker').append(input);
  const panel = p.node(p.doc.body, 'ant-picker-panel-container');
  panel.visible = false;
  const clicks = [];
  function show(year, years = false) {
    panel.children = [];
    const view = p.node(panel, years ? 'ant-picker-year-panel' : 'ant-picker-month-panel');
    const button = (cls, fn) => {
      const node = p.node(view, cls, '', 'BUTTON');
      node.focus = () => { panel.visible = false; };
      node.onClick = () => { clicks.push(cls); fn(); };
    };
    if (!years) button('ant-picker-year-btn', () => show(Math.floor(year / 10) * 10, true));
    button('ant-picker-header-super-prev-btn', () => { if (!stall) show(year - (years ? 10 : 1), years); });
    button('ant-picker-header-super-next-btn', () => show(year + (years ? 10 : 1), years));
    const cell = (title, inView = true) => {
      const node = p.node(view, 'ant-picker-cell' + (inView ? ' ant-picker-cell-in-view' : ''), title, 'TD');
      node.attrs.title = title;
      node.disabled = disabled === title;
      node.onClick = () => {
        assert.ok(inView);
        clicks.push(title);
        if (years) show(Number(title));
        else { input.value = wrong ? '2001-08' : title; panel.visible = false; }
      };
    };
    if (years) cell(String(year - 1), false);
    for (let i = 0; i < (years ? 10 : 12); i++) {
      const title = years ? String(year + i) : year + '-' + String(i + 1).padStart(2, '0');
      cell(title);
      if (duplicate === title) cell(title);
    }
  }
  input.onClick = () => { panel.visible = true; show(2026); };
  input.onEvent = ({ type }) => { if (type === 'keydown') panel.visible = false; };
  return { p, section, record, input, clicks, panel };
}

test('国聘顺序填写家庭成员使用该成员出生年月，跨十年定位，保留本地日期的日', async () => {
  const { p, input, clicks, panel } = familyMonthFixture();
  const profile = { basicInfo: { birthday: '2000-03-04' },
    familyMember: [{ name: '亲属甲', relationship: '父亲', birthday: '1979-02-21' }] };
  const status = await p.start(profile, record => {
    assert.equal(input.value, '1979-02');
    assert.equal(panel.visible, false);
    assert.deepEqual(record.inputs.map(node => node.value), ['父亲', '亲属甲']);
    record.close();
  });
  assert.equal(status.filled, 3, status.failedFields.join());
  assert.equal(status.failedCount, 0);
  assert.equal(clicks.filter(v => v === 'ant-picker-header-super-prev-btn').length, 5);
  assert.deepEqual(clicks.slice(-2), ['1979', '1979-02']);
  assert.equal(profile.familyMember[0].birthday, '1979-02-21');
});

test('国聘半自动指定第二位家庭成员，选择该条出生月份并保持本人生日按日处理', async () => {
  const { p, input, section, record } = familyMonthFixture();
  const profile = { basicInfo: { birthday: '2001-12-03' },
    familyMember: [{ name: '亲属甲', birthday: '1988-02-19' }, { name: '亲属乙', birthday: '1991-06-30' }] };
  const selected = p.h.api.selectSection(section.heading);
  await p.h.api.startSection(profile, { selectionId: selected.id, sectionId: 'familyMember', recordIndex: 1, delay: 0 });
  await p.h.finish();
  assert.equal(p.h.api.runtime.operation.guopinSectionEditor, record.editor);
  assert.equal(input.value, '1991-06');
  assert.equal(record.inputs[1].value, '亲属乙');
  assert.equal(p.h.api.publicStatus().failedCount, 0);
  assert.equal(p.h.api.dateGranularity(p.h.target(input)), 'month');
  section.heading.textContent = '基本信息';
  assert.equal(p.h.api.dateGranularity(p.h.target(input)), 'day');
});

test('国聘半自动填写期间家庭成员编辑区被换掉，旧任务不写入新表单', async () => {
  const { p, section, record } = familyMonthFixture();
  const selected = p.h.api.selectSection(section.heading);
  const profile = { familyMember: [{ name: '亲属甲', relationship: '父亲', birthday: '1979-02-21' }] };
  await p.h.api.startSection(profile, { selectionId: selected.id, sectionId: 'familyMember', recordIndex: 0, delay: 100 });
  record.close();
  const next = section.open();
  for (let i = 0; i < 1000 && p.h.api.runtime.status === 'running'; i++) await Promise.resolve();
  const status = p.h.api.publicStatus();
  assert.equal(status.status, 'stopped');
  assert.match(status.failedFields.join(), /关闭|切换|变化/);
  assert.deepEqual(next.inputs.map(el => el.value), ['', '']);
  assert.equal(next.save.clicks + next.cancel.clicks, 0);
});

test('国聘家庭出生年月拒绝禁用或重复年月、面板停滞、错误回显与非法生日', async () => {
  for (const options of [{ disabled: '1979' }, { duplicate: '1979' }, { disabled: '1979-02' },
    { duplicate: '1979-02' }, { stall: true }, { wrong: true }, { invalid: true }]) {
    const { p, input, clicks } = familyMonthFixture(options);
    const value = options.invalid ? '1979-02-31' : '1979-02-21';
    await assert.rejects(p.h.api.fillTarget(p.h.target(input), { value, fieldType: 'date' }));
    if (!options.wrong) assert.ok(!clicks.includes('1979-02'));
    if (options.invalid) assert.equal(input.clicks, 0);
    if (options.stall) assert.equal(clicks.filter(v => v.includes('prev')).length, 1);
  }
});

function guopinMonths({ sameEnd = false, stall = false, existing = '', disabled = false, delayed = false } = {}) {
  const p = guopinPage();
  const section = p.section('教育经历', '添加', ['学校名称', '专业名称']);
  const record = section.open();
  const area = p.node(record.form, 'ant-form-item');
  p.node(area, 'ant-form-item-label', '就读年月');
  const picker = p.node(area, 'ant-picker ant-picker-range');
  const [start, end] = ['开始时间', '结束时间'].map(placeholder => {
    const el = new p.h.Input({ placeholder });
    p.node(picker, 'ant-picker-input').append(el);
    return el;
  });
  start.value = existing;
  const chosen = [];
  const panel = p.node(p.doc.body, 'ant-picker-panel-container');
  const table = p.node(panel, 'ant-picker-month-panel');
  panel.visible = false;
  start.onClick = () => {
    panel.visible = true; start.parentElement.className = 'ant-picker-input ant-picker-input-active';
  };
  function displayYears(firstYear) {
    table.children = [];
    for (const year of [firstYear, firstYear + 1]) {
      for (const m of ['01', '09', '12']) {
        const cell = p.node(table, 'ant-picker-cell ant-picker-cell-in-view', m + '月', 'TD');
        cell.attrs.title = year + '-' + m;
        cell.disabled = disabled && chosen.length === 0;
        cell.onClick = () => {
          chosen.push(cell.attrs.title);
          if (chosen.length === 1) {
            if (delayed) {
              let elapsed = 0;
              p.h.setTick(ms => { if ((elapsed += ms) > 150) start.value = chosen[0]; });
            } else start.value = chosen[0];
            if (!stall) {
              start.parentElement.className = 'ant-picker-input';
              end.parentElement.className = 'ant-picker-input ant-picker-input-active';
            }
          } else {
            end.value = sameEnd ? start.value : chosen[1]; panel.visible = false;
          }
        };
      }
    }
    p.node(table, 'ant-picker-header-super-prev-btn', '', 'BUTTON').onClick = () => displayYears(firstYear - 1);
    p.node(table, 'ant-picker-header-super-next-btn', '', 'BUTTON').onClick = () => displayYears(firstYear + 1);
  }
  displayYears(2026);
  const run = async (until = '2027-01-18') => {
    const { h } = p;
    const profile = { education: [{ schoolName: '学校甲', major: '专业甲',
      dateRange: { startDate: '2022-09-01', endDate: until } }] };
    const selected = h.api.selectSection(section.heading);
    await h.api.startSection(profile, { sectionId: 'education', selectionId: selected.id, recordIndex: 0, delay: 0 });
    await h.finish();
    return h.api.publicStatus();
  };
  return { run, p, record, chosen, start, end };
}

test('国聘待保存提醒把两个月份归为一个网页问题，缺一端仍待补，两端填好后可定位核对', async () => {
  const { p, record, start, end } = guopinMonths({ existing: '2022-09' });
  record.inputs[0].value = '学校甲';
  start.closest('.ant-form-item').querySelector('.ant-form-item-label').className += ' ant-form-item-required';
  const status = await p.start({ education: [{ schoolName: '学校甲' }] }, (r, h) => {
    h.api.runtime.failedFields.push('开始时间：未确认', '结束时间：未确认');
    const flow = () => h.api.publicStatus().dialogRun;
    assert.deepEqual(Array.from(flow().requiredBlanks), ['就读年月']);
    assert.deepEqual(Array.from(flow().reviewLabels), []);
    end.value = '2026-06';
    assert.deepEqual(Array.from(flow().requiredBlanks), []);
    assert.deepEqual(Array.from(flow().reviewLabels), ['就读年月']);
    assert.equal(h.context.OfferAutofillRuntime.locateGuopinItem('就读年月'), true);
    r.close();
  });
  assert.equal(status.status, 'completed', status.failedFields.join());
});

test('国聘教育范围只打开一次，按两端实际年月和活动输入框选择，并一起复核', async () => {
  for (const end of ['2027-01-18', '2022-12-31']) {
    const calendar = guopinMonths({ delayed: end === '2027-01-18' });
    const status = await calendar.run(end);
    assert.deepEqual(calendar.chosen, ['2022-09', end.slice(0, 7)], JSON.stringify(status.failedFields));
    assert.equal(calendar.start.clicks, 1);
    assert.equal(calendar.end.clicks, 0);
    assert.equal(status.filled, 4);
    assert.equal(status.failedCount, 0);
  }
});
test('国聘起止框错误回显相同月份时两端都不能计成功，不重复写入', async () => {
  const calendar = guopinMonths({ sameEnd: true });
  const status = await calendar.run();
  assert.deepEqual(calendar.chosen, ['2022-09', '2027-01']);
  assert.equal(status.filled, 2);
  assert.equal(status.failedCount, 2);
});
test('国聘工作和项目的两个独立月份框分别点击和回读，不点击翻年按钮取得焦点', async () => {
  for (const [title, label, source] of [['项目经历', '起止时间', 'project'], ['工作/实习经历', '在职时间', 'internship']]) {
    const p = guopinPage();
    const rec = p.section(title, '添加', []).open();
    const item = p.node(rec.form, 'ant-form-item');
    p.node(item, 'ant-form-item-label', label);
    const fields = ['开始时间', '结束时间'].map((placeholder, i) => {
      const input = new p.h.Input({ placeholder });
      p.node(item, 'ant-picker').append(input);
      const panel = p.node(p.doc.body, 'ant-picker-panel-container');
      const table = p.node(panel, 'ant-picker-month-panel');
      const previous = p.node(table, 'ant-picker-header-super-prev-btn', '', 'BUTTON');
      previous.focus = () => { panel.visible = false; };
      const month = p.node(table, 'ant-picker-cell ant-picker-cell-in-view', '', 'TD');
      month.attrs.title = '2026-01';
      previous.onClick = () => { month.attrs.title = i ? '2025-08' : '2025-02'; };
      panel.visible = false;
      input.onClick = () => { panel.visible = true; };
      month.onClick = () => { input.value = month.attrs.title; panel.visible = false; };
      return input;
    });
    const status = await p.start({ [source]: [{ dateRange: { startDate: '2025-02-03', endDate: '2025-08-31' } }] });
    assert.equal(status.filled, 2, JSON.stringify(status.failedFields));
    assert.deepEqual(fields.map(i => i.value), ['2025-02', '2025-08']);
    assert.deepEqual(fields.map(i => i.clicks), [1, 1]);
  }
});
test('国聘范围未切换到结束端、禁用日期、反向或残缺起止都不能盲点第二格', async () => {
  for (const [options, end, clicks] of [[{ stall: true }, undefined, 1], [{ disabled: true }, undefined, 0],
    [{}, '2021-09-20', 0], [{}, '', 0], [{ existing: '2019-01' }, undefined, 0]]) {
    const calendar = guopinMonths(options);
    await calendar.run(end);
    assert.equal(calendar.chosen.length, clicks);
    if (options.existing) assert.equal(calendar.start.value, options.existing);
  }
});
test('国聘只在对应分区使用学校、教育形式与项目介绍，不填学历证书编号和所在单位', () => {
  const p = guopinPage();
  const ed = p.section('教育经历', '添加', ['学校名称（此处仅填写完整学校名称，方便用人单位搜索）', '学历', '统招', '全日制', '学历证书编号', '学位细分']);
  const rec = ed.open();
  const profile = { education: [{ schoolName: '学校甲', educationLevel: '初中', educationForm: '统招非全日制' }] };
  const analysis = p.h.api.analyze(profile, { dialogBinding: { dialog: rec.editor, sectionId: 'education', recordIndex: 0 } });
  assert.deepEqual(Array.from(analysis.matches, m => m.entry.value), ['学校甲', '初中及以下', '统招', '非全日制']);
  assert.equal(analysis.targets.at(-1).metadata.systemFieldUnsupported, true);
  assert.equal(analysis.targets.at(-2).metadata.systemFieldUnsupported, true);
  rec.close();
  const pj = p.section('项目经历', '添加', ['项目名称', '项目介绍', '项目职责', '所在单位', '团队规模']).open();
  const a = p.h.api.analyze({ project: [{ projectName: '甲项目', details: '甲介绍', responsibilities: '甲职责' }], internship: [{ companyName: '不应跨区' }] },
    { aiMappings: [{ targetIndex: 3, entryKey: 'internship.0.companyName', confidence: 1 }] });
  assert.deepEqual(Array.from(a.matches, m => m.entry.value), ['甲项目', '甲介绍', '甲职责']);
  assert.equal(pj.inputs.at(-1).value, '');
});

// 大易分区页的可见结构。企业、选项和虚构资料均由夹具提供，不请求招聘网站。
function hotjobPage() {
  const h = sectionHarness();
  h.context.location.href = 'https://example.hotjob.cn/pb/resumeOperation.html';
  const doc = h.context.document;
  doc.querySelector = selector => doc.body.querySelector(selector);
  const matches = h.Input.prototype.matches;
  h.Input.prototype.matches = function(selector) {
    return selector.split(',').some(s => s === 'input[type="' + this.type + '"]') || matches.call(this, selector);
  };
  function node(parent, cls, text = '', tag = 'DIV', attrs = {}) {
    const el = new h.Element({ ...attrs, class: cls });
    el.textContent = text; el.tagName = tag; parent.append(el); return el;
  }
  const root = node(node(doc.body, 'resume-operation-wrap'), 'ant-form', '', 'FORM');
  const controls = [];
  function position(el) {
    controls.push(el);
    el.getBoundingClientRect = () => ({ top: 40 * controls.indexOf(el), left: 100, width: el.visible ? 160 : 0, height: 28 });
    return el;
  }
  function section(title, remark = '') {
    const block = node(root, 'form-cell');
    const header = node(block, 'tit-wrap');
    const heading = node(header, 'tit', title);
    node(header, 'tit-remark', remark);
    const body = node(block, 'form-cell-right');
    const record = () => node(body, 'form-cell-inner');
    const add = () => node(node(body, 'add-more'), 'add-more-btn', '添加新的' + title.replace(/必填$/, ''));
    return { block, heading, body, record, add };
  }
  function field(parent, label) {
    const item = node(parent, 'ant-row ant-form-item');
    node(item, 'ant-form-item-label', label);
    return node(node(item, 'ant-form-item-control'), 'ant-form-item-children');
  }
  function input(parent, label, attrs = {}) {
    const el = new h.Input(attrs); field(parent, label).append(el); return position(el);
  }
  let count = 0;
  function select(parent, options = []) {
    const id = 'choices-' + ++count;
    const surface = position(node(parent, 'ant-select ant-select-enabled'));
    const trigger = node(surface, 'ant-select-selection', '', 'DIV', { role: 'combobox', 'aria-controls': id });
    const rendered = node(trigger, 'ant-select-selection__rendered');
    const selected = node(rendered, 'ant-select-selection-selected-value');
    const search = new h.Input({ class: 'ant-select-search__field' });
    search.visible = false; rendered.append(search);
    const menu = node(doc.body, 'ant-select-dropdown'); menu.visible = false;
    const list = node(menu, 'ant-select-dropdown-menu', '', 'UL', { role: 'listbox' });
    h.nodes.set(id, list);
    trigger.onClick = () => { menu.visible = true; };
    const add = label => {
      const option = node(list, 'ant-select-dropdown-menu-item', label, 'LI', { role: 'option' });
      option.onClick = () => { selected.textContent = label; menu.visible = false; search.value = ''; };
      return option;
    };
    options.forEach(add);
    return { surface, trigger, selected, search, menu, add };
  }
  function pair(record, label, first, second) {
    const wrap = node(field(record, label), 'cascader-plugins-wrap');
    return [select(wrap, first), select(wrap, second)];
  }
  return { h, doc, root, node, section, input, field, select, pair, position };
}

test('大易只识别 hotjob.cn 及子域中的简历表单，排除登录、职位搜索和仿冒后缀', () => {
  const { h, doc, section, input } = hotjobPage();
  const systems = h.context.OfferRecruitmentSystems;
  for (const host of ['hotjob.cn', 'wecruit.hotjob.cn', 'other.hotjob.cn']) {
    assert.equal(systems.hostSystem('https://' + host + '/').id, 'hotjob');
  }
  for (const host of ['fakehotjob.cn', 'hotjob.cn.example.test', 'example.test/?next=hotjob.cn']) {
    assert.equal(systems.hostSystem('https://' + host), null);
  }
  assert.equal(systems.hostSystem('https://xyz.51job.com/').id, '51job');
  input(doc.body, '手机号'); input(doc.body, '姓名');
  assert.equal(h.api.collectTargets().length, 0);
  const basic = section('个人基本信息必填').record();
  input(basic, '手机*'); input(basic, '验证码', { placeholder: '短信验证码' });
  const analysis = h.api.analyze({ basicInfo: { phone: samplePhone } });
  assert.equal(analysis.targets.length, 1);
  assert.equal(analysis.tasks[0].target.metadata.systemField, 'basicInfo.phone');
  assert.match(h.api.publicStatus().recruitmentSystems.join(''), /大易/);
});

test('大易按 form-cell-inner 分开本人和两位家庭成员，保留已有值，禁用错误 AI 映射', () => {
  const { h, section, input } = hotjobPage();
  const basic = section('个人基本信息必填').record();
  for (const label of ['姓名*', '出生日期*', '紧急联系人*', '紧急联系号码*', '邮编*', '出生地*', '户籍地址*', '户籍类型*', '国籍*']) input(basic, label);
  const family = section('家庭成员必填', '请完整填写家庭成员姓名和工作单位');
  for (let n = 0; n < 2; n++) {
    const record = family.record();
    for (const label of ['姓名*', '出生日期*', '与您的关系*', '职务*', '政治面貌*', '国籍*']) {
      const el = input(record, label);
      if (!n && label === '姓名*') el.value = '成员乙';
    }
  }
  for (const title of ['亲属关系声明必填', '国籍声明必填', '个人信息使用声明必填', '开放性问题必填', '诚信承诺书必填']) {
    input(section(title).record(), '姓名');
  }
  const profile = {
    basicInfo: { name: '本人', birthday: '2000-01-01', emergencyContact: '联系人', emergencyPhone: samplePhone,
      postalCode: '123456', householdType: '城镇', mailingAddress: '测试路', nativePlace: '甲省乙市', politicalStatus: '群众' },
    familyMember: [{ name: '成员甲', birthday: '1970-10-01', relationship: '父亲', position: '经理' },
      { name: '成员乙', birthday: '1973-02-05', relationship: '母亲', politicalStatus: '共青团员' }]
  };
  const a = h.api.analyze(profile, { aiMappings: Array.from({ length: 26 }, (_, targetIndex) =>
    ({ targetIndex, entryKey: 'basicInfo.0.name', confidence: 1 })) });
  assert.deepEqual(Array.from(a.tasks, m => m.entry.value), ['本人', '2000-01-01', '联系人', samplePhone, '123456',
    '1973-02-05', '母亲', '共青团员', '成员甲', '1970-10-01', '父亲', '经理']);
  assert.equal(a.summary.skippedExisting, 1);
  assert.equal(a.structure[0].records.length, 2);
  assert.equal(a.summary.aiMatched, 0);
  assert.equal(h.api.selectSection(family.heading).controls, 12);
});

test('大易无 name 的性别单选按题合并，声明单选不选，已有选择不覆盖', async () => {
  const { h, section, field, node } = hotjobPage();
  const group = (record, label) => {
    const wrap = node(field(record, label), 'ant-radio-group');
    return ['男', '女'].map(name => {
      const el = new h.Input({ type: 'radio' });
      const surface = node(wrap, 'ant-radio-wrapper', name, 'LABEL');
      surface.append(el); surface.onClick = () => { el.checked = true; };
      return el;
    });
  };
  const basic = group(section('个人基本信息').record(), '性别*');
  const other = group(section('个人信息使用声明').record(), '性别*');
  const profile = { basicInfo: { gender: '女' } };
  const a = h.api.analyze(profile);
  assert.equal(a.targets.length, 2);
  assert.equal(a.tasks.length, 1);
  assert.equal(a.tasks[0].target.elements.length, 2);
  await h.api.fillTarget(a.tasks[0].target, a.tasks[0].entry);
  assert.ok(basic[1].checked && !basic[0].checked && !other.some(r => r.checked));
  assert.equal(h.api.analyze(profile).tasks.length, 0);
});

test('大易按学历唯一复用本科和最高学历，分区要求本科起填时排除高中，汇总题不抵扣经历新增', async () => {
  const { h, section, input, field, select, pair } = hotjobPage();
  const basic = section('个人基本信息必填').record();
  select(field(basic, '最高学历*'));
  select(field(basic, '最高学历学习形式*'));
  input(basic, '最高学历毕业学校*?', { placeholder: '请选择最高学历毕业学校' });
  input(basic, '最高学历毕业学院*');
  pair(basic, '最高学历专业*?');
  input(basic, '最高学历毕业时间*?');
  input(basic, '本科毕业院校*');
  input(basic, '本科毕业时间*');
  input(basic, '最高学历毕业院校类别*?');
  const education = section('教育背景必填', '从大学本科开始填写至最高学历');
  const addRow = () => {
    const row = education.record();
    for (const label of ['开始时间*', '结束时间*', '就读学校*', '学历*', '学位*', '专业名称*', '学习形式*']) input(row, label);
  };
  addRow();
  const button = education.add(); button.onClick = addRow;
  const profile = { education: [
    { educationLevel: '硕士', schoolName: '研究生学校', collegeName: '甲学院', majorCategory: '工学', major: '机械工程',
      dateRange: { startDate: '2024-09-01', endDate: '2027-06-30' } },
    { educationLevel: '高中', schoolName: '高中学校', dateRange: { startDate: '2017-09-01' } },
    { educationLevel: '本科', schoolName: '本科学校', dateRange: { startDate: '2020-09-01', endDate: '2024-06-30' } }
  ] };
  const a = await h.api.ensureRepeatableTargets(profile);
  assert.equal(button.clicks, 1);
  assert.deepEqual(Array.from(a.tasks, m => m.entry.value), ['硕士', '全日制', '研究生学校', '甲学院', '工学', '机械工程',
    '2027-06-30', '本科学校', '2024-06-30', '2020-09-01', '2024-06-30', '本科学校', '本科', '全日制',
    '2024-09-01', '2027-06-30', '研究生学校', '硕士', '机械工程', '全日制']);
  assert.equal(new Set(a.tasks.map(m => m.entry.key)).size, a.tasks.length);
  assert.equal(a.tasks[2].sourceKey, 'education.2.schoolName');
  assert.equal(a.tasks[2].target.metadata.hotjob.school, true);
  assert.equal(a.tasks[5].entry.parentChoice, '工学');
  assert.equal(a.structure[0].records.length, 2);
});

test('大易同级多条或缺少学历不按顺序猜概况，同一段本科可复用三次', () => {
  const { h, section, input } = hotjobPage();
  const basic = section('个人基本信息').record();
  input(basic, '最高学历毕业学校*?'); input(basic, '本科毕业院校*');
  input(section('教育背景').record(), '就读学校*');
  const bachelor = { schoolName: '示例大学', educationLevel: '本科' };
  assert.equal(h.api.analyze({ education: [bachelor] }).tasks.length, 3);
  for (const b of [{ ...bachelor, schoolName: '另一所大学' }, { schoolName: '缺失学历' }]) {
    const a = h.api.analyze({ education: [bachelor, b] });
    assert.ok(a.tasks.every(m => !m.target.metadata.hotjob.summary));
  }
});

test('大易不把实习写成全职工作，不越过空分区或点击其他区的新增按钮', async () => {
  const { h, section, input } = hotjobPage();
  const work = section('全职工作经历', '不含兼职和实习经历');
  input(work.record(), '公司名称'); const wrong = work.add();
  const intern = section('实习经历');
  const add = intern.add(); add.onClick = () => { input(intern.record(), '实习单位'); };
  assert.throws(() => h.api.selectSection(intern.heading), /没有可读取/);
  const a = await h.api.ensureRepeatableTargets({ internship: [{ companyName: '测试单位' }] });
  assert.equal(wrong.clicks, 0);
  assert.equal(add.clicks, 1);
  assert.equal(a.matches.length, 1);
  assert.equal(a.matches[0].target.recordContainer.closest('.form-cell'), intern.block);
  const duplicate = intern.add();
  assert.equal(h.api.findRepeatableAddControl({ id: 'internship' }), null);
  assert.equal(duplicate.clicks, 0);
});

test('大易并排地区只在对应上级回显后选择第二项，不借用相邻的出生地或笔试地点', async () => {
  const { h, section, pair, field, select } = hotjobPage();
  const basic = section('个人基本信息').record();
  const [province, city] = pair(basic, '目前所在地*', ['江苏省'], ['南京市']);
  pair(basic, '出生地*'); select(field(basic, '线下参加笔试地点*?'));
  pair(basic, '籍贯*'); pair(basic, '户口所在地*'); pair(basic, '高考生源地*');
  const education = section('教育背景').record();
  pair(education, '城市*');
  const profile = { basicInfo: { currentCity: '江苏省南京市', nativePlace: '北京市海淀区', homeCity: '河北省石家庄市',
    collegeEntrancePlace: '浙江省杭州市', schoolCity: '无关学校' }, education: [{ schoolCity: '广东省广州市' }] };
  const a = h.api.analyze(profile);
  assert.deepEqual(Array.from(a.tasks, m => m.entry.value), ['江苏省', '南京市', '北京市', '海淀区', '河北省', '石家庄市',
    '浙江省', '杭州市', '广东省', '广州市']);
  const [first, second] = a.tasks;
  province.selected.textContent = '福建省';
  await assert.rejects(h.api.fillTarget(second.target, second.entry), /上级选项/);
  assert.equal(city.trigger.clicks, 0);
  province.selected.textContent = '';
  for (const task of [first, second]) assert.equal(await h.api.fillTarget(task.target, task.entry), true);
  assert.equal(city.selected.textContent, '南京市');
  assert.equal(h.api.analyze(profile).tasks.length, 8);
});

test('大易等级与成绩成对核对，选项名称只在相应平台转换，不推断分段排名或户籍性质', async () => {
  const { h, section, field, select, input } = hotjobPage();
  const row = section('英语水平与技能爱好必填').record();
  const level = select(field(row, '英语考试类型*?'), ['大学英语六级（CET6）', '雅思（IELTS）']);
  const score = input(row, '英语考试成绩*');
  input(row, '其他外语等级或分数'); input(row, '特长爱好');
  const profile = { englishAbility: { level: 'CET-6（六级）', score: '520' }, basicInfo: { hobbies: '绘画' } };
  const a = h.api.analyze(profile);
  assert.deepEqual(Array.from(a.tasks, m => m.entry.value), ['大学英语六级（CET6）', '520', '绘画']);
  level.selected.textContent = '雅思（IELTS）';
  await assert.rejects(h.api.fillTarget(a.tasks[1].target, a.tasks[1].entry), /英语考试类型/);
  assert.equal(score.value, '');
  level.selected.textContent = '';
  for (const task of a.tasks) await h.api.fillTarget(task.target, task.entry);
  assert.equal(score.value, '520');
  assert.equal(profile.englishAbility.level, 'CET-6（六级）');
});

function hotjobSchool(names, { active = true, echo = '示例大学', instant = false } = {}) {
  const p = hotjobPage();
  const { h, doc, node, input, section } = p;
  const row = section('教育背景必填').record();
  const display = input(row, '就读学校*', { placeholder: '请选择就读学校' });
  const panel = node(doc.body, 'ant-modal-wrap school-wrap', '', 'DIV', { role: 'dialog' });
  const modal = node(panel, 'ant-modal');
  const form = node(modal, 'school-form');
  node(form, 'tit', '请选择学校：');
  const search = new h.Input({ placeholder: '请输入学校名称' });
  node(form, 'search-bar').append(search);
  const list = node(form, 'school-list');
  const footer = node(modal, 'ant-modal-footer');
  const cancel = node(footer, 'ant-btn', '取 消', 'BUTTON');
  const choose = node(footer, 'ant-btn ant-btn-primary', '选 择', 'BUTTON');
  const submit = node(doc.body, 'ant-btn ant-btn-primary', '提交', 'BUTTON');
  panel.visible = false;
  display.onClick = () => { panel.visible = true; };
  cancel.onClick = () => { panel.visible = false; };
  choose.onClick = () => { display.value = echo; panel.visible = false; };
  const items = [];
  search.onEvent = ev => {
    if (ev.type !== 'input') return;
    for (const name of names) {
      const item = node(list, 'school-item', name, 'SPAN');
      items.push(item);
      item.onClick = () => {
        if (active) item.className = 'school-item active';
        if (instant) { display.value = echo; panel.visible = false; }
      };
    }
  };
  const profile = { education: [{ schoolName: '示例大学', educationLevel: '本科' }] };
  const a = h.api.analyze(profile);
  assert.equal(a.tasks.length, 1);
  const task = a.tasks[0];
  const fill = operation => h.api.fillTarget(task.target, task.entry, operation);
  return { ...p, profile, display, panel, search, items, cancel, choose, submit, fill };
}

test('大易学校搜索只选择唯一完整校名，核验弹层关闭和原输入框回显，重扫后下一项照常执行', async () => {
  const p = hotjobSchool(['示例大学城分校', '示例大学']);
  const after = p.input(p.section('家庭成员').record(), '姓名*');
  const engine = p.h.context.OfferAutofillRuntime;
  await engine.start({ ...p.profile, familyMember: [{ name: '成员一' }] }, { delay: 0 });
  await p.h.finish();
  assert.equal(p.search.value, '示例大学');
  assert.deepEqual(p.items.map(i => i.clicks), [0, 1]);
  assert.equal(p.choose.clicks, 1);
  assert.equal(p.submit.clicks + p.cancel.clicks, 0);
  assert.equal(p.display.value, '示例大学');
  assert.deepEqual(p.display.events.filter(type => type === 'input'), []);
  assert.equal(after.value, '成员一');
  assert.equal(engine.publicStatus().filled, 2);
  const instant = hotjobSchool(['示例大学'], { instant: true });
  assert.equal(await instant.fill(), true);
  assert.equal(instant.choose.clicks, 0);
});

test('大易学校同名、仅前缀、选中态不明或回显错误均不能记成功，不操作其他按钮', async () => {
  for (const [names, options, code] of [
    [['示例大学', '示例大学'], {}, 'OPTION_AMBIGUOUS'],
    [['示例大学分校'], {}, 'OPTION_NOT_FOUND'],
    [['示例大学'], { active: false }, 'VERIFY_FAILED'],
    [['示例大学'], { echo: '示例大学分校' }, 'VERIFY_FAILED']
  ]) {
    const p = hotjobSchool(names, options);
    await assert.rejects(p.fill(), error => error.code === code);
    assert.equal(p.panel.visible, false);
    assert.equal(p.submit.clicks, 0);
    assert.equal(p.choose.clicks, options.echo ? 1 : 0);
    if (!options.echo) { assert.equal(p.display.value, ''); assert.equal(p.cancel.clicks, 1); }
  }
});

test('大易不接管已有学校弹窗，搜索时停止后不再写入、选择或关闭', async () => {
  const p = hotjobSchool(['示例大学']);
  p.panel.visible = true;
  await assert.rejects(p.fill(), e => e.code === 'CHOICE_PANEL_OPEN');
  assert.equal(p.display.clicks + p.cancel.clicks, 0);
  assert.equal(p.search.value, '');
  p.panel.visible = false;
  const controller = new AbortController();
  p.h.setTick(() => { if (p.search.value) controller.abort(); });
  await assert.rejects(p.fill({ controller, automatic: true }), e => e.name === 'AbortError');
  assert.equal(p.cancel.clicks + p.choose.clicks + p.items[0].clicks, 0);
  assert.equal(p.display.value, '');
});

test('大易联动专业按同一记录的学科选择，已有最高学历不一致时不跨记录填写', async () => {
  const { h, section, field, select, pair, input } = hotjobPage();
  const basic = section('个人基本信息必填').record();
  const level = select(field(basic, '最高学历*'));
  level.selected.textContent = '本科';
  const college = input(basic, '最高学历毕业学院*');
  const [category, major] = pair(basic, '最高学历专业*?', ['工学'], ['材料工程']);
  const profile = { education: [{ educationLevel: '硕士', major: '材料工程', majorCategory: '工学', collegeName: '示例学院' }] };
  const a = h.api.analyze(profile);
  assert.equal(a.tasks.length, 3);
  const fill = index => h.api.fillTarget(a.tasks[index].target, a.tasks[index].entry);
  await assert.rejects(fill(0), /最高学历/);
  assert.equal(college.value, '');
  level.selected.textContent = '硕士研究生';
  category.selected.textContent = '理学';
  await assert.rejects(fill(2), /上级选项/);
  assert.equal(major.trigger.clicks, 0);
  category.selected.textContent = '';
  for (const i of [0, 1, 2]) await fill(i);
  assert.equal(college.value, '示例学院');
  assert.equal(major.selected.textContent, '材料工程');
});

test('大易最高学历专业可在两栏间首次获得草稿编号，按同一条教育的类别核对完整选项并继续', async () => {
  const { h, section, select, field, pair, input, node } = hotjobPage();
  const page = h.context.location;
  page.href += '?tid=demo&pid=job&lang=zh';
  const basic = section('个人基本信息').record();
  select(field(basic, '最高学历')).selected.textContent = '硕士研究生';
  const [parent, child] = pair(basic, '最高学历专业*?', ['工学'],
    ['乙学科-材料工程', '甲学科-材料工程技术', '甲学科-材料工程', '甲学科-其他']);
  const required = node(parent.surface.closest('.ant-form-item'), 'ant-form-explain', '请选择最高学历专业');
  const after = input(basic, '通信地址');
  h.setTick(() => {
    if (parent.selected.textContent) page.href = page.href.split('?')[0] + '?pid=job&lang=zh&tid=demo&resumeId=first';
    if (child.selected.textContent) required.visible = false;
  });
  await h.context.OfferAutofillRuntime.start({ basicInfo: { mailingAddress: '测试通信地址' }, education: [
    { educationLevel: '本科', majorCategory: '工学', majorSubcategory: '乙学科', major: '材料工程' },
    { educationLevel: '硕士', majorCategory: '工学', majorSubcategory: '甲学科', major: '材料工程' }
  ] }, { delay: 0 });
  await h.finish();
  assert.equal(parent.selected.textContent, '工学');
  assert.equal(child.selected.textContent, '甲学科-材料工程');
  assert.equal(after.value, '测试通信地址');
  assert.equal(h.api.publicStatus().failedCount, 0);
  assert.equal(h.api.publicStatus().filled, 3);
});

test('大易首次补编号只限同一岗位同一表单，之后换简历、移除编号或改变其他参数仍停止', async () => {
  const { h, section, input } = hotjobPage();
  const basic = section('个人基本信息');
  input(basic.record(), '姓名');
  const guard = h.context.OfferRecruitmentSystems.hotjob.draftGuard;
  const base = h.context.location.href + '?tid=demo&pid=job&lang=zh';
  const draft = base + '&resumeId=first';
  for (const initial of [base, base + '&resumeId=', draft]) {
    const same = guard(initial, node => node.visible);
    assert.ok(same(draft));
    assert.ok(same(draft));
    for (const changed of [base, draft.replace('first', 'second'), draft + '&resumeId=second', draft + '&other=1',
      draft.replace('pid=job', 'pid=other'), draft.replace('tid=demo', 'tid=new'), draft.replace('lang=zh', 'lang=en'),
      draft.replace('example.', 'another.'), draft.replace('/pb/', '/other/pb/'), draft + '#/other']) {
      assert.equal(same(changed), false);
    }
  }
  for (const other of [base.replace('hotjob.cn', 'example.test'), base.replace('pid=', 'other='),
    base.replace('resumeOperation.html', 'other.html'), base + '&pid=other']) assert.equal(guard(other, () => true), null);
  const rebuilt = guard(base, node => node.visible);
  basic.block.visible = false;
  input(section('个人基本信息').record(), '姓名');
  assert.equal(rebuilt(draft), false);
});

test('大易控件内确认的草稿编号在下一项继续生效，真正切换时停止且不误报字段失败', async () => {
  const { h, section, input } = hotjobPage();
  const basic = section('个人基本信息').record();
  const name = input(basic, '姓名');
  const phone = input(basic, '手机');
  const after = input(basic, '通信地址');
  const page = h.context.location;
  const base = page.href + '?pid=job';
  page.href = base;
  h.setTick(() => {
    if (name.value) page.href = base + '&resumeId=' + (phone.value ? 'second' : 'first');
  });
  await h.context.OfferAutofillRuntime.start({ basicInfo: { name: '甲', phone: samplePhone, mailingAddress: '不能写入' } }, { delay: 0 });
  for (let i = 0; i < 1800 && h.api.runtime.status === 'running'; i++) await Promise.resolve();
  const status = h.api.publicStatus();
  assert.equal(status.status, 'stopped');
  assert.equal(status.filled, 1);
  assert.equal(status.failedCount, 1);
  assert.match(status.failedFields[0], /页面已切换/);
  assert.equal(status.fields.some(field => field.status === 'failed'), false);
  assert.equal(after.value, '');
});

test('大易半自动所选分区和任务同时接受首次草稿编号，换岗后原分区失效', async () => {
  const { h, section, input } = hotjobPage();
  const basic = section('个人基本信息');
  const record = basic.record();
  const name = input(record, '姓名');
  const phone = input(record, '手机');
  const page = h.context.location;
  const base = page.href + '?pid=job';
  page.href = base;
  const scope = h.api.selectSection(basic.heading);
  h.setTick(() => { if (name.value) page.href = base + '&resumeId=first'; });
  await h.api.startSection({ basicInfo: { name: '甲', phone: samplePhone } },
    { selectionId: scope.id, sectionId: 'basicInfo', delay: 0 });
  await h.finish();
  assert.equal(phone.value, samplePhone);
  page.href = base.replace('pid=job', 'pid=other') + '&resumeId=first';
  assert.throws(() => h.api.validateSectionScope(h.api.runtime.options.sectionScope), /分区已变化/);
});

test('大易第二栏允许唯一完整专业名，重名、类别冲突、前缀和其他均不猜选', async () => {
  for (const [choices, group, error] of [
    [['甲-材料工程', '乙-材料工程技术'], '', ''],
    [['甲-材料工程', '乙-材料工程'], '', 'OPTION_AMBIGUOUS'],
    [['甲-材料工程', '甲-材料工程'], '甲', 'OPTION_AMBIGUOUS'],
    [['甲-材料工程'], '乙', 'OPTION_NOT_FOUND'],
    [['甲-材料工程技术', '甲-其他'], '甲', 'OPTION_NOT_FOUND']
  ]) {
    const { h, section, pair } = hotjobPage();
    const [parent, child] = pair(section('个人基本信息').record(), '本科专业', [], choices);
    parent.selected.textContent = '工学';
    const a = h.api.analyze({ education: [{ educationLevel: '本科', majorCategory: '工学', majorSubcategory: group, major: '材料工程' }] });
    const task = a.tasks[0];
    const action = h.api.fillTarget(task.target, task.entry);
    if (error) await assert.rejects(action, e => e.code === error);
    else await action;
    assert.equal(child.selected.textContent, error ? '' : '甲-材料工程');
    assert.equal(child.search.value, '');
    assert.equal(parent.trigger.clicks, 0);
  }
});

test('大易两栏必填提示只暂缓上级校验，其他错误、错误回显和最终空值仍失败', async () => {
  const { h, section, pair, node } = hotjobPage();
  const [parent, child] = pair(section('个人基本信息').record(), '本科专业', ['工学'], ['甲-材料工程']);
  const message = node(parent.surface.closest('.ant-form-item'), 'ant-form-explain', '请选择本科专业');
  const [first, second] = h.api.analyze({ education: [{ educationLevel: '本科', majorCategory: '工学', major: '材料工程' }] }).tasks;
  await h.api.fillTarget(first.target, first.entry);
  parent.trigger.attrs['aria-invalid'] = 'true';
  assert.equal(h.api.targetReflectsValue(first.target, '工学'), false);
  delete parent.trigger.attrs['aria-invalid'];
  message.textContent = '该选项已失效';
  assert.equal(h.api.targetReflectsValue(first.target, '工学'), false);
  message.textContent = '请选择本科专业';
  await assert.rejects(h.api.fillTarget(second.target, second.entry), e => e.code === 'CLICK_NOT_EFFECTIVE');
  message.visible = false;
  child.selected.textContent = '乙-材料工程';
  assert.equal(h.api.targetReflectsValue(second.target, '甲-材料工程'), false);
  child.selected.textContent = '';
  assert.equal(h.api.targetReflectsValue(second.target, '甲-材料工程'), false);
});

test('大易重新开始保留已选学科，专业有歧义时不阻断后续任务，手动指定也要核对学科和类别', async () => {
  const { h, section, select, field, pair, input } = hotjobPage();
  const basic = section('个人基本信息').record();
  select(field(basic, '最高学历')).selected.textContent = '本科';
  const [parent, child] = pair(basic, '最高学历专业', [], ['甲-材料工程', '乙-材料工程']);
  parent.selected.textContent = '工学';
  const address = input(basic, '通信地址');
  const profile = { basicInfo: { mailingAddress: '测试通信地址' }, education: [
    { educationLevel: '本科', majorCategory: '工学', major: '材料工程' }
  ] };
  const engine = h.context.OfferAutofillRuntime;
  await engine.start(profile, { delay: 0 });
  await h.finish();
  assert.equal(parent.trigger.clicks, 0);
  assert.equal(child.selected.textContent, '');
  assert.equal(address.value, '测试通信地址');
  assert.match(engine.publicStatus().failedFields[0], /最高学历专业.*同名.*专业类别/);
  profile.education[0].majorSubcategory = '乙';
  const { entries } = h.api.analyze(profile);
  const source = entries.find(item => item.fieldId === 'major');
  parent.selected.textContent = '理学';
  assert.equal(await engine.fillEntryIntoElement(source, child.trigger, entries), false);
  assert.equal(child.selected.textContent, '');
  parent.selected.textContent = '工学';
  assert.equal(await engine.fillEntryIntoElement(source, child.trigger, entries), true);
  assert.equal(child.selected.textContent, '乙-材料工程');
});

test('大易旧版日历跨年代只操作上层十年面板，排除前后月的同日及无效日期', async () => {
  const { h, doc, section, field, node } = hotjobPage();
  const picker = node(field(section('个人基本信息').record(), '出生日期*'), 'ant-calendar-picker');
  const display = new h.Input({ placeholder: '请选择出生日期' }); display.readOnly = true; picker.append(display);
  const calendar = node(doc.body, 'ant-calendar');
  const year = node(calendar, 'ant-calendar-year-select', '2026年');
  const prior = node(calendar, 'ant-calendar-prev-year-btn');
  node(calendar, 'ant-calendar-month-select', '9月');
  const day = node(calendar, 'ant-calendar-cell', '15', 'TD', { title: '2001年9月15日' });
  const other = node(calendar, 'ant-calendar-cell ant-calendar-last-month-cell', '15', 'TD', { title: '2001年8月15日' });
  calendar.visible = false;
  display.onClick = () => { calendar.visible = true; };
  let prev;
  year.onClick = () => {
    const decade = node(calendar, 'ant-calendar-year-panel');
    const title = node(decade, 'ant-calendar-year-panel-decade-select', '2020-2029');
    prev = node(decade, 'ant-calendar-year-panel-prev-decade-btn');
    prev.onClick = () => {
      title.textContent = prev.clicks === 1 ? '2010-2019' : '2000-2009';
      if (prev.clicks !== 2) return;
      const cell = node(decade, 'ant-calendar-year-panel-cell', '2001', 'TD', { title: '2001年' });
      cell.onClick = () => { calendar.children = calendar.children.filter(child => child !== decade); year.textContent = '2001年'; };
    };
  };
  day.onClick = () => { display.value = '2001-09-15'; calendar.visible = false; };
  const task = h.api.analyze({ basicInfo: { birthday: '2001-09-15' } }).tasks[0];
  await h.api.fillTarget(task.target, task.entry);
  assert.equal(display.value, '2001-09-15');
  assert.equal(prev.clicks, 2);
  assert.equal(prior.clicks + other.clicks, 0);
  await assert.rejects(h.api.fillTarget(task.target, { ...task.entry, value: '2001-02-30' }));
  assert.equal(display.clicks, 1);
});

test('大易专业搜索使用旧版输入框，只有完整唯一结果回显才记录成功', async () => {
  const { h, section, select, field } = hotjobPage();
  const major = select(field(section('教育背景').record(), '专业名称*'));
  major.search.onEvent = event => {
    if (event.type === 'input' && major.search.value === '材料工程') {
      major.add('材料工程技术'); major.add('材料工程');
    }
  };
  const task = h.api.analyze({ education: [{ major: '材料工程' }] }).tasks[0];
  await h.api.fillTarget(task.target, task.entry);
  assert.equal(major.selected.textContent, '材料工程');
});

test('大易不将其他证件号、非四分制绩点、户籍类型、学位与国籍套入相似问题', () => {
  const { h, section, input } = hotjobPage();
  const basic = section('个人基本信息').record();
  for (const label of ['身份证号码*', '国籍*', '户籍类型*', '户籍地址*', '籍贯证明*']) input(basic, label);
  const education = section('教育背景').record();
  for (const label of ['学位*', '绩点（4分制）']) input(education, label);
  const a = h.api.analyze({ basicInfo: { idType: '护照', idNumber: '测试证件', householdType: '城镇', mailingAddress: '测试地址',
    nativePlace: '甲省乙市' }, education: [{ educationLevel: '本科', gpa: '4.5' }] });
  assert.equal(a.matches.length, 0);
});

test('大易完成时列出六项需本人补填的问题，成对出生地仅提示一次且不重复提示已有答案', async () => {
  const { h, section, pair, input, field, select } = hotjobPage();
  const basic = section('个人基本信息').record();
  const labels = ['国籍', '线下参加笔试地点', '出生地', '户籍类型', '户籍地址', '最高学历毕业院校类别'];
  const nationality = select(field(basic, labels[0]));
  select(field(basic, labels[1] + '*?'));
  pair(basic, labels[2]);
  select(field(basic, labels[3]));
  const address = input(basic, labels[4]);
  select(field(basic, labels[5]));
  const name = input(basic, '姓名');
  const profile = { basicInfo: { name: '甲', currentCity: '江苏省南京市', nativePlace: '河北省石家庄市',
    householdType: '城镇', mailingAddress: '测试路' }, education: [{ educationLevel: '本科', schoolName: '示例大学' }] };
  await h.context.OfferAutofillRuntime.start(profile, { delay: 0 });
  await h.finish();
  const status = h.api.publicStatus();
  assert.deepEqual(Array.from(status.fields, item => item.label), labels);
  assert.ok(status.fields.every(item => item.code === 'MANUAL_REQUIRED' && item.reason.includes('自行')));
  assert.ok(h.api.publicStatus({ diagnostics: false }).currentLabel.includes(labels.join('、')));
  assert.equal(status.failedCount, 0);
  assert.equal(status.filled, 1);
  assert.equal(address.value, '');
  assert.equal(name.value, '甲');
  nationality.selected.textContent = '自行选择的答案';
  address.value = '已填写';
  await h.context.OfferAutofillRuntime.start(profile, { delay: 0 });
  await h.finish();
  assert.doesNotMatch(h.api.publicStatus().currentLabel, /国籍|户籍地址|已填写|自行选择的答案/);
});

test('大易已展开实习、项目和奖励按各自分区的机构、职责和奖项题目匹配', () => {
  const { h, section, input } = hotjobPage();
  for (const [title, labels] of [
    ['实习经历', ['机构名称', '机构所在行业', '机构性质', '机构规模', '证明人', '证明人联系方式', '承担主要的工作职责描述']],
    ['项目经验', ['机构名称', '项目名称', '承担主要的工作职责描述']],
    ['奖励情况', ['奖励名称', '奖励时间', '奖项级别', '授予单位']]
  ]) {
    const record = section(title).record();
    for (const label of labels) input(record, label + '*');
  }
  const a = h.api.analyze({ basicInfo: { name: '本人', phone: samplePhone },
    internship: [{ companyName: '实习单位甲', industry: '制造业', details: '实习职责' }],
    project: [{ projectName: '项目甲', details: '项目背景', responsibilities: '项目职责' }],
    award: [{ name: '示例奖', date: '2025-02-01', level: '校级', grade: '三等奖', awardingUnit: '示例大学' }] });
  assert.deepEqual(Array.from(a.tasks, task => task.entry.value), ['实习单位甲', '制造业', '实习职责', '项目甲',
    '项目职责', '示例奖', '2025-02-01', '校级', '示例大学']);
});

test('大易分区续填依据已有日期或名称绑定多条经历，实习和项目同题使用不同长文本', async () => {
  const { h, section, input, field, select, position } = hotjobPage();
  const internship = section('实习经历');
  const project = section('项目经验');
  const award = section('奖励情况');
  const longText = parent => {
    const element = new h.Textarea({ class: 'ant-input' });
    field(parent, '承担主要的工作职责描述').append(element);
    return position(element);
  };
  const profile = { internship: [], project: [], award: [] };
  const controls = [];
  for (const [i, suffix] of ['甲', '乙'].entries()) {
    const dateRange = { startDate: '202' + (5 - i) + '-01-01', endDate: '202' + (5 - i) + '-04-30' };
    const row = internship.record();
    input(row, '开始时间').value = dateRange.startDate;
    input(row, '结束时间').value = dateRange.endDate;
    const company = input(row, '机构名称');
    const industry = select(field(row, '机构所在行业'), ['教育/学术/科研/培训', '计算机软件', '其他']);
    const details = longText(row);
    const ref = input(row, '证明人');
    ref.value = '站内保留内容';
    profile.internship.push({ dateRange, companyName: '单位' + suffix, industry: i ? '计算机软件' : '教育/培训', details: '实习' + suffix + '\n工作内容' });
    const task = project.record();
    input(task, '项目名称').value = '项目' + suffix;
    const duties = longText(task);
    profile.project.push({ projectName: '项目' + suffix, details: '背景', responsibilities: '职责' + suffix });
    const prize = award.record();
    input(prize, '奖励名称').value = '奖项' + suffix;
    const date = input(prize, '奖励时间');
    const tier = input(prize, '奖项级别');
    const unit = input(prize, '授予单位');
    profile.award.push({ name: '奖项' + suffix, date: dateRange.startDate, level: i ? '校级' : '省级', grade: '一等奖', awardingUnit: '授予方' + suffix });
    controls.push({ company, industry, details, ref, duties, date, tier, unit });
  }
  const run = async (block, sectionId, count) => {
    const { id } = h.api.selectSection(block.heading);
    await h.api.startSection(profile, { selectionId: id, sectionId, delay: 0 });
    await h.finish();
    const status = h.api.publicStatus();
    assert.equal(status.filled, count, JSON.stringify([sectionId, status.failedFields, status.fields.map(f => f.reason)]));
    assert.equal(status.failedCount, 0);
  };
  await run(internship, 'internship', 6);
  assert.equal(controls[0].duties.value, '');
  await run(project, 'project', 2);
  assert.equal(controls[0].unit.value, '');
  await run(award, 'award', 6);
  for (const [i, row] of controls.entries()) {
    assert.equal(row.company.value, profile.internship[i].companyName);
    assert.equal(row.industry.selected.textContent, i ? '计算机软件' : '教育/学术/科研/培训');
    assert.equal(row.details.value, profile.internship[i].details);
    assert.equal(row.ref.value, '站内保留内容');
    assert.equal(row.duties.value, profile.project[i].responsibilities);
    assert.equal(row.date.value, profile.award[i].date);
    assert.equal(row.tier.value, profile.award[i].level);
    assert.equal(row.unit.value, profile.award[i].awardingUnit);
  }
  await run(award, 'award', 0);
});

test('大易机构行业优先原文，合并类目必须唯一，不能在其他问题套用或选其他', async () => {
  const alias = '教育/学术/科研/培训';
  for (const [options, error] of [[['教育/培训', alias], ''], [[alias, alias], 'OPTION_AMBIGUOUS'], [['教育', '其他'], 'OPTION_NOT_FOUND']]) {
    const { h, section, select, field } = hotjobPage();
    const record = section('实习经历').record();
    const industry = select(field(record, '机构所在行业'), options);
    const nature = select(field(record, '机构性质'), [alias]);
    const a = h.api.analyze({ internship: [{ industry: '教育/培训' }] });
    assert.equal(a.tasks.length, 1);
    const pending = h.api.fillTarget(a.tasks[0].target, a.tasks[0].entry);
    if (error) await assert.rejects(pending, e => e.code === error);
    else await pending;
    assert.equal(industry.selected.textContent, error ? '' : '教育/培训');
    assert.equal(nature.trigger.clicks, 0);
  }
});

test('大易手动定位要求先选同一个问题的输入框，标题只定位，显式写入时才改变该值', async () => {
  const p = hotjobPage();
  const { h, section, input } = p;
  const person = input(section('个人基本信息').record(), '姓名*');
  const family = section('家庭成员').record();
  const name = input(family, '姓名*');
  const label = name.closest('.ant-form-item').querySelector('.ant-form-item-label');
  const profile = { basicInfo: { name: '测试本人' }, familyMember: [{ name: '示例成员' }] };
  const engine = h.context.OfferAutofillRuntime;
  const source = await readFile(new URL('../content/floating-ui.js', import.meta.url), 'utf8');
  Object.assign(h.context, { profile, engine, manualEntries: h.api.analyze(profile).entries, selectedTarget: null });
  vm.runInContext(source.slice(source.indexOf('function directTargetNearTitle('), source.indexOf('function focusMatchedEntry(')), h.context);
  assert.equal(h.context.chooseTitleMatch([], label), null);
  h.context.selectedTarget = person;
  assert.equal(h.context.chooseTitleMatch([], label), null);
  h.context.selectedTarget = name;
  const match = h.context.chooseTitleMatch([], label);
  assert.equal(match.entry.key, 'familyMember.0.name');
  assert.equal(name.value, '');
  await engine.fillEntryIntoElement(match.entry, match.target);
  assert.equal(name.value, '示例成员');
  assert.equal(person.value, '');
});

test('大易附件隔离上传简历解析、个人简历、成绩单和照片，重复或已有附件时跳过', () => {
  const { h, doc, section, input, node } = hotjobPage();
  const attachments = section('上传文件必填').record();
  const file = label => input(attachments, label, { type: 'file' });
  file('证件照*?'); file('生活照*?'); file('本科成绩单?'); file('上传英语考试成绩证明*?');
  input(doc.body, '上传简历', { type: 'file' });
  const find = h.api.findAttachmentFileInput;
  assert.equal(find('resume'), null);
  const resume = file('个人简历*?');
  assert.equal(find('resume'), resume);
  assert.equal(find('cetCertificate'), null);
  assert.equal(find('studentStatusReport'), null);
  const duplicate = file('个人简历*?');
  assert.equal(find('resume'), null);
  duplicate.disabled = true;
  node(resume.closest('.ant-form-item'), 'ant-upload-list-item');
  assert.equal(find('resume'), null);
});

test('大易不凭默认六级选择证书或填入分数，不把既有学校和其他学校的学院拼接', async () => {
  const { h, section, input, field, select } = hotjobPage();
  const row = section('英语水平与技能爱好').record();
  select(field(row, '英语考试类型*?'));
  input(row, '英语考试成绩*');
  assert.equal(h.api.analyze({ englishAbility: { score: '510' } }).tasks.length, 0);
  const basic = section('个人基本信息').record();
  input(basic, '本科毕业院校*').value = '另一所学校';
  const college = input(basic, '本科毕业学院*');
  const task = h.api.analyze({ education: [{ schoolName: '示例大学', educationLevel: '本科', collegeName: '甲学院' }] }).tasks[0];
  await assert.rejects(h.api.fillTarget(task.target, task.entry), /核对该学历的毕业学校/);
  assert.equal(college.value, '');
});

test('大易的网站结构和 AI 上下文不发送本地学校、证件、成绩或网页值', () => {
  const { h, section, input, field, select } = hotjobPage();
  const row = section('个人基本信息').record();
  input(row, '身份证号码*').value = '已有网页示例';
  input(row, '最高学历毕业学校*?');
  input(row, '学历证明*');
  const language = section('英语水平与技能爱好').record();
  select(field(language, '英语考试类型*?'));
  input(language, '英语考试成绩*');
  const result = h.context.OfferAutofillRuntime.buildAiContext({
    basicInfo: { idNumber: '本地证件示例' }, education: [{ educationLevel: '硕士', schoolName: '本地学校示例' }],
    englishAbility: { level: 'CET-6（六级）', score: '本地成绩示例' }
  });
  assert.doesNotMatch(JSON.stringify(result.context), /已有网页示例|本地证件示例|本地学校示例|本地成绩示例/);
});
