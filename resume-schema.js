(() => {
if (globalThis.OfferResumeSchema) return;

const choice = (value, label = value) => ({ value, label });
const choices = (values) => values.map((value) => choice(value));

const OPTION_SETS = Object.freeze({
  gender: choices(["男", "女"]),
  maritalStatus: choices(["已婚", "未婚", "离异", "保密"]),
  healthStatus: choices(["健康", "良好", "有病史"]),
  idType: choices(["身份证", "护照", "其他"]),
  ethnicity: choices([
    "汉族", "满族", "蒙古族", "回族", "藏族", "维吾尔族", "苗族", "彝族",
    "壮族", "布依族", "侗族", "瑶族", "白族", "土家族", "哈尼族", "哈萨克族",
    "傣族", "黎族", "傈僳族", "佤族", "畲族", "高山族", "拉祜族", "水族",
    "东乡族", "纳西族", "景颇族", "柯尔克孜族", "土族", "达斡尔族", "仫佬族", "羌族",
    "布朗族", "撒拉族", "毛南族", "仡佬族", "锡伯族", "阿昌族", "普米族", "朝鲜族",
    "塔吉克族", "怒族", "乌孜别克族", "俄罗斯族", "鄂温克族", "德昂族", "保安族", "裕固族",
    "京族", "塔塔尔族", "独龙族", "鄂伦春族", "赫哲族", "门巴族", "珞巴族", "基诺族"
  ]),
  politicalStatus: choices(["中共党员", "中共预备党员", "共青团员", "民主党派", "群众", "其他"]),
  religion: choices(["无", "佛教", "道教", "基督教", "天主教", "伊斯兰教", "其他"]),
  yesNo: choices(["是", "否"]),
  recruitmentSource: choices(["官方网站", "招聘网站", "校园招聘", "员工推荐", "社交媒体", "其他"]),
  workExperience: choices(["应届生", "1年以下", "1-3年", "3-5年", "5-10年", "10年以上"]),
  householdType: choices(["农村", "城镇"]),
  trainingMode: choices(["非定向（统招、并轨）", "定向", "委培", "自筹", "其他"]),
  educationLevel: choices(["初中", "高中", "专科", "本科", "硕士", "博士"]),
  educationForm: choices(["统招全日制", "统招非全日制", "自考", "函授", "成人教育"]),
  ranking: choices(["前5%", "前10%", "前20%", "前30%", "前50%", "其他"]),
  industry: choices([
    "互联网/电子商务", "计算机软件", "金融/投资/证券", "房地产", "通信/电信",
    "制造业", "教育/培训", "医疗/制药", "其他"
  ]),
  studentCadreLevel: choices(["校级", "院级", "班级", "社团"]),
  practiceMode: choices(["全职", "兼职", "实习"]),
  awardCategory: choices(["竞赛获奖", "奖学金", "其他"]),
  awardLevel: choices(["国际级", "国家级", "省级", "校级"]),
  englishLevel: choices([
    "CET-4（四级）", "CET-6（六级）", "TEM-4（专四）", "TEM-8（专八）",
    "IELTS（雅思）", "TOEFL（托福）", "GRE（研究生入学考试）",
    "GMAT（管理学研究生入学考试）", "专业四级", "专业八级", "其他"
  ]),
  proficiency: choices(["精通", "熟练", "良好", "一般"]),
  publicationLevel: choices(["无发表论文", "SCI一区", "SCI二区", "SCI三区", "中文核心刊物", "其他刊物"]),
  paperAuthor: choices(["无发表论文", "共同第一作者", "第一作者", "第二作者", "第三作者", "其他作者"]),
  patentType: choices(["发明专利", "实用新型专利", "外观设计专利", "软件著作权"])
});

// OfferLink 的“专业分类”会在选择学历后加载长列表。这里保留同样的依赖关系，
// 以学科门类作为本地候选；字段本身、依赖行为和可扩展接口均已保留。
const MAJOR_CATEGORY_OPTIONS = Object.freeze({
  专科: choices([
    "农林牧渔", "资源环境与安全", "能源动力与材料", "土木建筑", "水利", "装备制造",
    "生物与化工", "轻工纺织", "食品药品与粮食", "交通运输", "电子与信息", "医药卫生",
    "财经商贸", "旅游", "文化艺术", "新闻传播", "教育与体育", "公安与司法", "公共管理与服务"
  ]),
  本科: choices(["哲学", "经济学", "法学", "教育学", "文学", "历史学", "理学", "工学", "农学", "医学", "管理学", "艺术学", "交叉学科"]),
  硕士: choices(["哲学", "经济学", "法学", "教育学", "文学", "历史学", "理学", "工学", "农学", "医学", "军事学", "管理学", "艺术学", "交叉学科"]),
  博士: choices(["哲学", "经济学", "法学", "教育学", "文学", "历史学", "理学", "工学", "农学", "医学", "军事学", "管理学", "艺术学", "交叉学科"])
});

const text = (id, label, placeholder, extra = {}) => ({ id, label, type: "text", placeholder, ...extra });
const textarea = (id, label, placeholder, extra = {}) => ({ id, label, type: "textarea", placeholder, ...extra });
const select = (id, label, optionSet, placeholder, extra = {}) => ({ id, label, type: "select", optionSet, placeholder, ...extra });
const radio = (id, label, optionSet, extra = {}) => ({ id, label, type: "radio", optionSet, ...extra });
const region = (id, label, placeholder) => ({ id, label, type: "region", placeholder });
const date = (id, label, placeholder, extra = {}) => ({ id, label, type: "date", placeholder, ...extra });
const dateRange = () => ({
  id: "dateRange",
  label: "起止日期",
  type: "date-range",
  startPlaceholder: "请选择开始日期",
  endPlaceholder: "请选择结束日期"
});

const RESUME_SCHEMA = Object.freeze([
  {
    id: "basicInfo",
    title: "基本信息",
    fields: [
      text("name", "姓名", "请输入姓名"),
      text("fullNamePinyin", "姓名全拼", "请输入姓名全拼"),
      radio("gender", "性别", "gender"),
      select("maritalStatus", "婚姻状况", "maritalStatus", "请选择婚姻状况"),
      select("healthStatus", "健康状况", "healthStatus", "请选择健康状况"),
      date("birthday", "生日", "选择出生日期"),
      select("idType", "证件类型", "idType", "请选择证件类型", { defaultValue: "身份证" }),
      text("idNumber", "身份证号", "请输入身份证号"),
      region("nativePlace", "籍贯", "例如：江苏省南京市"),
      text("phone", "手机号", "请输入手机号", { inputMode: "tel" }),
      text("email", "邮箱", "请输入邮箱", { inputMode: "email" }),
      text("mailingAddress", "通信地址", "请输入通信地址", { fullWidth: true }),
      text("postalCode", "邮编", "请输入邮编", { inputMode: "numeric" }),
      region("collegeEntrancePlace", "高考生源地", "例如：江苏省南京市"),
      region("homeCity", "户口所在地", "例如：江苏省南京市"),
      select("householdType", "家庭户籍类型", "householdType", "请选择家庭户籍类型"),
      text("homeDistrict", "家庭所在区县", "请输入家庭所在区县"),
      region("currentCity", "现居住城市", "例如：上海市浦东新区"),
      region("schoolCity", "就读院校所在城市", "例如：湖北省武汉市"),
      text("schoolDistrict", "学校所在区县", "请输入学校所在区县"),
      select("ethnicity", "民族", "ethnicity", "请选择民族"),
      select("politicalStatus", "政治面貌", "politicalStatus", "请选择政治面貌", { defaultValue: "群众" }),
      select("religion", "宗教信仰", "religion", "请选择宗教信仰", { defaultValue: "无" }),
      text("height", "身高", "请输入身高(cm)", { inputMode: "decimal", suffix: "cm" }),
      text("weight", "体重", "请输入体重(kg)", { inputMode: "decimal", suffix: "kg" }),
      text("emergencyContact", "紧急联系人", "请输入紧急联系人姓名"),
      text("emergencyPhone", "紧急联系人电话", "请输入紧急联系人电话", { inputMode: "tel" }),
      select("isReferral", "是否内推", "yesNo", "请选择是否内推"),
      select("acceptJobTransfer", "是否接受岗位调剂", "yesNo", "请选择是否接受岗位调剂"),
      select("recruitmentSource", "了解招聘信息的渠道", "recruitmentSource", "请选择了解招聘信息的渠道"),
      radio("isFreshGraduate", "是否为应届毕业生", "yesNo"),
      select("workExperience", "工作经验", "workExperience", "请选择工作经验", { defaultValue: "应届生" }),
      text("hobbies", "兴趣爱好", "请输入兴趣爱好", { fullWidth: true }),
      text("specialties", "特长", "请输入特长", { fullWidth: true })
    ]
  },
  {
    id: "jobExpectation",
    title: "求职期望",
    fields: [
      text("expectedPosition", "期望职位", "请输入期望职位"),
      text("expectedIndustry", "期望行业", "请输入期望行业"),
      text("expectedCity", "期望城市", "请输入期望城市"),
      { id: "expectedSalary", label: "期望薪资", type: "number", placeholder: "请输入期望薪资", min: 0 },
      { id: "currentSalary", label: "当前薪资", type: "number", placeholder: "请输入当前薪资", min: 0 },
      date("availableDate", "到岗时间", "选择到岗时间"),
      select("acceptTransfer", "是否接受调剂", "yesNo", "请选择是否接受调剂")
    ]
  },
  {
    id: "education",
    title: "教育经历",
    repeatable: true,
    initialItems: 1,
    addLabel: "添加教育经历",
    fields: [
      text("schoolName", "学校名称", "请输入学校名称"),
      text("collegeName", "学院名称", "请输入学院名称", { hideForEducationLevels: ["初中", "高中"] }),
      text("schoolCity", "学校所在城市", "请输入学校所在城市"),
      select("educationLevel", "学历", "educationLevel", "请选择学历"),
      select("educationForm", "教育形式", "educationForm", "请选择教育形式", { defaultValue: "统招全日制", fillDefaultWhenMissing: true }),
      select("trainingMode", "培养方式", "trainingMode", "请选择培养方式"),
      { id: "majorCategory", label: "专业分类", type: "dependent-select", dependsOn: "educationLevel", placeholder: "请先选择学历", hideForEducationLevels: ["初中", "高中"] },
      text("majorSubcategory", "专业类别", "请输入专业类别", { hideForEducationLevels: ["初中", "高中"] }),
      text("major", "专业", "请输入专业", { hideForEducationLevels: ["初中", "高中"] }),
      dateRange(),
      text("gpa", "GPA", "请输入GPA", { hideForEducationLevels: ["初中", "高中"] }),
      select("ranking", "排名", "ranking", "请选择排名", { hideForEducationLevels: ["初中", "高中"] }),
      text("mainCourses", "专业主要课程", "请输入专业主要课程", { fullWidth: true, hideForEducationLevels: ["初中", "高中"] }),
      { id: "failedCourseCount", label: "挂科门数", type: "number", placeholder: "请输入挂科门数", min: 0, defaultValue: "0", fillDefaultWhenMissing: true, hideForEducationLevels: ["初中", "高中"] },
      textarea("description", "专业描述", "请输入专业描述", { fullWidth: true, hideForEducationLevels: ["初中", "高中"] })
    ]
  },
  {
    id: "internship",
    title: "实习经历",
    repeatable: true,
    initialItems: 1,
    addLabel: "添加实习经历",
    fields: [
      text("companyName", "公司名称", "请输入公司名称"),
      select("industry", "行业类别", "industry", "请选择行业类别"),
      text("workLocation", "工作地点", "请输入工作地点"),
      text("department", "所在部门", "请输入所在部门"),
      text("position", "职位名称", "请输入职位名称"),
      dateRange(),
      textarea("details", "详细内容", "请简单描述实习期间的工作内容和职责", { fullWidth: true }),
      textarea("achievements", "实习成果", "请描述实习期间取得的成果和收获", { fullWidth: true })
    ]
  },
  {
    id: "project",
    title: "项目经历",
    repeatable: true,
    initialItems: 1,
    addLabel: "添加项目经历",
    fields: [
      text("projectName", "项目名称", "请输入项目名称"),
      text("role", "担任角色", "请输入担任角色"),
      dateRange(),
      text("projectUrl", "项目链接", "请输入项目链接", { inputMode: "url", fullWidth: true }),
      textarea("details", "详细信息", "请简单描述项目背景、技术栈等基本信息", { fullWidth: true }),
      textarea("responsibilities", "项目中职责", "请描述在项目中担任的具体职责和工作内容", { fullWidth: true }),
      textarea("achievements", "项目业绩", "请描述项目取得的成果和业绩亮点", { fullWidth: true })
    ]
  },
  {
    id: "campusPosition",
    title: "在校职务",
    repeatable: true,
    initialItems: 1,
    addLabel: "添加在校职务",
    fields: [
      text("positionName", "职务名称", "请输入职务名称"),
      select("level", "学生干部级别", "studentCadreLevel", "请选择级别"),
      text("activityName", "项目/活动名称", "请输入项目/活动名称（可选）"),
      dateRange(),
      textarea("description", "职务描述", "请描述职务内容、主要职责和成果", { fullWidth: true })
    ]
  },
  {
    id: "campusActivity",
    title: "校园活动",
    repeatable: true,
    initialItems: 1,
    addLabel: "添加校园活动经历",
    fields: [
      text("activityName", "活动名称", "请输入活动/实践名称"),
      text("role", "担任职务", "请输入担任职务"),
      select("practiceMode", "实践方式", "practiceMode", "请选择实践方式"),
      dateRange(),
      textarea("content", "活动内容", "请描述活动内容、实践描述和收获", { fullWidth: true })
    ]
  },
  {
    id: "familyMember",
    title: "家庭成员",
    repeatable: true,
    initialItems: 1,
    addLabel: "添加家庭成员",
    fields: [
      text("name", "姓名", "请输入姓名"),
      text("relationship", "与本人关系", "请输入与本人关系"),
      text("employer", "工作单位", "请输入工作单位"),
      text("phone", "联系电话", "请输入联系电话", { inputMode: "tel" }),
      text("position", "职务", "请输入职务"),
      date("birthday", "出生日期", "请选择出生日期"),
      text("location", "家庭所在地", "请输入家庭所在地"),
      select("politicalStatus", "政治面貌", "politicalStatus", "请选择政治面貌")
    ]
  },
  {
    id: "award",
    title: "获奖经历",
    repeatable: true,
    initialItems: 1,
    addLabel: "添加获奖经历",
    fields: [
      select("category", "奖项类别", "awardCategory", "请选择奖项类别"),
      text("name", "奖项名称", "请输入奖项名称"),
      text("awardingUnit", "颁发单位", "请输入颁发单位"),
      date("date", "获奖时间", "选择获奖时间"),
      select("level", "奖项级别", "awardLevel", "请选择奖项级别"),
      text("grade", "奖项等级", "请输入奖项等级（如：一等奖、二等奖、银奖等）"),
      textarea("description", "奖项描述", "请描述获奖情况和成果", { fullWidth: true })
    ]
  },
  {
    id: "englishAbility",
    title: "英语能力",
    fields: [
      select("level", "水平", "englishLevel", "请选择水平", { defaultValue: "CET-6（六级）", fillDefaultWhenMissing: true }),
      select("proficiency", "掌握程度", "proficiency", "请选择掌握程度"),
      select("speakingListening", "听说能力", "proficiency", "请选择听说能力"),
      select("readingWriting", "读写能力", "proficiency", "请选择读写能力"),
      text("score", "外语成绩", "请输入外语成绩")
    ]
  },
  {
    id: "certificate",
    title: "证书信息",
    repeatable: true,
    initialItems: 1,
    addLabel: "添加证书",
    fields: [
      text("name", "证书名称", "请输入证书名称"),
      date("date", "获得时间", "选择获得时间"),
      textarea("description", "证书描述", "请描述证书相关信息", { fullWidth: true })
    ]
  },
  {
    id: "paper",
    title: "论文期刊",
    repeatable: true,
    initialItems: 0,
    addLabel: "添加论文期刊",
    continueLabel: "继续添加论文期刊",
    fields: [
      date("publicationDate", "发表时间", "请输入发表时间"),
      text("journalName", "刊物名称", "请输入刊物名称"),
      select("publicationLevel", "刊物层级", "publicationLevel", "请选择刊物层级"),
      text("paperName", "论文名称", "请输入论文名称"),
      textarea("description", "论文描述", "请输入论文描述", { fullWidth: true }),
      select("authorOrder", "论文作者", "paperAuthor", "请选择论文作者"),
      text("impactFactor", "期刊影响因子", "请输入期刊影响因子"),
      text("paperUrl", "论文链接", "请输入论文链接", { inputMode: "url" })
    ]
  },
  {
    id: "patent",
    title: "软著/专利成果",
    repeatable: true,
    initialItems: 0,
    addLabel: "添加软著/专利",
    continueLabel: "继续添加软著/专利",
    fields: [
      date("publicationDate", "发表时间", "请输入发表时间"),
      text("patentName", "专利名称", "请输入专利名称"),
      text("patentNumber", "专利编号", "请输入专利编号"),
      select("patentType", "专利类型", "patentType", "请选择专利类型"),
      textarea("achievement", "软著/专利成果", "请输入软著/专利成果", { fullWidth: true })
    ]
  },
  {
    id: "selfIntroduction",
    title: "自我介绍",
    fields: [
      textarea("content", "自我介绍", "请简要介绍自己的性格特点、兴趣爱好、专业技能等", { fullWidth: true })
    ]
  }
]);

// 这是本地补充分区。它不属于目标网页的在线简历字段，默认不会被内容脚本
// 自动填写或参与匹配；手动填写浮窗会显式读取它，供用户确认后使用。
const CUSTOM_RESUME_SECTION = Object.freeze({
  id: "customInfo",
  title: "自定义信息",
  editorOnly: true,
  customRows: true,
  repeatable: true,
  initialItems: 1,
  fields: [
    text("subtitle", "小标题", "请输入小标题"),
    textarea("content", "内容", "请输入内容", { fullWidth: true })
  ]
});

const RESUME_EDITOR_SCHEMA = Object.freeze([...RESUME_SCHEMA, CUSTOM_RESUME_SECTION]);
const FIELD_COUNT = RESUME_SCHEMA.reduce((total, section) => total + section.fields.length, 0);

function isFieldVisibleInItem(section, field, item) {
  const hiddenLevels = field?.hideForEducationLevels;
  if (section?.id !== "education" || !Array.isArray(hiddenLevels) || !hiddenLevels.length) return true;
  return !hiddenLevels.includes(String(item?.educationLevel ?? ""));
}

function educationStartDateSortKey(item) {
  const value = String(item?.dateRange?.startDate ?? "").trim();
  const match = value.match(/^(\d{4})(?:[-/年](\d{1,2}))?(?:[-/月](\d{1,2})日?)?$/);
  if (!match) return Number.POSITIVE_INFINITY;
  return Number(match[1]) * 10000 + Number(match[2] || 1) * 100 + Number(match[3] || 1);
}

function sortRepeatableItems(section, items) {
  const source = Array.isArray(items) ? items : [];
  if (section?.id !== "education") return [...source];
  return source
    .map((item, index) => ({ item, index, sortKey: educationStartDateSortKey(item) }))
    .sort((a, b) => a.sortKey - b.sortKey || a.index - b.index)
    .map(({ item }) => item);
}

function sortProfileRepeatableSections(profile, schema = RESUME_SCHEMA) {
  const source = profile && typeof profile === "object" ? profile : {};
  const ordered = { ...source };
  for (const section of schema) {
    if (!section.repeatable || !Array.isArray(source[section.id])) continue;
    ordered[section.id] = sortRepeatableItems(section, source[section.id]);
  }
  return ordered;
}

globalThis.OfferResumeSchema = Object.freeze({
  CUSTOM_RESUME_SECTION,
  FIELD_COUNT,
  isFieldVisibleInItem,
  MAJOR_CATEGORY_OPTIONS,
  OPTION_SETS,
  RESUME_EDITOR_SCHEMA,
  RESUME_SCHEMA,
  sortProfileRepeatableSections,
  sortRepeatableItems
});
})();
