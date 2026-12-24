(() => {
if (globalThis.OfferFieldMatcher) return;

const { isFieldVisibleInItem, sortRepeatableItems } = globalThis.OfferResumeSchema;

const FIELD_ALIASES = Object.freeze({
  "basicInfo.name": ["真实姓名", "中文姓名", "full name", "fullname", "name"],
  "basicInfo.fullNamePinyin": ["姓名拼音", "姓名全拼", "拼音姓名", "英文名", "英文姓名", "full name pinyin", "name pinyin", "pinyin name", "english name"],
  "basicInfo.gender": ["性别", "sex", "gender"],
  "basicInfo.maritalStatus": ["婚姻", "婚姻状态", "婚姻状况", "marital status", "marriage status"],
  "basicInfo.healthStatus": ["健康", "身体状况", "健康状态", "健康状况", "health status", "physical condition"],
  "basicInfo.birthday": ["出生日期", "出生年月", "date of birth", "birth date", "dob", "birthday"],
  "basicInfo.idType": ["证件类别", "证件类型", "证件号码类型", "有效证件类型", "identity type", "id type"],
  "basicInfo.idNumber": ["身份证号码", "身份证件号码", "有效证件号码", "证件号码", "证件号", "identity number", "id number", "idcard"],
  "basicInfo.phone": ["移动电话", "移动号码", "电话号码", "电话", "手机号码", "联系电话", "手机", "mobile", "mobile phone", "phone", "telephone", "tel"],
  "basicInfo.email": ["电子邮箱", "电子邮件", "电子邮件地址", "邮箱地址", "email", "e-mail"],
  "basicInfo.mailingAddress": ["通讯地址", "联系地址", "详细地址", "邮寄地址", "mailing address", "postal address", "contact address"],
  "basicInfo.postalCode": ["邮政编码", "邮政号码", "邮编号码", "邮递区号", "postal code", "postcode", "zip code", "zipcode", "zip"],
  "basicInfo.nativePlace": ["籍贯", "祖籍", "家庭地址", "家庭住址", "native place", "place of origin"],
  "basicInfo.collegeEntrancePlace": ["高考生源地", "生源地", "高考所在地", "生源所在地", "college entrance place"],
  "basicInfo.homeCity": ["家庭城市", "户籍城市", "户口所在地", "户籍所在地", "户口所在城市", "home city"],
  "basicInfo.homeDistrict": ["家庭区县", "户籍区县", "户口所在地", "户籍所在地", "户口所在区县", "home district"],
  "basicInfo.currentCity": ["现居住城市", "现居住地", "当前居住城市", "居住城市", "current city", "current residence"],
  "basicInfo.schoolCity": ["院校所在城市", "就读院校所在城市", "学校城市", "school city"],
  "basicInfo.schoolDistrict": ["院校所在区县", "就读院校所在区县", "学校区县", "school district"],
  "basicInfo.ethnicity": ["民族", "ethnicity", "nation"],
  "basicInfo.politicalStatus": ["政治面貌", "政治身份", "political status"],
  "basicInfo.religion": ["宗教", "宗教信仰", "religion"],
  "basicInfo.height": ["身高cm", "height"],
  "basicInfo.weight": ["体重kg", "weight"],
  "basicInfo.emergencyContact": ["紧急联系人姓名", "emergency contact"],
  "basicInfo.emergencyPhone": ["紧急联系电话", "紧急联系人手机", "紧急联系人方式", "紧急联系方式", "紧急联系人电话号码", "emergency phone", "emergency contact phone", "emergency contact method"],
  "basicInfo.isReferral": ["有无内推", "是否内推", "referral"],
  "basicInfo.acceptJobTransfer": ["接受岗位调剂", "是否服从岗位调剂"],
  "basicInfo.recruitmentSource": ["招聘渠道", "信息来源", "获知渠道", "recruitment source"],
  "basicInfo.isFreshGraduate": ["是否为应届毕业生", "是否应届毕业生", "应届毕业生", "应届生", "fresh graduate"],
  "basicInfo.workExperience": ["工作年限", "工作经验", "是否为应届毕业生", "是否应届毕业生", "应届毕业生", "应届生", "years of experience", "experience"],
  "basicInfo.hobbies": ["爱好", "兴趣特长", "兴趣爱好", "hobbies", "interests"],
  "basicInfo.specialties": ["个人特长", "个人专长", "专长", "special skills", "special talents"],
  "jobExpectation.expectedPosition": ["意向职位", "求职岗位", "目标岗位", "desired position", "position applied"],
  "jobExpectation.expectedIndustry": ["意向行业", "目标行业", "desired industry"],
  "jobExpectation.expectedCity": ["意向城市", "工作城市", "期望工作地点", "desired city", "preferred location"],
  "jobExpectation.expectedSalary": ["期望月薪", "薪资期望", "expected salary"],
  "jobExpectation.currentSalary": ["目前薪资", "当前月薪", "current salary"],
  "jobExpectation.availableDate": ["可到岗日期", "最快到岗时间", "available date", "start date"],
  "jobExpectation.acceptTransfer": ["服从调剂", "接受调剂"],
  "education.schoolName": ["毕业院校", "院校名称", "学校", "university", "school name", "college"],
  "education.collegeName": ["学院", "院系", "department", "faculty"],
  "education.schoolCity": ["院校城市", "学校所在地", "school location"],
  "education.educationLevel": ["最高学历", "学历层次", "degree", "education level"],
  "education.educationForm": ["教育形式", "教育方式", "education form", "education type"],
  "education.majorCategory": ["专业大类", "学科分类", "major category"],
  "education.major": ["所学专业", "专业名称", "major", "field of study"],
  "education.gpa": ["平均绩点", "绩点", "gpa"],
  "education.ranking": ["专业排名", "成绩排名", "rank", "ranking"],
  "education.mainCourses": ["主修课程", "核心课程", "main courses"],
  "education.failedCourseCount": ["挂科门数", "挂科数量", "不及格门数", "failed course count", "failed courses"],
  "education.description": ["教育描述", "专业介绍", "education description"],
  "internship.companyName": ["单位名称", "实习单位", "公司", "company", "employer"],
  "internship.industry": ["公司行业", "所属行业", "industry"],
  "internship.workLocation": ["实习地点", "工作城市", "location"],
  "internship.department": ["实习部门", "任职部门", "部门", "department"],
  "internship.position": ["实习职位", "岗位名称", "职位", "job title", "position"],
  "internship.details": ["实习内容", "工作内容", "岗位职责", "responsibilities", "job description"],
  "internship.achievements": ["实习业绩", "工作成果", "achievements"],
  "project.projectName": ["项目", "项目名称", "project name"],
  "project.role": ["项目角色", "担任角色", "担任职位/角色", "项目职位", "role"],
  "project.projectUrl": ["项目地址", "项目链接", "project url", "project link"],
  "project.details": ["项目描述", "项目简介", "project description"],
  "project.responsibilities": ["项目职责", "本人职责", "职责与业绩", "project responsibilities"],
  "project.achievements": ["项目成果", "项目业绩", "职责与业绩", "project achievements"],
  "familyMember.relationship": ["关系", "与本人关系", "亲属关系", "家庭关系", "称谓", "成员称谓", "relationship"],
  "familyMember.employer": ["单位", "工作单位", "employer"],
  "familyMember.location": ["所在地", "家庭所在地", "location"],
  "award.category": ["获奖类别", "奖项类别", "award category"],
  "award.name": ["获奖名称", "奖项名称", "奖励名称", "award name"],
  "award.awardingUnit": ["颁奖单位", "授予单位", "颁发机构", "awarding unit", "awarding organization", "award issuer"],
  "award.date": ["获奖日期", "获奖时间", "award date"],
  "award.level": ["获奖级别", "奖项级别", "级别", "award level"],
  "award.grade": ["获奖等级", "奖项等级", "award grade"],
  "award.description": ["获奖描述", "详细描述", "award description"],
  "englishAbility.level": ["英语等级", "英语水平", "english level"],
  "englishAbility.proficiency": ["英语熟练程度", "掌握程度", "proficiency"],
  "englishAbility.speakingListening": ["英语听说", "听说能力", "speaking", "listening"],
  "englishAbility.readingWriting": ["英语读写", "读写能力", "reading", "writing"],
  "englishAbility.score": ["外语成绩", "英语成绩", "成绩", "考试成绩", "score"],
  "certificate.name": ["证书", "证书名称", "certificate name"],
  "certificate.date": ["取证时间", "获得时间", "certificate date"],
  "certificate.description": ["证书说明", "证书描述", "certificate description"],
  "selfIntroduction.content": ["个人介绍", "自我评价", "个人总结", "自我介绍", "summary", "about me", "self introduction"]
});

function normalizeText(value) {
  return String(value ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/请输入|请选择|请填写|请先选择|请先|选择|填写|输入/g, "")
    .replace(/[\s\p{P}\p{S}_]+/gu, "");
}

function normalizeValue(value) {
  return String(value ?? "").normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}

const VALUE_EQUIVALENTS = [
  ["父亲", "爸爸", "父子"],
  ["母亲", "妈妈", "母子"],
  ["身份证", "居民身份证"],
  ["中共党员", "中国共产党党员"],
  ["共青团员", "中国共产主义青年团团员"],
  ["硕士", "硕士研究生"],
  ["博士", "博士研究生"],
  ["大专", "专科", "大学专科"],
  ["CET-4（四级）", "CET-4", "CET4", "英语四级", "大学英语四级", "四级"],
  ["CET-6（六级）", "CET-6", "CET6", "英语六级", "大学英语六级", "六级"]
].map((values) => new Set(values.map(normalizeValue)));

function valueMatches(value, ...candidates) {
  const wanted = normalizeValue(value);
  if (!wanted) return false;
  return candidates.map(normalizeValue).filter(Boolean).some((candidate) => {
    if (candidate === wanted) return true;
    if (VALUE_EQUIVALENTS.some((values) => values.has(wanted) && values.has(candidate))) return true;
    // 仅接受明确的省/市后缀省略，不把名称前缀或区县简称当作相等。
    return /[省市]$/.test(wanted) && wanted.slice(0, -1) === candidate
      || /[省市]$/.test(candidate) && candidate.slice(0, -1) === wanted;
  });
}

function camelWords(value) {
  return String(value ?? "").replace(/([a-z])([A-Z])/g, "$1 $2");
}

function isUsefulValue(value) {
  if (value === null || value === undefined) return false;
  if (typeof value === "object") return Object.values(value).some(isUsefulValue);
  return String(value).trim() !== "";
}

function aliasesFor(section, field, subfield) {
  const aliases = [field.label, field.placeholder, camelWords(field.id), `${section.title}${field.label}`];
  const overrideKey = `${section.id}.${field.id}`;
  aliases.push(...(FIELD_ALIASES[overrideKey] ?? []));
  if (subfield === "startDate") aliases.push("开始日期", "起始日期", "开始时间", "start date", "from");
  if (subfield === "endDate") aliases.push("结束日期", "截止日期", "结束时间", "end date", "to");
  if (section.id === "education" && subfield === "startDate") aliases.push("入学时间", "入学日期");
  if (section.id === "education" && subfield === "endDate") aliases.push("毕业时间", "毕业日期", "毕业（肄业）时间", "毕业（肆业）时间");
  return [...new Set(aliases.map(normalizeText).filter((item) => item.length >= 2))];
}

function buildProfileEntries(profile, schema, options = {}) {
  const entries = [];
  let order = 0;
  const includeEditorOnly = options.includeEditorOnly === true;
  for (const section of schema) {
    if (section.editorOnly && !includeEditorOnly) continue;
    const raw = profile?.[section.id];
    const items = section.repeatable
      ? sortRepeatableItems(section, Array.isArray(raw) ? raw : [])
      : [raw ?? {}];
    items.forEach((item, itemIndex) => {
      if (section.customRows) {
        const value = item?.content;
        if (!isUsefulValue(value)) return;
        const subtitle = String(item?.subtitle ?? "").trim();
        const label = subtitle || section.title;
        entries.push({
          key: `${section.id}.${itemIndex}.content`,
          sectionId: section.id,
          sectionTitle: section.title,
          fieldId: "content",
          fieldType: "textarea",
          label,
          value: String(value),
          aliases: [...new Set([subtitle, section.title, "内容"].map(normalizeText).filter((alias) => alias.length >= 2))],
          order: order++
        });
        return;
      }
      for (const field of section.fields) {
        if (!isFieldVisibleInItem(section, field, item)) continue;
        if (field.type === "date-range") {
          const untilNow = item?.[field.id]?.endDatePresent === true;
          for (const subfield of ["startDate", "endDate"]) {
            const value = subfield === "endDate" && untilNow ? "至今" : item?.[field.id]?.[subfield];
            if (!isUsefulValue(value)) continue;
            entries.push({
              key: `${section.id}.${itemIndex}.${field.id}.${subfield}`,
              sectionId: section.id,
              sectionTitle: section.title,
              fieldId: field.id,
              fieldType: "date",
              label: subfield === "startDate" ? "开始日期" : "结束日期",
              value: String(value),
              skipAutoFill: subfield === "endDate" && untilNow,
              aliases: aliasesFor(section, field, subfield),
              order: order++
            });
          }
          continue;
        }
        const hasStoredValue = item && Object.prototype.hasOwnProperty.call(item, field.id);
        const value = hasStoredValue ? item[field.id] : field.fillDefaultWhenMissing ? field.defaultValue : undefined;
        if (!isUsefulValue(value)) continue;
        entries.push({
          key: `${section.id}.${itemIndex}.${field.id}`,
          ...(!hasStoredValue && field.fillDefaultWhenMissing ? { fromDefault: true } : {}),
          sectionId: section.id,
          sectionTitle: section.title,
          fieldId: field.id,
          fieldType: field.type,
          label: field.label,
          value: String(value),
          aliases: aliasesFor(section, field),
          order: order++
        });
      }
    });
  }
  return entries;
}

function signalScore(signal, aliases, exactScore, containsScore) {
  const normalized = normalizeText(signal);
  if (normalized.length < 2 || /^\d+$/.test(normalized)) return 0;
  let score = 0;
  for (const alias of aliases) {
    if (normalized === alias) score = Math.max(score, exactScore);
    else if (normalized.includes(alias)) {
      const isShortGenericAlias = alias.length <= 2 || (/^[a-z]+$/.test(alias) && alias.length <= 4);
      score = Math.max(score, isShortGenericAlias ? Math.min(containsScore, 45) : containsScore);
    }
  }
  return score;
}

// 机器标识只接受完整别名或结构化路径的末段。随机串和缩写片段不能靠分区加分得到匹配。
function identifierScore(identifier, aliases, score) {
  if (!identifier) return 0;
  const last = String(identifier).split(/[.\[\]:/]+/).filter(Boolean).at(-1);
  const key = normalizeText(last);
  if (key.length < 2 || /^\d+$/.test(key)) return 0;
  return aliases.includes(key) ? score : 0;
}

function scoreMatch(entry, metadata) {
  if (explicitMeaningConflicts(entry, metadata)) return 0;
  if (metadata.systemField) return 140;
  const targetMeaning = normalizeText([
    metadata.label,
    metadata.visualLabel,
    metadata.ariaLabel,
    metadata.placeholder,
    metadata.name,
    metadata.id
  ].filter(Boolean).join(" "));
  const asksForPinyin = ["姓名全拼", "姓名拼音", "名字全拼", "全拼", "pinyin"].some((marker) => targetMeaning.includes(normalizeText(marker)));
  const entryProvidesPinyin = entry.aliases.some((alias) => ["全拼", "拼音", "pinyin"].some((marker) => alias.includes(normalizeText(marker))));
  if (asksForPinyin && !entryProvidesPinyin) return 0;

  let score = 0;
  score = Math.max(score, signalScore(metadata.label, entry.aliases, 128, 94));
  score = Math.max(score, signalScore(metadata.ariaLabel, entry.aliases, 125, 92));
  score = Math.max(score, signalScore(metadata.visualLabel, entry.aliases, 122, 90));
  score = Math.max(score, signalScore(metadata.placeholder, entry.aliases, 115, 84));
  if (![metadata.label, metadata.ariaLabel, metadata.visualLabel].some(text => normalizeText(text).length >= 2)) {
    score = Math.max(score, identifierScore(metadata.name, entry.aliases, 78),
      identifierScore(metadata.id, entry.aliases, 76),
      identifierScore(metadata.autocomplete, entry.aliases, 95));
    if (!normalizeText(metadata.placeholder)) {
      score = Math.max(score, signalScore(metadata.nearbyText, entry.aliases, 80, 0));
    }
  }
  if (!score) return 0;

  const sectionName = normalizeText(entry.sectionTitle);
  const context = normalizeText(metadata.sectionContext);
  if (sectionName && context.includes(sectionName)) score += 24;

  const selectLike = ["select", "dependent-select", "radio", "region"].includes(entry.fieldType);
  if (selectLike && ["select", "combobox", "radio"].includes(metadata.controlType)) score += 8;
  if (entry.fieldType === "textarea" && metadata.controlType === "textarea") score += 8;
  if (entry.fieldType === "number" && metadata.inputType === "number") score += 8;
  if (entry.fieldType === "date" && ["date", "month"].includes(metadata.inputType)) score += 8;
  return score;
}

function matchEntriesForTitle(entries, title, sectionContext = "", minimumScore = 70) {
  return entries
    .map((entry) => ({ entry, score: scoreMatch(entry, { label: title, sectionContext }) }))
    .filter((match) => match.score >= minimumScore)
    .sort((a, b) => b.score - a.score || a.entry.order - b.entry.order);
}

function matchEntryForTitle(entries, title, sectionContext = "", minimumScore = 70) {
  return matchEntriesForTitle(entries, title, sectionContext, minimumScore)[0] ?? null;
}

const REPEATABLE_SECTION_TITLES = Object.freeze({
  education: ["教育经历", "教育背景", "教育经验", "学习经历", "求学经历", "学历经历", "受教育经历"],
  internship: ["实习/工作经验", "实习工作经验", "实习经历", "实习经验", "工作经历", "工作经验", "工作履历", "任职经历", "职业经历"],
  project: ["项目经验", "项目经历", "项目实践", "项目履历", "参与项目"],
  campusPosition: ["在校职务", "校园职务", "校内职务", "校内任职", "学生干部经历", "学生干部经验", "社团职务", "社团任职"],
  campusActivity: ["学生实践经验", "学生实践经历", "校园活动", "校园经历", "校内活动", "校园实践", "社会实践", "实践活动"],
  familyMember: ["家庭成员", "家庭情况", "家庭信息", "主要家庭成员", "家庭关系"],
  award: ["获奖情况", "获奖经历", "获奖经验", "获奖信息", "获奖记录", "奖励经历", "奖项经历", "荣誉奖励", "荣誉情况", "荣誉信息", "荣誉经历", "奖惩情况"],
  certificate: ["技能证书", "证书信息", "证书情况", "资格证书", "专业证书", "职业资格", "技能资质", "资质证书"],
  paper: ["学术成果/发表论文", "学术成果", "发表论文", "学术论文", "论文期刊", "论文成果", "论文发表"],
  patent: ["知识产权", "软著/专利成果", "专利成果", "专利信息", "软件著作权", "软著", "发明专利", "专利经历", "专利情况"]
});

const REPEATABLE_SECTION_SEMANTICS = Object.freeze({
  education: [["教育", "学习", "求学", "学历"], ["经历", "经验", "背景", "情况", "履历"]],
  internship: [["实习", "工作", "任职", "职业"], ["经历", "经验", "履历", "实践"]],
  project: [["项目"], ["经历", "经验", "实践", "履历"]],
  campusPosition: [["校园", "校内", "在校", "学生", "社团"], ["职务", "任职", "干部"]],
  campusActivity: [["校园", "校内", "在校", "学生", "社会"], ["活动", "实践"]],
  familyMember: [["家庭"], ["成员", "情况", "信息", "关系"]],
  award: [["获奖", "奖励", "奖项", "荣誉", "奖惩"], ["经历", "经验", "情况", "信息", "记录", "成果", "荣誉"]],
  certificate: [["证书", "资格", "资质"], ["技能", "专业", "职业", "信息", "情况", "经历", "清单"]],
  paper: [["论文"], ["学术", "发表", "期刊", "成果", "信息"]],
  patent: [["专利", "知识产权", "软著", "软件著作权"], ["成果", "信息", "发明", "情况", "经历", "记录"]]
});

function semanticSectionTitleMatches(sectionId, context) {
  const groups = REPEATABLE_SECTION_SEMANTICS[sectionId];
  return Boolean(groups && groups.every((words) => words.some((word) => context.includes(word))));
}

function sectionTitleMatches(sectionId, text, fallbackTitles = []) {
  const context = normalizeText(text);
  if (!context) return false;
  const titles = REPEATABLE_SECTION_TITLES[sectionId] ?? fallbackTitles;
  if (titles.some((title) => context.includes(normalizeText(title)))) return true;
  return semanticSectionTitleMatches(sectionId, context);
}

const REPEATABLE_ANCHOR_LABELS = Object.freeze({
  education: ["学历", "学历层次", "最高学历", "教育形式", "学校", "院校名称", "毕业院校", "degree"],
  internship: ["单位名称", "公司名称", "实习单位", "公司", "company"],
  project: ["项目名称", "项目", "项目经历", "project name"],
  campusPosition: ["职务名称", "担任职务", "职位名称", "position"],
  campusActivity: ["活动名称", "实践名称", "项目/活动名称"],
  familyMember: ["姓名", "成员姓名", "name"],
  award: ["奖项类别", "获奖类别", "奖项名称", "获奖名称", "奖励名称"],
  certificate: ["证书名称", "证书", "certificate name"],
  paper: ["发表时间", "发表日期", "论文名称", "论文题目"],
  patent: ["发表时间", "发表日期", "专利名称"]
});

function entryItemIndex(entry) {
  const itemIndex = Number(String(entry?.key || "").split(".")[1]);
  return Number.isInteger(itemIndex) && itemIndex >= 0 ? itemIndex : 0;
}

function scoreEntryForTarget(entry, target) {
  return scoreMatch(entry, target.metadata);
}

function repeatSectionIdForTarget(target) {
  const hotjob = target?.metadata?.hotjob;
  if (hotjob) return REPEATABLE_SECTION_TITLES[hotjob.sectionId] ? hotjob.sectionId : '';
  const matches = Object.entries(REPEATABLE_SECTION_TITLES)
    .filter(([sectionId, titles]) => sectionTitleMatches(sectionId, target?.metadata?.sectionContext, titles))
    .map(([sectionId]) => sectionId);
  if (matches.length === 1) return matches[0];
  if (matches.length > 1) return "";
  const aiSectionId = String(target?.aiSectionId || "");
  return REPEATABLE_SECTION_TITLES[aiSectionId] ? aiSectionId : "";
}

function targetMatchesAnchorLabel(target, label) {
  if (target.metadata?.labelAmbiguous) return false;
  const meaning = normalizeText([
    target.metadata?.label,
    target.metadata?.visualLabel,
    target.metadata?.ariaLabel,
    target.metadata?.placeholder
  ].filter(Boolean).join(" "));
  const anchor = normalizeText(label);
  return Boolean(meaning.length >= 2 && anchor && meaning.includes(anchor));
}

function hasRepeatGroupKey(target) {
  return target?.repeatGroupKey !== undefined && target.repeatGroupKey !== null;
}

function hasUsefulCurrentValue(value) {
  const text = String(value ?? "").trim();
  return Boolean(text) && !/^(请选择|请输入|请填写|请先选择|选择|Select)/i.test(text);
}

const GENERIC_EVIDENCE_VALUES = new Set([
  "是", "否", "无", "没有", "0", "初中", "高中", "本科", "硕士", "博士", "专科",
  "统招全日制", "统招非全日制", "cet4", "cet6", "英语四级", "英语六级"
].map(normalizeText));

function isDistinctiveEvidenceValue(value) {
  const normalized = normalizeText(value);
  if (normalized.length < 2 || GENERIC_EVIDENCE_VALUES.has(normalized)) return false;
  return !/^\d+$/.test(normalized);
}

function evidenceValuesMatch(current, wanted) {
  const dateParts = value => String(value || "").trim().match(/^(\d{4})[-/年.](\d{1,2})(?:[-/月.](\d{1,2})日?)?月?$/);
  const a = dateParts(current); const b = dateParts(wanted);
  if (a || b) return Boolean(a && b && Number(a[1]) === Number(b[1]) && Number(a[2]) === Number(b[2]) && (!a[3] || !b[3] || Number(a[3]) === Number(b[3])));
  return valueMatches(current, wanted);
}

function currentEvidenceScore(target, itemEntries) {
  const currentValue = target.metadata?.currentValue;
  if (!hasUsefulCurrentValue(currentValue)) return 0;
  let best = 0;
  for (const entry of itemEntries) {
    const semanticScore = scoreEntryForTarget(entry, target);
    if (semanticScore < 70 || !evidenceValuesMatch(currentValue, entry.value)) continue;
    const fieldWeight = entry.fieldId === "schoolName"
      ? 140
      : entry.fieldId === "educationLevel"
        ? 120
        : entry.fieldId === "dateRange"
          ? 90
          : 40;
    best = Math.max(best, semanticScore + fieldWeight);
  }
  return best;
}

function repeatableRecords(entries) {
  const records = new Map();
  for (const entry of entries) {
    if (!REPEATABLE_ANCHOR_LABELS[entry.sectionId]) continue;
    const itemIndex = entryItemIndex(entry);
    const key = `${entry.sectionId}.${itemIndex}`;
    if (!records.has(key)) {
      records.set(key, {
        key,
        sectionId: entry.sectionId,
        itemIndex,
        entries: []
      });
    }
    records.get(key).entries.push(entry);
  }
  return [...records.values()].sort((a, b) => a.entries[0].order - b.entries[0].order);
}

// Section → Record → Field：物理容器优先；无容器时仅在同一分区实例内使用锚点。
function repeatTargetGroups(entries, targets) {
  const groups = [];
  const sections = new Map();
  const ordered = [...targets].sort((a, b) => Math.abs(a.top - b.top) > 4 ? a.top - b.top : a.left - b.left);
  for (const target of ordered) {
    const sectionId = repeatSectionIdForTarget(target);
    if (!sectionId) continue;
    const sectionKey = `${target.metadata?.rootContext || 'page'}|${sectionId}|${target.sectionInstanceKey || 'default'}`;
    if (!sections.has(sectionKey)) sections.set(sectionKey, { sectionId, targets: [] });
    sections.get(sectionKey).targets.push(target);
  }
  for (const [sectionKey, section] of sections) {
    const { sectionId, targets: fields } = section;
    const physical = new Map();
    const loose = [];
    for (const target of fields) {
      if (!hasRepeatGroupKey(target)) { loose.push(target); continue; }
      if (!physical.has(target.repeatGroupKey)) physical.set(target.repeatGroupKey, []);
      physical.get(target.repeatGroupKey).push(target);
    }
    const records = [...physical.values()].map(targets => ({ targets, origin: 'container' }));
    if (physical.size) {
      // 部分字段没有容器时不推翻已确认的记录，也不按相邻位置塞进某段经历。
      for (const target of loose) records.push({ targets: [target], origin: 'unresolved' });
    } else {
      const anchors = REPEATABLE_ANCHOR_LABELS[sectionId];
      const anchor = anchors.find(label => fields.some(target => targetMatchesAnchorLabel(target, label)));
      let current = null;
      for (const target of fields) {
        if (anchor && targetMatchesAnchorLabel(target, anchor)) {
          current = { targets: [], origin: 'anchor' }; records.push(current);
        }
        if (current) current.targets.push(target);
        else records.push({ targets: [target], origin: 'unresolved' });
      }
    }
    records.sort((a, b) => a.targets[0].top - b.targets[0].top || a.targets[0].left - b.targets[0].left);
    records.forEach((record, repeatGroupIndex) => {
      const recordKey = `${sectionKey}|record:${repeatGroupIndex}`;
      record.targets.forEach((target, fieldIndex) => {
        target.repeatSectionId = sectionId;
        target.repeatGroupIndex = repeatGroupIndex;
        target.structure = { sectionId, sectionKey, recordKey, recordIndex: repeatGroupIndex,
          fieldKey: `${recordKey}|field:${fieldIndex}`, origin: record.origin, binding: 'unresolved' };
      });
      groups.push({ ...record, sectionId, sectionKey, recordKey, repeatGroupIndex });
    });
  }
  return groups;
}

// 仅含结构与绑定标识，不携带网页值或简历值，不持久化 DOM 节点。
function formStructure(targets) {
  const sections = new Map();
  for (const target of targets) {
    const structure = target.structure;
    if (!structure) continue;
    if (!sections.has(structure.sectionKey)) sections.set(structure.sectionKey, {
      key: structure.sectionKey, sectionId: structure.sectionId, records: new Map()
    });
    const section = sections.get(structure.sectionKey);
    if (!section.records.has(structure.recordKey)) section.records.set(structure.recordKey, {
      key: structure.recordKey, index: structure.recordIndex, origin: structure.origin,
      binding: structure.binding, sourceRecord: structure.sourceRecord || null, fields: []
    });
    section.records.get(structure.recordKey).fields.push({ key: structure.fieldKey, targetKey: target.key || '',
      fieldId: structure.fieldId || null, sourceField: structure.sourceField || null });
  }
  return [...sections.values()].map(section => ({ ...section, records: [...section.records.values()] }));
}

function recordEvidenceScore(groupTargets, record) {
  let score = 0;
  let hits = 0;
  let strongHits = 0;
  const dateFields = new Set();
  for (const target of groupTargets) {
    const currentValue = target.metadata?.currentValue;
    if (!hasUsefulCurrentValue(currentValue)) continue;
    const evidenceScore = currentEvidenceScore(target, record.entries);
    if (!evidenceScore) continue;
    score += evidenceScore;
    hits += 1;
    for (const entry of record.entries) {
      if (entry.fieldId === "dateRange" && scoreEntryForTarget(entry, target) >= 70
        && evidenceValuesMatch(currentValue, entry.value)) dateFields.add(entry.key.split('.').at(-1));
    }
    if (isDistinctiveEvidenceValue(currentValue)) strongHits += 1;
  }
  return { score, hits, strongHits, dateHits: dateFields.size };
}

function setRepeatTargetBinding(group, record, reason = "evidence") {
  group.targets.forEach((target) => {
    delete target.repeatSkip;
    target.repeatSourceSectionId = record.sectionId;
    target.repeatItemIndex = record.itemIndex;
    Object.assign(target.structure, { binding: reason, sourceRecord: record.key });
  });
}

function markRepeatTargetSkipped(group) {
  group.targets.forEach((target) => {
    delete target.repeatSourceSectionId;
    delete target.repeatItemIndex;
    target.repeatSkip = true;
    if (target.structure) Object.assign(target.structure, { binding: 'unresolved', sourceRecord: null });
  });
}

function repeatGroupHasUsefulValue(group) {
  return group.targets.some((target) => hasUsefulCurrentValue(target.metadata?.currentValue));
}

// 本次任务内的记录快照。值仅留在本地内存，不进入结构摘要或 AI 上下文。
function recordFingerprint(group) {
  const first = group.targets[0];
  const container = first.recordContainer || first.repeatGroupKey;
  const identity = typeof container === 'object' && container
    ? ['data-record-id', 'data-key', 'id'].map(key => container.getAttribute?.(key) || '').join('|') : '';
  return { sectionId: group.sectionId, sectionKey: group.sectionKey,
    scope: first.sectionStableKey || '', root: first.rootIdentity || first.metadata?.rootContext || 'page',
    identity: identity.replace(/\|/g, '') ? identity : '',
    container: typeof container === 'object' ? container : null,
    fields: group.targets.map(target => ({
      key: normalizeText([target.metadata?.label, target.metadata?.visualLabel, target.metadata?.ariaLabel,
        target.metadata?.placeholder, target.metadata?.inputType].filter(Boolean).join('|')),
      value: String(target.metadata?.currentValue ?? '').trim(), element: target.element
    })) };
}

function recordContinuity(groups, history = []) {
  const fingerprints = groups.map(recordFingerprint);
  const compatibleScope = (a, b) => a.sectionId === b.sectionId && a.root === b.root
    && (a.scope || b.scope ? a.scope === b.scope : a.sectionKey === b.sectionKey
      || (new Set(fingerprints.filter(f => f.sectionId === a.sectionId && f.root === a.root).map(f => f.sectionKey)).size === 1
        && new Set(history.filter(f => f.sectionId === a.sectionId && f.root === a.root).map(f => f.sectionKey)).size === 1));
  const choices = fingerprints.map(current => history.filter(previous => {
    if (!compatibleScope(current, previous)) return false;
    // 控件索引和位置不能作为重绘后的身份。非空旧值必须全部保留，用户改动会使连续性失效。
    if (current.identity && previous.identity && current.identity !== previous.identity) return false;
    const values = previous.fields.filter(field => hasUsefulCurrentValue(field.value));
    if (values.some(field => !current.fields.some(now => now.key === field.key && evidenceValuesMatch(now.value, field.value)))) return false;
    return (current.identity && current.identity === previous.identity)
      || (current.container && current.container === previous.container)
      || current.fields.some(field => field.element && previous.fields.some(old => old.element === field.element))
      || (values.length > 0 && values.every(field => current.fields.filter(now => now.key === field.key && evidenceValuesMatch(now.value, field.value)).length === 1));
  }));
  return groups.map((group, index) => {
    const candidates = choices[index];
    const unique = candidates.length === 1 && choices.filter(items => items.includes(candidates[0])).length === 1;
    const missingPrior = history.some(previous => compatibleScope(fingerprints[index], previous)
      && !choices.some(items => items.length === 1 && items[0] === previous));
    return { previous: unique ? candidates[0] : null, blockEmpty: history.length > 0 && !unique && missingPrior };
  });
}

function captureRecordHistory(targets) {
  const grouped = new Map();
  for (const target of targets) {
    if (!target.structure?.sourceRecord) continue;
    const key = target.structure.recordKey;
    if (!grouped.has(key)) grouped.set(key, { sectionId: target.structure.sectionId, sectionKey: target.structure.sectionKey, targets: [] });
    grouped.get(key).targets.push(target);
  }
  return [...grouped.values()].map(group => ({ ...recordFingerprint(group), sourceRecord: group.targets[0].structure.sourceRecord }));
}

function prepareRepeatTargetBindings(entries, targets, options = {}) {
  const hotjobEducation = targets.some(target => target.metadata?.hotjob)
    ? globalThis.OfferRecruitmentSystems.hotjob.education(entries) : null;
  for (const target of targets) {
    const summary = target.metadata?.hotjob?.summary;
    if (summary) target.summaryRecord = hotjobEducation[summary];
    delete target.structure;
    delete target.repeatSectionId;
    delete target.repeatGroupIndex;
    delete target.repeatSourceSectionId;
    delete target.repeatItemIndex;
    delete target.repeatSkip;
  }

  const groups = repeatTargetGroups(entries, targets);
  const records = repeatableRecords(entries);
  const allowed = (group, record) => record.sectionId === group.sectionId
    && (!group.targets[0].metadata.hotjob?.bachelorFirst || hotjobEducation.eligible.has(String(record.itemIndex)));
  if (!groups.length) return;
  if (!records.length) {
    groups.forEach(markRepeatTargetSkipped);
    return;
  }

  const tracked = recordContinuity(groups, options.recordHistory);
  const continuity = new Map(groups.map((group, index) => [group, tracked[index]]));
  const assignedRecordsByPageSection = new Map();
  const candidates = groups.flatMap((group) => records.map((record) => {
    const evidence = recordEvidenceScore(group.targets, record);
    // 仅复用本次已经写入、节点与值均未变化的记录归属；网页重建或用户修改即失效。
    const confirmed = continuity.get(group)?.previous?.sourceRecord === record.key || group.targets.some(target => {
      const binding = target.element && options.confirmedBindings?.get(target.element);
      return binding && binding.sectionId === record.sectionId && binding.itemIndex === record.itemIndex
        && binding.signature === targetSignature(target.metadata) && binding.value !== ""
        && binding.value === target.metadata.currentValue;
    });
    return {
      group,
      record,
      ...evidence,
      confirmed,
      score: evidence.score + (confirmed ? 10000 : 0),
      sameSection: allowed(group, record)
    };
  }))
    .filter((candidate) => candidate.group.origin !== "unresolved" && candidate.sameSection && candidate.score > 0 && (candidate.confirmed || candidate.strongHits > 0 || candidate.dateHits >= 2))
    .sort((a, b) => b.score - a.score
      || Number(b.sameSection) - Number(a.sameSection)
      || b.strongHits - a.strongHits
      || a.group.repeatGroupIndex - b.group.repeatGroupIndex
      || a.record.itemIndex - b.record.itemIndex);

  const assignedGroups = new Set();
  const ambiguousGroups = new Set();
  for (const group of groups) {
    const ranked = candidates.filter(candidate => candidate.group === group);
    const uniquelySupported = new Set();
    for (const target of group.targets) {
      if (!isDistinctiveEvidenceValue(target.metadata?.currentValue)) continue;
      const supported = records.filter(record => allowed(group, record) && currentEvidenceScore(target, record.entries) > 0);
      if (supported.length === 1) uniquelySupported.add(supported[0].key);
    }
    if (uniquelySupported.size > 1 || (ranked.length > 1 && ranked[0].score - ranked[1].score < (options.recordMinimumMargin ?? 8))) {
      ambiguousGroups.add(group);
      markRepeatTargetSkipped(group);
      group.targets.forEach(target => { target.matchIssue = "经历证据冲突或过于接近，无法确认记录"; });
    }
  }
  // 已有记录只允许唯一最佳候选；某条资料被两个网页记录同时争用时不退而绑定次优资料。
  const preferred = groups.filter(group => !ambiguousGroups.has(group)).map(group => candidates.find(candidate => candidate.group === group)).filter(Boolean);
  for (const candidate of preferred) {
    const rivals = preferred.filter(other => other.record.key === candidate.record.key);
    const bestScore = Math.max(...rivals.map(other => other.score));
    if (candidate.score !== bestScore || rivals.filter(other => other.score === bestScore).length !== 1) {
      ambiguousGroups.add(candidate.group);
      markRepeatTargetSkipped(candidate.group);
      candidate.group.targets.forEach(target => { target.matchIssue = "多个网页记录争用同一段资料，无法确认归属"; });
      continue;
    }
    const assignedRecords = assignedRecordsByPageSection.get(candidate.group.sectionId) || new Set();
    setRepeatTargetBinding(candidate.group, candidate.record, candidate.confirmed ? 'confirmed' : 'evidence');
    assignedGroups.add(candidate.group);
    assignedRecords.add(candidate.record.key);
    assignedRecordsByPageSection.set(candidate.group.sectionId, assignedRecords);
  }

  const reservedRecords = new Set(candidates.filter(candidate => !assignedGroups.has(candidate.group)).map(candidate => candidate.record.key));
  for (const group of groups) {
    if (assignedGroups.has(group) || ambiguousGroups.has(group)) continue;
    const assignedRecords = assignedRecordsByPageSection.get(group.sectionId) || new Set();
    const fallback = records.find((record) =>
      allowed(group, record) && !assignedRecords.has(record.key) && !reservedRecords.has(record.key)
    );
    if (group.origin === "unresolved" || !fallback || repeatGroupHasUsefulValue(group) || continuity.get(group)?.blockEmpty) {
      markRepeatTargetSkipped(group);
      continue;
    }
    setRepeatTargetBinding(group, fallback, "empty-order");
    assignedGroups.add(group);
    assignedRecords.add(fallback.key);
    assignedRecordsByPageSection.set(group.sectionId, assignedRecords);
  }
}

function sourceEntryMatchesTargetBinding(sourceEntry, target) {
  if (target?.metadata?.hotjob?.summary) {
    return sourceEntry.sectionId === 'education' && sourceEntry.key.split('.')[1] === target.summaryRecord;
  }
  if (target?.repeatSkip) return false;
  if (target?.repeatSourceSectionId) {
    return sourceEntry.sectionId === target.repeatSourceSectionId
      && (target.repeatItemIndex === undefined || entryItemIndex(sourceEntry) === target.repeatItemIndex);
  }
  if (target?.repeatSectionId) {
    return sourceEntry.sectionId === target.repeatSectionId
      && (target.repeatItemIndex === undefined || entryItemIndex(sourceEntry) === target.repeatItemIndex);
  }
  if (REPEATABLE_SECTION_TITLES[sourceEntry.sectionId]) {
    const targetSectionId = repeatSectionIdForTarget(target);
    return Boolean(targetSectionId) && sourceEntry.sectionId === targetSectionId;
  }
  return true;
}

const REGION_FIELD_IDS = new Set([
  "nativePlace", "collegeEntrancePlace", "homeCity", "homeDistrict",
  "currentCity", "schoolCity", "schoolDistrict", "expectedCity"
]);

function metadataMeaning(metadata) {
  return normalizeText([
    metadata.label,
    metadata.visualLabel,
    metadata.ariaLabel,
    metadata.placeholder,
    metadata.nearbyText
  ].filter(Boolean).join(" "));
}

function targetSignature(metadata) {
  return normalizeText([
    metadata.label,
    metadata.visualLabel,
    metadata.ariaLabel,
    metadata.placeholder,
    metadata.name,
    metadata.id,
    metadata.controlType,
    metadata.inputType
  ].filter(Boolean).join("|")).slice(0, 220);
}

function splitRegionValue(value) {
  const separated = String(value ?? "").trim().split(/[\s,，/＞>→]+/).filter(Boolean);
  if (separated.length > 1) return separated;
  const compact = String(value ?? "").replace(/[\s,，/]+/g, "").trim();
  if (!compact) return [];
  // 贵州省、杭州市中的「州」是名称的一部分，不能提前截断成自治州层级。
  const parts = compact.match(/(?:北京市|天津市|上海市|重庆市|香港特别行政区|澳门特别行政区|[^省市区县州盟旗]+州?省|[^市区县州盟旗]+自治区|[^市区县州盟旗]+州?市|[^区县州盟旗]+(?:自治州|州|盟)|[^区县旗]+(?:自治县|区|县|旗))/g);
  return parts?.length ? parts.slice(0, 3) : [String(value).trim()];
}

function isRegionTarget(metadata) {
  const meaning = metadataMeaning(metadata);
  return [
    "籍贯", "高考生源地", "生源地", "户口所在地", "户籍所在地",
    "现居住城市", "现居住地", "就读院校所在城市", "院校所在城市", "学校所在地"
  ]
    .some((marker) => meaning.includes(normalizeText(marker)));
}

// Only a local container with one explicit region meaning may lend its label
// to unnamed siblings. Never infer a group from page-wide visual proximity.
function prepareRegionTargetBindings(targets) {
  const fieldFor = text => {
    const label = normalizeText(String(text || "").replace(/[＊*：:]/g, ""));
    return [...REGION_FIELD_IDS].filter(id => (FIELD_ALIASES[`basicInfo.${id}`] || [])
      .some(alias => normalizeText(alias) === label));
  };
  const groups = new Map();
  for (const target of targets) {
    delete target.metadata.regionBinding;
    // 大易的地区和专业使用相同的并排控件。只能按当前题的明确含义拆分。
    if (target.metadata.hotjob) continue;
    if (!["select", "combobox"].includes(target.kind || target.metadata.controlType)) continue;
    for (let node = target.element?.parentElement, depth = 0; node && depth < 5; node = node.parentElement, depth++) {
      if (["BODY", "FORM", "MAIN", "HTML"].includes(node.tagName)) break;
      const members = targets.filter(item => node.contains?.(item.element));
      if (members.length > 3) break;
      if (members.length < 2 || members.some(item => !["select", "combobox"].includes(item.kind || item.metadata.controlType))) continue;
      const labels = Array.from(node.querySelectorAll?.("label,legend,[class*='label'],[class*='Label']") || [])
        .filter(label => !members.some(item => item.element.contains?.(label)))
        .map(label => label.textContent);
      labels.push(node.getAttribute?.("aria-label"));
      const ids = new Set(labels.flatMap(fieldFor));
      if (ids.size !== 1) continue;
      // A second named, non-region field is not a cascade child.
      if (labels.some(label => label && !fieldFor(label).length
        && !/^(?:请选择)?(?:省|省份|市|城市|区|县|区县|地区)[＊*：:\s]*$/.test(String(label).trim()))) continue;
      const fieldId = [...ids][0];
      // Explicit sibling labels for another field invalidate the entire group.
      if (members.some(item => item.metadata.labelAmbiguous ||
        [item.metadata.label, item.metadata.ariaLabel, item.metadata.visualLabel, item.metadata.placeholder].some(label =>
          normalizeText(label) && !/^(?:省|省份|市|城市|区|县|区县|地区)$/.test(normalizeText(label))
          && !fieldFor(label).includes(fieldId)))) continue;
      const ordered = [...members].sort((a, b) => Math.abs(a.top - b.top) > 4 ? a.top - b.top : a.left - b.left);
      groups.set(node, { fieldId, members: ordered });
      break;
    }
  }
  for (const [node, group] of groups) {
    const duplicates = [...groups].filter(([other, candidate]) => other !== node && candidate.fieldId === group.fieldId
      && candidate.members[0].rootIdentity === group.members[0].rootIdentity);
    group.members.forEach((target, index) => {
      target.metadata.regionBinding = { fieldId: group.fieldId, index, count: group.members.length, ambiguous: duplicates.length > 0 };
    });
  }
}

function graduateValue(value) {
  const normalized = normalizeText(value);
  if (!normalized) return "";
  return /应届|在校|无工作经验/.test(normalized) ? "是" : "否";
}

function adaptHotjobEntry(entry, metadata, entries) {
  const { summary, part, label } = metadata.hotjob;
  const hotjob = globalThis.OfferRecruitmentSystems.hotjob;
  const sibling = field => entries.find(item => item.sectionId === entry.sectionId && !item.fromDefault
    && entryItemIndex(item) === entryItemIndex(entry) && item.fieldId === field)?.value;
  if (entry.fromDefault && entry.sectionId === 'englishAbility') return null;
  if (metadata.systemField === 'basicInfo.idNumber' && !valueMatches(sibling('idType') || '身份证', '身份证')) return null;
  if (metadata.systemField === 'education.gpa' && label === '绩点(4分制)'
    && (!/^\d(?:\.\d+)?$/.test(entry.value) || Number(entry.value) > 4)) return null;
  const adapted = { ...entry, value: hotjob.choice(metadata.systemField, entry.value) };
  if (summary) {
    adapted.key = entry.key.replace(/^(education\.\d+)\./, '$1.' + summary + '.');
    adapted.label = label;
    adapted.summaryLevel = sibling('educationLevel');
    adapted.summarySchool = sibling('schoolName');
  }
  if (metadata.systemField === 'englishAbility.score') {
    adapted.examType = hotjob.choice('englishAbility.level', sibling('level'));
    if (!adapted.examType) return null;
  }
  if (part === undefined) return adapted;
  if (entry.fieldId === 'majorCategory') return adapted;
  if (entry.fieldId === 'major') {
    adapted.parentChoice = sibling('majorCategory');
    adapted.majorSubcategory = sibling('majorSubcategory');
    return adapted.parentChoice ? adapted : null;
  }
  const parts = splitRegionValue(entry.value);
  // 省市题不把只有城市的资料写进省份，也不推测缺失的上级。
  if (parts.length < 2 && !/^(北京|上海|天津|重庆)市?$/.test(parts[0])) return null;
  if (!parts[part]) return null;
  return { ...adapted, key: adapted.key + '.region.' + part, value: parts[part],
    regionParts: [parts[part]], parentChoice: part ? parts[0] : undefined };
}

function adaptEntryForTarget(entry, metadata, usageIndex = 0, entries = []) {
  if (metadata.hotjob) return usageIndex ? null : adaptHotjobEntry(entry, metadata, entries);
  const meaning = metadataMeaning(metadata);
  if (metadata.recruitmentSystem === 'iguopin' && metadata.systemField === 'education.educationForm'
    && entry.fieldId === 'educationForm') {
    if (!['统招全日制', '统招非全日制'].includes(entry.value)) return null;
    const unified = metadata.label === '统招';
    return { ...entry, key: entry.key + (unified ? '.admission' : '.attendance'),
      value: unified ? '统招' : entry.value.slice(2) };
  }
  if (metadata.recruitmentSystem === 'iguopin' && metadata.systemField === 'education.educationLevel'
    && entry.fieldId === 'educationLevel' && entry.value === '初中' && !usageIndex) {
    return { ...entry, value: '初中及以下' };
  }
  const binding = metadata.regionBinding;
  if (binding) {
    if (binding.ambiguous || entry.fieldId !== binding.fieldId) return null;
    const value = splitRegionValue(entry.value)[binding.index];
    if (!value) return null;
    return { ...entry, key: `${entry.key}.region.${binding.index}`, value, regionParts: [value], regionValue: value };
  }
  if (entry.fieldId === "workExperience" && meaning.includes(normalizeText("应届毕业生"))) {
    if (usageIndex > 0) return null;
    return { ...entry, key: `${entry.key}.graduate`, value: graduateValue(entry.value) };
  }
  if (REGION_FIELD_IDS.has(entry.fieldId) && isRegionTarget(metadata)) {
    const parts = splitRegionValue(entry.value);
    if (usageIndex >= parts.length) return null;
    return {
      ...entry,
      key: `${entry.key}.region.${usageIndex}`,
      value: parts[usageIndex],
      regionParts: parts,
      regionValue: entry.value
    };
  }
  return usageIndex > 0 ? null : entry;
}

function finalizeRegionPlans(matches) {
  const counts = new Map();
  for (const match of matches) {
    if (!match.entry.regionParts) continue;
    counts.set(match.sourceKey, (counts.get(match.sourceKey) ?? 0) + 1);
  }
  return matches.map((match) => {
    if (!match.entry.regionParts || (counts.get(match.sourceKey) ?? 0) <= 1) return match;
    return {
      ...match,
      entry: {
        ...match.entry,
        regionParts: [match.entry.value],
        regionValue: match.entry.value
      }
    };
  });
}

function compatibleTarget(entry, metadata) {
  if (explicitMeaningConflicts(entry, metadata)) return false;
  if (["date", "month"].includes(metadata?.inputType) && entry.fieldType !== "date") return false;
  if (metadata?.inputType === "number" && !["number", "text", "tel"].includes(entry.fieldType)) return false;
  return true;
}

// 字典含缺值和已移除字段的反向约束，不从本次可用资料反推网页含义。
const EXPLICIT_FIELD_MEANINGS = new Map();
for (const section of globalThis.OfferResumeSchema.RESUME_SCHEMA) {
  for (const field of section.fields) {
    const key = `${section.id}.${field.id}`;
    for (const alias of [field.label, ...(FIELD_ALIASES[key] || [])]) {
      const text = normalizeText(alias);
      if (!EXPLICIT_FIELD_MEANINGS.has(text)) EXPLICIT_FIELD_MEANINGS.set(text, new Set());
      EXPLICIT_FIELD_MEANINGS.get(text).add(key);
    }
  }
}
for (const [key, aliases] of Object.entries(FIELD_ALIASES)) {
  for (const alias of aliases) {
    const text = normalizeText(alias);
    if (!EXPLICIT_FIELD_MEANINGS.has(text)) EXPLICIT_FIELD_MEANINGS.set(text, new Set());
    EXPLICIT_FIELD_MEANINGS.get(text).add(key);
  }
}
function explicitMeaningConflicts(entry, metadata = {}) {
  if (metadata.systemFieldUnsupported || metadata.labelAmbiguous) return true;
  const signals = [metadata.label, metadata.ariaLabel, metadata.visualLabel, metadata.placeholder]
    .filter(Boolean).map(text => normalizeText(text).replace(/必填$/u, '')).filter(Boolean);
  if (signals.some(text => /搜索|检索|search|keyword|验证码|校验码|国籍|nationality|citizenship/.test(text))) return true;
  if (entry.fieldType === 'date' && entry.fieldId === 'dateRange') {
    if (entry.key.endsWith('.startDate') && signals.some(text => /结束日期|结束时间|截止日期|毕业时间|毕业日期|enddate/.test(text))) return true;
    if (entry.key.endsWith('.endDate') && signals.some(text => /开始日期|开始时间|起始日期|入学时间|入学日期|startdate/.test(text))) return true;
  }
  const own = `${entry.sectionId}.${entry.fieldId}`;
  if (metadata.systemField) {
    const canonical = entry.fieldType === 'date' && /\.(startDate|endDate)$/.test(entry.key)
      ? `${own}.${entry.key.split('.').at(-1)}` : own;
    if (metadata.systemField !== canonical) return true;
    // 大易同名问题（如本人和家属的出生日期）只服从已确认的分区和本题标签。
    if (metadata.hotjob) return false;
  }
  return signals.some(text => {
    // 国聘「荣誉奖励」将获奖时间标为「获得时间」。其他分区仍保留证书日期的排他规则。
    if (text === '获得时间' && metadata.recruitmentSystem === 'iguopin'
      && metadata.systemField === 'award.date' && own === 'award.date') return false;
    const keys = EXPLICIT_FIELD_MEANINGS.get(text);
    return keys && !keys.has(own);
  });
}

function usageKey(key, metadata) {
  const field = metadata.hotjob;
  return field ? [key, field.summary, field.part].join('|') : key;
}

function matchEntriesToTargets(entries, targets, minimumScore = 70, options = {}) {
  targets.forEach(target => { delete target.matchIssue; delete target.matchIssueCode; target.matchCandidates = []; });
  prepareRepeatTargetBindings(entries, targets, options);
  prepareRegionTargetBindings(targets);
  const usageCounts = new Map();
  const matches = [];
  for (const target of targets) {
    if (target.metadata.labelAmbiguous) {
      target.matchIssueCode = "FIELD_AMBIGUOUS";
      target.matchIssue = "邻近标题有冲突，请手动确认字段";
      continue;
    }
    const local = options.localRules?.find(rule => rule.signature === globalThis.OfferSiteMappings?.signature(target.metadata));
    const candidates = [];
    for (const sourceEntry of entries) {
      if (!sourceEntryMatchesTargetBinding(sourceEntry, target) || !compatibleTarget(sourceEntry, target.metadata)) continue;
      if (sourceEntry.fieldId === "workExperience" && metadataMeaning(target.metadata).includes("应届") && entries.some(item => item.fieldId === "isFreshGraduate")) continue;
      const usageIndex = usageCounts.get(usageKey(sourceEntry.key, target.metadata)) ?? 0;
      const entry = adaptEntryForTarget(sourceEntry, target.metadata, usageIndex, entries);
      if (!entry) continue;
      const remembered = local && globalThis.OfferSiteMappings.matchesRef(sourceEntry, local.field);
      const score = target.metadata.regionBinding ? 150 : remembered ? 1000 : scoreEntryForTarget(entry, target);
      if (score >= minimumScore) candidates.push({ entry, sourceEntry, score, target, remembered });
    }
    candidates.sort((a, b) => b.score - a.score || a.entry.order - b.entry.order);
    target.matchCandidates = candidates.slice(0, 4).map(candidate => ({ key: candidate.sourceEntry.key, label: `${candidate.entry.sectionTitle} · ${candidate.entry.label}`, score: candidate.score }));
    const best = candidates[0];
    const fieldIdentity = candidate => `${candidate.sourceEntry.sectionId}.${candidate.sourceEntry.fieldId}.${candidate.sourceEntry.fieldType === "date" ? candidate.sourceEntry.key.split(".").at(-1) : ""}`;
    const competitor = candidates.find(candidate => best && fieldIdentity(candidate) !== fieldIdentity(best));
    if (best && competitor && best.score - competitor.score < (options.minimumMargin ?? 8)) {
      target.matchIssue = "多个字段含义接近，请指定对应资料";
      continue;
    }
    if (best) {
      if (target.structure) Object.assign(target.structure, { fieldId: best.entry.fieldId, sourceField: best.sourceEntry.key });
      const key = usageKey(best.sourceEntry.key, target.metadata);
      usageCounts.set(key, (usageCounts.get(key) ?? 0) + 1);
      matches.push({ entry: best.entry, sourceKey: best.sourceEntry.key, source: best.remembered ? "local" : "rule", score: best.score, target: best.target });
    } else if (target.metadata.regionBinding && !target.metadata.regionBinding.ambiguous) {
      target.matchIssueCode = "REGION_DATA_MISSING";
      target.matchIssue = `简历缺少该地区的第 ${target.metadata.regionBinding.index + 1} 级数据，请补充地区资料`;
    } else if (!target.matchIssue) target.matchIssue = target.repeatSkip ? "经历记录无法可靠绑定" : "没有足够明确的字段匹配";
  }
  return finalizeRegionPlans(matches);
}

function mergeAiMappings(entries, targets, ruleMatches, aiMappings, minimumConfidence = 0.78, options = {}) {
  prepareRepeatTargetBindings(entries, targets, options);
  for (const match of ruleMatches) if (match.target.structure) Object.assign(match.target.structure, { fieldId: match.entry.fieldId, sourceField: match.sourceKey || match.entry.key });
  const merged = [...ruleMatches];
  const usedTargets = new Set(ruleMatches.map((match) => match.target));
  const usageCounts = new Map();
  for (const match of ruleMatches) {
    const sourceKey = usageKey(match.sourceKey || match.entry.key, match.target.metadata);
    usageCounts.set(sourceKey, (usageCounts.get(sourceKey) ?? 0) + 1);
  }

  const orderedMappings = [...(Array.isArray(aiMappings) ? aiMappings : [])]
    .filter((mapping) => Number(mapping.confidence) >= minimumConfidence)
    .sort((a, b) => Number(a.targetIndex) - Number(b.targetIndex));

  for (const mapping of orderedMappings) {
    const target = targets[Number(mapping.targetIndex)];
    const sourceEntry = entries.find((entry) => entry.key === mapping.entryKey);
    if (!target || !sourceEntry || usedTargets.has(target)) continue;
    if (!sourceEntryMatchesTargetBinding(sourceEntry, target) || !compatibleTarget(sourceEntry, target.metadata)) continue;
    if (mapping.targetSignature && mapping.targetSignature !== targetSignature(target.metadata)) continue;
    const key = usageKey(sourceEntry.key, target.metadata);
    const usageIndex = usageCounts.get(key) ?? 0;
    const entry = adaptEntryForTarget(sourceEntry, target.metadata, usageIndex, entries);
    if (!entry) continue;
    if (target.structure) Object.assign(target.structure, { fieldId: entry.fieldId, sourceField: sourceEntry.key });
    merged.push({
      entry,
      sourceKey: sourceEntry.key,
      source: "ai",
      score: Math.round(Number(mapping.confidence) * 100),
      target
    });
    usedTargets.add(target);
    usageCounts.set(key, usageIndex + 1);
  }

  return finalizeRegionPlans(merged.sort((a, b) => Math.abs(a.target.top - b.target.top) > 4
    ? a.target.top - b.target.top
    : a.target.left - b.target.left));
}

globalThis.OfferFieldMatcher = Object.freeze({
  buildProfileEntries,
  formStructure,
  captureRecordHistory,
  matchEntriesForTitle,
  matchEntryForTitle,
  matchEntriesToTargets,
  mergeAiMappings,
  normalizeText,
  repeatableSectionTitles: REPEATABLE_SECTION_TITLES,
  sectionTitleMatches,
  valueMatches,
  scoreMatch,
  splitRegionValue,
  targetSignature,
  sourceEntryMatchesTargetBinding
});
})();
