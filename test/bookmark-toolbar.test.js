import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import '../company-bookmarks.js';

const read = name => readFile(new URL('../' + name, import.meta.url), 'utf8');
const [app, html, css] = await Promise.all(['app.js', 'index.html', 'styles.css'].map(read));
const B = globalThis.OfferCompanyBookmarks;
function source(start, end) {
  const first = app.indexOf(start);
  const last = app.indexOf(end, first + 1);
  assert.ok(first >= 0 && last > first, start);
  return app.slice(first, last);
}

function toolbar() {
  const listeners = {};
  let focused;
  function node() {
    return {
      value: '', textContent: '', hidden: true, classList: { toggle(k, v) { this[k] = v; }, remove() {} },
      focus() { focused = this; }, setAttribute(k, v) { this[k] = v; },
      addEventListener(k, fn) { listeners[k] = fn; },
      querySelector() { return null; }, contains() { return false; }, closest() { return null; }
    };
  }
  const controls = new Map();
  const get = selector => {
    if (!controls.has(selector)) controls.set(selector, node());
    return controls.get(selector);
  };
  const chips = get('#bookmark-filter-chips');
  Object.defineProperty(chips, 'children', { get: () =>
    [...chips.innerHTML.matchAll(/data-remove-filter="(\w+)"/g)].map(([, key]) =>
      ({ dataset: { removeFilter: key }, focus() { focused = key; } })) });
  const panels = {};
  get('#bookmark-date-picker').querySelector = () => panels;
  const ctx = vm.createContext({
    document: { querySelector: get }, bookmarkPhase: 'active', bookmarkCalendar: {},
    renderDatePicker() {}, renderBookmarks() { ctx.renderBookmarkFilters(ctx.readBookmarkFilters()); },
    filterBookmarks: B.filterBookmarks, bookmarkStageVisibility: null
  });
  vm.runInContext([
    source('const bookmarkView =', 'const bookmarkModalTitle ='),
    source('const bookmarkCompanyTypeFilter =', 'const bookmarkInsights ='),
    source('function escapeHtml(', 'function getOptions('),
    source('function showPersonalSyncStatus(', 'if (globalThis.chrome?.storage?.onChanged)'),
    source('function bookmarkDateRange(', '// 双月历网格'),
    source('function syncDateRangeDisplay(', 'function renderDatePicker('),
    source('function closeBookmarkDatePicker(', 'function selectBookmarkDate('),
    source('function bookmarkMatchesTab(', 'function exportDateStamp('),
    source('bookmarkView.addEventListener("click"', 'for (const container of [bookmarkView, bookmarkEditDrawer])'),
    source('bookmarkView.addEventListener("keydown"', 'document.addEventListener("click"')
  ].join('\n'), ctx);
  const click = (selector, dataset = {}) => listeners.click({ target: { closest: key => key === selector ? { dataset } : null } });
  const remove = removeFilter => click('[data-remove-filter]', { removeFilter });
  const escape = target => listeners.keydown({ key: 'Escape', target });
  return { ctx, get, chips, click, clickTarget: target => listeners.click({ target }), remove, escape, focused: () => focused };
}

test('工具菜单只保留设置分组、导出表格和岗位共享，飞书多维表格和添加申请独立', () => {
  const menu = html.slice(html.indexOf('<div id="bookmark-tools"'), html.indexOf('id="bookmark-add"'));
  assert.match(html, /popovertarget="bookmark-tools">工具<\/button>/);
  assert.deepEqual([...menu.matchAll(/<(?:button|a)\b[^>]*>([^<]*)/g)].map(m => m[1]), ['设置分组', '导出表格', '岗位共享']);
  assert.match(menu, /href="feishu\.html" target="_blank" rel="noopener">岗位共享/);
  assert.doesNotMatch(html + app, /personal-sync-link|工具 → 飞书同步/);
});

