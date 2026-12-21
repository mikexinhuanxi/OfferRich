import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile } from "node:fs/promises";
import "../resume-schema.js";

const {
  CUSTOM_RESUME_SECTION,
  FIELD_COUNT,
  isFieldVisibleInItem,
  OPTION_SETS,
  RESUME_EDITOR_SCHEMA,
  RESUME_SCHEMA,
  sortRepeatableItems
} = globalThis.OfferResumeSchema;

const EXPECTED_SECTIONS = [
  "基本信息", "求职期望", "教育经历", "实习经历", "项目经历", "在校职务", "校园活动",
  "家庭成员", "获奖经历", "英语能力", "证书信息", "论文期刊", "软著/专利成果", "自我介绍"
];

test("包含 OfferLink 的 14 个在线简历信息分区", () => {
  assert.deepEqual(RESUME_SCHEMA.map((section) => section.title), EXPECTED_SECTIONS);
});

test("字段总数包含邮编、教育形式、颁发单位和特长字段", () => {
  assert.equal(FIELD_COUNT, 118);
});

test("旧简历补空特长，新字段经保存格式往返保留且不覆盖兴趣爱好", async () => {
  const app = await readFile(new URL("../app.js", import.meta.url), "utf8");
  const context = vm.createContext({ RESUME_SCHEMA, CUSTOM_RESUME_SECTION,
    sortRepeatableItems: globalThis.OfferResumeSchema.sortRepeatableItems });
  vm.runInContext(app.slice(app.indexOf("function createInitialState()"), app.indexOf("function escapeHtml(")), context);
  vm.runInContext(app.slice(app.indexOf("function mergeStoredItem("), app.indexOf("function loadProfile(")), context);
  const oldProfile = { basicInfo: { name: "测试姓名", hobbies: "摄影" } };
  const restored = context.mergeStoredState(oldProfile);
  assert.equal(restored.basicInfo.specialties, "");
  assert.equal(restored.basicInfo.hobbies, "摄影");
  assert.equal(oldProfile.basicInfo.specialties, undefined);
  restored.basicInfo.specialties = "钢琴演奏";
  const roundTrip = context.mergeStoredState(JSON.parse(JSON.stringify(restored)));
  assert.equal(roundTrip.basicInfo.specialties, "钢琴演奏");
  assert.equal(roundTrip.basicInfo.hobbies, "摄影");
});

test("简历目录只增加一个仅支持手动使用的自定义信息分区", () => {
  assert.equal(RESUME_EDITOR_SCHEMA.filter((section) => section.id === CUSTOM_RESUME_SECTION.id).length, 1);
  assert.equal(RESUME_SCHEMA.some((section) => section.id === CUSTOM_RESUME_SECTION.id), false);
  assert.equal(CUSTOM_RESUME_SECTION.editorOnly, true);
  assert.equal(CUSTOM_RESUME_SECTION.customRows, true);
  assert.equal(CUSTOM_RESUME_SECTION.repeatable, true);
  assert.deepEqual(CUSTOM_RESUME_SECTION.fields.map((field) => [field.label, field.type]), [
    ["小标题", "text"],
    ["内容", "textarea"]
  ]);
  assert.equal(CUSTOM_RESUME_SECTION.fields.some((field) => ["select", "radio", "dependent-select", "region"].includes(field.type)), false);
});

test("基本信息包含姓名全拼、婚姻状况、健康状况和通信地址", () => {
  const basicInfo = RESUME_SCHEMA.find((section) => section.id === "basicInfo");
  const fields = Object.fromEntries(basicInfo.fields.map((field) => [field.id, field]));

  assert.equal(fields.fullNamePinyin.label, "姓名全拼");
  assert.equal(fields.maritalStatus.label, "婚姻状况");
  assert.deepEqual(
    OPTION_SETS[fields.maritalStatus.optionSet].map((option) => option.value),
    ["已婚", "未婚", "离异", "保密"]
  );
  assert.equal(fields.healthStatus.label, "健康状况");
  assert.deepEqual(
    OPTION_SETS[fields.healthStatus.optionSet].map((option) => option.value),
    ["健康", "良好", "有病史"]
  );
  assert.equal(fields.mailingAddress.label, "通信地址");
  assert.equal(fields.postalCode.label, "邮编");
  assert.equal(fields.postalCode.defaultValue, undefined);
});

test("教育经历包含统招全日制教育形式", () => {
  const education = RESUME_SCHEMA.find((section) => section.id === "education");
  const educationForm = education.fields.find((field) => field.id === "educationForm");
  assert.equal(educationForm.label, "教育形式");
  assert.equal(educationForm.defaultValue, "统招全日制");
  assert.equal(educationForm.fillDefaultWhenMissing, true);
  assert.deepEqual(
    OPTION_SETS[educationForm.optionSet].map((option) => option.value),
    ["统招全日制", "统招非全日制", "自考", "函授", "成人教育"]
  );
});

test("教育经历支持初中和高中，并按起始日期排序", () => {
  const education = RESUME_SCHEMA.find((section) => section.id === "education");
  assert.deepEqual(
    OPTION_SETS.educationLevel.map((option) => option.value),
    ["初中", "高中", "专科", "本科", "硕士", "博士"]
  );

  const highSchool = { educationLevel: "高中" };
  const juniorHigh = { educationLevel: "初中" };
  const visibleForHighSchool = education.fields
    .filter((field) => isFieldVisibleInItem(education, field, highSchool))
    .map((field) => field.id);
  assert.deepEqual(visibleForHighSchool, ["schoolName", "schoolCity", "educationLevel", "educationForm", "trainingMode", "dateRange"]);
  assert.deepEqual(
    education.fields.filter((field) => isFieldVisibleInItem(education, field, juniorHigh)).map((field) => field.id),
    visibleForHighSchool
  );

  const ordered = sortRepeatableItems(education, [
    { schoolName: "高中", dateRange: { startDate: "2012-09-01" } },
    { schoolName: "无日期" },
    { schoolName: "初中", dateRange: { startDate: "2009-09-01" } }
  ]);
  assert.deepEqual(ordered.map((item) => item.schoolName), ["初中", "高中", "无日期"]);
});

