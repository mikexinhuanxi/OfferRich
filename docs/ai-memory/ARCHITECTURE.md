# 架构与数据流

1.34.1加载/构建：启动保留原数据读取与迁移；prepareView只在首次进入简历页时创建导航/表单/简历清单，切回保留草稿；投递日历首次进入初始化，renderBookmarks仅更新可见投递/分组页面。浮窗SCRIPT_FILES移除未使用的update-log.js，后台/设置页保留。教程使用16张原尺寸WebP，源JPEG不进包。scripts/release-files.json是发布白名单，自有JS/CSS仅压缩空白，完整保留vendor资源/许可证，构建与验证命令见docs/build.md。

## 模块职责

二维码拖入（1.34.0）：`background.js`在浮窗前注入`qr-core.js`与`content/qr-drop.js`，`content/floating-ui.js`绑定整个浮窗拖放接收与内联结果。`content/qr-drop.js`仅接受真实图片拖放，优先使用同页IMG.currentSrc而非外层链接、本地文件在drop事件同步取得；按任务序号忽略收起/关闭后的旧结果。`qr-background.js`读取用户拖入的图片后，用createImageBitmap/OffscreenCanvas及内置jsQR在后台解码，位图与Canvas在finally释放。网页原图无法直接读取时，仅对同页拖动来源的可见矩形执行内部本地截图裁切兜底，限定当前聚焦顶层页并在读取前后核对tab/URL；不提供截图、框选或新窗口操作。无新增权限或持久存储，远程原图读取省略凭据与referrer；识别任务仍有效时，内容脚本将去重的普通HTTP(S)链接通过OFFER_QR_DROP_OPEN交给后台，校验来源/协议/最多12项后chrome.tabs.create直接打开，首个激活、其余后台打开，无需二次点击且不依赖网页弹窗权限。结果、复制与手动链接保留，自动打开失败不重新解码或截图。资源与边界见`docs/qr-scanner.md`。

| 文件 | 职责 | 修改时通常要联动 |
| --- | --- | --- |
| `resume-schema.js` | 简历字段、分区、选项、默认值和重复结构的唯一数据源 | `app.js`、`content/matcher.js`、字段测试、README |
| `resume-library.js` | 多份简历的清单模型：存储键、归一化、旧单份简历迁移、默认简历、上锁和新建/复制/重命名/删除；本地 JSON 导入导出包络、校验和名称安全化 | `app.js`、`index.html`、简历管理测试、README |
| `attachment-schema.js` | 三类附件的存储迁移、格式限制和上传控件标识 | `app.js`、`content/content.js`、附件测试 |
| `company-bookmarks.js` | 投递记录数据模型、本地存取和状态迁移；note原文不清理，noteImages保存本地图片，所有保存检查storage.lastError | `app.js`、`content/floating-ui.js`、投递记录测试 |
| `interview-flow.js` | 设置页面试流程图的模板、节点编辑、有向连线、拖动/键盘移动、自动排版及持久草稿；只通过统一详情保存写入岗位 | `company-bookmarks.js`、`app.js`、`index.html`、流程测试 |
| `bookmark-notes.js` | 共用多行备注编辑/Markdown子集预览、剪贴板图片本地读取与按引用保存、异步草稿保护；设置页和Shadow浮窗共用 | `company-bookmarks.js`、`app.js`、`index.html`、`background.js`、`content/floating-ui.js`、备注测试 |
| `update-log.js` | 当前版本弹窗getUpdateLog、逐版本历史getReleaseHistory及待展示日志存储键 | `background.js`、`index.html`、`app.js`、版本测试 |
| `index.html` / `app.js` / `styles.css` | 设置页、简历管理、简历编辑（含起止日期双月历弹层）、附件管理、投递记录、返回顶部悬浮按钮、锁定动态提醒和顶部独立的 offer 可视化 | schema、多简历清单、README、静态测试 |
| `background.js` | 小球可选脚本注册、点击入口后的按需注入、悬浮窗切换、AI 映射调度和不支持页面处理 | manifest、AI 权限逻辑 |
| `content/floating-ball.js` / `floating-ball-settings.js` | 不读简历的轻量入口、拖动贴边与位置存储、设置页用户手势授权 | background、manifest、floating-ui、小球回归 |
| `message-protocol.js` | 后台、浮窗、旧 popup 和恢复页共用的请求/响应协议；请求期限、身份校验、异常和重复请求保护 | 两处注入清单、popup HTML、启动与协议回归 |
| `jev-mapping.js` | Jev唯一语义适配：白名单上下文、候选与提示词、概率门槛、批次及官方接口 | background、server、Jev回归 |
| `content/matcher.js` | 网页控件候选生成、别名/上下文匹配、重复资料展开 | schema、匹配测试 |
| `content/content.js` | 控件检测、分区监听/局部采集与全局匹配、上传后页面变化复核、区域定位/高亮、双端分区范围选择、顺序执行、已有值判断、原生/组件控件填写 | matcher、附件 schema、匹配测试 |
| `content/page-dom.js` | 同源 frame / 开放 Shadow DOM 扫描、所属根标签、跨文档坐标与事件 | content、floating-ui |
| `content/task-planner.js` | 动态任务合并、已尝试和已完成去重、视觉排序 | content |
| `content/control-adapters.js` | 文本、单选、多选、日期等适配器分派与统一验证依赖 | content |
| `content/site-mappings.js` | 本地字段语义记忆，按页面路径和结构失效，不保存资料值 | matcher、content |
| `content/floating-ui.js` | Shadow DOM 浮窗、拖拽缩放、自动填写控制、上传后识别复核、半自动分区/记录选择、手动简历预览和双击填写 | matcher、content、样式/静态测试 |
| `popup/*` | 不支持页面的引导弹窗和设置页入口 | manifest、静态测试 |

设置页共用顶栏在OfferRich标题下方显示版本；app.js直接读取chrome.runtime.getManifest().version，HTML不维护第二份版本号。1.22.2起顶栏布局只由styles.css管理：桌面左右等宽，中间独立min(480px,50vw)预留导航，顶栏固定64px、导航40px；<=820px统一100px双行、导航第二行38px。各页面按钮显隐不改变导航位置/宽度；profile-save-stack将保存按钮与其下方状态组合为112px宽/40px高的两行区域，非简历页整组隐藏，状态在各宽度可见、保留aria-live提示，html scrollbar-gutter:stable预留长短页面的滚动条空间，取消关于页顶栏字体覆盖；标题隐藏英文眉题并保留品牌/版本。较窄桌面精简锁定和邮箱按钮的装饰，所有功能保留；关于页剩余高度复用--app-header-height，workbench.css不覆盖共用顶栏。

