import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import '../company-bookmarks.js';

const app = await readFile(new URL('../app.js', import.meta.url), 'utf8');
const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const css = await readFile(new URL('../styles.css', import.meta.url), 'utf8');
const { STAGE_OPTIONS, PHASE_OPTIONS, normalizeBookmark, filterBookmarks, groupBookmarks, exportBookmarksCsv } = globalThis.OfferCompanyBookmarks;
const fixtures = () => [
  { id: 'a', company: '进行公司', stage: 'interview', phase: 'active' },
  { id: 'b', company: '结束公司', stage: 'submitted', phase: 'ended' },
  { id: 'c', company: '归档公司', stage: 'assessment', phase: 'archived' },
  { id: 'oa', company: '<获录公司>', position: '<算法工程师>', stage: 'offer', phase: 'active', companyType: 'private' },
  { id: 'oe', company: '已结束录用', stage: 'offer', phase: 'ended' },
  { id: 'or', company: '已归档录用', stage: 'offer', phase: 'archived' }
].map((record) => normalizeBookmark({ ...record, createdAt: 100, updatedAt: 200 }));
const node = () => ({ querySelectorAll:()=>[],classList:{toggle(){}},hidden: false, textContent: '', innerHTML: '', value: '', style: { setProperty() {} }, replaceChildren() { this.innerHTML = ''; } });
function harness() {
  const bodyClasses = new Set();
  const context = vm.createContext({
    bodyClasses,
    bookmarks: fixtures(), bookmarkGroups: [], bookmarkPhase: 'active', bookmarkViewMode: 'board', bookmarkStageVisibility: null,
    bookmarkView: { classList: { toggle() {} } },
    bookmarkGroupsView: { hidden: true }, waitingOption:node(), trackerReturn:node(), followReturn:null, waitingBuckets:node(),
    expandedFollowStages:new Set(),renderCard:card=>`<article data-id="${card.id}"></article>`,
    document: { body: { classList: { toggle(name, enabled) { enabled ? bodyClasses.add(name) : bodyClasses.delete(name); } } } },
    BOOKMARK_STAGE_OPTIONS: STAGE_OPTIONS, BOOKMARK_PHASE_OPTIONS: PHASE_OPTIONS,
    BOOKMARK_BOARD_STAGES: STAGE_OPTIONS.filter(option => option.value !== 'offer'), filterBookmarks, groupBookmarks,
    bookmarkDateRange: () => ({ from: 0, to: 0 }),
    bookmarkSearch: node(), bookmarkFilter: node(), bookmarkCompanyTypeFilter: node(), bookmarkApplicationTypeFilter: node(),
    bookmarkFrom: node(), bookmarkTo: node(), bookmarkActiveFilters: node(), bookmarkFilterChips: node(),
    bookmarkFilterCount: node(), bookmarkRevealStages: node(),
    bookmarkCount: node(), bookmarkOfferCount: node(), bookmarkResult: node(), stageVisibleCount: node(),
    bookmarkOffers: node(), bookmarkBoard: node(), bookmarkBoardArea: node(),
    bookmarkStagePicker: node(), bookmarkViewModes: node(), bookmarkDragHint: node(), bookmarkGroupingHint: node(),
    renderBookmarkGroupManager() {}, renderBookmarkGroupingHint() {},
    renderBookmarkGroups: rows => rows.flatMap(row => row.cards.map(card => card.id)).join(","),
    bookmarkIconMarkup: () => '<span class="icon"></span>', cardMenuMarkup: () => '<div class="card-menu"></div>',
    bookmarkTypeBadges: () => '', PIN_SVG: '<svg></svg>'
  });
  vm.runInContext(app.slice(app.indexOf('function escapeHtml('), app.indexOf('function getOptions(')), context);
  vm.runInContext(app.slice(app.indexOf('const bookmarkFilterFields ='), app.indexOf('const stageVisibleCount =')), context);
  vm.runInContext(app.slice(app.indexOf('function bookmarkMatchesTab('), app.indexOf('function exportDateStamp(')), context);
  vm.runInContext(app.slice(app.indexOf('function offerWheatMarkup('), app.indexOf('function bookmarkDateRange(')), context);
  vm.runInContext(app.slice(app.indexOf('function stageBadge('), app.indexOf('function stageSelectMarkup(')), context);
  vm.runInContext(app.slice(app.indexOf('function renderBoardColumn('), app.indexOf('function offerWheatMarkup(')), context);
  vm.runInContext(app.slice(app.indexOf('function renderBookmarks()'), app.indexOf('function renderBookmarkGroupingHint(')), context);
  vm.runInContext(app.slice(app.indexOf('function setTrackerMode('), app.indexOf('function bindPersonalTable(')), context);
  return context;
}

