import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import '../update-log.js';
const app = await readFile(new URL('../app.js', import.meta.url), 'utf8');
const page = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const { getReleaseHistory, getReleaseHighlights, getUpdateLog } = globalThis.OfferUpdateLog;
const releaseSource = app.slice(app.indexOf('function releaseHistoryMarkup('), app.indexOf('const WORK_MAILBOX_STORAGE_KEY'));
const highlightVersions = () => getReleaseHighlights().flatMap(item =>
  item.version ? [item.version] : item.platforms.map(platform => platform.version));

test('逐版本日志按数字倒序、无重复，包含早期与当前记录', () => {
  const logs = getReleaseHistory();
  assert.deepEqual(logs.slice(0, 17).map(log => log.version), ['1.49.0', '1.48.1', '1.48.0', '1.47.0', '1.46.2', '1.46.1', '1.46.0', '1.45.0', '1.44.1', '1.44.0', '1.43.0', '1.42.0', '1.41.0', '1.40.2', '1.40.1', '1.40.0', '1.39.0']);
  assert.ok(logs.some(log => log.version === '1.24.0'));
  assert.ok(!logs.some(log => log.version === '1.16.1'));
  assert.doesNotMatch([logs[0].title, logs[0].summary, ...logs[0].items].join('\n'), /待发布|尚未发布/);
  assert.equal(logs.at(-1).version, '0.5.0');
  assert.equal(new Set(logs.map(log => log.version)).size, logs.length);
  for (let i = 1; i < logs.length; i++) {
    assert.ok(logs[i - 1].version.localeCompare(logs[i].version, 'en', { numeric: true }) > 0);
  }
  for (const log of logs) {
    assert.match(log.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(log.title && log.summary && log.items.length);
  }
  for (const version of ['0.6.0', '1.0.0', '1.0.1', '1.0.2', '1.1.0', '1.9.0', '1.10.7', '1.13.5', '1.14.0']) {
    assert.ok(logs.some(log => log.version === version));
  }
  assert.match(logs.find(log => log.version === '1.0.2').summary, /未.*对外发布/);
});

test('重点功能标明适配范围和开启条件，相关版本可查，不累加进升级弹窗', () => {
  const highlights = getReleaseHighlights();
  const byTitle = new Map(highlights.map(item => [item.title, item]));
  assert.equal(byTitle.size, highlights.length);
  const ready = byTitle.get('在线简历');
  assert.equal(ready.status, '已适配');
  assert.deepEqual(ready.platforms.map(({ name, version }) => [name, version]), [
    ['用友大易 Hotjob 简历', '1.49.0'], ['国聘个人中心', '1.44.0']
  ]);
  assert.equal(ready.description, undefined);
  const ongoing = byTitle.get('企业网申表单');
  assert.equal(ongoing.status, '正在适配');
  assert.match(ongoing.description, /部分表单.*核对/);
  assert.match(getUpdateLog(ongoing.version).items.join(''), /北森.*智联.*应届生.*前程无忧/);
  assert.equal(byTitle.get('飞书多维表格').status, '已接入');
  assert.match(byTitle.get('飞书多维表格').description, /普通空白表.*确认开启.*双向同步/);
  assert.equal(byTitle.get('好友岗位共享').status, '可选开启');
  assert.match(byTitle.get('好友岗位共享').description, /岗位共享.*单独.*共享表.*公司/);
  const current = getUpdateLog(getReleaseHistory()[0].version);
  for (const version of highlightVersions()) assert.ok(getUpdateLog(version).date);
  for (const { description } of highlights) {
    if (description) assert.ok(!JSON.stringify(current).includes(description));
  }
  ready.platforms[0].name = '改写';
  assert.equal(getReleaseHighlights()[0].platforms[0].name, '用友大易 Hotjob 简历');
});

test('适配进度按状态展示七个本地平台标识及文字名称，好友共享使用独立图标', () => {
  const ctx = vm.createContext({ escapeHtml: String });
  vm.runInContext(releaseSource, ctx);
  const html = ctx.releaseHighlightsMarkup(getReleaseHighlights());
  const cards = html.split('<li class="release-highlight').slice(1);
  assert.deepEqual(cards.map(card => card.match(/data-status="([^"]+)"/)[1]),
    ['已适配', '正在适配', '已接入', '可选开启']);
  for (const card of cards.slice(0, 2)) assert.match(card, /<ul class="release-platforms">/);
  assert.doesNotMatch(cards[0], /<p\b|<small\b|undefined/);
  assert.match(cards[0], /data-release-version="1\.49\.0"[^>]*>.*dayee\.png.*用友大易 Hotjob 简历/);
  assert.match(cards[0], /data-release-version="1\.44\.0"[^>]*>.*guopin\.png.*国聘个人中心/);
  assert.match(cards[2], /feishu\.png[\s\S]*?飞书多维表格/);
  assert.match(cards[3], /<svg [\s\S]*好友岗位共享/);
  const platforms = [...cards[1].matchAll(/<li>.*?\/([\w-]+)\.png"[^>]*><\/span><span>([^<]+)<\/span><\/li>/g)];
  assert.deepEqual(platforms.map(([, logo, name]) => [logo, name]), [
    ['beisen', '北森'], ['zhaopin', '智联定制'], ['yingjiesheng', '应届生'], ['51job', '前程无忧']
  ]);
  assert.equal((html.match(/<img /g) || []).length, 7);
  assert.equal((html.match(/<img src="assets\/platform-logos\/[\w-]+\.png" alt=""/g) || []).length, 7);
});

test('重点功能先于可折叠的版本说明和历史列表，标题、状态和按钮属性都转义', () => {
  const view = page.slice(page.indexOf('id="view-updates"'), page.indexOf('id="view-about"'));
  assert.match(view, /id="release-highlights-title" tabindex="-1".*重点功能/);
  assert.match(view, /data-release-version="">最新日志[\s\S]*id="release-highlight-list"[\s\S]*<details class="release-version-guide">\s*<summary[\s\S]*id="release-history-list"/);
  const ctx = vm.createContext({});
  vm.runInContext(app.slice(app.indexOf('function escapeHtml('), app.indexOf('function getOptions(')) + releaseSource, ctx);
  const html = ctx.releaseHighlightsMarkup([{
    title: '<a>', status: '"<img>', version: '" onclick="x', description: '<script>', logo: 'https://example.org/a.png',
    platforms: [{ name: '<b>测试</b>', logo: '__proto__', version: '" onclick="x' }, { name: '未知', logo: '../local' }]
  }]);
  assert.match(html, /&lt;a&gt;/);
  assert.match(html, /data-status="&quot;&lt;img&gt;"/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /data-release-version="&quot; onclick=&quot;x"/);
  assert.match(html, /&lt;b&gt;测试&lt;\/b&gt;/);
  assert.doesNotMatch(html, /<a>|<img\b|<script>|" onclick="|example\.org/);
});

test('历史页与弹窗使用单版本内容且返回数据不能改写原记录', () => {
  const logs = getReleaseHistory();
  const education = logs.find(log => log.version === '1.9.0');
  assert.equal(education.items.length, 2);
  assert.ok(education.items.every(item => !/^1\./.test(item)));
  assert.ok(!education.items.some(item => item.includes('CSV')));
  const latest = logs[0];
  latest.items.push('外部改写'); latest.title = '改写';
  assert.ok(!getReleaseHistory()[0].items.includes('外部改写'));
  assert.notEqual(getReleaseHistory()[0].title, '改写');
  for (const log of getReleaseHistory()) {
    assert.deepEqual(getUpdateLog(log.version), log);
  }
  assert.ok(!getUpdateLog('1.15.1').items.some(item => item.includes('Jev')));
  assert.equal(getUpdateLog('1.15.1').items.length, 2);
  assert.equal(getUpdateLog('unknown').version, 'unknown');
});

test('更新日志与分组设置视图独立切换和保存，离开时恢复简历操作', () => {
  const views = Object.fromEntries(['resume', 'bookmarks', 'groups', 'visualization', 'about', 'updates', 'workbench'].map(name => [name, { hidden: true }]));
  const saved = []; const tabs = Object.keys(views).filter(name => name !== 'groups').map(name => ({ dataset: { viewTab: name }, setAttribute(key, value) { this[key] = value; }, removeAttribute(key) { delete this[key]; }, classList: { toggle(_class, active) { this.active = active; } } }));
  const location = { hash: '' };
  let groupsRendered = 0;
  const bodyClasses = new Set();
  let cancelled = 0;
  const context = vm.createContext({ document: { body: { classList: { toggle(name, enabled) { enabled ? bodyClasses.add(name) : bodyClasses.delete(name); } } } }, viewTabs: tabs,
    viewResume: views.resume, viewBookmarks: views.bookmarks, viewVisualization: views.visualization, viewAbout: views.about, viewUpdates: views.updates, viewWorkbench: views.workbench,
    bookmarkGroupsView: views.groups, window: { location, history: { replaceState(_state, _title, hash) { location.hash = hash; } } },
    pageTitle: {}, pageEyebrow: {}, saveStatus: {}, saveButton: {}, scopeBadge: {}, workMailboxButton: {}, workMailboxSettingsButton: {}, workMailboxDialog: {}, bookmarks: [],
    localStorage: { setItem(key, value) { saved.push([key, value]); } },
    closeBookmarkDatePicker() {}, closeBookmarkEditor() {}, closeResumeModal() {}, closeResumeDatePickers() {},
    cancelBookmarkPhaseTransition() { cancelled++; }, bookmarkPhase: 'active', bookmarkStagePicker: { open: true },
    renderNav() {}, render() {}, renderResumeLibrary() {}, syncDateRangeDisplay() {}, renderDatePicker() {},
    renderBookmarks() {}, renderInsights() {}, renderReleaseHistory() {}, renderBookmarkGroupManager() { groupsRendered += 1; }
  });
  vm.runInContext(app.slice(app.indexOf('const VIEW_META ='), app.indexOf('function releaseHistoryMarkup(')), context);
  vm.runInContext('viewDataReady = true', context);
  context.showView('workbench');
  assert.equal(context.bookmarkStagePicker.open, false);
  assert.equal(views.workbench.hidden, false);
  assert.equal(context.pageEyebrow.textContent, 'LOCAL WORKSPACE');
  assert.equal(context.saveButton.hidden, true);
  assert.deepEqual(saved.at(-1), ['offerOptionsView', 'workbench']);
  context.showView('updates');
  assert.equal(context.workMailboxButton.hidden, true);
  for (const [name, view] of Object.entries(views)) assert.equal(view.hidden, name !== 'updates');
  assert.equal(context.saveButton.hidden, true);
  assert.equal(context.pageEyebrow.textContent, 'RELEASE NOTES');
  assert.equal(tabs.find(tab => tab.dataset.viewTab === 'updates').classList.active, true);
  assert.deepEqual(tabs.filter(tab => tab['aria-current'] === 'page').map(tab => tab.dataset.viewTab), ['updates']);
  assert.deepEqual(saved.at(-1), ['offerOptionsView', 'updates']);
  context.showView('resume');
  assert.equal(views.updates.hidden, true); assert.equal(views.resume.hidden, false);
  assert.equal(context.saveButton.hidden, false);
  context.showView('groups');
  assert.equal(context.workMailboxButton.hidden, false);
  for (const [name, view] of Object.entries(views)) assert.equal(view.hidden, name !== 'groups');
  assert.equal(context.pageTitle.textContent, 'OfferRich');
  assert.equal(context.pageEyebrow.textContent, 'APPLICATION GROUPS');
  assert.equal(location.hash, '#groups');
  assert.equal(groupsRendered, 1);
  assert.equal(tabs.find(tab => tab.dataset.viewTab === 'bookmarks').classList.active, true);
  assert.deepEqual(saved.at(-1), ['offerOptionsView', 'groups']);
  context.showView('bookmarks');
  assert.equal(context.workMailboxButton.hidden, false);
  assert.equal(views.groups.hidden, true);
  assert.equal(views.bookmarks.hidden, false);
  assert.equal(location.hash, '#bookmarks');
  context.showView('resume');
  assert.equal(location.hash, '#resume');
  assert.equal(context.workMailboxButton.hidden, true);
  context.bookmarkPhase = 'offer';
  context.showView('bookmarks');
  assert.equal(bodyClasses.has('offer-page-active'), true);
  context.showView('resume');
  assert.equal(bodyClasses.has('offer-page-active'), false);
  assert.ok(cancelled > 0);
});

test('历史页标出安装版本并转义所有日志文本', () => {
  const context = vm.createContext({ escapeHtml: value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;') });
  vm.runInContext(app.slice(app.indexOf('function releaseHistoryMarkup('), app.indexOf('function renderReleaseHistory()')), context);
  const html = context.releaseHistoryMarkup([{ version: '1.15.0', title: '<img>', date: '2026-10-05', summary: '<script>', items: ['<button>'] }], '1.15.0');
  assert.match(html, /当前版本/); assert.match(html, /is-current/);
  assert.match(html, /&lt;img&gt;/); assert.match(html, /&lt;script&gt;/); assert.match(html, /&lt;button&gt;/);
  assert.doesNotMatch(html, /<img>|<script>|<button>/);
  const currentHtml = context.releaseHistoryMarkup(getReleaseHistory().filter(log => log.version === '1.20.0'), '1.20.0');
  assert.match(currentHtml, /当前版本/);
  assert.match(currentHtml, /is-current/);
  assert.doesNotMatch(currentHtml, /待发布/);
  const previousHtml = context.releaseHistoryMarkup(getReleaseHistory().filter(log => log.version === '1.15.1'), '1.20.0');
  assert.doesNotMatch(previousHtml, /release-current-badge|is-current/);
});


test('旧累计弹窗记录重新读取当前安装版本，不显示旧条目', () => {
  const nodes = Object.fromEntries(['updateLogVersion', 'updateLogDate', 'updateLogTitle', 'updateLogSummary', 'updateLogList'].map(name => [name, {}]));
  let opens = 0;
  const context = vm.createContext({ ...nodes, getUpdateLog,
    extensionVersion: '1.20.0', updateLogModal: { open: false, showModal() { this.open = true; opens++; } },
    document: { body: { classList: { add() {} } } }, escapeHtml: value => String(value)
  });
  const start = app.indexOf('function showUpdateLog(');
  vm.runInContext(app.slice(start, app.indexOf('document.querySelectorAll(', start)), context);
  context.showUpdateLog({ version: '1.15.0', title: '旧标题', items: ['旧版累计条目'] });
  assert.equal(nodes.updateLogVersion.textContent, 'v1.20.0');
  assert.equal(nodes.updateLogTitle.textContent, getUpdateLog('1.20.0').title);
  assert.match(nodes.updateLogList.innerHTML, /登录账号/);
  assert.doesNotMatch(nodes.updateLogList.innerHTML, /旧版累计条目/);
  assert.equal(context.updateLogModal.open, true);
  context.showUpdateLog({ version: '1.15.0' });
  assert.equal(opens, 1);
});

test('按版本读取不命中原型属性，历史视图重复进入只构建一次', () => {
  assert.equal(getUpdateLog('__proto__').title, getUpdateLog('unknown').title);
  assert.deepEqual(getUpdateLog(' 1.9.0 '), getReleaseHistory().find(log => log.version === '1.9.0'));
  let renders = 0, highlightRenders = 0;
  const context = vm.createContext({
    releaseCurrentVersion: {}, extensionVersion: getReleaseHistory()[0].version, getReleaseHistory, getReleaseHighlights,
    releaseHighlightList: { set innerHTML(html) {
      for (const version of highlightVersions()) assert.ok(html.includes(`data-release-version="${version}"`));
      for (const { description } of getReleaseHighlights()) if (description) assert.ok(html.includes(description));
      highlightRenders++;
    } },
    releaseHistoryList: { set innerHTML(html) { assert.ok(html); this.firstElementChild = {}; renders++; } },
    escapeHtml: String
  });
  vm.runInContext(releaseSource, context);
  context.renderReleaseHistory(); context.renderReleaseHistory();
  assert.equal(renders, 1);
  assert.equal(highlightRenders, 1);
});

test('重点功能和最新日志都定位并聚焦对应文章，跳过空白区域和无效目标', () => {
  const events = [];
  const entry = version => ({
    focus(options) { assert.ok(options.preventScroll); events.push('focus ' + version); },
    scrollIntoView(options) { assert.equal(options.block, 'start'); events.push('scroll ' + version); }
  });
  const latest = getReleaseHistory()[0].version;
  const ctx = vm.createContext({
    releaseHistoryList: { firstElementChild: entry(latest) },
    document: { getElementById: id => headings.get(id) }, escapeHtml: String
  });
  vm.runInContext(releaseSource, ctx);
  const html = ctx.releaseHistoryMarkup(getReleaseHistory(), latest);
  const headings = new Map([...html.matchAll(/<article [^>]*tabindex="-1" aria-labelledby="(release-([^"]+))">[\s\S]*?<h3 id="\1">/g)]
    .map(([, id, version]) => [id, { closest: selector => selector === '.release-entry' && entry(version) }]));
  function click(releaseVersion) {
    ctx.jumpToRelease({ target: { closest: key =>
      key === '[data-release-version]' && releaseVersion != null ? { dataset: { releaseVersion } } : null
    } });
  }
  click(null); click('missing');
  assert.deepEqual(events, []);
  for (const version of [...highlightVersions(), '']) {
    click(version);
    assert.deepEqual(events.splice(0), ['focus ' + (version || latest), 'scroll ' + (version || latest)]);
  }
});

test('升级弹窗可直接查看重点功能，沿用关闭清理并保留默认确认操作', () => {
  const dialog = page.match(/<dialog id="update-log-modal"[\s\S]*?<\/dialog>/)[0];
  assert.match(dialog, /id="update-log-highlights">查看重点功能/);
  assert.match(dialog, /data-dialog-close autofocus>知道了/);
  const events = [], listeners = {};
  const ctx = vm.createContext({
    document: { querySelector: selector => ({
      '#update-log-highlights': { addEventListener: (type, fn) => { listeners[type] = fn; } },
      '#release-highlights-title': { focus: () => events.push('focus') }
    })[selector] },
    window: { scrollTo: options => events.push(options.top) },
    showView: view => events.push(view),
    updateLogModal: {
      addEventListener(type, fn) { listeners[type] = fn; },
      close() { events.push('close'); listeners.close(); }
    },
    chrome: { storage: { local: { remove: keys => events.push(...keys) } } },
    UPDATE_LOG_STORAGE_KEY: 'pending'
  });
  const start = app.indexOf('document.querySelector("#update-log-highlights")');
  vm.runInContext(releaseSource + app.slice(start, app.indexOf('function loadAttachments()', start)), ctx);
  listeners.click();
  assert.deepEqual(events, ['close', 'pending', 'updates', 'focus', 0]);
});
