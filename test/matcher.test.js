import test from "node:test";
import assert from "node:assert/strict";
import "../resume-schema.js";
import "../content/matcher.js";

const samplePhone = '138' + '0'.repeat(8);

const { RESUME_EDITOR_SCHEMA, RESUME_SCHEMA } = globalThis.OfferResumeSchema;
const { buildProfileEntries, matchEntriesForTitle, matchEntryForTitle, matchEntriesToTargets, mergeAiMappings, normalizeText, scoreMatch, sectionTitleMatches, splitRegionValue, valueMatches } = globalThis.OfferFieldMatcher;

function blankProfile() {
  return Object.fromEntries(RESUME_SCHEMA.map((section) => [section.id, section.repeatable ? [] : {}]));
}

function target(top, metadata) {
  return { top, left: 0, metadata: { controlType: "input", inputType: "text", ...metadata } };
}

test("国聘荣誉奖励的获得时间仅在明确对应获奖日期时解除证书日期冲突", () => {
  const entries = buildProfileEntries({ award: [{ date: "2023-02-01" }], certificate: [{ date: "2024-04-01" }] }, RESUME_SCHEMA);
  const award = entries.find(e => e.sectionId === "award");
  const certificate = entries.find(e => e.sectionId === "certificate");
  const metadata = { controlType: "input", label: "获得时间", recruitmentSystem: "iguopin", systemField: "award.date" };
  assert.ok(scoreMatch(award, metadata) >= 100);
  assert.equal(scoreMatch(certificate, metadata), 0);
  assert.equal(scoreMatch(award, { ...metadata, ariaLabel: "取证时间" }), 0);
  assert.equal(scoreMatch(award, { ...metadata, recruitmentSystem: "beisen" }), 0);
  assert.equal(scoreMatch(award, { ...metadata, systemField: "" }), 0);
  assert.ok(scoreMatch(certificate, { ...metadata, systemField: "" }) >= 100);
});

test("特长与兴趣爱好独立匹配，手动预览与标题定位使用同一份字段", () => {
  const profile = { basicInfo: { hobbies: "摄影", specialties: "钢琴演奏" } };
  const entries = buildProfileEntries(profile, RESUME_SCHEMA);
  const manual = buildProfileEntries(profile, RESUME_EDITOR_SCHEMA, { includeEditorOnly: true });
  assert.equal(manual.find(entry => entry.fieldId === "specialties")?.value, "钢琴演奏");
  assert.equal(matchEntryForTitle(manual, "个人特长")?.entry.fieldId, "specialties");
  for (const label of ["特长", "个人特长", "个人专长", "专长", "special skills", "special talents"]) {
    const matches = matchEntriesToTargets(entries, [
      target(100, { label: "兴趣爱好" }), target(200, { label, controlType: "textarea" })
    ]);
    assert.deepEqual(matches.map(match => [match.entry.fieldId, match.entry.value]), [["hobbies", "摄影"], ["specialties", "钢琴演奏"]]);
  }
});

test("没有特长资料时规则和AI不以兴趣爱好或自我介绍代填，特长也不代填爱好", () => {
  const source = buildProfileEntries({ basicInfo: { hobbies: "摄影" }, selfIntroduction: { content: "自我介绍" } }, RESUME_SCHEMA);
  const fields = [target(100, { label: "特长" })];
  assert.equal(matchEntriesToTargets(source, fields).length, 0);
  for (const entry of source) {
    assert.equal(mergeAiMappings(source, fields, [], [{ targetIndex: 0, entryKey: entry.key, confidence: 0.99 }]).length, 0);
  }
  const specialties = buildProfileEntries({ basicInfo: { specialties: "钢琴演奏" } }, RESUME_SCHEMA);
  const hobbiesTarget = [target(100, { label: "兴趣爱好" })];
  assert.equal(matchEntriesToTargets(specialties, hobbiesTarget).length, 0);
  assert.equal(mergeAiMappings(specialties, hobbiesTarget, [], [{ targetIndex: 0, entryKey: specialties[0].key, confidence: 0.99 }]).length, 0);
});

test("简历条目保持 schema 从上到下的顺序", () => {
  const profile = blankProfile();
  profile.basicInfo = { name: "张三", phone: samplePhone, email: "a@example.com" };
  profile.education = [{ schoolName: "示例大学", major: "计算机科学" }];
  const entries = buildProfileEntries(profile, RESUME_SCHEMA);
  assert.deepEqual(entries.map((entry) => entry.key), [
    "basicInfo.0.name",
    "basicInfo.0.phone",
    "basicInfo.0.email",
    "education.0.schoolName",
    "education.0.educationForm",
    "education.0.major",
    "education.0.failedCourseCount",
    "englishAbility.0.level"
  ]);
});

test("自定义信息默认不参与匹配，但手动模式可以生成可填写资料条目", () => {
  const profile = blankProfile();
  profile.customInfo = [{ subtitle: "个人主页", content: "https://example.com" }];
  const entries = buildProfileEntries(profile, RESUME_EDITOR_SCHEMA);

  assert.equal(entries.some((entry) => entry.sectionId === "customInfo"), false);
  assert.deepEqual(matchEntriesToTargets(entries, [
    target(100, { label: "个人主页", controlType: "input" })
  ]), []);

  const manualEntries = buildProfileEntries(profile, RESUME_EDITOR_SCHEMA, { includeEditorOnly: true });
  const customEntry = manualEntries.find((entry) => entry.sectionId === "customInfo");
  assert.deepEqual(
    { label: customEntry.label, value: customEntry.value, fieldType: customEntry.fieldType },
    { label: "个人主页", value: "https://example.com", fieldType: "textarea" }
  );
  assert.equal(matchEntriesForTitle(manualEntries, "个人主页")[0]?.entry, customEntry);
});

test("中文标签、英文 name 和占位文案都能参与匹配", () => {
  const profile = blankProfile();
  profile.basicInfo = { name: "张三", phone: samplePhone, email: "a@example.com" };
  const [name, phone, email] = buildProfileEntries(profile, RESUME_SCHEMA);
  assert.ok(scoreMatch(name, { label: "姓名", controlType: "input" }) >= 100);
  assert.ok(scoreMatch(phone, { name: "mobilePhone", controlType: "input" }) >= 58);
  assert.ok(scoreMatch(email, { placeholder: "Please enter email", controlType: "input" }) >= 58);
});

test("新增基本信息字段支持常见中英文名称匹配", () => {
  const profile = blankProfile();
  profile.basicInfo = {
    fullNamePinyin: "ZHANG SAN",
    maritalStatus: "未婚",
    healthStatus: "健康",
    mailingAddress: "上海市浦东新区"
  };
  const entries = buildProfileEntries(profile, RESUME_SCHEMA);
  const fullNamePinyin = entries.find((entry) => entry.fieldId === "fullNamePinyin");
  const maritalStatus = entries.find((entry) => entry.fieldId === "maritalStatus");
  const healthStatus = entries.find((entry) => entry.fieldId === "healthStatus");
  const mailingAddress = entries.find((entry) => entry.fieldId === "mailingAddress");

  assert.ok(scoreMatch(fullNamePinyin, { label: "姓名拼音", controlType: "input" }) >= 100);
  assert.ok(scoreMatch(fullNamePinyin, { label: "英文名", controlType: "input" }) >= 100);
  assert.ok(scoreMatch(maritalStatus, { name: "maritalStatus", controlType: "combobox" }) >= 58);
  assert.ok(scoreMatch(healthStatus, { label: "身体状况", controlType: "combobox" }) >= 100);
  assert.ok(scoreMatch(mailingAddress, { placeholder: "请输入通讯地址", controlType: "input" }) >= 70);
});