test('Offer为独立视图，按阶段收纳所有旧录用记录，三个生命周期不重复展示Offer', () => {
  const context = harness();
  const expected = { active: ['a'], ended: ['b'], archived: ['c'], offer: ['oa', 'oe', 'or'] };
  const seen = [];
  for (const [tab, ids] of Object.entries(expected)) {
    context.bookmarkPhase = tab;
    const actual = Array.from(context.getVisibleBookmarks(), record => record.id);
    assert.deepEqual(actual.sort(), ids);
    seen.push(...actual);
  }
  assert.equal(new Set(seen).size, fixtures().length);
  assert.equal(PHASE_OPTIONS.some(option => option.value === 'offer'), false);
  assert.equal(STAGE_OPTIONS.some(option => option.value === 'offer'), true);
});

test('完整看板渲染五栏，切换到跟进看板时 Offer 保持独立', () => {
  const context = harness();
  const calls = [];
  context.groupBookmarks = (...args) => {
    const groups = groupBookmarks(...args);
    calls.push(groups);
    return groups;
  };
  context.renderBookmarkGroupingHint = groups => assert.equal(groups, calls.at(-1));
  context.renderBookmarks();
  assert.equal(calls.length, 1);
  assert.match(context.bookmarkBoard.innerHTML, /data-drop-stage="interview"[^]*?<b>1<\/b>[^]*?class="board-col-body">a<\/div>/);
  assert.equal((context.bookmarkBoard.innerHTML.match(/data-drop-stage=/g) || []).length, 5);
  assert.doesNotMatch(context.bookmarkBoard.innerHTML, /data-drop-stage="offer"/);
  assert.equal(context.stageVisibleCount.textContent, '5');
  assert.equal(context.bookmarkCount.textContent, '1');
  assert.equal(context.bookmarkOfferCount.textContent, '3');
  context.setTrackerMode('follow');
  assert.equal(calls.length, 2);
  assert.match(context.bookmarkBoard.innerHTML, /data-follow-stage="interview"/);
  assert.doesNotMatch(context.bookmarkBoard.innerHTML, /data-drop-stage="offer"/);
});

test('跟进看板点击数量查看本机该阶段卡片，返回保留搜索及原阶段', () => {
  const context = harness();
  context.bookmarkSearch.value = '公司';
  context.bookmarks.push(normalizeBookmark({ id: 'extra', company: '测试公司', stage: 'submitted', phase: 'active' }));
  context.setTrackerMode('board', 'submitted');
  assert.equal(context.trackerReturn.hidden, false);
  assert.equal(context.bookmarkFilter.value, 'submitted');
  assert.equal(context.stageVisibleCount.textContent, '1');
  assert.deepEqual(Array.from(context.getVisibleBookmarks(), row => row.id), ['extra']);
  assert.match(context.bookmarkBoard.innerHTML, /class="board-col-body">extra/);
  context.setTrackerMode('follow');
  assert.equal(context.trackerReturn.hidden, true);
  assert.equal(context.bookmarkFilter.value, '');
  assert.equal(context.bookmarkSearch.value, '公司');
  assert.equal(context.getVisibleBookmarks().length, 2);
  context.bookmarkFilter.value = 'interview';
  context.setTrackerMode('board', 'interview');
  context.setTrackerMode('follow');
  assert.equal(context.bookmarkFilter.value, 'interview');
  context.setTrackerMode('board', 'interview');
  context.bookmarkFilter.value = 'assessment';
  context.setTrackerMode('board');
  assert.equal(context.bookmarkFilter.value, 'assessment');
});

