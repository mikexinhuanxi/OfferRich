(() => {
const gateTip = document.querySelector("#gate-tip");
const gateUnsupported = document.querySelector("#gate-unsupported");
const gateActions = document.querySelector("#gate-actions");
const openResume = document.querySelector("#open-resume");
const openBookmarks = document.querySelector("#open-bookmarks");

function chromeCall(call) {
  return new Promise((resolve, reject) => {
    call((result) => {
      const error = chrome.runtime.lastError;
      error ? reject(new Error(error.message)) : resolve(result);
    });
  });
}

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

void (async () => {
  try {
    const result = await chromeCall((done) => chrome.runtime.sendMessage({ type: "OFFER_PROBE_TAB" }, done));
    if (result?.supported) {
      window.close();
      return;
    }
    showUnsupported();
  } catch {
    showUnsupported();
  }
})();
})();
