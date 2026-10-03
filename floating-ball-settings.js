(() => {
const ballToggle = document.querySelector("#floating-ball-enabled");
const ballStatus = document.querySelector("#floating-ball-status");
const ballOrigins = ["http://*/*", "https://*/*"];
function ballChromeCall(call) {
  return new Promise((resolve, reject) => call(result => {
    const error = chrome.runtime.lastError;
    error ? reject(new Error(error.message)) : resolve(result);
  }));
}
async function loadBallSetting() {
  try {
    const [stored, granted] = await Promise.all([
      ballChromeCall(done => chrome.storage.local.get(["offerFloatingBallEnabled"], done)),
      ballChromeCall(done => chrome.permissions.contains({ origins: ballOrigins }, done))
    ]);
    ballToggle.checked = stored.offerFloatingBallEnabled === true && granted;
    ballStatus.textContent = ballToggle.checked ? "已开启，网页上点击小球即可打开填写面板。" : "开启后自动显示小球；首次开启需要允许网站访问。";
  } catch (error) { ballStatus.textContent = error.message; }
}
ballToggle.addEventListener("change", async () => {
  const enabled = ballToggle.checked;
  ballToggle.disabled = true;
  try {
    // 必须直接在用户操作中请求权限，不能先等待存储或后台响应。
    if (enabled && !await ballChromeCall(done => chrome.permissions.request({ origins: ballOrigins }, done))) {
      ballToggle.checked = false;
      ballStatus.textContent = "未授权，仍可点击浏览器扩展图标打开面板。";
      return;
    }
    await ballChromeCall(done => chrome.storage.local.set({ offerFloatingBallEnabled: enabled }, done));
    const result = await globalThis.OfferMessages.request("popup", "OFFER_FLOATING_BALL_SYNC");
    ballToggle.checked = result.enabled;
    ballStatus.textContent = result.enabled ? "已开启，网页上点击小球即可打开填写面板。" : "已关闭自动显示；仍可使用浏览器扩展图标。";
  } catch (error) {
    ballStatus.textContent = "设置失败：" + error.message;
    ballToggle.checked = false;
    await ballChromeCall(done => chrome.storage.local.set({ offerFloatingBallEnabled: false }, done)).catch(() => {});
  } finally { ballToggle.disabled = false; }
});
void loadBallSetting();
})();