test('Offer忽略其他阶段筛选并沿用搜索和企业类型过滤，导出同一结果', () => {
  const context = harness();
  context.bookmarkPhase = 'offer';
  context.bookmarkFilter.value = 'interview';
  context.bookmarkSearch.value = '算法';
  context.bookmarkCompanyTypeFilter.value = 'private';
  const result = context.getVisibleBookmarks();
  assert.deepEqual(Array.from(result, record => record.id), ['oa']);
  const csv = exportBookmarksCsv(Array.from(result));
  assert.match(csv, /<算法工程师>/);
  assert.doesNotMatch(csv, /进行公司|已结束录用|已归档录用/);
  context.renderBookmarks();
  assert.equal(context.bookmarkFilterCount.textContent, '2');
  assert.doesNotMatch(context.bookmarkFilterChips.innerHTML, /data-remove-filter="stage"/);
  context.bookmarkPhase = 'active';
  context.renderBookmarks();
  assert.equal(context.bookmarkFilterCount.textContent, '3');
  assert.match(context.bookmarkFilterChips.innerHTML, /data-remove-filter="stage"/);
});

test('看板收起阶段时标明隐藏结果，导出仍采用全部匹配记录', () => {
  const context = harness();
  context.bookmarkStageVisibility = new Set(['submitted']);
  context.renderBookmarks();
  assert.equal(context.bookmarkResult.textContent, '1 个结果');
  assert.equal(context.bookmarkActiveFilters.hidden, true);
  assert.equal(context.bookmarkRevealStages.hidden, false);
  assert.match(context.bookmarkRevealStages.textContent, /1 条结果在隐藏列中/);
  assert.doesNotMatch(context.bookmarkBoard.innerHTML, /data-drop-stage="interview"/);
  assert.match(exportBookmarksCsv(context.getVisibleBookmarks()), /进行公司/);
  context.setTrackerMode('follow');
  assert.equal(context.bookmarkStagePicker.hidden, false);
  assert.equal(context.bookmarkRevealStages.hidden, false);
  assert.doesNotMatch(context.bookmarkBoard.innerHTML, /data-follow-stage="interview"/);
  context.setTrackerMode('board');
  context.bookmarkStageVisibility = null;
  context.renderBookmarks();
  assert.equal(context.bookmarkRevealStages.hidden, true);
  assert.match(context.bookmarkBoard.innerHTML, /data-drop-stage="interview"/);
});

test('无分组时两种看板共用空状态，区分尚无投递和筛选无结果', () => {
  const context = harness();
  for (const [records, text] of [[[], '还没有投递记录'], [fixtures(), '没有匹配的投递记录']]) {
    context.bookmarks = records;
    context.bookmarkSearch.value = '不存在的公司';
    context.bookmarkViewMode = 'board';
    context.renderBookmarks();
    const board = context.bookmarkBoard.innerHTML;
    assert.ok(board.includes(text));
    context.bookmarkViewMode = 'follow';
    context.renderBookmarks();
    assert.equal(context.bookmarkBoard.innerHTML, board);
  }
  context.bookmarkViewMode = 'board';
  context.bookmarkGroups = [{ id: 'a', name: '目标公司', bookmarkIds: [] }];
  context.renderBookmarks();
  assert.match(context.bookmarkBoard.innerHTML,/没有匹配的投递记录/);
});

