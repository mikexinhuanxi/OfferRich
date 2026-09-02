(() => {
if (globalThis.OfferFieldMatcher) return;

const FIELD_ALIASES = Object.freeze({
  "basicInfo.name": ["真实姓名", "中文姓名", "full name", "fullname", "name"],
  "basicInfo.fullNamePinyin": ["姓名拼音", "姓名全拼", "拼音姓名", "英文名", "英文姓名", "full name pinyin", "name pinyin", "pinyin name", "english name"],
  "basicInfo.gender": ["性别", "sex", "gender"],
  "basicInfo.maritalStatus": ["婚姻", "婚姻状态", "婚姻状况", "marital status", "marriage status"],
  "basicInfo.healthStatus": ["健康", "身体状况", "健康状态", "健康状况", "health status", "physical condition"],
  "basicInfo.birthday": ["出生日期", "出生年月", "date of birth", "birth date", "dob", "birthday"],
  "basicInfo.idType": ["证件类别", "证件类型", "证件号码类型", "有效证件类型", "identity type", "id type"],
  "basicInfo.idNumber": ["身份证号码", "身份证件号码", "有效证件号码", "证件号码", "证件号", "identity number", "id number", "idcard"],
  "basicInfo.phone": ["移动电话", "移动号码", "电话号码", "电话", "手机号码", "联系电话", "手机", "mobile", "phone", "telephone", "tel"],
  "basicInfo.email": ["电子邮箱", "邮箱地址", "email", "e-mail"],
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
  "education.educationForm": ["教育形式", "教育方式", "培养方式", "education form", "education type"],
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
  "internship.department": ["实习部门", "部门", "department"],
  "internship.position": ["实习职位", "岗位名称", "职位", "job title", "position"],
  "internship.details": ["实习内容", "工作内容", "岗位职责", "responsibilities", "job description"],
  "internship.achievements": ["实习业绩", "工作成果", "achievements"],
  "project.projectName": ["项目", "项目名称", "project name"],
  "project.role": ["项目角色", "担任角色", "担任职位/角色", "项目职位", "role"],
  "project.projectUrl": ["项目地址", "项目链接", "project url", "project link"],
  "project.details": ["项目描述", "项目简介", "project description"],
  "project.responsibilities": ["项目职责", "本人职责", "职责与业绩", "project responsibilities"],
  "project.achievements": ["项目成果", "项目业绩", "职责与业绩", "project achievements"],
  "familyMember.relationship": ["关系", "与本人关系", "relationship"],
  "familyMember.employer": ["单位", "工作单位", "employer"],
  "familyMember.location": ["所在地", "家庭所在地", "location"],
  "award.category": ["获奖类别", "奖项类别", "award category"],
  "award.name": ["获奖名称", "奖项名称", "奖励名称", "award name"],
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

function valueMatches(value, ...candidates) {
  const wanted = normalizeText(value);
  if (!wanted) return false;
  return candidates
    .map(normalizeText)
    .filter(Boolean)
    .some((candidate) => candidate === wanted || candidate.includes(wanted) || wanted.includes(candidate));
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
  return [...new Set(aliases.map(normalizeText).filter((item) => item.length >= 2))];
}

function buildProfileEntries(profile, schema) {
  const entries = [];
  let order = 0;
  for (const section of schema) {
    const raw = profile?.[section.id];
    const items = section.repeatable ? (Array.isArray(raw) ? raw : []) : [raw ?? {}];
    items.forEach((item, itemIndex) => {
      for (const field of section.fields) {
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
  if (!normalized) return 0;
  let score = 0;
  for (const alias of aliases) {
    if (normalized === alias) score = Math.max(score, exactScore);
    else if (normalized.includes(alias) || alias.includes(normalized)) {
      const isShortGenericAlias = alias.length <= 2 || (/^[a-z]+$/.test(alias) && alias.length <= 4);
      score = Math.max(score, isShortGenericAlias ? Math.min(containsScore, 45) : containsScore);
    }
  }
  return score;
}

function scoreMatch(entry, metadata) {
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
  score = Math.max(score, signalScore(metadata.label, entry.aliases, 125, 92));
  score = Math.max(score, signalScore(metadata.visualLabel, entry.aliases, 122, 90));
  score = Math.max(score, signalScore(metadata.ariaLabel, entry.aliases, 120, 88));
  score = Math.max(score, signalScore(metadata.placeholder, entry.aliases, 115, 84));
  score = Math.max(score, signalScore(metadata.name, entry.aliases, 78, 62));
  score = Math.max(score, signalScore(metadata.id, entry.aliases, 76, 60));
  score = Math.max(score, signalScore(metadata.autocomplete, entry.aliases, 95, 68));
  score = Math.max(score, signalScore(metadata.nearbyText, entry.aliases, 86, 62));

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
  education: ["教育经历"],
  internship: ["实习/工作经验", "实习经历", "工作经历"],
  project: ["项目经验", "项目经历"],
  campusPosition: ["在校职务"],
  campusActivity: ["学生实践经验", "校园活动"],
  familyMember: ["家庭成员"],
  award: ["获奖情况", "获奖经历"],
  certificate: ["技能证书", "证书信息"],
  paper: ["学术成果/发表论文", "论文期刊"],
  patent: ["知识产权", "专利成果"]
});

const REPEATABLE_ANCHOR_LABELS = Object.freeze({
  education: ["学历", "学历层次", "最高学历", "degree"],
  internship: ["单位名称", "实习单位", "公司", "company"],
  project: ["项目名称", "项目", "project name"],
  campusPosition: ["职务名称", "担任职务", "position"],
  campusActivity: ["活动名称", "实践名称", "项目/活动名称"],
  familyMember: ["姓名", "成员姓名", "name"],
  award: ["奖项类别", "获奖类别", "奖项名称", "获奖名称"],
  certificate: ["证书名称", "证书", "certificate name"],
  paper: ["发表时间", "发表日期", "论文名称", "论文题目"],
  patent: ["发表时间", "发表日期", "专利名称"]
});

const CROSS_SECTION_FIELD_ALIASES = Object.freeze({
  "campusPosition.activityName": ["活动名称", "实践名称", "项目/活动名称", "项目名称", "学校", "单位名称", "公司名称", "公司", "部门", "所在部门"],
  "campusPosition.positionName": ["职务名称", "担任职务", "职位名称", "岗位名称", "职位", "岗位"],
  "campusPosition.level": ["学生干部级别", "干部级别", "职务级别", "级别", "等级"],
  "campusPosition.description": ["职务描述", "详细内容", "工作内容", "岗位职责", "工作职责", "实习内容", "活动内容", "实践描述"],
  "internship.companyName": ["活动名称", "实践名称", "项目/活动名称", "所在组织", "学校"],
  "internship.position": ["职务名称", "担任职务", "学生干部职务"],
  "internship.details": ["职务描述", "活动内容", "实践描述", "工作内容"],
  "internship.achievements": ["职务描述", "活动内容", "实践描述", "工作内容"],
  "project.projectName": ["活动名称", "实践名称", "项目/活动名称", "所在组织"],
  "project.role": ["职务名称", "担任职务", "职位名称", "职位"],
  "project.details": ["活动内容", "实践描述", "详细内容", "工作内容"],
  "project.responsibilities": ["职务描述", "岗位职责", "工作内容", "活动内容"],
  "project.achievements": ["职务描述", "活动内容", "实践描述", "工作成果"],
  "campusActivity.activityName": ["单位名称", "公司名称", "实习单位", "所在组织", "学校"],
  "campusActivity.role": ["职务名称", "担任职务", "职位名称", "职位"],
  "campusActivity.content": ["职务描述", "详细内容", "工作内容", "岗位职责", "实习内容"],
  "campusPosition.dateRange": ["任职时间", "工作时间", "活动时间"],
  "campusActivity.dateRange": ["任职时间", "工作时间", "实习时间"],
  "award.name": ["项目名称", "活动名称", "实践名称"],
  "certificate.name": ["证书名称", "证书"],
  "paper.paperName": ["项目名称", "成果名称", "论文题目"],
  "patent.patentName": ["项目名称", "成果名称", "专利名称"]
});

function entryItemIndex(entry) {
  const itemIndex = Number(String(entry?.key || "").split(".")[1]);
  return Number.isInteger(itemIndex) && itemIndex >= 0 ? itemIndex : 0;
}

function crossSectionScore(entry, metadata) {
  const aliases = CROSS_SECTION_FIELD_ALIASES[`${entry.sectionId}.${entry.fieldId}`];
  if (!aliases?.length) return 0;
  const signals = [
    [metadata.label, 125, 92],
    [metadata.visualLabel, 122, 90],
    [metadata.ariaLabel, 120, 88],
    [metadata.placeholder, 115, 84],
    [metadata.name, 78, 62],
    [metadata.id, 76, 60],
    [metadata.autocomplete, 95, 68]
  ];
  return Math.max(...signals.map(([signal, exactScore, containsScore]) => signalScore(signal, aliases, exactScore, containsScore)), 0);
}

function scoreEntryForTarget(entry, target) {
  const normalScore = scoreMatch(entry, target.metadata);
  if (!target.repeatSectionId || entry.sectionId === target.repeatSectionId) return normalScore;
  return Math.max(normalScore, crossSectionScore(entry, target.metadata));
}

function sectionTargetMatches(entries, sectionId, target) {
  const sectionEntries = entries.filter((entry) => entry.sectionId === sectionId);
  const sectionTitles = REPEATABLE_SECTION_TITLES[sectionId] || (sectionEntries[0]?.sectionTitle ? [sectionEntries[0].sectionTitle] : []);
  const context = normalizeText([
    target.metadata?.sectionContext,
    target.metadata?.nearbyText
  ].filter(Boolean).join(" "));
  if (sectionTitles.some((title) => context.includes(normalizeText(title)))) return true;
  if (!sectionEntries.length) return false;

  const sectionScore = Math.max(...sectionEntries.map((entry) => scoreMatch(entry, target.metadata)));
  const otherScore = Math.max(
    0,
    ...entries
      .filter((entry) => entry.sectionId !== sectionId)
      .map((entry) => scoreMatch(entry, target.metadata))
  );
  return sectionScore >= 100 && sectionScore > otherScore + 10;
}

function targetMatchesAnchorLabel(target, label) {
  const meaning = normalizeText([
    target.metadata?.label,
    target.metadata?.visualLabel,
    target.metadata?.ariaLabel,
    target.metadata?.placeholder
  ].filter(Boolean).join(" "));
  const anchor = normalizeText(label);
  return Boolean(meaning && anchor && (meaning === anchor || meaning.includes(anchor) || anchor.includes(meaning)));
}

function hasUsefulCurrentValue(value) {
  const text = String(value ?? "").trim();
  return Boolean(text) && !/^(请选择|请输入|请填写|请先选择|选择|Select)/i.test(text);
}

const GENERIC_EVIDENCE_VALUES = new Set([
  "是", "否", "无", "没有", "0", "本科", "硕士", "博士", "专科",
  "统招全日制", "统招非全日制", "cet4", "cet6", "英语四级", "英语六级"
].map(normalizeText));

function isDistinctiveEvidenceValue(value) {
  const normalized = normalizeText(value);
  if (normalized.length < 2 || GENERIC_EVIDENCE_VALUES.has(normalized)) return false;
  return !/^\d+$/.test(normalized);
}

function evidenceValuesMatch(current, wanted) {
  const currentText = normalizeText(current);
  const wantedText = normalizeText(wanted);
  if (!currentText || !wantedText) return false;
  if (currentText === wantedText || currentText.includes(wantedText) || wantedText.includes(currentText)) return true;

  const currentDigits = currentText.replace(/\D/g, "");
  const wantedDigits = wantedText.replace(/\D/g, "");
  if (currentDigits.length >= 4 && wantedDigits.length >= 4) {
    if (currentDigits.includes(wantedDigits) || wantedDigits.includes(currentDigits)) return true;
    const currentYears = currentText.match(/\d{4}/g) || [];
    const wantedYears = wantedText.match(/\d{4}/g) || [];
    if (currentYears.some((year) => wantedYears.includes(year))) return true;
  }
  return false;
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

function repeatTargetGroups(entries, targets) {
  const groups = [];
  const assignedTargets = new Set();
  const orderedTargets = [...targets].sort((a, b) => Math.abs(a.top - b.top) > 4
    ? a.top - b.top
    : a.left - b.left);

  for (const [sectionId, anchorLabels] of Object.entries(REPEATABLE_ANCHOR_LABELS)) {
    const sectionTargets = orderedTargets.filter((target) =>
      !assignedTargets.has(target) && sectionTargetMatches(entries, sectionId, target)
    );
    if (!sectionTargets.length) continue;
    const anchorLabel = anchorLabels.find((label) => sectionTargets.some((target) => targetMatchesAnchorLabel(target, label)));
    if (!anchorLabel) continue;

    let groupIndex = 0;
    let sawAnchor = false;
    const sectionGroups = new Map();
    for (const target of sectionTargets) {
      const isAnchor = targetMatchesAnchorLabel(target, anchorLabel);
      if (isAnchor && sawAnchor) groupIndex += 1;
      target.repeatSectionId = sectionId;
      target.repeatGroupIndex = groupIndex;
      if (!sectionGroups.has(groupIndex)) sectionGroups.set(groupIndex, []);
      sectionGroups.get(groupIndex).push(target);
      assignedTargets.add(target);
      if (isAnchor) sawAnchor = true;
    }
    for (const [repeatGroupIndex, groupTargets] of sectionGroups) {
      groups.push({ sectionId, repeatGroupIndex, targets: groupTargets });
    }
  }
  return groups;
}

function recordEvidenceScore(groupTargets, record) {
  let score = 0;
  let hits = 0;
  let strongHits = 0;
  for (const target of groupTargets) {
    const currentValue = target.metadata?.currentValue;
    if (!hasUsefulCurrentValue(currentValue)) continue;
    const evidenceScore = currentEvidenceScore(target, record.entries);
    if (!evidenceScore) continue;
    score += evidenceScore;
    hits += 1;
    if (isDistinctiveEvidenceValue(currentValue)) strongHits += 1;
  }
  return { score, hits, strongHits };
}

function setRepeatTargetBinding(group, record) {
  group.targets.forEach((target) => {
    target.repeatSourceSectionId = record.sectionId;
    target.repeatItemIndex = record.itemIndex;
  });
}

function prepareRepeatTargetBindings(entries, targets) {
  for (const target of targets) {
    delete target.repeatSectionId;
    delete target.repeatGroupIndex;
    delete target.repeatSourceSectionId;
    delete target.repeatItemIndex;
  }

  const groups = repeatTargetGroups(entries, targets);
  const records = repeatableRecords(entries);
  if (!groups.length || !records.length) return;

  const assignedRecordsByPageSection = new Map();
  const candidates = groups.flatMap((group) => records.map((record) => {
    const evidence = recordEvidenceScore(group.targets, record);
    return {
      group,
      record,
      ...evidence,
      sameSection: record.sectionId === group.sectionId
    };
  }))
    .filter((candidate) => candidate.score > 0 && (
      candidate.sameSection || candidate.strongHits > 0 || candidate.hits >= 2
    ))
    .sort((a, b) => b.score - a.score
      || Number(b.sameSection) - Number(a.sameSection)
      || b.strongHits - a.strongHits
      || a.group.repeatGroupIndex - b.group.repeatGroupIndex
      || a.record.itemIndex - b.record.itemIndex);

  const assignedGroups = new Set();
  for (const candidate of candidates) {
    if (assignedGroups.has(candidate.group)) continue;
    const assignedRecords = assignedRecordsByPageSection.get(candidate.group.sectionId) || new Set();
    if (assignedRecords.has(candidate.record.key)) continue;
    setRepeatTargetBinding(candidate.group, candidate.record);
    assignedGroups.add(candidate.group);
    assignedRecords.add(candidate.record.key);
    assignedRecordsByPageSection.set(candidate.group.sectionId, assignedRecords);
  }

  for (const group of groups) {
    if (assignedGroups.has(group)) continue;
    const assignedRecords = assignedRecordsByPageSection.get(group.sectionId) || new Set();
    const fallback = records.find((record) =>
      record.sectionId === group.sectionId && !assignedRecords.has(record.key)
    );
    if (!fallback) continue;
    setRepeatTargetBinding(group, fallback);
    assignedGroups.add(group);
    assignedRecords.add(fallback.key);
    assignedRecordsByPageSection.set(group.sectionId, assignedRecords);
  }
}

function sourceEntryMatchesTargetBinding(sourceEntry, target) {
  if (target?.repeatSourceSectionId) {
    return sourceEntry.sectionId === target.repeatSourceSectionId
      && (target.repeatItemIndex === undefined || entryItemIndex(sourceEntry) === target.repeatItemIndex);
  }
  if (!target?.repeatSectionId || sourceEntry.sectionId !== target.repeatSectionId) return true;
  return target.repeatItemIndex === undefined || entryItemIndex(sourceEntry) === target.repeatItemIndex;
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
  const compact = String(value ?? "").replace(/[\s,，/]+/g, "").trim();
  if (!compact) return [];
  const parts = compact.match(/(?:北京市|天津市|上海市|重庆市|香港特别行政区|澳门特别行政区|[^省市区县州盟旗]+省|[^市区县州盟旗]+自治区|[^市区县州盟旗]+市|[^区县州盟旗]+(?:自治州|州|盟)|[^区县旗]+(?:自治县|区|县|旗))/g);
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

function graduateValue(value) {
  const normalized = normalizeText(value);
  if (!normalized) return "";
  return /应届|在校|无工作经验/.test(normalized) ? "是" : "否";
}

function adaptEntryForTarget(entry, metadata, usageIndex = 0) {
  const meaning = metadataMeaning(metadata);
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

function matchEntriesToTargets(entries, targets, minimumScore = 70) {
  prepareRepeatTargetBindings(entries, targets);
  const usageCounts = new Map();
  const matches = [];
  for (const target of targets) {
    let best;
    for (const sourceEntry of entries) {
      if (!sourceEntryMatchesTargetBinding(sourceEntry, target)) continue;
      const usageIndex = usageCounts.get(sourceEntry.key) ?? 0;
      const entry = adaptEntryForTarget(sourceEntry, target.metadata, usageIndex);
      if (!entry) continue;
      const score = scoreEntryForTarget(entry, target);
      if (score < minimumScore) continue;
      if (!best || score > best.score || (score === best.score && entry.order < best.entry.order)) {
        best = { entry, sourceEntry, score, target };
      }
    }
    if (best) {
      usageCounts.set(best.sourceEntry.key, (usageCounts.get(best.sourceEntry.key) ?? 0) + 1);
      matches.push({ entry: best.entry, sourceKey: best.sourceEntry.key, source: "rule", score: best.score, target: best.target });
    }
  }
  return finalizeRegionPlans(matches);
}

function mergeAiMappings(entries, targets, ruleMatches, aiMappings, minimumConfidence = 0.78) {
  prepareRepeatTargetBindings(entries, targets);
  const merged = [...ruleMatches];
  const usedTargets = new Set(ruleMatches.map((match) => match.target));
  const usageCounts = new Map();
  for (const match of ruleMatches) {
    const sourceKey = match.sourceKey || match.entry.key;
    usageCounts.set(sourceKey, (usageCounts.get(sourceKey) ?? 0) + 1);
  }

  const orderedMappings = [...(Array.isArray(aiMappings) ? aiMappings : [])]
    .filter((mapping) => Number(mapping.confidence) >= minimumConfidence)
    .sort((a, b) => Number(a.targetIndex) - Number(b.targetIndex));

  for (const mapping of orderedMappings) {
    const target = targets[Number(mapping.targetIndex)];
    const sourceEntry = entries.find((entry) => entry.key === mapping.entryKey);
    if (!target || !sourceEntry || usedTargets.has(target)) continue;
    if (!sourceEntryMatchesTargetBinding(sourceEntry, target)) continue;
    if (mapping.targetSignature && mapping.targetSignature !== targetSignature(target.metadata)) continue;
    const usageIndex = usageCounts.get(sourceEntry.key) ?? 0;
    const entry = adaptEntryForTarget(sourceEntry, target.metadata, usageIndex);
    if (!entry) continue;
    merged.push({
      entry,
      sourceKey: sourceEntry.key,
      source: "ai",
      score: Math.round(Number(mapping.confidence) * 100),
      target
    });
    usedTargets.add(target);
    usageCounts.set(sourceEntry.key, usageIndex + 1);
  }

  return finalizeRegionPlans(merged.sort((a, b) => Math.abs(a.target.top - b.target.top) > 4
    ? a.target.top - b.target.top
    : a.target.left - b.target.left));
}

globalThis.OfferFieldMatcher = Object.freeze({
  buildProfileEntries,
  matchEntriesForTitle,
  matchEntryForTitle,
  matchEntriesToTargets,
  mergeAiMappings,
  normalizeText,
  valueMatches,
  scoreMatch,
  splitRegionValue,
  targetSignature
});
})();