1.19.0新增顶栏右侧工作邮箱入口，仅投递记录及其分组子页显示。工作邮箱单独配置，保存在chrome.storage.local的offerWorkMailbox（{email,url}），不读取或修改简历。首次点击或点击旁侧设置按钮打开原生dialog，保存邮箱地址和可选网页链接；常见域名固定映射，未知域名须填链接，校验http(s)协议并禁止URL内凭据。保存失败保留表单，成功后新标签页打开网页邮箱；账号登录由邮箱站点会话决定，不读取邮件或自动登录。无扩展API的开发环境使用同名localStorage键。

1.14.0恢复为Jev专用设置与浮窗开关。配置固定provider=jev、model=jev-latest、官方endpoint，仅API Key与启用状态由用户保存。旧配置不迁移、不外发旧凭据。后台importScripts加载jev-mapping.js，不向页面注入密钥或模型执行逻辑。

1.15.0增加顶部updates视图，沿用VIEW_META/showView、offerOptionsView及#updates恢复；getReleaseHistory提供按数字版本倒序排列的独立版本记录，1.9.0提取本版条目，原getUpdateLog累计弹窗逻辑保留。历史内容来自静态日志，早期版本补录依据仓库CHANGELOG与Git；页面渲染统一转义，不请求网络或读取简历。

## 网申登录账号（1.20.0）

- 1.32.1起因功能尚不完善，index.html暂时移除登录账号按钮、login-entry-status及login-entry.js加载；账号实现与本地数据保留，后台/自动填写注册和配置不变，便于后续恢复。以下入口描述为历史实现。

- `login-vault.js`提供HTTPS origin规范化、网站权限模式和后台专用IndexedDB账号库。账号 / 密码通过AES-GCM加密（origin作为AAD），非可导出CryptoKey同存于扩展本地；账号摘要只返回origin / username / autoFill，不返回密码。串行读写避免首次密钥创建和并发保存冲突；密码留空保留已有值。
- `login-background.js`由background末尾importScripts加载，所有消息沿用OfferMessages协议。管理读写与手动填充仅接受精确的扩展`login-accounts.html`发送者；网页只能请求自己顶层文档的自动填写，来源origin从sender.url取得，忽略网页payload的origin。
- `offerrich-login-autofill`动态脚本只注册已保存、开启且仍有权限的HTTPS网站；账号变更、启动、更新与权限变更串行重算注册。域名授权模式覆盖所有端口，但解密与填写均按完整origin严格匹配；不同子域名、端口不通用。
- `content/login-autofill.js`独立于简历引擎，登录框出现后请求后台；后台以sender.documentId定位原文档，通过隔离世界executeScript向填写器传入账号，响应只含计数和原因，不把密码返回普通网页消息。手动填写由可信窗口验证当前tab URL，再注入并绑定返回的documentId；实际写入前再次核对origin、控件身份和已有账号。
- 1.22.1起仅投递记录页工具栏可打开扩展专属账号窗口，共用顶栏 / 网页浮窗 / 分组设置不再提供入口（`login-accounts.html/css/js`，入口由`login-entry.js`接线，打开失败在投递页login-entry-status提示并恢复按钮）；密码由用户在可信窗口输入，不采集网页密码，不放入chrome.storage.local、简历或AI上下文，也不导出。普通页面不能直接读扩展origin的IndexedDB。
- 密钥与密文均在本机，无主密码、不跨设备同步；保护目标不包含已受控的设备 / 浏览器。网页登录框仍会将填写值暴露给对应站点；用户自行点击登录。

## 关键数据流

1.13.0按用户明确要求在基本信息增加独立`specialties`（特长）文本字段，位于兴趣爱好之后，共115个可匹配字段。Schema驱动编辑、保存及手动/自动条目，无单独字段列表；旧资料由makeItem/mergeStoredItem补为空值。Matcher以明确名称区分特长、兴趣爱好及自我介绍，规则、AI与旧映射共用反向含义约束。

