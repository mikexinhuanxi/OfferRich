import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const [html, app, floating, background] = await Promise.all(
  ['index.html', 'app.js', 'content/floating-ui.js', 'background.js'].map(path => readFile(new URL('../' + path, import.meta.url), 'utf8'))
);

function between(source, start, end) {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from);
  assert.ok(from >= 0 && to > from, start);
  return source.slice(from, to);
}

test('简历编辑页默认收起三组设置，主要操作保留在菜单外，锁定提示能展开管理区', () => {
  const tools = between(html, '<div class="resume-tools">', '<div class="resume-guide">');
  assert.equal(tools.match(/<details\b/g).length, 3);
  assert.doesNotMatch(tools, /<details[^>]*\bopen\b/);
  for (const id of ['resume-library-list', 'resume-import', 'resume-export', 'resume-create', 'resume-attachment', 'ai-enabled', 'floating-ball-enabled']) {
    assert.ok(tools.includes('id="' + id + '"'));
  }
  const ctx = vm.createContext({ resumeLibrary: { defaultResumeId: 'a', items: [{}, {}] }, activeResumeId: 'a',
    countFilledValues: () => 3, formatResumeTime: () => '', escapeHtml: String });
  vm.runInContext(between(app, 'function resumeRowMarkup(', 'function renderResumeLibrary('), ctx);
  const [primary, menu] = ctx.resumeRowMarkup({ id: 'b', name: '测试', locked: true }, 1).split('<div class="action-popover"');
  assert.match(primary, /data-resume-action="default".*\n.*data-resume-action="edit"/);
  assert.match(menu, /data-resume-action="rename" disabled/);
  assert.match(menu, /data-resume-action="delete" disabled/);
  const unlocked = ctx.resumeRowMarkup({ id: 'a', name: '可编辑', locked: false }, 0);
  assert.match(unlocked, /data-resume-action="rename">重命名/);
  assert.match(unlocked, /data-resume-action="delete">删除/);
  assert.match(menu, /data-resume-action="lock">解锁/);
  assert.match(menu, /data-resume-action="duplicate"/);
  assert.match(app, /function focusResumeLibrary\(\)[^}]*card.open = true;\s+card.scrollIntoView/);
});

test('移动过的浮窗在分屏后留在视口内，默认定位和隐藏状态不受影响', () => {
  const host = { isConnected: true, style: { right: '18px' },
    getBoundingClientRect: () => ({ left: 888, top: 120, width: 380, height: 546 }) };
  const ctx = vm.createContext({ host, window: { innerWidth: 820, innerHeight: 570 } });
  vm.runInContext(between(floating, 'function keepWindowInView(', 'function revealFillBlock('), ctx);
  ctx.keepWindowInView();
  assert.deepEqual(host.style, { right: '18px' });
  host.style.right = 'auto';
  host.style.display = 'none';
  ctx.keepWindowInView();
  assert.equal(host.style.left, undefined);
  host.style.display = 'block';
  ctx.keepWindowInView();
  assert.equal(host.style.left, '434px');
  assert.equal(host.style.top, '18px');
});

test('目录按可填字段计数，空白字符、零、禁用依赖、单选与日期分别判断', () => {
  const ctx = vm.createContext({});
  vm.runInContext(between(app, 'function resumeFieldState(', 'let pendingFilledField'), ctx);
  const check = ({ type, value = '', disabled, selector, checked, incomplete, selected }) =>
    ctx.resumeFieldState({ querySelector(key) {
      if (key === '[data-field]') return { type, value, disabled, matches: sel => sel === selector, classList: { contains: () => selected } };
      if (key === 'input:checked') return checked;
      assert.equal(key, '.date-range-value:not(.has-value)');
      return incomplete;
    } });
  assert.equal(check({ value: '   ' }), 'missing');
  assert.equal(check({ value: '0' }), 'filled');
  assert.equal(check({ disabled: true }), 'inactive');
  assert.equal(check({ type: 'radio', value: '有值但未选中' }), 'missing');
  assert.equal(check({ type: 'radio', checked: true }), 'filled');
  assert.equal(check({ selector: '[data-resume-day-trigger]', selected: false }), 'missing');
  assert.equal(check({ selector: '.date-range', incomplete: true }), 'missing');
  assert.equal(check({ selector: '.date-range', incomplete: false }), 'filled');
});