test('Offer渲染金色麦穗岗位卡片，隐藏分组和视图控件，切回恢复', () => {
  const context = harness();
  context.bookmarkPhase = 'offer';
  context.renderBookmarks();
  assert.equal(context.bookmarkOffers.hidden, false);
  assert.equal(context.bodyClasses.has('offer-page-active'), true);
  assert.equal(context.bookmarkBoardArea.hidden, true);
  assert.equal(context.bookmarkStagePicker.hidden, true);
  assert.equal(context.bookmarkViewModes.hidden, true);
  assert.equal(context.bookmarkGroupingHint.hidden, true);
  assert.equal(context.bookmarkFilter.hidden, true);
  assert.match(context.bookmarkOffers.innerHTML, /offer-wheat/);
  assert.match(context.bookmarkOffers.innerHTML, /&lt;算法工程师&gt;/);
  assert.match(context.bookmarkOffers.innerHTML, /&lt;获录公司&gt;/);
  assert.doesNotMatch(context.bookmarkOffers.innerHTML, /bookmark-card-group|data-group-toggle|board-col|<算法工程师>/);
  assert.equal((context.bookmarkOffers.innerHTML.match(/data-offer-card/g) || []).length, 3);
  assert.match(context.bookmarkOffers.innerHTML, /data-bookmark-edit="oa"/);
  context.bookmarkPhase = 'active';
  context.renderBookmarks();
  assert.equal(context.bookmarkOffers.hidden, true);
  assert.equal(context.bodyClasses.has('offer-page-active'), false);
  assert.equal(context.bookmarkOffers.innerHTML, '');
  assert.equal(context.bookmarkStagePicker.hidden, false);
  assert.equal(context.bookmarkFilter.hidden, false);
  assert.equal(context.bookmarkBoardArea.hidden, false);
});

test('Offer空状态正常展示，独立页签在归档后且可作为拖入目标', () => {
  const context = harness();
  context.bookmarkPhase = 'offer';
  context.bookmarkSearch.value = '没有匹配项';
  context.renderBookmarks();
  assert.match(context.bookmarkOffers.innerHTML, /offer-showcase-empty/);
  assert.doesNotMatch(context.bookmarkOffers.innerHTML, /data-offer-card/);
  assert.ok(html.indexOf('data-phase-tab="offer"') > html.indexOf('data-phase-tab="archived"'));
  assert.match(html, /data-phase-tab="offer"[^>]*data-drop-stage="offer"/);
});

test('仅右侧弧形或Offer页签可归类，普通看板空白及其他页面不是Offer落点', () => {
  const context = harness();
  vm.runInContext(app.slice(app.indexOf('function bookmarkDropTarget('), app.indexOf('function clearDragState(')), context);
  const outside = {};
  const tab = { dataset: { dropStage: 'offer' } };
  const right = { dataset: { dropStage: 'offer', offerEdge: 'right' } };
  const column = { dataset: { dropStage: 'interview' } };
  const target = (stage, area) => ({ closest: selector => selector === '[data-drop-stage]' ? stage : area });
  assert.equal(context.bookmarkDropTarget(target(null, outside)), null);
  assert.equal(context.bookmarkDropTarget(target(right, null)).stage, 'offer');
  assert.equal(context.bookmarkDropTarget(target(tab, null)).stage, 'offer');
  assert.equal(context.bookmarkDropTarget(target(column, outside)).stage, 'interview');
  assert.equal(context.bookmarkDropTarget(target(null, null)), null);
  assert.deepEqual([...html.matchAll(/data-offer-edge="([^"]+)"/g)].map(match => match[1]), ['right']);
});

function transitionHarness({ supported = true, reduced = false, deferUpdate = false, failStart = false } = {}) {
  const transitions = [];
  const animations = [];
  const properties = new Map();
  let renders = 0;
  const defer = () => {
    let resolve, reject;
    const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
    return { promise, resolve, reject };
  };
  const tabs = ['active', 'ended', 'archived', 'offer'].map(phase => ({
    dataset: { phaseTab: phase }, attributes: {}, classList: { toggle() {} },
    setAttribute(name, value) { this.attributes[name] = value; },
    getBoundingClientRect: () => ({ left: 360, top: 140, width: 80, height: 40 })
  }));
  const context = vm.createContext({
    bookmarkPhase: 'active', bookmarkView: { querySelectorAll: () => tabs },
    window: { innerWidth: 1200, innerHeight: 800, matchMedia: () => ({ matches: reduced }) },
    CSS: { supports: () => true },
    document: {
      documentElement: {
        style: { setProperty(name, value) { properties.set(name, value); }, removeProperty(name) { properties.delete(name); } },
        animate() { animations.push(true); throw Error("首帧动效必须由CSS创建"); }
      },
      startViewTransition: supported ? options => {
        if (failStart) throw Error('API unavailable in current context');
        const ready = defer(), finished = defer();
        const item = { options, ready, finished, skipped: 0, initialStyles: new Map(properties) };
        const native = { ready: ready.promise, finished: finished.promise, skipTransition() { item.skipped++; ready.reject(Error('skipped')); finished.resolve(); } };
        transitions.push(item);
        if (!deferUpdate) options.update();
        return native;
      } : undefined
    },
    renderBookmarks() { renders++; }
  });
  vm.runInContext(app.slice(app.indexOf('let bookmarkPhaseTransition = null;'), app.indexOf('function bookmarkMatchesTab(')), context);
  return { context, tabs, transitions, animations, properties, renders: () => renders };
}
const flushTransitions = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };

