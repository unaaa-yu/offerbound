# M1 实施计划：题库与 Lists

> 对应设计计划 `docs/design/2026-12-08-initial.md` 的任务 8–16。按 CLAUDE.md，本里程碑改动超过 3 个文件，需要你确认后再动手。

## 目标

做完以后可以：

- 从 NeetCode 150 建 list，或者建空 list 再搜题、加题。
- 在 list 里按 pattern 分组查看题目，在组内和跨组拖拽排序，刷新后顺序不变。
- 手动改题目状态。同一道题在多个 list 里的状态始终一致。
- 设置 deadline，看到配额摘要：有效天数、每日点数、剩余点数、On track / Behind / Ahead。
- 归档、删除 list，设置优先级，以及是否参与每日填充。

配额纯函数要通过需求文档里的全部 golden case。这一步还不生成每日计划，Today 页在 M3 才接上。

## 顺序与文件

| 步 | 内容 | 新建或修改的文件 |
| --- | --- | --- |
| 1 | 数据文件。题目元数据来自 neetcode-gh 的 `.problemSiteData.json`，原样存一份，再转换成三个文件：<br>• 420 道题的元数据（排除 `JavaScript` 分类）<br>• 18 个 pattern<br>• NC150 的成员和顺序<br><br>脚本里断言：<br>• NC150 = 150 题，难度分布 28 / 101 / 21<br>• 每道题的 pattern 都在 18 个之内 | `data/raw/neetcode-site.json`、`data/patterns.json`、`data/problems.neetcode.json`、`data/neetcode150.json`、`scripts/build-neetcode.ts` |
| 2 | 全量 LeetCode 抓取脚本：在你的电脑上运行，输出 `data/problems.snapshot.json`。<br>先探测 schema，分页、限速、重试，用 Zod 校验。在这里只写不跑；快照存在时，seed 会合并它。 | `scripts/fetch-leetcode.ts` |
| 3 | Seed：幂等 upsert patterns、problems、preset 题单；preset 里的 slug 查不到就失败退出。<br>新迁移：开启 `pg_trgm`，在 `problems.title` 上建 trigram 索引。<br>新命令：`pnpm db:seed` | `scripts/seed.ts`、`drizzle/0001_*.sql`、`src/server/db/schema/catalog.ts`、`package.json` |
| 4 | 排序工具：fractional-indexing key（新依赖 `fractional-indexing`，约 1 KB），提供 `keyBetween` 和批量生成 | `src/server/domain/ordering.ts` |
| 5 | 配额纯函数：`computeQuota`、`effectiveDays`，按设计文档 5.2 节实现 | `src/server/domain/quota.ts` |
| 6 | 服务层和接口（下列接口均按设计文档 4.2 节）：<br>• `createListFromPreset`、`createManualList`、`updateList`、`updateListDeadline`（重置进度基线）<br>• `archiveList`、`deleteList`、`addProblemsToList`、`removeListItem`、`reorderListItem`、`setProblemStatus`<br>• 查询：`searchProblems`（尊重 hidePremium）、`getListDetail`、`getListsOverview` | `src/server/services/list.service.ts`、`src/server/actions/lists.ts`、`src/server/queries/lists.ts`、`src/server/queries/problems.ts` |
| 7 | 界面组件：照 shadcn 源码手写这些组件，原因同 M0：<br>• `badge`、`select`、`dialog`、`dropdown-menu`、`switch`、`command`、`popover`、`sonner`（toast）<br>新依赖：对应的 Radix 包、`cmdk`、`sonner`、`@dnd-kit/core`、`@dnd-kit/sortable` | `src/components/ui/*` |
| 8 | `/lists` 页：list 卡片，显示进度、每日点数、状态、deadline，可切换是否参与每日填充；没有 list 时显示「Start with NeetCode 150」入口 | `src/app/(app)/lists/page.tsx`、`src/components/lists/ListCard.tsx` |
| 9 | `/lists/new`：Preset 和 Manual 两个 tab。NC250 的处理方式见下文「待你决定」 | `src/app/(app)/lists/new/page.tsx`、`src/components/lists/NewListForm.tsx` |
| 10 | `/lists/[id]` 详情页：<br>• 列表头：改名、`DeadlineEditor`、`QuotaSummary`<br>• 工具栏：按状态和难度筛选、分组视图或平铺视图、搜题加题<br>• `PatternGroups`：dnd-kit 实现组内和跨组拖拽<br>• `ListItemRow`、`StatusSelect`<br>• 菜单：归档、删除、优先级 | `src/app/(app)/lists/[id]/page.tsx`、`src/components/lists/{ListHeader,DeadlineEditor,QuotaSummary,ListToolbar,PatternGroups,ListItemRow,StatusSelect,ProblemSearch}.tsx` |
| 11 | 侧边栏加 Lists | `src/components/shell/nav.tsx` |
| 12 | 测试（见下文「验证」） | `tests/unit/{quota,ordering,neetcode-data}.test.ts`、`tests/integration/{seed,lists}.test.ts`、`tests/e2e/lists.spec.ts`、`tests/fixtures/seed.ts` |
| 13 | 收尾：README 写 seed 步骤；更新 progress.md 和设计计划进度 | `README.md`、`docs/notes/progress.md`、`docs/design/2026-12-08-initial.md` |

