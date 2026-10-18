import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

await import(`../resume-library.js?test=${Date.now()}`);
const {
  ACTIVE_PROFILE_KEY,
  DEFAULT_RESUME_NAME,
  MAX_RESUMES,
  RESUME_EXPORT_FORMAT,
  RESUME_EXPORT_VERSION,
  STORAGE_KEY,
  addResume,
  buildResumeExport,
  countFilledValues,
  createLibrary,
  duplicateResume,
  ensureLibrary,
  getActiveResume,
  getDefaultResume,
  importResume,
  normalizeLibrary,
  removeResume,
  renameResume,
  parseResumeExport,
  resumeExportFilename,
  selectResume,
  setDefaultResume,
  setResumeLock,
  updateResumeProfile
} = globalThis.OfferResumeLibrary;

const NOW = 1700000000000;

test("旧的单份简历会迁移为简历管理中的“我的简历”", () => {
  const legacy = { basicInfo: { name: "张三" }, education: [{ schoolName: "某大学" }] };
  const library = ensureLibrary(null, legacy, NOW);
  assert.equal(library.items.length, 1);
  assert.equal(library.items[0].name, DEFAULT_RESUME_NAME);
  assert.equal(library.items[0].profile, legacy);
  assert.equal(library.items[0].createdAt, NOW);
  assert.equal(library.items[0].updatedAt, NOW);
  assert.equal(library.activeResumeId, library.items[0].id);
  assert.equal(library.defaultResumeId, library.items[0].id);
  assert.equal(getDefaultResume(library).name, DEFAULT_RESUME_NAME);

  const again = ensureLibrary(library, legacy, NOW + 1000);
  assert.equal(again.items.length, 1);
  assert.equal(again.items[0].id, library.items[0].id);
  assert.equal(again.activeResumeId, library.activeResumeId);
});

test("没有历史资料时会自动创建一份空白简历", () => {
  const library = ensureLibrary(null, null, NOW);
  assert.equal(library.items.length, 1);
  assert.equal(library.items[0].name, DEFAULT_RESUME_NAME);
  assert.deepEqual(library.items[0].profile, {});
  assert.equal(library.items[0].locked, false);
  assert.equal(getActiveResume(library).id, library.activeResumeId);
  assert.equal(getDefaultResume(library).id, library.defaultResumeId);
});

test("简历清单会去重、修正失效的当前简历并限制名称长度", () => {
  const library = normalizeLibrary({
    activeResumeId: "not-exist",
    items: [
      { id: "a", name: "  校招版  ", profile: { basicInfo: { name: "张三" } } },
      { id: "a", name: "重复项" },
      { name: "x".repeat(80) }
    ]
  }, NOW);
  assert.equal(library.items.length, 2);
  assert.equal(library.items[0].name, "校招版");
  assert.notEqual(library.items[0].id, library.items[1].id);
  assert.equal(library.items[1].name.length, 40);

  const fixed = ensureLibrary(library, null, NOW);
  assert.equal(fixed.activeResumeId, fixed.items[0].id);
});

test("新建简历会追加空白简历且不改变当前使用的简历", () => {
  const profile = { basicInfo: { name: "张三" } };
  const library = createLibrary(profile, { now: NOW });
  const activeBefore = library.activeResumeId;
  const next = addResume(library, { name: "  产品经理版 ", profile: {}, now: NOW + 1000 });
  assert.equal(next.items.length, 2);
  assert.equal(next.activeResumeId, activeBefore);
  assert.equal(next.items[1].name, "产品经理版");
  assert.deepEqual(next.items[1].profile, {});
  assert.equal(next.items[1].createdAt, NOW + 1000);
  assert.equal(next.items[1].updatedAt, NOW + 1000);

  const auto = addResume(next, { profile: {}, now: NOW });
  assert.equal(auto.items[2].name, "简历 3");

  next.items[0].profile.basicInfo.name = "改过的名字";
  assert.equal(profile.basicInfo.name, "张三");
});

