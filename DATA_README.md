# X 长文精选｜最近五年

面向网站浏览的数据包：从 X 上筛选最近五年（约 2021-12-13 至 2026-12-13，UTC+8）有价值的长帖与 X Articles。

## 文件

| 文件 | 说明 |
| --- | --- |
| articles.json | 结构化数据：meta、categories、articles（含中文总结与全文/译文） |
| summary.md | 分类摘要清单（不含全文），便于快速浏览 |
| README.md | 本说明 |
| raw/ | 抓取与筛选过程材料 |

## 时间范围

- **开始**：2021-12-13 00:00（UTC+8）
- **结束**：2026-12-13（UTC+8）
- 文中 published_at 均为 **UTC+8**；原始 UTC 在 published_at_utc。

## 规模

- **合计**：134 篇
- **保留原「最近一年」**：45 篇（内容与 id 未改）
- **本次新增**：89 篇

## 分类

- **AI 模型与产品**：14 篇
- **AI 工具、Agent 与工作流**：45 篇
- **AI 视频与内容创作**：28 篇
- **竖屏短剧与漫剧**：3 篇
- **写作与公众号**：10 篇
- **Vibe Coding 与视觉设计**：7 篇
- **独立开发与一人公司**：9 篇
- **行业动态与观点**：18 篇

## 年份分布

- **2023**：9 篇
- **2024**：22 篇
- **2025**：26 篇
- **2026**：77 篇

## 关于 2021–2022

已用内置公开 X 读取（searchPostsAll，**未使用 user-x**）专门检索 2021-12-13 至 2022-12-31：覆盖 dotey / paulg / karpathy / levelsio / swyx 等账号，以及 ChatGPT 上线前后、独立开发、长线程关键词等查询。结果：**几乎没有**带 note_tweet/note_post 全文或 X Article 的合格长文（Twitter Blue 长帖约 2023 年才普及，X Articles 更晚）。batch1 里该时段候选多为短帖，故未收录，并非漏搜。

## 数据来源与额度

- **只用** Grok Bot 内置 connectors/x 做公开读取。
- **未使用** user-x，**不消耗用户 X API 额度**。
- 非中文长文已译为中文，原文保留在 content_original。

## 字段说明

与「最近一年」包一致：id、category、title、author_name/author_handle、published_at、lang、metrics、url、summary_zh、content_zh、content_original（非中文时）、full_text_available、is_x_article。
