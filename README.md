# OfferRich

OfferRich 是一款适用于 Chrome 和 Edge 的求职助手。你可以在本机管理多份简历，在招聘网页上逐项填写表单，也可以把同一岗位的多次投递分开记录，跟踪各轮面试进度。

**准备贡献代码？请先[提交或认领 Issue](https://github.com/mikexinhuanxi/OfferRich/issues)，等维护者确认后再开发和提交 PR。** 详见[贡献流程](#贡献流程)。

## 安装

1. 下载仓库源码并解压，或运行 `git clone https://github.com/mikexinhuanxi/OfferRich.git`。
2. 打开 `chrome://extensions` 或 `edge://extensions`，开启开发者模式。
3. 点击「加载已解压的扩展程序」，选择包含 `manifest.json` 的 OfferRich 目录。直接加载源码无需安装 Node.js。
4. 打开扩展的选项页，在「编辑简历」里录入资料并设置默认简历。首次试用建议用虚构资料。

## 使用

在扩展设置页选择「更多 → 关于」，可以[查看源码](https://github.com/mikexinhuanxi/OfferRich)或[反馈问题](https://github.com/mikexinhuanxi/OfferRich/issues)。两个入口都在点击后才打开 GitHub。

- **自动填写**　在招聘页点击扩展图标，选择「自动填写」并开始。插件按网页视觉顺序处理字段，默认跳过已有内容，可暂停、继续或停止。复杂组件可能需要手动补填，请核对后自行保存和提交。
- **手动填写**　先选中网页输入框，再点字段标题定位并高亮对应资料。核对目标后，双击资料值写入。单击只复制。
- **简历备份**　「导出当前」会保存正在编辑的简历。用「导入 JSON」读取 `offerrich-resume` 格式，导入为新增简历，原简历和默认选择保留。附件需单独管理。
- **投递记录**　按公司、岗位和轮次查看状态、笔记与面试流程，也可按当前筛选条件导出 CSV。
- **工作台**　在浏览器里处理 PDF、图片和 Word 文件。转换前请保留原件。

## 数据和权限

简历和附件默认保存在当前浏览器的本地扩展存储中。填写时，请确认网页属于目标招聘方。开启附件上传后，选中的文件可能由招聘网站立即接收。导出的简历和投递表也含有个人信息，请勿提交到仓库。

智能匹配为可选功能。启用时，插件会将网页字段标签、控件类型、候选项和简历字段结构发送给映射服务，不发送简历字段值和附件。

飞书同步需要自行配置并确认开启。设置向导使用本地示意图。可以连接已有表格或新建普通空白表，无需公开分享。岗位共享请使用独立的应用和表格，邀请配置包含访问凭据，只能交给可信任的人。

## 贡献流程

1. **先申请。** 浏览[现有 Issue](https://github.com/mikexinhuanxi/OfferRich/issues)。已有同类问题就在原帖留言认领。没有对应条目时，请[新建 Issue](https://github.com/mikexinhuanxi/OfferRich/issues/new)，写清遇到的问题、预期效果、拟改范围和验证方法。报告错误时请附最小复现步骤。
2. **等维护者确认。** 维护者会在 Issue 中回复是否接受、由谁负责和验收范围。请在收到明确同意后再动工。未经确认、重复实现或明显超出约定范围的 PR 可能直接关闭。
3. **一个 PR 对应一个已确认的 Issue。** 从最新的 `main` 创建分支，补上相应测试。PR 正文写上 `Closes #123`（替换为实际编号），说明改动、验证结果和仍未覆盖的情形。涉及权限、数据存储或外部请求时，请单独说明为什么需要这些变化。
4. **检查后合并。** 提交前运行下方检查。维护者核对范围、回归结果和隐私影响，通过后优先使用 [Squash and merge](https://docs.github.com/en/pull-requests/reference/pull-request-merges)，把本次改动合并成一条便于追踪和回退的提交。

请只用虚构数据复现问题。公开的 Issue、PR、截图、日志和提交历史中都不要包含真实简历、账号、联系方式、私有链接、令牌或密钥。

## 开发与验证

使用 Node.js 22 或更高版本，在项目根目录运行以下命令。

```sh
npm ci
npm run check
npm test
```

修改运行时文件、依赖或打包逻辑时，请运行 `npm run package`。它会执行语法检查、回归测试、构建和产物校验。构建目录和 ZIP 位于 `dist/`，无需提交。新增运行时文件时，同步更新 `scripts/release-files.json`。

## 许可证

OfferRich 自有代码按 [GNU GPL 第 3 版](LICENSE)（`GPL-3.0-only`）发布，不提供担保。第三方库、字体和素材保留各自的授权与来源说明，详见 [PDF.js](vendor/pdfjs/README.md)、[Word 预览与 JSZip](vendor/word/README.md)、[jsQR](vendor/jsqr/README.md) 和[穗冠图标](assets/offer/LICENSE-award-wreath.md)。