test("教育形式、项目角色和获奖页面别名可以匹配", () => {
  const profile = blankProfile();
  profile.education = [{ educationForm: "统招全日制" }];
  profile.project = [{ role: "队长", details: "项目描述" }];
  profile.award = [{ name: "数学建模竞赛", awardingUnit: "校团委", level: "省级", description: "详细描述" }];
  const entries = buildProfileEntries(profile, RESUME_SCHEMA);
  const find = (sectionId, fieldId) => entries.find((entry) => entry.sectionId === sectionId && entry.fieldId === fieldId);

  assert.ok(scoreMatch(find("education", "educationForm"), { label: "教育形式", controlType: "combobox" }) >= 100);
  assert.ok(scoreMatch(find("project", "role"), { label: "担任职位/角色", controlType: "input" }) >= 70);
  assert.ok(scoreMatch(find("award", "name"), { label: "奖励名称", controlType: "input" }) >= 100);
  assert.ok(scoreMatch(find("award", "awardingUnit"), { label: "颁奖单位", controlType: "input" }) >= 100);
  assert.ok(scoreMatch(find("award", "awardingUnit"), { label: "颁发机构", controlType: "input" }) >= 100);
  assert.ok(scoreMatch(find("award", "level"), { label: "级别", controlType: "combobox" }) >= 100);
  assert.ok(scoreMatch(find("award", "description"), { label: "详细描述", controlType: "input" }) >= 100);
});

test("初中和高中经历只生成基础字段，并按起始日期顺序生成网页资料", () => {
  const profile = blankProfile();
  profile.education = [
    {
      schoolName: "高中学校",
      schoolCity: "北京市",
      educationLevel: "高中",
      educationForm: "统招全日制",
      dateRange: { startDate: "2012-09-01", endDate: "2015-06-30" },
      major: "不应生成",
      description: "不应生成"
    },
    {
      schoolName: "初中学校",
      schoolCity: "北京市",
      educationLevel: "初中",
      educationForm: "统招全日制",
      dateRange: { startDate: "2009-09-01", endDate: "2012-06-30" },
      collegeName: "不应生成"
    }
  ];

  const entries = buildProfileEntries(profile, RESUME_SCHEMA).filter((entry) => entry.sectionId === "education");
  assert.deepEqual(entries.map((entry) => [entry.key, entry.fieldId, entry.value]), [
    ["education.0.schoolName", "schoolName", "初中学校"],
    ["education.0.schoolCity", "schoolCity", "北京市"],
    ["education.0.educationLevel", "educationLevel", "初中"],
    ["education.0.educationForm", "educationForm", "统招全日制"],
    ["education.0.dateRange.startDate", "dateRange", "2009-09-01"],
    ["education.0.dateRange.endDate", "dateRange", "2012-06-30"],
    ["education.1.schoolName", "schoolName", "高中学校"],
    ["education.1.schoolCity", "schoolCity", "北京市"],
    ["education.1.educationLevel", "educationLevel", "高中"],
    ["education.1.educationForm", "educationForm", "统招全日制"],
    ["education.1.dateRange.startDate", "dateRange", "2012-09-01"],
    ["education.1.dateRange.endDate", "dateRange", "2015-06-30"]
  ]);
});

test("获奖经历大标题支持经历、经验、情况、记录和荣誉等奖励语义", () => {
  for (const title of ["获奖经历", "获奖经验", "获奖情况", "获奖信息记录", "奖励经历", "奖项经验", "荣誉奖励情况"]) {
    assert.equal(sectionTitleMatches("award", title), true, title);
  }
  assert.equal(sectionTitleMatches("award", "获奖名称"), false);
  assert.equal(sectionTitleMatches("project", "获奖经验"), false);
});

test("软著/专利成果大标题兼容旧称和软件著作权别名", () => {
  for (const title of ["软著/专利成果", "专利成果", "软件著作权", "软著成果信息"]) {
    assert.equal(sectionTitleMatches("patent", title), true, title);
  }
  assert.equal(sectionTitleMatches("patent", "专利名称"), false);
});

test("所有多条分区都支持常见近义大标题，但不会把普通字段标签当成大标题", () => {
  const semanticTitles = {
    education: "学习背景情况",
    internship: "职业履历信息",
    project: "参与项目实践",
    campusPosition: "学生干部任职",
    campusActivity: "校内实践活动",
    familyMember: "主要家庭成员信息",
    award: "奖惩情况记录",
    certificate: "职业资格证书情况",
    paper: "学术论文发表成果",
    patent: "发明专利信息"
  };
  for (const [sectionId, title] of Object.entries(semanticTitles)) {
    assert.equal(sectionTitleMatches(sectionId, title), true, `${sectionId}: ${title}`);
  }
  for (const [sectionId, fieldLabel] of Object.entries({
    education: "学校名称",
    internship: "公司名称",
    project: "项目名称",
    campusPosition: "职务名称",
    campusActivity: "活动名称",
    familyMember: "成员姓名",
    award: "获奖名称",
    certificate: "证书名称",
    paper: "论文名称",
    patent: "专利名称"
  })) {
    assert.equal(sectionTitleMatches(sectionId, fieldLabel), false, `${sectionId}: ${fieldLabel}`);
  }
});

test("AI 只能补充规则尚未识别的大标题，不能覆盖已确认的大标题边界", () => {
  const profile = blankProfile();
  profile.project = [{ projectName: "语义检索项目" }];
  const [projectName] = buildProfileEntries(profile, RESUME_SCHEMA).filter((entry) => entry.sectionId === "project");
  const unknownHeading = target(100, { label: "项目名称", sectionContext: "相关实践成果" });
  unknownHeading.aiSectionId = "project";
  const recognizedInternship = target(200, { label: "项目名称", sectionContext: "实习经历" });
  recognizedInternship.aiSectionId = "project";

  assert.equal(matchEntriesToTargets([projectName], [unknownHeading]).length, 1);
  assert.equal(matchEntriesToTargets([projectName], [recognizedInternship]).length, 0);
});

test("当前招聘页的外语成绩和挂科门数可以匹配", () => {
  const profile = blankProfile();
  profile.education = [{ failedCourseCount: "0" }];
  profile.englishAbility = { score: "427" };
  const entries = buildProfileEntries(profile, RESUME_SCHEMA);
  const failedCourseCount = entries.find((entry) => entry.fieldId === "failedCourseCount");
  const score = entries.find((entry) => entry.fieldId === "score");

  assert.equal(failedCourseCount.value, "0");
  assert.ok(scoreMatch(failedCourseCount, { label: "挂科门数", controlType: "input" }) >= 100);
  assert.ok(scoreMatch(score, { label: "外语成绩", controlType: "input" }) >= 100);
  assert.ok(scoreMatch(score, { label: "成绩", controlType: "input" }) >= 100);
});

