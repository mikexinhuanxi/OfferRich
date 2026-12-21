import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';

const app = await readFile(new URL('../app.js', import.meta.url), 'utf8');
const prepareSource = app.slice(app.indexOf('let viewDataReady ='), app.indexOf('function showView('));

test('首次按需初始化简历与日历，离开返回不会重建或覆盖草稿', () => {
  const calls = [];
  const context = vm.createContext(Object.fromEntries(['renderNav', 'render', 'renderResumeLibrary', 'syncDateRangeDisplay', 'renderDatePicker'].map(name => [name, () => calls.push(name)])));
  vm.runInContext(prepareSource, context);
  context.prepareView('resume');
  assert.deepEqual(calls, []);
  vm.runInContext('viewDataReady = true', context);
  for (const view of ['workbench', 'updates', 'about', 'groups', 'visualization']) context.prepareView(view);
  assert.deepEqual(calls, []);
  context.prepareView('resume'); context.prepareView('workbench'); context.prepareView('resume');
  assert.deepEqual(calls, ['renderNav', 'render', 'renderResumeLibrary']);
  context.prepareView('bookmarks'); context.prepareView('resume'); context.prepareView('bookmarks');
  assert.deepEqual(calls, ['renderNav', 'render', 'renderResumeLibrary', 'syncDateRangeDisplay', 'renderDatePicker']);
});

test('初始化渲染失败不会被标记成功，下次进入能够重试', () => {
  let attempts = 0;
  const context = vm.createContext({ renderNav() {}, renderResumeLibrary() {}, render() { if (++attempts === 1) throw new Error('render failed'); } });
  vm.runInContext(`${prepareSource}\nviewDataReady = true;`, context);
  assert.throws(() => context.prepareView('resume'), /render failed/);
  context.prepareView('resume'); context.prepareView('resume');
  assert.equal(attempts, 2);
});

test('隐藏投递页跳过卡片，分组页可独立响应数据更新', () => {
  let groupRenders = 0;
  const context = vm.createContext({ bookmarkGroupsView: { hidden: true }, bookmarkView: { hidden: true }, renderBookmarkGroupManager() { groupRenders++; } });
  vm.runInContext(app.slice(app.indexOf('function renderBookmarks()'), app.indexOf('function renderBookmarkGroupingHint(')), context);
  // 未提供卡片DOM；一旦访问隐藏卡片、布局或图标，本测试即抛异常。
  context.renderBookmarks(); assert.equal(groupRenders, 0);
  context.bookmarkGroupsView.hidden = false;
  context.renderBookmarks(); assert.equal(groupRenders, 1);
});

test('工作台首屏完成旧资料迁移与状态加载，但只渲染选中的视图', async () => {
  const calls = [];
  const local = { name: '本地简历草稿' };
  const context = vm.createContext({
    loadResumeLibrary: async () => ({ local }), loadProfile: async () => local,
    loadAttachments: async () => ({}), loadAiConfig: async () => null,
    loadBookmarks: async () => [{ id: 'saved' }], loadPendingUpdateLog: async () => null, loadBookmarkGroups: async () => [],
    ensureLibrary: library => library, selectResume: library => library, saveResumeLibrary: async () => calls.push('migration'),
    getActiveResume: library => ({ profile: library.local }), mergeStoredState: value => value,
    ATTACHMENT_DEFINITIONS: {}, aiEnabled: {}, aiAccessToken: {}, aiSaveStatus: {},
    localStorage: { getItem: () => 'workbench' }, window: { location: { hash: '' } },
    syncSaveStatusIdle() {}, syncBackToTop() {}, checkBookmarkFaviconPermission() {},
    renderNav: () => calls.push('resume nav'), render: () => calls.push('resume form'), renderResumeLibrary: () => calls.push('resume list'),
    syncDateRangeDisplay: () => calls.push('calendar'), renderDatePicker: () => calls.push('calendar'), renderBookmarks: () => calls.push('cards'),
    resumeLibrary: null, activeResumeId: null, state: null, bookmarks: [], bookmarkGroups: [], storedAiAccessToken: '', VIEW_STORAGE_KEY: 'view',
    showView: view => { calls.push(view); context.prepareView(view); }
  });
  vm.runInContext(prepareSource + app.slice(app.indexOf('async function boot()'), app.indexOf('const BACK_TO_TOP_THRESHOLD')), context);
  await context.boot();
  assert.deepEqual(calls, ['migration', 'workbench']);
  assert.equal(context.state.name, local.name);
  assert.equal(context.bookmarks[0].id, 'saved');
  context.showView('resume');
  assert.deepEqual(calls.slice(-4), ['resume', 'resume nav', 'resume form', 'resume list']);
});

test('浮窗注入不含更新历史，后台与设置页继续保留日志', async () => {
  const background = await readFile(new URL('../background.js', import.meta.url), 'utf8');
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const context = vm.createContext({});
  vm.runInContext(background.slice(background.indexOf('const SCRIPT_FILES'), background.indexOf('const AI_CONFIG_KEY')) + '\nglobalThis.files = SCRIPT_FILES;', context);
  assert.equal(context.files.length, 16);
  assert.ok(context.files.indexOf('content/recruitment-systems.js') >= 0);
  assert.ok(context.files.indexOf('content/recruitment-systems.js') < context.files.indexOf('content/content.js'));
  assert.ok(!context.files.includes('update-log.js'));
  assert.ok(context.files.indexOf('bookmark-notes.js') < context.files.indexOf('content/floating-ui.js'));
  assert.match(background, /importScripts\("jev-mapping.js", "update-log.js"/);
  assert.match(html, /src="\.\/update-log.js"/);
});

test('介绍页只在显示期间监听与绘制，切走后释放画布，返回只启动一次', async () => {
  const view = { hidden: true };
  const handlers = new Map(), frames = new Map();
  const events = {
    addEventListener: (type, fn) => handlers.set(type, fn),
    removeEventListener(type, fn) { assert.equal(handlers.get(type), fn); handlers.delete(type); }
  };
  const hero = { ...events, clientWidth: 600, clientHeight: 400 };
  let sync, id = 0, draws = 0;
  const ctx = { setTransform() {}, clearRect() { draws++; }, createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} };
  const canvas = { style: {}, closest: () => hero, getContext: () => ctx };
  const item = { dataset: { depth: 24 }, style: {} };
  vm.runInNewContext(await readFile(new URL('../about-effects.js', import.meta.url), 'utf8'), {
    document: { getElementById: name => ({ 'view-about': view, 'about-canvas': canvas })[name], querySelectorAll: () => [item] },
    window: events, MutationObserver: class {
      constructor(fn) { sync = fn; }
      observe(target, options) { assert.equal(target, view); assert.ok(options.attributeFilter.includes('hidden')); }
    },
    requestAnimationFrame(fn) { frames.set(id, fn); return id++; }, cancelAnimationFrame: key => frames.delete(key)
  });
  assert.equal(frames.size + handlers.size, 0);
  view.hidden = false; sync(); sync();
  assert.equal(frames.size, 1);
  const draw = frames.get(0); frames.delete(0); draw();
  assert.equal(draws, 1);
  assert.match(item.style.transform, /translate3d/);
  view.hidden = true; sync();
  assert.equal(frames.size + handlers.size, 0);
  assert.equal(canvas.width + canvas.height, 0);
  assert.equal(item.style.transform, '');
  view.hidden = false; sync();
  assert.equal(canvas.width, 600);
  assert.equal(handlers.size, 3);
  assert.equal(frames.size, 1);
});
