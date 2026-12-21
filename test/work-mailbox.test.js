import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';

const app = await readFile(new URL('../app.js', import.meta.url), 'utf8');
const source = app.slice(app.indexOf('const WORK_MAILBOX_STORAGE_KEY ='), app.indexOf('workMailboxButton.addEventListener('));

function harness(initial = {}) {
  const opened = [], messages = [];
  let stored = structuredClone(initial), failRead = false, failSave = false, failOpen = false;
  const field = () => ({ value: '', focus() {} });
  const context = vm.createContext({ URL,
    workMailboxButton: { hidden: false, disabled: false }, workMailboxSettingsButton: {},
    workMailboxDialog: { open: false, showModal() { this.open = true; }, close() { this.open = false; } },
    workMailboxEmail: field(), workMailboxUrl: field(), workMailboxSaveButton: { disabled: false },
    workMailboxMessage: { textContent: '', classList: { add() {}, remove() {} } },
    setBookmarkMessage: (message, error) => messages.push({ message, error }),
    chrome: { runtime: {}, storage: { local: {
      get(key, callback) {
        if (failRead) context.chrome.runtime.lastError = { message: 'read failed' };
        callback({ [key]: stored }); delete context.chrome.runtime.lastError;
      },
      set(value, callback) {
        if (failSave) context.chrome.runtime.lastError = { message: 'save failed' };
        else stored = structuredClone(value.offerWorkMailbox);
        callback(); delete context.chrome.runtime.lastError;
      }
    } }, tabs: { create(options, callback) {
      if (failOpen) context.chrome.runtime.lastError = { message: 'open failed' };
      else opened.push(options.url);
      callback(); delete context.chrome.runtime.lastError;
    } } }
  });
  vm.runInContext(source, context);
  return { context, opened, messages, stored: () => stored,
    failRead() { failRead = true; }, failSave() { failSave = true; }, failOpen() { failOpen = true; } };
}

test('工作邮箱独立配置，未设置时打开设置，保存后直接跳转并可再次修改', async () => {
  const h = harness();
  await h.context.openWorkMailbox();
  assert.equal(h.context.workMailboxDialog.open, true);
  assert.deepEqual(h.opened, []);
  h.context.workMailboxEmail.value = 'candidate@qq.com';
  await h.context.submitWorkMailboxSettings();
  assert.deepEqual(h.stored(), { email: 'candidate@qq.com', url: '' });
  assert.equal(h.context.workMailboxDialog.open, false);
  assert.equal(h.opened.at(-1), 'https://mail.qq.com/');
  await h.context.openWorkMailbox();
  assert.equal(h.opened.length, 2);
  await h.context.openWorkMailbox({ settings: true });
  assert.equal(h.context.workMailboxDialog.open, true);
  assert.equal(h.context.workMailboxEmail.value, 'candidate@qq.com');
  h.context.workMailboxEmail.value = 'candidate@gmail.com';
  await h.context.submitWorkMailboxSettings();
  assert.equal(h.opened.at(-1), 'https://mail.google.com/mail/');
  assert.doesNotMatch(source, /getDefaultResume|loadResumeLibrary|basicInfo/);
});

test('常见邮箱精确对应域名并兼容大小写、别名，未知域名要求链接', async () => {
  for (const [email, url] of [
    [' candidate@FOXMAIL.COM ', 'https://mail.qq.com/'],
    ['candidate@163.com', 'https://mail.163.com/'],
    ['candidate@126.com', 'https://mail.126.com/'],
    ['candidate@yeah.net', 'https://mail.yeah.net/'],
    ['candidate@hotmail.com', 'https://outlook.live.com/mail/'],
    ['candidate@me.com', 'https://www.icloud.com/mail/']
  ]) {
    const h = harness({ email }); await h.context.openWorkMailbox();
    assert.deepEqual(h.opened, [url]);
  }
  const h = harness({ email: 'candidate@qq.com.example.org' });
  await h.context.openWorkMailbox();
  assert.equal(h.opened.length, 0);
  assert.equal(h.context.workMailboxDialog.open, true);
  await h.context.submitWorkMailboxSettings();
  assert.match(h.context.workMailboxMessage.textContent, /需要填写.*网页邮箱链接/);
});

test('自定义网页链接本地保存，重新加载后仍直接打开，常见邮箱也可指定入口', async () => {
  const h = harness();
  await h.context.openWorkMailbox();
  h.context.workMailboxEmail.value = 'candidate@company.example';
  h.context.workMailboxUrl.value = 'https://webmail.company.example/inbox';
  await h.context.submitWorkMailboxSettings();
  const reloaded = harness(h.stored());
  await reloaded.context.openWorkMailbox();
  assert.deepEqual(reloaded.opened, ['https://webmail.company.example/inbox']);
  const override = harness({ email: 'candidate@qq.com', url: 'https://mail.example.org/' });
  await override.context.openWorkMailbox();
  assert.deepEqual(override.opened, ['https://mail.example.org/']);
});

test('无效地址、危险链接或取消设置均不写入或跳转，保留表单修改', async () => {
  for (const [email, url] of [
    ['', ''], ['name', ''], ['name@@qq.com', ''], ['name@bad..com', ''], ['name @qq.com', ''],
    ['name@qq.com', 'javascript:alert(1)'], ['name@qq.com', 'file:///tmp/mail'],
    ['name@qq.com', 'mailto:user@example.com'], ['name@qq.com', 'https://user:secret@example.com/']
  ]) {
    const h = harness(); await h.context.openWorkMailbox();
    h.context.workMailboxEmail.value = email; h.context.workMailboxUrl.value = url;
    await h.context.submitWorkMailboxSettings();
    assert.deepEqual(h.stored(), {});
    assert.equal(h.opened.length, 0);
    assert.equal(h.context.workMailboxDialog.open, true);
    assert.ok(h.context.workMailboxMessage.textContent);
    assert.equal(h.context.workMailboxEmail.value, email);
  }
  const h = harness(); await h.context.openWorkMailbox(); h.context.workMailboxDialog.close();
  assert.deepEqual(h.stored(), {}); assert.deepEqual(h.opened, []);
});

test('读取、保存和打开失败提供反馈，失败保存保留表单且不打开，恢复按钮', async () => {
  const read = harness({ email: 'name@qq.com' }); read.failRead();
  await read.context.openWorkMailbox();
  assert.match(read.messages[0].message, /read failed/);
  assert.equal(read.context.workMailboxButton.disabled, false);
  const save = harness(); await save.context.openWorkMailbox();
  save.context.workMailboxEmail.value = 'name@qq.com'; save.failSave();
  await save.context.submitWorkMailboxSettings();
  assert.deepEqual(save.stored(), {}); assert.deepEqual(save.opened, []);
  assert.equal(save.context.workMailboxDialog.open, true);
  assert.equal(save.context.workMailboxEmail.value, 'name@qq.com');
  assert.match(save.context.workMailboxMessage.textContent, /save failed/);
  assert.equal(save.context.workMailboxSaveButton.disabled, false);
  const open = harness({ email: 'name@qq.com' }); open.failOpen();
  await open.context.openWorkMailbox();
  assert.match(open.messages[0].message, /open failed/);
  assert.equal(open.context.workMailboxButton.disabled, false);
});
