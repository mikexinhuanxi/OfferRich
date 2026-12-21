import test from "node:test";
import assert from "node:assert/strict";
import "../resume-schema.js";
import "../attachment-schema.js";
import "../content/matcher.js";
import "../content/page-dom.js";
import "../content/task-planner.js";
import "../content/site-mappings.js";
import "../message-protocol.js";
import "../content/control-adapters.js";
import "../content/recruitment-systems.js";

globalThis.chrome = {
  runtime: {
    onMessage: { addListener() {} }
  }
};
await import("../content/content.js?review-tests");

const { addControlTextMatchesSection, applyAiSectionMappings, captureTargetSnapshot, changedTargetSnapshots, findUnusedProfileEntries, pendingRepeatableEntries } = globalThis.OfferAutofillRuntime;
const { RESUME_SCHEMA } = globalThis.OfferResumeSchema;
const { buildProfileEntries } = globalThis.OfferFieldMatcher;

function target(label, value, extra = {}) {
  return {
    kind: "input",
    element: { value },
    metadata: {
      label,
      sectionContext: "教育经历",
      controlType: "input",
      inputType: "text",
      name: "",
      ...extra
    }
  };
}

test("网页重绘但字段值没有变化时不进入上传复核", () => {
  const before = captureTargetSnapshot([
    target("学校", "示例大学", { id: "field-a1" }),
    target("专业", "计算机科学")
  ]);
  const after = captureTargetSnapshot([
    target("学校", "示例大学", { id: "field-b1" }),
    target("专业", "计算机科学")
  ]);

  assert.deepEqual(changedTargetSnapshots(before, after), []);
});

test("只识别上传后有内容的新增或变化字段", () => {
  const before = captureTargetSnapshot([
    target("学校", "旧学校"),
    target("专业", "")
  ]);
  const after = captureTargetSnapshot([
    target("学校", "新学校"),
    target("专业", "")
  ]);

  const changed = changedTargetSnapshots(before, after);
  assert.deepEqual(changed.map((item) => [item.signature, item.value]), [
    [after[0].signature, "新学校"]
  ]);
});

test("新增的空控件不算识别结果，新增的有值控件会被识别", () => {
  const before = captureTargetSnapshot([target("学校", "示例大学")]);
  const after = captureTargetSnapshot([
    target("学校", "示例大学"),
    target("专业", "计算机科学"),
    target("学历", "请选择")
  ]);

  const changed = changedTargetSnapshots(before, after);
  assert.deepEqual(changed.map((item) => item.value), ["计算机科学"]);
});

test("字段被网页清空时不把空值列入复核", () => {
  const before = captureTargetSnapshot([target("学校", "示例大学")]);
  const after = captureTargetSnapshot([target("学校", "")]);

  assert.deepEqual(changedTargetSnapshots(before, after), []);
});

test("同名字段按值匹配，避免重复分区重绘后整体误判", () => {
  const before = captureTargetSnapshot([
    target("学校", "本科院校"),
    target("学校", "硕士院校")
  ]);
  const after = captureTargetSnapshot([
    target("学校", "硕士院校"),
    target("学校", "博士院校")
  ]);

  const changed = changedTargetSnapshots(before, after);
  assert.deepEqual(changed.map((item) => item.value), ["博士院校"]);
});

test("获奖区块里的通用新增按钮可以补建第二条获奖经历", () => {
  const award = RESUME_SCHEMA.find((section) => section.id === "award");
  assert.equal(addControlTextMatchesSection("新增", award, "获奖经验"), true);
  assert.equal(addControlTextMatchesSection("添加一条", award, "荣誉奖励情况"), true);
  assert.equal(addControlTextMatchesSection("新增获奖情况", award, ""), true);
  assert.equal(addControlTextMatchesSection("新增", award, "项目经历"), false);
});

test("所有多条分区都能在近义大标题下识别通用新增按钮", () => {
  const contexts = {
    education: "教育背景",
    internship: "职业履历",
    project: "项目实践",
    campusPosition: "学生干部经历",
    campusActivity: "社会实践",
    familyMember: "家庭情况",
    award: "荣誉经历",
    certificate: "资格证书",
    paper: "发表论文",
    patent: "专利信息"
  };
  for (const [sectionId, context] of Object.entries(contexts)) {
    const section = RESUME_SCHEMA.find((item) => item.id === sectionId);
    assert.equal(addControlTextMatchesSection("新增一条", section, context), true, `${sectionId}: ${context}`);
  }
});

test("AI 大标题映射只补充未知标题，并可帮助定位该分区的通用新增按钮", () => {
  const mappings = [{ pageSection: "相关实践成果", sectionId: "project", confidence: 0.93 }];
  const targets = [
    { metadata: { sectionContext: "相关实践成果" } },
    { metadata: { sectionContext: "实习经历" } }
  ];
  applyAiSectionMappings(targets, mappings);

  assert.equal(targets[0].aiSectionId, "project");
  assert.equal(targets[1].aiSectionId, undefined);
  const project = RESUME_SCHEMA.find((section) => section.id === "project");
  assert.equal(addControlTextMatchesSection("新增", project, "相关实践成果", mappings), true);
  assert.equal(addControlTextMatchesSection("新增", project, "相关实践成果", [{ ...mappings[0], confidence: 0.8 }]), false);
});

test("网页只有一条获奖记录时会把第二条本地获奖资料列为待补建", () => {
  const award = RESUME_SCHEMA.find((section) => section.id === "award");
  const profile = Object.fromEntries(RESUME_SCHEMA.map((section) => [section.id, section.repeatable ? [] : {}]));
  profile.award = [{ name: "竞赛一" }, { name: "竞赛二" }];
  const entries = buildProfileEntries(profile, RESUME_SCHEMA);
  const firstAward = entries.find((entry) => entry.key === "award.0.name");
  const target = {
    metadata: { label: "奖励名称", sectionContext: "获奖经验", controlType: "input", inputType: "text" }
  };
  const pending = pendingRepeatableEntries({
    entries,
    targets: [target],
    matches: [{ entry: firstAward, sourceKey: firstAward.key, target }]
  }, award);

  assert.deepEqual(pending.map((entry) => entry.key), ["award.1.name"]);
});

test("未使用资料只统计本次未成功写入且允许自动填写的条目", () => {
  const entries = [
    { key: "award.0.name", sectionId: "award", sectionTitle: "获奖经历", label: "奖项名称" },
    { key: "award.1.name", sectionId: "award", sectionTitle: "获奖经历", label: "奖项名称" },
    { key: "project.0.dateRange.endDate", sectionId: "project", sectionTitle: "项目经历", label: "结束日期", skipAutoFill: true }
  ];
  assert.deepEqual(findUnusedProfileEntries(entries, new Set(["award.0.name"])), [{
    key: "award.1.name",
    sectionId: "award",
    sectionTitle: "获奖经历",
    label: "奖项名称",
    itemIndex: 1
  }]);
});
