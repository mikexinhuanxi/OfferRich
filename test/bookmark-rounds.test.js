import test from "node:test";
import assert from "node:assert/strict";
import "../company-bookmarks.js";
import "../feishu-core.js";
import "../feishu-personal.js";

const B = globalThis.OfferCompanyBookmarks;
const P = globalThis.OfferPersonalFeishu;
const F = globalThis.OfferFeishu;
const now = Date.UTC(2026, 11, 21, 9);
const day = 86400000;
const job = { company: "示例科技", position: "Web 开发", url: "https://jobs.example/123" };
const autumn = { ...job, applicationType: "autumn_recruitment" };
const spring = { ...job, applicationType: "spring_recruitment" };
const past = (overrides = {}) => B.normalizeBookmark({
  ...autumn, id: "bm_autumn", phase: "ended", stage: "interview", createdAt: now - 90 * day, updatedAt: now - 1,
  note: "秋招备注", noteImages: { photo: "data:image/png;base64,AAAA" },
  interviewFlow: { nodes: [{ id: "node", title: "二面" }] },
  history: [{ type: "phase", from: "active", to: "ended", at: now - 1000 }], ...overrides
}, now);
const propose = (list, values = job, token = "") => B.planBookmarkAddition(list, values, token, now);

test("以首次收录满 90 天为界，后改备注不推迟，未来日期和空时间不能触发自动新增", () => {
  for (const phase of ["ended", "archived"]) {
    for (const createdAt of [now - 90 * day + 1, now, now + day, 0]) {
      const plan = propose([past({ phase, createdAt })]);
      assert.ok(plan.token);
      assert.equal(plan.saved, undefined);
    }
    for (const days of [90, 91, 365]) {
      const plan = propose([past({ phase, createdAt: now - days * day })]);
      assert.equal(plan.automatic, true);
      assert.equal(plan.days, days);
      assert.equal(plan.saved.applicationType, "");
    }
  }
});

test("投递类型明确变更才允许短期自动新增，未设置、其他或仍在进行时提示", () => {
  const recent = past({ createdAt: now - 10 * day });
  assert.equal(propose([recent], spring).automatic, true);
  for (const type of ["", "other", "invalid", autumn.applicationType]) {
    assert.ok(propose([recent], { ...job, applicationType: type }).token);
  }
  for (const type of ["", "other"]) assert.ok(propose([{ ...recent, applicationType: type }], spring).token);
  for (const stage of B.STAGE_OPTIONS) {
    const active = past({ phase: "active", stage: stage.value, createdAt: now - 200 * day });
    const plan = propose([active], spring);
    assert.ok(plan.token);
    assert.equal(propose([active], spring, plan.token).records.length, 2);
  }
});

test("同岗位先核对进行中再取最近收录，不依赖数组顺序、链接、大小写或更新时间", () => {
  const old = past({ id: "old", createdAt: now - 180 * day, updatedAt: now });
  const last = past({ id: "last", createdAt: now - 5 * day, updatedAt: now - day, phase: "archived" });
  const active = past({ id: "open", phase: "active", createdAt: now - 120 * day });
  const draft = { ...job, company: " 示例科技 ", position: "web   开发 ", url: "https://jobs.example/other" };
  assert.equal(propose([last, old], draft).previous.id, "last");
  assert.ok(propose([old, last], draft).token);
  assert.equal(propose([old, active, last], draft).previous.id, "open");
  assert.equal(B.findSameBookmark([last, active], draft).id, "open");
  assert.deepEqual(B.bookmarkRounds([old, active, last], draft).map(r => r.id), ["last", "open", "old"]);
  assert.equal(propose([active], { ...job, position: "后端" }).previous, undefined);
});

test("旧提示不能确认另一条记录或另一种类型，连续投递需要重新确认", () => {
  const active = past({ phase: "active" });
  const { token } = propose([active]);
  const added = propose([active], job, token);
  assert.equal(added.saved.phase, "active");
  assert.equal(added.automatic, false);
  assert.throws(() => propose([], job, token), /已变化/);
  assert.throws(() => propose([past()], job, token), /已变化/);
  for (const next of [propose(added.records, job, token), propose([{ ...active, stage: "offer" }], job, token),
    propose([active], spring, token)]) {
    assert.notEqual(next.token, token);
    assert.equal(next.records, undefined);
  }
});