1. 设置页从 `RESUME_EDITOR_SCHEMA` 生成编辑控件；它包含 `RESUME_SCHEMA` 的在线字段和唯一的 `CUSTOM_RESUME_SECTION` 本地分区。简历、附件、AI 配置和投递记录保存到 `chrome.storage.local`。
2. 多份简历保存在 `offerResumeProfiles`（`{ activeResumeId, defaultResumeId, items: [{ id, name, locked, createdAt, updatedAt, profile }] }`），由 `resume-library.js` 负责读写。`defaultResumeId` 决定网页填写使用哪一份，`activeResumeId` 只是设置页正在查看/编辑的一份；`offerResumeProfile` 始终保存默认简历的资料快照，设置页保存、设为默认或删除默认简历后立即同步，因此内容脚本和弹窗不需要改动。升级时若只有旧的单份快照，`ensureLibrary()` 会把它迁移成清单中的“我的简历”，并同时作为默认简历。
2a. 编辑简历页的“导出当前”从 `activeResumeId` 对应项构造 `offerrich-resume` / 版本 1 JSON 包，通过浏览器 Blob 下载到本地；“导入 JSON”先校验格式、版本和名称，再用 `mergeStoredState()` 投影到当前 schema，按 JSON 名称导入为新增未上锁简历并切换 `activeResumeId`。导入不会覆盖原清单项，不调用默认快照同步，也不读取或写入附件、AI 配置和投递记录。
3. 用户点击扩展图标或网页小球后，`background.js` 只向当前标签页按需注入匹配、内容和浮窗脚本。小球自动显示默认关闭；设置页用户手势申请可选 `http://*/*` / `https://*/*` 权限，再启用 `offerFloatingBallEnabled`。后台串行同步持久动态脚本（只含协议和小球，顶层主框架），首次开启向现有普通网页注入入口；重启恢复、关闭及权限撤销同步注册与开关。位置仅保存 `offerFloatingBallPosition` 的 side/ratio，不保存网页或资料。
4. 默认浮窗入口注入当前页面的主框架；`content/content.js` 通过 page-dom 扫描主页面、可访问同源 iframe 和开放 Shadow DOM，统一转换到主页面视觉坐标（旧 popup 保留独立 frame 选择），`content/matcher.js` 根据标签、占位文案、`name`、`id`、ARIA 和分区上下文生成匹配结果。
5. 自动填写按页面视觉顺序一次处理一个控件，高亮、必要时滚动后写入并等待；1.10.4对完整处于视口/裁切容器内的字段省略滚动等待，已验证成功且未改变结构的单字段写入更新缓存值快照，其他变化仍重扫。默认保留已有值（包括数字 0），执行和首次写入前复查。operationId / AbortController 贯穿准备、上传、控件等待、点击和写入，旧异步结果不能恢复已取消任务；手动填写不使用自动任务的取消上下文。下拉先确认面板归属，结果验证读取实际值/选中状态并检查短暂稳定与原生/ARIA 校验状态。
5a. 1.10.5由明确且不重叠的标题分区建立局部监听；根保留增删/id/for发现及外部语义/样式依赖。refreshCurrentAnalysis仅在边界可确认时重新采集dirtyScopes，复用未变字段并刷新值/坐标，仍合并整页候选执行matcher与本地/AI约束；标题、组合祖先、拓扑、跨区重复签名或无归属控件回退全扫。局部等待使用同一批分区，不被无关导航更新拖长。
6. 简历附件上传后，`content.js` 比较上传前后的稳定控件快照并等待页面重绘完成；成功上传后始终进入复核，存在新增或值变化的非空控件时按识别区域维护游标和高亮，否则保留整体检查步骤，不把空控件伪装成变化。
7. 复核只维护识别区域的游标、滚动和高亮，不修改页面内容；导航优先复用仍连接的变动控件，控件失效时才重新分析；用户自行修改、删除或保留网页识别结果。
8. 用户点击检查完成后，重新扫描整个页面；全部重复分区先从网页大标题确认资料分区，再进入严格记录绑定。开始日期、结束日期和同一记录的其他字段共享同一条本地资料；同分区已有明确证据或完全为空的网页记录可以绑定本地资料，条目不足时只在已确认的大标题区块内逐条点击“添加 / 新增”，每次重扫验证后再继续。大标题不明确、跨分区或本地没有对应记录的整段记录全部跳过，然后按视觉顺序执行。
9. 填写执行器按成功写入的原始资料键维护本次已使用集合；完成后把未成功写入且允许自动填写的资料条目返回浮窗。手动填写页左侧导航按分区显示“未用 N”，右侧对应资料行同步标记。
10. 手动填写由选中的网页目标驱动，浮窗用 `RESUME_EDITOR_SCHEMA` 和 `buildProfileEntries(..., { includeEditorOnly: true })` 生成资料预览；点击网页控件只记录待填写目标，只有直接点击控件前面的字段标题才匹配、定位并高亮具体资料行。单击资料按钮复制值，只有双击资料按钮才执行网页写入。`CUSTOM_RESUME_SECTION` 只以手动模式显式进入浮窗预览，不进入网页自动填写或 AI 上下文。
11. 用户启用并选择Jev后，规则无法确认的字段和标题通过background调用官方System One接口。白名单包含字段ID、sectionId、显示名、控件结构与选项，不包含资料值；同类字段跨多条经历合并为一个候选，解码返回可绑定资料键，由matcher决定具体记录。每批12问、最多2并发、全程25秒超时；字段/分区阈值0.88/0.92及领先差0.2，严格验证概率分布。缓存携带提示词版本、完整结构指纹和24小时有效期，最多30条，缓存写失败仍返回当前映射。上传后复核重新构建上下文；半自动保持用户指定范围与纯规则。
12. 设置页顶部将“编辑简历 / 投递记录 / offer可视化”作为三个独立视图；可视化页面从本地投递记录计算求职漏斗、趋势、阶段分布和最后的推进/流失桑基图，不加载外部图表库。
13. 投递记录看板中的卡片通过原生拖放跨阶段移动；放置后只更新记录的 `stage`，复用 `upsertBookmark()` 和 `chrome.storage.local` 保存，成功后在看板消息区提示用户。有投递链接的卡牌标题用原生链接在新标签页打开页面；点击卡片其他主体或菜单编辑会打开右侧编辑抽屉，表单覆盖基本信息、`companyType`、`applicationType`、`stage`、`phase` 和备注，保存仍复用同一套更新逻辑；新增申请和网页浮窗共用同一组分类选项。设置页的“导出表格”复用 `filterBookmarks()` 得到当前筛选结果，由 `exportBookmarksCsv()` 生成带 UTF-8 BOM 的 CSV 下载，不新增远程数据流。
13a. 1.31.0岗位详情：头栏整合卡片共用公司图标、公司/岗位/地点/状态摘要及关闭控件，dialog通过aria-label命名，表单直接从tablist开始；摘要通过bookmarkEditDrawerSummary在打开和草稿更新时安全渲染，renderBookmarkDetailIcon复用bookmarkIconMarkup和缓存→原站→首字回退，卡片与drawer均捕获load/error；同URL仅更新首字并保留已加载图像，换URL重建，打开时重新初始化，无独立正文hero块。共用drawer固定75vw宽屏，最小680px（≤900px铺满）；容器查询将概览主栏/260px侧栏和阶段分类适配为单栏/三列。`editorFormMarkup`保留一份form、两个持久顶层tabpanel：overview/interviews；information/progress/notes为overview中的data-detail-subview内部页，由概览卡片入口进入并返回，顶栏仅两个Tab。`setBookmarkDetailTab`同步顶层hidden/ARIA/tabIndex与内部页可见性，进入内部页聚焦h3，不销毁字段、备注或流程编辑器；`refreshBookmarkDetail`更新头部/当前阶段，返回概览时安全渲染草稿与本地图片。概览的bookmarkRecordHistoryMarkup由createdAt生成添加事件，并展示已保存history中的阶段/状态变更和updatedAt，时间精确到秒；草稿不生成时间线，分类图仍只高亮当前阶段，不推断已完成节点。`saveBookmarkEdit`复用原本地保存/去重/图片规则，空公司或重复岗位先显示information再聚焦。底栏常驻，初开聚焦tabindex=-1的dialog容器且仅容器隐藏outline，避免首个Tab出现默认蓝框；按钮/面板focus-visible保留，支持标签方向键/Home/End、Tab首尾循环、关闭恢复入口焦点。原文链接仅HTTP(S)且拒绝含凭据地址，文本转义，备注沿用安全Markdown；详情以OfferBookmarkNotes.mount(note,{layout:"split"})启用持久双区，reset即时回显文字/本地图片，input事件同步预览（粘图复用input），原文独立保存；新增/浮窗默认tabs保持切换模式，详情容器≤720px上下排列，两区同时可见，预览role=region/tabindex=0支持键盘滚动。历史字段兼容追加，无破坏性迁移、新权限、岗位抓取或额外远程数据流。详见docs/bookmark-detail.md，未浏览器验收。
13b. 1.31.0记录历史字段为history: { type: stage|phase, from, to, at }[]和historyStartedAt: number|null。normalizeBookmark只保留有效枚举/差异值/有效时间，读取旧数据返回空历史和null起点，不写回或推断旧阶段；upsertBookmark对新记录以当前时间建立起点，对旧记录保留已有createdAt/history/起点，只有stage/phase变化才追加事件，首次保存旧记录时建立追踪边界。同毫秒往返不去重，事件按保存顺序保留；普通资料编辑、同值和分组操作不新增变更。saveBookmarkBoardState归一化并随记录一并写入，本地Chrome和回退存储保留历史；saveBookmarkEdit/浮窗/串行看板只在成功后替换内存，菜单phase同样改为保存成功后提交，失败不留下幽灵历史。创建事件由createdAt展示，history不存简历值或备注正文，CSV与飞书字段投影不扩展。
13c. 1.31.0面试流程：interviewFlow: {nodes: {id,title,status,scheduledAt,note,x,y}[], edges: {from,to,fromPort?,toPort?}[]}；company-bookmarks导出normalizeInterviewFlow与6种状态，限50节点/200连线、ID去重、无悬空/自连/重复边、有效当地日期时间、坐标范围与字符串上限。normalizeBookmark保留流程，upsert在raw省略流程时沿用原流程。interview-flow.js在设置页company-bookmarks后/app前加载，WeakMap按DOM根维护草稿，公开mount/read与纯操作/渲染辅助；根事件委托处理创建/选择/编辑/有向连线、删除/自动布局及整节点指针捕获/键盘移动，四边中点圆球点击启动跟随指针的预览箭头，点击目标节点/圆球连接、空白/Escape取消；fromPort/toPort仅接受top/right/bottom/left，旧边自动选方向，预览不入库，SVG连接路径随坐标更新且保留指定边缘，无新库或远程请求。app注入简历单日期日历适配器，复用年月/日期导航与渲染，时分独立输入。onChange仅真实流程变更触发；详情表单默认500ms防抖自动保存，form.offerEditSave维护revision/dirty/running/saved快照与串行写入，后续修改再次保存；相同快照不重复写。自动校验不抢焦点/切页，立即保存或关闭时定位问题；关闭先flush，失败保留面板与草稿，成功保存不关闭详情。dispose移除日历外部点击监听。流程节点状态/日期独立于总体stage/phase历史，不扩展CSV/AI/飞书字段投影。详见docs/interview-flow.md，未浏览器验收。
14. 浮窗投递记录的公司识别优先读取职位页公司节点和 `JobPosting.hiringOrganization`，再从职位标题/元数据提取；招聘平台名称会被排除，无法可靠识别时保持公司字段为空，不使用 hostname 作为公司名。
14a. 自定义投递分组独立存于 `offerCompanyBookmarkGroups`，结构为 `{ id, name, color, collapsed, bookmarkIds }[]`；同一记录最多属于一组，浮窗表单通过 `data-bm-group` 回显并选择归属，打开浮窗或投递页时加载最新组；保存前重新读取记录与分组，用 `assignBookmarkGroup` 更新归属，`saveBookmarkBoardState(list, groups)` 一次写入两键，成功后才更新内存和界面。保存失败保留编辑值，重复保存受互斥标记保护；已删组 / 已删记录不覆盖，编辑保留最新地点及phase等未展示字段。记录归一化不会清掉归属。颜色为受控调色板键，旧组归一化时补色。`groups` / `#groups` 为独立设置视图，包含创建表单、默认收起的管理表单和全状态公司卡片网格；归属使用 `data-group-record` 公司按钮与 `data-group-target` 彩色大组容器，搜索保留空组接收区域，独立于看板折叠状态。设置页组容器采用独立瀑布流：`calculateBookmarkGroupMasonry` 按320px最小列宽 / 16px间距，未分组占满顶行，其余按保存顺序落到最短列；先设宽再测自然高度，以绝对定位和显式容器高度避免重叠。`ResizeObserver`观察容器与各卡片，变化合并到requestAnimationFrame，渲染时断开旧观察 / 取消旧帧；隐藏页宽度为0时跳过测量，窗口resize也触发重排。无测量时CSS多列提供回退。设置页公司拖动使用 `application/x-offerrich-group-record` 专用载荷；大组容器通过 `data-group-sort` / `application/x-offerrich-group-order` 独立排序，`reorderBookmarkGroups` 只重排数组，保持颜色 / collapsed / bookmarkIds，按目标左右半区域插入之前 / 之后。未分组不参与排序，公司拖动优先识别，名称输入 / 删除按钮不触发组拖动。`data-group-title` 打开内联 `data-group-rename` 表单，复用名称校验 / 串行保存，仅改名称时保留颜色。删除只移除分组元数据，组内记录按分组查找自然回到未分组，不写记录存储。设置页这些操作仅保存分组；创建 / 修改 / 删除 / 拖动归属和卡片点击编辑事件只委托给 `bookmarkGroupsView`，不接纳看板载荷或普通文本。 `bookmark-edit-drawer` 位于main下，与投递 / 分组视图同级，共用 `openBookmarkEditor` / `saveBookmarkEdit`；编辑抽屉自身处理submit / 关闭 / Escape，避免依赖被隐藏的投递页。设置页点击卡片直接编辑，独立拖动抑制标记在dragend / drop后的下一事件循环解除。看板组节点没有 `data-drop-group`，`bookmarkDropTarget()` 返回进度栏或专用Offer落点（见1.23.0专题），`moveBookmarkToStage(id, stage)` 无分组参数；`saveBookmarkBoardState(list)` 只写记录键，避免阶段移动覆盖分组元数据。分组操作继续串行保存，失败保留原状态。`groupBookmarks(..., { includeEmpty: true })` 保留五个看板阶段空组展示；未分组提示按当前筛选总量>=6显示并打开独立设置。删组不删记录，折叠不改变筛选、CSV或统计。未浏览器验证。
14b. 1.27.3分组拖动跳顶修复：renderBookmarkGroupRecords保留现有bookmark-assignment-grid节点及显式height，只替换组内容并更新独立空状态提示；首次创建外壳才写bookmarkGroupRecords.innerHTML。layoutBookmarkGroupMasonry先测宽高、写定位和容器最终height，最后添加is-masonry-positioned，避免绝对定位先移除文档流、布局测量将滚动夹到顶部。不捕获拖动开始的旧滚动值，不调用scrollTo，保留保存等待期间的用户滚动；最终内容真正缩短时仍遵循浏览器可滚动范围。保存失败不重绘，串行保存与观察器断开/重建规则保留。Node布局模型回归，不等于浏览器验收。
14c. 1.29.0浮窗连续收藏：`lastCollectedBookmark`仅在内存保存最近成功的ID与清理后的岗位快照；非显式编辑且岗位未变时复用该ID，岗位改变才走新增。显式编辑仍使用`editingBookmarkId`，保存成功后更新关联并通过`setBookmarkForm(saved)`回显归属；重置、进入其他记录编辑、删除关联记录时清理快照。保存失败不推进关联，原条被外部删除时拒绝复活。`findSameBookmark`按清理后忽略大小写的公司+岗位判断重复，设置页新增/编辑与浮窗共用，编辑检查排除自身ID；不同岗位独立记录，无存储结构变更或旧记录自动合并。飞书共享仍按公司去重，不变更共享范围。
14d. 1.32.0浮窗投递记录：`data-bm-tab="collect|saved"`与`data-bm-view`划分持久表单和列表，`showBookmarkTab`仅同步hidden/active、aria-selected和tabIndex，不重建内容或清理草稿。表单和列表各占剩余高度，表单不再限制65%；点击与方向键/Home/End共用切换，进入saved刷新记录并清除待删除确认，`editBookmark`回到collect并聚焦标签。内层标签使用独立属性，不混入顶层`data-tab`/`data-panel`。