test("获奖经历包含颁发单位", () => {
  const award = RESUME_SCHEMA.find((section) => section.id === "award");
  const awardingUnit = award.fields.find((field) => field.id === "awardingUnit");
  assert.equal(awardingUnit.label, "颁发单位");
  assert.equal(awardingUnit.type, "text");
  assert.equal(awardingUnit.placeholder, "请输入颁发单位");
});

test("教育经历默认包含挂科门数 0，英语水平默认 CET-6", () => {
  const education = RESUME_SCHEMA.find((section) => section.id === "education");
  const failedCourseCount = education.fields.find((field) => field.id === "failedCourseCount");
  assert.equal(failedCourseCount.type, "number");
  assert.equal(failedCourseCount.label, "挂科门数");
  assert.equal(failedCourseCount.defaultValue, "0");
  assert.equal(failedCourseCount.fillDefaultWhenMissing, true);

  const english = RESUME_SCHEMA.find((section) => section.id === "englishAbility");
  const level = english.fields.find((field) => field.id === "level");
  const score = english.fields.find((field) => field.id === "score");
  assert.equal(level.defaultValue, "CET-6（六级）");
  assert.equal(level.fillDefaultWhenMissing, true);
  assert.equal(score.label, "外语成绩");
});

test("性别和应届状态使用单选，证件、民族和政治面貌使用下拉", () => {
  const basicInfo = RESUME_SCHEMA.find((section) => section.id === "basicInfo");
  const fields = Object.fromEntries(basicInfo.fields.map((field) => [field.id, field]));

  assert.equal(fields.gender.type, "radio");
  assert.equal(fields.idType.type, "select");
  assert.equal(fields.ethnicity.type, "select");
  assert.equal(fields.politicalStatus.type, "select");
  assert.equal(fields.nativePlace.type, "region");
  assert.equal(fields.isFreshGraduate.type, "radio");
  assert.deepEqual(
    OPTION_SETS[fields.isFreshGraduate.optionSet].map((option) => option.value),
    ["是", "否"]
  );
});

test("基本信息为四类省市字段保留独立资料值", () => {
  const basicInfo = RESUME_SCHEMA.find((section) => section.id === "basicInfo");
  const fields = Object.fromEntries(basicInfo.fields.map((field) => [field.id, field]));

  assert.equal(fields.collegeEntrancePlace.label, "高考生源地");
  assert.equal(fields.homeCity.label, "户口所在地");
  assert.equal(fields.currentCity.label, "现居住城市");
  assert.equal(fields.schoolCity.label, "就读院校所在城市");
  for (const id of ["collegeEntrancePlace", "homeCity", "currentCity", "schoolCity"]) {
    assert.equal(fields[id].type, "region");
  }
});

test("每个分区内的字段 id 唯一且选项引用有效", () => {
  for (const section of RESUME_SCHEMA) {
    const ids = section.fields.map((field) => field.id);
    assert.equal(new Set(ids).size, ids.length, `${section.title} 出现重复字段 id`);
    for (const field of section.fields) {
      if (["select", "radio"].includes(field.type)) {
        assert.ok(OPTION_SETS[field.optionSet], `${section.title}.${field.id} 的选项不存在`);
      }
    }
  }
});

test("软著/专利成果的专利类型包含软件著作权", () => {
  const patent = RESUME_SCHEMA.find((section) => section.id === "patent");
  const patentType = patent.fields.find((field) => field.id === "patentType");
  assert.deepEqual(OPTION_SETS[patentType.optionSet].map((option) => option.value), [
    "发明专利", "实用新型专利", "外观设计专利", "软件著作权"
  ]);
});

test("需要大量填写的信息使用文本域", () => {
  const longTextLabels = ["职务描述", "奖项描述", "证书描述", "自我介绍", "内容"];
  const textareas = RESUME_EDITOR_SCHEMA
    .flatMap((section) => section.fields.filter((field) => field.type === "textarea"))
    .map((field) => field.label);
  for (const label of longTextLabels) assert.ok(textareas.includes(label), `${label} 未使用文本域`);
});

test("论文和专利默认折叠，其他可重复经历默认创建一条", () => {
  const repeatable = RESUME_SCHEMA.filter((section) => section.repeatable);
  for (const section of repeatable) {
    const expected = ["paper", "patent"].includes(section.id) ? 0 : 1;
    assert.equal(section.initialItems, expected, section.title);
  }
});

test("专业分类依赖学历字段", () => {
  const education = RESUME_SCHEMA.find((section) => section.id === "education");
  const majorCategory = education.fields.find((field) => field.id === "majorCategory");
  assert.equal(majorCategory.type, "dependent-select");
  assert.equal(majorCategory.dependsOn, "educationLevel");
});

test("五个经历分区使用一个起止日期字段承载两个日期值", () => {
  for (const sectionId of ["education", "internship", "project", "campusPosition", "campusActivity"]) {
    const section = RESUME_SCHEMA.find((item) => item.id === sectionId);
    const range = section.fields.find((field) => field.id === "dateRange");
    assert.equal(range.type, "date-range", section.title);
    assert.equal(range.label, "起止日期", section.title);
  }
});
