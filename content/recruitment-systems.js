(() => {
if (globalThis.OfferRecruitmentSystems) return;

// 域名只选择适配策略；字段、记录和选项仍须由当前 DOM 确认。
const SYSTEMS = Object.freeze([
  { id: 'beisen', name: '北森', domains: ['zhiye.com', 'beisen.com'] },
  { id: 'zhaopin', name: '智联定制系统', domains: ['zhaopin.com', 'zhaopin.com.cn'] },
  { id: 'iguopin', name: '国聘网', domains: ['iguopin.com'] },
  { id: 'hotjob', name: '用友大易 Hotjob', domains: ['hotjob.cn'] },
  { id: '51job', name: '应届生 / 前程无忧 51job', domains: ['51job.com', 'yingjiesheng.com'] }
]);
const HEADING_SELECTOR = 'h1,h2,h3,h4,h5,h6,legend,[role="heading"],.section-title,.head-title,.ant-card-head-title,.el-card__header,.module-title,.resume-title';
const FIELD_SELECTOR = '.form-item--phoenix,.hc-form-field,.ant-form-item,.el-form-item,.arco-form-item,.semi-form-field,.form-item,.form-group';
const IGUOPIN_FIELD = '.resume-common-form-item';
const LABEL_SELECTOR = '.form-item__title,.form-item__label,.ant-form-item-label,.el-form-item__label,.arco-form-item-label,.semi-form-field-label,.form-label';
const CONTROL_SELECTOR = 'input:not([type="hidden"]),textarea,select,[role="combobox"],[contenteditable="true"]';
const clean = value => String(value || '').normalize('NFKC').replace(/[\s*＊:：]/g, '').replace(/\(必填\)|必填$/g, '');
const text = node => String(node?.textContent || '').replace(/\s+/g, ' ').trim();
function hostSystem(value) {
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    return SYSTEMS.find(system => system.domains.some(domain => url.hostname === domain || url.hostname.endsWith('.' + domain))) || null;
  } catch { return null; }
}
function detect(element) {
  const doc = element?.ownerDocument || (typeof document === 'object' ? document : null);
  // 同源 iframe 按自己的文档识别，不借用父页面品牌。
  const direct = hostSystem(doc?.location?.href || (typeof location === 'object' ? location.href : ''));
  if (direct) return direct;
  if (element?.closest?.('.ux-standard-form')?.querySelector?.('.form-item--phoenix')) return SYSTEMS[0];
  return null;
}

// 国聘个人中心的标题和表单为兄弟节点。限定在简历正文中，不能使用右栏导航、
// 已有记录的管理按钮或整页的「新增简历」作为入口。
const GUOPIN_SECTIONS = new Map([
  ['基本信息', 'basicInfo'], ['求职意向', 'jobExpectation'], ['教育经历', 'education'],
  ['工作/实习经历', 'internship'], ['项目经历', 'project'], ['语言能力', 'englishAbility'],
  ['家庭成员', 'familyMember'], ['荣誉奖励', 'award'], ['自我评价', 'selfIntroduction']
]);
function guopinRoot() {
  if (hostSystem(location.href)?.id !== 'iguopin') return null;
  const root = document.querySelector('.resume-left-content');
  return root?.querySelector('.section-title-content') ? root : null;
}
function guopinSection(node) {
  const block = node.closest('.base,.item-section');
  if (!block?.closest('.resume-left-content')) return null;
  const headers = Array.from(block.querySelectorAll('.section-title-content'))
    .filter(header => header.closest('.base,.item-section') === block);
  if (headers.length !== 1) return null;
  const header = headers[0];
  const heading = header.querySelector('.title-info')?.querySelector('h2');
  const title = text(heading).replace(/\s+/g, '').replace(/／/g, '/');
  return { block, header, heading, title, sectionId: GUOPIN_SECTIONS.get(title) };
}
function guopinPoints(root, visible, disabled) {
  const points = [];
  let hasAward = false;
  for (const header of root.querySelectorAll('.section-title-content')) {
    const info = guopinSection(header);
    if (info?.sectionId === 'award') hasAward = true;
    if (!info?.sectionId || !visible(info.heading)) continue;
    const buttons = Array.from(header.querySelector('.title-right')?.querySelectorAll('button') || [])
      .filter(button => visible(button) && !disabled(button) && button.type !== 'submit'
        && /^(编辑|添加)$/.test(text(button).replace(/\s+/g, '')));
    if (buttons.length !== 1) continue;
    const rows = Array.from(info.block.querySelectorAll('.item-section-manager')).filter(visible);
    const control = buttons[0];
    const action = text(control).replace(/\s+/g, '');
    if (action !== (['basicInfo', 'selfIntroduction'].includes(info.sectionId) ? '编辑' : '添加')) continue;
    points.push({ ...info, rows, control, action });
  }
  // 未建首条奖励时正文没有该分区，国聘只在「自定义添加」目录提供加号。
  // 普通「简历目录」中的同名链接只会滚动，不能当作添加按钮。
  if (!hasAward) {
    for (const menu of document.querySelectorAll('.self-section-menu')) {
      if (!visible(menu) || text(menu.querySelector('h2')) !== '自定义添加') continue;
      for (const item of menu.querySelector('.menu-list')?.querySelectorAll('li') || []) {
        const label = item.querySelector('p');
        if (text(label) !== '荣誉奖励' || !visible(item) || !visible(label) || disabled(item) || disabled(label)
          || !item.querySelector('[aria-label="plus-circle"]')) continue;
        points.push({ block: menu, heading: label, title: '荣誉奖励', sectionId: 'award',
          control: label, rows: [], action: '添加', custom: true });
      }
    }
  }
  return points.filter(p => points.filter(other => other.sectionId === p.sectionId).length === 1);
}

// 只认国聘当前分区里的明确问题。没有等价资料的薪资、学位、隐私开关等不由相似词推断。
const GUOPIN_FIELDS = {
  basicInfo: { 姓名: 'name', 性别: 'gender', 出生日期: 'birthday', 手机号: 'phone', 邮箱: 'email',
    现居住地: 'currentCity', 户口所在地: 'homeCity', 籍贯: 'nativePlace', 生源地: 'collegeEntrancePlace',
    民族: 'ethnicity', 政治面貌: 'politicalStatus', 婚姻状况: 'maritalStatus',
    紧急联系人姓名: 'emergencyContact', 紧急联系人电话: 'emergencyPhone', 身高: 'height', 体重: 'weight',
    兴趣爱好: 'hobbies', 通信地址: 'mailingAddress', 招聘信息获取来源: 'recruitmentSource' },
  jobExpectation: { 期望职位: 'expectedPosition', 工作地区: 'expectedCity', 期望行业: 'expectedIndustry' },
  education: { 学历: 'educationLevel', 学校名称: 'schoolName', 专业名称: 'major', 专业分类: 'majorCategory',
    专业排名: 'ranking', 统招: 'educationForm', 全日制: 'educationForm' },
  internship: { 单位名称: 'companyName', 职位名称: 'position', 工作内容: 'details', 部门: 'department',
    工作地区: 'workLocation', 所属行业: 'industry' },
  project: { 项目名称: 'projectName', 项目角色: 'role', 项目介绍: 'details', 项目职责: 'responsibilities', 项目成果: 'achievements' },
  familyMember: { 姓名: 'name', 关系: 'relationship', 出生日期: 'birthday', 政治面貌: 'politicalStatus',
    '工作单位/就读院校': 'employer', 职务: 'position' },
  award: { 奖励名称: 'name', 获得时间: 'date', 奖励级别: 'level', 获奖等级: 'grade', 颁发机构: 'awardingUnit', 描述: 'description' },
  englishAbility: { 读写能力: 'readingWriting', 听说能力: 'speakingListening' },
  selfIntroduction: { 自我评价: 'content' }
};
function guopinSupports(entry) {
  if (entry.fieldId === 'dateRange') return ['education', 'internship', 'project'].includes(entry.sectionId);
  // 教育形式可能来自默认值，不能仅凭此项创建一条教育经历。
  return entry.fieldId !== 'educationForm' && Object.values(GUOPIN_FIELDS[entry.sectionId] || {}).includes(entry.fieldId);
}
function guopinAwardChoice(key, value) {
  if (key === 'award.level') {
    if (value === '省级') return '省部级';
    if (value === '校级') return '学校级';
  }
  if (key === 'award.grade') {
    const grade = String(value).trim();
    const ranked = grade.match(/^([特一二三]等)(?:奖(?:学金)?)?$/);
    if (ranked) return ranked[1] + '奖';
    // 金银铜奖不能推断为一二三等奖。只给单一明确的奖牌称谓匹配「其他」。
    if (/^[^、，,。；;\n/]*[金银铜][奖牌]$/.test(grade) && !/[特一二三四五]等|第.{1,4}名/.test(grade)
      && grade.match(/[金银铜][奖牌]/g)?.length === 1) return '其他';
  }
  return value;
}
function guopinStandardGrades(labels) {
  const grades = ['特等奖', '一等奖', '二等奖', '三等奖', '其他'];
  return labels.length === grades.length && grades.every(grade => labels.includes(grade));
}
// 国聘的生源地弹层使用完整的高考问题。只接受当前问题对应的标题，不凭弹层外观判断归属。
function guopinCascadeMatches(modal, field) {
  const title = clean(text(modal.querySelector('.ant-modal-title'))).replace(/^(?:请选择)+/, '');
  return Boolean(title && field?.label && (title === field.label
    || field.key === 'basicInfo.collegeEntrancePlace' && title === '高考时所在地区'));
}
function guopinField(element, metadata) {
  const editor = element.closest('.edit-section');
  if (!editor?.closest('.resume-left-content')) return null;
  const sectionId = guopinSection(editor)?.sectionId;
  const field = element.closest('.resume-common-form-item') || element.closest('.ant-form-item');
  const label = clean(text(field?.querySelector('.ant-form-item-label')) || metadata.label || metadata.ariaLabel)
    .replace(/^学校名称\(此处仅填写完整学校名称,方便用人单位搜索\)$/, '学校名称');
  const picker = element.closest('.ant-picker');
  const side = clean(element.getAttribute('placeholder'));
  const period = picker && ['education', 'internship', 'project'].includes(sectionId)
    && ['就读年月', '起止时间', '在职时间'].includes(label)
    && ['开始时间', '结束时间'].includes(side);
  const key = period ? 'dateRange.' + (side === '开始时间' ? 'startDate' : 'endDate')
    : GUOPIN_FIELDS[sectionId]?.[label];
  return { label: period ? side : label, key: typeof key === 'string' ? sectionId + '.' + key : '', sectionId };
}
const guopin = Object.freeze({ root: guopinRoot, section: guopinSection, points: guopinPoints,
  field: guopinField, supports: guopinSupports, cascadeMatches: guopinCascadeMatches,
  awardChoice: guopinAwardChoice, standardGrades: guopinStandardGrades });

// 大易的标题、说明、已有记录和「添加新的…」都在同一个 form-cell 中。
// 只读标题本身。说明里可能提到其他经历，不能据此把全职工作归入实习。
const HOTJOB_SECTIONS = new Map([
  ['个人基本信息', 'basicInfo'], ['基本信息', 'basicInfo'], ['个人信息', 'basicInfo'],
  ['教育背景', 'education'], ['教育经历', 'education'], ['家庭成员', 'familyMember'],
  ['英语水平与技能爱好', 'englishAbility'], ['英语能力', 'englishAbility'],
  ['实习经历', 'internship'], ['项目经验', 'project'], ['项目经历', 'project'],
  ['志愿或其他活动', 'campusActivity'], ['校园活动', 'campusActivity'],
  ['奖励情况', 'award'], ['获奖经历', 'award'], ['专业资格证书', 'certificate'], ['证书信息', 'certificate']
]);
function hotjobSection(element) {
  const container = element.closest('.form-cell');
  if (!container?.closest('.resume-operation-wrap')) return null;
  const headers = Array.from(container.children).filter(node => node.matches('.tit-wrap'));
  if (headers.length !== 1) return null;
  const headings = Array.from(headers[0].children).filter(node => node.matches('.tit'));
  if (headings.length !== 1) return null;
  const heading = headings[0];
  const title = clean(text(heading));
  const sectionId = HOTJOB_SECTIONS.get(title) || '';
  const bachelorFirst = sectionId === 'education' && /从(?:大学)?本科开始填写/.test(clean(text(headers[0].querySelector('.tit-remark'))));
  return { container, heading, title, sectionId, bachelorFirst };
}

// 仅允许当前岗位的同一份新表单首次获得草稿编号。闭包随任务共享，
// 以免在控件内部首次看到编号后，下一项又允许切换到其他简历。
function hotjobDraftGuard(initial, visible) {
  if (hostSystem(initial)?.id !== 'hotjob') return null;
  const url = new URL(initial);
  if (!url.pathname.endsWith('/pb/resumeOperation.html') || !url.searchParams.get('pid')?.trim()) return null;
  const identity = route => {
    const parsed = new URL(route);
    const params = parsed.searchParams;
    if (new Set(params.keys()).size !== [...params].length) return null;
    params.delete('resumeId');
    params.sort();
    return parsed.href;
  };
  const form = () => {
    const roots = Array.from(document.querySelectorAll('.resume-operation-wrap')).filter(visible);
    if (roots.length !== 1) return null;
    const blocks = Array.from(roots[0].querySelectorAll('.form-cell')).filter(visible);
    return blocks.find(block => hotjobSection(block)?.sectionId === 'basicInfo') || blocks[0];
  };
  const original = form();
  const job = identity(initial);
  if (!original || !job) return null;
  let current = initial;
  let id = url.searchParams.get('resumeId');
  return route => {
    if (current === route) return true;
    if (!original.isConnected || identity(route) !== job || form() !== original) return false;
    const next = new URL(route).searchParams.get('resumeId');
    if (next !== id && (id || !next?.trim() || /^(?:null|undefined|0)$/i.test(next))) return false;
    id = next;
    current = route;
    return true;
  };
}
const HOTJOB_PERIOD = { 开始时间: 'dateRange.startDate', 结束时间: 'dateRange.endDate',
  开始日期: 'dateRange.startDate', 结束日期: 'dateRange.endDate' };
const HOTJOB_FIELDS = {
  basicInfo: { 姓名: 'name', 性别: 'gender', 民族: 'ethnicity', 出生日期: 'birthday', 身份证号码: 'idNumber',
    身份证号: 'idNumber', 婚姻状况: 'maritalStatus', 政治面貌: 'politicalStatus', 目前所在地: 'currentCity',
    现居住地: 'currentCity', 籍贯: 'nativePlace', 高考生源地: 'collegeEntrancePlace', 户口所在地: 'homeCity',
    手机: 'phone', 手机号: 'phone', 手机号码: 'phone', 电子邮箱: 'email', 邮箱: 'email', 健康状况: 'healthStatus',
    紧急联系人: 'emergencyContact', 紧急联系号码: 'emergencyPhone', 紧急联系人电话: 'emergencyPhone',
    通信地址: 'mailingAddress', 通讯地址: 'mailingAddress', 邮编: 'postalCode', 招聘信息来源: 'recruitmentSource' },
  education: { ...HOTJOB_PERIOD, 就读学校: 'schoolName', 学校名称: 'schoolName', 城市: 'schoolCity', 学历: 'educationLevel',
    学院: 'collegeName', 专业名称: 'major', 专业: 'major', 学习形式: 'educationForm', 成绩排名: 'ranking', '绩点(4分制)': 'gpa' },
  englishAbility: { 英语考试类型: 'level', 英语考试成绩: 'score' },
  familyMember: { 姓名: 'name', 出生日期: 'birthday', 与您的关系: 'relationship', 与本人关系: 'relationship',
    工作单位: 'employer', 职务: 'position', 政治面貌: 'politicalStatus', 联系电话: 'phone' },
  internship: { ...HOTJOB_PERIOD, 公司名称: 'companyName', 实习单位: 'companyName', 单位名称: 'companyName',
    机构名称: 'companyName', 机构所在行业: 'industry', 承担主要的工作职责描述: 'details',
    部门: 'department', 所在部门: 'department', 职位: 'position', 职务: 'position', 实习岗位: 'position',
    工作地点: 'workLocation', 实习内容: 'details', 工作内容: 'details', 工作描述: 'details', 实习成果: 'achievements' },
  project: { ...HOTJOB_PERIOD, 项目名称: 'projectName', 项目角色: 'role', 担任角色: 'role', 项目描述: 'details',
    项目介绍: 'details', 项目职责: 'responsibilities', 承担主要的工作职责描述: 'responsibilities', 项目成果: 'achievements' },
  campusActivity: { ...HOTJOB_PERIOD, 活动名称: 'activityName', 担任职务: 'role', 活动内容: 'content', 活动描述: 'content' },
  award: { 奖励名称: 'name', 奖项名称: 'name', 获奖名称: 'name', 获奖时间: 'date', 获奖日期: 'date',
    奖励时间: 'date', 授予单位: 'awardingUnit', 奖项级别: 'level', 颁发单位: 'awardingUnit',
    奖励级别: 'level', 获奖等级: 'grade', 奖项描述: 'description' },
  certificate: { 证书名称: 'name', 获得时间: 'date', 获证时间: 'date', 证书描述: 'description' }
};
const HOTJOB_EDUCATION = {
  最高学历: 'educationLevel', 最高学历学习形式: 'educationForm', 最高学历毕业学校: 'schoolName',
  最高学历毕业学院: 'collegeName', 最高学历专业: 'major', 最高学历毕业时间: 'dateRange.endDate',
  本科毕业院校: 'schoolName', 本科毕业学院: 'collegeName', 本科专业: 'major', 本科毕业时间: 'dateRange.endDate'
};
const HOTJOB_MANUAL = new Map([
  ['国籍', '简历没有国籍字段，请自行选择。'],
  ['线下参加笔试地点', '请按本次安排自行选择笔试地点，插件不会沿用居住城市。'],
  ['出生地', '简历没有出生地字段，籍贯和出生地可能不同，请自行选择。'],
  ['户籍类型', '简历只区分农村和城镇，请按网页给出的户籍选项自行选择。'],
  ['户籍地址', '简历没有详细户籍地址，通信地址可能不同，请自行填写。'],
  ['最高学历毕业院校类别', '简历没有院校类别字段，请按最高学历对应的学校自行选择。']
]);
function hotjobManualReason(field) {
  return field?.sectionId === 'basicInfo' && !field.key ? HOTJOB_MANUAL.get(field.label) : undefined;
}

// 大易行业目录按企业配置。仅在本题没有原文选项时，才尝试已核对的合并类别。
function hotjobIndustryAlias(field, value) {
  if (field?.key !== 'internship.industry') return '';
  return value === '教育/培训' ? '教育/学术/科研/培训' : '';
}

// 第二栏常把专业类别和名称合并展示。只比较完整名称，重名须由同一条教育资料消歧。
function hotjobMajorOptions(options, value, subcategory) {
  const normalize = label => String(label || '').normalize('NFKC').replace(/\s+/g, '');
  const name = normalize(value);
  const group = normalize(subcategory);
  if (!name || name === '其他') return [];
  return options.filter(option => {
    const label = normalize(text(option));
    if (label === name) return true;
    const parts = label.split('-');
    return parts.length === 2 && parts[0] && parts[1] === name && (!group || parts[0] === group);
  });
}
function hotjobLabel(element) {
  const item = element.closest('.ant-form-item');
  const labels = Array.from(item?.querySelectorAll('.ant-form-item-label') || [])
    .filter(label => label.closest('.ant-form-item') === item);
  return labels.length === 1 ? clean(text(labels[0])).replace(/\?$/, '') : '';
}
function hotjobField(element) {
  const section = hotjobSection(element);
  const label = hotjobLabel(element);
  const sectionId = section?.sectionId || '';
  let source = sectionId;
  let field = HOTJOB_FIELDS[sectionId]?.[label];
  let summary = '';
  if (sectionId === 'basicInfo' && Object.hasOwn(HOTJOB_EDUCATION, label)) {
    source = 'education';
    field = HOTJOB_EDUCATION[label];
    summary = label.startsWith('本科') ? 'bachelor' : 'highest';
  }
  if (sectionId === 'englishAbility' && label === '特长爱好') {
    source = 'basicInfo';
    field = 'hobbies';
  }
  const wrap = element.closest('.cascader-plugins-wrap');
  let part;
  if (wrap) {
    const pair = Array.from(wrap.children).filter(child => child.matches('.ant-select'));
    part = pair.indexOf(element.closest('.ant-select'));
    if (pair.length !== 2 || part < 0) field = '';
    else if (field === 'major') field = part ? 'major' : 'majorCategory';
    else if (!['currentCity', 'nativePlace', 'collegeEntrancePlace', 'homeCity', 'schoolCity', 'workLocation'].includes(field)) field = '';
  }
  const school = field === 'schoolName' && /^请选择/.test(element.getAttribute('placeholder') || '');
  return { label, key: typeof field === 'string' && field ? source + '.' + field : '', sectionId,
    summary, part, school, bachelorFirst: !!section?.bachelorFirst };
}
// 仅在资料可唯一确定时复用教育记录。表头的概况题不占用下方教育经历的记录或字段。
function hotjobEducation(entries) {
  const levels = ['初中', '高中', '专科', '本科', '硕士', '博士'];
  const records = new Map();
  for (const entry of entries) {
    if (entry.sectionId !== 'education' || ['educationForm', 'failedCourseCount'].includes(entry.fieldId)) continue;
    const index = entry.key.split('.')[1];
    if (!records.has(index)) records.set(index, -1);
    if (entry.fieldId === 'educationLevel') records.set(index, levels.indexOf(entry.value));
  }
  const unique = rank => {
    const matching = [...records].filter(([, value]) => value === rank);
    return matching.length === 1 ? matching[0][0] : null;
  };
  const known = ![...records.values()].includes(-1);
  return { bachelor: known ? unique(3) : null, highest: known ? unique(Math.max(...records.values())) : null,
    eligible: new Set([...records].filter(([, rank]) => rank >= 3).map(([index]) => index)) };
}
function hotjobChoice(key, value) {
  const choices = {
    'education.educationForm': { 统招全日制: '全日制', 统招非全日制: '非全日制' },
    'basicInfo.maritalStatus': { 离异: '离婚' },
    'englishAbility.level': { 'CET-6（六级）': '大学英语六级（CET6）', 'CET-4（四级）': '大学英语四级（CET4）',
      'TEM-4（专四）': '全国高等学校英语专业四级（TEM4）', 专业四级: '全国高等学校英语专业四级（TEM4）',
      'TEM-8（专八）': '全国高等学校英语专业八级（TEM8）', 专业八级: '全国高等学校英语专业八级（TEM8）',
      'IELTS（雅思）': '雅思（IELTS）', 'TOEFL（托福）': '托福（TOEFL）' }
  };
  return Object.hasOwn(choices[key] || {}, value) ? choices[key][value] : value;
}
const hotjob = Object.freeze({ section: hotjobSection, field: hotjobField, label: hotjobLabel, draftGuard: hotjobDraftGuard,
  manualReason: hotjobManualReason, majorOptions: hotjobMajorOptions, industryAlias: hotjobIndustryAlias,
  education: hotjobEducation, choice: hotjobChoice });

function tableLabel(cell, system) {
  if (!cell) return null;
  const simple = node => node && !node.querySelector(CONTROL_SELECTOR)
    && text(node).length > 0 && text(node).length <= 40;
  const row = cell.parentElement;
  const cells = Array.from(row?.children || []);
  const index = cells.indexOf(cell);
  const left = cell.previousElementSibling || cells[index - 1];
  if (simple(left)) return left;
  if (system !== '51job' || index < 0) return null;
  // 无行内标题时，只接受同一张表中唯一、等宽且无合并单元格的列标题行。
  const table = cell.closest('table');
  if (!table || cells.some(node => node.colSpan > 1 || node.rowSpan > 1)) return null;
  const rows = Array.from(table.querySelectorAll('tr')).filter(node => node.closest('table') === table);
  const previous = rows.slice(0, rows.indexOf(row));
  if (previous.some(node => Array.from(node.children).some(item => item.rowSpan > 1))) return null;
  const headers = previous.filter(node => Array.from(node.children).some(item => item.tagName === 'TH'));
  if (headers.length !== 1) return null;
  const columns = Array.from(headers[0].children);
  return columns.length === cells.length && columns.every(node => node.tagName === 'TH'
    && !/^(row|rowgroup|colgroup)$/.test(node.getAttribute('scope')) && !(node.colSpan > 1) && simple(node))
    ? columns[index] : null;
}
function fieldContainer(element) {
  const system = detect(element);
  if (!system) return null;
  if (system.id === 'iguopin') {
    const outer = element.closest(IGUOPIN_FIELD);
    // 同一外壳下可能并列两个 Ant 字段，仅在外壳对应单个问题时读取外层标题。
    if (outer && outer.querySelectorAll(FIELD_SELECTOR).length <= 1) return outer;
  }
  const cell = element.closest?.('td');
  const tableField = cell && tableLabel(cell, system.id) ? cell : null;
  const field = element.closest?.(FIELD_SELECTOR);
  return system.id === '51job' ? tableField || field : field || tableField;
}
function labelNode(element, container) {
  if (!detect(element) || !container) return null;
  const common = container.matches(IGUOPIN_FIELD);
  const labels = Array.from(container.querySelectorAll?.(common ? LABEL_SELECTOR + ',label' : LABEL_SELECTOR) || [])
    .filter(node => node.closest?.(common ? IGUOPIN_FIELD : FIELD_SELECTOR) === container && !node.querySelector?.(CONTROL_SELECTOR));
  if (labels.length === 1) return labels[0];
  if (container.matches?.('td')) return tableLabel(container, detect(element).id);
  return null;
}
function sectionInfo(element, knownTitle) {
  if (!detect(element)) return null;
  if (detect(element).id === 'hotjob') return hotjobSection(element);
  if (detect(element).id === 'iguopin' && element.closest('.edit-section')) {
    const info = guopinSection(element);
    if (info?.heading) return { container: info.block, heading: info.heading, title: knownTitle(info.title) || info.title };
  }
  // 新版北森把标题放在 ux-standard-form 外，每条经历单独包一层表单。
  // 从整张表单出发，避免日期/选择器内部包装层耗尽深度；只读带北森模块标记的前置兄弟标题。
  if (detect(element)?.id === 'beisen' && element.closest?.('.ux-standard-form')) {
    for (let branch = element.closest('.ux-standard-form'), depth = 0; branch?.parentElement && depth < 12; branch = branch.parentElement, depth++) {
      const parent = branch.parentElement;
      if (parent.matches?.('body,html,nav,[role="navigation"]')) break;
      const siblings = Array.from(parent.children || []);
      const before = siblings.slice(0, siblings.indexOf(branch));
      const titles = before.filter(node => /_Recruitment_/.test(node.id || '') && !node.querySelector?.(CONTROL_SELECTOR)
        && !node.querySelector?.('.ux-standard-form') && !node.matches?.('nav,[role="navigation"]'))
        .map(node => text(node)).filter(value => value && value.length <= 40);
      if (titles.length === 1) {
        return { container: parent, title: knownTitle(titles[0]) || titles[0] };
      }
    }
  }
  for (let container = element.parentElement, depth = 0; container && depth < 12; container = container.parentElement, depth++) {
    // 定制问卷的多个模块可能平铺在同一表单。未知模块也必须截断前一个分区。
    const siblings = Array.from(container.children || []);
    const headers = siblings.filter(node => node.matches('.module-title,.section-title,.resume-title,[role="heading"]')
      && text(node) && !node.querySelector(CONTROL_SELECTOR));
    if (headers.length > 1) {
      const heading = headers.filter(node => Boolean(node.compareDocumentPosition(element) & 4)).at(-1);
      if (heading) return { container, heading, title: knownTitle(text(heading)) || text(heading) };
    }
    // 只接受当前祖先自己的标题，排除嵌套模块及导航中的标题。
    const headings = Array.from(container.querySelectorAll?.(HEADING_SELECTOR) || []).filter(heading => {
      if (heading.closest?.('nav,[role="navigation"]')) return false;
      let parent = heading.parentElement;
      for (let i = 0; parent && parent !== container && i < 2; i++) parent = parent.parentElement;
      return parent === container && !heading.contains?.(element) && Boolean(heading.compareDocumentPosition?.(element) & 4);
    });
    const titles = [...new Set(headings.map(heading => knownTitle(text(heading))).filter(Boolean))];
    if (titles.length === 1) {
      const record = element.closest?.('.form');
      const group = record?.parentElement;
      if (group?.matches?.('.ux-standard-form')) {
        const groupTitles = [...new Set(Array.from(group.querySelectorAll(HEADING_SELECTOR)).map(heading => knownTitle(text(heading))).filter(Boolean))];
        if (groupTitles.length === 1 && groupTitles[0] === titles[0]) return { container: group, title: titles[0] };
      }
      return { container, title: titles[0] };
    }
    if (titles.length > 1) return null;
  }
  return null;
}
function recordContainer(element, knownTitle, section = sectionInfo(element, knownTitle)) {
  if (!section) return null;
  if (detect(element).id === 'hotjob') {
    const record = element.closest('.form-cell-inner');
    return record?.closest('.form-cell') === section.container ? record : null;
  }
  const fieldSelector = detect(element).id === 'iguopin' ? FIELD_SELECTOR + ',' + IGUOPIN_FIELD : FIELD_SELECTOR;
  for (let node = element.parentElement; node && node !== section.container; node = node.parentElement) {
    if (!node.matches?.('.ant-card,.el-card,fieldset,[data-record-id],.edit-section')) continue;
    const fields = Array.from(node.querySelectorAll?.(fieldSelector) || []);
    // 国聘常见的外层问题与内部 Ant 表单项只计一次。
    if (fields.filter(field => !field.querySelector(fieldSelector)).length < 2) continue;
    if (Array.from(node.querySelectorAll?.(HEADING_SELECTOR) || []).some(heading => knownTitle(text(heading)))) continue;
    return node;
  }
  return null;
}
const ALIASES = Object.freeze({
  basicInfo: {
    name: ['应聘者姓名', '应聘人姓名'], phone: ['本人手机号码', '联系手机', '移动手机'],
    email: ['电子邮件', '电子邮件地址', '常用邮箱'], idNumber: ['身份证号', '居民身份证号码'],
    acceptJobTransfer: ['是否服从分配'],
    mailingAddress: ['通讯住址'], postalCode: ['联系邮编'], birthday: ['出生年月日']
  },
  education: { schoolName: ['毕业学校', '就读学校', '就读院校'], major: ['就读专业'],
    collegeName: ['所在院系'], educationLevel: ['所获学历'], majorSubcategory: ['专业类别'], educationForm: ['学习形式'],
    startDate: ['就读开始时间', '入校时间'], endDate: ['就读结束时间', '离校时间'] },
  internship: { companyName: ['所在公司', '所在单位'], position: ['工作职位', '实习岗位'],
    details: ['工作职责', '工作描述', '实习职责'], startDate: ['入职时间', '入职日期'], endDate: ['离职时间', '离职日期'] },
  project: { role: ['担任角色或职务'], details: ['项目内容'], startDate: ['项目开始时间'], endDate: ['项目结束时间'] },
  familyMember: { name: ['亲属姓名'], relationship: ['与应聘人关系'], employer: ['任职单位'] },
  certificate: { name: ['所获证书'], date: ['证书取得时间'] }
});
function unsupportedField(element, label, sectionId, sectionContext) {
  const doc = element?.ownerDocument || (typeof document === 'object' ? document : null);
  let host = '';
  try { host = new URL(doc?.location?.href || (typeof location === 'object' ? location.href : '')).hostname; } catch {}
  // 该租户的独立字段/汇总问题在现有资料模型中没有一一对应值，不能借用相近字段或猜最高教育记录。
  const labels = sectionId === 'basicInfo' ? ['毕业时间', '最高的学历', '意向单位']
    : sectionId === 'education' ? ['学位']
    : clean(sectionContext) === '其他信息' ? ['获得荣誉', '学术专著', '专利成果', '特殊技能'] : [];
  return host === 'bjsubway.zhiye.com' && labels
    .some(value => clean(value) === clean(label));
}
function fieldKey(system, label, sectionId) {
  if (!SYSTEMS.some(item => item.id === system)) return '';
  const section = ALIASES[sectionId];
  const matches = Object.entries(section || {}).filter(([, aliases]) => aliases.some(alias => clean(alias) === clean(label)));
  if (matches.length !== 1) return '';
  const field = matches[0][0];
  return `${sectionId}.${['startDate', 'endDate'].includes(field) ? 'dateRange.' : ''}${field}`;
}
function excluded(element) {
  const href = element?.ownerDocument?.location?.href || (typeof location === 'object' ? location.href : '');
  if (/hotjob\.cn/i.test(href) && hostSystem(href)?.id === 'hotjob' && (!element.closest?.('.resume-operation-wrap')
    || !element.closest('.form-cell-inner') || !element.closest('.ant-form-item')
    || element.closest('.school-wrap,.ant-upload,.ant-modal,.ant-select-dropdown'))) return true;
  if (/\/(?:xyzlogin|login|register)(?:[/?#.\s]|$)/i.test(href) && hostSystem(href)?.id === '51job') return true;
  if (element.closest?.('nav,[role="navigation"],[role="search"],.job-search,.job-filter,.search-form,.login-form,.register-form')) return true;
  // 同题右侧的「无」是豁免开关，既不是资料目标，也不能当作已有记录的匹配依据。
  if (element.type === 'checkbox' && element.id?.endsWith('_none') && element.closest('.right-none-group')
    && detect(element)?.id === 'iguopin') return true;
  // 「至今」展示框和实际结束月份选择器重叠，不能将同一结束侧填两次。
  if (element.id?.startsWith('period_end_input-') && detect(element)?.id === 'iguopin'
    && element.closest('.edit-section')?.querySelector('.ant-picker')) return true;
  return /^(?:smscode|verifycode|verificationcode|captcha|otp)$/i.test(element.name || element.id || '')
    || /验证码|短信码|校验码/.test([element.getAttribute?.('placeholder'), element.getAttribute?.('aria-label')].filter(Boolean).join(' '));
}
globalThis.OfferRecruitmentSystems = Object.freeze({ SYSTEMS, HEADING_SELECTOR, detect, hostSystem, guopin, hotjob, fieldContainer, labelNode, sectionInfo, recordContainer, fieldKey, unsupportedField, excluded });
})();
