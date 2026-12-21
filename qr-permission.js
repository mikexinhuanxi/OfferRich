(() => {
const authorize = document.querySelector('#authorize');
const back = document.querySelector('#return');
const status = document.querySelector('#status');
const origins = ['<all_urls>'];
const call = fn => new Promise((resolve, reject) => fn(value => {
  const error = chrome.runtime.lastError;
  error ? reject(new Error(error.message)) : resolve(value);
}));
authorize.addEventListener('click', async () => {
  authorize.disabled = true;
  try {
    // Request directly from an extension-page click, preserving the user gesture.
    const granted = await call(done => chrome.permissions.request({ origins }, done));
    status.textContent = granted ? '已授权。请返回原网页，重新拖入图片或拖动浮窗扫码。' : '未授权。仍可拖入本地图片，或点击原网页的工具栏图标临时授权。';
    authorize.textContent = granted ? '已授权网页扫码' : '允许网页扫码';
  } catch { status.textContent = '授权失败，请检查浏览器的扩展网站访问设置，或使用本地图片识别。'; }
  finally { authorize.disabled = false; }
});
back.addEventListener('click', async () => {
  const value = new URLSearchParams(location.search).get('tab');
  if (!/^\d+$/.test(value || '') || !Number.isSafeInteger(Number(value))) { status.textContent = '请手动切回二维码所在网页。'; return; }
  try { await call(done => chrome.tabs.update(Number(value), { active: true }, done)); }
  catch { status.textContent = '原网页已关闭，请手动打开需要扫码的网页。'; }
});
})();