test('仅看未填写保留正在输入的控件和条目名称，离开后隐藏已填项，取消筛选恢复原控件', () => {
  const fields = ['filled', 'missing', 'inactive'].map(fill => ({ dataset: { fill }, hidden: false }));
  const name = { value: '样例大学', closest: () => fields[0] };
  const title = {}, count = {}, badge = {};
  const visible = () => fields.find(f => !f.hidden);
  const item = { querySelector(key) {
    if (key === '.record-context') return title;
    if (key === 'input[type="text"]') return name;
    return visible();
  } };
  const section = { id: 'section-education', querySelectorAll: key => key === '.field' ? fields : [item],
    querySelector: key => key === '.field-count' ? count : key === '[data-action=add]' ? {} : visible() };
  const link = { classList: { toggle() {} }, querySelector: () => badge };
  const nodes = {};
  let focused = true;
  const ctx = vm.createContext({ onlyMissing: { checked: true }, nav: { querySelector: () => link }, resumeProgress: {},
    document: { querySelector: key => nodes[key] ||= {} }, requestDirectoryUpdate() {},
    form: { querySelectorAll: () => [section], contains: f => fields.includes(f) }, resumeFieldState: () => 'filled' });
  vm.runInContext(between(app, 'let pendingFilledField', 'onlyMissing.addEventListener(')
    + between(app, 'function finishFilteredField()', 'document.addEventListener("keyup", finishFilteredField)'), ctx);
  ctx.updateResumeFilter();
  assert.deepEqual(fields.map(f => f.hidden), [true, false, true]);
  assert.equal(title.textContent, '样例大学');
  assert.equal(badge.textContent, '未填 1');
  assert.equal(count.textContent, '1 条 · 已填 1 / 2');
  fields[1].matches = () => focused;
  ctx.refreshResumeProgress({ closest: () => fields[1] });
  ctx.finishFilteredField();
  assert.equal(fields[1].hidden, false);
  assert.equal(ctx.resumeProgress.value, 2);
  focused = false;
  ctx.finishFilteredField();
  assert.ok(link.hidden && item.hidden && section.hidden);
  assert.equal(nodes['#resume-complete'].hidden, false);
  ctx.onlyMissing.checked = false;
  ctx.updateResumeFilter();
  assert.equal(fields.some(f => f.hidden), false);
  assert.equal(link.hidden, false);
  assert.equal(name.value, '样例大学');
});

test('浮窗名称只返回与默认快照相符的名称，不泄露清单、资料值或其他简历', async () => {
  const raw = { offerResumeProfile: { value: '本机样例' }, offerResumeProfiles: {
    defaultResumeId: 'a', activeResumeId: 'b',
    items: [{ id: 'a', name: '校招', profile: { value: '本机样例' } }, { id: 'b', name: '社招', profile: {} }]
  } };
  const code = between(background, 'async OFFER_PROFILE_LABEL()', 'async OFFER_OPEN_OPTIONS()');
  const read = vm.runInNewContext('({' + code + '}).OFFER_PROFILE_LABEL', { storageGet: async () => raw });
  assert.deepEqual({ ...await read() }, { name: '校招' });
  raw.offerResumeProfiles.defaultResumeId = 'b';
  assert.deepEqual({ ...await read() }, { name: '' });
  delete raw.offerResumeProfiles;
  assert.deepEqual({ ...await read() }, { name: '' });
});

test('名称请求晚到不能覆盖后来加载的简历或无资料状态', async () => {
  const label = {};
  let finish;
  const ctx = vm.createContext({ labelRequest: 0, root: { querySelector: () => label },
    runtimeMessage: () => new Promise(resolve => { finish = resolve; }) });
  vm.runInContext(between(floating, 'async function showProfileLabel(', 'function loadAttachments()'), ctx);
  const pending = ctx.showProfileLabel({});
  await ctx.showProfileLabel(null);
  finish({ name: '旧名称' });
  await pending;
  assert.match(label.textContent, /尚未保存/);
  ctx.runtimeMessage = async () => { throw new Error('后台不可用'); };
  await ctx.showProfileLabel({});
  assert.match(label.textContent, /核对默认简历/);
});

