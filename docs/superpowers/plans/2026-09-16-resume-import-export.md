# 编辑简历导入与导出 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在编辑简历页为当前正在编辑的简历提供本地 JSON 导出，并把合法 JSON 非覆盖式导入为一份新的未上锁简历。

**Architecture:** `resume-library.js` 扩展为可测试的 JSON 包络、校验、文件名安全化和导入清单纯函数；`app.js` 负责当前状态保存、schema 投影、文件读取和 Blob 下载；`index.html` 提供按钮与隐藏文件选择器，`styles.css` 仅调整简历管理操作区的响应式布局。导入永远新增并切换 active 简历，不改变 default 简历、默认快照、附件、AI 设置和投递记录。

**Tech Stack:** Chrome MV3 options page、原生 DOM/FileReader/Blob/URL API、现有 IIFE 全局模块、Node `node:test` 静态/纯函数回归。

---

## 文件边界

- Modify: `/Users/mike/Desktop/vibe_coding/offer/resume-library.js` — JSON 格式常量、导出包构造、导入校验、文件名安全化和非覆盖式导入纯函数。
- Modify: `/Users/mike/Desktop/vibe_coding/offer/app.js` — 当前简历导入/导出事件、保存时序、schema 投影、下载和页面提示。
- Modify: `/Users/mike/Desktop/vibe_coding/offer/index.html` — 简历管理卡片中的导入/导出按钮和隐藏 JSON 文件输入。
- Modify: `/Users/mike/Desktop/vibe_coding/offer/styles.css` — 简历管理操作区的桌面/窄屏排列。
- Modify: `/Users/mike/Desktop/vibe_coding/offer/test/resume-library.test.js` — 纯函数和页面静态回归。
- Modify: `/Users/mike/Desktop/vibe_coding/offer/README.md` — 更新本地 JSON 导入/导出功能说明。
- Modify: `/Users/mike/Desktop/vibe_coding/offer/docs/ai-memory/ARCHITECTURE.md`、`BEHAVIOR.md`、`CURRENT.md`、`CHANGELOG.md` — 同步当前数据流、用户行为、验证边界和中文变更记录；保留这些文件中已有的未提交内容，只增加本功能对应的最小段落。
- Do not modify: `content/*`、`popup/*`、附件存储、AI 配置、投递记录和 `offerResumeProfile` 的读取契约。

### Task 1: Add pure JSON envelope and import helper

**Files:**
- Modify: `/Users/mike/Desktop/vibe_coding/offer/resume-library.js`
- Test: `/Users/mike/Desktop/vibe_coding/offer/test/resume-library.test.js`

- [x] **Step 1: Write the failing tests**

在 `test/resume-library.test.js` 的解构导入中加入 `RESUME_EXPORT_FORMAT`、`RESUME_EXPORT_VERSION`、`buildResumeExport`、`parseResumeExport`、`resumeExportFilename`、`importResume`，并追加以下行为测试：

```js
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
```

- [x] **Step 2: Run the focused test and verify the expected failure**

Run: `node --test test/resume-library.test.js`

Expected: FAIL because the new exported constants/functions do not exist yet; existing resume-library tests should remain green in the same run.

- [x] **Step 3: Implement the minimal library behavior**

在 `resume-library.js` 的清单函数附近加入下列契约，并在 `OfferResumeLibrary` 导出：

```js
const RESUME_EXPORT_FORMAT = "offerrich-resume";
const RESUME_EXPORT_VERSION = 1;

function buildResumeExport({ name, profile, exportedAt = new Date() } = {}) {
  const normalizedName = cleanResumeName(name, "");
  if (!normalizedName) throw new Error("简历名称不能为空");
  if (!isPlainObject(profile)) throw new Error("简历资料必须是对象");
  const date = new Date(exportedAt);
  if (!Number.isFinite(date.getTime())) throw new Error("导出时间无效");
  return {
    format: RESUME_EXPORT_FORMAT,
    version: RESUME_EXPORT_VERSION,
    name: normalizedName,
    exportedAt: date.toISOString(),
    profile: cloneProfile(profile)
  };
}

function parseResumeExport(value) {
  if (!isPlainObject(value)) return { ok: false, error: "JSON 顶层必须是对象" };
  if (value.format !== RESUME_EXPORT_FORMAT) return { ok: false, error: "不是 OfferRich 简历 JSON 文件" };
  if (value.version !== RESUME_EXPORT_VERSION) return { ok: false, error: "不支持的简历 JSON 版本" };
  const name = cleanResumeName(value.name, "");
  if (!name) return { ok: false, error: "JSON 中缺少有效的简历名称" };
  if (!isPlainObject(value.profile)) return { ok: false, error: "JSON 中的 profile 必须是对象" };
  return { ok: true, value: { name, profile: cloneProfile(value.profile) } };
}

function resumeExportFilename(name, date = new Date()) {
  const safeName = cleanResumeName(name).replace(/[\\/:*?"<>|]/g, "-").replace(/\s+/g, " ").trim() || DEFAULT_RESUME_NAME;
  const stampDate = new Date(date);
  const stamp = Number.isFinite(stampDate.getTime())
    ? [stampDate.getFullYear(), stampDate.getMonth() + 1, stampDate.getDate()].map((part) => String(part).padStart(2, "0")).join("-")
    : "unknown-date";
  return `OfferRich-${safeName}-${stamp}.json`;
}

function importResume(library, { name = "", profile = {}, now = Date.now() } = {}) {
  const normalized = normalizeLibrary(library, now);
  const cleanedName = cleanResumeName(name, "");
  if (!cleanedName) return { library: normalized, resume: null, error: "简历名称不能为空" };
  if (normalized.items.length >= MAX_RESUMES) return { library: normalized, resume: null, error: `最多保存 ${MAX_RESUMES} 份简历，请先删除一份。` };
  if (normalized.items.some((item) => item.name === cleanedName)) return { library: normalized, resume: null, error: "已有同名简历，请修改 JSON 中的名称。" };
  const resume = normalizeResume({ name: cleanedName, profile: cloneProfile(profile), createdAt: now, updatedAt: now }, now);
  return {
    library: { ...normalized, activeResumeId: resume.id, items: [...normalized.items, resume] },
    resume,
    error: ""
  };
}
```

