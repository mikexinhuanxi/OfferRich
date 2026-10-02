# Microsoft Edge Add-ons 发布材料草稿

当前源码为 `1.10.6`，累计日志包含局部分区采集、监听范围收敛、成功字段缓存复用、视口内免滚动及默认100ms间隔。预期新包为 `dist/OfferRich-Edge-1.10.6.zip`（本次未生成）；下列 `1.10.3` 包为历史上传候选，未包含1.10.4/1.10.5提速及1.10.6准确性修复。

## 当前包

- 上传候选文件：`dist/OfferRich-Edge-1.10.3.zip`（已生成，未上传；历史包保留）
- 包含 `message-protocol.js`，共 26 个运行时文件；`unzip -t` 通过。
- SHA-256：`bb647754dece3de83b9f365d16c3d17bfd3f857a52e18be886d5405508925a6a`。
- Manifest：Manifest V3
- 默认语言：简体中文（清单使用硬编码中文名称和描述，当前只有一个语言版本）
- 不包含：`.git`、测试、项目记忆、`README.md`、`package.json`、`server/ai-proxy.js` 和本机配置

## Partner Center 填写建议

### Availability

- Visibility：如果希望用户能搜索到，选择 `Public`；如果先小范围测试，选择 `Hidden`。
- Markets：按目标用户选择。不要在没有确定服务范围前直接扩大市场范围。

### Properties

- Category：`Productivity`
- Website：`https://offerlink.tech/`
- Support contact：使用你实际维护的支持邮箱或支持页面；不要保留占位文字。
- Mature content：不勾选（前提是发布内容和扩展功能保持当前范围）。

### Single purpose description

帮助用户在招聘网页中按页面视觉顺序识别并填写自己维护的简历资料，同时保留用户对每项填写、附件上传和最终提交的确认权。

### Permission justification

- `activeTab`：用户点击扩展图标后，临时访问当前招聘网页，用于读取可见表单控件并在该页面执行用户发起的填写操作；不申请永久访问所有网站。
- `scripting`：在用户点击扩展图标或通过扩展弹窗确认后，注入本地内容脚本，显示悬浮窗、识别字段、滚动高亮并按顺序填写。
- `storage`：在浏览器扩展本地保存用户主动录入的简历资料、附件、投递记录、填写设置和可选 AI 配置；扩展不使用云端同步。
- `http://127.0.0.1/*`、`http://localhost/*`：仅当用户主动配置并启用本机 AI 代理时，向本机代理发送不含真实简历值的网页字段结构请求。
- `https://dashscope.aliyuncs.com/*`、`https://dashscope-intl.aliyuncs.com/*`、`https://dashscope-us.aliyuncs.com/*`、`https://coding.dashscope.aliyuncs.com/*`、`https://*.maas.aliyuncs.com/*`：仅当用户主动启用阿里云百炼 AI 语义补全并授权对应域名时，发送不含真实简历值的网页字段结构请求。

### Remote code

选择 `No, I am not using remote code`。扩展的 JavaScript、HTML 和 CSS 都打包在扩展中；AI 请求只传输数据，不下载或执行远程代码。

### Data usage

按 Partner Center 当前表单的具体选项如实勾选。建议披露的事实如下：

- 扩展会在本地处理并保存用户主动输入的个人简历资料、附件和投递记录。
- 默认不会把这些资料上传到扩展作者的服务器，也没有统计分析或广告跟踪代码。
- 用户主动启用 AI 时，扩展只发送网页大标题、字段标签、控件结构、候选选项和本地 schema 标识，不发送真实简历值；用户填写的 AI API Key 只发送给用户选择的服务端点。
- 用户主动开始附件上传或字段填写时，资料会按招聘网页自身的表单/上传行为发送给该招聘网站；扩展不会自动点击申请提交。
- 需要勾选的 Limited Use、数据披露和第三方服务选项必须与下面的隐私政策和实际部署保持一致。

### Privacy policy URL