test("旧版资料缺少新增字段时使用明确的兼容默认值", () => {
  const profile = blankProfile();
  profile.education = [{}];
  const entries = buildProfileEntries(profile, RESUME_SCHEMA);
  assert.deepEqual(entries.map((entry) => [entry.sectionId, entry.fieldId, entry.value]), [
    ["education", "educationForm", "统招全日制"],
    ["education", "failedCourseCount", "0"],
    ["englishAbility", "level", "CET-6（六级）"]
  ]);
});

test("同一重复分区的多条资料按顺序匹配到多个网页条目", () => {
  const profile = blankProfile();
  profile.education = [
    { educationForm: "统招全日制" },
    { educationForm: "统招非全日制" }
  ];
  const matches = matchEntriesToTargets(buildProfileEntries(profile, RESUME_SCHEMA), [
    target(100, { label: "教育形式", sectionContext: "教育经历", controlType: "combobox" }),
    target(200, { label: "教育形式", sectionContext: "教育经历", controlType: "combobox" })
  ]);
  assert.deepEqual(matches.map((match) => match.entry.value), ["统招全日制", "统招非全日制"]);
});

test("两条教育学历和两条获奖经历不会互相抢占", () => {
  const profile = blankProfile();
  profile.education = [{ educationLevel: "硕士" }, { educationLevel: "本科" }];
  profile.award = [{ name: "竞赛一", level: "国家级" }, { name: "竞赛二", level: "省级" }];
  const entries = buildProfileEntries(profile, RESUME_SCHEMA);
  const matches = matchEntriesToTargets(entries, [
    target(100, { label: "学历", sectionContext: "教育经历", controlType: "combobox" }),
    target(200, { label: "学历", sectionContext: "教育经历", controlType: "combobox" }),
    target(300, { label: "奖励名称", sectionContext: "获奖经验", controlType: "input" }),
    target(400, { label: "奖励名称", sectionContext: "荣誉奖励情况", controlType: "input" })
  ]);

  assert.deepEqual(matches.map((match) => match.entry.value), ["硕士", "本科", "竞赛一", "竞赛二"]);
});

test("复核后获奖区块为空时会按大标题绑定两条本地获奖资料", () => {
  const profile = blankProfile();
  profile.award = [{ name: "竞赛一" }, { name: "竞赛二" }];
  const firstGroup = {};
  const secondGroup = {};
  const matches = matchEntriesToTargets(buildProfileEntries(profile, RESUME_SCHEMA), [
    { ...target(100, { label: "奖励名称", sectionContext: "获奖经验", currentValue: "" }), repeatGroupKey: firstGroup },
    { ...target(200, { label: "奖励名称", sectionContext: "获奖经验", currentValue: "" }), repeatGroupKey: secondGroup }
  ], 70, { strictRepeatBinding: true });

  assert.deepEqual(matches.map((match) => [match.sourceKey, match.entry.value]), [
    ["award.0.name", "竞赛一"],
    ["award.1.name", "竞赛二"]
  ]);
});

test("教育网页区块按已有学校和学历绑定到对应资料，而不是只按段落顺序", () => {
  const profile = blankProfile();
  profile.education = [
    { schoolName: "硕士院校", educationLevel: "硕士", dateRange: { startDate: "2024-09-01", endDate: "2027-06-30" } },
    { schoolName: "本科院校", educationLevel: "本科", dateRange: { startDate: "2020-09-01", endDate: "2024-06-30" } }
  ];
  const matches = matchEntriesToTargets(buildProfileEntries(profile, RESUME_SCHEMA), [
    target(100, { label: "学历", sectionContext: "教育经历", controlType: "combobox", currentValue: "本科" }),
    target(110, { label: "开始时间", sectionContext: "教育经历", inputType: "text", currentValue: "2020-09-01" }),
    target(120, { label: "结束时间", sectionContext: "教育经历", inputType: "text", currentValue: "2024-06-30" }),
    target(130, { label: "学校", sectionContext: "教育经历", currentValue: "本科院校" }),
    target(200, { label: "学历", sectionContext: "教育经历", controlType: "combobox", currentValue: "硕士" }),
    target(210, { label: "开始时间", sectionContext: "教育经历", inputType: "text", currentValue: "2024-09-01" }),
    target(220, { label: "结束时间", sectionContext: "教育经历", inputType: "text", currentValue: "2027-06-30" }),
    target(230, { label: "学校", sectionContext: "教育经历", currentValue: "硕士院校" })
  ]);

  assert.deepEqual(matches.map((match) => [match.target.top, match.entry.fieldId, match.entry.value]), [
    [100, "educationLevel", "本科"],
    [110, "dateRange", "2020-09-01"],
    [120, "dateRange", "2024-06-30"],
    [130, "schoolName", "本科院校"],
    [200, "educationLevel", "硕士"],
    [210, "dateRange", "2024-09-01"],
    [220, "dateRange", "2027-06-30"],
    [230, "schoolName", "硕士院校"]
  ]);
});

test("实习、项目、职务、获奖、证书、论文和专利区块都按锚点值绑定", () => {
  const profile = blankProfile();
  profile.internship = [{ companyName: "实习二" }, { companyName: "实习一" }];
  profile.project = [{ projectName: "项目二" }, { projectName: "项目一" }];
  profile.campusPosition = [{ positionName: "职务二" }, { positionName: "职务一" }];
  profile.award = [{ category: "奖项二类别", name: "奖项二" }, { category: "奖项一类别", name: "奖项一" }];
  profile.certificate = [{ name: "证书二" }, { name: "证书一" }];
  profile.paper = [
    { publicationDate: "2024-01-01", paperName: "论文二" },
    { publicationDate: "2023-01-01", paperName: "论文一" }
  ];
  profile.patent = [
    { publicationDate: "2024-02-01", patentName: "专利二" },
    { publicationDate: "2023-02-01", patentName: "专利一" }
  ];
  const sections = [
    ["internship", "公司", "实习经历", ["实习一"], ["实习二"]],
    ["project", "项目名称", "项目经历", ["项目一"], ["项目二"]],
    ["campusPosition", "职务名称", "在校职务", ["职务一"], ["职务二"]],
    ["award", ["奖项类别", "奖项名称"], "获奖经历", ["奖项一类别", "奖项一"], ["奖项二类别", "奖项二"]],
    ["certificate", "证书名称", "证书信息", ["证书一"], ["证书二"]],
    ["paper", ["发表时间", "论文名称"], "论文期刊", ["2023-01-01", "论文一"], ["2024-01-01", "论文二"]],
    ["patent", ["发表时间", "专利名称"], "软著/专利成果", ["2023-02-01", "专利一"], ["2024-02-01", "专利二"]]
  ];
  const targets = [];
  let top = 100;
  for (const [_sectionId, labels, sectionTitle, firstValues, secondValues] of sections) {
    const normalizedLabels = Array.isArray(labels) ? labels : [labels];
    const normalizedFirstValues = Array.isArray(firstValues) ? firstValues : [firstValues];
    const normalizedSecondValues = Array.isArray(secondValues) ? secondValues : [secondValues];
    for (let index = 0; index < normalizedLabels.length; index += 1) {
      targets.push(target(top++, { label: normalizedLabels[index], sectionContext: sectionTitle, currentValue: normalizedFirstValues[index] }));
    }
    for (let index = 0; index < normalizedLabels.length; index += 1) {
      targets.push(target(top++, { label: normalizedLabels[index], sectionContext: sectionTitle, currentValue: normalizedSecondValues[index] }));
    }
  }
  const matches = matchEntriesToTargets(buildProfileEntries(profile, RESUME_SCHEMA), targets);
  assert.deepEqual(
    sections.map(([sectionId]) => matches.filter((match) => match.entry.sectionId === sectionId).map((match) => match.entry.value)),
    sections.map(([, labels, , firstValues, secondValues]) => {
      const count = Array.isArray(labels) ? labels.length : 1;
      const first = Array.isArray(firstValues) ? firstValues : [firstValues];
      const second = Array.isArray(secondValues) ? secondValues : [secondValues];
      return [...first.slice(0, count), ...second.slice(0, count)];
    })
  );
});