`importResume` 对非对象资料仍按空对象保存，由 `app.js` 在导入前使用 `mergeStoredState()` 做 schema 投影；它不会改变 `defaultResumeId`，且新项固定 `locked: false`。

- [x] **Step 4: Run the focused tests and verify they pass**

Run: `node --test test/resume-library.test.js`

Expected: all existing resume-library tests plus the five new tests pass.

### Task 2: Add editor-page controls and local file workflow

**Files:**
- Modify: `/Users/mike/Desktop/vibe_coding/offer/index.html`
- Modify: `/Users/mike/Desktop/vibe_coding/offer/app.js`
- Modify: `/Users/mike/Desktop/vibe_coding/offer/styles.css`

- [x] **Step 1: Add the failing static assertions**

在 `test/resume-library.test.js` 的页面静态测试中追加：

```js
assert.match(html, /id="resume-export"/);
assert.match(html, /id="resume-import"/);
assert.match(html, /id="resume-import-input"/);
assert.match(html, /accept="\.json,application\/json"/);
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
```

- [x] **Step 2: Run the focused test and verify it fails**

Run: `node --test test/resume-library.test.js`

Expected: FAIL only on the new control/workflow assertions because the page has no import/export controls or handlers yet.

- [x] **Step 3: Add the controls and minimal handlers**

在 `index.html` 的 `resume-library-heading` 操作区加入：

```html
<div class="resume-library-actions">
  <button class="ghost-button" id="resume-import" type="button"><span aria-hidden="true">↑</span>导入 JSON</button>
  <input id="resume-import-input" type="file" accept=".json,application/json" hidden />
  <button class="resume-create-button" id="resume-export" type="button"><span aria-hidden="true">↓</span>导出当前</button>
  <button class="resume-create-button" id="resume-create" type="button"><span aria-hidden="true">＋</span>新建简历</button>
</div>
```

在 `app.js` 顶部查询这三个元素，并从 `OfferResumeLibrary` 解构新增 API；实现以下事件语义：

```js
async function exportActiveResume() {
  try {
    await persistProfile({ silent: true });
    const active = getActiveResume(resumeLibrary);
    if (!active) throw new Error("当前没有可导出的简历");
    const payload = buildResumeExport({ name: active.name, profile: active.profile });
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
    const downloadUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = downloadUrl;
    link.download = resumeExportFilename(active.name);
    link.hidden = true;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 0);
    setResumeMessage(`已导出「${active.name}」：${link.download}`);
  } catch (error) {
    setResumeMessage(error.message || "导出简历失败，请重试。", true);
  }
}

async function handleResumeImportChange() {
  const file = resumeImportInput?.files?.[0];
  if (!file) return;
  try {
    const raw = JSON.parse(await file.text());
    const parsed = parseResumeExport(raw);
    if (!parsed.ok) throw new Error(parsed.error);
    await persistProfile({ silent: true });
    const imported = importResume(resumeLibrary, {
      name: parsed.value.name,
      profile: mergeStoredState(parsed.value.profile)
    });
    if (imported.error) throw new Error(imported.error);
    resumeLibrary = imported.library;
    activeResumeId = resumeLibrary.activeResumeId;
    await saveResumeLibrary(resumeLibrary);
    state = mergeStoredState(getActiveResume(resumeLibrary)?.profile);
    render();
    renderResumeLibrary();
    syncSaveStatusIdle();
    window.scrollTo({ top: 0, behavior: "smooth" });
    setResumeMessage(`已导入「${imported.resume.name}」并切换为当前编辑简历；默认简历未改变`);
  } catch (error) {
    setResumeMessage(error instanceof SyntaxError ? "JSON 格式无效，请选择 OfferRich 导出的文件。" : error.message || "导入简历失败，请重试。", true);
  } finally {
    resumeImportInput.value = "";
  }
}

resumeExportButton?.addEventListener("click", () => void exportActiveResume());
resumeImportButton?.addEventListener("click", () => resumeImportInput?.click());
resumeImportInput?.addEventListener("change", () => void handleResumeImportChange());
```

