(() => {
if (globalThis.OfferLoginAutofill) return;
const visible = input => input.isConnected && !input.disabled && !input.readOnly && input.getClientRects().length > 0
  && getComputedStyle(input).visibility !== 'hidden' && !input.closest('[inert], [data-offer-ui]');
const hints = input => [input.name, input.id, input.placeholder, input.getAttribute('aria-label'), ...Array.from(input.labels || [], label => label.textContent)].join(' ');
function targets() {
  if (window !== window.top || location.protocol !== 'https:') return null;
  const passwords = Array.from(document.querySelectorAll('input[type="password"]')).filter(visible);
  if (passwords.length !== 1) return null;
  const password = passwords[0];
  if (password.autocomplete === 'new-password' || /确认|重复|新密码|confirm|new.?password/i.test(hints(password))) return null;
  if (password.form?.action && new URL(password.form.action, location.href).origin !== location.origin) return null;
  const fixedScope = password.form || password.closest('[role="dialog"]');
  let scope = fixedScope || password.parentElement;
  for (let depth = 0; scope && depth < 8; depth++, scope = fixedScope ? null : scope.parentElement) {
    const actions = Array.from(scope.querySelectorAll('button, input[type="submit"], h1, h2, h3, [role="heading"]'))
      .filter(node => node.getClientRects?.().length !== 0 && getComputedStyle(node).visibility !== 'hidden')
      .map(node => node.textContent || node.value || '').join(' ');
    if (!/登录|登陆|登錄|登陸|登入|log[\s_-]*in|sign[\s_-]*in/i.test(actions) && password.autocomplete !== 'current-password') continue;
    if (/注册|註冊|重置密码|修改密码|找回密码|reset.?password|change.?password|创建账号|create.?account|sign\s*up|register/i.test(actions)) return null;
    const candidates = Array.from(scope.querySelectorAll('input')).filter(input => visible(input)
      && ['text', 'email', 'tel'].includes(input.type) && input.autocomplete !== 'one-time-code'
      && !/验证码|驗證碼|captcha|verification|otp|search|搜索/i.test(hints(input))
      && (input.autocomplete === 'username' || /账号|帐号|账户|用户名|邮箱|邮件|手机|account|user|email|phone|mobile/i.test(hints(input))));
    if (candidates.length === 1) return { username: candidates[0], password };
    if (candidates.length > 1) return null;
  }
  return null;
}
function fill(account) {
  if (account.origin !== location.origin) return { filled: 0, reason: '网站已变化，请重新打开账号管理。' };
  const pair = targets();
  if (!pair) return { filled: 0, reason: '未找到可确认的登录表单，请手动填写。' };
  if (pair.username.value && pair.username.value !== account.username) return { filled: 0, reason: '网页中已有其他账号，已保留原内容。' };
  const entries = [[pair.username, account.username], [pair.password, account.password]];
  let filled = 0;
  for (const [input, value] of entries) {
    if (input.value) continue;
    // Each input event can redraw the form; never send a password to a replacement or changed origin.
    const current = targets();
    if (location.origin !== account.origin || !current || current.username !== pair.username || current.password !== pair.password) break;
    if (pair.username.value && pair.username.value !== account.username) break;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    filled++;
  }
  return { filled, reason: filled ? '已填写，请检查后自行点击登录。' : '网页已有内容，已保留。' };
}
globalThis.OfferLoginAutofill = { targets, fill };
let previous = null;
let timer;
function attempt() {
  const pair = targets();
  if (!pair) { previous = null; return; }
  if (previous?.username === pair.username && previous?.password === pair.password) return;
  previous = pair;
  void globalThis.OfferMessages.request('content', 'OFFER_LOGIN_AUTOFILL').catch(() => {});
}
if (window === window.top && location.protocol === 'https:') {
  new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(attempt, 250); })
    .observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['type', 'autocomplete', 'hidden', 'style', 'class'] });
  attempt();
}
})();