test("复制简历会深拷贝资料，副本与源简历互不影响", () => {
  const library = createLibrary({ education: [{ schoolName: "某大学" }] }, { now: NOW });
  const source = library.items[0];
  const copied = duplicateResume(library, source.id, { name: "校招副本", now: NOW + 500 });
  assert.equal(copied.items.length, 2);
  assert.equal(copied.activeResumeId, source.id);
  assert.equal(copied.items[1].name, "校招副本");
  assert.deepEqual(copied.items[1].profile, source.profile);
  assert.equal(copied.items[1].createdAt, NOW + 500);

  copied.items[1].profile.education[0].schoolName = "改过的学校";
  assert.equal(copied.items[0].profile.education[0].schoolName, "某大学");

  const auto = duplicateResume(copied, source.id, { now: NOW });
  assert.equal(auto.items[2].name, `${source.name} 副本`);
  const missing = duplicateResume(copied, "not-exist", { name: "无效", now: NOW });
  assert.equal(missing.items.length, 2);
});

test("重命名只修改名称并刷新更新时间", () => {
  const library = createLibrary({}, { name: "旧名字", now: NOW });
  const renamed = renameResume(library, library.activeResumeId, "  新名字  ", NOW + 900);
  assert.equal(renamed.items[0].name, "新名字");
  assert.equal(renamed.items[0].updatedAt, NOW + 900);
  assert.equal(renamed.items[0].createdAt, NOW);

  const untouched = renameResume(library, "not-exist", "无效名称", NOW + 900);
  assert.equal(untouched.items[0].name, "旧名字");
  assert.equal(untouched.items[0].updatedAt, NOW);
});

test("删除简历至少保留一份，删除当前简历后自动切换", () => {
  let library = createLibrary({ basicInfo: { name: "A" } }, { name: "A 版", now: NOW });
  library = addResume(library, { name: "B 版", profile: { basicInfo: { name: "B" } }, now: NOW + 1 });
  const activeId = library.items[1].id;
  library = selectResume(library, activeId);
  assert.equal(getActiveResume(library).name, "B 版");

  const after = removeResume(library, activeId, NOW + 2);
  assert.equal(after.items.length, 1);
  assert.equal(after.activeResumeId, after.items[0].id);
  assert.equal(getActiveResume(after).name, "A 版");

  const last = removeResume(after, after.items[0].id, NOW + 3);
  assert.equal(last.items.length, 1);
  assert.equal(last.activeResumeId, after.activeResumeId);
});

test("切换当前简历只接受清单中存在的 id", () => {
  const library = addResume(createLibrary({}, { now: NOW }), { name: "第二份", now: NOW });
  const second = library.items[1].id;
  assert.equal(selectResume(library, second).activeResumeId, second);
  assert.equal(selectResume(library, "not-exist").activeResumeId, library.activeResumeId);
  assert.equal(selectResume(library, "").activeResumeId, library.activeResumeId);
});

test("保存资料只写入当前简历并刷新更新时间", () => {
  const library = addResume(createLibrary({}, { now: NOW }), { name: "第二份", now: NOW });
  const target = library.items[1].id;
  const updated = updateResumeProfile(library, target, { basicInfo: { name: "张三" } }, NOW + 10);
  assert.deepEqual(updated.items[1].profile, { basicInfo: { name: "张三" } });
  assert.deepEqual(updated.items[0].profile, {});
  assert.equal(updated.items[1].updatedAt, NOW + 10);
  assert.equal(updated.items[0].updatedAt, NOW);

  const ignored = updateResumeProfile(library, "not-exist", { basicInfo: {} }, NOW + 10);
  assert.equal(ignored.items.length, 2);
  assert.deepEqual(ignored.items[1].profile, {});
});

test("资料值统计忽略空字符串和布尔开关", () => {
  assert.equal(countFilledValues({}), 0);
  assert.equal(countFilledValues({ basicInfo: { name: "张三", phone: "", isFreshGraduate: true } }), 1);
  assert.equal(countFilledValues({
    education: [{ schoolName: "某大学", dateRange: { startDate: "2022-09", endDate: "", endDatePresent: true } }]
  }), 2);
  assert.equal(countFilledValues({ jobExpectation: { expectedSalary: 10000 } }), 1);
});

test("简历 JSON 导出包包含名称、版本和资料深拷贝", () => {
  const profile = { basicInfo: { name: "张三" }, education: [{ schoolName: "某大学" }] };
  const exported = buildResumeExport({ name: "校招版", profile, exportedAt: "2026-09-16T00:00:00.000Z" });
  assert.deepEqual(exported, {
    format: RESUME_EXPORT_FORMAT,
    version: RESUME_EXPORT_VERSION,
    name: "校招版",
    exportedAt: "2026-09-16T00:00:00.000Z",
    profile
  });
  exported.profile.basicInfo.name = "已修改导出副本";
  assert.equal(profile.basicInfo.name, "张三");
});

