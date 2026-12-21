import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';

const [librarySource, appSource] = await Promise.all(['resume-library.js', 'app.js']
  .map(name => readFile(new URL('../' + name, import.meta.url), 'utf8')));
function appFunction(start, end) {
  return appSource.slice(appSource.indexOf(start), appSource.indexOf(end));
}

// 执行实际保存和删除函数，模拟存储回调错误及尚未触发的防抖定时器。
function savingHarness() {
  const stored = {};
  const writes = [];
  const timers = new Map();
  const classes = new Set();
  let nextTimer = 0;
  let failKey = '';
  let confirmed = true;
  const chrome = { runtime: {}, storage: { local: { set(values, callback) {
    writes.push(Object.keys(values));
    if (Object.hasOwn(values, failKey)) chrome.runtime.lastError = { message: 'QUOTA_BYTES quota exceeded' };
    else Object.assign(stored, structuredClone(values));
    callback();
    delete chrome.runtime.lastError;
  } } } };
  const context = vm.createContext({ chrome, console,
    confirmDeletion: async () => confirmed,
    window: { clearTimeout: id => timers.delete(id),
      setTimeout(fn) { const id = ++nextTimer; timers.set(id, fn); return id; } },
    saveStatus: { textContent: '', classList: {
      add: name => classes.add(name), remove: name => classes.delete(name), contains: name => classes.has(name),
      toggle(name, on) { if (on) classes.add(name); else classes.delete(name); }
    } },
    renderResumeLibrary() {}, render() {}, setResumeMessage() {},
    mergeStoredState: profile => structuredClone(profile),
    sortProfileRepeatableSections: profile => ({ ...profile })
  });
  vm.runInContext(librarySource, context);
  vm.runInContext(`
    const { saveResumeLibrary, updateResumeProfile, getDefaultResume, getActiveResume,
      removeResume: removeStoredResume } = OfferResumeLibrary;
    const ACTIVE_PROFILE_KEY = 'offerResumeProfile';
    const DEFAULT_RESUME_NAME = '我的简历';
    let resumeLibrary = { activeResumeId: 'a', defaultResumeId: 'a', items: [
      { id: 'a', name: '当前简历', profile: { basicInfo: { name: '旧名字' } } },
      { id: 'b', name: '另一份简历', profile: { basicInfo: { name: '另一份资料' } } }
    ] };
    let activeResumeId = 'a';
    let state = { basicInfo: { name: '新名字' } };
    let saveTimer, saveStatusResetTimer;
    const isActiveResumeLocked = () => false;
  `, context);
  for (const [start, end] of [
    ['function writeActiveProfileSnapshot(', 'function loadPendingUpdateLog('],
    ['function persistProfile(', 'function setResumeMessage('],
    ['function syncSaveStatusIdle()', '// 顶栏的锁定提醒'],
    ['async function deleteResume(id)', 'async function submitResumeName()']
  ]) vm.runInContext(appFunction(start, end), context);
  return { context, stored, writes, timers, classes,
    run: source => vm.runInContext(source, context),
    fail(key) { failKey = key; }, cancel() { confirmed = false; } };
}

test('简历清单写入失败不继续写默认快照，保留错误提示并允许重试', async () => {
  const h = savingHarness();
  h.fail('offerResumeProfiles');
  await assert.rejects(h.run('persistProfile()'), /quota exceeded/);
  assert.equal(h.writes.length, 1);
  assert.equal(h.stored.offerResumeProfile, undefined);
  assert.match(h.context.saveStatus.textContent, /保存失败.*请勿关闭/);
  h.run('syncSaveStatusIdle()');
  assert.match(h.context.saveStatus.textContent, /保存失败/);
  assert.equal(h.run('state.basicInfo.name'), '新名字');
  h.fail('');
  await h.run('persistProfile()');
  assert.equal(h.stored.offerResumeProfiles.items[0].profile.basicInfo.name, '新名字');
  assert.equal(h.stored.offerResumeProfile.basicInfo.name, '新名字');
  assert.equal(h.context.saveStatus.textContent, '已保存到本地');
  assert.equal(h.classes.has('error'), false);
});