15. `background.js` 在扩展更新事件中把当前版本的更新内容写入 `offerPendingUpdateLog`，随后打开设置页；`app.js` 读取并监听该记录，按当前manifest版本重新获取单版本内容后展示弹窗，兼容旧累计记录；用户确认后删除待展示记录。全部历史保留在更新日志页。

## 不可破坏的契约

- 运行时消息必须通过 `OfferMessages.request/listen`，不接受旧裸消息或网页 `postMessage`。先注入协议再注入引擎。超时只结束等待，不撤销已发送网页动作，因此不得自动重发开始、上传、删除等请求。
- 网站映射 v2 的允许字段为 version/site/route/shape/signature/field/updatedAt；普通旧规则兼容，旧规则不扩展到 SPA 路由。结构变化、90 天过期、重复签名或冲突规则不生效；记录身份继续由 matcher 确认。route 是非密码学指纹，只用于适配范围区分，不是安全凭据。
- 自动任务的原始 executionScope 只留内存；路径、查询参数或 SPA 路由变化时终止旧任务。跨域 iframe 和封闭 Shadow DOM 仍不支持。1.12.0仅为用户要求的自动小球新增全站可选权限，默认不开启；填写模块仍需用户点击入口才注入。
- 映射保存队列只在当前页面内存串行执行本地 storage 写入，最多 20 项、最多三次尝试；配额/上下文失效立即失败。队列不是跨页面事务，不跨刷新恢复，也不承载网页操作。