test("实习经历大标题不会接收其他经历分区的资料", () => {
  const profile = blankProfile();
  profile.campusPosition = [{
    activityName: "学生会",
    positionName: "主席",
    dateRange: { startDate: "2022-09-01", endDate: "2023-06-30" },
    description: "负责组织活动"
  }];
  const targets = [
    target(100, { label: "公司名称", sectionContext: "实习/工作经验", currentValue: "学生会" }),
    target(110, { label: "职位名称", sectionContext: "实习/工作经验", currentValue: "主席" }),
    target(120, { label: "开始时间", sectionContext: "实习/工作经验", currentValue: "2022-09-01" }),
    target(130, { label: "结束时间", sectionContext: "实习/工作经验", currentValue: "2023-06-30" }),
    target(140, { label: "详细内容", sectionContext: "实习/工作经验", currentValue: "负责组织活动" })
  ];
  const entries = buildProfileEntries(profile, RESUME_SCHEMA);

  assert.deepEqual(matchEntriesToTargets(entries, targets), []);
  assert.deepEqual(matchEntriesToTargets(entries, targets, 70, { strictRepeatBinding: true }), []);
});

test("页面目标按从上到下匹配，同名字段用分区上下文区分", () => {
  const profile = blankProfile();
  profile.basicInfo = { name: "张三" };
  profile.familyMember = [{ name: "张父" }];
  const entries = buildProfileEntries(profile, RESUME_SCHEMA);
  const matches = matchEntriesToTargets(entries, [
    target(100, { label: "姓名", sectionContext: "基本信息" }),
    target(800, { label: "姓名", sectionContext: "家庭成员" })
  ]);
  assert.deepEqual(matches.map((match) => match.entry.value), ["张三", "张父"]);
});

test("起止日期会展开为开始和结束两个顺序值", () => {
  const profile = blankProfile();
  profile.education = [{ dateRange: { startDate: "2022-09-01", endDate: "2026-06-30" } }];
  const entries = buildProfileEntries(profile, RESUME_SCHEMA);
  assert.deepEqual(entries.map((entry) => entry.label), ["教育形式", "开始日期", "结束日期", "挂科门数", "水平"]);
  assert.ok(entries.every((entry) => !entry.skipAutoFill));
});

test("项目结束日期勾选至今后显示为至今且自动填写会跳过", () => {
  const profile = blankProfile();
  profile.project = [{
    projectName: "校园数据平台",
    dateRange: { startDate: "2025-07-01", endDate: "", endDatePresent: true }
  }];
  const entries = buildProfileEntries(profile, RESUME_SCHEMA);
  assert.deepEqual(entries.map((entry) => entry.label), ["项目名称", "开始日期", "结束日期", "水平"]);
  const endDateEntry = entries.find((entry) => entry.label === "结束日期");
  assert.equal(endDateEntry.value, "至今");
  assert.equal(endDateEntry.skipAutoFill, true);
  const startDateEntry = entries.find((entry) => entry.label === "开始日期");
  assert.equal(startDateEntry.skipAutoFill, false);
});

test("文本标准化消除输入提示和标点差异", () => {
  assert.equal(normalizeText("请输入 手机号："), normalizeText("手机号"));
});

test("手机号同义标签、家庭地址、邮编和紧急联系人方式能匹配到指定资料", () => {
  const profile = blankProfile();
  profile.basicInfo = {
    phone: samplePhone,
    nativePlace: "河北省石家庄市长安区",
    postalCode: "000000",
    emergencyPhone: '139' + '0'.repeat(8)
  };
  const entries = buildProfileEntries(profile, RESUME_SCHEMA);
  const byId = Object.fromEntries(entries.map((entry) => [entry.fieldId, entry]));

  for (const label of ["移动电话", "电话", "手机号码"]) {
    assert.ok(scoreMatch(byId.phone, { label, controlType: "input" }) >= 100, label);
  }
  assert.ok(scoreMatch(byId.nativePlace, { label: "家庭地址", controlType: "input" }) >= 100);
  assert.ok(scoreMatch(byId.nativePlace, { label: "家庭住址", controlType: "input" }) >= 100);
  assert.ok(scoreMatch(byId.postalCode, { label: "邮编", controlType: "input" }) >= 100);
  assert.ok(scoreMatch(byId.postalCode, { autocomplete: "postal-code", controlType: "input" }) >= 70);
  for (const label of ["紧急联系人方式", "紧急联系方式"]) {
    assert.ok(scoreMatch(byId.emergencyPhone, { label, controlType: "input" }) >= 100, label);
  }

  const matches = matchEntriesToTargets(entries, [
    target(100, { label: "电话" }),
    target(200, { label: "家庭地址" }),
    target(300, { label: "邮编" }),
    target(400, { label: "紧急联系方式" })
  ]);
  assert.deepEqual(matches.map((match) => match.entry.fieldId), [
    "phone", "nativePlace", "postalCode", "emergencyPhone"
  ]);
});

test("下拉选项的内部数值和显示文字分别匹配，地区后缀可以省略", () => {
  assert.equal(valueMatches("河北省", 0, "河北"), true);
  assert.equal(valueMatches("石家庄市", 0, "石家庄"), true);
  assert.equal(valueMatches("河北省", 0, "河南"), false);
});
test("家庭称谓和亲子关系用语双向对应，父母及子女身份不混用", () => {
  for (const group of [["父亲", "爸爸", "父子"], ["母亲", "妈妈", "母子"]]) {
    for (const left of group) for (const right of group) assert.equal(valueMatches(left, right), true);
  }
  for (const other of ["母亲", "母子", "儿子", "女儿", "继父", "父女", "父母"]) {
    assert.equal(valueMatches("父亲", other), false);
    assert.equal(valueMatches(other, "父亲"), false);
  }
  for (const other of ["父亲", "父子", "儿子", "女儿", "继母", "母女"]) assert.equal(valueMatches("母亲", other), false);
});
test("家庭成员的称谓标题和亲属关系标题匹配原始资料值", () => {
  const entries = buildProfileEntries({ familyMember: [{ name: "测试成员", relationship: "父亲" }] }, RESUME_SCHEMA);
  for (const label of ["称谓", "成员称谓", "亲属关系", "家庭关系", "与本人关系"]) {
    const fields = [target(100, { label: "姓名", sectionContext: "家庭成员" }),
      target(200, { label, sectionContext: "家庭成员", controlType: "select" })];
    const matches = matchEntriesToTargets(entries, fields);
    assert.equal(matches.find(match => match.entry.fieldId === "relationship")?.entry.value, "父亲");
    assert.equal(matchEntryForTitle(entries, label, "家庭成员")?.entry.fieldId, "relationship");
  }
});

