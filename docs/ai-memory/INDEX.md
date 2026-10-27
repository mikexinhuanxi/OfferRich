# Offer 项目记忆索引

这是按需导入的路由表，不是完整项目说明。默认只读 `CURRENT.md`；只有问题命中触发条件时，才读取右侧专题。

| 当前问题 | 读取文件 | 重点内容 |
| --- | --- | --- |
| “这个项目是什么、现在做到哪了、下一步是什么” | [`CURRENT.md`](CURRENT.md) | 当前进度、基线、已验证与待验证边界 |
| 项目目标、范围、与 OfferLink 的区别 | [`PROJECT.md`](PROJECT.md) | 身份、数据边界、权威来源 |
| 包体、图片优化、构建、打包与发布校验 | [`../build.md`](../build.md) | 固定运行时清单、图片源/产物、版本与构建校验 |
| 修改字段、模块、数据流或注入流程 | [`ARCHITECTURE.md`](ARCHITECTURE.md) | 文件职责、模块关系、关键契约 |
| 岗位详情、面试流程图、节点与连线 | [`../bookmark-detail.md`](../bookmark-detail.md)、[`../interview-flow.md`](../interview-flow.md) | 概览内部编辑、面试图创建与本地保存边界 |
| 修改登录账号、自动填写、手动填写、匹配、附件或 AI | [`BEHAVIOR.md`](BEHAVIOR.md) | 用户可见行为和隐私边界 |
| 需要知道“为什么这样设计” | [`DECISIONS.md`](DECISIONS.md) | 已确认的长期决策及影响 |
| 遇到回归、误匹配、验证边界问题 | [`LESSONS.md`](LESSONS.md) | 已证实的失败原因与预防措施 |
| 每次改动、修改版本、准备提交或回顾历史 | [`VERSIONING.md`](VERSIONING.md)、[`CHANGELOG.md`](CHANGELOG.md) | 每次改动同步日志、同任务返工合并最终效果、跨版本修改另记、版本号与提交流程 |

## 使用规则

- 先读 `CURRENT.md` 再决定是否需要专题；不要为了“了解项目”加载全部文件。
- 专题文件只记录可复用事实，不记录完整对话。当前代码与专题冲突时，以代码和本次用户指令为准，并在确认后更新记忆。
- `CHANGELOG.md` 记录每次改动和版本历史（含未提交改动）；`CURRENT.md` 是面向下一窗口的最新快照；二者不要互相替代。
