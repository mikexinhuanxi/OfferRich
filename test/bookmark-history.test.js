import test from "node:test";
import assert from "node:assert/strict";
import "../company-bookmarks.js";

const model = globalThis.OfferCompanyBookmarks;
const { normalizeBookmark, upsertBookmark, saveBookmarks, saveBookmarkBoardState, loadBookmarks } = model;
const clone = value => JSON.parse(JSON.stringify(value));

test("新记录从添加时间开始追踪，读取旧数据不伪造阶段或开始时间", () => {
  const record = upsertBookmark([], { company: "公司", stage: "screening" }, 1000)[0];
  assert.equal(record.createdAt, 1000); assert.equal(record.historyStartedAt, 1000);
  assert.deepEqual(record.history, []);
  const old = normalizeBookmark({ id: "old", company: "旧公司", stage: "interview", createdAt: 100, updatedAt: 900 }, 2000);
  assert.equal(old.createdAt, 100); assert.equal(old.updatedAt, 900);
  assert.equal(old.historyStartedAt, null); assert.deepEqual(old.history, []);
  assert.equal(normalizeBookmark(old, 3000).historyStartedAt, null);
});

test("阶段前进、回退和重返均按操作顺序记时，普通字段与同阶段保存不新增事件", () => {
  let list = upsertBookmark([], { company: "公司", stage: "collected" }, 1000);
  const stages = ["submitted", "screening", "assessment", "interview", "offer", "screening"];
  stages.forEach((stage, index) => {
    list = upsertBookmark(list, { ...list[0], stage }, 2000 + index * 1000);
  });
  assert.deepEqual(list[0].history.map(event => event.to), stages);
  assert.deepEqual(list[0].history.map(event => event.at), [2000, 3000, 4000, 5000, 6000, 7000]);
  assert.deepEqual(list[0].history.map(event => event.from), ["collected", ...stages.slice(0, -1)]);
  const history = clone(list[0].history);
  list = upsertBookmark(list, { ...list[0], company: "新公司", position: "岗位", note: "新备注" }, 8000);
  list = upsertBookmark(list, { ...list[0], stage: "screening" }, 9000);
  assert.deepEqual(list[0].history, history);
  assert.equal(list[0].createdAt, 1000); assert.equal(list[0].historyStartedAt, 1000);
});

test("阶段与生命周期在同一次保存各记一项，同一毫秒的重复往返不被误去重", () => {
  let list = upsertBookmark([], { company: "公司", stage: "submitted" }, 1000);
  list = upsertBookmark(list, { ...list[0], stage: "interview", phase: "ended" }, 2000);
  assert.deepEqual(list[0].history, [
    { type: "stage", from: "submitted", to: "interview", at: 2000 },
    { type: "phase", from: "active", to: "ended", at: 2000 }
  ]);
  list = upsertBookmark(list, { ...list[0], phase: "archived" }, 2000);
  list = upsertBookmark(list, { ...list[0], phase: "active" }, 2000);
  list = upsertBookmark(list, { ...list[0], phase: "archived" }, 2000);
  assert.equal(list[0].history.length, 5);
  assert.deepEqual(list[0].history.slice(-3).map(event => event.to), ["archived", "active", "archived"]);
});

test("旧记录首次保存建立追踪边界，之后只记录实际变更而不回填旧时间", () => {
  const old = normalizeBookmark({ id: "old", company: "公司", status: "rejected", createdAt: 100, updatedAt: 900 });
  let list = upsertBookmark([old], { ...old, note: "补充备注" }, 2000);
  assert.equal(list[0].historyStartedAt, 2000); assert.deepEqual(list[0].history, []);
  list = upsertBookmark(list, { ...list[0], stage: "screening", phase: "active" }, 3000);
  assert.deepEqual(list[0].history, [
    { type: "stage", from: "submitted", to: "screening", at: 3000 },
    { type: "phase", from: "ended", to: "active", at: 3000 }
  ]);
  assert.equal(list[0].createdAt, 100); assert.equal(list[0].historyStartedAt, 2000);
});

test("历史归一化只保留有效枚举与时间，过滤异常和无效条目且不修改输入", () => {
  const history = [
    { type: "stage", from: "submitted", to: "screening", at: 0, extra: "ignored" },
    { type: "phase", from: "active", to: "ended", at: 2000 },
    null, {}, { type: "stage", from: "screening", to: "screening", at: 1000 },
    { type: "stage", from: "<script>", to: "offer", at: 1000 },
    ...[-1, NaN, Infinity, "1000", 8640000000000001].map(at => ({ type: "stage", from: "submitted", to: "interview", at })),
    { type: "custom", from: "active", to: "ended", at: 2000 }
  ];
  const record = normalizeBookmark({ company: "公司", history, historyStartedAt: NaN });
  assert.deepEqual(record.history, [
    { type: "stage", from: "submitted", to: "screening", at: 0 },
    { type: "phase", from: "active", to: "ended", at: 2000 }
  ]);
  assert.equal(record.historyStartedAt, 0);
  assert.equal(history[0].extra, "ignored");
});

test("修改记录不能用草稿中的旧历史清空已存历史，源对象和事件不被原地修改", () => {
  let list = upsertBookmark([], { company: "公司", stage: "submitted" }, 1000);
  list = upsertBookmark(list, { ...list[0], stage: "screening" }, 2000);
  const before = clone(list);
  const next = upsertBookmark(list, { ...list[0], history: [], historyStartedAt: 0, stage: "interview" }, 3000);
  assert.deepEqual(list, before);
  assert.equal(next[0].history.length, 2); assert.equal(next[0].historyStartedAt, 1000);
  assert.deepEqual(next[0].history[0], before[0].history[0]);
  next[0].history[0].to = "offer";
  assert.equal(list[0].history[0].to, "screening");
});

test("本地存取及分组写入保留全部历史，加载不写入，保存失败可重试且不多记", async () => {
  const oldChrome = globalThis.chrome;
  const store = {}; let writes = 0; let fail = false;
  globalThis.chrome = { runtime: {}, storage: { local: {
    get(keys, callback) { callback(clone(Object.fromEntries(keys.map(key => [key, store[key]])))); },
    set(values, callback) {
      writes++;
      if (fail) globalThis.chrome.runtime.lastError = { message: "quota" };
      else Object.assign(store, clone(values));
      callback(); delete globalThis.chrome.runtime.lastError;
    }
  } } };
  try {
    let list = upsertBookmark([], { company: "公司", stage: "submitted" }, 1000);
    await saveBookmarks(list);
    const next = upsertBookmark(list, { ...list[0], stage: "screening" }, 2000);
    fail = true; await assert.rejects(saveBookmarks(next), /quota/);
    assert.deepEqual(store[model.STORAGE_KEY][0].history, []); assert.deepEqual(list[0].history, []);
    fail = false; await saveBookmarkBoardState(next, [{ id: "group", name: "分组", bookmarkIds: [next[0].id] }]);
    list = await loadBookmarks();
    assert.equal(writes, 3); assert.deepEqual(list[0].history, next[0].history);
    assert.equal(list[0].history.length, 1); assert.equal(list[0].historyStartedAt, 1000);
    assert.deepEqual(store[model.GROUPS_STORAGE_KEY][0].bookmarkIds, [list[0].id]);
    assert.doesNotMatch(model.exportBookmarksCsv(list), /history|historyStartedAt/);
  } finally {
    if (oldChrome === undefined) delete globalThis.chrome;
    else globalThis.chrome = oldChrome;
  }
});