## 关键规则

- **题目 id**：用 LeetCode 的 frontend id，从 `code` 字段的前缀取，例如 `0217-contains-duplicate` 取 217。slug 从 `link` 去掉末尾的 `/` 得到。
- **状态**：存在 `user_problems` 表里，按用户和题目记录。`setProblemStatus` 会把 `statusOverridden` 设为 true。根据练习结果自动推导状态是 M2 的 `deriveStatus`。
- **配额输入**：
  - 只算这个 list 里的题。
  - 已完成指 Solved 或 Mastered。
  - `todayDonePoints` 在 M1 恒为 0，M3 接上 Today 后再填真实值。
- **deadline 变更**：在一个事务里更新 deadline，同时把 `anchorDate` 重置为今天、`anchorDonePoints` 重置为当前已完成点数。今日计划的重算是 M3 任务 22 的事，这里先留接口。
- **跨用户访问**：每个查询都带 `userId`。访问别人的 list 或 item 一律返回 `NOT_FOUND`。
- **重复加题**：跳过已在 list 里的题，返回 `{ added, skippedDuplicates }`。
- **拖拽**：先乐观更新界面，再由服务端写入 position。跨组拖拽同时更新这道题在该 list 里的 `pattern_slug`。

## 验证（每一项都附实际命令和输出）

- `pnpm lint`、`pnpm typecheck`、`pnpm format:check`。
- 单元测试：
  - `quota`：
    - 需求文档里的配额 golden case 全部覆盖：有效天数 65 和 76、每日 2.31 题 / 3 题、293 点 / 4.51 点 / 5 点、休息日配额为 0、overdue、当天配额不下降、On track 阈值、补救选项。
    - 题目难度分布从 `data/neetcode150.json` 读出来再断言，不在测试里硬编码。
    - fast-check 性质测试：剩余为 0 时配额为 0；有效天数越多，每日点数越低或不变；结果和服务器 `TZ` 无关。
  - `ordering`：生成的 key 顺序正确；连续在同一位置插入 1000 次，key 仍然有序。
- 集成测试：
  - seed 连跑两次行数不变。
  - 从 NC150 建 list 得到 150 条 item。
  - 重复加题会被跳过。
  - 跨用户访问返回 not found。
  - 同一道题在两个 list 里共享状态。
  - 改 deadline 后基线被重置。
  - 跨组拖拽后，position 和 pattern 都正确。
- e2e：
  - 从 NC150 建 list，设 deadline 2027-02-28，配额摘要显示 4.51 pts/day 和 On track。
  - 拖拽排序后刷新，顺序不变（需求场景 4）。
  - 没有 list 时显示「Start with NeetCode 150」。
- 浏览器截图：list 列表页、详情页（含配额摘要）、拖拽前后，贴在 PR 里。

## 执行中的偏差

- **NeetCode 250 已包含**：你选了用你电脑上的浏览器读取。从 neetcode.io 取到 250 题，存为 `data/raw/neetcode250.txt`；不在 NeetCode 站点数据里的 16 题，从 LeetCode GraphQL 补齐 id 和难度。不再有「数据待导入」的入口。
- **LeetCode 修正 4 处**：把站点数据里的 420 题逐一和 LeetCode 核对，修正写在 `data/raw/leetcode-overrides.json`：construct-string-from-binary-tree 改为 Medium，paint-house 标为会员题，maximum-alternating-subsequence-sum 的 id 改为 1911，add-binary 改为 Medium（以 LeetCode 为准）。因此我们的 NC250 难度分布是 59/156/35，neetcode.io 页面显示 60/155/35；NC150 仍是 28/101/21。
- **会员题**：用 preset 建 list 时，`hidePremium`（默认开）会跳过会员题，NC150 建出来是 143 题。黄金用例和 e2e 在 `hidePremium=false` 下跑，得到 150 题、4.51 pts/day。
- **组件**：筛选和搜索用原生 `<select>` 和输入框就够了，没有写 `command`、`popover`，也没有加 `cmdk`。实际新增的依赖：`@radix-ui/react-dialog`、`@radix-ui/react-dropdown-menu`、`@radix-ui/react-switch`、`sonner`、`@dnd-kit/core`、`@dnd-kit/sortable`、`@dnd-kit/utilities`、`fractional-indexing`。
- **新增迁移** `drizzle/0001_title_trgm.sql`：`pg_trgm` 扩展和题目标题的 GIN 索引。
- **全量 LeetCode 快照**：`scripts/fetch-leetcode.ts` 写好了，查询已在浏览器里验证（共 4138 题），但还没有跑。没有快照时，搜题只覆盖 436 题。

## 风险

- dnd-kit 跨组拖拽是本里程碑最复杂的交互。先实现组内排序，再加跨组。
- 手写 shadcn 组件比较多，按官方 new-york 源码照抄，不自创样式。
- `pg_trgm` 在 Supabase 上默认可用，本机 Postgres 16 也自带。

## 完成后

开一个 PR，标题是「M1: problem catalog and lists」，请你合并。
