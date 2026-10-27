import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import '../update-log.js';
const app = await readFile(new URL('../app.js', import.meta.url), 'utf8');
const { getReleaseHistory, getUpdateLog } = globalThis.OfferUpdateLog;

test('逐版本日志按数字倒序、无重复，包含早期与当前记录', () => {
  const logs = getReleaseHistory();
  assert.equal(logs[0].version, '1.34.1');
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
  const saved = []; const tabs = Object.keys(views).filter(name => name !== 'groups').map(name => ({ dataset: { viewTab: name }, classList: { toggle(_class, active) { this.active = active; } } }));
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
    cancelBookmarkPhaseTransition() { cancelled++; }, bookmarkPhase: 'active',
    renderNav() {}, render() {}, renderResumeLibrary() {}, syncDateRangeDisplay() {}, renderDatePicker() {},
    renderBookmarks() {}, renderInsights() {}, renderReleaseHistory() {}, renderBookmarkGroupManager() { groupsRendered += 1; }
  });
  vm.runInContext(app.slice(app.indexOf('const VIEW_META ='), app.indexOf('function releaseHistoryMarkup(')), context);
  vm.runInContext('viewDataReady = true', context);
  context.showView('workbench');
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
  assert.deepEqual(saved.at(-1), ['offerOptionsView', 'updates']);
  context.showView('resume');
  assert.equal(views.updates.hidden, true); assert.equal(views.resume.hidden, false);
  assert.equal(context.saveButton.hidden, false);
  context.showView('groups');
  assert.equal(context.workMailboxButton.hidden, false);
  for (const [name, view] of Object.entries(views)) assert.equal(view.hidden, name !== 'groups');
  assert.equal(context.pageTitle.textContent, '设置分组');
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
  let focused = false;
  const context = vm.createContext({ ...nodes, getUpdateLog,
    extensionVersion: '1.20.0', updateLogModal: { hidden: true, querySelector() { return { focus() { focused = true; } }; } },
    document: { body: { classList: { add() {} } } }, escapeHtml: value => String(value)
  });
  const start = app.indexOf('function showUpdateLog(');
  vm.runInContext(app.slice(start, app.indexOf('document.querySelectorAll(', start)), context);
  context.showUpdateLog({ version: '1.15.0', title: '旧标题', items: ['旧版累计条目'] });
  assert.equal(nodes.updateLogVersion.textContent, 'v1.20.0');
  assert.equal(nodes.updateLogTitle.textContent, getUpdateLog('1.20.0').title);
  assert.match(nodes.updateLogList.innerHTML, /登录账号/);
  assert.doesNotMatch(nodes.updateLogList.innerHTML, /旧版累计条目/);
  assert.equal(context.updateLogModal.hidden, false); assert.equal(focused, true);
});
