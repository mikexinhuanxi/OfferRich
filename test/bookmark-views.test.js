import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import "../company-bookmarks.js";

const B = globalThis.OfferCompanyBookmarks;
const app = await readFile(new URL("../app.js", import.meta.url), "utf8");
const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const css = await readFile(new URL("../bookmark-views.css", import.meta.url), "utf8");
function board() {
  const context = vm.createContext({
    renderCard: (r) => `<article id="${r.id}"></article>`,
    stageBadge: (s) => s,
    daysSince: B.daysSince,
  });
  vm.runInContext(
    app.slice(app.indexOf("function renderWaitingGroups("), app.indexOf("function offerWheatMarkup(")),
    context,
  );
  return context;
}
const stages = B.STAGE_OPTIONS.filter((s) => s.value !== "offer");
test("默认跟进看板将海投阶段合为入口，按筛选计数，预览与展开不修改记录", () => {
  const { renderFollowBoard } = board();
  const rows = Array.from({ length: 100 }, (_, i) => ({
    id: "r" + i,
    stage: i < 80 ? "submitted" : i < 95 ? "screening" : "assessment",
  }));
  const compact = renderFollowBoard(stages, rows, new Set());
  assert.match(app, /let bookmarkViewMode = "follow"/);
  assert.match(html, /data-viewmode="follow" aria-pressed="true"[^]*data-viewmode="board"/);
  assert.match(compact, /data-follow-stage="submitted"[^]*?<b>80<\/b>/);
  assert.equal((compact.match(/<article/g) || []).length, 8);
  assert.equal((compact.match(/data-drop-stage=/g) || []).length, 5);
  assert.equal((renderFollowBoard(stages, rows, new Set(["screening"])).match(/<article/g) || []).length, 19);
  assert.equal(rows.length, 100);
});

test("尚无沟通进展时显示最近的投递，只有收藏时回退至收藏，保持隐藏列", () => {
  const { renderFollowBoard } = board();
  const rows = Array.from({ length: 40 }, (_, i) => ({ id: "r" + i, stage: i < 2 ? "collected" : "submitted" }));
  const normal = renderFollowBoard(stages, rows, new Set());
  assert.match(normal, /最近更新 · 已投递/);
  assert.equal((normal.match(/<article/g) || []).length, 3);
  const limited = renderFollowBoard(
    stages.filter((s) => s.value !== "submitted"),
    rows,
    new Set(),
  );
  assert.match(limited, /最近更新 · 已收藏/);
  assert.doesNotMatch(limited, /data-drop-stage="submitted"|id="r2"/);
});

test("等待折叠按最近一次进入已投递计算，旧记录无可靠时间单独列出", () => {
  const now = Date.now(),
    ago = (n) => now - n * 86400000;
  const records = [
    {
      id: "early",
      createdAt: ago(44),
      history: [
        { type: "stage", to: "submitted", at: ago(30) },
        { type: "stage", to: "submitted", at: ago(2) },
      ],
    },
    { id: "old", createdAt: ago(60), history: [], historyStartedAt: ago(60) },
    { id: "unknown", createdAt: ago(100), history: [], historyStartedAt: null },
  ];
  const out = board().renderWaitingGroups(records);
  assert.match(out, /data-wait="0" open[^]*?id="early"/);
  assert.match(out, /30 天及以上[^]*?id="old"/);
  assert.match(out, /时间未记录[^]*?id="unknown"/);
  assert.equal((out.match(/<article/g) || []).length, 3);
});