test('浮窗四页签互斥，切离半自动取消选区，查看未用资料只定位不填入', () => {
  const tabs = ['auto', 'semi', 'manual', 'bookmarks'].map(tab => ({
    dataset: { tab }, classList: { toggle() {} }, setAttribute(k, v) { this[k] = v; }
  }));
  const panels = tabs.map(({ dataset }) => ({ dataset: { panel: dataset.tab } }));
  const source = {}, first = { focus(options) { assert.equal(options.preventScroll, true); this.focused = true; } };
  const pageSection = { textContent: "请点击网页编辑区的大标题" };
  const ctx = vm.createContext({ currentTab: 'semi', pickingSection: true, selectedPageSection: null, prepareBookmarksPanel() {}, setMessage() {},
    scrollManualEntryIntoView: node => assert.equal(node, first), root: {
      querySelectorAll: key => key === '[data-tab]' ? tabs : panels,
      querySelector: key => key === '[data-page-section]' ? pageSection : key === '[data-fill-source]' ? source : key === '[data-entry-key].unused-entry' ? first : null
    } });
  vm.runInContext(between(floating, 'function showSectionPrompt(', 'function interceptSectionPointer(')
    + between(floating, 'function showTab(', 'function updateFillOptions('), ctx);
  for (const tab of tabs) {
    const key = tab.dataset.tab;
    assert.ok(floating.includes('aria-controls="panel-' + key + '"'));
    assert.ok(floating.includes('aria-labelledby="tab-' + key + '" data-panel="' + key + '"'));
    ctx.showTab(key);
    assert.deepEqual(panels.filter(p => !p.hidden).map(p => p.dataset.panel), [key]);
    assert.deepEqual(tabs.filter(t => t.tabIndex === 0 && t['aria-selected'] === 'true'), [tab]);
    assert.equal(source.hidden, key === 'bookmarks');
  }
  assert.equal(ctx.pickingSection, false);
  assert.equal(pageSection.textContent, '尚未选择网页分区');
  ctx.showUnusedEntries();
  assert.equal(ctx.currentTab, 'manual');
  assert.equal(first.focused, true);
});

test('仅简历上传或手动勾选覆盖时显示覆盖提醒，提示不改变任何选项', () => {
  const nodes = { '[data-delay]': { value: '100' }, '[data-overwrite]': { checked: false }, '[data-auto-upload]': { checked: true },
    '[data-attachment-state]': { dataset: {} }, '[data-fill-policy]': { classList: { toggle() {} } } };
  const ctx = vm.createContext({ root: { querySelector: key => nodes[key] }, setStatusText() {} });
  vm.runInContext(between(floating, 'function updateFillOptions(', 'function detectCompanyContext('), ctx);
  const file = { name: '样例.pdf', dataUrl: 'data:application/pdf;base64,AA==' };
  ctx.showAttachments({ cetCertificate: file });
  assert.doesNotMatch(nodes['[data-fill-policy]'].textContent, /覆盖/);
  ctx.showAttachments({ resume: file });
  assert.match(nodes['[data-fill-policy]'].textContent, /上传成功.*覆盖/);
  assert.equal(nodes['[data-overwrite]'].checked, false);
  nodes['[data-auto-upload]'].checked = false;
  ctx.updateFillOptions();
  assert.doesNotMatch(nodes['[data-fill-policy]'].textContent, /覆盖/);
  nodes['[data-overwrite]'].checked = true;
  ctx.updateFillOptions();
  assert.match(nodes['[data-fill-policy]'].textContent, /覆盖网页/);
});

test('目录根据可见分区与页面底部更新高亮，连续滚动合并到同一帧', () => {
  const sections = [{ id: 'a', top: 80 }, { id: 'b', top: 210 }, { id: 'c', top: 800 }];
  const links = {};
  let active, nextFrame, frames = 0;
  for (const section of sections) {
    section.getBoundingClientRect = () => ({ top: section.top });
    links['[href="#' + section.id + '"]'] = {
      setAttribute(name, value) { assert.equal(name, 'aria-current'); assert.equal(value, 'location'); active = section.id; },
      removeAttribute() { active = undefined; }, getBoundingClientRect: () => ({ top: 70, bottom: 90 })
    };
  }
  const ctx = vm.createContext({
    nav: { scrollTop: 0, getBoundingClientRect: () => ({ top: 0, bottom: 80 }),
      querySelector: key => key === '[aria-current]' ? links['[href="#' + active + '"]'] : links[key] },
    form: { querySelectorAll: () => sections }, viewResume: { hidden: false },
    document: { documentElement: { scrollHeight: 1400 }, querySelector: () => ({ getBoundingClientRect: () => ({ bottom: 64 }) }) },
    window: { scrollY: 0, innerHeight: 800 }, requestAnimationFrame(fn) { nextFrame = fn; return ++frames; }
  });
  vm.runInContext(between(app, 'let directoryFrame', 'window.addEventListener("scroll", requestDirectoryUpdate'), ctx);
  ctx.requestDirectoryUpdate(); ctx.requestDirectoryUpdate(); nextFrame();
  assert.equal(frames, 1);
  assert.equal(active, 'a');
  assert.equal(ctx.nav.scrollTop, 10);
  sections[1].top = 95;
  ctx.requestDirectoryUpdate(); nextFrame();
  assert.equal(active, 'b');
  ctx.window.scrollY = 600;
  ctx.requestDirectoryUpdate(); nextFrame();
  assert.equal(active, 'c');
  ctx.viewResume.hidden = true;
  ctx.requestDirectoryUpdate();
  assert.equal(frames, 3);
});