test("网页标题匹配资料项，并用分区上下文消除同名歧义", () => {
  const profile = blankProfile();
  profile.basicInfo = { name: "张三", phone: samplePhone };
  profile.familyMember = [{ name: "张父" }];
  const entries = buildProfileEntries(profile, RESUME_SCHEMA);
  assert.equal(matchEntryForTitle(entries, "* 手机号码：")?.entry.fieldId, "phone");
  assert.equal(matchEntryForTitle(entries, "姓名", "家庭成员")?.entry.value, "张父");
  assert.deepEqual(matchEntriesForTitle(entries, "姓名", "家庭成员").map((match) => match.entry.value), ["张父", "张三"]);
  assert.equal(matchEntryForTitle(entries, "完全无关的标题"), null);
});

test("兼容中国联通的证件号码字段命名", () => {
  const profile = blankProfile();
  profile.basicInfo = { idType: "身份证", idNumber: "TEST-ID-001" };
  const entries = buildProfileEntries(profile, RESUME_SCHEMA);
  const idType = entries.find((entry) => entry.fieldId === "idType");
  const idNumber = entries.find((entry) => entry.fieldId === "idNumber");
  assert.ok(scoreMatch(idType, { label: "证件号码类型", controlType: "combobox" }) >= 100);
  assert.ok(scoreMatch(idNumber, { placeholder: "请填写您有效的证件号码", controlType: "input" }) >= 70);
});

test("姓名全拼不能退化匹配普通姓名或联系人姓名", () => {
  const profile = blankProfile();
  profile.basicInfo = { name: "应聘人甲", emergencyContact: "联系人乙" };
  profile.familyMember = [{ name: "张父" }];
  const entries = buildProfileEntries(profile, RESUME_SCHEMA);
  const matches = matchEntriesToTargets(entries, [
    target(100, { label: "姓名", sectionContext: "个人信息" }),
    target(200, { label: "姓名全拼", sectionContext: "个人信息" }),
    target(300, { label: "紧急联系人", sectionContext: "个人信息" })
  ]);
  assert.deepEqual(matches.map((match) => [match.target.top, match.entry.value]), [
    [100, "应聘人甲"],
    [300, "联系人乙"]
  ]);
});

test("普通文字形式的视觉邻近标签可以参与匹配", () => {
  const profile = blankProfile();
  profile.basicInfo = {
    name: "张三",
    nativePlace: "江苏省南京市",
    collegeEntrancePlace: "安徽省合肥市",
    homeCity: "江苏省南京市",
    currentCity: "上海市浦东新区",
    schoolCity: "湖北省武汉市",
    mailingAddress: "上海市浦东新区示例路"
  };
  const entries = buildProfileEntries(profile, RESUME_SCHEMA);
  const byId = Object.fromEntries(entries.map((entry) => [entry.fieldId, entry]));
  assert.ok(scoreMatch(byId.name, { visualLabel: "姓名", controlType: "input" }) >= 100);
  assert.ok(scoreMatch(byId.nativePlace, { visualLabel: "籍贯", controlType: "combobox" }) >= 100);
  assert.ok(scoreMatch(byId.collegeEntrancePlace, { visualLabel: "高考生源地", controlType: "combobox" }) >= 100);
  assert.ok(scoreMatch(byId.homeCity, { visualLabel: "户口所在地", controlType: "combobox" }) >= 100);
  assert.ok(scoreMatch(byId.schoolCity, { visualLabel: "就读院校所在城市", controlType: "combobox" }) >= 100);
  assert.ok(scoreMatch(byId.currentCity, { visualLabel: "现居住城市", controlType: "combobox" }) >= 100);
  assert.equal(scoreMatch(byId.mailingAddress, { visualLabel: "现居住城市", controlType: "combobox" }), 0);
});

test("省市区地址会按级联控件顺序拆成多个填写任务", () => {
  const profile = blankProfile();
  profile.basicInfo = { currentCity: "上海市浦东新区" };
  const entries = buildProfileEntries(profile, RESUME_SCHEMA);
  const matches = matchEntriesToTargets(entries, [
    target(100, { visualLabel: "现居住城市", controlType: "combobox" }),
    target(100, { visualLabel: "现居住城市", controlType: "combobox" })
  ]);
  assert.deepEqual(splitRegionValue("江苏省南京市鼓楼区中山路"), ["江苏省", "南京市", "鼓楼区"]);
  assert.deepEqual(splitRegionValue("浙江省杭州市西湖区"), ["浙江省", "杭州市", "西湖区"]);
  assert.deepEqual(splitRegionValue("贵州省贵阳市南明区"), ["贵州省", "贵阳市", "南明区"]);
  assert.deepEqual(splitRegionValue("四川省甘孜藏族自治州康定市"), ["四川省", "甘孜藏族自治州", "康定市"]);
  assert.deepEqual(matches.map((match) => match.entry.value), ["上海市", "浦东新区"]);
  assert.deepEqual(matches.map((match) => match.entry.regionParts), [["上海市"], ["浦东新区"]]);
});

test("单个省市级联框会收到完整的逐级选择计划", () => {
  const profile = blankProfile();
  profile.basicInfo = { collegeEntrancePlace: "江苏省南京市" };
  const matches = matchEntriesToTargets(buildProfileEntries(profile, RESUME_SCHEMA), [
    target(100, { visualLabel: "高考生源地", controlType: "combobox" })
  ]);

  assert.equal(matches[0]?.entry.value, "江苏省");
  assert.equal(matches[0]?.entry.regionValue, "江苏省南京市");
  assert.deepEqual(matches[0]?.entry.regionParts, ["江苏省", "南京市"]);
});

test("应届生资料会转换为招聘页面的是或否", () => {
  const freshProfile = blankProfile();
  freshProfile.basicInfo = { workExperience: "应届生" };
  const freshMatches = matchEntriesToTargets(buildProfileEntries(freshProfile, RESUME_SCHEMA), [
    target(100, { visualLabel: "是否为应届毕业生", controlType: "radio" })
  ]);
  assert.equal(freshMatches[0]?.entry.value, "是");

  const experiencedProfile = blankProfile();
  experiencedProfile.basicInfo = { workExperience: "1-3年" };
  const experiencedMatches = matchEntriesToTargets(buildProfileEntries(experiencedProfile, RESUME_SCHEMA), [
    target(100, { visualLabel: "是否为应届毕业生", controlType: "radio" })
  ]);
  assert.equal(experiencedMatches[0]?.entry.value, "否");
});

