import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import '../update-log.js';

test('1.13.5日志覆盖三项审查修复并保留累计更新', () => {
  const log = globalThis.OfferUpdateLog.getUpdateLog('1.13.5');
  assert.equal(log.version, '1.13.5');
  assert.ok(log.items.some(item => item.includes('本地保存失败')));
  assert.ok(log.items.some(item => item.includes('删除其他简历前')));
  assert.ok(log.items.some(item => item.includes('手动字段标题定位')));
  assert.ok(log.items.some(item => item.includes('1.2.0')));
});

test('1.10.5日志说明局部采集及全局冲突检查，并保留累计更新', () => {
  const log = globalThis.OfferUpdateLog.getUpdateLog('1.10.5');
  assert.equal(log.version, '1.10.5');
  assert.ok(log.items.some(item => item.includes('合并全页候选')));
  assert.ok(log.items.some(item => item.includes('标签依赖')));
  assert.ok(log.items.some(item => item.includes('160毫秒')));
  assert.ok(log.items.some(item => item.includes('纯值写入成功')));
  assert.ok(log.items.some(item => item.includes('1.2.0')));
});

test('1.10.4更新日志包含连续填写提速、保留验证及历史累计内容', () => {
  const log = globalThis.OfferUpdateLog.getUpdateLog('1.10.4');
  assert.equal(log.version, '1.10.4');
  assert.ok(log.items.some(item => item.includes('纯值写入成功')));
  assert.ok(log.items.some(item => item.includes('视口')));
  assert.ok(log.items.some(item => item.includes('160毫秒')));
  assert.ok(log.items.some(item => item.includes('0毫秒')));
  assert.ok(log.items.some(item => item.includes('1.2.0')));
});

test('当前版本更新弹窗保留历史累计内容并包含三项新改进', () => {
  const log = globalThis.OfferUpdateLog.getUpdateLog('1.10.0');
  assert.equal(log.version, '1.10.0');
  assert.ok(log.items.some(item => item.includes('1.2.0')));
  assert.ok(log.items.some(item => item.includes('通信')));
  assert.ok(log.items.some(item => item.includes('本地映射保存')));
  assert.ok(log.items.some(item => item.includes('重试只打开面板')));
});

test("Manifest V3 填写按需注入，全站小球权限由用户选择授权", async () => {
  const manifest = JSON.parse(await readFile(new URL("../manifest.json", import.meta.url), "utf8"));
  const packageJson = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.name, "OfferRich");
  assert.equal(manifest.version, "1.13.5");
  assert.equal(packageJson.version, manifest.version);
  assert.equal(manifest.action.default_title, "打开 OfferRich");
  assert.deepEqual(manifest.permissions.sort(), ["activeTab", "scripting", "storage"]);
  assert.equal(manifest.host_permissions, undefined);
  assert.deepEqual(manifest.optional_host_permissions, [
    "http://*/*",
    "https://*/*",
    "http://127.0.0.1/*",
    "http://localhost/*",
    "https://dashscope.aliyuncs.com/*",
    "https://dashscope-intl.aliyuncs.com/*",
    "https://dashscope-us.aliyuncs.com/*",
    "https://coding.dashscope.aliyuncs.com/*",
    "https://*.maas.aliyuncs.com/*"
  ]);
  assert.equal(manifest.action.default_popup, undefined);
  assert.equal(manifest.background.service_worker, "background.js");
  assert.equal(manifest.options_page, "index.html");
});

test("点击插件图标会按需注入并切换网页悬浮窗", async () => {
  const background = await readFile(new URL("../background.js", import.meta.url), "utf8");
  assert.match(background, /chrome\.action\.onClicked/);
  assert.match(background, /content\/floating-ui\.js/);
  assert.match(background, /OFFER_FLOATING_UI_TOGGLE/);
});