test('原生圆形切换以Offer按钮中心出发，半径覆盖最远视口角落', async () => {
  const { context, tabs, transitions, animations, properties, renders } = transitionHarness();
  const done = context.switchBookmarkPhase(tabs[3]);
  assert.equal(context.bookmarkPhase, 'offer');
  assert.equal(renders(), 1);
  context.switchBookmarkPhase(tabs[3]);
  assert.equal(transitions.length, 1);
  assert.deepEqual(Array.from(transitions[0].options.types), ['offer-reveal']);
  const initial = transitions[0].initialStyles;
  assert.equal(initial.get('--offer-transition-x'), '400px');
  assert.equal(initial.get('--offer-transition-y'), '160px');
  assert.ok(parseFloat(initial.get('--offer-transition-radius')) >= Math.hypot(800, 640));
  transitions[0].ready.resolve();
  await flushTransitions();
  assert.equal(animations.length, 0);
  assert.equal(properties.size, 3);
  transitions[0].finished.resolve();
  await done;
  assert.equal(properties.size, 0);
  context.switchBookmarkPhase(tabs[3]);
  assert.equal(transitions.length, 1);
  assert.equal(tabs[3].attributes['aria-pressed'], 'true');
});

test('减少动态效果或不支持View Transition时直接切换，功能照常', () => {
  for (const options of [{ reduced: true }, { supported: false }, { failStart: true }]) {
    const { context, tabs, transitions, animations, properties, renders } = transitionHarness(options);
    context.switchBookmarkPhase(tabs[3]);
    assert.equal(context.bookmarkPhase, 'offer');
    assert.equal(renders(), 1);
    assert.equal(transitions.length, 0);
    assert.equal(animations.length, 0);
    assert.equal(properties.size, 0);
  }
});

test('快速改选其他分类会取消旧快照，迟到的Offer更新不会覆盖新选择', async () => {
  const { context, tabs, transitions, animations, renders } = transitionHarness({ deferUpdate: true });
  const done = context.switchBookmarkPhase(tabs[3]);
  assert.equal(context.bookmarkPhase, 'active');
  context.switchBookmarkPhase(tabs[1]);
  transitions[0].options.update();
  await done;
  await flushTransitions();
  assert.equal(context.bookmarkPhase, 'ended');
  assert.equal(renders(), 1);
  assert.equal(transitions[0].skipped >= 1, true);
  assert.equal(animations.length, 0);
});

test('原生快照失败时跳过动画且只应用一次Offer状态', async () => {
  const { context, tabs, transitions, properties, renders } = transitionHarness();
  const done = context.switchBookmarkPhase(tabs[3]);
  transitions[0].ready.reject(Error('snapshot unavailable'));
  await flushTransitions();
  await done;
  assert.equal(context.bookmarkPhase, 'offer');
  assert.equal(renders(), 1);
  assert.equal(transitions[0].skipped, 1);
  assert.equal(properties.size, 0);
});