- 不要为手动预览维护第二套字段列表；预览必须来自 `RESUME_SCHEMA` 和 `buildProfileEntries()`。
- `offerResumeProfile` 是“默认简历”的快照键，内容脚本和弹窗只读它；多简历清单存在 `offerResumeProfiles` 里，任何保存、设为默认或删除后都必须同步快照键，不要新增第二份生效资料。
- 上锁只限制被修改（写资料、重命名、删除），`resume-library.js` 里对被锁简历的写入必须保持幂等拒绝，避免过期的防抖保存绕过 UI 禁用覆盖内容。
- `date-range` 是经历日期的统一模型；当 `endDatePresent === true` 时，结束日期显示“至今”，对应条目设置 `skipAutoFill: true`。编辑简历的起止日期由两个触发按钮打开共享双月历弹层取值，但**写回的仍是 `{ startDate, endDate, endDatePresent }` 与 `YYYY-MM-DD` 字符串**：不要改成月份粒度、不要新增字段键，否则会同时破坏网页自动填写和浮窗预览。
- 教育经历的 `educationLevel` 支持初中、高中、专科、本科、硕士、博士；初中/高中记录只暴露学校名称、学校所在城市、教育形式和 `dateRange`，学历字段作为记录类型标识保留。教育条目由 schema 的共享排序函数按开始日期升序整理，未填日期稳定放在最后，设置页和 `buildProfileEntries()` 必须复用该规则。
- 投递记录和编辑简历共用整套日历实现：`calendarCellMarkup()` / `calendarGridMarkup()` / `calendarPanelBodyMarkup()` 负责画格，`makeCalendarPanelState()` / `resetCalendarState()` / `CALENDAR_NAV_STEPS` / `shiftCalendarPanel()` / `openCalendarPanelView()` / `pickCalendarPanelMonth()` / `pickCalendarPanelYear()` / `syncCalendarPanelChrome()` / `handleCalendarPanelViewClick()` 负责状态与视图切换。投递记录与编辑简历的起止日期各持有 `{ start, end }` 面板状态，编辑简历的单个日期持有 `{ single }`；侧位 `start` / `end` / `single` 决定选中、区间高亮和置灰规则，不要再新增第四套日历逻辑。
- 编辑简历里**不允许再出现原生 `input[type="date"]`**：起止日期走 `data-resume-date-trigger` 的双月历弹层，单个日期走 `data-resume-day-trigger` 的单面板弹层（挂载容器是 `.field`，靠 `.field { position: relative }` 定位）。两种弹层互斥，收起统一走 `closeResumeDatePickers()`。
- 日历的头部与网格必须按**面板作用域**查询：先由 `grid.closest(".date-picker-panel")` 找到面板，再用 `panelElement.querySelector(...)` 取标题、星期行和装饰类；简历弹层则用 `data-resume-calendar-grid` 属性定位自己的两个网格。不要用 `document.querySelector('[data-calendar-year-label]')` 这类全局属性查询——两处弹层共用同一组 `data-calendar-year-label` / `data-calendar-month-label`，全局查询会串到另一个弹层上。`bookmarkCalendarTitles` 已因此删除，不要恢复。
- 编辑简历弹层仍在打开时才挂到当前字段的容器（起止日期是 `.date-range`，单个日期是 `.field`）、关闭即移除（简历表单由 `render()` 整体重建）；投递记录弹层是 `index.html` 里的静态节点。两者结构对齐，所以面板头部必须同时提供 `data-calendar-nav="prev|next|prev-year|next-year"`、`data-calendar-toggle="years|months"`、`data-calendar-year-label`、`data-calendar-month-label`。
- 重复经历的网页大标题是分区硬边界；日期、字段别名或已有值只能用于同一分区内的记录绑定，不能跨越教育、实习、项目、在校职务、校园活动等大标题。
- 分区标题采用受控语义别名，不要求网页标题与后台标题逐字相同；全部重复分区均可兼容主题词与“经历、经验、背景、情况、信息、履历、实践、成果”等明确组合，但不能把普通字段标签当成分区大标题。
- AI 上下文只包含字段结构和网页控件描述，不包含真实简历值；API Key 只保存在本地配置并发送到用户授权的服务地址。

## 重复经历结构模型（1.7.0）

content.js 扫描网页记录键与分区实例；matcher.js 的 repeatTargetGroups 在文档根/分区内建立记录，prepareRepeatTargetBindings 整组绑定，字段匹配再受 sourceEntryMatchesTargetBinding 约束。formStructure 输出无资料值的 Section → Record → Field 摘要供 analyze.structure 使用。规则和 AI 合并共享边界，不新增存储或注入模块。结构 key 是本次扫描身份；1.8.0 由 captureRecordHistory/recordContinuity 在本次操作内维护跨重绘证据，不依赖数组位置或 name 索引。运行时每次扫描后更新已解决快照，写入成功补充字段值，未解决扫描不覆盖旧快照。根对象身份隔离 iframe/Shadow 根的顺序变化；快照只留本地内存。


## 半自动范围（1.11.0）

- 浮窗通过 `selectSection(element)` 获取仅在当前内容脚本内有效的选择ID；标题节点、最小容器、父链、根、下一标题边界及页面执行范围只保存在引擎内存，不经过消息、存储或AI。
- `startSection(profile, { selectionId, sectionId, recordIndex?, overwrite, delay })` 验证双端选择后复用顺序引擎。`scopedEntries`收窄来源，`scopedTargets/scopedMetadata`收窄目标与标签证据；运行检查点和写入前持续验证原范围，纠正/定位/重试也沿用同一范围。
- 半自动绕过重复记录补足与附件准备，只执行当前可读取控件。保存、展开下一部分、新增下一条由用户操作；范围失效要求重新选择，不持久化待执行动作。两处进度和暂停停止共享一个运行任务。