test("扩展更新后会保存并弹出当前版本更新日志", async () => {
  const background = await readFile(new URL("../background.js", import.meta.url), "utf8");
  const updateLog = await readFile(new URL("../update-log.js", import.meta.url), "utf8");
  const app = await readFile(new URL("../app.js", import.meta.url), "utf8");
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.match(background, /chrome\.runtime\.onInstalled/);
  assert.match(background, /details\.reason !== "update"/);
  assert.match(background, /UPDATE_LOG_STORAGE_KEY/);
  assert.match(background, /chrome\.runtime\.openOptionsPage/);
  assert.match(updateLog, /"1\.6\.1"/);
  assert.match(updateLog, /"1\.9\.0"/);
  assert.match(updateLog, /title: "1\.1\.0 以来的累计更新"/);
  assert.match(updateLog, /本次从 1\.1\.0 升级到 1\.9\.0/);
  assert.match(updateLog, /初中和高中/);
  assert.match(updateLog, /保持备注标记不改变卡片尺寸/);
  assert.match(updateLog, /"1\.6\.0"/);
  assert.match(updateLog, /投递记录备注提示/);
  assert.match(updateLog, /"1\.4\.3"/);
  assert.match(updateLog, /阻止旧页面脚本继续填写/);
  assert.match(updateLog, /"1\.4\.2"/);
  assert.match(updateLog, /修复 Semi 下拉框只展开不选中/);
  assert.match(updateLog, /"1\.4\.1"/);
  assert.match(updateLog, /修复填写启动时识别提示卡住/);
  assert.match(updateLog, /"1\.4\.0"/);
  assert.match(updateLog, /网申适配与待处理字段/);
  assert.match(updateLog, /"1\.3\.2"/);
  assert.match(updateLog, /自动填写可靠性修复/);
  assert.match(updateLog, /"1\.3\.1"/);
  assert.match(updateLog, /"1\.3\.0"/);
  assert.match(updateLog, /"1\.2\.0"/);
  assert.doesNotMatch(updateLog, /"1\.1\.0"/);
  assert.doesNotMatch(updateLog, /"1\.0\.2"/);
  assert.match(updateLog, /自定义信息/);
  assert.match(updateLog, /简历 JSON 导入\/导出/);
  assert.match(updateLog, /导出当前简历/);
  assert.match(updateLog, /导入为新的未上锁简历/);
  assert.match(updateLog, /不会改变默认简历/);
  assert.match(updateLog, /仅在本地读取和生成/);
  assert.match(html, /id="update-log-modal"/);
  assert.match(app, /loadPendingUpdateLog/);
  assert.match(app, /showUpdateLog\(pendingUpdateLog\)/);
  assert.match(app, /storage\.onChanged/);
});

test("页面脚本版本与扩展版本一致，并在旧脚本残留时阻止继续注入", async () => {
  const manifest = JSON.parse(await readFile(new URL("../manifest.json", import.meta.url), "utf8"));
  const background = await readFile(new URL("../background.js", import.meta.url), "utf8");
  const popup = await readFile(new URL("../popup/popup.js", import.meta.url), "utf8");
  const content = await readFile(new URL("../content/content.js", import.meta.url), "utf8");
  const floatingUi = await readFile(new URL("../content/floating-ui.js", import.meta.url), "utf8");
  assert.match(content, new RegExp(`CONTENT_RUNTIME_VERSION = ["']${manifest.version.replaceAll(".", "\\.")}["']`));
  assert.match(floatingUi, new RegExp(`FLOATING_UI_VERSION = ["']${manifest.version.replaceAll(".", "\\.")}["']`));
  assert.match(background, /pageRuntimeState/);
  assert.match(background, /runtimeIsStale/);
  assert.match(background, /bundleVersion/);
  assert.match(background, /OfferAutofillRuntime\?\.stop/);
  assert.match(background, /offer-autofill-version-notice/);
  assert.match(popup, /STALE_PAGE_MESSAGE/);
  assert.match(content, /__OfferRichBundleVersion/);
  assert.match(floatingUi, /dataset\.offerVersion/);
  assert.match(floatingUi, /runtime-version/);
});

