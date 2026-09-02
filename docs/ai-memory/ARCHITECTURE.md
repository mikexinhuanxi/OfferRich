# 架构与数据流

## 模块职责

| 文件 | 职责 | 修改时通常要联动 |
| --- | --- | --- |
| `resume-schema.js` | 简历字段、分区、选项、默认值和重复结构的唯一数据源 | `app.js`、`content/matcher.js`、字段测试、README |
| `attachment-schema.js` | 三类附件的存储迁移、格式限制和上传控件标识 | `app.js`、`content/content.js`、附件测试 |
| `company-bookmarks.js` | 投递记录数据模型、本地存取和状态迁移 | `app.js`、`content/floating-ui.js`、投递记录测试 |
| `index.html` / `app.js` / `styles.css` | 设置页、简历编辑、附件管理、投递记录和数据洞察 | schema、README、静态测试 |
| `background.js` | 点击插件图标后的按需注入、悬浮窗切换、AI 映射调度和不支持页面处理 | manifest、AI 权限逻辑 |
| `content/matcher.js` | 网页控件候选生成、别名/上下文匹配、重复资料展开 | schema、匹配测试 |
| `content/content.js` | 控件检测、上传后页面变化复核、区域定位/高亮、顺序执行、已有值判断、原生/组件控件填写 | matcher、附件 schema、匹配测试 |
| `content/floating-ui.js` | Shadow DOM 浮窗、拖拽缩放、自动填写控制、上传后识别复核、手动简历预览和双击填写 | matcher、content、样式/静态测试 |
| `popup/*` | 不支持页面的引导弹窗和设置页入口 | manifest、静态测试 |

## 关键数据流

1. 设置页从 `RESUME_SCHEMA` 生成编辑控件，并把简历、附件、AI 配置和投递记录保存到 `chrome.storage.local`。
2. 用户点击扩展图标后，`background.js` 只向当前标签页按需注入匹配、内容和浮窗脚本。
3. `content/content.js` 收集同源框架中的可访问控件，`content/matcher.js` 根据标签、占位文案、`name`、`id`、ARIA 和分区上下文生成匹配结果。
4. 自动填写按页面视觉顺序一次处理一个控件，滚动/高亮后写入并等待；默认保留已有值。
5. 简历附件上传后，`content.js` 比较上传前后的控件快照并观察页面重绘；确认页面更新且存在已识别内容时进入复核状态，按识别区域维护游标和高亮。
6. 复核只维护识别区域的游标、滚动和高亮，不修改页面内容；用户自行修改、删除或保留网页识别结果。
7. 用户继续操作后，重新匹配本地简历与当前页面控件，再进入原有重复分区处理和顺序填写。
8. 手动填写由选中的网页目标驱动，浮窗用同一份 schema 生成资料预览，匹配后定位具体资料行；只有双击资料按钮才执行写入。
9. 规则无法确定时，`background.js` 可调用本地代理或已授权的阿里云百炼兼容接口；映射结果在本地缓存。

## 不可破坏的契约

- 不要为手动预览维护第二套字段列表；预览必须来自 `RESUME_SCHEMA` 和 `buildProfileEntries()`。
- `date-range` 是经历日期的统一模型；当 `endDatePresent === true` 时，结束日期显示“至今”，对应条目设置 `skipAutoFill: true`。
- AI 上下文只包含字段结构和网页控件描述，不包含真实简历值；API Key 只保存在本地配置并发送到用户授权的服务地址。
