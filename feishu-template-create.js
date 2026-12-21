(() => {
'use strict';
// 签名模板含来源信息，发布包不附带。未配置模板时不读取文件或申请站点权限。
const asset = 'assets/feishu-guide/offerrich-job.base';
const enabled = Boolean(document.querySelector('meta[name="offerrich-local-template"]'));
if (enabled) {
  for (const link of document.querySelectorAll('[data-template-download]')) link.href = asset;
  for (const card of document.querySelectorAll('[data-local-template]')) card.hidden = false;
}
const home = 'https://www.feishu.cn/base';
const access = { origins: ['https://*.feishu.cn/*'] };
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

// 由扩展在自己新开的飞书主页顶层隔离环境中执行，不能依赖外层变量。
// 只操作原生导入窗口和本次任务，不取登录信息，不访问其他文档。
function importOnHome(action, name, bytes) {
  if (location.protocol !== 'https:' || location.port || !/^(?:[a-z0-9-]+\.)*feishu\.cn$/.test(location.hostname)
    || !/^\/base\/?$/.test(location.pathname)) return 'wrong-page';
  const visible = node => node.getClientRects().length > 0 && getComputedStyle(node).visibility !== 'hidden';
  const shown = (root, selector) => [...root.querySelectorAll(selector)].filter(visible);
  const compact = node => node.innerText.replace(/\s+/g, '');
  const dialogs = shown(document, '[role="dialog"]');
  function notify(text) {
    const tip = document.createElement('div');
    tip.textContent = 'OfferRich · ' + text;
    tip.setAttribute('role', 'status');
    tip.style.cssText = 'position:fixed;z-index:2147483647;top:16px;left:50%;transform:translateX(-50%);max-width:85vw;padding:12px 18px;border-radius:10px;background:#193461;color:white;font:14px/1.6 system-ui;pointer-events:none';
    document.body.append(tip);
    setTimeout(() => tip.remove(), 18000);
  }
  if (action === 'open') {
    if (dialogs.length) return 'busy';
    const triggers = shown(document, 'button').filter(el => /^导入Excel\/在线表格(?:快速数据导入)?$/.test(compact(el)));
    if (triggers.length !== 1 || triggers[0].disabled) return 'loading';
    triggers[0].click();
    return 'opened';
  }
  if (action === 'upload') {
    if (!dialogs.length) return 'loading';
    const dialog = dialogs[0];
    if (dialogs.length !== 1) return 'busy';
    if (!compact(dialog).includes('上传文件') || !compact(dialog).includes('.base')) return 'loading';
    const space = dialog.querySelector('.base-workspace-picker-dropdown-title__content__value');
    if (!space) return 'loading';
    if (compact(space) !== '请选择多维表格空间') return 'space';
    const zones = shown(dialog, '.ud__upload-trigger .ud__upload-drag-area');
    const inputs = dialog.querySelectorAll('.ud__upload-trigger input[type="file"]');
    if (!zones.length || !inputs.length) return 'loading';
    if (zones.length !== 1 || !compact(zones[0]).includes('.base')
      || inputs.length !== 1 || inputs[0].disabled || inputs[0].files?.length) return 'busy';
    // 飞书可在点击选文件时才绑定文件选择器。直接使用同一窗口中明确接受 .base 的拖放区。
    let drop;
    try {
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(new File([new Uint8Array(bytes)], name + '.base'));
      const init = { dataTransfer, bubbles: true, cancelable: true, composed: true };
      drop = new DragEvent('drop', init);
      if (drop.dataTransfer?.files.length !== 1 || drop.dataTransfer.files[0].size !== bytes.length) return 'unsupported';
      for (const type of ['dragenter', 'dragover']) zones[0].dispatchEvent(new DragEvent(type, init));
    } catch { return 'unsupported'; }
    if (!visible(zones[0]) || compact(space) !== '请选择多维表格空间') return 'space';
    notify('正在创建空表，请稍候。无需选择文件。');
    zones[0].dispatchEvent(drop);
    return 'submitted';
  }
  const matches = shown(document, '.upload-progress-viewer .progress-viewer-item__name')
    .filter(el => [name, name + '.base'].includes(el.innerText.trim()));
  if (matches.length > 1) return 'busy';
  const item = matches[0]?.closest('.progress-viewer-item');
  if (action === 'hint') {
    if (item?.classList.contains('progress-viewer-item--succeed')) {
      notify('求职表已创建。若未自动打开，请点击上传成功的「' + name + '」以回填链接。');
    }
    return 'notified';
  }
  if (action === 'missing') {
    notify('飞书尚未显示导入结果。请返回插件查看提示，先不要重复上传。');
    return 'notified';
  }
  if (item?.classList.contains('progress-viewer-item--succeed')) {
    // 某些浏览器会阻止网页弹窗。此时保留用户可直接点开的成功项。
    matches[0].click();
    return 'created';
  }
  if (item?.classList.contains('progress-viewer-item--failed') || item?.innerText.includes('导入失败')) return 'failed';
  if (dialogs.length === 1 && dialogs[0].innerText.includes(name) && compact(dialogs[0]).includes('即将导入1个多维表格文件')) {
    return 'confirm';
  }
  if (!item && dialogs.length === 1 && compact(dialogs[0]).includes('拖拽文件至此') && !dialogs[0].innerText.includes(name)) return 'empty';
  return 'processing';
}

function feishuUrl(value) {
  if (!/^https:\/\/(?:[a-z0-9-]+\.)*feishu\.cn\//i.test(value || '')) return null;
  return new URL(value);
}

async function findCopy(name) {
  // 飞书文档标题前可能带有不可见字符。只查询本次随机命名的副本。
  const tabs = await chrome.tabs.query({ url: 'https://*.feishu.cn/base/*', title: '*' + name + '*' });
  const copies = new Map();
  for (const tab of tabs) {
    const url = feishuUrl(tab.url);
    if (!url || !/^\/base\/[A-Za-z0-9_-]{6,100}\/?$/.test(url.pathname)) continue;
    const title = tab.title?.replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, '').trim();
    if (title !== name && !title?.startsWith(name + ' - ')) continue;
    copies.set(url.origin + url.pathname, tab);
  }
  if (copies.size !== 1) return null;
  const [url, tab] = copies.entries().next().value;
  return { url, tab };
}

async function importTemplate(report, signal) {
  const name = 'OfferRich 求职管理 ' + crypto.randomUUID().slice(0, 8);
  const response = await fetch(chrome.runtime.getURL(asset));
  if (!response.ok) throw new Error('无法读取内置模板，请重新加载插件。');
  const bytes = Array.from(new Uint8Array(await response.arrayBuffer()));
  if (!bytes.length) throw new Error('内置模板为空，请重新加载插件。');
  const source = await chrome.tabs.getCurrent();
  signal.throwIfAborted();
  const page = await chrome.tabs.create({ url: home, active: true });
  const run = async (action, data) => {
    signal.throwIfAborted();
    const [frame] = await chrome.scripting.executeScript({
      target: { tabId: page.id }, func: importOnHome, args: [action, name, data || null]
    });
    if (!frame?.result) throw new Error('飞书页面没有返回导入结果。');
    return frame.result;
  };
  let submitted = false, created = false, state = 'loading';
  try {
    report('请在新标签页登录飞书。登录后会自动创建空表，请保留本页。');
    const deadline = Date.now() + 120000;
    while (state === 'loading' && Date.now() < deadline) {
      signal.throwIfAborted();
      const tab = await chrome.tabs.get(page.id);
      const url = feishuUrl(tab.url);
      if (url && /^\/base\/?$/.test(url.pathname) && tab.status === 'complete') {
        state = await run('open');
        if (state === 'wrong-page') state = 'loading';
      }
      if (state === 'loading') await wait(600);
    }
    if (state !== 'opened') throw new Error('未找到飞书主页的导入入口，请确认已登录并使用中文界面。');
    report('正在把内置空模板导入飞书，不会上传投递记录。');
    for (let i = 0; i < 20; i++) {
      await wait(400);
      signal.throwIfAborted();
      // 仅在页面明确表示文件未提交时继续等待。提交后即使响应丢失也不重传。
      submitted = true;
      state = await run('upload', bytes);
      submitted = state === 'submitted';
      if (state !== 'loading') break;
    }
    if (state === 'space') throw new Error('无法确认默认导入位置。为避免导入团队空间，请手动选择个人空间。');
    if (state === 'unsupported') throw new Error('浏览器无法将模板放入导入区，请改用手动导入。');
    if (!submitted) throw new Error('未能确认飞书的模板上传窗口，请改用手动导入。');
    const end = Date.now() + 90000;
    const checkEmpty = Date.now() + 15000;
    while (Date.now() < end) {
      await wait(750);
      state = await run('status');
      if (state === 'created') { created = true; break; }
      if (state === 'empty' && Date.now() > checkEmpty) {
        await run('missing').catch(() => {});
        break;
      }
      if (state === 'confirm') report('请在飞书确认导入「' + name + '」，完成后会自动填入链接。');
      if (state === 'failed' || state === 'wrong-page' || state === 'busy') break;
    }
    if (created) {
      report('已创建「' + name + '」。若未自动打开，请在飞书点击这条上传成功的文件名。');
      for (let i = 0; i < 45; i++) {
        signal.throwIfAborted();
        const match = await findCopy(name);
        if (match) {
          signal.throwIfAborted();
          if (source?.id && match.tab.active && match.tab.windowId === source.windowId) {
            await chrome.tabs.update(source.id, { active: true }).catch(() => {});
          }
          return match.url;
        }
        if (i === 4) await run('hint').catch(() => {});
        await wait(900);
      }
    }
    throw new Error('未取得新表链接。');
  } catch (error) {
    if (submitted) {
      const reason = { failed: '飞书提示导入失败。', empty: '飞书导入区仍为空。', 'wrong-page': '已离开飞书主页。' }[state];
      const message = (created ? '已创建' : (reason || '未收到导入结果。') + '请先在飞书查找')
        + '「' + name + '」。如已创建，直接打开新表即可，避免重复创建。未找到时可手动导入。';
      throw Object.assign(new Error(message), { submitted: true });
    }
    if (signal.aborted) throw new Error('已停止创建，未提交模板。');
    throw error;
  }
}

async function create(report, signal) {
  if (!enabled) throw new Error('未配置求职模板，请使用普通空白表或已有表格。');
  // 在用户点击时发起授权，不能从后台或打开设置页时自动申请。
  const [existing, granted] = await Promise.all([chrome.permissions.contains(access), chrome.permissions.request(access)]);
  if (!granted) throw new Error('未获飞书站点访问权限。可以改用下方的手动导入。');
  return navigator.locks.request('offerrich-feishu-template', { ifAvailable: true }, async lock => {
    if (!lock) throw new Error('另一个窗口正在创建求职表，请等它完成。');
    try { return await importTemplate(report, signal); }
    finally {
      if (!existing) await chrome.permissions.remove(access).catch(() => {});
    }
  });
}
globalThis.OfferFeishuTemplate = { create };
})();