test('默认快照写入失败同样拒绝成功状态，静默保存也必须报错', async () => {
  const h = savingHarness(); h.fail('offerResumeProfile');
  await assert.rejects(h.run('persistProfile({ silent: true })'), /quota exceeded/);
  assert.match(h.context.saveStatus.textContent, /保存失败/);
  assert.equal(h.stored.offerResumeProfile, undefined);
  h.fail(''); await h.run('persistProfile()');
  assert.equal(h.stored.offerResumeProfile.basicInfo.name, '新名字');
});

test('前一次成功提示的定时器不会掩盖下一次保存失败', async () => {
  const h = savingHarness(); await h.run('persistProfile()');
  assert.equal(h.timers.size, 1);
  h.fail('offerResumeProfiles');
  await assert.rejects(h.run('persistProfile()'), /quota exceeded/);
  assert.equal(h.timers.size, 0);
  assert.match(h.context.saveStatus.textContent, /保存失败/);
});

test('自动保存入口接住错误，静默重试成功后清除失败提示', async () => {
  const h = savingHarness(); h.fail('offerResumeProfiles'); h.run('scheduleSave()');
  const [id, callback] = [...h.timers][0]; h.timers.delete(id); callback();
  for (let i = 0; i < 20; i++) await Promise.resolve();
  assert.match(h.context.saveStatus.textContent, /保存失败/);
  h.fail(''); await h.run('persistProfile({ silent: true })');
  assert.equal(h.context.saveStatus.textContent, '修改会自动保存');
  assert.equal(h.classes.has('error'), false);
});

test('本地存储抛错时简历清单和默认快照都返回失败', async () => {
  const h = savingHarness();
  h.context.chrome = undefined;
  h.context.localStorage = { setItem() { throw new Error('local quota exceeded'); } };
  await assert.rejects(h.run('saveResumeLibrary(resumeLibrary)'), /local quota exceeded/);
  await assert.rejects(h.run('writeActiveProfileSnapshot(state)'), /local quota exceeded/);
});

test('删除另一份简历前保存尚未触发的编辑及默认快照', async () => {
  const h = savingHarness(); h.run('scheduleSave()');
  await h.run("deleteResume('b')");
  assert.equal(h.timers.size, 0);
  assert.equal(h.stored.offerResumeProfiles.items.length, 1);
  assert.equal(h.stored.offerResumeProfiles.items[0].profile.basicInfo.name, '新名字');
  assert.equal(h.stored.offerResumeProfile.basicInfo.name, '新名字');
});

test('当前编辑保存失败时不删除其他简历', async () => {
  const h = savingHarness(); h.fail('offerResumeProfiles');
  await assert.rejects(h.run("deleteResume('b')"), /quota exceeded/);
  assert.equal(h.run('resumeLibrary.items.length'), 2);
  assert.equal(h.writes.length, 1);
});

test('删除当前简历的存储失败时不切换内存清单或编辑内容', async () => {
  const h = savingHarness(); h.fail('offerResumeProfiles');
  await assert.rejects(h.run("deleteResume('a')"), /quota exceeded/);
  assert.equal(h.run('activeResumeId'), 'a');
  assert.equal(h.run('resumeLibrary.items.length'), 2);
  assert.equal(h.run('state.basicInfo.name'), '新名字');
});

test('删除另一份默认简历时保留当前修改并切换默认快照', async () => {
  const h = savingHarness(); h.run("resumeLibrary.defaultResumeId = 'b'; scheduleSave()");
  await h.run("deleteResume('b')");
  assert.equal(h.stored.offerResumeProfiles.defaultResumeId, 'a');
  assert.equal(h.stored.offerResumeProfile.basicInfo.name, '新名字');
});

test('取消删除保留防抖保存，删除当前简历不保存待删除的编辑', async () => {
  const cancelled = savingHarness(); cancelled.run('scheduleSave()'); cancelled.cancel();
  await cancelled.run("deleteResume('b')");
  assert.equal(cancelled.timers.size, 1); assert.equal(cancelled.writes.length, 0);
  const current = savingHarness(); current.run('scheduleSave()');
  await current.run("deleteResume('a')");
  assert.equal(current.stored.offerResumeProfiles.items[0].id, 'b');
  assert.equal(current.stored.offerResumeProfile.basicInfo.name, '另一份资料');
  assert.equal(current.run('state.basicInfo.name'), '另一份资料');
});