test("明确填写的应届状态优先匹配是或否单选", () => {
  const profile = blankProfile();
  profile.basicInfo = { isFreshGraduate: "否", workExperience: "应届生" };
  const matches = matchEntriesToTargets(buildProfileEntries(profile, RESUME_SCHEMA), [
    target(100, { visualLabel: "是否为应届毕业生", controlType: "radio" })
  ]);
  assert.equal(matches[0]?.entry.fieldId, "isFreshGraduate");
  assert.equal(matches[0]?.entry.value, "否");
});

test("所有带开始和结束时间的重复经历都绑定同一条本地记录", () => {
  const profile = blankProfile();
  profile.education = [{
    schoolName: "示例大学",
    educationLevel: "硕士",
    dateRange: { startDate: "2024-09-01", endDate: "2027-06-30" }
  }];
  profile.internship = [{
    companyName: "实习公司",
    dateRange: { startDate: "2023-07-01", endDate: "2023-12-31" }
  }];
  profile.project = [{
    projectName: "项目一",
    dateRange: { startDate: "2022-01-01", endDate: "2022-06-30" }
  }];
  profile.campusPosition = [{
    positionName: "学生会主席",
    dateRange: { startDate: "2021-09-01", endDate: "2022-06-30" }
  }];
  profile.campusActivity = [{
    activityName: "志愿活动",
    dateRange: { startDate: "2020-07-01", endDate: "2020-08-31" }
  }];

  const sections = [
    ["education", "schoolName", "学校", "教育经历", "示例大学", "2024-09-01", "2027-06-30"],
    ["internship", "companyName", "公司", "实习经历", "实习公司", "2023-07-01", "2023-12-31"],
    ["project", "projectName", "项目名称", "项目经历", "项目一", "2022-01-01", "2022-06-30"],
    ["campusPosition", "positionName", "职务名称", "在校职务", "学生会主席", "2021-09-01", "2022-06-30"],
    ["campusActivity", "activityName", "活动名称", "校园活动", "志愿活动", "2020-07-01", "2020-08-31"]
  ];
  const targets = [];
  let top = 100;
  for (const [_sectionId, _fieldId, anchor, sectionContext, anchorValue, startDate, endDate] of sections) {
    targets.push(target(top++, { label: anchor, sectionContext, currentValue: anchorValue }));
    targets.push(target(top++, { label: "开始时间", sectionContext, currentValue: startDate }));
    targets.push(target(top++, { label: "结束时间", sectionContext, currentValue: endDate }));
  }

  const matches = matchEntriesToTargets(
    buildProfileEntries(profile, RESUME_SCHEMA),
    targets,
    70,
    { strictRepeatBinding: true }
  );
  let offset = 0;
  for (const [sectionId, fieldId, _anchor, _context, anchorValue, startDate, endDate] of sections) {
    const sectionMatches = matches.slice(offset, offset + 3);
    assert.deepEqual(sectionMatches.map((match) => match.sourceKey), [
      `${sectionId}.0.${fieldId}`,
      `${sectionId}.0.dateRange.startDate`,
      `${sectionId}.0.dateRange.endDate`
    ]);
    assert.deepEqual(sectionMatches.map((match) => match.entry.value), [anchorValue, startDate, endDate]);
    offset += 3;
  }
});

test("重复经历的物理记录键会把日期和其他字段绑定到同一条资料", () => {
  const profile = blankProfile();
  profile.internship = [
    { companyName: "甲公司", position: "前端实习生", dateRange: { startDate: "2023-07-01", endDate: "2023-09-30" } },
    { companyName: "乙公司", position: "后端实习生", dateRange: { startDate: "2024-01-01", endDate: "2024-03-31" } }
  ];
  const entries = buildProfileEntries(profile, RESUME_SCHEMA);
  const firstGroup = {};
  const secondGroup = {};
  const targets = [
    target(100, { label: "公司名称", sectionContext: "实习经历", currentValue: "甲公司" }),
    target(110, { label: "职位", sectionContext: "实习经历", currentValue: "前端实习生" }),
    target(120, { label: "开始时间", sectionContext: "实习经历", currentValue: "2023-07-01" }),
    target(130, { label: "结束时间", sectionContext: "实习经历", currentValue: "2023-09-30" }),
    target(200, { label: "公司名称", sectionContext: "实习经历", currentValue: "乙公司" }),
    target(210, { label: "职位", sectionContext: "实习经历", currentValue: "后端实习生" }),
    target(220, { label: "开始时间", sectionContext: "实习经历", currentValue: "2024-01-01" }),
    target(230, { label: "结束时间", sectionContext: "实习经历", currentValue: "2024-03-31" })
  ];
  targets.slice(0, 4).forEach((item) => { item.repeatGroupKey = firstGroup; });
  targets.slice(4).forEach((item) => { item.repeatGroupKey = secondGroup; });

  const matches = matchEntriesToTargets(entries, targets, 70, { strictRepeatBinding: true });
  assert.deepEqual(matches.map((match) => match.sourceKey), [
    "internship.0.companyName",
    "internship.0.position",
    "internship.0.dateRange.startDate",
    "internship.0.dateRange.endDate",
    "internship.1.companyName",
    "internship.1.position",
    "internship.1.dateRange.startDate",
    "internship.1.dateRange.endDate"
  ]);
});

test("复核扫描时只有同一段经历的开始和结束日期同时一致才允许日期证据绑定", () => {
  const profile = blankProfile();
  profile.project = [{
    projectName: "我的项目",
    dateRange: { startDate: "2023-01-01", endDate: "2023-06-30" }
  }];
  const entries = buildProfileEntries(profile, RESUME_SCHEMA);
  const group = {};
  const matches = matchEntriesToTargets(entries, [
    { ...target(100, { label: "开始时间", sectionContext: "项目经历", currentValue: "2023-01-01" }), repeatGroupKey: group },
    { ...target(110, { label: "结束时间", sectionContext: "项目经历", currentValue: "2023-06-30" }), repeatGroupKey: group }
  ], 70, { strictRepeatBinding: true });
  assert.deepEqual(matches.map((match) => match.sourceKey), [
    "project.0.dateRange.startDate",
    "project.0.dateRange.endDate"
  ]);

  const singleDateMatches = matchEntriesToTargets(entries, [
    { ...target(100, { label: "开始时间", sectionContext: "项目经历", currentValue: "2023-01-01" }), repeatGroupKey: {} }
  ], 70, { strictRepeatBinding: true });
  assert.deepEqual(singleDateMatches, []);
});