test('离开Offer时金色旧快照向所点分类标题中心收束，三个分类各用自己的圆心', async () => {
  for (const [index, phase] of ['active', 'ended', 'archived'].entries()) {
    const { context, tabs, transitions, animations } = transitionHarness();
    context.bookmarkPhase = 'offer';
    tabs[index].getBoundingClientRect = () => ({ left: 80 + index * 120, top: 140, width: 80, height: 40 });
    const done = context.switchBookmarkPhase(tabs[index]);
    assert.equal(context.bookmarkPhase, phase);
    assert.deepEqual(Array.from(transitions[0].options.types), ['offer-conceal']);
    transitions[0].ready.resolve();
    await flushTransitions();
    const x = 120 + index * 120;
    const initial = transitions[0].initialStyles;
    assert.equal(initial.get('--offer-transition-x'), `${x}px`);
    assert.equal(initial.get('--offer-transition-y'), '160px');
    assert.ok(parseFloat(initial.get('--offer-transition-radius')) >= Math.hypot(1200 - x, 640));
    assert.equal(animations.length, 0);
    transitions[0].finished.resolve();
    await done;
  }
});

test('收束中再次点击Offer可立即反向展开，旧收束结束不会清掉新动画', async () => {
  const { context, tabs, transitions, animations, properties } = transitionHarness();
  context.bookmarkPhase = 'offer';
  const leaving = context.switchBookmarkPhase(tabs[1]);
  const entering = context.switchBookmarkPhase(tabs[3]);
  assert.equal(transitions.length, 2);
  assert.equal(transitions[0].skipped, 1);
  assert.equal(context.bookmarkPhase, 'offer');
  transitions[0].options.update();
  await leaving;
  context.switchBookmarkPhase(tabs[3]);
  assert.equal(transitions.length, 2);
  transitions[1].ready.resolve();
  await flushTransitions();
  assert.equal(animations.length, 0);
  assert.equal(properties.size, 3);
  assert.equal(properties.get('--offer-transition-x'), transitions[1].initialStyles.get('--offer-transition-x'));
  transitions[1].finished.resolve();
  await entering;
  assert.equal(context.bookmarkPhase, 'offer');
});

// 该缺陷发生在快照首帧，Node生命周期测试之外还需约束实际CSS，不能只验证ready后的参数。
test('Offer首帧由CSS裁切且快照层级明确，首尾保持至原生快照销毁', () => {
  const rule = selector => {
    const start = css.indexOf(selector + ' {');
    assert.ok(start >= 0, selector);
    return css.slice(start, css.indexOf('}', start) + 1);
  };
  const reveal = rule('html:active-view-transition-type(offer-reveal)::view-transition-new(root)');
  assert.match(reveal, /z-index: 1/);
  assert.match(reveal, /clip-path: circle\(0px at var\(--offer-transition-x\) var\(--offer-transition-y\)\)/);
  assert.match(reveal, /animation: offer-page-reveal 620ms cubic-bezier\([^)]+\) both/);
  assert.match(rule('html:active-view-transition-type(offer-reveal)::view-transition-old(root)'), /z-index: 0/);
  assert.match(css, /@keyframes offer-page-reveal\s*\{\s*from \{ clip-path: circle\(0px/);
  assert.match(css, /@keyframes offer-page-conceal\s*\{[\s\S]*?to \{ clip-path: circle\(0px/);
  assert.match(css, /animation: offer-page-conceal 620ms cubic-bezier\([^)]+\) both/);
  assert.doesNotMatch(app.slice(app.indexOf('function switchBookmarkPhase('), app.indexOf('function bookmarkMatchesTab(')), /\.animate\(/);
});

test('取消切换移除临时圆心和半径，过期ready拒绝不会跳过新快照', async () => {
  const { context, tabs, transitions, properties } = transitionHarness();
  const first = context.switchBookmarkPhase(tabs[3]);
  const second = context.switchBookmarkPhase(tabs[1]);
  await first;
  await flushTransitions();
  assert.equal(transitions[1].skipped, 0);
  assert.equal(properties.size, 3);
  context.cancelBookmarkPhaseTransition();
  await second;
  assert.equal(properties.size, 0);
});
