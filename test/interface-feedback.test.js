import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import '../company-bookmarks.js';
import '../resume-library.js';

const read = name => readFile(new URL('../' + name, import.meta.url), 'utf8');
const [app, html] = await Promise.all([read('app.js'), read('index.html')]);
const model = globalThis.OfferCompanyBookmarks;
function source(start, end) {
  const from = app.indexOf(start), to = app.indexOf(end, from);
  assert.ok(from >= 0 && to > from, start);
  return app.slice(from, to);
}

const now = new Date(2026, 11, 17, 12).getTime();
function insights(records) {
  const ctx = vm.createContext({ bookmarkInsights: {}, computeInsights: list => model.computeInsights(list, now) });
  vm.runInContext(source('function escapeHtml(', 'function getOptions(') +
    source('function funnelMarkup(', 'async function saveBookmarkEdit('), ctx);
  ctx.renderInsights(records.map(([stage, phase = 'active', days = 1]) =>
    model.normalizeBookmark({ stage, phase, createdAt: now - days * 86400000, company: '私人公司名称' }, now)));
  return ctx.bookmarkInsights.innerHTML;
}

test('无记录、全归档、只有收藏和最近没有新增时分别给出准确的空状态', () => {
  assert.match(insights([]), /还没有投递记录/);
  assert.match(insights([['offer', 'archived']]), /全部记录都已归档/);
  const collected = insights([['collected']]);
  assert.match(collected, /目前只有收藏记录/);
  assert.match(collected, /投递转化率 —/);
  assert.doesNotMatch(collected, /funnel-chart|sankey-chart|NaN|Infinity/);
  const ended = insights([['submitted', 'ended', 60]]);
  assert.match(ended, /最近四周还没有新增记录/);
  assert.match(ended, /平均等待<\/dt><dd>—/);
  assert.match(ended, /无回应率<\/dt><dd>100%/);
  assert.doesNotMatch(ended, /NaN|Infinity|undefined/);
});

test('职位、已投递和 Offer 的分母分开，已结束不重复计入阶段，图表不包含公司资料', () => {
  const result = insights([['collected'], ['submitted', 'ended'], ['interview'], ['offer'], ['offer', 'archived']]);
  assert.match(result, /记录总数<\/dt><dd>4<\/dd><dd>进行中 3 · 已结束 1/);
  assert.match(result, /投递次数<\/dt><dd>3<\/dd>/);
  assert.match(result, /共 1 家公司 · 另有 1 条仅收藏/);
  assert.match(result, /进入面试<\/dt><dd>2<\/dd>/);
  assert.match(result, /获得 Offer<\/dt><dd>1<\/dd><dd>投递转化率 33%/);
  assert.equal(result.match(/class="distribution-row"/g).length, 6);
  assert.doesNotMatch(result, /data-stage="ended"|私人公司名称/);
  assert.match(result, /本周 \+4/);
  assert.equal(result.match(/class="trend-point"/g).length, 4);
  assert.match(result, /class="sankey-scroll" tabindex="0"/);
  assert.match(result, /求职申请桑基图，已投递 3，筛选沟通 2，测评 \/ 笔试 2，面试 2，Offer 1，未进入筛选沟通 1，未进入Offer 1/);
});

test('漏斗零值阶段不画虚假面积，区分有基数的 0% 和没有基数的转化率', () => {
  const result = insights([['submitted']]);
  const table = result.match(/<table class="funnel-chart"[\s\S]+?<\/table>/)[0];
  assert.equal(table.match(/<polygon /g).length, 1);
  assert.equal(table.match(/<td>0%<\/td>/g).length, 1);
  assert.equal(table.match(/<td>—<\/td>/g).length, 4);
  assert.match(table, /<th scope="row">面试<\/th>/);
  assert.doesNotMatch(result, /NaN|Infinity|undefined/);
  const complete = insights([['offer']]);
  assert.equal(complete.match(/<td>100%<\/td>/g).length, 4);
  assert.doesNotMatch(complete, /class="sankey-node-label"[^>]*>未进入/);
});