test("本地没有实习经历时不会把项目日期写进上传后自动生成的实习区块", () => {
  const profile = blankProfile();
  profile.project = [{
    projectName: "我的项目",
    role: "负责人",
    dateRange: { startDate: "2023-01-01", endDate: "2023-06-30" }
  }];
  const entries = buildProfileEntries(profile, RESUME_SCHEMA);
  const wrongInternship = {};
  const deletedInternship = {};
  const projectGroup = {};
  const targets = [
    { ...target(100, { label: "公司名称", sectionContext: "实习经历", currentValue: "我的项目" }), repeatGroupKey: wrongInternship },
    { ...target(110, { label: "开始时间", sectionContext: "实习经历", currentValue: "2023-01-01" }), repeatGroupKey: wrongInternship },
    { ...target(120, { label: "结束时间", sectionContext: "实习经历", currentValue: "2023-06-30" }), repeatGroupKey: wrongInternship },
    { ...target(200, { label: "公司名称", sectionContext: "实习经历", currentValue: "" }), repeatGroupKey: deletedInternship },
    { ...target(210, { label: "开始时间", sectionContext: "实习经历", currentValue: "" }), repeatGroupKey: deletedInternship },
    { ...target(220, { label: "结束时间", sectionContext: "实习经历", currentValue: "" }), repeatGroupKey: deletedInternship },
    { ...target(300, { label: "项目名称", sectionContext: "项目经历", currentValue: "我的项目" }), repeatGroupKey: projectGroup },
    { ...target(310, { label: "开始时间", sectionContext: "项目经历", currentValue: "2023-01-01" }), repeatGroupKey: projectGroup },
    { ...target(320, { label: "结束时间", sectionContext: "项目经历", currentValue: "2023-06-30" }), repeatGroupKey: projectGroup }
  ];

  const matches = matchEntriesToTargets(entries, targets, 70, { strictRepeatBinding: true });
  assert.deepEqual(matches.map((match) => [match.target.top, match.sourceKey]), [
    [300, "project.0.projectName"],
    [310, "project.0.dateRange.startDate"],
    [320, "project.0.dateRange.endDate"]
  ]);
});

test("重复经历大标题无法确认时不猜测日期所属分区", () => {
  const profile = blankProfile();
  profile.project = [{
    projectName: "我的项目",
    dateRange: { startDate: "2023-01-01", endDate: "2023-06-30" }
  }];
  const entries = buildProfileEntries(profile, RESUME_SCHEMA);
  const matches = matchEntriesToTargets(entries, [
    target(100, { label: "开始时间", sectionContext: "第 1 条", currentValue: "2023-01-01" }),
    target(110, { label: "结束时间", sectionContext: "第 1 条", currentValue: "2023-06-30" })
  ]);

  assert.deepEqual(matches, []);
});

test("复核后没有对应本地记录的整段重复经历会被跳过", () => {
  const profile = blankProfile();
  profile.internship = [{
    companyName: "我的实习公司",
    position: "开发实习生",
    dateRange: { startDate: "2023-07-01", endDate: "2023-12-31" }
  }];
  const entries = buildProfileEntries(profile, RESUME_SCHEMA);
  const matches = matchEntriesToTargets(entries, [
    target(100, { label: "公司", sectionContext: "实习经历", currentValue: "我的实习公司" }),
    target(110, { label: "职位", sectionContext: "实习经历", currentValue: "开发实习生" }),
    target(120, { label: "开始时间", sectionContext: "实习经历", currentValue: "2023-07-01" }),
    target(130, { label: "结束时间", sectionContext: "实习经历", currentValue: "2023-12-31" }),
    target(200, { label: "公司", sectionContext: "实习经历", currentValue: "不属于我的经历" }),
    target(210, { label: "职位", sectionContext: "实习经历", currentValue: "其他职位" }),
    target(220, { label: "开始时间", sectionContext: "实习经历", currentValue: "2020-01-01" }),
    target(230, { label: "结束时间", sectionContext: "实习经历", currentValue: "2020-12-31" })
  ], 70, { strictRepeatBinding: true });

  assert.deepEqual(matches.map((match) => [match.target.top, match.entry.value]), [
    [100, "我的实习公司"],
    [110, "开发实习生"],
    [120, "2023-07-01"],
    [130, "2023-12-31"]
  ]);
});

test("AI 只补充规则未覆盖且达到置信度阈值的字段", () => {
  const profile = blankProfile();
  profile.basicInfo = { religion: "无", hobbies: "摄影" };
  const entries = buildProfileEntries(profile, RESUME_SCHEMA);
  const targets = [
    target(200, { visualLabel: "兴趣特长补充", controlType: "input" }),
    target(100, { visualLabel: "信仰类别", controlType: "combobox" })
  ];
  const religion = entries.find((entry) => entry.fieldId === "religion");
  const hobbies = entries.find((entry) => entry.fieldId === "hobbies");
  const merged = mergeAiMappings(entries, targets, [], [
    { targetIndex: 0, entryKey: hobbies.key, confidence: 0.62 },
    { targetIndex: 1, entryKey: religion.key, confidence: 0.96 }
  ]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].source, "ai");
  assert.equal(merged[0].entry.value, "无");
  assert.equal(merged[0].target.top, 100);
});