test("不支持的页面点击图标会打开引导弹窗，并可跳转简历页与投递记录页", async () => {
  const background = await readFile(new URL("../background.js", import.meta.url), "utf8");
  const gate = await readFile(new URL("../popup/unsupported.html", import.meta.url), "utf8");
  const gateScript = await readFile(new URL("../popup/unsupported.js", import.meta.url), "utf8");
  const app = await readFile(new URL("../app.js", import.meta.url), "utf8");
  assert.match(background, /isFillableUrl/);
  assert.match(background, /setPopup/);
  assert.match(background, /openPopup/);
  assert.match(background, /OFFER_PROBE_TAB/);
  assert.match(gate, /此页面不支持自动填写/);
  assert.match(gate, /id="open-resume"/);
  assert.match(gate, /id="open-bookmarks"/);
  assert.match(gateScript, /OFFER_PROBE_TAB/);
  assert.match(gateScript, /index\.html#/);
  assert.match(app, /location\.hash/);
});

test("悬浮窗支持拖动、自动填写、点击标题匹配、资料行定位、单击复制和双击手动填写", async () => {
  const floatingUi = await readFile(new URL("../content/floating-ui.js", import.meta.url), "utf8");
  assert.match(floatingUi, /data-drag-handle/);
  assert.match(floatingUi, /data-tab="auto"/);
  assert.match(floatingUi, /data-tab="manual"/);
  assert.match(floatingUi, /copyManualValue/);
  assert.match(floatingUi, /navigator\.clipboard\?\.writeText/);
  assert.match(floatingUi, /document\.execCommand\("copy"\)/);
  assert.match(floatingUi, /offerClipboardFallback/);
  assert.match(floatingUi, /event\.detail === 1/);
  assert.match(floatingUi, /单击复制/);
  assert.match(floatingUi, /addEventListener\("dblclick"/);
  assert.match(floatingUi, /fillEntryIntoElement/);
  assert.match(floatingUi, /data-resume-nav/);
  assert.match(floatingUi, /trackFieldTitleClick/);
  assert.match(floatingUi, /matchEntriesForTitle/);
  assert.match(floatingUi, /addEventListener\("click", trackFieldTitleClick, true\)/);
  assert.match(floatingUi, /先点击要填写的输入框，再直接点击前面的字段标题定位资料/);
  assert.doesNotMatch(floatingUi, /scheduleLocateSelectedTarget/);
  assert.match(floatingUi, /scrollManualEntryIntoView\(button\)/);
  assert.match(floatingUi, /buttonRect\.top - previewRect\.top/);
  assert.match(floatingUi, /RESUME_EDITOR_SCHEMA/);
  assert.match(floatingUi, /includeEditorOnly: true/);
  assert.match(floatingUi, /custom-manual-section/);
});

test("简历编辑页的起止日期支持将项目结束日期设为至今", async () => {
  const app = await readFile(new URL("../app.js", import.meta.url), "utf8");
  assert.match(app, /data-subfield="endDatePresent"/);
  assert.match(app, /<span>至今<\/span>/);
  assert.match(app, /present \? "disabled" : ""/);
});

test("简历长文本字段显示实时字数统计", async () => {
  const app = await readFile(new URL("../app.js", import.meta.url), "utf8");
  const styles = await readFile(new URL("../styles.css", import.meta.url), "utf8");
  assert.match(app, /data-character-count/);
  assert.match(app, /data-character-count-display/);
  assert.match(app, /function updateTextareaCount\(textarea\)/);
  assert.match(app, /Array\.from\(textarea\.value\)\.length/);
  assert.match(app, /syncTextareaCounts\(\)/);
  assert.match(styles, /\.textarea-count/);
});

test("内容脚本支持视觉邻近标签识别", async () => {
  const content = await readFile(new URL("../content/content.js", import.meta.url), "utf8");
  assert.match(content, /collectVisualLabelCandidates/);
  assert.match(content, /findVisualLabel/);
});

test("内容脚本支持异步下拉和禁用级联控件", async () => {
  const content = await readFile(new URL("../content/content.js", import.meta.url), "utf8");
  assert.match(content, /waitForCustomOption/);
  assert.match(content, /waitForControlEnabled/);
  assert.match(content, /CUSTOM_OPTION_SELECTOR/);
  assert.match(content, /ant-select-dropdown-menu-item/);
  assert.match(content, /fillCustomRegionCombobox/);
  assert.match(content, /regionParts/);
});

test("内容脚本支持 Ant Design 只读日历选择器", async () => {
  const content = await readFile(new URL("../content/content.js", import.meta.url), "utf8");
  assert.match(content, /fillCustomDatePicker/);
  assert.match(content, /ant-calendar-picker/);
  assert.match(content, /ant-calendar-cell/);
  assert.match(content, /ant-calendar-next-year-btn/);
  assert.match(content, /clickLikeUser\(target\.element, operation\)/);
  assert.match(content, /clickLikeUser\(cell, operation\)/);
});

test("内容脚本支持原生和自定义单选组", async () => {
  const content = await readFile(new URL("../content/content.js", import.meta.url), "utf8");
  assert.match(content, /input\[type="radio"\]/);
  assert.match(content, /\[role="radio"\]/);
  assert.match(content, /radioIsChecked/);
});

test("内容脚本会自动新增重复经历并重新扫描页面控件", async () => {
  const content = await readFile(new URL("../content/content.js", import.meta.url), "utf8");
  const matcher = await readFile(new URL("../content/matcher.js", import.meta.url), "utf8");
  assert.match(content, /REPEATABLE_SECTION_ALIASES/);
  assert.match(content, /findRepeatableAddControl/);
  assert.match(content, /clickRepeatableAddControl/);
  assert.match(content, /ensureRepeatableTargets/);
  assert.match(content, /rescanAfterReview/);
  assert.match(content, /strictRepeatBinding/);
  assert.match(content, /repeatGroupKeyForElement/);
  assert.match(content, /repeatGroupKey:/);
  assert.match(content, /knownSectionTitle/);
  assert.match(content, /analysis = await ensureRepeatableTargets\(profile, effectiveOptions, operation\)/);
  assert.match(matcher, /markRepeatTargetSkipped/);
  assert.match(matcher, /repeatSectionIdForTarget/);
  assert.match(matcher, /candidate.sameSection &&/);
  assert.match(matcher, /candidate.strongHits > 0/);
  assert.match(content, /await beginSequentialRun\(profile, effectiveOptions, operation\)/);
  assert.match(content, /resolveCurrentTaskTarget/);
  assert.match(content, /candidates\.length !== 1/);
  assert.match(content, /task\.target = resolveCurrentTaskTarget\(task\)/);
  assert.match(content, /添加|新增/);
});

test("填写完成后会在手动填写左侧导航标记本次未使用资料", async () => {
  const content = await readFile(new URL("../content/content.js", import.meta.url), "utf8");
  const floatingUi = await readFile(new URL("../content/floating-ui.js", import.meta.url), "utf8");
  assert.match(content, /usedEntryKeys/);
  assert.match(content, /unusedEntries: unusedProfileEntries\(\)/);
  assert.match(floatingUi, /data-unused-count/);
  assert.match(floatingUi, /updateUnusedProfileMarkers/);
  assert.match(floatingUi, /unused-entry/);
  assert.match(floatingUi, /左侧快速导航已标出/);
});

test("附件可以从设置页本地保存并在网页上传入口注入", async () => {
  const attachmentSchema = await readFile(new URL("../attachment-schema.js", import.meta.url), "utf8");
  const app = await readFile(new URL("../app.js", import.meta.url), "utf8");
  const popup = await readFile(new URL("../popup/popup.js", import.meta.url), "utf8");
  const content = await readFile(new URL("../content/content.js", import.meta.url), "utf8");
  const floatingUi = await readFile(new URL("../content/floating-ui.js", import.meta.url), "utf8");
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const popupHtml = await readFile(new URL("../popup/popup.html", import.meta.url), "utf8");
  const background = await readFile(new URL("../background.js", import.meta.url), "utf8");
  assert.match(html, /id="resume-attachment"/);
  assert.match(html, /id="cet-certificate-attachment"/);
  assert.match(html, /id="student-status-report-attachment"/);
  assert.match(html, /accept="\.pdf,\.doc,\.docx,image\/\*"/);
  assert.match(html, /data-attachment-input="cetCertificate"/);
  assert.match(attachmentSchema, /normalizeAttachments/);
  assert.match(app, /offerResumeAttachment/);
  assert.match(app, /readFileAsDataUrl/);
  assert.match(app, /isAllowedAttachmentFile/);
  assert.match(popup, /autoUpload/);
  assert.match(popup, /attachments/);
  assert.match(popup, /attachment-schema\.js/);
  assert.match(popupHtml, /attachment-schema\.js/);
  assert.match(floatingUi, /data-auto-upload/);
  assert.match(floatingUi, /loadAttachments/);
  assert.match(background, /attachment-schema\.js/);
  assert.match(content, /findAttachmentFileInput/);
  assert.match(content, /studentStatusReport/);
  assert.match(content, /attachmentInputScore/);
  assert.match(content, /waitForPageToSettle/);
  assert.match(content, /resumeUploaded/);
  assert.match(content, /overwrite: Boolean\(options\.overwrite \|\| uploadSummary\.resumeUploaded\)/);
  assert.match(content, /function inspect\(profile, options = \{\}\)/);
  assert.match(content, /OFFER_AUTOFILL_INSPECT/);
  assert.match(content, /options\.preflight \|\| !options\.autoUpload/);
  assert.match(popup, /OFFER_AUTOFILL_INSPECT/);
  assert.match(content, /DataTransfer/);
  assert.match(content, /input\.files = transfer\.files/);
  assert.doesNotMatch(content, /:not\(\[type="search"\]\)/);
});

test("简历上传后进入逐处识别复核，只定位变动区域并支持继续填写", async () => {
  const content = await readFile(new URL("../content/content.js", import.meta.url), "utf8");
  const floatingUi = await readFile(new URL("../content/floating-ui.js", import.meta.url), "utf8");
  const popup = await readFile(new URL("../popup/popup.js", import.meta.url), "utf8");
  const popupHtml = await readFile(new URL("../popup/popup.html", import.meta.url), "utf8");
  assert.match(content, /pageTargetsChanged/);
  assert.match(content, /rescanAfterReview: true/);
  assert.match(content, /overwrite: true/);
  assert.match(content, /reviewPending/);
  assert.match(content, /buildReviewItems/);
  assert.match(content, /targetNeedsReview/);
  assert.match(content, /const changedTargets = analysis\.targets\.filter/);
  assert.match(content, /for \(const target of changedTargets\)/);
  assert.match(content, /const fallbackArea = document\.querySelector/);
  assert.match(content, /runtime\.reviewPending = true/);
  assert.match(content, /item\.targets/);
  assert.match(content, /const liveTargets = item\.targets \|\| item\.matches\.map/);
  assert.match(content, /liveTargets\.some\(\(target\) => target\?\.element\?\.isConnected\)/);
  assert.match(content, /focusReviewItem/);
  assert.match(content, /OFFER_AUTOFILL_REVIEW_NEXT/);
  assert.match(content, /OFFER_AUTOFILL_REVIEW_CONTINUE/);
  assert.doesNotMatch(content, /reviewClear|clearTarget/);
  assert.match(content, /async function reviewDelete/);
  assert.match(floatingUi, /data-review-card/);
  assert.match(floatingUi, /简历上传完成后会先暂停填写/);
  assert.match(floatingUi, /data-review-delete/);
  assert.doesNotMatch(floatingUi, /data-review-clear/);
  assert.match(popup, /#review-next/);
  assert.match(popup, /简历上传完成后会先暂停填写/);
  assert.doesNotMatch(popup, /review-delete|review-clear/);
  assert.match(popupHtml, /id="review-continue"/);
  assert.match(popupHtml, /简历上传后暂不自动填写/);
});

test("AI 语义补全使用结构化输出且不会把简历值放进请求上下文", async () => {
  const background = await readFile(new URL("../background.js", import.meta.url), "utf8");
  const content = await readFile(new URL("../content/content.js", import.meta.url), "utf8");
  const floatingUi = await readFile(new URL("../content/floating-ui.js", import.meta.url), "utf8");
  const proxy = await readFile(new URL("../server/ai-proxy.js", import.meta.url), "utf8");
  const sanitizer = background.slice(background.indexOf("function sanitizeAiContext"), background.indexOf("async function matchFieldsWithAi"));
  const proxySanitizer = proxy.slice(proxy.indexOf("function sanitizeContext"), proxy.indexOf("function authorized"));
  assert.match(proxy, /type:\s*"json_schema"/);
  assert.match(proxy, /store:\s*false/);
  assert.match(proxy, /process\.env\.OPENAI_API_KEY/);
  assert.match(proxy, /process\.env\.DASHSCOPE_API_KEY/);
  assert.match(proxy, /chat\/completions/);
  assert.match(proxy, /response_format:\s*\{\s*type:\s*"json_object"/);
  assert.match(proxy, /enable_thinking:\s*false/);
  assert.doesNotMatch(background, /OPENAI_API_KEY/);
  assert.match(background, /offerAiMappingCache/);
  assert.doesNotMatch(sanitizer, /\bvalue\b/);
  assert.doesNotMatch(proxySanitizer, /\bvalue\b/);
  assert.match(content, /buildAiContext/);
  assert.match(content, /fieldType:\s*entry\.fieldType/);
  assert.match(content, /pageSections/);
  assert.match(content, /repeatableSections/);
  assert.match(background, /sectionMappings/);
  assert.match(background, /Number\(candidate\.confidence\) >= 0\.86/);
  assert.match(proxy, /sectionMappings/);
  assert.match(floatingUi, /data-use-ai/);
  assert.match(floatingUi, /使用 AI 理解网页标题和字段（不发送简历内容）/);
  assert.match(floatingUi, /requestAiSemantics/);
});

test("设置页可以选择阿里云百炼或 OpenAI", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const app = await readFile(new URL("../app.js", import.meta.url), "utf8");
  assert.match(html, /id="ai-provider"/);
  assert.match(html, /value="aliyun"/);
  assert.match(html, /qwen-plus/);
  assert.match(app, /provider === "aliyun"/);
  assert.match(html, /阿里云 API Key/);
  assert.match(html, /dashscope\.aliyuncs\.com\/compatible-mode\/v1/);
});

test("AI 权限只允许清单声明的本地主机或阿里云域名", async () => {
  await import(`../ai-permissions.js?test=${Date.now()}`);
  const { endpointToPermissionPattern } = globalThis.OfferAiPermissions;
  assert.deepEqual(
    endpointToPermissionPattern("http://127.0.0.1:8787/v1/field-mappings"),
    { pattern: "http://127.0.0.1/*", error: "" }
  );
  assert.deepEqual(
    endpointToPermissionPattern("http://localhost:9000/api"),
    { pattern: "http://localhost/*", error: "" }
  );
  assert.deepEqual(
    endpointToPermissionPattern("https://dashscope.aliyuncs.com/compatible-mode/v1"),
    { pattern: "https://dashscope.aliyuncs.com/*", error: "" }
  );
  assert.match(endpointToPermissionPattern("https://example.com/api").error, /仅允许/);
});

test("阿里云 Base URL 和 Anthropic 地址会转换为 Chat Completions 请求地址", async () => {
  await import(`../ai-permissions.js?normalize=${Date.now()}`);
  const { normalizeAliyunApiEndpoint } = globalThis.OfferAiPermissions;
  assert.deepEqual(
    normalizeAliyunApiEndpoint("https://dashscope.aliyuncs.com/compatible-mode/v1"),
    { endpoint: "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions", error: "" }
  );
  assert.deepEqual(
    normalizeAliyunApiEndpoint("https://dashscope.aliyuncs.com/apps/anthropic"),
    { endpoint: "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions", error: "" }
  );
  assert.deepEqual(
    normalizeAliyunApiEndpoint("https://llm-example.cn-beijing.maas.aliyuncs.com/compatible-mode/v1"),
    { endpoint: "https://llm-example.cn-beijing.maas.aliyuncs.com/compatible-mode/v1/chat/completions", error: "" }
  );
});

test("后台支持携带本地保存的 API Key 直连阿里云百炼", async () => {
  const background = await readFile(new URL("../background.js", import.meta.url), "utf8");
  assert.match(background, /requestAliyunMappings/);
  assert.match(background, /Authorization.*Bearer/);
  assert.match(background, /response_format:\s*\{ type: "json_object" \}/);
  assert.match(background, /enable_thinking:\s*false/);
});

test('1.10.7日志说明通用结构和日期格式修复并保留累计内容', () => {
  const log = globalThis.OfferUpdateLog.getUpdateLog('1.10.7');
  assert.equal(log.version, '1.10.7');
  assert.match(log.items.join(' '), /隐藏|编码/);
  assert.match(log.items.join(' '), /日期|格式/);
  assert.match(log.items.join(' '), /局部/);
  assert.match(log.items.join(' '), /投递记录/);
});


test('1.11.0半自动页面保留手动双击、分区选择和共同控制状态', async () => {
  const ui = await readFile(new URL('../content/floating-ui.js', import.meta.url), 'utf8');
  assert.match(ui, /const PageDom = globalThis.OfferPageDom/);
  assert.match(ui, /data-manual-mode="semi"/); assert.match(ui, /data-manual-mode="manual"/);
  assert.match(ui, /data-source-section/); assert.match(ui, /data-source-record/);
  assert.match(ui, /engine.startSection/); assert.match(ui, /engine.selectSection/);
  assert.match(ui, /data-section-unused/); assert.match(ui, /data-section-overwrite/);
  assert.match(ui, /不点|不会自动新增记录/);
  assert.match(ui, /querySelectorAll\("\[data-pause\]"\)/);
  assert.match(ui, /querySelectorAll\("\[data-stop\]"\)/);
  assert.match(ui, /root.addEventListener\("dblclick"/);
  const log = globalThis.OfferUpdateLog.getUpdateLog('1.11.0');
  assert.ok(log.items.some(item => item.includes('半自动')));
  assert.ok(log.items.some(item => item.includes('自行保存')));
  assert.ok(log.items.some(item => item.includes('日期输入')));
});