## 1.13.5 审查修复

- resume-library.saveResumeLibrary与app.writeActiveProfileSnapshot检查chrome.runtime.lastError，localStorage错误也返回拒绝；persistProfile显示失败并继续向依赖流程传播，定时/按钮入口接住错误，旧成功状态定时器不能掩盖失败。
- deleteResume删除非当前简历前await当前资料保存，失败即退出；删除结果保存后才切换内存清单，默认快照同步保留。
- content.manualMatches独立采集并匹配，仅返回候选；finally恢复pageScan、视觉标签快照及两份标签来源WeakMap和采集计数。floating-ui标题定位调用此接口，不改latestAnalysis、分析监听及recordHistory。

## 1.17.0 弹窗序列

content.js将表单弹窗与选择列表弹层分开：顶层表单限定采集与写入范围，dialogBinding固定来源分区/记录；runDialogSequence按HC展示区入口逐次打开，runSequentially填写后waitForDialogClose等待用户保存关闭。等待状态保留暂停/停止，并在弹窗提前切换时终止；浮窗显示等待检查并保存。每个弹窗独立重建记录历史和AI结构映射，跨弹窗不复用绑定。


## 1.17.1 半自动记录进度

currentSectionScope只在startSection开始新一轮时恢复已关闭/隐藏的整条弹窗：要求相同路由、DOM根、标题及资料分区，当前唯一可见表单；通过selectSection重建范围但保留用户选择ID。validateSectionScope及运行中的检查仍拒绝旧节点/跨范围，不自动迁移正在运行的写入任务。sectionRecordSelection确认单条网页记录，empty-order状态的空白表单按分区session进度及已保存记录选择下一条；非空依赖当前证据，多个记录仍整体匹配。显式recordIndex优先，单条过滤贯穿重扫/绑定/写入。runSequentially正常完成且有写入时，无失败直接登记；部分失败则保存pending的原范围和来源序号，同表单重试保持当前条，关闭/隐藏后新表单推进。空白来源选择前复用dialogEntryPoints/dialogRecordIndexes，从唯一同根同分区展示区排除明确保存的记录，刷新后也能跳过第一条；未知/冲突记录不按数量猜测。beginOperation重置本轮绑定而保留session；路由/资料签名控制重置，状态不持久化或发AI。publicStatus的sectionRun携带recordIndex。状态仅表示已填写，不确认网站保存，取消后可指定条目重填。


## 1.21.0 飞书好友共享

- 1.32.1界面统一更名「岗位共享」，仅调整入口、标题和提示；feishu-core.js的TABLE_NAME仍为`OfferRich 好友共享 v1`，避免重复建表，不改变邀请格式、连接配置或共享字段。

- `feishu.html` / `feishu.css` / `feishu-ui.js` 是独立可信扩展页，从投递记录入口打开；`feishu-core.js` 负责配置/邀请投影、固定飞书API客户端、分页、专用表schema和比较；`feishu-service.js` 管理串行自动同步、缓存、撤回退出；`feishu-jobs.js` 管理任务接受/状态和最近操作标识查重；`feishu-background.js` 注册受信页面消息及本地投递变化监听。后台不导入简历或账号库数据，仅读取offerCompanyBookmarks。截图入口为data-shot-preview按钮，feishu-ui.js将同一脱敏资源填入原生image-preview dialog；遮罩/按钮/Esc关闭后清图与恢复焦点，run只禁用共享操作按钮，预览不受后台任务等待影响。
- `feishu-vault.js` 使用独立offerrich-feishu-vault IndexedDB存AES-GCM配置与非可导出密钥；令牌仅内存。offerFeishuCache / offerFeishuStatus / offerFeishuJob位于chrome.storage.local，不含凭证；任务仅存id/type/phase/时间/错误信息，不持久化请求载荷。只在用户连接时申请open.feishu.cn可选权限，复用现有HTTPS可选权限声明；权限撤销仅中止在途请求，后续同步先检查授权，不持久化暂停开关。
- 链接选择Base，创建或复用名为OfferRich 好友共享 v1的专用数据表，一次建6个文本字段（格式、成员标识、记录标识、成员、公司、更新时间），兼容原9字段表；普通v1邀请码只投影v/base/table/url/公开appId；1.26.0显式复制生成v3 AES-256-GCM密文配置（随机12字节IV/128位标签/版本AAD，插件共用格式密钥自动解密，无密码、不构成访问控制），含表位置和App ID/Secret、不含成员身份，兼容v1/v2旧码导入。INVITE专用消息只允许feishu.html直接调用service.invite，不经过任务持久化；普通state仍脱敏。默认共用应用：发起人创建发布并在专用表授予可管理，好友使用同一凭证无需再添加应用。UI粘贴v3后异步解密并校验再填App ID/Secret，revision与原文双重判断避免旧结果覆盖新输入，失败/未完成不允许CONNECT；v2仍同步导入，Secret进入密码框、原文本立即转为不含密钥的位置码；切换App ID时清空旧输入Secret；后台提交凭证不被邀请元数据覆盖。成员UUID在各浏览器首次连接成功后生成；同Base同表更换应用保留原UUID，不提供行级安全隔离。
- 默认不上传collected，可选shareCollected；投影只含格式/成员标识/记录标识/昵称/公司/更新时间；阶段仅用于本地共享范围筛选，不上传岗位/阶段/记录状态，旧表下次同步只清空自己受管行中已有的三列内容，不删列或改好友行。remoteRow与state缓存返回均去除岗位/进度，成功刷新以六字段投影替换旧缓存，不传备注、招聘URL、简历、附件或登录账号。完整读远端后按成员+记录ID增改删；重复受管行下次可核对清理，非受管/好友行不删；读取不完整、schema错误或本地清单丢失不执行删除。单次3,000条上限，100条一批，写失败不盲重试。
- 连接后默认自动共享，取消PAUSE消息与service.pause；旧enabled标记不再生效。同步接口只接受automatic模式选项，不支持仅拉取好友而跳过自己的同步。本地变化合并后自动上传；打开/切回共享页或手动刷新时同步自己并拉取好友变化，没有推送/常驻轮询。缓存读取不等待后台网络任务，失败不覆盖最后成功清单。连接初始化与首次同步拆成两项任务，由UI一次操作顺序完成。任务接受后立即回执，页面轮询本机状态；回执丢失只查状态不重发写入，后台重启标记中断，页面不自动恢复中断任务。受信消息仅feishu.html，常规状态只返回脱敏配置；复制结果在后台加密后仅经专用INVITE消息返回，明文不进入回复/任务/持久化记录。
- API错误只回显步骤、数字码/HTTP和格式校验后的应用/请求ID，不回显原始服务端消息；建表1254302定向提示可管理。记录列表仅在首个记录页total=0且has_more=false时允许缺失/null的items；未知或非零总数、残缺后续页仍拒绝，不生成同步计划。
- 撤回改为退出：删除前保存disconnecting=true，自动/手动同步均拒绝退出中的配置，失败或后台重启保留意图供重试；重连构建新配置并恢复共享。撤回成功清凭证与缓存，不保留只读好友连接；好友/手填行及本地投递不变。
- 使用和边界：`docs/feishu-sharing.md`。Edge确认可管理文档应用授权与专用表创建，16张截图内嵌向导；用户已反馈真实连接和同步成功。扩展页受工具策略限制，由用户点击验收；好友双端、撤回与跨浏览器重启持久化仍待完整验证。