function trackedEducation(rows) {
  return rows.flatMap((row, index) => ['学校', '学历', '专业'].map((label, field) => ({
    ...target(index * 100 + field, { label, sectionContext: '教育经历', rootContext: row.root || 'page', currentValue: row.values?.[field] || '' }),
    sectionInstanceKey: row.section || 'section:1', sectionStableKey: row.scope || '',
    repeatGroupKey: row.node || { getAttribute: key => key === 'data-record-id' ? row.id || '' : '' },
  })).map((field, _, all) => ({ ...field, repeatGroupKey: all[0].repeatGroupKey })));
}
function continuityFixture() {
  const profile = blankProfile();
  profile.education = [{ schoolName: '甲大学', educationLevel: '本科', major: '数学' }, { schoolName: '乙大学', educationLevel: '硕士', major: '物理' }];
  return buildProfileEntries(profile, RESUME_SCHEMA);
}
test('稳定记录 ID 跨整段重建与倒序保持绑定，网页位置不决定资料序号', () => {
  const entries = continuityFixture();
  const first = trackedEducation([{ id: 'a' }, { id: 'b' }]);
  matchEntriesToTargets(entries, first);
  const history = globalThis.OfferFieldMatcher.captureRecordHistory(first);
  const next = trackedEducation([{ id: 'b', section: 'section:9' }, { id: 'a', section: 'section:9' }]);
  matchEntriesToTargets(entries, next, 70, { recordHistory: history });
  assert.equal(next[0].structure.sourceRecord, 'education.1');
  assert.equal(next[3].structure.sourceRecord, 'education.0');
});
test('重绘后仅剩本次已确认的学历值也可延续唯一记录', () => {
  const entries = continuityFixture();
  const first = trackedEducation([{ id: 'a' }, { id: 'b' }]);
  matchEntriesToTargets(entries, first);
  first[1].metadata.currentValue = '本科'; first[4].metadata.currentValue = '硕士';
  const history = globalThis.OfferFieldMatcher.captureRecordHistory(first);
  const next = trackedEducation([{ values: ['', '硕士'] }, { values: ['', '本科'] }]);
  matchEntriesToTargets(entries, next, 70, { recordHistory: history });
  assert.equal(next[0].structure.sourceRecord, 'education.1');
  assert.equal(next[3].structure.sourceRecord, 'education.0');
});
test('完全重建的无标识空记录不沿用位置绑定', () => {
  const entries = continuityFixture(); const first = trackedEducation([{}, {}]);
  matchEntriesToTargets(entries, first);
  const next = trackedEducation([{}, {}]);
  const matches = matchEntriesToTargets(entries, next, 70, { recordHistory: globalThis.OfferFieldMatcher.captureRecordHistory(first) });
  assert.equal(matches.length, 0);
});
test('相同记录 ID 的多个候选不能恢复空记录身份', () => {
  const entries = continuityFixture(); const first = trackedEducation([{ id: 'a' }, { id: 'b' }]);
  matchEntriesToTargets(entries, first);
  const next = trackedEducation([{ id: 'a' }, { id: 'a' }]);
  assert.equal(matchEntriesToTargets(entries, next, 70, { recordHistory: globalThis.OfferFieldMatcher.captureRecordHistory(first) }).length, 0);
});
test('用户修改已有记录时旧 fingerprint 不能压过当前证据', () => {
  const entries = continuityFixture(); const first = trackedEducation([{ id: 'a', values: ['甲大学'] }]);
  matchEntriesToTargets(entries, first);
  const next = trackedEducation([{ id: 'a', values: ['乙大学'] }]);
  matchEntriesToTargets(entries, next, 70, { recordHistory: globalThis.OfferFieldMatcher.captureRecordHistory(first) });
  assert.equal(next[0].structure.sourceRecord, 'education.1');
});
test('保留旧记录后新增空记录只分配未使用资料', () => {
  const entries = continuityFixture(); const first = trackedEducation([{ id: 'a' }]);
  matchEntriesToTargets(entries, first);
  const next = trackedEducation([{ id: 'a' }, { id: 'b' }]);
  matchEntriesToTargets(entries, next, 70, { recordHistory: globalThis.OfferFieldMatcher.captureRecordHistory(first) });
  assert.equal(next[3].structure.sourceRecord, 'education.1');
});
test('删除首条后剩余稳定记录不会被重新绑定第一条资料', () => {
  const entries = continuityFixture(); const first = trackedEducation([{ id: 'a' }, { id: 'b' }]);
  matchEntriesToTargets(entries, first);
  const next = trackedEducation([{ id: 'b' }]);
  matchEntriesToTargets(entries, next, 70, { recordHistory: globalThis.OfferFieldMatcher.captureRecordHistory(first) });
  assert.equal(next[0].structure.sourceRecord, 'education.1');
});
test('记录追踪隔离同标题独立分区和文档根', () => {
  const entries = continuityFixture(); const first = trackedEducation([{ id: 'a', scope: 'first' }]);
  matchEntriesToTargets(entries, first);
  const history = globalThis.OfferFieldMatcher.captureRecordHistory(first);
  for (const row of [{ id: 'a', scope: 'second' }, { id: 'a', scope: 'first', root: 'frame:1' }]) {
    const next = trackedEducation([row]);
    matchEntriesToTargets(entries, next, 70, { recordHistory: history });
    assert.equal(next[0].structure.binding, 'empty-order');
  }
});

test('兴趣爱好缺资料时，正文、AI与旧映射都不能代填自我介绍', () => {
  const profile = blankProfile(); profile.selfIntroduction = { content: '样例自我介绍' };
  const entries = buildProfileEntries(profile, RESUME_SCHEMA);
  const t = target(100, { label: '兴趣爱好', controlType: 'textarea', nearbyText: '自我介绍', sectionContext: '自我介绍' });
  const source = entries.find(e => e.sectionId === 'selfIntroduction');
  assert.equal(scoreMatch(source, t.metadata), 0);
  assert.equal(matchEntriesToTargets(entries, [t]).length, 0);
  assert.equal(mergeAiMappings(entries, [t], [], [{ targetIndex: 0, entryKey: source.key, confidence: 1 }]).length, 0);
});
test('AI不能将联系电话填入明确的职位搜索框', () => {
  const p = blankProfile(); p.basicInfo.phone = samplePhone;
  const entries = buildProfileEntries(p, RESUME_SCHEMA); const phone = entries.find(e => e.fieldId === 'phone');
  const t = target(0, { placeholder: '搜索职位关键词', nearbyText: '联系电话' });
  assert.equal(matchEntriesToTargets(entries, [t]).length, 0);
  assert.equal(mergeAiMappings(entries, [t], [], [{ targetIndex: 0, entryKey: phone.key, confidence: 1 }]).length, 0);
});

test('学历仅接受明确同义称呼，硕士不能匹配博士或本科', () => {
  assert.equal(valueMatches('硕士', '硕士研究生'), true);
  assert.equal(valueMatches('博士', '博士研究生'), true);
  assert.equal(valueMatches('硕士', '博士研究生', '本科'), false);
});

test('随机标识、单个字母和英文片段不能靠分区或控件类型加分获得匹配', () => {
  for (const [fieldId, value, id] of [
    ['email', 'example@example.test', 'a'], ['currentCity', '示例市', 'c'], ['email', 'example@example.test', 'mai'],
    ['phone', '10000000000', 'fPhone382'], ['name', '测试', 'username42'], ['gender', '男', '123']
  ]) {
    const entries = buildProfileEntries({ basicInfo: { [fieldId]: value } }, RESUME_SCHEMA);
    for (const label of ['', '国籍']) {
      const field = target(10, { id, name: id, label, visualLabel: label, controlType: 'combobox', sectionContext: '基本信息' });
      assert.equal(matchEntriesToTargets(entries, [field]).length, 0, id + label);
    }
  }
});

test('完整英文名、结构化字段路径、左侧或上方标题仍能用于匹配', () => {
  const entries = buildProfileEntries({ basicInfo: { email: 'test@example.test', phone: '10000000000' } }, RESUME_SCHEMA);
  for (const [metadata, expected] of [
    [{ id: 'email' }, 'email'], [{ name: 'applicant[0].mobilePhone' }, 'phone'],
    [{ id: 'c', visualLabel: '* 电子邮件：' }, 'email'], [{ id: 'email', visualLabel: '电话' }, 'phone']
  ]) assert.equal(matchEntriesToTargets(entries, [target(10, metadata)])[0].entry.fieldId, expected);
});

test('视觉标题、国籍和冲突字段同时约束规则、旧映射与 AI', () => {
  const entries = buildProfileEntries({ basicInfo: { email: 'test@example.test' } }, RESUME_SCHEMA);
  const email = entries.find(entry => entry.fieldId === 'email');
  for (const metadata of [
    { visualLabel: '手机号码' }, { visualLabel: '国籍/地区' }, { label: '国籍', visualLabel: '邮箱' },
    { ariaLabel: '手机号', label: '邮箱' }, { labelAmbiguous: true, visualLabel: '邮箱' }
  ]) {
    const field = target(10, { sectionContext: '基本信息', id: 'email', nearbyText: '邮箱', ...metadata });
    assert.equal(matchEntriesToTargets(entries, [field]).length, 0);
    assert.equal(mergeAiMappings(entries, [field], [], [{ targetIndex: 0, entryKey: email.key, confidence: 1 }]).length, 0);
  }
});