function dialogHarness() {
  const fields = { '.dialog-body': { scrollTop: 32 }, '.bookmarks-message': { classList: { add() {} } },
    '[type="submit"]': { textContent: '保存', focus() {} }, '#delete-title': {}, '#delete-detail': {} };
  const listeners = {};
  const dialog = {
    open: false,
    showModal() { this.open = true; },
    close(value) { this.open = false; if (value != null) this.returnValue = value; this.emit('close'); },
    emit(name, event) { for (const fn of [...listeners[name]]) fn(event); },
    querySelector(key) { return fields[key]; },
    closest() { return null; },
    getBoundingClientRect() { return { left: 20, right: 300, top: 50, bottom: 250 }; },
    addEventListener(name, fn, options) {
      (listeners[name] ??= new Set()).add(options?.once ? function once(e) {
        listeners[name].delete(once); fn(e);
      } : fn);
    }
  };
  const ctx = vm.createContext({ document: { querySelector: () => dialog } });
  vm.runInContext(source('function bindAppDialog(', 'function showUpdateLog('), ctx);
  ctx.bindAppDialog(dialog);
  return { ctx, dialog, fields };
}

test('桑基图仅在溢出时接管左右键和首尾键，保留浏览器快捷键', () => {
  const ctx = vm.createContext({});
  vm.runInContext(source('function navigateSankey(', 'function renderInsights('), ctx);
  const chart = { scrollWidth: 960, clientWidth: 332, scrollLeft: 0 };
  let handled = 0;
  const press = (key, extra = {}) => ctx.navigateSankey({
    key, ...extra, target: { closest: selector => selector === '.sankey-scroll' ? chart : null },
    preventDefault() { handled++; }
  });
  press('ArrowRight'); assert.equal(chart.scrollLeft, 214);
  press('ArrowLeft'); assert.equal(chart.scrollLeft, 0);
  press('End'); assert.equal(chart.scrollLeft, 960);
  press('Home'); assert.equal(chart.scrollLeft, 0);
  press('ArrowRight', { altKey: true }); press('Tab');
  chart.clientWidth = 960; press('ArrowRight');
  assert.equal(handled, 4);
});

test('重命名后旧菜单已被重绘，关闭先于提交按钮失焦时也能找回原简历', () => {
  const submit = {}, other = {};
  let restored, callback;
  const ctx = vm.createContext({
    resumeModal: { open: false, contains: element => element === submit, addEventListener(_, fn) { callback = fn; } },
    viewResume: { hidden: false }, document: { activeElement: submit, body: {} },
    resumeModalTargetId: 'a', focusResumeAction(id) { restored = id; }
  });
  vm.runInContext(source('resumeModal.addEventListener("close"', 'viewResume.addEventListener("click"'), ctx);
  callback(); assert.equal(restored, 'a');
  restored = null;
  ctx.document.activeElement = other;
  callback(); assert.equal(restored, null);
  ctx.document.activeElement = ctx.document.body;
  ctx.resumeModal.open = true;
  callback(); assert.equal(restored, null);
});

test('八个弹窗都具备标题和初始焦点，遮罩排除内容区、跨区拖动与被取消的指针', () => {
  const dialogs = [...html.matchAll(/<dialog id="([^"]+)"[\s\S]+?<\/dialog>/g)];
  assert.equal(dialogs.length, 8);
  for (const [markup] of dialogs) {
    const title = markup.match(/aria-labelledby="([^"]+)"/)[1];
    assert.ok(markup.includes('id="' + title + '"'));
    assert.equal(markup.match(/\sautofocus/g).length, 1);
    assert.match(markup, /data-dialog-close/);
  }
  const { dialog, fields } = dialogHarness();
  dialog.showModal();
  const outside = { target: dialog, clientX: 8, clientY: 100, button: 0 };
  const inside = { ...outside, clientX: 50 };
  dialog.emit('pointerdown', inside); dialog.emit('click', outside);
  assert.equal(dialog.open, true);
  dialog.emit('pointerdown', outside); dialog.emit('pointercancel'); dialog.emit('click', outside);
  assert.equal(dialog.open, true);
  dialog.emit('pointerdown', outside); dialog.emit('click', outside);
  assert.equal(dialog.open, false);
  assert.equal(fields['.dialog-body'].scrollTop, 0);
});

test('原生弹窗内按 Esc 不同时关闭背景中的简历日历', () => {
  let closed = 0, handler;
  vm.runInNewContext(source('document.addEventListener("keydown", (event) => {\n  if (event.target.closest("dialog"))', 'document.addEventListener("scroll"'), {
    resumeDatePicker: {}, closeResumeDatePickers: () => closed++, document: { addEventListener: (_, fn) => { handler = fn; } }
  });
  handler({ key: 'Escape', target: { closest: () => ({}) } });
  assert.equal(closed, 0);
  handler({ key: 'Escape', target: { closest: () => null } });
  assert.equal(closed, 1);
});