将 [`edge-privacy-policy.md`](edge-privacy-policy.md) 的内容发布到一个无需登录即可访问的 HTTPS 页面后，把该页面 URL 填入 Partner Center。当前 `https://offerlink.tech/privacy` 路径存在，但发布前仍需确认页面实际展示的是这份扩展隐私政策，而不是只显示产品首页内容。

## 简体中文商店文案

### Extension name

OfferRich

### Short description

按招聘网页顺序识别并填写本地简历资料，支持手动单击复制、双击填写、附件上传、投递记录和可选 AI 语义补全。

### Description

OfferRich 是一款面向招聘网页的浏览器扩展，帮助你把自己维护的简历资料逐项带入网申表单。点击扩展图标后，扩展按网页从上到下识别可见字段，支持普通输入框、文本域、原生下拉框、单选框、复选框以及常见网页组件；默认保留网页中已有内容，并提供开始、暂停、继续、停止和进度提示。对于规则无法确定的字段，可以按本次填写选择 AI 进行语义辅助，但 AI 只接收网页字段结构和必要的标签信息，不接收真实简历值。

扩展还提供手动填写预览：先选中网页输入框或字段标题，扩展会定位并高亮对应的本地资料；单击资料值可复制，双击资料值后才会写入网页。设置页中的自定义信息也会显示在浮窗手动填写页，但不会参与自动填写或 AI 映射。附件简历、四六级证书和学籍在线验证报告可以保存在扩展本地，并在用户开启自动上传后按网页入口分别上传。简历上传后会先暂停，让用户检查招聘网站的识别结果，再由用户确认继续。投递记录支持收藏、阶段管理、筛选、列表和看板视图，并可把当前筛选结果一键导出为 CSV 表格。

所有资料、附件、投递记录和设置默认保存在浏览器扩展本地。投递记录可补充企业类型（如国企、私企、外企、事业编）和投递类型（如秋招、春招、日常实习、可转正实习）。扩展不会自动提交申请，最终修改、保存和提交由用户自行确认。启用 AI 或向招聘网站填写、上传资料前，请先阅读相关服务的隐私政策并确认适合自己的数据范围。

### Search terms

简历自动填写；网申自动填表；求职工具；校招；实习；简历管理；投递记录

## Certification testing notes

这是一个无需账号登录的简历表单辅助扩展。测试步骤：

1. 安装扩展并点击扩展图标，打开扩展选项，填写少量测试资料并保存。
2. 打开任意普通 `http` 或 `https` 招聘表单页面，点击扩展图标。
3. 在“自动填写”页确认识别结果，使用默认的“跳过网页中已有内容”，再点击“开始顺序填写”。
4. 也可以点击“手动填写”，先在页面中选中输入框或字段标题，再在资料预览中单击复制或双击填写对应资料值。
5. 附件上传和 AI 语义补全默认依赖用户主动配置，未配置时不影响基础字段识别和填写。

预期行为：扩展只在用户点击后处理当前页面；不会自动提交招聘申请，不会把真实简历值发送给 AI；用户关闭扩展弹窗后，正在执行的填写不会因此自动提交申请。扩展更新后会自动打开从 `1.1.0` 到 `1.10.6` 的累计更新日志；已打开页面仍运行旧脚本时会停止旧脚本并提示刷新。1.10.0 增加启动恢复入口与本地映射保存重试，1.10.1 至 1.10.3 优化填写分析缓存和间隔选项，1.10.4 接纳成功字段的纯值变化并省略视口内滚动等待，1.10.5在边界明确时局部采集并减少无关更新触发识别，边界不明仍全扫；1.10.6基于中国通号页面修复搜索/语义冲突、Phoenix选择和日期、教育记录归属；全站覆盖、上传和正式提交未验证，认证人员应使用测试资料。

## 官方流程

- [发布 Microsoft Edge 扩展](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension)
- [注册 Microsoft Edge 扩展开发者账号](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/create-dev-account)
- [Microsoft Edge Add-ons 开发者政策](https://learn.microsoft.com/en-us/legal/microsoft-edge/extensions/developer-policies)