test('飞书多维表格按钮显示同步进度和待处理提示，状态清除后恢复', () => {
  const button = html.match(/<button id="bookmark-feishu"[^]*?<\/button>/)[0];
  assert.match(button, /飞书多维表格[^]*?id="bookmark-sync-status" role="status"/);
  assert.match(css, /#bookmark-feishu\.needs-attention/);
  const { ctx, get } = toolbar();
  const feishu = get('#bookmark-feishu');
  ctx.showPersonalSyncStatus({ busy: true });
  assert.equal(get('#bookmark-sync-status').textContent, '同步中');
  for (const status of [{ failed: true }, { conflicts: [{}] }, { issues: [{}] }]) {
    ctx.showPersonalSyncStatus({ ...status, message: '请核对记录' });
    assert.equal(get('#bookmark-sync-status').textContent, '待处理');
    assert.equal(feishu.title, '请核对记录');
    assert.equal(feishu.classList['needs-attention'], true);
    assert.ok(!get('#bookmark-tools-toggle').classList['needs-attention']);
  }
  ctx.showPersonalSyncStatus(null);
  assert.equal(feishu.classList['needs-attention'], false);
  assert.match(feishu.title, /同步设置/);
  assert.equal(get('#bookmark-sync-status').textContent, '');
});

test('折叠保留条件，标签显示中文选项，移除只作用于对应条件，焦点有落点', () => {
  const { ctx, get, chips, click, remove, focused } = toolbar();
  const search = get('#bookmark-search');
  const type = get('#bookmark-company-type-filter');
  search.value = '  <研发 "A">  ';
  type.value = 'private';
  type.selectedOptions = [{ textContent: '私企' }];
  click('#bookmark-filter-toggle');
  ctx.renderBookmarks();
  click('#bookmark-filter-toggle');
  assert.equal(get('#tracker-filters').hidden, true);
  assert.equal(get('#bookmark-filter-toggle')['aria-expanded'], 'false');
  assert.equal(get('#bookmark-filter-count').textContent, '2');
  assert.match(chips.innerHTML, /企业 · 私企/);
  assert.match(chips.innerHTML, /&lt;研发 &quot;A&quot;&gt;/);
  assert.doesNotMatch(chips.innerHTML, /<研发/);
  remove('query');
  assert.equal(search.value, '');
  assert.equal(type.value, 'private');
  assert.equal(focused(), 'companyType');
  remove('companyType');
  assert.equal(focused(), get('#bookmark-filter-toggle'));
  assert.equal(get('#bookmark-active-filters').hidden, true);
  assert.equal(get('#bookmark-filter-count').hidden, true);
});

test('起止日期可以分别移除，日期范围按当地整天计算，重置不改变看板列', () => {
  const { ctx, get, chips, click, remove } = toolbar();
  ctx.bookmarkStageVisibility = new Set(['submitted']);
  get('#bookmark-from').value = '2026-07-01';
  get('#bookmark-to').value = '2026-07-02';
  const records = ['2026-06-30T23:59:59', '2026-07-02T23:59:59', '2026-07-03T00:00:00']
    .map((date, i) => B.normalizeBookmark({ id: String(i), company: '示例', createdAt: new Date(date).getTime() }));
  ctx.renderBookmarks();
  assert.equal(ctx.getVisibleBookmarks(records).length, 1);
  remove('from');
  assert.equal(ctx.getVisibleBookmarks(records).length, 2);
  assert.equal(get('#bookmark-from-display').textContent, '开始日期');
  assert.equal(get('#bookmark-to-display').textContent, '2026-07-02');
  assert.doesNotMatch(chips.innerHTML, /2026-07-01/);
  get('#bookmark-from').value = '2026-07-01';
  ctx.renderBookmarks();
  remove('to');
  assert.equal(get('#bookmark-from').value, '2026-07-01');
  assert.equal(get('#bookmark-to').value, '');
  for (const id of ['bookmark-search', 'bookmark-filter', 'bookmark-application-type-filter', 'bookmark-company-type-filter']) get('#' + id).value = 'other';
  click('#filter-clear');
  assert.equal(get('#bookmark-active-filters').hidden, true);
  assert.equal(ctx.getVisibleBookmarks(records).length, 3);
  assert.deepEqual([...ctx.bookmarkStageVisibility], ['submitted']);
});

test('Escape 先关日期再收起筛选，恢复全部阶段不会改动搜索', () => {
  const { ctx, get, click, escape, focused } = toolbar();
  const toggle = get('#bookmark-filter-toggle');
  click('#bookmark-filter-toggle');
  get('#bookmark-date-picker').hidden = false;
  escape(toggle);
  assert.equal(get('#bookmark-date-picker').hidden, true);
  assert.equal(get('#tracker-filters').hidden, false);
  escape(toggle);
  assert.equal(get('#tracker-filters').hidden, true);
  assert.equal(focused(), toggle);
  const inputs = [{ checked: false }, { checked: false }];
  const summary = {};
  get('#stage-picker-menu').querySelectorAll = () => inputs;
  get('#stage-picker').querySelector = () => ({ focus() { summary.focused = true; } });
  get('#bookmark-search').value = '岗位';
  ctx.bookmarkStageVisibility = new Set();
  click('#bookmark-reveal-stages');
  assert.ok(inputs.every(input => input.checked));
  assert.equal(ctx.bookmarkStageVisibility, null);
  assert.equal(get('#bookmark-search').value, '岗位');
  assert.equal(summary.focused, true);
});

test('看板保留公司链接、备注、分类、添加时间与换组菜单', () => {
  const ctx = vm.createContext({ bookmarkIconMarkup: () => '', daysSince: () => 5,
    BOOKMARK_STAGE_OPTIONS: B.STAGE_OPTIONS,
    BOOKMARK_COMPANY_TYPE_OPTIONS: B.COMPANY_TYPE_OPTIONS, BOOKMARK_APPLICATION_TYPE_OPTIONS: B.APPLICATION_TYPE_OPTIONS });
  vm.runInContext([
    source('function escapeHtml(', 'function getOptions('),
    source('const PIN_SVG =', 'function bookmarkDetailLabel('),
    source('function recordMenu(', 'function bookmarkGroupId('),
    source('function dateInputValue(', 'function parseDateInputValue(')
  ].join('\n'), ctx);
  const record = B.normalizeBookmark({ company: '<示例>', url: 'https://example.org', note: '备注',
    companyType: 'private', location: '杭州', createdAt: new Date(2026, 6, 2).getTime() });
  const card = ctx.renderCard(record);
  assert.match(card, /data-drag-card[^]*?stage-card-note-marker[^]*?data-card-drag-handle/);
  assert.match(card, /stage-card-title-link[^]*?&lt;示例&gt;[^]*?岗位待补充/);
  assert.match(card, /杭州[^]*?私企[^]*?datetime="2026-07-02"[^]*?5 天前/);
  assert.doesNotMatch(ctx.renderCard({ ...record, location: '' }), /stage-card-loc/);
  assert.match(card, /data-card-action="move"/);
  assert.match(card, /data-card-action="open"/);
  assert.match(card, /popover="manual"/);
  assert.match(css, /:has\(#bookmark-card-details:checked\)[^}]*data-drag-card[^}]*stage-card-loc[^}]*record-type-badges/);
  assert.doesNotMatch(css, /\.tracker-list[^{]*\{[^}]*overflow-x:\s*auto/);
  assert.doesNotMatch(css, /grid-template-rows: subgrid/);
});

test('Offer与看板点击空白处可编辑，点击公司链接和更多菜单不会误开详情', () => {
  const { ctx, clickTarget } = toolbar();
  const opened = [];
  ctx.openBookmarkEditor = id => opened.push(id);
  ctx.closeAllCardMenus = () => {};
  ctx.suppressCardClick = false;
  ctx.window = { innerHeight: 740 };
  for (const marker of ['[data-offer-card]', '[data-drag-card]']) {
    const card = { dataset: { id: 'record' } };
    const last = marker === '[data-offer-card]';
    const menu = { hidden: true, showPopover(){},offsetWidth:148,style: {}, classList: { add(k) { this[k] = true; }, remove(k) { this[k] = false; } },
      getBoundingClientRect: () => ({ left: last ? 12 : -20, bottom: last ? 860 : 450, height: 200 }) };
    const trigger = { parentElement: { querySelector: () => menu }, setAttribute(name, value) { this[name] = value; },
      getBoundingClientRect: () => ({ top: last ? 630 : 220, bottom: last ? 656 : 246, right: 240 }) };
    const target = kind => ({ closest(selector) {
      if (selector.includes(marker)) return card;
      if (kind === 'menu' && selector === '[data-card-menu]') return trigger;
      if (kind === 'link' && selector.split(', ').includes('a')) return this;
      return null;
    } });
    clickTarget(target('link'));
    clickTarget(target('menu'));
    assert.equal(menu.hidden, false);
    assert.equal(menu.classList['opens-above'], last);
    assert.equal(menu.style.translate, last ? '' : '28px 0');
    assert.equal(trigger['aria-expanded'], 'true');
    assert.equal(opened.length, 0);
    clickTarget(target('card'));
    assert.deepEqual(opened.splice(0), ['record']);
  }
});