test('删除确认只接受本次明确的删除，重开后取消或 Esc 均不复用上次的确认', async () => {
  const { ctx, dialog, fields } = dialogHarness();
  const first = ctx.confirmDeletion('删除分组？', '<img> 仍按文字显示');
  assert.equal(fields['#delete-detail'].textContent, '<img> 仍按文字显示');
  assert.equal(await ctx.confirmDeletion('第二次', '重复请求'), false);
  dialog.close('delete');
  assert.equal(await first, true);
  const second = ctx.confirmDeletion('删除简历？', '核对名称');
  dialog.close();
  assert.equal(await second, false);
  assert.match(html, /data-dialog-close autofocus>取消/);
});

test('保存中拦截重复提交与关闭，失败恢复原按钮和输入，校验失败不冻结正文', async () => {
  const { ctx, dialog, fields } = dialogHarness();
  dialog.showModal();
  let rejectSave, blocked = false, saves = 0;
  const save = () => { saves++; return new Promise((_, reject) => { rejectSave = reject; }); };
  const pending = ctx.submitDialog(dialog, save);
  assert.equal(fields['.dialog-body'].inert, true);
  assert.equal(fields['[type="submit"]'].textContent, '正在保存…');
  await ctx.submitDialog(dialog, save);
  assert.equal(saves, 1);
  dialog.emit('cancel', { preventDefault() { blocked = true; } });
  dialog.emit('click', { target: { closest: () => ({}) } });
  assert.ok(blocked && dialog.open);
  rejectSave(new Error('空间不足')); await pending;
  assert.match(fields['.bookmarks-message'].textContent, /空间不足/);
  assert.equal(fields['.dialog-body'].inert, false);
  const button = fields['[type="submit"]'];
  assert.equal(button.textContent, '保存'); assert.equal(button.disabled, false);
  const invalid = ctx.submitDialog(dialog, async () => { fields['.bookmarks-message'].textContent = '请填写名称'; });
  assert.equal(fields['.dialog-body'].inert, false);
  await invalid;
  assert.equal(fields['.bookmarks-message'].textContent, '请填写名称');
});

test('简历新建、复制、重命名写入失败均保留原清单，重试后只生效一次', async () => {
  const lib = globalThis.OfferResumeLibrary;
  for (const mode of ['create', 'duplicate', 'rename']) {
    const base = lib.normalizeLibrary({ activeResumeId: 'a', defaultResumeId: 'a', items: [{ id: 'a', name: '旧名称', profile: {} }] });
    let fail = true, closes = 0;
    const ctx = vm.createContext({ ...lib, resumeLibrary: base, activeResumeId: 'a', resumeModalMode: mode, resumeModalTargetId: mode === 'create' ? '' : 'a',
      resumeNameInput: { value: '新名称' }, saveResumeLibrary: async () => { if (fail) throw new Error('quota'); },
      persistProfile: async () => {}, syncLockAlert() {}, syncSaveStatusIdle() {}, renderResumeLibrary() {}, render() {},
      window: { scrollTo() {} }, mergeStoredState: x => x, setResumeMessage() {}, closeResumeModal: () => closes++ });
    vm.runInContext(source('async function submitResumeName()', 'async function exportActiveResume('), ctx);
    await assert.rejects(ctx.submitResumeName(), /quota/);
    assert.equal(ctx.resumeLibrary, base);
    assert.equal(ctx.resumeLibrary.items[0].name, '旧名称');
    assert.equal(ctx.activeResumeId, 'a'); assert.equal(closes, 0);
    fail = false;
    await ctx.submitResumeName();
    assert.equal(closes, 1);
    assert.equal(ctx.resumeLibrary.items.filter(item => item.name === '新名称').length, 1);
    assert.equal(ctx.resumeLibrary.defaultResumeId, 'a');
  }
});