- 旧双应用排查：Edge搜不到Chrome应用，Chrome账号能添加自己的已发布应用，但令牌被21001拒绝，双端未通过。现按用户选择改为共用一个应用，旧排查截图收为历史。共用凭证具有同一应用全部权限，不能单独按成员撤销；Secret按用户明确要求经复制按钮随完整配置提供，普通状态不泄露，不自动替换凭证，也不承诺解除平台限制。

- 21001映射FEISHU_POLICY，操作状态存policy=true；后台automatic同步及页面打开/切回刷新均停止，手动请求保留。客户端认证失败不发后续表格请求，不盲重试、不回显原始服务端响应。已通过应用发布和文档授权仍可能被账号策略拒绝，双端成功须以真实认证与同步为准。


## 本地工作台（1.22.0 / 1.24.0 / 1.25.0 / 1.27.0）

- 1.27.0 word-pdf复用工作台文件/任务状态与取消、返回/重进、清空；独立wordPreview句柄持有print/dispose，重选/重跑/切工具/关闭销毁iframe。workbench-word-core.js供页面与沙箱共用DOCX文件/ZIP中央目录资源校验；workbench-word.js按需创建不含allow-same-origin的iframe，校验event.source和job，传ArrayBuffer，仅接受ready/error，90秒超时或取消即销毁。workbench-word-preview.html在manifest sandbox中运行本地JSZip3.10.2/docx-preview0.4.1，移除External关系、拒绝HTML内容块并禁用altChunk/链接导航；CSP禁止connect/frame/object/form/base，脚本仅self，无扩展API/存储。使用base64图像/字体，销毁释放内存。导出只postMessage请求window.print，不生成Blob、不判断保存成功；按节尺寸生成命名@page，打印CSS避免裁切长内容，分页/字体/复杂排版边界见docs/workbench.md。打包新增5个Word源码/HTML/CSS文件及vendor/word完整依赖/许可。

- 1.25.0首页按文件压缩/格式转换分区，原有compress、pdf、image-pdf三张工具卡片，1.27.0新增word-pdf。compress统一PDF与图片入口，compressionType根据detectCompressionInput识别（MIME优先，缺失/通用MIME时用大小写不敏感扩展名），通过configureOptions显示PDF强度/密码或图片格式/质量/尺寸；单个PDF或一批图片，混选/多PDF拒绝且保留有效任务。重新选入有效文件清结果和密码，clear恢复未识别状态；统一入口允许多选以支持图片批次。isPdfInput/isPdfOutput按工具与识别类型路由，重进当前工具保留状态与运行保护；无新增依赖/权限/存储。
- `index.html#workbench` 通过现有 `VIEW_META` / `showView` / `offerOptionsView` 接入独立顶层视图；内部 `wb-home` 仅放工具卡片、`wb-detail` 默认隐藏，点击卡片时 `openTool` 切换到对应操作区并聚焦标题，`showToolHome` 返回卡片并恢复焦点，返回/重进同工具保留文件与结果，运行时允许重进当前工具、阻止切到另一工具；`workbench.css` 仅作用工具区，共用顶栏的尺寸与断点统一由styles.css控制。
- `workbench.js` 管理文件选择 / 拖放、参数、页面内存任务、AbortController、结果预览 URL、逐项 / ZIP 下载；`workbench-core.js` 提供页码 / 尺寸 / 输入限制、Canvas 图片编码和带 CRC32 的 UTF-8 ZIP；`workbench-pdf.js` 按需加载随扩展打包的 PDF.js 6.4.299 官方 legacy 构建、worker、CMaps、标准字体、WASM与许可证，兼容尚无Math.sumPrecise的浏览器。
- 1.24.0新增image-pdf工具，复用图片校验与compressImage编码RGB JPEG；makeImagePdf按字节计数写入PDF 1.4页面、图像流、内容流、xref与trailer，每张一页，支持A4纵/横24pt边距或96DPI图片比例。UI提供上移/下移/移除、质量与页面尺寸，全部成功后才发布单个PDF结果，首张JPEG作预览且明确非页面预览，直接下载无需ZIP；取消/单图失败/超限不发布部分PDF。无新增依赖/权限/存储，沿用30张/25MB单图/100MB输入/160MB输出与像素上限。
- PDF压缩实现（1.24.0引入，1.25.0归入compress）：makeImagePdf拆出通用makeJpegPdf(pageCount,getImage,options)，支持按页面提供JPEG/物理尺寸/留白，逐页写入且不缓存全部解码图；workbench-pdf.js的compressPdf复用renderPdfPage（三档96/.55、120/.7、150/.85），返回旋转及CropBox后的scale=1显示尺寸，输出全部页且无留白。UI共用PDF导入/密码/清理，压缩独立强度设置、100MB/200页与输出保护；首次图预览、sourceBytes比较、未缩小原Blob原名保留、其他情况单PDF下载。压缩版仅保留可见栅格内容，不保留文本/交互/签名/加密，开始前提示，失败取消不发布部分文件。
- 文件二进制直接交给本地渲染，无网络转换 API，无后台消息 / 存储 / 简历库联动；仅内存，关闭刷新清除。顶层视图切换保留运行任务和结果，切换工具 / 重选 / 再次开始会清理旧结果。PDF 不执行脚本、链接和表单动作，不启用XFA。
- PDF逐页渲染清理，取消中止载入 / 渲染，图片解码与编码完成后再响应取消且不追加结果；只为当前选中项创建结果及原图预览 URL，重选 / 清空 / 关闭释放。结果和输入数量 / 大小 / 像素边界、PNG质量与动画 / 元数据边界见 `docs/workbench.md`。
- manifest CSP 增加本地 WASM 执行，不开放 JavaScript unsafe-eval 或新增网站权限。打包须包含4个工具文件与完整vendor/pdfjs/。Node与生成文件验证不代表扩展worker / WASM / 真实下载或页面视觉验收。

## 独立 Offer 视图（1.23.0）

