import test from "node:test";
import assert from "node:assert/strict";
import "../resume-schema.js";
import "../content/matcher.js";

const { RESUME_SCHEMA } = globalThis.OfferResumeSchema;
const { buildProfileEntries, matchEntriesForTitle, matchEntryForTitle, matchEntriesToTargets, mergeAiMappings, normalizeText, scoreMatch, splitRegionValue, valueMatches } = globalThis.OfferFieldMatcher;

function blankProfile() {
  return Object.fromEntries(RESUME_SCHEMA.map((section) => [section.id, section.repeatable ? [] : {}]));
}

function target(top, metadata) {
  return { top, left: 0, metadata: { controlType: "input", inputType: "text", ...metadata } };
}

test("简历条目保持 schema 从上到下的顺序", () => {
  const profile = blankProfile();
  profile.basicInfo = { name: "张三", phone: "13800000000", email: "a@example.com" };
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

test("中文标签、英文 name 和占位文案都能参与匹配", () => {
  const profile = blankProfile();
  profile.basicInfo = { name: "张三", phone: "13800000000", email: "a@example.com" };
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
  profile.award = [{ name: "数学建模竞赛", level: "省级", description: "详细描述" }];
  const entries = buildProfileEntries(profile, RESUME_SCHEMA);
  const find = (sectionId, fieldId) => entries.find((entry) => entry.sectionId === sectionId && entry.fieldId === fieldId);

  assert.ok(scoreMatch(find("education", "educationForm"), { label: "教育形式", controlType: "combobox" }) >= 100);
  assert.ok(scoreMatch(find("project", "role"), { label: "担任职位/角色", controlType: "input" }) >= 70);
  assert.ok(scoreMatch(find("award", "name"), { label: "奖励名称", controlType: "input" }) >= 100);
  assert.ok(scoreMatch(find("award", "level"), { label: "级别", controlType: "combobox" }) >= 100);
  assert.ok(scoreMatch(find("award", "description"), { label: "详细描述", controlType: "input" }) >= 100);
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
    target(100, { label: "教育形式", controlType: "combobox" }),
    target(200, { label: "教育形式", controlType: "combobox" })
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
    target(300, { label: "奖励名称", sectionContext: "获奖情况", controlType: "input" }),
    target(400, { label: "奖励名称", sectionContext: "获奖情况", controlType: "input" })
  ]);

  assert.deepEqual(matches.map((match) => match.entry.value), ["硕士", "本科", "竞赛一", "竞赛二"]);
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
    ["patent", ["发表时间", "专利名称"], "专利成果", ["2023-02-01", "专利一"], ["2024-02-01", "专利二"]]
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

test("网页把在校职务识别到实习区块时按重复值绑定原记录并填完整", () => {
  const profile = blankProfile();
  profile.internship = [{ companyName: "真实实习公司", position: "开发实习生" }];
  profile.campusPosition = [{
    activityName: "学生会",
    positionName: "主席",
    dateRange: { startDate: "2022-09-01", endDate: "2023-06-30" },
    description: "负责组织活动"
  }];
  const matches = matchEntriesToTargets(buildProfileEntries(profile, RESUME_SCHEMA), [
    target(100, { label: "公司名称", sectionContext: "实习/工作经验", currentValue: "学生会" }),
    target(110, { label: "职位名称", sectionContext: "实习/工作经验", currentValue: "主席" }),
    target(120, { label: "开始时间", sectionContext: "实习/工作经验", currentValue: "2022-09-01" }),
    target(130, { label: "结束时间", sectionContext: "实习/工作经验", currentValue: "2023-06-30" }),
    target(140, { label: "详细内容", sectionContext: "实习/工作经验", currentValue: "负责组织活动" })
  ]);

  assert.deepEqual(matches.map((match) => [match.target.top, match.entry.sectionId, match.entry.fieldId, match.entry.value]), [
    [100, "campusPosition", "activityName", "学生会"],
    [110, "campusPosition", "positionName", "主席"],
    [120, "campusPosition", "dateRange", "2022-09-01"],
    [130, "campusPosition", "dateRange", "2023-06-30"],
    [140, "campusPosition", "description", "负责组织活动"]
  ]);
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
    projectName: "Offer 填写助手",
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
    phone: "13800000000",
    nativePlace: "河北省邯郸市复兴区",
    postalCode: "056003",
    emergencyPhone: "13900000000"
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
  assert.equal(valueMatches("邯郸市", 0, "邯郸"), true);
  assert.equal(valueMatches("河北省", 0, "河南"), false);
});

test("选中网页标题后会匹配资料项，并用分区上下文消除同名歧义", () => {
  const profile = blankProfile();
  profile.basicInfo = { name: "张三", phone: "13800000000" };
  profile.familyMember = [{ name: "张父" }];
  const entries = buildProfileEntries(profile, RESUME_SCHEMA);
  assert.equal(matchEntryForTitle(entries, "* 手机号码：")?.entry.fieldId, "phone");
  assert.equal(matchEntryForTitle(entries, "姓名", "家庭成员")?.entry.value, "张父");
  assert.deepEqual(matchEntriesForTitle(entries, "姓名", "家庭成员").map((match) => match.entry.value), ["张父", "张三"]);
  assert.equal(matchEntryForTitle(entries, "完全无关的标题"), null);
});

test("兼容中国联通的证件号码字段命名", () => {
  const profile = blankProfile();
  profile.basicInfo = { idType: "身份证", idNumber: "110101200001010000" };
  const entries = buildProfileEntries(profile, RESUME_SCHEMA);
  const idType = entries.find((entry) => entry.fieldId === "idType");
  const idNumber = entries.find((entry) => entry.fieldId === "idNumber");
  assert.ok(scoreMatch(idType, { label: "证件号码类型", controlType: "combobox" }) >= 100);
  assert.ok(scoreMatch(idNumber, { placeholder: "请填写您有效的证件号码", controlType: "input" }) >= 70);
});

test("姓名全拼不能退化匹配普通姓名或联系人姓名", () => {
  const profile = blankProfile();
  profile.basicInfo = { name: "张瑞驰", emergencyContact: "张海平" };
  profile.familyMember = [{ name: "张父" }];
  const entries = buildProfileEntries(profile, RESUME_SCHEMA);
  const matches = matchEntriesToTargets(entries, [
    target(100, { label: "姓名", sectionContext: "个人信息" }),
    target(200, { label: "姓名全拼", sectionContext: "个人信息" }),
    target(300, { label: "紧急联系人", sectionContext: "个人信息" })
  ]);
  assert.deepEqual(matches.map((match) => [match.target.top, match.entry.value]), [
    [100, "张瑞驰"],
    [300, "张海平"]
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
    mailingAddress: "上海市浦东新区张江路"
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