test('删除投递前显示具体岗位，取消、确认期间目标变更和写入失败都保留记录', async () => {
  let allow = false, change = false, fail = true, saves = 0;
  const ctx = vm.createContext({ bookmarks: [{ id: 'a', company: '甲', position: '岗位一' }], editingBookmarkId: '',
    removeStoredBookmark: model.removeBookmark, saveBookmarks: async () => { saves++; if (fail) throw new Error('quota'); },
    confirmDeletion: async (_, detail) => {
      assert.match(detail, /甲 · 岗位一/);
      if (change) ctx.bookmarks = [{ ...ctx.bookmarks[0], position: '另一个岗位' }];
      return allow;
    }, setBookmarkMessage(text) { ctx.message = text; }, renderBookmarks() {} });
  vm.runInContext(source('async function handleCardAction(', 'function openBookmarkEditor('), ctx);
  await ctx.handleCardAction('delete', 'a'); assert.equal(saves, 0);
  allow = change = true;
  await ctx.handleCardAction('delete', 'a'); assert.equal(saves, 0);
  assert.match(ctx.message, /已变更/);
  change = false; ctx.bookmarks[0].position = '岗位一';
  await ctx.handleCardAction('delete', 'a'); assert.equal(ctx.bookmarks.length, 1);
  assert.match(ctx.message, /删除失败/);
  fail = false; await ctx.handleCardAction('delete', 'a');
  assert.equal(ctx.bookmarks.length, 0); assert.match(ctx.message, /已删除/);
});

test('成功提示定时收起，后来的错误不会被旧计时清掉，不同视图互不覆盖', () => {
  let id = 0;
  const callbacks = [];
  const node = () => ({ parentElement: { matches: () => false, dataset: {} } });
  const ctx = vm.createContext({ window: { clearTimeout() {}, setTimeout(fn) { callbacks.push(fn); return ++id; } } });
  vm.runInContext(source('const noticeTimers =', 'document.querySelectorAll(".action-notice")'), ctx);
  const first = node(), other = node();
  ctx.showActionNotice(first, '完成');
  ctx.showActionNotice(first, '无法保存', true);
  ctx.showActionNotice(other, '完成');
  callbacks.forEach(fn => fn());
  assert.equal(first.textContent, '无法保存');
  assert.equal(first.parentElement.dataset.tone, 'error');
  assert.equal(other.textContent, '');
  ctx.showActionNotice(first, '');
  assert.equal(first.textContent, '');
});

test('设置分组、飞书同步与岗位共享使用相同的投递工具布局、返回入口和控件', async () => {
  const groups = html.slice(html.indexOf('id="view-bookmark-groups"'), html.indexOf('id="bookmark-edit-drawer"'));
  assert.match(html, /class="tracker-view tool-page" id="view-bookmark-groups"/);
  assert.match(groups, /<header class="page-intro">[\s\S]*class="tracker-export tool-back"[^>]*data-group-return/);
  assert.match(groups, /class="tool-panel bookmark-group-manager"[^]*class="group-workspace"/);
  assert.match(groups, /group-directory-search[^]*id="bookmark-group-search" class="group-query" type="search" aria-label="[^"]+"/);
  for (const [file, title] of [['feishu.html', '岗位共享'], ['feishu-personal.html', '飞书同步']]) {
    const page = await read(file);
    assert.match(page, /href="\.\/ui\.css"[^]*?href="\.\/styles\.css"[^]*?href="\.\/feishu\.css"/);
    assert.ok(page.includes('<header class="topbar" data-tool-header>'));
    assert.ok(page.includes('<h2>' + title + '</h2>'));
    assert.match(page, /<main class="tracker-view tool-page">\s*<header class="page-intro">\s*<div><h2>[^<>]+<\/h2>/);
    assert.match(page, /href="index.html#bookmarks" class="tracker-export tool-back">[^\n]+返回投递记录<\/a>/);
    if (file === 'feishu.html') assert.match(page, /<details [^>]*class="tool-panel"[^>]*>\s*<summary class="setup-summary">/);
    else {
      assert.match(page, /<section class="tool-panel" id="setup"[^>]*>\s*<form id="connect-form"/);
      assert.doesNotMatch(page, /id="embed-form"|打开飞书多维表格|feishu\.cn\/drive\/home/);
      assert.match(page, /href="https:\/\/www\.feishu\.cn\/product\/base"/);
      assert.ok(page.indexOf('id="guide-base"') < page.indexOf('id="guide-create"'));
    }
    assert.match(page, /<form id="connect-form" class="tool-fields"[^]*?class="save-button" type="submit"/);
    assert.match(page, /id="notice" class="bookmarks-message tool-notice"/);
    assert.doesNotMatch(page, /class="(site-header|brand|button|primary|card)"/);
    for (const id of ['notice', 'setup', 'connected', 'connect-form', 'sync']) {
      assert.equal(page.split('id="' + id + '"').length, 2, file + ' ' + id);
    }
  }
});