- tracker-count-pill数字使用固定3ch flex-basis/width与tabular-nums，计数块不收缩，Offer计数同样固定3ch，标题不换行；1至999切换不挤动分类位置。原生CSS动画使用animation-fill-mode:both保留首尾帧，直到ViewTransition销毁快照，防止old(root)在收束完成和快照移除间恢复未裁切全屏；不提前cancel动画，也不另设延迟遮罩。
- 原生切换双向复用：进入Offer使用offer-reveal，clipPath从0到最远角半径作用于new(root)；退出到三个生命周期使用offer-conceal，old(root)置于new之上，从全屏圆收束到所点标题中心0px。两个类型共用无交叉淡入/正常混合样式，动画仍620ms。启动快照前写入根元素的--offer-transition-x/y/radius；CSS keyframes在快照创建时同步具备裁切首帧，进入明确new在old上、退出old在new上，不在ready后挂载WAAPI。ready仅处理失败；完成/取消/启动失败清理临时变量，过期回调不清除新动画变量。bookmarkPhaseTransitionTarget判重允许收束中再次进入Offer，清理仅作用于自己的transition引用；普通分类之间直接切换。Offer标题及计数不设背景，仅保留字色和选中下划线。
- 整页金色由body.offer-page-active及--offer-page-background管理，复用原展示区渐变，offer-showcase透明化；renderBookmarks按可见Offer子页同步主题，showView离开时移除主题、返回时按子页恢复。switchBookmarkPhase复用原生document.startViewTransition（offer-reveal类型）与CSS keyframes的::view-transition-new(root)圆形clip-path，620ms从Offer按钮中心展开，半径到视口最远角；CSS按类型关闭默认交叉淡入与混合。不引入库、DOM克隆或逐帧循环。依据[Chrome同文档切换说明](https://developer.chrome.com/docs/web-platform/view-transitions/same-document)与[MDN圆形揭示示例](https://developer.mozilla.org/en-US/docs/Web/API/ViewTransition#examples)。
- 不支持原生API/类型选择器或开启prefers-reduced-motion时直接更新。bookmarkPhaseTransitionId阻止迟到快照更新覆盖新选择，cancelBookmarkPhaseTransition由后续分类点击和showView调用；ready失败跳过原生动效并保留目标状态，finished仅清理自己的引用。正常筛选、数据刷新及返回投递页不重复播放，离开Offer恢复原背景。
- 底层STAGE_OPTIONS保留6个阶段及stage=offer，PHASE_OPTIONS保留active/ended/archived，数据与CSV字段/computeInsights口径不变。app.js的BOOKMARK_BOARD_STAGES排除Offer，供普通看板/筛选/阶段显示使用；编辑与新增仍可选择Offer。bookmarkPhase仅作为视图状态可取offer，不写记录phase；bookmarkMatchesTab按stage归集Offer、普通视图按phase且排除Offer，计数/getVisibleBookmarks/CSV共用条件。Offer忽略隐藏的阶段筛选并保留其他筛选。
- bookmarkOffers独立容器由renderOfferShowcase/offerWheatMarkup渲染居中卡片（flex换行、容器最大1124px、卡片最大360px、每行最多3张、末行也居中），中央公司名称替换OFFER且保留转义/原链接，岗位/地点/状态/分类居中；offerWheatMarkup只生成装饰span，CSS mask读取assets/offer/award-wreath.svg（Wikimedia Commons / Indolences，Public Domain；下载原始完整双侧穗冠，运行时只补充viewBox，原文件同目录保留），一个装饰span承载全图，375:305等比、仅着金色，无旋转/镜像拼接；中央内容区66%宽，来源与授权说明同目录随包，运行时无外部素材请求。data-offer-card接入共用编辑与菜单，无分组表格/原生拖动。renderBookmarks切换容器与控件、离开Offer后清理旧节点；普通看板仍用subgrid对齐组行，is-offer-view在宽屏收回隐藏阶段筛选的网格槽位。
- 仅右侧data-offer-edge固定接收区置于bookmarkView内、贴住视口右侧，左侧无覆盖接收区，宽clamp(104px,12vw,240px)且overflow:hidden限定弧形画布；金色半透明椭圆伪元素高120vh，弧形与文案固定top:50%居中，覆盖整侧高度，图标36–48px/标题18–22px；无指针定位函数或CSS坐标写入，鼠标移动不改变弧形位置。is-dragging-card只在有效看板卡片起拖时开启显示/pointer-events；is-drag-over加深弧形，文案由“收下 Offer / 拖到这里”切为“收下 Offer / 松开即可”，清理时隐藏。CSS原生过渡，减少动态效果时禁用，不增加库或逐帧循环。
- bookmarkDropTarget只接收data-drop-stage（阶段栏/Offer页签/右侧弧形）；不再接收看板外侧/底部普通空白，bookmark-board-area仅管理容器显示、不预留底部接收空间。边缘覆盖区明确归入Offer，栏内按所在阶段。drop复用moveBookmarkToStage与串行保存，仅写记录键、保留原phase与分组；dragend/取消移除高亮和拖动状态，外部文件不显示接收区。拖入不自动切页，改阶段后按当前视图自然移入/移出。

## 投递记录网站小图标（1.22.3）

- app.js中bookmarkFaviconUrl仅接受HTTP(S)，构造扩展内置`/_favicon/`地址；bookmarkIconMarkup供看板与列表共用，底层保留原公司首字紫底，图片初始hidden且禁用原生拖动，外层保留现有点击排除标记但取消独立draggable、设置aria-hidden且不提供title，图标只展示；仅article可拖，dragstart清原生载荷并setDragImage(card,鼠标相对卡片偏移)，避免嵌套拖动仅生成图标预览；bookmarkView捕获load/error，只有成功才标记has-favicon。备注标记z-index:1，头像isolation:isolate，内部图片不遮挡备注。
- revealBookmarkFavicon读取本地接口的原始PNG字节，与一次性默认图（保留.invalid域名，只查缓存）比较，不依赖Canvas。默认图/空图/读取异常或img加载失败均由tryNextBookmarkFavicon切换原站/favicon.ico，仅一次；原站图片加载成功直接显示，跨域图片不读Canvas、不要求原站CORS。两级失败删除图片并保留首字。默认图失败清理Promise供以后重试，单次失败不阻断其他记录的原站路径。
- 原站路径通过bookmarkSiteIconUrl只保留HTTP(S) origin，不含岗位路径、查询、片段或凭据，img设置referrerpolicy=no-referrer；原始网站会收到图标图片请求，不接第三方聚合服务、不发送简历值。无记录字段变更或数据迁移，不自动访问岗位页面/执行页面脚本；无根路径图标且无浏览器缓存时不能保证获取到自定义路径图标。
- manifest声明favicon权限，不开放favicon的web_accessible_resources；boot调用checkBookmarkFaviconPermission，缺权限时在投递页提示重新加载扩展并刷新。浏览器缓存接口不主动抓站点，依据[Chrome官方说明](https://developer.chrome.com/docs/extensions/how-to/ui/favicons)及[Chromium实现](https://raw.githubusercontent.com/chromium/chromium/main/chrome/browser/extensions/favicon/favicon_util.cc)。