test("本地只提供两种看板，原生飞书表入口与视图切换分开，发布包不含自制表格", async () => {
  const files = JSON.parse(await readFile(new URL("../scripts/release-files.json", import.meta.url), "utf8"));
  assert.match(html, /bookmark-views\.css/);
  assert.match(html, /id="bookmark-feishu"[^]*?飞书多维表格/);
  assert.deepEqual([...html.matchAll(/data-viewmode="(\w+)"/g)].map(m => m[1]), ["follow", "board"]);
  assert.doesNotMatch(html + app + css, /bookmark-table\.js|bookmark-list|OfferBookmarkTable|job-sheet|offerBookmarkTableViews/);
  assert.ok(!files.includes("bookmark-table.js") && files.includes("feishu-personal.js"));
  assert.match(css, /\.tracker-board\.is-focused-stage \.bookmark-group-body/);
  assert.match(css, /#bookmark-group-manager-list, #bookmark-group-records \{ overflow: auto/);
  assert.match(css, /@media \(max-width: 720px\)[^]*\.group-workspace \{ grid-template-columns: minmax\(0,1fr\)/);
});

function launchPage(request) {
  const messages = [], elements = new Map();
  function element(tag) {
    return {
      tag, open: false, children: [],
      addEventListener(k, fn) { this[k] = fn; },
      setAttribute(k, value) { this[k] = value; },
      showModal() { this.open = true; },
      replaceChildren(...children) { this.children = children; },
    };
  }
  const get = id => {
    if (!elements.has(id)) elements.set(id, element(id));
    return elements.get(id);
  };
  const ctx = vm.createContext({
    document: { querySelector: get, createElement: element },
    chrome: { runtime: { id: "ext" } }, OfferMessages: { request },
    setBookmarkMessage: (text, error) => messages.push({ text, error }),
  });
  vm.runInContext(app.slice(app.indexOf("function bindPersonalTable("), app.indexOf("function renderMoveOptions(")), ctx);
  const dialog = get("#personal-table-dialog");
  return {
    get, messages, dialog, open: get("#bookmark-feishu").click,
    children: () => get("#personal-table-host").children,
    close() { dialog.open = false; return dialog.close(); },
  };
}

const tableUrl = "https://demo.feishu.cn/base/exampleBase?table=tblPersonal";
test("投递页内嵌指定飞书原表，打开和重新加载不跳转，返回时只核对一次", async () => {
  const calls = [];
  const page = launchPage(async (source, name) => {
    assert.equal(source, "popup");
    calls.push(name);
    return { connected: true, url: tableUrl };
  });
  assert.deepEqual(page.children(), []);
  await page.open();
  await page.open();
  assert.equal(page.dialog.open, true);
  const [frame] = page.children();
  assert.equal(frame.tag, "iframe");
  assert.equal(frame.src, tableUrl);
  assert.equal(frame.referrerPolicy, "no-referrer");
  assert.equal(frame.sandbox, "allow-scripts allow-same-origin allow-forms");
  assert.equal(frame["personal-table-open"], undefined);
  frame.load();
  assert.match(page.get("#personal-table-status").textContent, /编辑权限/);
  await page.get("#personal-table-reload").click();
  assert.equal(page.children().length, 1);
  assert.notEqual(page.children()[0], frame);
  assert.deepEqual(calls, ["OFFER_PERSONAL_OPEN_TABLE", "OFFER_PERSONAL_OPEN_TABLE"]);
  await page.close();
  assert.deepEqual(page.children(), []);
  assert.equal(calls.length, 3);
  assert.equal(calls.at(-1), "OFFER_PERSONAL_BOARD_RETURN");
  assert.deepEqual(page.messages, []);
});

test("飞书多维表格首次打开显示设置，只有进入过同步专表才核对", async () => {
  const calls = [];
  let connected = false;
  const page = launchPage(async (_, name) => {
    calls.push(name);
    return { connected, url: connected ? tableUrl : "" };
  });
  await page.open();
  assert.equal(page.children()[0].src, "feishu-personal.html");
  assert.equal(page.get("#personal-table-reload").hidden, true);
  await page.close();
  assert.deepEqual(calls, ["OFFER_PERSONAL_OPEN_TABLE"]);
  await page.open();
  connected = true;
  await page.children()[0]["personal-table-open"]({ url: "https://other.invalid/" });
  assert.equal(page.children()[0].src, tableUrl);
  assert.equal(page.get("#personal-table-settings").hidden, false);
  assert.equal(page.get("#personal-table-settings").textContent, "同步设置");
  page.get("#personal-table-settings").click();
  assert.equal(page.children()[0].src, "feishu-personal.html");
  await page.close();
  assert.equal(calls.at(-1), "OFFER_PERSONAL_BOARD_RETURN");
});

test("返回看板核对失败时引导从飞书多维表格进入同步设置", async () => {
  const page = launchPage(async (_, name) => {
    if (name === "OFFER_PERSONAL_BOARD_RETURN") throw new Error("offline");
    return { connected: true, url: tableUrl };
  });
  await page.open();
  await page.close();
  assert.equal(page.messages.length, 1);
  assert.equal(page.messages[0].error, true);
  assert.match(page.messages[0].text, /飞书多维表格 → 同步设置/);
});

test("关闭和切换设置使未完成的原表请求失效，不在后台加载外部页面", async () => {
  let reply;
  const page = launchPage(() => new Promise(resolve => { reply = resolve; }));
  const first = page.open();
  await page.close();
  reply({ connected: true, url: tableUrl });
  await first;
  assert.deepEqual(page.children(), []);
  const next = page.open();
  page.get("#personal-table-settings").click();
  reply({ connected: true, url: tableUrl });
  await next;
  assert.equal(page.children()[0].src, "feishu-personal.html");
});

test("拒绝无效地址和意外查询参数，连接读取失败可原地重试，不暴露错误细节", async () => {
  const calls = [];
  let url;
  const page = launchPage(async (_, name) => {
    calls.push(name);
    if (!url) throw new Error("private detail");
    return { connected: true, url };
  });
  for (url of [null, "javascript:alert(1)", "https://feishu.cn.invalid/base/abcabc?table=tblabcabc",
    tableUrl.replace("https:", "http:"), tableUrl.replace("demo.", "bad@"), tableUrl + "&extra=bad",
    tableUrl.replace("/base/", "/wiki/").split("?")[0], tableUrl.replace("table=tbl", "table=blk")]) {
    await page.open();
    assert.deepEqual(page.children(), []);
    assert.equal(page.get("#personal-table-reload").disabled, false);
    const status = page.get("#personal-table-status").textContent;
    assert.match(status, /重新加载/);
    assert.doesNotMatch(status, /private detail/);
    assert.equal(page.get("#personal-table-settings").hidden, false);
    page.get("#personal-table-settings").click();
    assert.equal(page.children()[0].src, "feishu-personal.html");
    await page.close();
  }
  assert.ok(calls.every(name => name === "OFFER_PERSONAL_OPEN_TABLE"));
});

test("直接嵌入模式可以定位指定视图，返回本地看板时不会请求双向同步", async () => {
  for (const url of [tableUrl.split("?")[0], tableUrl + "&view=vewOriginal", tableUrl.replace("/base/", "/wiki/"),
    tableUrl.replace("table=tbl", "table=blk")]) {
    const calls = [];
    const page = launchPage(async (_, name) => {
      calls.push(name);
      return { connected: false, url };
    });
    await page.open();
    const [frame] = page.children();
    assert.equal(frame.src, url);
    frame.load();
    assert.match(page.get("#personal-table-status").textContent, /不同步/);
    assert.equal(page.get("#personal-table-settings").textContent, "表格与同步");
    page.get("#personal-table-settings").click();
    assert.equal(page.children()[0].src, "feishu-personal.html");
    await page.close();
    assert.deepEqual(calls, ["OFFER_PERSONAL_OPEN_TABLE"]);
  }
});

test("已连接的知识库个人专表在当前页打开，退出时执行回看板核对", async () => {
  const calls = [];
  const url = tableUrl.replace("/base/", "/wiki/");
  const page = launchPage(async (_, name) => {
    calls.push(name);
    return { connected: true, url };
  });
  await page.open();
  assert.equal(page.children()[0].src, url);
  await page.close();
  assert.deepEqual(calls, ["OFFER_PERSONAL_OPEN_TABLE", "OFFER_PERSONAL_BOARD_RETURN"]);
});