test("简历 JSON 导入只接受当前格式并过滤顶层未知字段", () => {
  const valid = parseResumeExport({
    format: RESUME_EXPORT_FORMAT,
    version: RESUME_EXPORT_VERSION,
    name: "  校招版  ",
    exportedAt: "2026-09-16T00:00:00.000Z",
    profile: { basicInfo: { name: "张三" } },
    secret: "ignore"
  });
  assert.equal(valid.ok, true);
  assert.deepEqual(valid.value, { name: "校招版", profile: { basicInfo: { name: "张三" } } });
  assert.equal(parseResumeExport({ ...valid.value, format: "other" }).ok, false);
  assert.equal(parseResumeExport({ ...valid.value, version: RESUME_EXPORT_VERSION + 1 }).ok, false);
  assert.equal(parseResumeExport({ ...valid.value, name: "   " }).ok, false);
  assert.equal(parseResumeExport({ ...valid.value, profile: [] }).ok, false);
});

test("简历 JSON 文件名会保留简历名称并替换危险字符", () => {
  assert.equal(resumeExportFilename("校招/前端:版", new Date(2026, 8, 16)), "OfferRich-校招-前端-版-2026-09-16.json");
});

test("导入简历新增并切换当前项，但不改变原简历和默认简历", () => {
  let library = createLibrary({ basicInfo: { name: "原简历" } }, { name: "原版", now: NOW });
  library = addResume(library, { name: "默认版", profile: { basicInfo: { name: "默认" } }, now: NOW + 1 });
  library = setDefaultResume(library, library.items[1].id);
  library = selectResume(library, library.items[0].id);
  const originalId = library.items[0].id;
  const defaultId = library.defaultResumeId;
  const result = importResume(library, { name: "导入版", profile: { basicInfo: { name: "导入资料" } }, now: NOW + 2 });
  assert.equal(result.error, "");
  assert.equal(result.library.activeResumeId, result.resume.id);
  assert.equal(result.library.defaultResumeId, defaultId);
  assert.equal(result.library.items.find((item) => item.id === originalId).profile.basicInfo.name, "原简历");
  assert.equal(result.resume.locked, false);
  assert.equal(result.resume.name, "导入版");
  assert.equal(result.library.items.length, 3);
});

test("重复名称、容量已满或空名称的导入不写入清单", () => {
  const base = createLibrary({}, { name: "已有", now: NOW });
  assert.match(importResume(base, { name: "已有", profile: {} }).error, /同名/);
  assert.match(importResume(base, { name: "   ", profile: {} }).error, /名称/);
  let full = base;
  for (let index = 1; index < MAX_RESUMES; index += 1) {
    full = addResume(full, { name: `已有 ${index + 1}`, now: NOW + index });
  }
  const result = importResume(full, { name: "溢出", profile: {} });
  assert.match(result.error, /最多/);
  assert.equal(result.library.items.length, MAX_RESUMES);
});

test("简历数量达到上限后不再新增或复制", () => {
  let library = createLibrary({}, { now: NOW });
  for (let index = 1; index < MAX_RESUMES; index += 1) {
    library = addResume(library, { name: `第 ${index + 1} 份`, now: NOW + index });
  }
  assert.equal(library.items.length, MAX_RESUMES);
  assert.equal(addResume(library, { name: "溢出", now: NOW }).items.length, MAX_RESUMES);
  assert.equal(duplicateResume(library, library.items[0].id, { name: "副本", now: NOW }).items.length, MAX_RESUMES);
});

test("旧清单缺少或多出默认简历时都会修正为有效值", () => {
  const library = normalizeLibrary({
    activeResumeId: "b",
    items: [{ id: "a", name: "A" }, { id: "b", name: "B" }]
  }, NOW);
  assert.equal(library.defaultResumeId, "");
  const ensured = ensureLibrary(library, null, NOW);
  assert.equal(ensured.defaultResumeId, "b");
  assert.equal(ensured.activeResumeId, "b");

  const broken = ensureLibrary({
    activeResumeId: "x",
    defaultResumeId: "y",
    items: [{ id: "a", name: "A" }, { id: "b", name: "B" }]
  }, null, NOW);
  assert.equal(broken.defaultResumeId, "a");
  assert.equal(broken.activeResumeId, "a");
});