test('工具页导航匹配主界面的路由、名称与顺序，共用版本和更多菜单定位', async () => {
  const shell = await read('page-shell.js');
  const routes = [...html.matchAll(/data-view-tab="(\w+)">([^<]+)<\/button>/g)].map(match => match.slice(1));
  assert.deepEqual([...(shell.matchAll(/href="index.html#(\w+)"[^>]*>([^<]+)<\/a>/g))].map(match => match.slice(1)), routes);
  assert.ok(JSON.parse(await read('scripts/release-files.json')).includes('page-shell.js'));
  for (const file of ['index.html', 'feishu.html', 'feishu-personal.html']) {
    assert.match(await read(file), /<script defer src="\.\/page-shell.js"><\/script>/);
  }
  const events = {}, header = {}, version = {};
  vm.runInNewContext(shell, {
    chrome: { runtime: { getManifest: () => ({ version: '1.2.3' }) } },
    document: { querySelector: selector => selector === '#app-version' ? version : header,
      addEventListener: (key, handler) => { events[key] = handler; } },
    window: { innerWidth: 320, innerHeight: 500, addEventListener() {} }
  });
  assert.ok(header.innerHTML.includes('<h1 id="page-title">OfferRich</h1>'));
  assert.equal(version.textContent, 'v1.2.3');
  assert.match(header.innerHTML, /class="view-tab active" href="index.html#bookmarks" aria-current="page"/);
  const menu = { matches: () => true, style: {}, previousElementSibling: {
    getBoundingClientRect: () => ({ bottom: 90, right: 318, top: 50 })
  } };
  events.beforetoggle({ target: menu, newState: 'open' });
  assert.equal(menu.style.right, '8px');
  assert.equal(menu.style.top, '96px');
});

test('详情底栏和面试节点编辑同时反映保存状态，重试成功清除原有错误', () => {
  const context = vm.createContext({});
  vm.runInContext(source('function setBookmarkEditorMessage(', 'function funnelMarkup('), context);
  const messages = Object.fromEntries(['[data-edit-message]', '[data-flow-save-message]'].map(name =>
    [name, { dataset: {}, classList: { toggle(key, value) { this[key] = value; } } }]));
  const form = { querySelector: selector => messages[selector] };
  for (const [text, tone] of [['等待自动保存…', 'busy'], ['保存失败', 'error'], ['已自动保存', 'success']]) {
    context.setBookmarkEditorMessage(form, text, tone === 'error', tone === 'busy' ? tone : undefined);
    for (const message of Object.values(messages)) {
      assert.equal(message.textContent, text);
      assert.equal(message.dataset.tone, tone);
      assert.equal(message.classList.error, tone === 'error');
    }
  }
});

test('设置页、辅助页和插件弹出页按顺序加载本地共用样式，发布清单包含样式', async () => {
  const files = JSON.parse(await read('scripts/release-files.json'));
  assert.equal(files.filter(file => file === 'ui.css').length, 1);
  const pages = files.filter(path => path.endsWith('.html') && path !== 'workbench-word-preview.html');
  assert.ok(pages.includes('index.html') && pages.includes('popup/unsupported.html') && pages.includes('feishu.html'));
  for (const path of pages) {
    const links = [...(await read(path)).matchAll(/<link rel="stylesheet" href="(?!https?:)([^"]+)"/g)];
    assert.equal(links[0][1], path.startsWith('popup/') ? '../ui.css' : './ui.css', path);
  }
  assert.doesNotMatch(await read('workbench-word-preview.html'), /ui\.css/);
});

test('替换附件失败不会误报移除，也不会隐藏原附件的移除入口', async () => {
  const status = { dataset: {} }, clear = {};
  const ctx = vm.createContext({
    document: { querySelector: () => ({}) },
    attachmentStatuses: { resume: status }, attachmentClearButtons: { resume: clear },
    attachmentInputs: { resume: { files: [{ size: 11 }] } }, MAX_ATTACHMENT_BYTES: 10, ATTACHMENT_DEFINITIONS: { resume: {} }
  });
  vm.runInContext(source('function renderAttachment(', 'Object.keys(ATTACHMENT_DEFINITIONS).forEach('), ctx);
  ctx.renderAttachment('resume', { name: '原件.pdf' });
  assert.equal(status.dataset.tone, 'success');
  await ctx.handleAttachmentChange('resume');
  assert.equal(status.dataset.tone, 'error');
  assert.equal(status.dataset.attached, 'true');
  assert.match(status.textContent, /原附件仍保留/);
  assert.equal(clear.hidden, false);
  ctx.renderAttachment('resume', null);
  assert.equal(status.dataset.tone, 'idle');
  assert.equal(clear.hidden, true);
});