导入成功前不改变清单；`persistProfile()` 先保存当前 active 内容并清除防抖定时器，导入后的 `importResume()` 只改变 `activeResumeId`，不调用 `writeActiveProfileSnapshot()`，因此默认快照不变。导出按钮不纳入 `applyLockState()` 的禁用集合，锁定简历仍可导出。

- [x] **Step 4: Add responsive operation-area styles**

在现有简历管理样式附近加入：

```css
.resume-library-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }
.resume-library-actions .ghost-button, .resume-library-actions .resume-create-button { display: inline-flex; align-items: center; gap: 7px; }
.resume-library-actions span { font-size: 16px; line-height: 1; }
@media (max-width: 820px) {
  .resume-library-actions { width: 100%; justify-content: flex-start; }
}
```

- [x] **Step 5: Run the focused tests and syntax check**

Run: `node --test test/resume-library.test.js` and `npm run check`

Expected: focused resume-library tests pass and every JavaScript file passes `node --check`.

### Task 3: Synchronize user-facing documentation and regression coverage

**Files:**
- Modify: `/Users/mike/Desktop/vibe_coding/offer/README.md`
- Modify: `/Users/mike/Desktop/vibe_coding/offer/docs/ai-memory/ARCHITECTURE.md`
- Modify: `/Users/mike/Desktop/vibe_coding/offer/docs/ai-memory/BEHAVIOR.md`
- Modify: `/Users/mike/Desktop/vibe_coding/offer/docs/ai-memory/CURRENT.md`
- Modify: `/Users/mike/Desktop/vibe_coding/offer/docs/ai-memory/CHANGELOG.md`
- Test: `/Users/mike/Desktop/vibe_coding/offer/test/resume-library.test.js`

- [x] **Step 1: Add the failing documentation/static expectations**

在测试中加入对 README 和架构文档的读取断言：

```js
const readme = await readFile(new URL("../README.md", import.meta.url), "utf8");
const architecture = await readFile(new URL("../docs/ai-memory/ARCHITECTURE.md", import.meta.url), "utf8");
const behavior = await readFile(new URL("../docs/ai-memory/BEHAVIOR.md", import.meta.url), "utf8");
assert.match(readme, /导入 JSON/);
assert.match(readme, /导出当前/);
assert.match(architecture, /offerrich-resume/);
assert.match(behavior, /导入为新增/);
```

- [x] **Step 2: Run the focused test and verify it fails**

Run: `node --test test/resume-library.test.js`

Expected: FAIL on the new documentation assertions.

- [x] **Step 3: Update docs without changing unrelated pending entries**

在 README 的简历管理说明中补充：当前简历可导出为带名称的本地 JSON，导入会以 JSON 名称创建一份新简历并切换，不覆盖原简历、不自动设为默认；附件、AI 设置和投递记录不随 JSON 导入导出。

在 ARCHITECTURE/BEHAVIOR/CURRENT 中分别补充模块边界、用户可见成功/失败提示和“真实 Chrome 文件选择器/下载未验证”边界；在 CHANGELOG 顶部增加本次功能的中文记录，版本按现有工作区的当前功能版本递增语义处理，不改动与本功能无关的历史条目。

- [x] **Step 4: Run the focused test and verify it passes**

Run: `node --test test/resume-library.test.js`

Expected: all resume-library, UI static, behavior-boundary and documentation assertions pass.

### Task 4: Full verification and handoff review

**Files:**
- Verify: all changed files above

- [x] **Step 1: Inspect only this feature’s diff separately from pre-existing edits**

Run: `git status --short --branch`, `git diff --check`, `git diff --stat`, and `git diff -- docs/superpowers/plans/2026-09-16-resume-import-export.md resume-library.js app.js index.html styles.css test/resume-library.test.js README.md docs/ai-memory/ARCHITECTURE.md docs/ai-memory/BEHAVIOR.md docs/ai-memory/CURRENT.md docs/ai-memory/CHANGELOG.md`

Expected: no whitespace errors; the diff includes only the planned local JSON resume flow plus documentation, while unrelated existing modifications remain identifiable.

- [x] **Step 2: Run the complete verification suite**

Run: `npm run check && npm test && git diff --check`

Expected: syntax check exits 0, all Node tests pass with 0 failures, and `git diff --check` prints no errors.

- [x] **Step 3: Perform a requirements checklist review**

Confirm from code and tests:

```text
current active resume only -> export uses getActiveResume()
JSON name -> payload.name and imported resume.name
local-only -> Blob/download and chrome.storage.local only; no fetch
non-destructive import -> importResume appends and selects, original/default unchanged
locked export -> export control stays enabled while form controls are disabled
schema safety -> mergeStoredState(parsed.value.profile)
error safety -> parse/import errors leave resumeLibrary untouched
browser boundary -> report Chrome interaction and download-folder verification as unverified
```

- [x] **Step 4: Do not launch Chrome or create a release package**

按项目约定只交付静态检查、Node 回归和代码差异证据；不启动本地演示页、不操作真实招聘页面、不生成 Edge 商城压缩包。