test("设为默认只改网页填写使用的简历，不改变正在编辑的简历", () => {
  const library = addResume(createLibrary({ basicInfo: { name: "A" } }, { name: "A 版", now: NOW }), {
    name: "B 版",
    profile: { basicInfo: { name: "B" } },
    now: NOW
  });
  const aId = library.items[0].id;
  const bId = library.items[1].id;
  assert.equal(library.defaultResumeId, aId);

  const switched = setDefaultResume(library, bId, NOW + 5);
  assert.equal(switched.defaultResumeId, bId);
  assert.equal(switched.activeResumeId, aId);
  assert.equal(getDefaultResume(switched).name, "B 版");
  assert.equal(getActiveResume(switched).name, "A 版");

  const saved = updateResumeProfile(switched, aId, { basicInfo: { name: "A2" } }, NOW + 6);
  assert.equal(saved.defaultResumeId, bId);
  assert.equal(saved.activeResumeId, aId);
  assert.equal(setDefaultResume(library, "not-exist").defaultResumeId, aId);
});

test("删除默认简历后默认会切到剩余清单的第一份", () => {
  const library = addResume(createLibrary({ basicInfo: { name: "A" } }, { name: "A 版", now: NOW }), {
    name: "B 版",
    profile: {},
    now: NOW
  });
  const bId = library.items[1].id;
  const defaultB = setDefaultResume(library, bId);
  const after = removeResume(defaultB, bId, NOW + 1);
  assert.equal(after.items.length, 1);
  assert.equal(after.defaultResumeId, after.items[0].id);
  assert.equal(getDefaultResume(after).name, "A 版");

  const three = addResume(defaultB, { name: "C 版", profile: {}, now: NOW });
  const kept = removeResume(three, three.items[2].id, NOW + 2);
  assert.equal(kept.defaultResumeId, bId);
});

test("上锁的简历不能被改名、写资料或删除，解锁后恢复", () => {
  const library = addResume(createLibrary({ basicInfo: { name: "A" } }, { name: "A 版", now: NOW }), {
    name: "B 版",
    profile: {},
    now: NOW
  });
  const aId = library.items[0].id;
  const locked = setResumeLock(library, aId, true, NOW + 1);
  assert.equal(locked.items[0].locked, true);
  assert.equal(locked.items[0].updatedAt, NOW + 1);

  assert.equal(renameResume(locked, aId, "改不了", NOW + 2).items[0].name, "A 版");
  const blocked = updateResumeProfile(locked, aId, { basicInfo: { name: "改不了" } }, NOW + 2);
  assert.deepEqual(blocked.items[0].profile, library.items[0].profile);
  assert.equal(removeResume(locked, aId, NOW + 2).items.length, 2);
  assert.equal(setResumeLock(locked, "not-exist", true, NOW + 2).items[0].locked, true);

  // 上锁不影响它作为默认简历；复制出来的副本永远是未上锁的
  assert.equal(setDefaultResume(locked, aId, NOW + 3).defaultResumeId, aId);
  const copied = duplicateResume(locked, aId, { name: "副本", now: NOW + 4 });
  assert.equal(copied.items[2].locked, false);
  assert.equal(copied.items[2].profile.basicInfo.name, "A");

  const unlocked = setResumeLock(locked, aId, false, NOW + 5);
  assert.equal(unlocked.items[0].locked, false);
  assert.equal(renameResume(unlocked, aId, "现在可以改", NOW + 6).items[0].name, "现在可以改");
  assert.equal(removeResume(unlocked, aId, NOW + 7).items.length, 1);
});

