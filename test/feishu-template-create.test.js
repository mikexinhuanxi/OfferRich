import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const script = await readFile(new URL('../feishu-template-create.js', import.meta.url), 'utf8');
// 仅在模拟拖放中使用标记字节，不读取或导入真实飞书文件。
const native = Buffer.from('synthetic-template-data');
const copy = 'https://demo.feishu.cn/base/exampleCopy';
const site = 'https://demo.feishu.cn/base';

// 模拟已核对的飞书主页结构和扩展边界。每次注入都在没有扩展闭包的独立环境运行。
function harness(options = {}) {
  let opened = false, clock = 0, queries = 0, homeChecks = 0, name;
  const events = [], uploads = [], reports = [], controller = new AbortController();
  const visible = innerText => ({ innerText, getClientRects: () => [{}] });
  const button = { ...visible('导入 Excel/在线表格\n快速数据导入'), click() { opened = true; events.push('open'); } };
  const input = { disabled: false };
  const area = {
    ...visible('拖拽文件至此，或 上传文件\n支持多维表格 (.base)'),
    dispatchEvent(event) {
      events.push(event.type);
      if (event.type !== 'drop') return;
      assert.equal(event.bubbles, true);
      assert.equal(event.dataTransfer.files.length, 1);
      uploads.push(event.dataTransfer.files[0]);
      opened = Boolean(options.empty);
      if (options.stopAfterUpload) controller.abort();
    }
  };
  const dialog = {
    ...visible('导入数据\n请选择多维表格空间\n拖拽文件至此，或 上传文件\n支持多维表格 (.base)'),
    querySelector: selector => selector.includes('workspace-picker') ? visible(options.space || '请选择多维表格空间') : null,
    querySelectorAll: selector => selector.includes('input[type="file"]') ? options.multiple ? [input, input] : [input]
      : selector.includes('upload-drag-area') && !options.missingZone ? [area] : []
  };
  const node = text => ({
    ...visible(text),
    closest: () => ({ classList: { contains: k => k === 'progress-viewer-item--succeed' } }),
    click() { events.push('result:' + text); }
  });
  const document = {
    querySelectorAll(selector) {
      if (selector === 'button') return [button];
      if (selector === '[role="dialog"]') return opened ? [dialog] : [];
      if (selector.includes('progress-viewer-item__name')) return [node('OfferRich 求职管理'), ...options.empty ? [] : [node(name)]];
      throw new Error('unexpected selector ' + selector);
    },
    createElement: () => ({ setAttribute() {}, style: {}, remove() {} }),
    body: { append(tip) { events.push(tip.textContent.includes('正在创建') ? 'preparing' : 'hint'); } }
  };
  const chrome = {
    permissions: {
      contains: async () => Boolean(options.existing),
      request: async ({ origins }) => { events.push('request:' + origins.join()); return !options.denied; },
      remove: async () => { events.push('removed'); }
    },
    runtime: { getURL: path => 'chrome-extension://example/' + path },
    tabs: {
      getCurrent: async () => ({ id: 12, windowId: 1 }),
      create: async ({ url }) => { assert.equal(url, 'https://www.feishu.cn/base'); events.push('tab'); return { id: 21 }; },
      get: async id => {
        assert.equal(id, 21);
        homeChecks++;
        if (options.stopBeforeUpload) controller.abort();
        return { url: homeChecks === 1 ? 'https://accounts.feishu.cn/login' : site, status: 'complete' };
      },
      query: async query => {
        queries++;
        assert.equal(query.title, '*' + name + '*');
        assert.equal(query.url, 'https://*.feishu.cn/base/*');
        if (queries <= (options.popupDelay || 0)) return [];
        const tab = { id: 34, windowId: 1, title: '\u200b' + name + ' - 飞书云文档', url: copy + '?table=tblOriginal&source=test', active: true };
        return [{ ...tab, url: 'https://not-feishu.cn/base/unrelated' }, { ...tab, title: name + ' 副本' },
          { ...tab, url: site + '/abc/invalid' }, ...(options.ambiguous ? [tab, { ...tab, url: copy + '2' }] : [tab])];
      },
      update: async (id, props) => { assert.equal(props.active, true); events.push('focus:' + id); }
    },
    scripting: {
      executeScript: async ({ target, func, args }) => {
        assert.equal(target.tabId, 21);
        name = args[1];
        const location = new URL(options.navigate && opened ? copy : site);
        const result = vm.runInNewContext('(' + func.toString() + ')(...args)', {
          document, location, args: structuredClone(args), File, Event, setTimeout: fn => fn(),
          getComputedStyle: () => ({ visibility: 'visible' }),
          DragEvent: class extends Event { constructor(type, init) { super(type, init); this.dataTransfer = init.dataTransfer; } },
          DataTransfer: class { files = []; items = { add: file => this.files.push(file) }; }
        });
        if (options.lost && result === 'submitted') throw new Error('lost response');
        return [{ result }];
      }
    }
  };
  const context = vm.createContext({
    chrome, navigator: { locks: { request: (key, opts, fn) => fn(options.locked ? null : {}) } }, URL, crypto,
    Date: { now: () => clock }, setTimeout: (fn, ms) => { clock += ms; fn(); },
    fetch: async url => {
      assert.equal(url, 'chrome-extension://example/assets/feishu-guide/offerrich-job.base');
      events.push('read-template');
      return options.missing ? new Response(null, { status: 404 }) : new Response(native);
    }
  });
  vm.runInContext(script, context);
  const create = () => context.OfferFeishuTemplate.create(message => reports.push(message), controller.signal);
  return { create, events, uploads, reports };
}

