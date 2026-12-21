(() => {
'use strict';
const F = globalThis.OfferFeishu;
const $ = id => document.getElementById(id);
const screens = ['base', 'create', 'app', 'permission', 'publish', 'add'];
const hostSteps = ['选共享表', '建应用', '填凭证', '开权限', '发布应用', '授权表格'];
const guestSteps = ['粘贴配置', '确认共享'];
const actions = ['下一步，创建应用', '建好了，下一步', '下一步，开通权限', '开通了，去发布', '发布了，去授权', '检查连接'];
const appPattern = /^cli_[A-Za-z0-9_-]{6,100}$/;
const validSecret = value => value.length >= 8 && value.length <= 512 && !/^(cli_|https?:|offerrich-)/i.test(value);
const baseError = '请从「去飞书多维表格新建」进入，打开专用表，复制地址栏里带 /base/ 的链接。岗位共享暂不支持 /wiki/ 链接。';

function parseInput(value, guest) {
  const input = value.trim();
  if (input.startsWith('offerrich-feishu:')) return F.parseConnection(input);
  if (guest) throw new Error('请复制好友发来的整段连接配置。只有表格网址无法加入，请好友点「复制加密连接配置」。');
  const links = input.match(/https?:\/\/[^\s<>"'【】「」。，、；！？（）()[\]]+/gi);
  if (links?.length > 1) throw new Error('发现多个链接，请只粘贴一张共享表的链接。');
  try { return F.parseTarget(links?.[0] || input); }
  catch { throw new Error(baseError); }
}

globalThis.OfferShareSetup = function createGuide({ inspect, connect, getLocal, isBusy }) {
  const form = $('connect-form'), target = $('target'), app = $('app-id'), secret = $('app-secret');
  const nickname = $('member-name'), collected = $('share-collected'), next = $('guide-next');
  let role, step, saved, verified, fixStep, quick = false, checking = false;
  let revision = 0, decrypting = false, imported = false;
  const busy = () => checking || isBusy();
  const guest = () => role === 'guest';
  const retained = () => saved?.hasSecret && saved.appId === app.value.trim() && !secret.value;
  const values = () => ({ appId: app.value.trim(), secret: secret.value.trim(), target: target.value.trim() });
  const matches = input => input && input.appId === app.value.trim() && input.secret === secret.value.trim() && input.target === target.value.trim();

  function feedback(text = '', failed = false) {
    const box = $('guide-feedback');
    box.hidden = !text;
    box.textContent = text;
    box.classList.toggle('error', failed);
    $('guide-fix').hidden = true;
    fixStep = undefined;
  }
  function showShot(active) {
    for (const name of ['menu', 'search', 'manage']) {
      $('shot-' + name).hidden = name !== active;
      $('show-' + name).setAttribute('aria-pressed', String(name === active));
    }
  }
  function updateCount() {
    if (!verified) return;
    const plan = F.planSync(getLocal(), [], { shareCollected: collected.checked });
    const count = new Set(plan.create.map(row => F.companyKey(row.fields['公司']))).size;
    $('check-count').textContent = count + ' 家公司 · ' + plan.total + ' 条记录';
  }
  function links() {
    const id = app.value.trim();
    const url = 'https://open.feishu.cn/app';
    $('app-console').href = appPattern.test(id) ? url + '/' + id : url;
    $('guide-auth-link').href = appPattern.test(id) ? url + '/' + id + '/auth?q=bitable:app&op_from=openapi' : url;
    secret.placeholder = saved?.hasSecret && saved.appId === id ? '已加密保存，留空保留' : '粘贴密钥，内容会隐藏';
  }
  function showSteps(index, review) {
    const nav = $('step-nav');
    nav.hidden = !role || quick || (review && !guest());
    nav.replaceChildren();
    if (nav.hidden) return;
    const current = guest() && review ? 1 : index;
    nav.dataset.role = role;
    (guest() ? guestSteps : hostSteps).forEach((name, i) => {
      const item = document.createElement(i < current ? 'button' : 'span');
      item.textContent = (i + 1) + ' ' + name;
      if (i === current) item.setAttribute('aria-current', 'step');
      if (i < current) {
        item.type = 'button';
        item.title = '返回第 ' + (i + 1) + ' 步';
        item.addEventListener('click', () => { if (!busy()) show(i); });
      }
      nav.append(item);
    });
  }
  function show(index, focus = true) {
    step = index;
    const review = index === 6, picking = !role;
    if (!review) {
      verified = null;
      $('check-name').textContent = $('check-count').textContent = '';
    }
    feedback();
    const simple = quick || guest();
    form.classList.toggle('quick', simple && !review);
    $('guide-roles').hidden = !picking;
    $('guide-top').hidden = $('guide-buttons').hidden = picking;
    for (const [i, name] of screens.entries()) {
      $('guide-' + name).hidden = picking || review || (simple ? i !== 0 && !(quick && i === 2) : i !== index);
    }
    $('guide-confirm').hidden = !review;
    $('guide-step').textContent = guest() ? (review ? '加入共享 · 第 2 步，共 2 步' : '加入共享 · 第 1 步，共 2 步')
      : review ? '最后确认' : quick ? '快速设置' : '发起共享 · 第 ' + (index + 1) + ' 步，共 6 步';
    $('guide-progress').max = guest() ? 2 : 6;
    $('guide-progress').value = guest() ? (review ? 2 : 1) : Math.min(index + 1, 6);
    $('guide-progress').hidden = quick;
    showSteps(index, review);
    $('guide-fast').hidden = review || guest() || role === 'saved';
    $('guide-fast').textContent = quick ? '跟着步骤设置' : '已准备好，直接填写';
    $('guide-switch').hidden = review;
    $('guide-back').hidden = !review && (simple || index === 0);
    $('guide-back').textContent = review ? '返回修改' : '上一步';
    $('host-help').hidden = simple;
    $('guest-help').hidden = !guest();
    $('target-title').textContent = guest() ? '粘贴好友发来的配置' : role === 'saved' ? '修改共享设置' : quick ? '填写共享表和专用应用' : '新建一张专门和好友用的表';
    $('target-label').textContent = guest() ? '好友连接配置' : role === 'saved' ? '已连接的共享表' : '共享多维表格链接';
    target.type = guest() ? 'password' : 'text';
    target.placeholder = guest() ? '在这里粘贴整段连接配置' : '粘贴带 /base/ 的表格链接或分享文字';
    $('paste-target').textContent = guest() ? '粘贴配置' : '粘贴链接';
    $('target-safety').textContent = guest() ? '仅使用信任的好友私下发来的配置。检查不会上传公司清单。'
      : '共享表和个人投递表要分开。请勿使用存有简历、备注或其他私人信息的表格。';
    $('app-title').textContent = guest() ? '旧版邀请码需要补填共用凭证' : '把应用编号和密钥复制回来';
    $('connect').hidden = !review;
    next.hidden = review;
    next.textContent = simple ? '检查连接' : actions[index] || '';
    $('guide-action-hint').textContent = review ? '确认后开始自动共享。' : simple || index === 5
      ? '如浏览器询问，请点「允许」。检查不会建表或上传公司。' : '切换到飞书操作时，请保留这个窗口。';
    if (index === 0 && guest()) legacyFields();
    links();
    if (focus) {
      const panel = picking ? 'roles' : review ? 'confirm' : screens[index];
      $('guide-' + panel).querySelector('h3').focus({ preventScroll: true });
      $('setup').scrollIntoView({ block: 'start' });
    }
  }

  function legacyFields() {
    if (!guest() || step !== 0) return;
    $('guide-app').hidden = !target.value.startsWith('offerrich-feishu:') || imported || retained();
  }
  function clearTarget() {
    revision++;
    decrypting = imported = false;
    target.value = app.value = secret.value = '';
    $('target-entry').hidden = false;
    $('target-open').hidden = $('replace-target').hidden = true;
    $('target-open').removeAttribute('href');
    $('guide-open-base').removeAttribute('href');
    $('target-hint').textContent = '';
    links();
  }
  function choose(kind, fast = false, focus = true) {
    clearTarget();
    role = kind;
    quick = fast;
    show(0, focus);
  }
  function reset(config) {
    saved = config;
    nickname.value = config?.name || '';
    collected.checked = Boolean(config?.shareCollected);
    choose(config ? 'saved' : '', Boolean(config), false);
    if (config) {
      app.value = config.appId;
      target.value = F.invitation(config);
      preview();
    }
  }
  function acceptTarget(info) {
    const invitation = Boolean(info.table);
    if (invitation && role === 'host') {
      // 从错误入口粘贴邀请也能继续，不把发起人的草稿凭证带进受邀流程。
      app.value = secret.value = '';
      role = 'guest';
      quick = false;
      show(0, false);
    }
    if (info.appId) {
      if (app.value.trim() !== info.appId) secret.value = '';
      app.value = info.appId;
    }
    if (info.secret) secret.value = info.secret;
    imported = Boolean(info.secret);
    target.value = invitation ? F.invitation(info) : info.url;
    const href = info.url + (invitation ? '?table=' + encodeURIComponent(info.table) : '');
    $('guide-open-base').href = $('target-open').href = href;
    $('target-open').textContent = guest() ? '查看共享表（可选，需网页访问权限）↗' : '查看这张共享表 ↗';
    $('target-open').hidden = false;
    $('target-entry').hidden = invitation;
    $('replace-target').hidden = !invitation;
    $('target-hint').textContent = !invitation ? '已识别共享表链接。' : imported
      ? '已自动解密并填入共用凭证，密钥保持隐藏。检查通过后填写自己的昵称即可连接。'
      : retained() ? '已保存连接，继续使用原应用和表格。' : '已识别旧版邀请码。请让好友重新复制加密配置，或在下方补填共用凭证，无需创建或添加应用。';
    legacyFields();
    links();
  }
  async function preview() {
    feedback();
    const stamp = ++revision, input = target.value.trim(), hint = $('target-hint');
    decrypting = F.isEncryptedInvitation(input);
    if (imported || decrypting) app.value = secret.value = '';
    imported = false;
    $('target-open').hidden = $('replace-target').hidden = true;
    $('target-entry').hidden = false;
    if (guest()) $('guide-app').hidden = true;
    $('target-open').removeAttribute('href');
    $('guide-open-base').removeAttribute('href');
    if (!input) { hint.textContent = ''; return; }
    try {
      if (!decrypting) return acceptTarget(parseInput(input, guest()));
      hint.textContent = '正在本机解密连接配置…';
      const info = await F.decryptInvitation(input);
      if (stamp === revision && input === target.value.trim()) acceptTarget(info);
    } catch (error) {
      if (stamp !== revision) return;
      hint.textContent = decrypting ? '加密配置无法解密，请好友重新复制，并确认双方已更新插件。' : error.message;
      if (input.startsWith('offerrich-feishu')) target.value = '';
    } finally { if (stamp === revision) decrypting = false; }
  }
  function problem(error) {
    feedback(error.message || '检查未完成，请稍后重试。', true);
    const routes = { CHECK_SHARED_APP: 1, CHECK_BASE: 0, CHECK_APP: 2, CHECK_SCOPE: 3, CHECK_TABLE: 5 };
    fixStep = routes[error.code];
    if (guest() && fixStep !== undefined) {
      $('guide-feedback').textContent += ' 请发起人检查后重新发一份配置。';
      fixStep = 0;
    }
    if (fixStep !== undefined) {
      $('guide-fix').textContent = guest() ? '换一份配置' : ['重新选表', '另建共享应用', '核对编号和密钥', '检查应用权限', '', '查看授权步骤'][fixStep];
      $('guide-fix').hidden = false;
    }
    $('guide-feedback').scrollIntoView({ block: 'nearest' });
  }
  function invalid(field, message) {
    if (field === target && step !== 0) show(0);
    if (field === app || field === secret) {
      if (!quick && !guest() && step !== 2) show(2);
      $('guide-app').hidden = false;
    }
    feedback(message, true);
    field.focus();
    return false;
  }
  function validateTarget() {
    if (decrypting || F.isEncryptedInvitation(target.value)) return invalid(target, '请等配置解密完成再检查。');
    if (!target.value.trim()) return invalid(target, guest() ? '请粘贴好友发来的完整配置。' : '请先粘贴共享表链接。');
    try {
      const info = parseInput(target.value, guest());
      if (info.secret) return invalid(target, '请重新粘贴完整配置，等插件填好凭证。');
      if (!info.table) acceptTarget(info);
      return true;
    } catch (error) { return invalid(target, error.message); }
  }
  function validateApp() {
    if (!appPattern.test(app.value.trim())) return invalid(app, '请复制 App ID 旁边以 cli_ 开头的应用编号。');
    if (!retained() && !validSecret(secret.value.trim())) return invalid(secret, '请从同一个应用的 App Secret 旁重新复制密钥。');
    return true;
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!role || busy() || step === 6) return;
    if (!quick && !guest() && step < 5) {
      if (step === 0 && !validateTarget()) return;
      if (step === 2 && !validateApp()) return;
      return show(step + 1);
    }
    if (!validateTarget() || !validateApp()) return;
    checking = true;
    for (const input of [target, app, secret]) input.readOnly = true;
    next.disabled = true;
    next.textContent = '正在检查…';
    feedback('正在核对应用和共享表，请稍候。');
    const payload = values();
    try {
      const result = await inspect(payload);
      if (!matches(payload)) throw new Error('内容已变化，请重新检查连接。');
      $('check-name').textContent = result.name;
      $('check-action').textContent = result.exists
        ? '将使用已有的共享表。检查没有改动任何记录。'
        : '确认后会新建「OfferRich 好友共享 v1」。建表时飞书还会核对「可管理」权限。';
      verified = payload;
      show(6);
      updateCount();
    } catch (error) { problem(error); }
    finally {
      checking = false;
      for (const input of [target, app, secret]) input.readOnly = false;
      next.disabled = false;
      next.textContent = '检查连接';
    }
  });
  // 回车只会前进或检查。只有明确点击确认才可创建共享表并开启自动共享。
  $('connect').addEventListener('click', async () => {
    if (busy() || step !== 6 || !verified) return;
    const name = nickname.value.trim();
    if (!name) return invalid(nickname, '请填写好友能认出你的昵称。');
    const payload = verified;
    verified = null;
    const previous = guest() || quick ? 0 : 5;
    if (!matches(payload)) {
      show(previous);
      return feedback('连接信息有变化，请重新检查。', true);
    }
    feedback('正在连接并共享公司，请稍候。');
    nickname.readOnly = collected.disabled = true;
    try { await connect({ ...payload, name, shareCollected: collected.checked }); }
    catch (error) { show(previous); problem(error); }
    finally { nickname.readOnly = collected.disabled = false; }
  });

  for (const name of ['menu', 'search', 'manage']) $('show-' + name).addEventListener('click', () => showShot(name));
  $('start-host').addEventListener('click', () => choose('host'));
  $('start-quick').addEventListener('click', () => choose('host', true));
  $('start-guest').addEventListener('click', () => choose('guest'));
  $('guide-switch').addEventListener('click', () => { if (!busy()) choose(''); });
  $('guide-fast').addEventListener('click', () => {
    if (busy()) return;
    quick = !quick;
    show(0);
  });
  $('guide-back').addEventListener('click', () => { if (!busy()) show(guest() || quick ? 0 : step - 1); });
  function replace() {
    if (busy()) return;
    choose(guest() ? 'guest' : 'host', !guest());
    target.focus();
  }
  $('replace-target').addEventListener('click', replace);
  $('guide-fix').addEventListener('click', () => {
    if (busy() || fixStep === undefined) return;
    if (guest()) return replace();
    if (role === 'saved' && fixStep === 0) return replace();
    if (fixStep === 1) {
      if (role === 'saved') return choose('host');
      app.value = secret.value = '';
    }
    if (fixStep === 5) showShot('manage');
    role = 'host';
    quick = false;
    show(fixStep);
  });
  target.addEventListener('input', preview);
  app.addEventListener('input', () => { links(); feedback(); });
  secret.addEventListener('input', () => feedback());
  collected.addEventListener('change', updateCount);
  function paste(field, value) {
    const text = value.trim();
    if (!text) return invalid(field, '请先在飞书复制这一项。');
    if (field === target && !F.isEncryptedInvitation(text)) {
      try { parseInput(text, guest()); }
      catch (error) {
        target.value = '';
        preview();
        return invalid(target, error.message);
      }
    }
    if (field === app && !appPattern.test(text)) return invalid(app, '请复制以 cli_ 开头的应用编号。');
    if (field === secret && !validSecret(text)) return invalid(secret, '请复制 App Secret 旁的密钥。');
    field.value = text;
    if (field === target) return preview();
    links();
    feedback(field === app ? '已粘贴编号。' : '已粘贴密钥，内容已隐藏。');
  }
  for (const [id, field] of [['target', target], ['app', app], ['secret', secret]]) {
    field.addEventListener('paste', event => {
      const text = event.clipboardData?.getData('text/plain');
      if (!text) return;
      event.preventDefault();
      if (!busy()) paste(field, text);
    });
    $('paste-' + id).addEventListener('click', async () => {
      if (busy()) return;
      const stamp = revision, at = step, value = field.value;
      try {
        const text = await navigator.clipboard.readText();
        if (stamp === revision && step === at && !busy() && value === field.value) paste(field, text);
      } catch {
        if (stamp === revision && at === step) invalid(field, '请在输入框里手动粘贴。可以点鼠标右键，再选择「粘贴」。');
      }
    });
  }
  $('permissions-json').value = JSON.stringify({ scopes: { tenant: ['bitable:app'], user: [] } }, null, 2);
  for (const id of ['name', 'desc', 'scope', 'version', 'search', 'permissions']) {
    $('copy-' + id).addEventListener('click', async () => {
      const source = $(id === 'permissions' ? 'permissions-json' : 'sample-' + (id === 'search' ? 'name' : id));
      try {
        await navigator.clipboard.writeText(source.value || source.textContent);
        feedback('已复制，回到飞书粘贴即可。');
      } catch {
        if (id === 'permissions') { source.focus(); source.select(); }
        feedback('请选中示例文字，点击鼠标右键，选择「复制」。', true);
      }
    });
  }
  reset();
  return { reset, updateCount, get checking() { return checking; },
    resume() {
      $('setup').open = true;
      show(verified ? 6 : step);
    }
  };
};
})();