test("同名岗位的历史、面试、图片和创建时间分开维护，新一轮防止旧身份或历史字段带入", () => {
  const old = past(), before = structuredClone(old);
  const { records, saved } = propose([old], { ...spring, stage: "submitted", id: old.id, phase: "archived",
    createdAt: old.createdAt, history: old.history, interviewFlow: old.interviewFlow });
  assert.deepEqual(records[0], before);
  assert.notEqual(saved.id, old.id);
  assert.equal(saved.createdAt, now);
  assert.equal(saved.updatedAt, now);
  assert.equal(saved.historyStartedAt, now);
  assert.equal(saved.phase, "active");
  assert.equal(saved.note, "");
  assert.deepEqual(saved.noteImages, {});
  assert.deepEqual(saved.history, []);
  assert.deepEqual(saved.interviewFlow, { nodes: [], edges: [] });
  const next = B.upsertBookmark(records, { ...saved, stage: "assessment", note: "春招备注" }, now + 500);
  assert.deepEqual(next[0], before);
  assert.equal(next[1].history.length, 1);
  assert.equal(next[1].history[0].from, "submitted");
  const csv = B.exportBookmarksCsv(next);
  assert.match(csv, /秋招备注/);
  assert.match(csv, /春招备注/);
  assert.doesNotMatch(csv, /roundUndoUntil|base64/);
});

test("同公司两轮计两次投递、一家公司，按各自进度计算转化，归档和仅收藏不进分母", () => {
  const { records } = propose([past()], spring);
  const list = records.concat(past({ id: "hidden", company: "其他公司", phase: "archived", stage: "offer" }),
    past({ id: "favorite", company: "仅收藏公司", phase: "active", stage: "collected" }));
  const data = B.computeInsights(list, now);
  assert.equal(data.appliedCompanies, 1);
  assert.equal(data.total, 3);
  assert.equal(data.flowStages[0].count, 2);
  assert.equal(data.flowStages.find(row => row.key === "interview").count, 1);
  assert.equal(data.flowStages.find(row => row.key === "offer").count, 0);
  assert.equal(data.responseRate, 50);
  assert.equal(data.ended, 1);
  assert.equal(data.archived, 1);
  assert.equal(B.computeInsights([{ ...records[0], phase: "archived" }, records[1]], now).flowStages[0].count, 1);
});

test("撤销期内个人同步和岗位共享都不发布新一轮，期满独立写入，不新增同步列", () => {
  const { records, saved } = propose([past()], spring);
  const config = { owner: "owner1", name: "测试" };
  const remote = [{ record_id: "recOwn", fields: F.projection(records[0], config) }];
  for (const time of [now, now + 9999]) {
    const personal = P.planSync(records, [], [], null, time);
    assert.equal(personal.create.length, 1);
    assert.equal(personal.pairs.length, 1);
    assert.equal(personal.local.length, 2);
    const shared = F.planSync(records, remote, config, time);
    assert.equal(shared.create.length + shared.update.length + shared.remove.length, 0);
  }
  const after = now + B.bookmarkSyncDelay(records, now);
  assert.ok(after >= saved.roundUndoUntil);
  const personal = P.planSync(records, [], [], null, after);
  assert.equal(personal.create.length, 2);
  const shared = F.planSync(records, remote, config, after);
  assert.equal(shared.create.length, 1);
  assert.equal(shared.create[0].fields.记录标识, saved.id);
  assert.equal(F.compare(records, [], "friend").length, 1);
  assert.doesNotMatch(JSON.stringify([shared, personal.create, personal.pairs]), /roundUndoUntil|秋招备注|base64|二面/);
});

test("飞书在新设备、乱序和重复同步时按独立标识还原多轮，同字段冲突只影响目标轮次", () => {
  const { records } = propose([past()], spring);
  const after = now + 20000;
  const first = P.planSync(records, [], [], null, after);
  const rows = first.create.map(({ fields }, index) => ({ record_id: "rec" + index, fields })).reverse();
  const manual = { record_id: "recManual", fields: { 公司名称: job.company, 投递岗位: job.position } };
  for (const page of [[manual, ...rows], [...rows, manual]]) {
    const check = P.planSync([], page, [], null, after);
    assert.equal(check.issues.length, 1);
    assert.equal(check.local.length, 2);
    assert.equal(check.update.length, 0);
  }
  const restore = P.planSync([], rows, [], null, after);
  assert.equal(restore.issues.length + restore.create.length + restore.conflicts.length, 0);
  assert.equal(restore.pulled, 2);
  assert.equal(restore.local[0].applicationType, "spring_recruitment");
  assert.equal(restore.local[1].phase, "ended");
  const again = P.planSync(restore.local, rows, restore.pairs, null, after);
  assert.equal(again.pulled + again.create.length + again.update.length, 0);
  rows[0].fields.当前阶段 = "面试中";
  const changed = P.planSync([records[0], { ...records[1], stage: "screening" }], rows, first.pairs, null, after);
  assert.equal(changed.conflicts.length, 1);
  assert.equal(changed.conflicts[0].id, records[1].id);
  assert.match(changed.conflicts[0].title, /春招/);
  assert.deepEqual(changed.local[0], records[0]);
  const detached = P.planSync([records[1]], rows, first.pairs, null, after);
  assert.equal(detached.detached, 1);
  assert.equal(detached.local.length, 1);
  assert.equal(detached.remove.length, 0);
});
