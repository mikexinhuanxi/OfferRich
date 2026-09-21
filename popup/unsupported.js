(() => {
const gateTip = document.querySelector("#gate-tip");
const gateUnsupported = document.querySelector("#gate-unsupported");
const gateActions = document.querySelector("#gate-actions");
const openResume = document.querySelector("#open-resume");
const openBookmarks = document.querySelector("#open-bookmarks");

const retry = document.querySelector('#gate-retry');
const targetTabId = Number(new URL(location.href).searchParams.get('tabId'));
let probing = false;

function showUnsupported() {
  gateTip.hidden = true;
  gateUnsupported.hidden = false;
  gateActions.hidden = false;
}

function openOptionsView(view) {
  const url = chrome.runtime.getURL(view ? `index.html#${view}` : "index.html");
  chrome.tabs.create({ url });
  window.close();
}

openResume.addEventListener("click", () => openOptionsView(""));
openBookmarks.addEventListener("click", () => openOptionsView("bookmarks"));

async function probe() {
  if (probing) return;
  probing = true;
  retry.disabled = true;
  gateTip.hidden = false;
  gateUnsupported.hidden = true;
  gateTip.textContent = '正在检查当前页面…';
  try {
    const result = await globalThis.OfferMessages.request('popup', 'OFFER_PROBE_TAB', { tabId: targetTabId });
    if (result?.supported) {
      window.close();
      return;
    }
    if (result.state === 'loading') gateTip.textContent = '网页仍在加载，请加载完成后点击重试。';
    else showUnsupported();
  } catch (error) {
    gateTip.textContent = `暂未打开填写面板：${error.message} 如需刷新网页，请先保留未保存内容。`;
  } finally {
    probing = false;
    retry.disabled = false;
    gateActions.hidden = false;
  }
}
retry.addEventListener('click', () => { void probe(); });
void probe();
})();
