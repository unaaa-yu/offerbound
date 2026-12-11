# M2 补充计划：自定义「What went wrong」标签

> 来源：你在 2026-12-08 提出「what went wrong 添加自定义功能」。改动超过 3 个文件，还包含一次数据库迁移，按 CLAUDE.md 需要你确认后再动手。

## 目标

- 在 QuickLog 的「What went wrong」里，除了内置的 5 个标签，还可以自己加标签，例如「忘了排序」「递归没写终止条件」。
- 新标签在弹窗里直接加：点「+ Custom」，输入名字后按 Enter，新标签立刻被选中，以后每次记录都能用。
- 在 `/log` 页可以按自定义标签筛选，表格里显示自定义标签。
- 在 `/log` 页的「Custom tags」弹窗里可以改名或删除自定义标签。删除后，用过它的记录上也会去掉这个标签，记录本身保留。

内置的 5 个标签不变，也不能删除，以后的弱点分析会依赖它们。

## 数据模型

- 新表 `error_tags`，字段：
  - `id`
  - `user_id`
  - `label`：最多 40 个字符
  - `created_at`
  
  同一用户下，标签名不区分大小写唯一，也不能和内置标签重名。每人最多 30 个。
- `practice_log_tags` 加 `error_tag_id` 列，引用 `error_tags`，删除标签时级联删除对应行。约束改为：`layer = 'error'` 时，`error_type` 和 `error_tag_id` 必须恰好有一个。
- 迁移 `drizzle/0002_custom_error_tags.sql`。`supabase/policies.sql` 给新表加和其他表一样的 RLS：只能读写自己的行。

## 改动

| 步 | 内容 | 文件 |
| --- | --- | --- |
| 1 | schema、迁移、RLS | `src/server/db/schema/practice.ts`、`drizzle/0002_*`、`supabase/policies.sql` |
| 2 | 服务层：<br>• `createErrorTag`、`renameErrorTag`、`deleteErrorTag`、`listErrorTags`<br>• `logPractice` 和 `updateLog` 接收 `customErrorTagIds`，并校验这些标签属于当前用户<br>• `listLogs` 返回自定义标签，并支持按它筛选 | `src/server/services/error-tags.service.ts`、`practice.service.ts`、`queries/logs.ts`、`actions/logs.ts` |
| 3 | QuickLog：<br>• 显示自定义标签<br>• 「+ Custom」用行内输入框新建标签，Enter 确认，Esc 取消 | `components/log/QuickLogDialog.tsx`、`QuickLogProvider.tsx`（预先加载标签） |
| 4 | `/log` 页：<br>• 筛选下拉加入自定义标签<br>• 表格显示自定义标签<br>• 「Custom tags」弹窗：改名、删除 | `app/(app)/log/page.tsx`、`components/log/{LogFilters,LogTable,ErrorTagsDialog}.tsx` |
| 5 | 测试和文档 | 见下 |

## 验证

- **集成测试**：
  - 新建、重名被拒（含与内置标签重名）、超过 30 个被拒
  - 用别人的标签 id 记录被拒
  - 删除标签后，记录保留、标签行消失
  - 按自定义标签筛选
- **e2e**：
  - 在 QuickLog 里新建「Forgot to sort」并记录一条，`/log` 显示这个标签
  - 按它筛选，结果正确
  - 改名后表格同步更新
- **全量检查**：lint、typecheck、format、unit、int、e2e。

## 交付方式

PR #3（M2）已经可以合并。这个功能我单独开一个小 PR，等 #3 合并后提交，不往 #3 里加东西。如果你更想合在 #3 里一起合并，告诉我一声就行。
