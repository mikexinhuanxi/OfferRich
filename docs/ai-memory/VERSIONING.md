# 版本管理与 Git 提交规范

## 版本号的递增语义（X.Y.Z）

版本号采用语义化版本（SemVer）三段式，每项产品更新完成时按下表判断动哪一位并同步更新；同一任务连续返工沿用该任务的版本号，更新最终说明：

- **X 主版本**：不兼容的大改版才 +1，Y、Z 归零。判据：`chrome.storage` 数据结构推倒重来、老简历资料无法直接迁移，或产品定位发生变化。
- **Y 次版本**：新增用户可感知的功能时 +1，Z 归零。判据：这次提交里有新功能（如简历管理、日历弹层），但老资料、配置和习惯用法保持兼容。**功能更新一律走 Y 位**，不要沿用"每次发布 +0.0.1"的旧惯例。
- **Z 修订号**：只修 bug、调文案与样式、优化性能、不引入新功能时 +1。

Chrome / Edge 对 `manifest.json` 的 `version` 字段有格式限制：只能纯数字点分，最多 4 段、每段 0–65535，不能使用 `1.1.0-beta` 这类预发布后缀；需要更花哨的展示名时用 `version_name`，它不影响商店排序与更新判断。

每次产品更新除 manifest 与 package 两处版本号外，还要同步：

- `content/content.js` 的 `CONTENT_RUNTIME_VERSION` 与 `content/floating-ui.js` 的 `FLOATING_UI_VERSION`，确保网页脚本、浮窗版本显示与 manifest 一致。
- `update-log.js` 的最新 `UPDATE_LOGS` 版本键必须与当前版本一致；每条记录只写该版本的更新，升级弹窗只显示当前安装版本，全部历史保留在更新日志页签，不显示“待发布”。
- `docs/edge-store-submission.md` 里的版本引用与预期上传包文件名。

## 版本来源

当前 `package.json`、`manifest.json`、内容脚本和浮窗都是 `1.28.0`，与最新更新日志一致。每次产品更新必须同步全部版本来源；只改日志或部分版本会造成页面显示、注入检查与扩展版本不一致。打包必须包含根目录 `jev-mapping.js`、`message-protocol.js`、`floating-ball-settings.js` 和 `content/floating-ball.js`，并包含 `_locales/zh_CN/messages.json`（manifest默认语言与名称 / 描述消息引用对应），保留后台和旧 popup 注入清单中的先后顺序。1.20.0打包还须包含login-vault.js、login-background.js、login-accounts.html / css / js、login-entry.js及content/login-autofill.js（账号管理、加密库、登录自动填写与入口）。

`update-log.js` 最新为 `1.28.0` 二维码拖入浮窗自动识别，保留 `1.27.4` 简历新增和删除条目定位修复，保留 `1.27.3` 公司换组拖动跳顶修复，保留 `1.27.2` 工作台卡片同排、标题与图标并排紧凑对齐，保留 `1.27.1` 更新日志版本号说明，保留 `1.27.0` 工作台Word转PDF，保留 `1.26.0` 无密码密文连接配置分享，保留 `1.25.0` PDF与图片统一压缩及自动识别，保留 `1.24.0` 工作台分类、图片转PDF与PDF图片化压缩（按用户要求合并为同一版本），保留 `1.23.0` 独立Offer与金色麦穗岗位卡片，保留 `1.22.3` 岗位网站小图标，保留 `1.22.2` 统一固定顶栏与导航，保留 `1.22.1` 登录账号入口归入投递记录，保留 `1.22.0` 本地文件工作台，保留 `1.21.0` 飞书好友共享与公司对比，保留 `1.20.0` 的本地登录账号保存与自动填写，保留 `1.19.1` 的简体中文语言配置修正，保留 `1.19.0` 的工作邮箱快捷入口、 `1.18.0` 浮窗投递分组、`1.17.2` 家庭称谓对应匹配、`1.17.1` 半自动连续填写、`1.17.0` 弹窗逐条填写及全部旧版本历史。版本更新与安装包 / 商店状态分开记录：2026-10-10已生成 `dist/OfferRich-Edge-1.19.1.zip`（30个运行时文件，含中文语言文件），历史1.19.0包保留；1.23.0打包另须包含assets/offer/的完整双侧award-wreath.svg穗冠、Public Domain授权和来源说明。2026-10-17已生成`dist/OfferRich-Edge-1.24.0.zip`（271文件、7747893字节）及SHA-256校验文件，包含打包当时的工作区产品改动（不含后续1.25.0）；check、655/655回归、ZIP完整性/源码/静态引用/版本与中文语言检查通过。1.24.0当次仅打包、未增加版本；2026-10-18已生成`dist/OfferRich-Edge-1.26.0.zip`及同名.sha256校验文件（271文件、7749934字节），包含当前工作区产品改动；check、664/664回归、ZIP完整性/源码一致性/56个静态资源引用/版本与中文消息检查通过。本次仅打包、版本不变，未浏览器验收、未上传商店、未Git提交、未推送。包校验值见docs/edge-store-submission.md。