test('从登录页等到飞书主页才导入，原文件逐字节上传一次，只打开本次成功项并回填干净地址', async () => {
  const h = harness();
  assert.equal(await h.create(), copy);
  assert.equal(h.uploads.length, 1);
  const [file] = h.uploads;
  assert.match(file.name, /^OfferRich 求职管理 [0-9a-f]{8}\.base$/);
  assert.ok(native.equals(Buffer.from(await file.arrayBuffer())));
  assert.deepEqual(h.events, ['request:https://*.feishu.cn/*', 'read-template', 'tab', 'open', 'dragenter', 'dragover', 'preparing', 'drop', 'result:' + file.name.slice(0, -5), 'focus:12', 'removed']);
});

test('等待手动点开成功项时不再触发上传或弹窗，保留原有站点权限', async () => {
  const h = harness({ existing: true, popupDelay: 6 });
  assert.equal(await h.create(), copy);
  assert.equal(h.events.includes('hint'), true);
  assert.equal(h.events.filter(x => x.startsWith('result:')).length, 1);
  assert.equal(h.events.includes('removed'), false);
  assert.equal(h.uploads.length, 1);
});

test('拒绝授权、并发任务、位置不明确、多个上传框、导航离开或提前停止时不提交', async () => {
  for (const options of [{ denied: true }, { locked: true }, { space: '共享项目' }, { multiple: true }, { missingZone: true }, { navigate: true }, { stopBeforeUpload: true }]) {
    const h = harness(options);
    await assert.rejects(h.create());
    assert.equal(h.uploads.length, 0);
    if (options.denied || options.locked) assert.ok(!h.events.includes('tab'));
    if (options.locked) assert.ok(!h.events.includes('removed'));
  }
});

test('飞书拖放区仍为空时提示核对，不能向同一窗口再发一次文件', async () => {
  const h = harness({ empty: true });
  await assert.rejects(h.create(), { submitted: true, message: /导入区仍为空/ });
  assert.equal(h.uploads.length, 1);
  assert.ok(h.events.includes('hint'));
  assert.ok(!h.events.includes('focus:12'));
});

test('提交回执丢失、同名结果不唯一或中止时不用旧链接，不重试写入', async () => {
  for (const options of [{ lost: true }, { ambiguous: true }, { stopAfterUpload: true }]) {
    const h = harness(options);
    await assert.rejects(h.create(), { submitted: true, message: /避免重复创建/ });
    assert.equal(h.uploads.length, 1);
    assert.ok(!h.events.includes('focus:12'));
  }
});

test('打开设置不读模板或请求权限，拒绝后不读文件，文件缺失时释放新增授权且不打开飞书', async () => {
  const h = harness({ missing: true });
  assert.deepEqual(h.events, []);
  const denied = harness({ denied: true });
  await assert.rejects(denied.create(), /未获飞书站点访问权限/);
  assert.deepEqual(denied.events, ['request:https://*.feishu.cn/*']);
  await assert.rejects(h.create(), /无法读取内置模板/);
  assert.deepEqual(h.events, ['request:https://*.feishu.cn/*', 'read-template', 'removed']);
  assert.deepEqual(h.uploads, []);
});

test('向导和已连接页面并列显示一键创建与下载，不依赖外部链接，保留普通表格选项', async () => {
  const html = await readFile(new URL('../feishu-personal.html', import.meta.url), 'utf8');
  const cards = html.split('<div class="template-card">').slice(1);
  assert.equal(cards.length, 2);
  for (const card of cards) {
    const actions = card.split('<div class="template-actions">')[1].split('</div>')[0];
    assert.match(actions, /<button [^>]*>一键创建求职表<\/button>/);
    assert.match(actions, /href="assets\/feishu-guide\/offerrich-job\.base" download="OfferRich 求职管理\.base">下载空模板<\/a>/);
    assert.doesNotMatch(actions, /https?:/);
  }
  assert.match(html, /新建普通空白表/);
  assert.match(html, /id="use-template"/);
});