test("简历管理使用独立存储键，并继续同步默认简历快照", async () => {
  const app = await readFile(new URL("../app.js", import.meta.url), "utf8");
  const librarySource = await readFile(new URL("../resume-library.js", import.meta.url), "utf8");
  const floatingUi = await readFile(new URL("../content/floating-ui.js", import.meta.url), "utf8");
  const popup = await readFile(new URL("../popup/popup.js", import.meta.url), "utf8");
  assert.equal(STORAGE_KEY, "offerResumeProfiles");
  assert.equal(ACTIVE_PROFILE_KEY, "offerResumeProfile");
  assert.match(librarySource, /offerResumeProfiles/);
  assert.match(librarySource, /offerResumeProfile/);
  assert.match(app, /OfferResumeLibrary/);
  assert.match(app, /writeActiveProfileSnapshot/);
  assert.match(app, /offerResumeAttachment/);
  // 内容脚本和弹窗只读“当前使用简历”的快照键，多简历不改动注入链路
  assert.match(floatingUi, /offerResumeProfile/);
  assert.match(popup, /offerResumeProfile/);
  assert.doesNotMatch(floatingUi, /offerResumeProfiles/);
  assert.doesNotMatch(popup, /offerResumeProfiles/);
});

test("编辑简历页提供简历管理卡片、新建入口和命名弹窗", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const app = await readFile(new URL("../app.js", import.meta.url), "utf8");
  const styles = await readFile(new URL("../styles.css", import.meta.url), "utf8");
  const readme = await readFile(new URL("../README.md", import.meta.url), "utf8");
  const architecture = await readFile(new URL("../docs/ai-memory/ARCHITECTURE.md", import.meta.url), "utf8");
  const behavior = await readFile(new URL("../docs/ai-memory/BEHAVIOR.md", import.meta.url), "utf8");
  assert.match(html, /id="resume-library"/);
  assert.match(html, /id="resume-library-list"/);
  assert.match(html, /id="resume-library-message"/);
  assert.match(html, /id="resume-create"/);
  assert.match(html, /id="resume-export"/);
  assert.match(html, /id="resume-import"/);
  assert.match(html, /id="resume-import-input"/);
  assert.match(html, /accept="\.json,application\/json"/);
  assert.match(html, /新建简历/);
  assert.match(html, /id="resume-modal"/);
  assert.match(html, /id="resume-name-form"/);
  assert.match(html, /id="resume-name-input"/);
  assert.ok(html.indexOf("./resume-library.js") > 0);
  assert.ok(html.indexOf("./resume-library.js") < html.indexOf("./app.js"));

  assert.match(app, /data-resume-action="default"/);
  assert.match(app, /data-resume-action="edit"/);
  assert.match(app, /data-resume-action="rename"/);
  assert.match(app, /data-resume-action="duplicate"/);
  assert.match(app, /data-resume-action="lock"/);
  assert.match(app, /data-resume-action="delete"/);
  assert.match(app, /ensureLibrary\(storedLibrary, storedProfile\)/);
  assert.match(app, /addResume\(resumeLibrary/);
  assert.match(app, /isFieldVisibleInItem\(section, field, item\)/);
  assert.match(app, /sortRepeatableItems\(section, rawItems\)/);
  assert.match(app, /sortProfileRepeatableSections\(state\)/);
  assert.match(app, /renameResume\(resumeLibrary/);
  assert.match(app, /duplicateResume\(resumeLibrary/);
  assert.match(app, /removeStoredResume\(resumeLibrary/);
  assert.match(app, /selectResume\(resumeLibrary/);
  assert.match(app, /setDefaultResume\(resumeLibrary/);
  assert.match(app, /setResumeLock\(resumeLibrary/);
  assert.match(app, /renderResumeLibrary\(\)/);
  assert.match(app, /async function exportActiveResume\(\)/);
  assert.match(app, /async function handleResumeImportChange\(\)/);
  assert.match(app, /buildResumeExport\(/);
  assert.match(app, /parseResumeExport\(/);
  assert.match(app, /importResume\(/);
  assert.match(app, /mergeStoredState\(parsed\.value\.profile\)/);
  assert.match(app, /resumeImportInput\?\.addEventListener\("change"/);
  assert.match(app, /offerResumeProfile/);
  assert.doesNotMatch(app, /offerResumeProfiles.*content/);
  assert.match(styles, /\.resume-library-actions/);
  assert.match(readme, /导入 JSON/);
  assert.match(readme, /导出当前/);
  assert.match(architecture, /offerrich-resume/);
  assert.match(behavior, /导入为新增/);
});

test("锁定状态在顶栏有动态提醒，而不是只显示静态文案", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const app = await readFile(new URL("../app.js", import.meta.url), "utf8");
  const styles = await readFile(new URL("../styles.css", import.meta.url), "utf8");
  assert.match(html, /id="lock-alert"/);
  assert.match(html, /id="lock-alert-text"/);
  assert.match(html, /class="lock-alert-dot"/);
  assert.match(html, /class="lock-alert-icon"/);
  assert.match(html, /aria-live="polite"/);
  assert.ok(html.indexOf("id=\"lock-alert\"") < html.indexOf("id=\"save-status\""));

  assert.match(app, /syncLockAlert/);
  assert.match(app, /lockAlertSignature/);
  assert.match(app, /lockAlert\.classList\.add\("is-flash"\)/);
  assert.match(app, /lockAlert\?\.addEventListener\("click"/);
  // 锁定后不再声称“修改会自动保存”，锁定信息交给顶栏提醒
  assert.match(app, /saveStatus\.textContent = locked \? "资料只读" : "修改会自动保存"/);
  assert.match(app, /body\.classList\.toggle\("resume-view-active"/);

  assert.match(styles, /@keyframes lock-dot-pulse/);
  assert.match(styles, /@keyframes lock-alert-breathe/);
  assert.match(styles, /@keyframes lock-alert-flash/);
  assert.match(styles, /@keyframes resume-card-highlight/);
  assert.match(styles, /body:not\(\.resume-view-active\) \.lock-alert/);
  assert.match(styles, /prefers-reduced-motion: reduce/);
});

test("锁定提示和右下角“一键返回顶部”按钮已接线", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const app = await readFile(new URL("../app.js", import.meta.url), "utf8");
  const styles = await readFile(new URL("../styles.css", import.meta.url), "utf8");
  assert.match(html, /id="form-locked-hint"/);
  assert.match(html, /id="back-to-top"/);
  assert.match(html, /一键返回顶部/);
  assert.match(app, /applyLockState/);
  assert.match(app, /form\.querySelectorAll\("input, select, textarea, button"\)/);
  assert.match(app, /saveButton\.disabled = locked/);
  assert.match(app, /syncBackToTop/);
  assert.match(app, /addEventListener\("scroll", syncBackToTop/);
  assert.match(app, /window\.scrollY > BACK_TO_TOP_THRESHOLD/);
  assert.match(app, /scrollTo\(\{ top: 0, behavior: "smooth" \}\)/);
  assert.match(styles, /\.back-to-top { position: fixed; right: 24px; bottom: 24px;/);
  assert.match(styles, /about-view-active \.back-to-top/);
  assert.match(styles, /\.resume-badge-locked/);
});

test("锁定简历上的编辑尝试会得到被明确拒绝的增强提醒", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const app = await readFile(new URL("../app.js", import.meta.url), "utf8");
  const styles = await readFile(new URL("../styles.css", import.meta.url), "utf8");

  // 结构：原来的单行静态文案升级为「图标 + 标题 + 说明 + 拒绝文案 + 解锁按钮」
  assert.match(html, /id="form-locked-title"/);
  assert.match(html, /id="form-locked-text"/);
  assert.match(html, /id="lock-denied-message"/);
  assert.match(html, /id="lock-hint-action"/);
  assert.match(html, /class="resume-locked-icon"/);
  assert.match(html, /class="resume-form-shell"/);
  assert.match(html, /id="resume-lock-catcher"/);
  assert.match(html, /aria-live="polite"/);

  // applyLockState 填充结构化提示，并切换蒙层与清空上一次的拒绝文案
  assert.match(app, /formLockedTitle\.textContent = `「\$\{name\}」已锁定，当前无法编辑`/);
  assert.match(app, /formLockedText\.textContent = /);
  assert.match(app, /lockCatcher\.hidden = !locked/);
  assert.match(app, /resetLockDenied\(\)/);

  // 点击蒙层触发强调反馈：抖动 + 拒绝文案 + 右上角变红闪烁
  assert.match(app, /lockCatcher\?\.addEventListener\("click", emphasizeLockDenied\)/);
  assert.match(app, /function emphasizeLockDenied\(\)/);
  assert.match(app, /formLockedHint\.classList\.add\("is-denied"\)/);
  assert.match(app, /const LOCK_DENIED_TEXT = "该简历已锁定，无法编辑/);
  assert.match(app, /lockDeniedMessage\.textContent = LOCK_DENIED_TEXT/);
  assert.match(app, /if \(!isActiveResumeLocked\(\)\) return;/);
  // 拒绝文案是临时的，避免长期占着界面
  assert.match(app, /lockDeniedTimer = setTimeout\(/);

  // 提示块里的按钮仍是「滚到简历管理并高亮」的显式导航入口
  assert.match(app, /function focusResumeLibrary\(\)/);
  assert.match(app, /lockHintAction\?\.addEventListener\("click", focusResumeLibrary\)/);

  // 样式：蒙层不拦截滚动、光标提示不可编辑，抖动动画且尊重减少动效偏好
  assert.match(styles, /\.resume-lock-catcher { position: absolute; inset: 0; z-index: 5; cursor: not-allowed;/);
  assert.match(styles, /@keyframes lock-hint-shake/);
  assert.match(styles, /\.resume-locked-hint\.is-denied/);
  assert.match(styles, /\.lock-denied-message:empty \{ display: none; \}/);
  assert.match(styles, /\.resume-locked-hint\.is-denied \{ animation: none !important; \}/);
});

test("尝试编辑不自动滚动，右上角提醒可直接点击解锁", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const app = await readFile(new URL("../app.js", import.meta.url), "utf8");
  const styles = await readFile(new URL("../styles.css", import.meta.url), "utf8");

  // 拒绝反馈不得带着用户滚动：emphasizeLockDenied 里不允许出现任何 scrollIntoView
  const deniedBody = app.slice(
    app.indexOf("function emphasizeLockDenied()"),
    app.indexOf("lockCatcher?.addEventListener")
  );
  assert.ok(deniedBody.length > 0);
  assert.doesNotMatch(deniedBody, /scrollIntoView/);
  assert.doesNotMatch(deniedBody, /scrollTo\(/);
  // 不滚动的前提下靠 sticky 顶栏上的提醒承担可见反馈，并说明那个按钮能解锁
  assert.match(app, /const LOCK_DENIED_ALERT_TEXT = "已锁定，无法编辑 · 点此解锁"/);
  assert.match(app, /lockAlert\.classList\.add\("is-denied"\)/);
  assert.match(styles, /\.topbar \{\s*position: sticky;/);

  // 顶栏提醒是一个常驻的双向锁定开关：点击直接切换锁定，而不是跳转
  assert.match(html, /class="lock-alert-action"/);
  assert.match(html, /title="点击上锁这份简历"/);
  assert.doesNotMatch(html, /id="lock-alert"[^>]*\shidden/);
  assert.match(app, /async function toggleActiveResumeLock\(\)/);
  assert.match(app, /await toggleResumeLock\(resume\.id\)/);
  assert.match(app, /const wasLocked = resume\.locked === true;/);
  assert.match(app, /lockAlert\?\.addEventListener\("click", \(\) => \{\s*void toggleActiveResumeLock\(\)\.catch\(reportResumeActionError\);\s*\}\)/);
  assert.match(app, /lockAlert\.classList\.toggle\("is-locked", locked\)/);
  // 文案与胶囊标签随锁定状态切换
  assert.match(app, /lockAlertText\.textContent = locked \? `已锁定「\$\{name\}」` : `未锁定「\$\{name\}」`/);
  assert.match(app, /lockAlertAction\.textContent = locked \? "解锁" : "上锁"/);
  assert.match(app, /lockAlert\.title = locked \? `点击解锁「\$\{name\}」` : `点击上锁「\$\{name\}」`/);
  assert.match(app, /const signature = `\$\{locked \? "locked" : "open"\}:\$\{name\}`/);
  assert.match(app, /lockAlertPrimed/);
  assert.doesNotMatch(app, /lockAlert\?\.addEventListener\("click", focusResumeLibrary\)/);

  // 解锁后顶栏短暂变绿确认，随后恢复
  assert.match(app, /function flashUnlockedAlert\(name\)/);
  assert.match(app, /lockAlertText\.textContent = `已解锁「\$\{name\}」`/);
  assert.match(app, /lockAlert\.classList\.add\("is-unlocked"\)/);
  assert.match(app, /lockUnlockNoticeTimer = setTimeout\(/);
  assert.match(styles, /\.lock-alert\.is-unlocked \{ color: #157f4c;/);
  assert.match(styles, /\.lock-alert\.is-denied \{ color: #b42318;/);
  assert.match(styles, /\.lock-alert\.is-locked \{ color: #8a6116;/);
  assert.match(styles, /@keyframes lock-alert-denied-flash/);
  assert.match(styles, /\.lock-alert\.is-unlocked \.lock-alert-action \{ display: none; \}/);
});

test("锁定提醒排在 tab 栏左侧、位于顶栏左列，不再留在右侧操作区", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const styles = await readFile(new URL("../styles.css", import.meta.url), "utf8");

  const leftStart = html.indexOf('class="topbar-left"');
  const alertStart = html.indexOf('id="lock-alert"');
  const tabsStart = html.indexOf('class="view-tabs"');
  const actionsStart = html.indexOf('class="topbar-actions"');
  assert.ok(leftStart > 0 && alertStart > 0 && tabsStart > 0 && actionsStart > 0);

  // 提醒放在左列（与标题同组），紧排在 tab 栏之前
  assert.ok(leftStart < alertStart, "提醒应当在 topbar-left 容器内部");
  assert.ok(alertStart < tabsStart, "提醒应当排在 tab 栏左侧");
  assert.ok(tabsStart < actionsStart, "tab 栏整体仍然排在右侧操作区之前");

  // 提醒已经不再留在 topbar-actions 里
  const headerEnd = html.indexOf("</header>");
  assert.ok(headerEnd > actionsStart);
  assert.ok(!html.slice(actionsStart, headerEnd).includes('id="lock-alert"'), "提醒不应再放在 topbar-actions 里");
  assert.ok(html.slice(actionsStart, headerEnd).includes('id="save-status"'));

  // 中列只放 tab 栏：提醒不参与中列宽度，右侧操作区不会再被挤到 tab 栏上
  assert.doesNotMatch(html, /topbar-center/);
  assert.match(styles, /\.topbar-left \{ --lock-alert-max-w: 232px; display: flex; align-items: center; gap: 16px; min-width: 0; \}/);
  assert.match(styles, /\.topbar-left > \.topbar-title \{ flex: 1 1 auto; min-width: 0; \}/);
  assert.match(styles, /\.view-tabs \{ justify-self: center; \}/);
  // 提醒可收缩：列变窄时省略号截断，而不是把标题或右侧操作区挤变形
  assert.match(styles, /\.lock-alert \{ display: inline-flex; flex: 0 1 auto; align-items: center; gap: 7px; max-width: var\(--lock-alert-max-w\); min-width: 0;/);
  // 窄屏才使用双行，Tab独占第二行，标题与操作同处首行。
  assert.match(styles, /\.view-tabs \{ grid-column: 1 \/ -1; grid-row: 2; justify-self: stretch; width: 100%; height: 38px; \}/);
  // 回归护栏：等宽占位会撑宽中列、把右侧操作区挤到 tab 栏上，不能再出现
  assert.doesNotMatch(styles, /topbar-center::after/);
});

test("提醒常驻不隐藏，且不再用等宽占位挤压右侧操作区", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const app = await readFile(new URL("../app.js", import.meta.url), "utf8");
  const styles = await readFile(new URL("../styles.css", import.meta.url), "utf8");

  // 提醒不再通过 hidden 隐藏
  assert.doesNotMatch(html, /id="lock-alert"[^>]*\shidden/);
  assert.doesNotMatch(app, /lockAlert\.hidden\s*=/);
  // 未锁定也要有可见状态，而不是消失
  assert.match(app, /未锁定「\$\{name\}」/);

  // 宽度只受 max-width 约束、可随列宽收缩，不再固定宽度
  assert.match(styles, /--lock-alert-max-w: 232px/);
  assert.match(styles, /max-width: var\(--lock-alert-max-w\)/);
  assert.match(styles, /flex: 0 1 auto/);

  // 中列独立预留宽度，两侧等宽：页面操作显隐不移动导航，固定高度不随内容变化。
  assert.match(styles, /grid-template-columns: minmax\(0, 1fr\) minmax\(0, min\(480px, 50vw\)\) minmax\(0, 1fr\);/);
  assert.match(styles, /height: var\(--app-header-height\);/);
  assert.match(styles, /\* \{ box-sizing: border-box; \}/);
  // 提醒只在简历视图出现
  assert.match(styles, /body:not\(\.resume-view-active\) \.lock-alert \{ display: none !important; \}/);
});