## 每次改动的日志要求

- 每次改动完成时同步更新 `CHANGELOG.md`，包括代码、样式、文案和协作文档；未提交的改动也要记录，不等到提交或发布时再补。
- 新的产品更新任务（功能、样式、文案或行为）递增 X.Y.Z，并同步全部版本来源及 `update-log.js` 的对应版本说明，确保插件内当前版本与最新日志一致；不显示“待发布”。仅修改协作规则或整理同一任务的日志无需新增产品版本。
- 同一任务在连续修改期间因效果未达要求而返工，只维护一条日志并沿用该任务版本号，写最终效果、验证结果、未验证边界和影响范围，覆盖中间方案，不把每次尝试作为独立更新。此规则同时适用于 `update-log.js`、`CHANGELOG.md` 和 README 中的版本说明。
- 若隔了几个版本后再修改同一问题，则在当时的新版本日志中单独记录，不覆盖之前已完成版本的历史。已完成的其他版本历史继续保留。

## 每次提交的固定流程

1. 读取 `CURRENT.md` 和 `CHANGELOG.md`，确认当前基线与上一次提交。
2. 用 `git status --short --branch`、`git diff HEAD --stat`、`git diff HEAD` 审核本次范围。
3. 检查 `git diff --check`，并确认没有 `.env`、API Key、令牌、私钥或本机专属配置。
4. 运行与风险匹配的 `npm run check`、`npm test`；没有做浏览器/视觉验证时明确写出。
5. 核对每次改动已同步写入 `CHANGELOG.md`，涉及用户可见改动时核对 `update-log.js`；补齐本次版本记录后再提交代码和文档。
6. 提交正文用中文详细比较上一个版本，至少包含以下五项：

   - 相比上个版本的总体改动
   - 增加的功能
   - 优化的行为或结构
   - 修复的 bug
   - 验证结果、未验证边界和影响范围

## 提交信息模板

```text
<类型>: <本次版本的中文摘要>

相对上个版本：
- ……

新增功能：
- ……（没有则写“无”）

优化：
- ……（没有则写“无”）

修复 bug：
- ……（没有则写“无”）

验证：
- `npm run check`：通过/未运行
- `npm test`：通过（通过数量）/未运行
- 浏览器或视觉验证：已验证/未验证，说明原因

影响范围：
- ……
```

提交标题可以使用 `feat`、`fix`、`refactor`、`docs` 等类型，但正文必须是中文、具体、可回溯，不使用“完善功能”“若干优化”这类无法比较的空泛描述。

## 记录原则

- `CHANGELOG.md` 按任务、提交或版本倒序记录，未提交改动明确标注；同一任务连续返工合并为最终效果，已完成的其他版本历史保留；如果某次提交没有新增功能，也要明确写“无”。
- `CURRENT.md` 只保留下一窗口需要的最新状态，不复制完整 changelog。
- 只做本地提交，除非用户明确要求，不执行 `git push`。

1.21.0打包另须包含feishu-core.js、feishu-vault.js、feishu-service.js、feishu-jobs.js、feishu-background.js、feishu-ui.js、feishu.html和feishu.css共8个文件及assets/feishu-guide/中的16张JPEG；用户本地凭证、缓存与远端表数据不得打包。

1.22.0打包另须包含workbench.js、workbench-core.js、workbench-pdf.js、workbench.css及完整vendor/pdfjs/目录（含worker、CMaps、标准字体、WASM和许可证）。文件结果、用户PDF及图片不打包。

1.27.0打包另须包含workbench-word-core.js、workbench-word.js、workbench-word-preview.html/js/css及完整vendor/word/（docx-preview0.4.1、JSZip3.10.2与许可证）。manifest声明Word沙箱及独立CSP。源码为1.28.0，尚未生成该版更新包；既有1.26.0包不含Word工具。

1.28.0打包另须包含qr-background.js、qr-core.js、content/qr-drop.js及完整vendor/jsqr/（jsQR1.4.0和Apache-2.0许可证）。按background注入清单在浮窗前加载qr-core及qr-drop；图片与结果仅留临时内存，不打包、不持久化，无新增权限。
