# 架构与数据流

## 模块职责

| 文件 | 职责 | 修改时通常要联动 |
| --- | --- | --- |
| `resume-schema.js` | 简历字段、分区、选项、默认值和重复结构的唯一数据源 | `app.js`、`content/matcher.js`、字段测试、README |
| `resume-library.js` | 多份简历的清单模型：存储键、归一化、旧单份简历迁移、默认简历、上锁和新建/复制/重命名/删除；本地 JSON 导入导出包络、校验和名称安全化 | `app.js`、`index.html`、简历管理测试、README |
| `attachment-schema.js` | 三类附件的存储迁移、格式限制和上传控件标识 | `app.js`、`content/content.js`、附件测试 |
| `company-bookmarks.js` | 投递记录数据模型、本地存取和状态迁移 | `app.js`、`content/floating-ui.js`、投递记录测试 |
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

设置页共用顶栏在OfferRich标题下方显示版本；app.js直接读取chrome.runtime.getManifest().version，HTML不维护第二份版本号。

1.14.0恢复为Jev专用设置与浮窗开关。配置固定provider=jev、model=jev-latest、官方endpoint，仅API Key与启用状态由用户保存。旧配置不迁移、不外发旧凭据。后台importScripts加载jev-mapping.js，不向页面注入密钥或模型执行逻辑。

1.15.0增加顶部updates视图，沿用VIEW_META/showView、offerOptionsView及#updates恢复；getReleaseHistory提供按数字版本倒序排列的独立版本记录，1.9.0提取本版条目，原getUpdateLog累计弹窗逻辑保留。历史内容来自静态日志，早期版本补录依据仓库CHANGELOG与Git；页面渲染统一转义，不请求网络或读取简历。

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
14. 浮窗投递记录的公司识别优先读取职位页公司节点和 `JobPosting.hiringOrganization`，再从职位标题/元数据提取；招聘平台名称会被排除，无法可靠识别时保持公司字段为空，不使用 hostname 作为公司名。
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
