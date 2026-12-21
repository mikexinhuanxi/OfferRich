(() => {
'use strict';
const $ = id => document.getElementById(id);
const screens = ['base', 'create', 'app', 'permission', 'publish', 'add', 'confirm'];
const labels = ['下一步，创建应用', '建好了，下一步', '下一步，开通权限', '开通了，去发布', '发布了，去授权', '检查连接'];
const examples = [
  ['04-document-app-menu', '从右上角菜单找到添加文档应用'],
  ['05-document-app-search', '搜索你自己创建的应用'],
  ['10-document-app-permissions', '在应用权限中选择可管理']
];
const appPattern = /^cli_[A-Za-z0-9_-]{6,100}$/;
const validSecret = value => value.length >= 8 && value.length <= 512 && !/^(cli_|https?:|offerrich-)|\s/i.test(value);
const parseLink = value => globalThis.OfferPersonalFeishu.parseTableLink(value);

function previews() {
  const dialog = $('guide-preview'), area = $('guide-preview-body');
  function show(title, content) {
    $('guide-preview-title').textContent = title;
    area.replaceChildren(content);
    document.body.classList.add('image-preview-open');
    dialog.showModal();
  }
  $('guide-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    document.body.classList.remove('image-preview-open');
    area.replaceChildren();
  });
  for (const button of document.querySelectorAll('#connect-form .shot-preview')) {
    button.addEventListener('click', () => {
      const source = button.querySelector('img');
      const image = document.createElement('img');
      image.alt = source.alt;
      image.src = source.src;
      image.addEventListener('click', () => image.classList.toggle('original-size'));
      show(source.alt, image);
    });
  }
  const choices = document.querySelectorAll('#guide-add [data-example]');
  for (const button of choices) {
    button.addEventListener('click', () => {
      const [file, alt] = examples[button.dataset.example];
      $('guide-add-shot').src = 'assets/feishu-guide/' + file + '.svg';
      $('guide-add-shot').alt = alt;
      for (const choice of choices) choice.setAttribute('aria-pressed', String(choice === button));
    });
  }
  return target => {
    const frame = document.createElement('iframe');
    frame.title = '个人多维表格';
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms');
    frame.referrerPolicy = 'no-referrer';
    frame.src = parseLink(target);
    show('在右上角的「···」里添加文档应用', frame);
  };
}

globalThis.OfferFeishuSetup = function createGuide({ check, connect, embed, fieldError, syncHint }) {
  const form = $('connect-form'), app = $('app-id'), secret = $('secret'), target = $('target');
  const next = $('guide-next'), confirm = $('guide-connect'), fix = $('guide-fix'), hint = $('guide-action-hint');
  const previewTable = previews();
  const useTemplate = $('use-template');
  function chooseTemplate() {
    useTemplate.checked = true;
    feedback();
    syncHint();
  }
  $('download-template').addEventListener('click', chooseTemplate);
  $('import-template').addEventListener('click', chooseTemplate);
  useTemplate.addEventListener('change', () => { feedback(); syncHint(); });
  let step, fast = false, verified, checking = false, recovery, recheck = false;
  function feedback(message = '', error = false) {
    const box = $('guide-feedback');
    box.textContent = message;
    box.hidden = !message;
    box.classList.toggle('error', error);
    fix.hidden = true;
    recovery = undefined;
  }
  function show(index, focus = true, retry = false) {
    recheck = retry;
    step = index;
    const review = step === 6, quick = fast && !review;
    if (!review) verified = null;
    feedback();
    form.classList.toggle('quick', quick);
    screens.forEach((name, i) => {
      $('guide-' + name).hidden = quick ? i !== 0 && i !== 2 : i !== step;
    });
    $('guide-step').textContent = review ? '最后确认' : quick ? '快速设置' : `第 ${step + 1} 步，共 6 步`;
    $('guide-progress').hidden = quick;
    $('guide-progress').value = Math.min(step + 1, 6);
    $('guide-fast').hidden = review;
    $('guide-fast').textContent = fast ? '跟着步骤设置' : '已准备好，直接填写';
    $('guide-back').hidden = !step || quick;
    $('guide-back').textContent = review ? '返回修改' : '上一步';
    confirm.hidden = !review;
    $('template-review').hidden = !review || !useTemplate.checked;
    if (review && useTemplate.checked) $('template-open').href = parseLink(verified.target);
    else $('template-open').removeAttribute('href');
    next.hidden = review;
    next.textContent = recheck ? '改好了，重新检查' : labels[step] || '';
    hint.textContent = review ? '确认后会自动同步。' : quick || recheck || step === 5
      ? '如浏览器询问，请点「允许」。检查不会上传记录。'
      : step === 0 ? '要让投递记录互相更新，请点「下一步」。' : '切换页面时，请保留这个窗口。';
    if (step === 3 && appPattern.test(app.value)) {
      const prefix = 'https://open.feishu.cn/app/' + app.value + '/auth?q=';
      $('guide-auth-link').href = prefix + 'bitable:app&op_from=openapi';
      $('guide-wiki-link').href = prefix + 'wiki:node:read&op_from=openapi';
    }
    if (focus) {
      $('guide-' + screens[quick ? 0 : step]).querySelector('h3').focus({ preventScroll: true });
      $('setup').scrollIntoView({ block: 'start' });
    }
  }
  function problem(error) {
    const message = error.message || '请稍后再检查连接。';
    feedback(message, true);
    const routes = { CHECK_SHARED_APP: 1, CHECK_APP: 2, CHECK_SCOPE: 3, CHECK_WIKI: 3, CHECK_PUBLISH: 4, CHECK_BASE: 0, CHECK_TABLE: 5 };
    recovery = routes[error.code];
    if (recovery === undefined && /岗位共享|多张同名|多个同名|表格名称/.test(message)) recovery = 0;
    if (recovery !== undefined) {
      fix.hidden = false;
      fix.textContent = { 0: '重新选表', 1: '另建个人应用', 2: '核对编号和密钥', 3: '检查应用权限', 4: '检查应用发布', 5: '查看「可管理」示例' }[recovery];
    }
    $('guide-feedback').scrollIntoView({ block: 'nearest' });
  }
  function validate(input) {
    input.value = input.value.trim();
    let error = '';
    if (input === app && !appPattern.test(input.value)) error = '请复制 App ID 旁边以 cli_ 开头的编号。';
    if (input === secret && !validSecret(input.value)) error = '请重新复制 App Secret 旁边的密钥，注意不要复制成应用编号。';
    if (input === target) {
      try { target.value = parseLink(target.value); syncHint(); }
      catch (e) { error = e.message; }
    }
    if (!error) { input.setCustomValidity(''); return true; }
    const index = input === target ? 0 : 2;
    if (!fast && step !== index) show(index);
    fieldError(input, error);
    return false;
  }
  for (const input of [app, secret, target]) {
    input.addEventListener('input', () => {
      input.setCustomValidity('');
      feedback();
      if (input === target) syncHint();
    });
  }
  target.addEventListener('paste', event => {
    const text = event.clipboardData?.getData('text/plain');
    if (!text) return;
    event.preventDefault();
    try {
      target.value = parseLink(text);
      target.setCustomValidity('');
      feedback();
    } catch (error) {
      target.value = '';
      feedback(error.message, true);
    }
    syncHint();
  });
  // 直接打开也使用第一步的输入框，不要求应用凭证。
  async function openOnly(paste) {
    if (checking || fast || step !== 0) return;
    const button = $(paste ? 'paste-open' : 'embed-submit');
    if (button.disabled) return;
    button.disabled = true;
    feedback();
    try {
      let value = target.value;
      if (paste) {
        try { value = await navigator.clipboard.readText(); }
        catch { throw new Error('浏览器未允许粘贴。请在输入框里手动粘贴链接，再点「只打开原表」。'); }
        if (target.value.trim() || step !== 0 || $('setup').hidden) return;
      }
      const url = parseLink(value);
      if (url.includes('/wiki/') && !url.includes('?table=')) {
        throw new Error('仅打开知识库中的表格时，请在飞书左侧选中数据表，再复制浏览器地址栏中的完整链接。');
      }
      target.value = url;
      target.setCustomValidity('');
      syncHint();
      await embed(url);
    } catch (error) {
      feedback(error.message, true);
      target.focus();
    } finally { button.disabled = false; }
  }
  $('paste-open').addEventListener('click', () => openOnly(true));
  $('embed-submit').addEventListener('click', () => openOnly(false));
  $('embed-remove').addEventListener('click', async () => {
    feedback();
    try { await embed(''); }
    catch (error) { feedback(error.message, true); }
  });
  $('guide-fast').addEventListener('click', () => {
    if (checking) return;
    fast = !fast;
    show(fast ? 5 : 0);
  });
  $('guide-back').addEventListener('click', () => {
    if (!checking && step > 0) show(step - 1);
  });
  fix.addEventListener('click', () => {
    if (checking || recovery === undefined) return;
    fast = false;
    show(recovery, true, recovery === 2);
    if (step === 5) {
      document.querySelector('#guide-add [data-example="2"]').click();
      document.querySelector('#guide-add .shot-preview').click();
    }
  });
  $('guide-open-base').addEventListener('click', () => {
    if (validate(target)) previewTable(target.value);
  });
  for (const button of document.querySelectorAll('#connect-form [data-copy]')) {
    button.addEventListener('click', async () => {
      const source = $(button.dataset.copy);
      try {
        await navigator.clipboard.writeText(source.textContent);
        feedback('复制好了，回到飞书粘贴即可。');
      } catch {
        const range = document.createRange();
        range.selectNodeContents(source);
        window.getSelection().removeAllRanges();
        window.getSelection().addRange(range);
        feedback('请右键点击选中的文字，选择「复制」。');
      }
    });
  }
  // 手动粘贴到编号栏时也先核对格式，避免误将密钥显示为明文。
  app.addEventListener('paste', event => {
    const value = event.clipboardData?.getData('text/plain')?.trim();
    if (!value) return;
    event.preventDefault();
    if (!appPattern.test(value)) return feedback('请先在飞书复制 App ID 旁边以 cli_ 开头的编号。', true);
    app.value = value;
    app.setCustomValidity('');
    feedback();
  });
  for (const button of document.querySelectorAll('#connect-form [data-paste]')) {
    button.addEventListener('click', async () => {
      const input = $(button.dataset.paste);
      const at = step;
      try {
        const value = (await navigator.clipboard.readText()).trim();
        if (at !== step || checking || $('setup').hidden) return;
        if (input === app && !appPattern.test(value)) return feedback('请先在飞书复制 App ID 旁边以 cli_ 开头的编号。', true);
        if (input === secret && !validSecret(value)) return feedback('请先在飞书复制 App Secret 旁边的密钥。', true);
        if (input === target) {
          try { input.value = parseLink(value); }
          catch (error) { input.value = ''; syncHint(); return feedback(error.message, true); }
        } else input.value = value;
        input.setCustomValidity('');
        if (input === target) syncHint();
        feedback('已粘贴' + (input === secret ? '密钥，内容已隐藏。' : input === target ? '表格链接。' : '应用编号。'));
      } catch {
        feedback('请先复制这一项，再右键点击输入框，选择「粘贴」。', true);
        input.focus();
      }
    });
  }
  const values = () => ({ target: target.value, appId: app.value, secret: secret.value, template: Boolean(useTemplate.checked) });
  const matches = data => data && data.target === target.value && data.appId === app.value && data.secret === secret.value
    && Boolean(useTemplate.checked) === data.template;
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (checking || step === 6) return;
    if ((step === 2 || step === 5) && (!validate(app) || !validate(secret))) return;
    if (recheck) show(5);
    if ((step === 0 || step === 5) && !validate(target)) return;
    if (step < 5) return show(step + 1);
    checking = true;
    next.disabled = true;
    next.textContent = '正在检查…';
    feedback('正在核对应用和表格，请稍候。');
    const input = values();
    try {
      const result = await check(input);
      if (!matches(input)) throw new Error('填写的内容已变化，请重新检查。');
      if (input.template && (!result.exists || !result.checkedTable)) {
        throw Object.assign(new Error('未能确认模板中的投递表，请重新选择导入的副本。'), { code: 'CHECK_BASE' });
      }
      $('check-name').textContent = result.name;
      $('check-count').textContent = result.count + ' 条';
      $('check-action').textContent = result.exists
        ? '将与已有的「OfferRich 个人投递记录」双向同步。确认后飞书还会核对写入权限。'
        : '确认后将新建「OfferRich 个人投递记录」，不改动其他数据表。建表时飞书会核对「可管理」权限。';
      $('check-sharing').hidden = !result.sharing;
      verified = { ...input, checkedTable: result.checkedTable || '' };
      if (result.checkedBase) verified.checkedBase = result.checkedBase;
      show(6);
    } catch (error) { problem(error); }
    finally { checking = false; next.disabled = false; next.textContent = labels[5]; }
  });
  // 只有核对后的显式确认才能调用写入流程。表单回车和重复提交都不会触发。
  confirm.addEventListener('click', async () => {
    if (checking || step !== 6 || confirm.hidden || !verified) return;
    const input = verified;
    verified = null;
    if (!matches(input)) {
      show(5);
      return feedback('填写的内容已变化，请重新检查。', true);
    }
    hint.textContent = '正在同步，请稍候…';
    try { await connect(input); }
    catch (error) { show(5); problem(error); }
  });
  function reset() {
    fast = false;
    form.reset();
    useTemplate.checked = false;
    syncHint();
    $('guide-auth-link').href = $('guide-wiki-link').href = 'https://open.feishu.cn/app';
    $('check-name').textContent = $('check-count').textContent = '';
    show(0, false);
  }
  show(0, false);
  function useCopy(url) {
    target.value = parseLink(url);
    target.setCustomValidity('');
    chooseTemplate();
  }
  function setCreating(busy) {
    checking = busy;
    next.disabled = $('guide-fast').disabled = busy;
  }
  return { reset, useCopy, setCreating };
};
})();
