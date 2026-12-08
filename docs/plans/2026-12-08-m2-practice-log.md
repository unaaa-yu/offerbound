# M2 实施计划：Practice Log

> 对应设计计划 `docs/design/2026-12-08-initial.md` 的任务 17–19。本里程碑改动超过 3 个文件，按 CLAUDE.md 需要你确认后再动手。

## 目标

做完以后可以：

- 在任何页面按 `L` 打开 QuickLog，只用键盘记一条练习：选题 → 按 1–4 选结果 → Enter 提交，30 秒内完成。
- 从 list 的题目行直接记录，题目已预填。
- 记录后题目状态自动推导：solved\_alone、with\_hint → Solved；saw\_solution、failed → Attempted。状态只升不降；Mastered 只能手动设；手动改过的状态不被新记录覆盖。
- 在 `/log` 页按日期范围、pattern、结果、错误类型筛选，分页查看，编辑或删除记录。删除或编辑后按剩余记录重算题目状态（手动改过的除外）。

不做：Today 页和「勾选任务弹出 QuickLog」（M3）、复习调度（v0.2，`logPractice` 只留一个空的 review 钩子）、LeetCode 自动同步（v0.2）。

## 顺序与文件

| 步 | 内容 | 新建或修改的文件 |
| --- | --- | --- |
| 1 | 状态推导纯函数：<br>• `deriveStatus(prev, outcome, overridden)`：overridden 时原样返回；否则取 max(prev, 结果对应状态)，结果不会给出 Mastered<br>• `recomputeProgress(logs)`：从剩余记录重算 status、attemptsCount、firstSolvedOn、lastAttemptOn | `src/server/domain/status.ts`、`tests/unit/status.test.ts` |
| 2 | 服务层（设计文档 4.3 节）：<br>• `logPractice`：校验题目存在、日期不晚于用户本地今天；写 log 和 tag；upsert `user_problems`（计数和最近练习日总会更新，status 只在未手动覆盖时更新）<br>• `updateLog`、`deleteLog`：改完后对该题调用 `recomputeProgress`<br>• 查询 `listLogs`：筛选 + keyset 分页（`practiced_on desc, logged_at desc, id`），带 tag 和题目信息 | `src/server/services/practice.service.ts`、`src/server/queries/logs.ts`、`src/server/actions/logs.ts`、`tests/integration/practice.test.ts` |
| 3 | QuickLog 弹窗和全局 provider：<br>• 题目选择框：沿用 `searchProblems`，手写 ARIA combobox（上下键选择、Enter 确认），不加新依赖<br>• 结果：4 个大按钮，键盘 1–4<br>• 用时：按题目难度取 profile 的 `estMinutes` 作默认值；尝试次数；日期（默认今天）<br>• pattern chip 默认选中题目所在 pattern；错误类型 chip；一句笔记<br>• Enter 提交，成功后 toast，并刷新当前页<br>• 快捷键 `L`：焦点在输入框、文本框或带修饰键时不触发<br>• 顶栏加「Log」按钮 | `src/components/log/{QuickLogProvider,QuickLogDialog,ProblemCombobox}.tsx`、`src/components/log/shortcut.ts`、`src/app/(app)/layout.tsx` |
| 4 | list 题目行加「Log」入口，打开预填好的 QuickLog | `src/components/lists/ListBoard.tsx` |
| 5 | `/log` 页：<br>• 筛选栏：日期范围、pattern、结果、错误类型，条件放在 URL 里<br>• 记录表：日期、题目、结果、用时、尝试次数、tag、笔记<br>• 每行可编辑（复用 QuickLog 表单的编辑模式）和删除（确认弹窗）<br>• 「Load more」分页<br>• 侧边栏加 Log 入口 | `src/app/(app)/log/page.tsx`、`src/components/log/{LogFilters,LogTable}.tsx`、`src/components/shell/nav.tsx` |
| 6 | e2e 测试和文档 | `tests/e2e/log.spec.ts`、`docs/notes/progress.md`、`docs/design/2026-12-08-initial.md` |

不加新依赖，也不需要新迁移：`practice_logs`、`practice_log_tags`、`user_problems` 在 M0 已建好。

## 关键规则

- 状态顺序：not\_started < attempted < solved < mastered。
- 结果映射：solved\_alone、with\_hint → solved；saw\_solution、failed → attempted。
- `statusOverridden = true` 时，记录、编辑、删除都不改 status，只更新计数和日期。手动设状态的入口仍是 list 里的 StatusSelect。
- `firstSolvedOn`：第一次得到 solved 结果的练习日。重算时取剩余记录里最早的那一天。
- `attemptsCount`：记录条数，不是 attempts 字段之和。
- 日期：`practicedOn` 默认取用户本地今天，可改成过去的日期，不能晚于今天。
- pattern tag 只能是 18 个 pattern 之一，错误类型只能是 5 种之一，都由 Zod 校验。
- 所有查询和写入都按 `userId` 过滤；编辑或删除别人的记录返回 NOT\_FOUND。

## 验证（每一项都附实际命令和输出）

- **单元测试**：`deriveStatus` 的映射表。性质测试：
  - 只升不降
  - overridden 时不变
  - 任意记录顺序下，`recomputeProgress` 的结果与逐条 `deriveStatus` 一致
- **集成测试**：
  - 记录后 status、计数、日期正确
  - 手动覆盖后记录不改 status
  - 删除唯一一条 solved 记录后，status 退回 attempted；删除全部记录后，退回 not\_started
  - 编辑结果后重算
  - 未来日期被拒绝
  - 别人的记录不可见、不可删
  - 筛选和分页
- **e2e**：
  - 纯键盘：L → 输入题名 → ↓ → Enter → 2 → Enter。`/log` 出现这条记录，list 里该题变为 Solved
  - 删除这条记录后，list 里该题恢复为 Not started
  - 按结果筛选
- **浏览器实操**：截图 QuickLog 和 `/log`。
- **全量检查**：lint、typecheck、format:check、unit、unit:tz、int、e2e。

## 执行中的偏差

- `logPractice`、`updateLog`、`deleteLog` 都调用同一个 `syncProgress`：从该题的全部记录重算进度，不做增量更新。没有手动覆盖时，status 只来自记录，所以结果与逐条 `deriveStatus` 相同（有性质测试），而且只有一条代码路径。
- 计划外多改了三个文件：
  - `src/server/services/settings.ts`：加了 `getEstMinutes`，给 QuickLog 提供默认用时。
  - `src/lib/format.ts`：`DIFFICULTY_CLASS` 从 `ListBoard` 移到这里，与 QuickLog、`/log` 共用。
  - `src/components/log/LogFilters.tsx`：用 `next/form` 的 GET 表单，筛选条件放在 URL 里。
- 题目选择框打开时没有默认高亮项：↓ 选第一项，直接 Enter 也选第一项。

## 风险

- 全局快捷键容易和输入冲突。只在焦点不在可编辑元素、且没有修饰键时触发，并有 e2e 覆盖。
- 手写 combobox 的可访问性。按 WAI-ARIA combobox 模式实现，用 e2e 的纯键盘路径验证。

## 完成后

开一个 PR，标题是「M2: practice log」，请你合并。
