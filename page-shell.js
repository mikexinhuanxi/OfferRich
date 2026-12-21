(() => {
  "use strict";

  // 独立工具页保留各自的扩展地址，导航通过设置页已有的视图入口跳转。
  const header = document.querySelector(".topbar[data-tool-header]");
  if (header) {
    header.innerHTML = `
      <div class="topbar-left">
        <div class="topbar-title">
          <h1 id="page-title">OfferRich</h1>
          <p class="app-version" id="app-version" aria-label="当前版本"></p>
        </div>
      </div>
      <nav class="view-tabs" aria-label="切换页面">
        <a class="view-tab" href="index.html#resume">编辑简历</a>
        <a class="view-tab active" href="index.html#bookmarks" aria-current="page">投递记录</a>
        <a class="view-tab" href="index.html#visualization">Offer 可视化</a>
        <a class="view-tab" href="index.html#workbench">工作台</a>
        <button class="view-tab more-views" type="button" popovertarget="more-views">更多</button>
        <div class="action-popover" id="more-views" popover>
          <a class="view-tab" href="index.html#updates">更新日志</a>
          <a class="view-tab" href="index.html#about">关于</a>
        </div>
      </nav>`;
  }
  const extensionVersion = globalThis.chrome?.runtime?.getManifest?.()?.version;
  document.querySelector("#app-version").textContent = extensionVersion ? `v${extensionVersion}` : "";

  // 原生弹出层负责点外关闭和 Esc，避免被横向导航和默认简历卡片裁切。
  document.addEventListener("beforetoggle", (event) => {
    const menu = event.target;
    if (event.newState !== "open" || !menu.matches(".action-popover")) return;
    const rect = menu.previousElementSibling.getBoundingClientRect();
    const above = window.innerHeight - rect.bottom < 200 && rect.top > window.innerHeight - rect.bottom;
    menu.style.top = above ? "auto" : `${rect.bottom + 6}px`;
    menu.style.bottom = above ? `${window.innerHeight - rect.top + 6}px` : "auto";
    menu.style.right = `${Math.max(8, Math.min(window.innerWidth - rect.right, window.innerWidth - 152))}px`;
  }, true);
  function closeActionPopover() {
    if (HTMLElement.prototype.hidePopover) document.querySelector(".action-popover:popover-open")?.hidePopover();
  }
  window.addEventListener("resize", closeActionPopover);
  window.addEventListener("scroll", closeActionPopover, { passive: true });
  document.addEventListener("click", (event) => {
    if (event.target.closest(".action-popover :is(button, a)")) closeActionPopover();
  }, true);
})();
