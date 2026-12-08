# Offerbound 实现设计方案 (design-plan.md)

> 版本：v1.0（2026-12-08）· 适用范围：v0.1 MVP 到 v0.4
> 技术栈：Next.js 15 (App Router) + TypeScript · Tailwind + shadcn/ui · dnd-kit · Recharts · Supabase (Postgres + Auth) · Drizzle ORM · Anthropic Claude API（`claude-sonnet-5-5` / `claude-haiku-5-5`）· Vercel + Vercel Cron

---

## 0. 设计原则（贯穿全文）

1. **Domain logic 是纯函数**：quota、plan 生成、SM-2、weakness scorer 和 candidate filter 都放在 `src/server/domain/`，不碰 DB，也不读系统时钟。`today` 和 `timezone` 一律由参数传入，这样它们能直接做 100% 的单元测试。
2. **日期分两种类型**：`LocalDate`（用户时区下的日历日，字符串 `YYYY-MM-DD`，对应 Postgres 的 `date`）和 `Instant`（`timestamptz`）。业务里的「哪一天」只用 `LocalDate`，绝不用 JS `Date` 的 UTC 零点去表示日历日。
3. **幂等**：DailyPlan 每个 `(user_id, date)` 只有一条，TaskItem 用 `(daily_plan_id, dedupe_key)` 唯一约束。所有生成逻辑都写成 `INSERT … ON CONFLICT DO NOTHING` 加「补差额」的形式，重复调用不会产生副作用。
4. **AI 只给建议，不写 DB**：LLM 的输出先过 Zod schema 校验，再过 problem_id 白名单校验，然后落进 `ai_list_proposal` / `recommendation` 这类「待审」表。真正修改 `list_item` 的，只有用户点击 accept 后触发的 server action。
5. **数据模型从第一天就按多用户设计**：所有业务表都带 `user_id`，每个查询都经过 `requireUser()`。目前用 email allowlist 限制为单人使用。

---

## 1. 架构总览

### 1.1 组件图

```mermaid
flowchart LR
  subgraph Browser
    UI[Next.js RSC + Client Components<br/>shadcn/ui · dnd-kit · Recharts]
  end

  subgraph Vercel
    MW[middleware.ts<br/>Supabase session refresh + allowlist]
    RSC[Server Components<br/>(read: queries/*)]
    SA[Server Actions<br/>(mutations: actions/*)]
    RH[Route Handlers<br/>/api/cron/* · /auth/callback · /api/ai/*]
    DOM[domain/* 纯函数<br/>quota · planner · sm2 · weakness · candidates]
    SVC[services/*<br/>事务编排 · write-back]
    AI[ai/*<br/>prompt builder · Claude client · validator]
    CRON[[Vercel Cron]]
  end

  subgraph Supabase
    AUTH[Supabase Auth<br/>GitHub / Google OAuth]
    PG[(Postgres<br/>Drizzle schema)]
  end

  CLAUDE[(Anthropic Messages API<br/>sonnet-5-5 / haiku-5-5)]
  LC[(LeetCode GraphQL<br/>仅 seed 脚本 / v0.4 sync)]

  UI --> MW --> RSC & SA
  UI -- OAuth --> AUTH
  RSC --> SVC
  SA --> SVC --> DOM
  SVC --> PG
  SVC --> AI --> CLAUDE
  CRON --> RH --> SVC
  RH -- /auth/callback --> AUTH
  LC -. scripts/seed-problems.ts .-> PG
```

### 1.2 请求流

- **读路径**：页面是 RSC，`await requireUser()` 之后调用 `queries/*.ts`（Drizzle select）。Today 页在读之前先调用 `ensureDailyPlan(userId, todayLocal)`，即 lazy generation，这是生成 plan 的主路径；cron 只是兜底。
- **写路径**：Client Component 通过 `useTransition` 调用 Server Action。Action 用 Zod 校验输入，调 service（Drizzle transaction），完成后 `revalidatePath('/today')` 等。乐观更新用 `useOptimistic`，主要用在 drag reorder 和完成勾选上。
- **AI 路径**：用户点「Generate list」「Re-plan」「Get recommendations」，调用 Server Action，进入 `ai/*`：先组装上下文（纯 DB 查询），再调 Claude（structured output），然后校验、落「待审」表，最后返回 proposalId，UI 跳转到 diff review 页。耗时的调用（Sonnet init/replan）放在 Route Handler `POST /api/ai/...` 里，并设置 `export const maxDuration = 60`（Pro 可以调到 300）。前端显示 progress state。
- **Cron 路径**：Vercel Cron 发起 GET `/api/cron/*`，校验 `Authorization: Bearer ${CRON_SECRET}`，遍历用户执行对应 service。

### 1.3 AI 调用点

| 功能 | 版本 | 模型 | 触发 | 输出落点 |
|---|---|---|---|---|
| List init（onboarding） | v0.2 | `claude-sonnet-5-5`, effort `medium` | onboarding 提交 | `ai_list_proposal(kind=init)`，用户 accept 后创建 list |
| Re-plan（diff） | v0.3 | `claude-sonnet-5-5`, effort `medium` | weekly cron / 手动 | `ai_list_proposal(kind=replan)` 加 `ai_proposal_change[]` |
| Trim list（落后时） | v0.3 | `claude-sonnet-5-5` | Behind banner 的选项 | `ai_list_proposal(kind=trim)` |
| Weakness recommendations | v0.2 | `claude-haiku-5-5`, effort `low` | daily cron / 手动刷新 | `recommendation(status=pending)` |
| Weekly retrospective / arXiv summary | v0.4 | `claude-haiku-5-5` | weekly cron / 添加 paper 时 | `weekly_review` / `paper.ai_summary` |

### 1.4 Cron jobs

| Path | Schedule (UTC) | 作用 |
|---|---|---|
| `/api/cron/hourly` | `0 * * * *` | 找出本地时间刚过 00:00（`local hour == 0`）的用户，执行 `ensureDailyPlan(today)`（含 carry-over）、`refreshDueReviews`、`refreshRecommendations`（v0.2，每天一次，按 `last_run_date` 去重） |
| `/api/cron/weekly` | `0 * * * 0` 等价逻辑：每小时跑一次，只处理本地时间为「周日 20:00」的用户 | v0.3 Re-plan proposal；v0.4 weekly retrospective |

> Vercel Hobby 计划的 cron 每天最多跑一次。所以 **lazy generation 才是主路径**：用户打开 Today 时 `ensureDailyPlan` 一定会执行，cron 只负责让「早上收到的提醒或 PWA 推送」能看到已经生成好的 plan。在 Pro 计划上用 hourly；在 Hobby 计划上把 cron 设为 `0 8 * * *`（UTC），按「为所有用户确保今天的 plan」执行，同样是幂等的。

---

## 2. Repo / 目录结构

```
offerbound/
├─ drizzle.config.ts
├─ vercel.json                      # crons
├─ .env.example
├─ data/
│  ├─ problems.snapshot.json        # LeetCode 题库快照（commit 进仓库）
│  ├─ neetcode150.json              # [{slug, pattern, order}]
│  ├─ neetcode250.json
│  ├─ patterns.json                 # 18 个 NeetCode pattern + 顺序 + topicTag 映射
│  └─ error-types.json
├─ scripts/
│  ├─ fetch-leetcode.ts             # 调 GraphQL，写 snapshot（手动/偶尔运行）
│  ├─ seed.ts                       # snapshot + presets → DB（幂等 upsert）
│  └─ ai-eval.ts                    # 可选：对 AI prompt 做离线评测
├─ supabase/
│  └─ policies.sql                  # RLS policies（defense in depth）
├─ src/
│  ├─ app/
│  │  ├─ (auth)/login/page.tsx
│  │  ├─ auth/callback/route.ts
│  │  ├─ (app)/layout.tsx           # Sidebar + QuickLog 全局 provider
│  │  ├─ (app)/today/page.tsx       # 首页（/ redirect → /today）
│  │  ├─ (app)/today/[date]/page.tsx  # 历史某天（只读 + reflection）
│  │  ├─ (app)/calendar/page.tsx
│  │  ├─ (app)/lists/page.tsx
│  │  ├─ (app)/lists/[id]/page.tsx
│  │  ├─ (app)/lists/new/page.tsx   # preset / manual / AI
│  │  ├─ (app)/log/page.tsx
│  │  ├─ (app)/coach/page.tsx       # recommendations + proposals 入口
│  │  ├─ (app)/coach/proposals/[id]/page.tsx  # diff review
│  │  ├─ (app)/onboarding/page.tsx
│  │  ├─ (app)/projects/page.tsx, [id]/page.tsx
│  │  ├─ (app)/papers/page.tsx, [id]/page.tsx
│  │  ├─ (app)/applications/page.tsx  # kanban
│  │  ├─ (app)/dashboard/page.tsx
│  │  ├─ (app)/settings/page.tsx
│  │  └─ api/
│  │     ├─ cron/hourly/route.ts
│  │     ├─ cron/weekly/route.ts
│  │     └─ ai/{init,replan,recommend}/route.ts
│  ├─ server/
│  │  ├─ db/
│  │  │  ├─ client.ts               # postgres-js + drizzle（prepare:false）
│  │  │  ├─ schema/                 # 每模块一个文件，index.ts re-export
│  │  │  └─ migrations/
│  │  ├─ auth.ts                    # requireUser(), getSupabaseServer()
│  │  ├─ domain/                    # 纯函数（无 IO）
│  │  │  ├─ dates.ts  quota.ts  planner.ts  sm2.ts
│  │  │  ├─ weakness.ts  candidates.ts  estimate.ts  ordering.ts
│  │  ├─ services/                  # 事务 + 编排
│  │  │  ├─ daily-plan.service.ts  task-completion.service.ts
│  │  │  ├─ list.service.ts  practice.service.ts  review.service.ts
│  │  │  ├─ coach.service.ts  project.service.ts  paper.service.ts
│  │  │  └─ application.service.ts
│  │  ├─ queries/                   # RSC 读取
│  │  ├─ actions/                   # 'use server' 入口（薄，Zod + 调 service）
│  │  └─ ai/
│  │     ├─ client.ts  prompts/  schemas.ts  validate.ts  budget.ts  context.ts
│  ├─ components/
│  │  ├─ ui/                        # shadcn
│  │  ├─ today/  lists/  log/  coach/  projects/  papers/  applications/  dashboard/
│  │  └─ shared/ (AddToTodayButton, QuickLogDialog, DeadlineEditor, EmptyState…)
│  ├─ lib/ (utils.ts, zod.ts, constants.ts)
│  └─ middleware.ts
└─ tests/
   ├─ unit/        # vitest：domain/*
   ├─ integration/ # vitest + 本地 Postgres：services/*
   ├─ e2e/         # playwright
   └─ fixtures/    # AI 响应 fixture、种子数据
```

主要依赖：`drizzle-orm`、`drizzle-kit`、`postgres`、`@supabase/ssr`、`@supabase/supabase-js`、`@anthropic-ai/sdk`、`zod`、`@date-fns/tz`、`date-fns`、`@dnd-kit/core`、`@dnd-kit/sortable`、`recharts`、`fractional-indexing`、`vitest`、`@playwright/test`、`fast-check`。

---

## 3. Postgres Schema（Drizzle 风格）

### 3.1 Enums

```ts
export const difficultyEnum      = pgEnum('difficulty', ['Easy', 'Medium', 'Hard']);
export const problemStatusEnum   = pgEnum('problem_status', ['not_started', 'attempted', 'solved', 'mastered']);
export const outcomeEnum         = pgEnum('outcome', ['solved_alone', 'with_hint', 'saw_solution', 'failed']);
export const errorTypeEnum       = pgEnum('error_type', ['no_idea', 'edge_cases', 'complexity', 'implementation_bug', 'unclear_dp_state']);
export const listSourceEnum      = pgEnum('list_source', ['preset', 'manual', 'ai']);
export const itemOriginEnum      = pgEnum('item_origin', ['preset', 'user', 'ai']);
export const weightModeEnum      = pgEnum('weight_mode', ['by_difficulty', 'uniform']);
export const logSourceEnum       = pgEnum('log_source', ['quick', 'daily_task', 'review', 'manual', 'sync']);
export const recStatusEnum       = pgEnum('rec_status', ['pending', 'accepted', 'dismissed', 'expired']);
export const proposalKindEnum    = pgEnum('proposal_kind', ['init', 'replan', 'trim']);
export const proposalStatusEnum  = pgEnum('proposal_status', ['pending', 'partially_applied', 'applied', 'discarded', 'failed']);
export const changeOpEnum        = pgEnum('change_op', ['add', 'remove', 'move']);
export const decisionEnum        = pgEnum('decision', ['pending', 'accepted', 'rejected']);
export const projectStatusEnum   = pgEnum('project_status', ['planning', 'active', 'paused', 'done', 'dropped']);
export const paperStatusEnum     = pgEnum('paper_status', ['to_read', 'skimmed', 'read', 'implemented']);
export const appStageEnum        = pgEnum('app_stage', ['wishlist', 'applied', 'oa', 'phone_screen', 'onsite', 'offer', 'rejected']);
export const taskKindEnum        = pgEnum('task_kind', ['problem', 'review', 'paper', 'project_task', 'application', 'custom']);
export const taskStatusEnum      = pgEnum('task_status', ['todo', 'done', 'skipped', 'carried']);
export const taskSourceEnum      = pgEnum('task_source', ['auto_new', 'auto_review', 'auto_application', 'carryover', 'manual']);
```

### 3.2 User / Settings

```ts
// id = auth.users.id（Supabase）。FK 用 drizzle-orm/supabase 的 authUsers。
export const profiles = pgTable('profiles', {
  id: uuid('id').primaryKey().references(() => authUsers.id, { onDelete: 'cascade' }),
  email: text('email').notNull(),
  displayName: text('display_name'),
  timezone: text('timezone').notNull().default('America/Los_Angeles'), // IANA
  dailyAvailableMinutes: integer('daily_available_minutes').notNull().default(180),
  restWeekdays: integer('rest_weekdays').array().notNull().default(sql`'{0}'`), // 0=Sun … 6=Sat
  bufferDays: integer('buffer_days').notNull().default(7),
  weightMode: weightModeEnum('weight_mode').notNull().default('by_difficulty'),
  difficultyWeights: jsonb('difficulty_weights').$type<{Easy:number;Medium:number;Hard:number}>()
                      .notNull().default({ Easy: 1, Medium: 2, Hard: 3 }),
  estMinutes: jsonb('est_minutes').$type<Record<string, number>>()   // Easy/Medium/Hard/review/paper
                      .notNull().default({ Easy: 20, Medium: 35, Hard: 50, review: 15, paper: 45 }),
  hidePremium: boolean('hide_premium').notNull().default(true),
  onboarding: jsonb('onboarding'),          // 问卷原始答案（target role、hours/day、strong/weak patterns）
  lastPlanDate: date('last_plan_date', { mode: 'string' }),
  lastRecsDate: date('last_recs_date', { mode: 'string' }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});
```

### 3.3 Problem catalog（全局，非用户数据）

```ts
export const patterns = pgTable('patterns', {
  slug: text('slug').primaryKey(),            // 'arrays-hashing', 'two-pointers', … 'dp-1d', 'dp-2d', 'bit-manipulation', 'math-geometry'
  name: text('name').notNull(),
  sortOrder: integer('sort_order').notNull(),
});

export const problems = pgTable('problems', {
  id: integer('id').primaryKey(),               // = LeetCode questionFrontendId（稳定、人类可读，也作为 AI 白名单 id）
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  difficulty: difficultyEnum('difficulty').notNull(),
  topicTags: text('topic_tags').array().notNull().default(sql`'{}'`),
  patternSlug: text('pattern_slug').references(() => patterns.slug), // NeetCode 映射优先，否则 topicTag 启发式
  patternSource: text('pattern_source').$type<'neetcode' | 'heuristic'>(),
  isPremium: boolean('is_premium').notNull().default(false),
  acRate: real('ac_rate'),
  likes: integer('likes'),
  url: text('url').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, t => [
  index('problems_pattern_diff_idx').on(t.patternSlug, t.difficulty),
  index('problems_tags_gin').using('gin', t.topicTags),
]);

export const presetLists = pgTable('preset_lists', {
  key: text('key').primaryKey(),               // 'neetcode150' | 'neetcode250'
  name: text('name').notNull(),
  version: text('version').notNull(),
});
export const presetListItems = pgTable('preset_list_items', {
  presetKey: text('preset_key').notNull().references(() => presetLists.key, { onDelete: 'cascade' }),
  problemId: integer('problem_id').notNull().references(() => problems.id),
  patternSlug: text('pattern_slug').notNull().references(() => patterns.slug),
  sortOrder: integer('sort_order').notNull(),
}, t => [primaryKey({ columns: [t.presetKey, t.problemId] })]);
```

### 3.4 Problem Lists 与每用户题目状态

> **决策**：题目状态是「用户 × 题目」维度（`user_problems`），不放在 list_item 上。同一题出现在多个 list 时状态一致；list_item 只负责成员关系和顺序。

```ts
export const userProblems = pgTable('user_problems', {
  userId: uuid('user_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  problemId: integer('problem_id').notNull().references(() => problems.id),
  status: problemStatusEnum('status').notNull().default('not_started'),
  attemptsCount: integer('attempts_count').notNull().default(0),
  firstSolvedOn: date('first_solved_on', { mode: 'string' }),
  lastAttemptOn: date('last_attempt_on', { mode: 'string' }),
  statusOverridden: boolean('status_overridden').notNull().default(false), // 用户手动设置过
}, t => [
  primaryKey({ columns: [t.userId, t.problemId] }),
  index('user_problems_status_idx').on(t.userId, t.status),
]);

export const problemLists = pgTable('problem_lists', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  source: listSourceEnum('source').notNull(),
  presetKey: text('preset_key').references(() => presetLists.key),
  deadline: date('deadline', { mode: 'string' }),             // null = 无 quota
  bufferDays: integer('buffer_days'),                          // null → profile 默认
  weightMode: weightModeEnum('weight_mode'),                   // null → profile 默认
  isActive: boolean('is_active').notNull().default(true),      // 是否参与 Daily auto-fill
  priority: integer('priority').notNull().default(0),          // 多 list 时的填充顺序
  // 进度基线：deadline 变更或创建时重置，用于 On track / Behind 计算
  anchorDate: date('anchor_date', { mode: 'string' }).notNull(),
  anchorDonePoints: real('anchor_done_points').notNull().default(0),
  archivedAt: timestamp('archived_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, t => [index('problem_lists_user_idx').on(t.userId, t.isActive)]);

export const listItems = pgTable('list_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  listId: uuid('list_id').notNull().references(() => problemLists.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull(),                            // 冗余，方便 RLS 与查询
  problemId: integer('problem_id').notNull().references(() => problems.id),
  patternSlug: text('pattern_slug').notNull().references(() => patterns.slug), // 分组用，可覆盖
  position: text('position').notNull(),                         // fractional-indexing key
  origin: itemOriginEnum('origin').notNull(),
  note: text('note'),
  addedAt: timestamp('added_at', { withTimezone: true }).defaultNow().notNull(),
}, t => [
  uniqueIndex('list_items_list_problem_uq').on(t.listId, t.problemId),
  index('list_items_order_idx').on(t.listId, t.position),
]);
```

### 3.5 Practice Log / Tags / Review

```ts
export const practiceLogs = pgTable('practice_logs', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  problemId: integer('problem_id').notNull().references(() => problems.id),
  practicedOn: date('practiced_on', { mode: 'string' }).notNull(),   // 用户本地日期
  loggedAt: timestamp('logged_at', { withTimezone: true }).defaultNow().notNull(),
  durationMin: integer('duration_min'),
  outcome: outcomeEnum('outcome').notNull(),
  attempts: integer('attempts').notNull().default(1),
  notes: text('notes'),
  source: logSourceEnum('source').notNull(),
  taskItemId: uuid('task_item_id'),                                  // 从 Today 完成时回填
  listId: uuid('list_id').references(() => problemLists.id, { onDelete: 'set null' }),
}, t => [
  index('practice_logs_user_date_idx').on(t.userId, t.practicedOn),
  index('practice_logs_user_problem_idx').on(t.userId, t.problemId),
]);

// 「Difficulty」实体：两层 taxonomy 的标签行
export const practiceLogTags = pgTable('practice_log_tags', {
  id: uuid('id').primaryKey().defaultRandom(),
  logId: uuid('log_id').notNull().references(() => practiceLogs.id, { onDelete: 'cascade' }),
  layer: text('layer').$type<'pattern' | 'error'>().notNull(),
  patternSlug: text('pattern_slug').references(() => patterns.slug),
  errorType: errorTypeEnum('error_type'),
}, t => [
  check('tag_layer_ck', sql`(${t.layer}='pattern' AND ${t.patternSlug} IS NOT NULL AND ${t.errorType} IS NULL)
                         OR (${t.layer}='error' AND ${t.errorType} IS NOT NULL AND ${t.patternSlug} IS NULL)`),
  index('plt_log_idx').on(t.logId),
]);

export const reviewSchedules = pgTable('review_schedules', {
  userId: uuid('user_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  problemId: integer('problem_id').notNull().references(() => problems.id),
  easeFactor: real('ease_factor').notNull().default(2.5),
  intervalDays: integer('interval_days').notNull().default(0),
  repetitions: integer('repetitions').notNull().default(0),
  lapses: integer('lapses').notNull().default(0),
  dueOn: date('due_on', { mode: 'string' }).notNull(),
  lastReviewedOn: date('last_reviewed_on', { mode: 'string' }),
  suspended: boolean('suspended').notNull().default(false),
}, t => [
  primaryKey({ columns: [t.userId, t.problemId] }),
  index('review_due_idx').on(t.userId, t.dueOn).where(sql`${t.suspended} = false`),
]);
```

### 3.6 AI Coach

```ts
export const recommendations = pgTable('recommendations', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  problemId: integer('problem_id').notNull().references(() => problems.id),
  patternSlug: text('pattern_slug').notNull(),
  reason: text('reason').notNull(),                       // 一句话
  weaknessScore: real('weakness_score').notNull(),
  batchId: uuid('batch_id').notNull(),                    // 同一次生成
  status: recStatusEnum('status').notNull().default('pending'),
  decidedAt: timestamp('decided_at', { withTimezone: true }),
  suppressUntil: date('suppress_until', { mode: 'string' }), // dismissed → today + 30
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, t => [
  uniqueIndex('rec_pending_uq').on(t.userId, t.problemId).where(sql`${t.status} = 'pending'`),
  index('rec_user_status_idx').on(t.userId, t.status),
]);

export const aiListProposals = pgTable('ai_list_proposals', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  listId: uuid('list_id').references(() => problemLists.id, { onDelete: 'cascade' }), // init 时为 null
  kind: proposalKindEnum('kind').notNull(),
  status: proposalStatusEnum('status').notNull().default('pending'),
  summary: text('summary'),                                // 整体 rationale
  inputHash: text('input_hash').notNull(),                 // 缓存/去重
  inputSnapshot: jsonb('input_snapshot').notNull(),        // 调试与复现
  aiCallId: uuid('ai_call_id').references(() => aiCalls.id),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, t => [index('proposal_user_idx').on(t.userId, t.status)]);

export const aiProposalChanges = pgTable('ai_proposal_changes', {
  id: uuid('id').primaryKey().defaultRandom(),
  proposalId: uuid('proposal_id').notNull().references(() => aiListProposals.id, { onDelete: 'cascade' }),
  op: changeOpEnum('op').notNull(),
  problemId: integer('problem_id').notNull().references(() => problems.id),
  patternSlug: text('pattern_slug'),
  afterProblemId: integer('after_problem_id'),             // add/move 的目标位置（插在该题之后；null=开头）
  reason: text('reason').notNull(),
  decision: decisionEnum('decision').notNull().default('pending'),
  sortOrder: integer('sort_order').notNull(),
}, t => [uniqueIndex('change_uq').on(t.proposalId, t.op, t.problemId)]);

export const aiCalls = pgTable('ai_calls', {                // 成本与审计
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull(),
  feature: text('feature').notNull(),                      // 'init' | 'replan' | 'recommend' | ...
  model: text('model').notNull(),
  inputTokens: integer('input_tokens'), outputTokens: integer('output_tokens'),
  cacheReadTokens: integer('cache_read_tokens'), cacheWriteTokens: integer('cache_write_tokens'),
  costUsd: numeric('cost_usd', { precision: 10, scale: 5 }),
  stopReason: text('stop_reason'),
  invalidIdCount: integer('invalid_id_count').default(0),
  attempt: integer('attempt').notNull().default(1),
  latencyMs: integer('latency_ms'),
  error: text('error'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, t => [index('ai_calls_user_day_idx').on(t.userId, t.createdAt)]);
```

### 3.7 Projects / Papers / Applications

```ts
export const projects = pgTable('projects', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  title: text('title').notNull(), goal: text('goal'), repoUrl: text('repo_url'),
  status: projectStatusEnum('status').notNull().default('planning'),
  targetDate: date('target_date', { mode: 'string' }),
  position: text('position').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});
export const milestones = pgTable('milestones', {
  id: uuid('id').primaryKey().defaultRandom(),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull(),
  title: text('title').notNull(), dueDate: date('due_date', { mode: 'string' }),
  position: text('position').notNull(), doneAt: timestamp('done_at', { withTimezone: true }),
});
export const projectTasks = pgTable('project_tasks', {
  id: uuid('id').primaryKey().defaultRandom(),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  milestoneId: uuid('milestone_id').references(() => milestones.id, { onDelete: 'set null' }),
  userId: uuid('user_id').notNull(),
  title: text('title').notNull(), estMinutes: integer('est_minutes'),
  position: text('position').notNull(),
  doneAt: timestamp('done_at', { withTimezone: true }),
}, t => [index('ptasks_project_idx').on(t.projectId, t.position)]);
// % complete = done tasks / total tasks（查询时计算，不存）

export const papers = pgTable('papers', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  title: text('title').notNull(), arxivId: text('arxiv_id'), url: text('url'),
  topics: text('topics').array().notNull().default(sql`'{}'`),
  status: paperStatusEnum('status').notNull().default('to_read'),
  priority: integer('priority').notNull().default(2),           // 1 高 … 3 低
  sections: jsonb('sections').$type<{ id: string; title: string; done: boolean }[]>().notNull().default([]),
  notes: text('notes'), takeaways: text('takeaways'),
  aiSummary: text('ai_summary'),                                // v0.4
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, t => [uniqueIndex('papers_arxiv_uq').on(t.userId, t.arxivId).where(sql`${t.arxivId} IS NOT NULL`)]);

export const applications = pgTable('applications', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  company: text('company').notNull(), role: text('role').notNull(), url: text('url'),
  stage: appStageEnum('stage').notNull().default('wishlist'),
  position: text('position').notNull(),                         // kanban 列内顺序
  appliedOn: date('applied_on', { mode: 'string' }),
  nextStep: text('next_step'), nextStepOn: date('next_step_on', { mode: 'string' }),
  notes: text('notes'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, t => [index('apps_next_step_idx').on(t.userId, t.nextStepOn)]);
```

### 3.8 Daily Hub

```ts
export const dailyPlans = pgTable('daily_plans', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  planDate: date('plan_date', { mode: 'string' }).notNull(),
  availableMinutes: integer('available_minutes').notNull(),     // 当天可覆盖
  generatedAt: timestamp('generated_at', { withTimezone: true }),
  generatorVersion: integer('generator_version').notNull().default(1),
  reflection: text('reflection'),
  mood: integer('mood'),                                        // 1-5
}, t => [uniqueIndex('daily_plans_user_date_uq').on(t.userId, t.planDate)]);

export const taskItems = pgTable('task_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  dailyPlanId: uuid('daily_plan_id').notNull().references(() => dailyPlans.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull(),
  kind: taskKindEnum('kind').notNull(),
  // 多态引用：类型化的可空 FK（保持引用完整性）+ dedupe_key
  problemId: integer('problem_id').references(() => problems.id),
  paperId: uuid('paper_id').references(() => papers.id, { onDelete: 'cascade' }),
  projectTaskId: uuid('project_task_id').references(() => projectTasks.id, { onDelete: 'cascade' }),
  applicationId: uuid('application_id').references(() => applications.id, { onDelete: 'cascade' }),
  listId: uuid('list_id').references(() => problemLists.id, { onDelete: 'set null' }), // auto_new 来源 list
  dedupeKey: text('dedupe_key').notNull(),          // 'problem:1' | 'review:1' | 'paper:<uuid>' | 'custom:<uuid>'
  title: text('title').notNull(),                   // 快照，防止源数据删除后无标题
  subGoal: text('sub_goal'),
  estMinutes: integer('est_minutes').notNull(),
  groupLabel: text('group_label'),                  // 'Problems' | 'Reviews' | 'Research' | 自定义
  position: text('position').notNull(),
  status: taskStatusEnum('status').notNull().default('todo'),
  source: taskSourceEnum('source').notNull(),
  pinned: boolean('pinned').notNull().default(false),   // 用户手动动过 → 重算时不删
  carryCount: integer('carry_count').notNull().default(0),
  originDate: date('origin_date', { mode: 'string' }).notNull(), // 第一次出现的日期
  carriedFromId: uuid('carried_from_id'),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  writeback: jsonb('writeback'),                    // 完成时的回写记录（用于 undo）
}, t => [
  uniqueIndex('task_items_dedupe_uq').on(t.dailyPlanId, t.dedupeKey),
  index('task_items_plan_order_idx').on(t.dailyPlanId, t.position),
  check('task_ref_ck', sql`
    (${t.kind} IN ('problem','review') AND ${t.problemId} IS NOT NULL) OR
    (${t.kind} = 'paper' AND ${t.paperId} IS NOT NULL) OR
    (${t.kind} = 'project_task' AND ${t.projectTaskId} IS NOT NULL) OR
    (${t.kind} = 'application' AND ${t.applicationId} IS NOT NULL) OR
    (${t.kind} = 'custom')`),
]);
```

**多态的决策说明**：spec 里写的是 `ref_id`。这里用「多个类型化 FK + `dedupe_key`」来实现。原因是 problem id 是 integer，其他实体是 uuid，混在一个 text 列里会失去 FK 和 cascade。`dedupe_key` 由 `buildDedupeKey(kind, ref)` 统一生成，实现「同一天同一事物只出现一次」。`problem` 和 `review` 用不同前缀，因此同一题可以同时以「新题」和「复习」的身份出现，但 planner 会主动避免这种情况。

### 3.9 RLS 与连接

- 应用服务端用 `DATABASE_URL`，即 Supabase transaction pooler 的 6543 端口，`postgres(url, { prepare: false })`。这个角色会绕过 RLS，所以**每个 query 函数的第一个参数都必须是 `userId`**。repository 层统一加 `eq(t.userId, userId)`，ESLint 自定义规则或代码审查清单要检查这一点。
- `supabase/policies.sql` 对所有业务表开启 RLS，策略是 `user_id = auth.uid()`，作为 defense in depth（防止 anon key 被误用来直接访问）。
- 迁移用 `DIRECT_URL`（5432 端口），命令是 `drizzle-kit generate` + `drizzle-kit migrate`。

---

## 4. Server API Surface

约定：Server Action 统一返回 `Result<T> = { ok: true; data: T } | { ok: false; error: string; code?: string }`；输入用 Zod 校验；ID 都是 uuid，problem 除外（int）。

### 4.1 Auth / Settings

| Action / Route | Input | Output |
|---|---|---|
| `GET /auth/callback` | `code` | 302 → `/today` 或 `/onboarding`（首次） |
| `signOut()` | — | redirect |
| `updateSettings(input)` | `{ timezone?, dailyAvailableMinutes?, restWeekdays?, bufferDays?, weightMode?, difficultyWeights?, estMinutes?, hidePremium? }` | `Profile`；改动影响 quota 的字段时触发 `recomputeToday()` |

### 4.2 Problem Lists

| Action | Input | Output |
|---|---|---|
| `createListFromPreset` | `{ presetKey, name?, deadline? }` | `{ listId }` |
| `createManualList` | `{ name, deadline? }` | `{ listId }` |
| `updateList` | `{ listId, name?, isActive?, priority?, bufferDays?, weightMode? }` | `ListSummary` |
| `updateListDeadline` | `{ listId, deadline: LocalDate \| null }` | `{ quota: QuotaResult, todayPlanDiff: { added: TaskItem[], removed: string[] } }` |
| `archiveList` / `deleteList` | `{ listId }` | `void` |
| `addProblemsToList` | `{ listId, problemIds: number[], afterItemId?: string }` | `{ added: number, skippedDuplicates: number }` |
| `removeListItem` | `{ itemId }` | `void` |
| `reorderListItem` | `{ itemId, beforeId?: string, afterId?: string, patternSlug?: string }` | `{ position }`（跨分组拖拽会改 `patternSlug`） |
| `setProblemStatus` | `{ problemId, status }` | `UserProblem`（设置 `statusOverridden=true`） |
| query `searchProblems` | `{ q, difficulty?, pattern?, limit }` | `ProblemLite[]`（title ILIKE + id 精确匹配，用 pg_trgm 索引） |
| query `getListDetail` | `{ listId }` | `{ list, groups: {pattern, items[]}[], quota: QuotaResult }` |

### 4.3 Practice Log

| Action | Input | Output |
|---|---|---|
| `logPractice` | `{ problemId, practicedOn?, durationMin?, outcome, attempts?, patternTags?: string[], errorTypes?: ErrorType[], notes?, source, taskItemId? }` | `{ log, userProblem, review?: ReviewSchedule }` |
| `updateLog` / `deleteLog` | `{ logId, … }` | 同上；删除时按剩余 log 重算 `user_problems.status`（未手动覆盖时） |
| query `listLogs` | `{ from?, to?, problemId?, pattern?, outcome?, cursor? }` | 分页 |

QuickLog modal 直接复用 `logPractice`（`source='quick'`）。

### 4.4 Daily Hub

| Action | Input | Output |
|---|---|---|
| query `getToday` | — | 内部执行 `ensureDailyPlan`；返回 `{ plan, tasks, totals: {estMinutes, available, overloaded}, carriedPrompts: TaskItem[], listStatuses: QuotaResult[] }` |
| `addToToday` | `{ kind, refId?, title?, subGoal?, estMinutes?, date? }` | `{ task, duplicate: boolean }`（撞到 dedupe 时返回已存在的 task） |
| `completeTask` | `{ taskId, payload?: CompletionPayload }` | `{ task, writeback }` |
| `uncompleteTask` | `{ taskId }` | 按 `writeback` 回滚 |
| `skipTask` / `deleteTask` | `{ taskId }` | `void` |
| `reorderTask` | `{ taskId, beforeId?, afterId?, groupLabel? }` | `{ position }` |
| `resolveCarried` | `{ taskId, action: 'keep' \| 'reschedule' \| 'drop', toDate? }` | `void` |
| `setAvailableMinutes` | `{ date, minutes }` | `DailyPlan` |
| `saveReflection` | `{ date, reflection, mood? }` | `DailyPlan` |
| query `getCalendarMonth` | `{ month: 'YYYY-MM' }` | `{ date, done, total, hasReflection }[]` |

`CompletionPayload` 是一个按 `kind` 区分的 discriminated union：

```ts
type CompletionPayload =
  | { kind: 'problem' | 'review'; outcome: Outcome; durationMin?: number; attempts?: number; errorTypes?: ErrorType[]; notes?: string }
  | { kind: 'paper'; sectionIds?: string[]; newStatus?: PaperStatus }
  | { kind: 'project_task' } | { kind: 'application'; nextStage?: AppStage; nextStep?: string; nextStepOn?: LocalDate }
  | { kind: 'custom' };
```

### 4.5 Projects / Papers / Applications

- Projects：`createProject`、`updateProject`、`deleteProject`、`createMilestone`、`updateMilestone`、`createProjectTask`、`updateProjectTask`、`toggleProjectTask`、`reorderProjectTask`。「+ Today」直接调 `addToToday({kind:'project_task', refId})`。
- Papers：`createPaper({ title?, arxivId?, url?, topics, priority })`（v0.4 填 arxivId 时自动拉取 metadata 和 summary）、`updatePaper`、`setSections`、`toggleSection`、`deletePaper`。「+ Today」带可选 `subGoal`，例如 "Read §3 Method"，以及 `sectionIds`。
- Applications（v0.2）：`createApplication`、`updateApplication`、`moveApplication({ id, stage, beforeId?, afterId? })`、`deleteApplication`。设置 `nextStepOn <= today` 时立即调用 `addToToday(kind:'application')`；未来日期由 `ensureDailyPlan` 在当天拉取。

### 4.6 AI Coach

| Route / Action | Input | Output |
|---|---|---|
| `submitOnboarding` | `{ targetRole, deadline, hoursPerDay, restWeekdays, strongPatterns[], weakPatterns[], baseline: 'neetcode150' \| 'neetcode250', notes? }` | 保存到 `profiles.onboarding`，返回 `{ next: '/coach/proposals/:id' }` |
| `POST /api/ai/init` | `{}`（读 onboarding） | `{ proposalId }` |
| `POST /api/ai/replan` | `{ listId, reason?: 'weekly' \| 'manual' \| 'trim' }` | `{ proposalId }` 或 `{ noChanges: true }` |
| `decideProposalChange` | `{ changeId, decision }` | `ProposalChange` |
| `applyProposal` | `{ proposalId, acceptAll?: boolean }` | `{ applied: number, listId }`（init 时创建 list） |
| `discardProposal` | `{ proposalId }` | `void` |
| `POST /api/ai/recommend` | `{ force?: boolean }` | `{ recommendations: Recommendation[], cached: boolean }` |
| `decideRecommendation` | `{ id, action: 'add_to_list' \| 'add_to_today' \| 'dismiss', listId? }` | `void` |

### 4.7 Cron

- `GET /api/cron/hourly`、`GET /api/cron/weekly`：header 校验 `CRON_SECRET`，返回 `{ processedUsers, errors[] }`。每个用户独立 try/catch，单个失败不影响整体。

---

## 5. Core Domain Logic

### 5.1 `domain/dates.ts`：时区安全

```ts
export type LocalDate = string & { __brand: 'LocalDate' }; // 'YYYY-MM-DD'

todayIn(tz: string, now: Date = new Date()): LocalDate        // 用 TZDate(now, tz) 取 y-m-d
toDayNumber(d: LocalDate): number                              // Date.UTC(y,m-1,d)/86400000，纯日历运算，DST 无关
fromDayNumber(n: number): LocalDate
addDays(d: LocalDate, n: number): LocalDate
diffDays(a: LocalDate, b: LocalDate): number                   // a - b
weekday(d: LocalDate): 0..6                                    // 基于 day number，不依赖运行时时区
eachDay(from: LocalDate, toInclusive: LocalDate): LocalDate[]
localHour(tz: string, now: Date): number                       // cron 判断 00:00 用
```

**规则**：所有日期算术都走 day number。只有 `todayIn` 和 `localHour` 会接触 `Date` 与时区。服务器运行时的 `TZ`（UTC）不影响任何结果。

### 5.2 `domain/quota.ts`

```ts
type Weights = { Easy: number; Medium: number; Hard: number };
interface QuotaInput {
  today: LocalDate; deadline: LocalDate | null; bufferDays: number; restWeekdays: number[];
  items: { difficulty: Difficulty; status: ProblemStatus }[];
  weights: Weights;                      // uniform 时全 1
  anchorDate: LocalDate; anchorDonePoints: number;
  todayDonePoints: number;               // 今天已完成的 new-problem 点数（避免当天重复扣）
}
interface QuotaResult {
  totalPoints: number; donePoints: number; remainingPoints: number;
  effectiveDays: number;                 // 含今天（若今天非休息日）
  rate: number;                          // remaining / effectiveDays（未取整，展示 "2.3/day"）
  todayQuotaPoints: number;              // ceil(rate)，今天应填的点数
  status: { kind: 'on_track' } | { kind: 'behind' | 'ahead'; points: number; days: number };
  offerRemedies: boolean;                // behind.days > 2
  targetDate: LocalDate | null;          // deadline - buffer
  isRestDay: boolean; overdue: boolean;
}

function effectiveDays(from: LocalDate, target: LocalDate, rest: number[]): number {
  if (diffDays(target, from) < 0) return 0;
  return eachDay(from, target).filter(d => !rest.includes(weekday(d))).length;  // O(days)，≤ 几百
}

function computeQuota(i: QuotaInput): QuotaResult {
  const w = (d) => i.weights[d];
  const done = (s) => s === 'solved' || s === 'mastered';
  total = Σ w(item.difficulty); donePts = Σ w for done items
  remaining = total - donePts
  if (!i.deadline) return { …, rate: 0, todayQuotaPoints: 0, status: on_track }
  target = addDays(i.deadline, -i.bufferDays)
  // 关键：用「今天开始时」的剩余量计算，避免完成一题后当天 quota 立刻下降
  remainingAtStartOfToday = remaining + i.todayDonePoints
  eff = effectiveDays(i.today, target, i.restWeekdays)
  if (eff === 0) → overdue=true, rate=remainingAtStartOfToday, todayQuotaPoints = isRestDay ? 0 : remainingAtStartOfToday
  rate = remainingAtStartOfToday / eff
  todayQuotaPoints = isRestDay(today) ? 0 : Math.ceil(rate - 1e-9)

  // 进度状态：基于 anchor 的线性期望
  totalEff = effectiveDays(i.anchorDate, target, rest)
  elapsedEff = effectiveDays(i.anchorDate, addDays(i.today, -1), rest)   // 截止昨天
  anchorRemaining = total - i.anchorDonePoints
  expectedDone = i.anchorDonePoints + anchorRemaining * (elapsedEff / max(totalEff,1))
  delta = donePts - expectedDone
  baseRate = anchorRemaining / max(totalEff,1)
  if (|delta| < 0.5 * baseRate) status = on_track
  else status = { kind: delta<0?'behind':'ahead', points: round(|delta|), days: round1(|delta|/baseRate) }
  offerRemedies = status.kind==='behind' && status.days > 2
}
```

**例子核对**（用于单元测试的 golden case）：today=2026-12-08，deadline=2027-02-28，buffer=7，所以 target=2027-02-21。日历日 12-08 至 02-21 共 76 天；restWeekdays=[0]（周日）时去掉 11 天，得到 65 天。NeetCode 150 用 uniform 权重时 rate = 150/65 ≈ 2.31，`todayQuotaPoints = 3`。若用 by_difficulty 权重（NC150 约 28E/101M/21H，合计 293 点）：rate 约 4.5 点/天，`todayQuotaPoints=5`。

**Remedies**（`offerRemedies` 为真时 UI 提供三个选项）：
1. Raise quota：`requiredRate = remaining / eff` 已经自动体现在 ceil 中，这里额外提供「临时 +N/day 持续 7 天」，存为 `list.quotaBoost`（v0.3 加列）。
2. Move deadline：`suggestDeadline = 让 rate ≈ baseRate 时的最早日期`，用二分搜索加 effectiveDays。
3. AI trim：调用 `POST /api/ai/replan {reason:'trim'}`。

**deadline 变更**：`updateListDeadline` 在一个事务里更新 `deadline`，重置 `anchorDate=today`、`anchorDonePoints=donePts`，然后调用 `recomputeTodayForList(listId)`（见 5.3），把 quota 结果和今日 diff 一起返回给 UI。

### 5.3 `domain/planner.ts` + `services/daily-plan.service.ts`（幂等）

纯函数部分：

```ts
interface PlannerInput {
  date: LocalDate;
  existing: TaskItemLite[];                     // 当天已有 task（可能为空）
  previousUnfinished: TaskItemLite[];           // 最近一个早于 date 的 plan 中 status='todo'
  lists: { listId; priority; quota: QuotaResult;
           orderedCandidates: { problemId; difficulty; title }[] }[];  // 按 position，已排除 solved/mastered
  dueReviews: { problemId; title; difficulty }[];                   // dueOn <= date
  applicationsDue: { applicationId; title }[];                       // nextStepOn <= date 且未处理
  weights: Weights; estMinutes: EstTable;
}
interface PlannerOutput { toInsert: NewTaskItem[]; toMarkCarried: string[] }

function planDay(i: PlannerInput): PlannerOutput {
  const keys = new Set(i.existing.map(t => t.dedupeKey)); const out = [];
  const push = (t) => { if (!keys.has(t.dedupeKey)) { keys.add(t.dedupeKey); out.push(t); } };

  // 1) carry-over（只在今天的 plan 第一次生成时有输入）
  for (t of i.previousUnfinished)
    push({ ...clone(t), source: 'carryover', carryCount: t.carryCount+1, originDate: t.originDate, carriedFromId: t.id });

  // 2) due reviews（若同题已在今日作为 problem 出现则跳过）
  for (r of i.dueReviews) if (!keys.has(`problem:${r.problemId}`)) push(reviewTask(r));

  // 3) 新题：按 list priority，每个 list 补差额
  for (l of sortBy(i.lists, 'priority')) {
    const have = sumPoints(existing ∪ out where kind='problem' && listId=l.listId && status in todo|done)
    let need = l.quota.todayQuotaPoints - have;
    for (c of l.orderedCandidates) {
      if (need <= 0) break;
      if (keys.has(`problem:${c.problemId}`) || keys.has(`review:${c.problemId}`)) continue;
      push(problemTask(c, l.listId, 'auto_new')); need -= w(c.difficulty);   // 最多超出 <1 题
    }
  }
  // 4) applications 的 next step
  for (a of i.applicationsDue) push(applicationTask(a));
  // 位置：按 group（Problems / Reviews / Carried / Other）各自 generateKeyBetween 追加到末尾
  return { toInsert: out, toMarkCarried: i.previousUnfinished.map(t => t.id) };
}
```

Service 部分：

```ts
async function ensureDailyPlan(userId, date: LocalDate): Promise<DailyPlan> {
  // 快路径：已生成且 generatorVersion 匹配 → 直接返回
  return db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${userId + date}))`); // 防并发（cron vs 页面）
    const plan = await upsertPlan(tx, userId, date);  // INSERT … ON CONFLICT (user_id, plan_date) DO NOTHING RETURNING / SELECT
    const firstGen = plan.generatedAt == null;
    const input = await loadPlannerInput(tx, userId, date, { includeCarry: firstGen });
    const { toInsert, toMarkCarried } = planDay(input);
    await tx.insert(taskItems).values(toInsert).onConflictDoNothing();  // 依赖 (plan, dedupe_key) 唯一
    if (firstGen) {
      await tx.update(taskItems).set({ status: 'carried' }).where(inArray(id, toMarkCarried));
      await tx.update(dailyPlans).set({ generatedAt: now() }).where(eq(id, plan.id));
    }
    return plan;
  });
}
```

- **幂等性来源**：advisory lock 加上 unique 约束，再加上「补差额」语义。重复调用时 `need <= 0`，不会插入任何东西。
- **非首次调用也会补**：例如用户新加了一个 list，或者今天 review 到期，第二次调用 `ensureDailyPlan` 会补进来。但 **carry-over 只在首次生成时做**。
- **跨多天未打开**：只从「最近一个早于 date 的 plan」带入 todo；中间缺失的日期不生成 plan，calendar 上显示为空。
- **`recomputeTodayForList(listId)`**（deadline、权重、休息日变化时调用）：删除今天 `source='auto_new' AND list_id=? AND status='todo' AND pinned=false AND carryCount=0` 的 task，然后重新执行 `ensureDailyPlan`。已完成、已拖动（pinned）或 carry-over 的 task 都保留。返回值是 diff。
- **Carry-over 提示**：`carryCount >= 3`（即 `today - originDate >= 3` 天）的 task 出现在 `carriedPrompts` 里，UI 弹出 Keep / Reschedule / Drop。
- **Overload 警告**：`Σ estMinutes(status=todo|done) > plan.availableMinutes` 时顶部显示 warning，并给出「Move lowest-priority to tomorrow」快捷操作，具体做法是 reschedule 最后 N 个非 pinned 的 auto task。

### 5.4 `services/task-completion.service.ts`（write-back）

```ts
async function completeTask(userId, taskId, payload?): Promise<{ task; writeback }> {
  return db.transaction(async tx => {
    const t = await getTaskForUpdate(tx, userId, taskId);  // SELECT … FOR UPDATE
    if (t.status === 'done') return { task: t, writeback: t.writeback };   // 幂等
    const today = t.planDate;  // 以 plan 日期为准（补记历史日也正确）
    let wb: Writeback;
    switch (t.kind) {
      case 'problem':
      case 'review': {
        assert(payload?.kind in {problem, review}) // UI 一定弹出 QuickLog
        const prev = await getUserProblem(tx, userId, t.problemId);
        const log = await insertLog(tx, { …payload, practicedOn: today, source: t.kind==='review'?'review':'daily_task', taskItemId: t.id, listId: t.listId });
        const nextStatus = deriveStatus(prev.status, payload.outcome); // solved_alone|with_hint → solved（不降级 mastered）；其他 → max(prev, attempted)
        await upsertUserProblem(tx, …);
        const prevReview = await getReview(tx, …);
        const nextReview = sm2Next(prevReview ?? initialReview(), outcomeToQuality(payload.outcome, t.kind), today); // v0.3 起启用
        await upsertReview(tx, nextReview);
        if (nextReview.intervalDays >= 21 && quality >= 4) suggestMastered = true;  // UI toast，不自动改
        wb = { logId: log.id, prevUserProblem: prev, prevReview };
        break;
      }
      case 'paper': {
        const prev = await getPaper(tx, t.paperId);
        const sections = markSections(prev.sections, payload?.sectionIds);
        const status = payload?.newStatus ?? inferPaperStatus(prev.status, sections); // 全部 section done → 'read'
        await updatePaper(tx, { sections, status }); wb = { prevPaper: pick(prev, 'sections','status') }; break;
      }
      case 'project_task': await setDone(tx, t.projectTaskId, now()); wb = {}; break;
      case 'application': {
        const prev = await getApplication(tx, t.applicationId);
        await updateApplication(tx, { stage: payload?.nextStage ?? prev.stage,
             nextStep: payload?.nextStep ?? null, nextStepOn: payload?.nextStepOn ?? null });
        wb = { prevApplication: pick(prev, 'stage','nextStep','nextStepOn') }; break;
      }
      case 'custom': wb = {}; break;
    }
    await tx.update(taskItems).set({ status: 'done', completedAt: now(), writeback: wb });
    return …;
  });
}
```

- `uncompleteTask` 依据 `writeback` 回滚：删除 log，恢复 user_problem、review、paper、application，task 改回 `todo`。只允许回滚当天和前一天，避免回滚链变得复杂。
- 反向同步：如果在 Problem List 或 Projects 里直接完成某个源对象，`logPractice` 或 `toggleProjectTask` 会查询今天的 plan 里有没有对应 dedupeKey 的 todo task，有就一并标为 done（`writeback={ linkedLogId }`）。这样 Today 不会和源数据不一致。

### 5.5 `domain/sm2.ts`

```ts
interface ReviewState { easeFactor: number; intervalDays: number; repetitions: number; lapses: number; dueOn: LocalDate; lastReviewedOn?: LocalDate }
const QUALITY: Record<Outcome, 0|1|2|3|4|5> = { solved_alone: 5, with_hint: 3, saw_solution: 2, failed: 1 };
// solved_alone 但 duration > 1.5×估时 → 4

function sm2Next(s: ReviewState, q: number, today: LocalDate): ReviewState {
  let { easeFactor: ef, repetitions: n, intervalDays: I, lapses } = s;
  if (q < 3) { n = 0; I = 1; lapses++; }
  else {
    n += 1;
    I = n === 1 ? 1 : n === 2 ? 3 : Math.round(I * ef);   // 面试场景：1 → 3 → I·EF（比经典 1/6 更密）
  }
  ef = Math.max(1.3, ef + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)));
  I = Math.min(I, 60);                                     // 上限：deadline 前至少复习到
  return { easeFactor: ef, intervalDays: I, repetitions: n, lapses, dueOn: addDays(today, I), lastReviewedOn: today };
}
function initialReview(today): ReviewState  // 首次 log 时创建，然后立即 sm2Next
```

- 截止前压缩：如果 `dueOn > list.deadline - 2`，就 clamp 到 `deadline - 2`，保证考前最后一轮覆盖。
- Reviews 不计入新题 quota，但会计入 `estMinutes` 总和。

### 5.6 `domain/weakness.ts`

```ts
const W: Record<Outcome, number> = { failed: 3, saw_solution: 2, with_hint: 1, solved_alone: 0 };
const TAU = 14;
interface WeaknessScore { patternSlug: string; score: number; attempts: number; topErrors: { type: ErrorType; score: number }[]; recentDifficulty: Difficulty }

function scoreWeakness(logs: { practicedOn; outcome; patternSlugs: string[]; errorTypes: ErrorType[]; difficulty }[],
                       today: LocalDate, horizonDays = 90): WeaknessScore[] {
  for log in logs where diffDays(today, log.practicedOn) <= horizonDays:
    decay = Math.exp(-diffDays(today, log.practicedOn) / TAU)
    contrib = W[log.outcome] * decay
    for p in log.patternSlugs (fallback: problem.patternSlug):  // pattern 层标签优先，否则题目自带 pattern
      acc[p].score += contrib; acc[p].attempts++
      for e in log.errorTypes: acc[p].errors[e] += contrib
      track difficulty of contributing logs (加权众数) → recentDifficulty
  return sort desc by score
}
function topWeaknesses(scores, k = 3, minScore = 1.0) // 取 top 2–3，且 score ≥ 阈值；不足 2 个时只返回达到阈值的
```

### 5.7 `domain/candidates.ts`（规则过滤）

```ts
interface CandidateQueryCtx { weak: WeaknessScore[]; userSolvedIds: Set<number>; inActiveListIds: Set<number>;
  pendingRecIds: Set<number>; suppressedIds: Set<number>;  // dismissed 且 suppressUntil > today
  hidePremium: boolean; neetcode250Ids: Set<number> }

// SQL 预取：每个弱 pattern 拉 ≤ 80 题（pattern 匹配，或 topicTags 映射到该 pattern）
function filterCandidates(pool: ProblemLite[], ctx, opts = { perPattern: 15, min: 30, max: 50 }): Candidate[] {
  for w of ctx.weak:
    maxDiff = w.recentDifficulty === 'Hard' ? 'Medium'   // 在 Hard 上挣扎 → 推 Medium 巩固
            : w.recentDifficulty                         // Medium 上挣扎 → Easy/Medium
    list = pool.filter(p => p.patternSlug === w.patternSlug
                         && !ctx.userSolvedIds.has(p.id) && !ctx.pendingRecIds.has(p.id)
                         && !ctx.suppressedIds.has(p.id) && !(ctx.hidePremium && p.isPremium)
                         && rank(p.difficulty) <= rank(maxDiff))
    sort by: inNeetcode250 desc, notInActiveList desc（优先新题）, |rank(diff)-rank(maxDiff)| asc, acRate desc, likes desc
    take perPattern（按 weak score 比例分配名额，总数 clamp 到 [min,max]）
  若总数 < min：放宽一级（允许同 pattern 的相邻 topicTag，或 maxDiff+1）
  return candidates with { id, title, difficulty, patternSlug, acRate }
}
```

候选为空时（例如该 pattern 已经全部做完），跳过 LLM，UI 显示 "No fresh problems for X — try reviews"。

---

## 6. AI 集成

### 6.1 Client 与通用约定（`src/server/ai/client.ts`）

- SDK 用 `@anthropic-ai/sdk`，只在服务端使用（`import 'server-only'`）。
- 结构化输出用 `client.messages.parse({ …, output_config: { format: zodOutputFormat(Schema), effort } })`（`zodOutputFormat` 来自 `@anthropic-ai/sdk/helpers/zod`），读取 `response.parsed_output`，值为 null 时视为失败。
  - 不使用 forced `tool_choice`（`any` / `tool`）：`claude-sonnet-5-5` 会对它返回 400。需要 JSON 输出时一律走 `output_config.format`。
  - 不传 `temperature` 等 sampling 参数（这两个模型拒绝非默认值）。
  - thinking 用默认的 adaptive，不传 `disabled`。用 `effort` 控制成本：Sonnet init/replan 用 `medium`，Haiku recommend 用 `low`。
- 每次调用后检查 `stop_reason`：
  - `refusal` → 记录到 `ai_calls`，返回友好错误。对 Sonnet 5.5 启用 server-side fallback（beta `server-side-fallback-2026-07-01` + `fallbacks: "default"`），走 `client.beta.messages`；如果 beta 路径和 `parse` 的组合不顺手，就退回自写的一次重试。
  - `max_tokens` → 用更大的 `max_tokens` 重试一次。
- SDK 默认 `maxRetries: 2` 已经覆盖 429/5xx 和网络错误，不要再写一层 HTTP 重试。业务层只对「校验失败」做重试，见 6.5。
- `timeout`：Sonnet 90s，Haiku 30s（TS SDK 的单位是毫秒）。
- 封装为：

```ts
async function callStructured<T>(opts: {
  feature: 'init' | 'replan' | 'trim' | 'recommend' | 'retro' | 'paper_summary';
  model: 'claude-sonnet-5-5' | 'claude-haiku-5-5';
  effort: 'low' | 'medium';
  system: TextBlockParam[];     // 稳定部分带 cache_control
  messages: MessageParam[];
  schema: ZodType<T>;
  maxTokens: number;
  userId: string;
}): Promise<{ data: T; usage; aiCallId: string }>
```

### 6.2 Prompt 结构与 caching

请求按「稳定在前、易变在后」排列：

```
system[0]  角色与硬规则（固定文本）                         ← cache_control: ephemeral
system[1]  Problem catalog 子集（固定排序的紧凑表）         ← cache_control: ephemeral（1h TTL 用于 init/replan 多轮）
messages[0].user  本次上下文（JSON）：用户画像、list 当前状态、weakness、进度、日期
```

硬规则示例（system[0] 节选）：

```
You are a coding-interview study planner. You may ONLY reference problems by the integer `id`
that appears in the CATALOG section. Never invent ids, titles, or URLs. If no suitable problem
exists in the catalog, return fewer items. Output must match the provided JSON schema.
Keep each reason to one sentence (<= 20 words), specific to the user's data.
```

Catalog 表格式，每行约 12 token，按 id 升序，保证字节稳定：

```
id|title|diff|pattern|nc   (nc = 150/250/-)
1|Two Sum|E|arrays-hashing|150
...
```

- **Init**：catalog = NeetCode 250，再加上每个弱 pattern 补 40 道高 acRate 的非 NeetCode 题，总共约 400–500 行，约 6k tokens，缓存后成本可以忽略。
- **Replan**：catalog = 当前 list 的题，加上 NeetCode 250 中不在 list 里的题，再加上弱 pattern 的候选。
- **Recommend**：不放 catalog。candidate（30–50 道）直接放进 user message，同时把 id 做成 schema 的 `enum`，见 6.3，在 schema 层就杜绝幻觉。
- `system` 里不放日期、时间戳或随机内容（日期放在 user message）。用 `usage.cache_read_input_tokens` 观察缓存命中，写入 `ai_calls`。

### 6.3 JSON Schemas（Zod，生成 JSON Schema 交给 `output_config.format`）

```ts
// Init
const InitOutput = z.object({
  listName: z.string().max(60),
  summary: z.string().max(600),
  items: z.array(z.object({
    problemId: z.number().int(),
    patternSlug: z.enum(PATTERN_SLUGS),
    reason: z.string().max(140),
  })).min(20).max(300),            // 按建议学习顺序
});

// Re-plan / Trim
const ReplanOutput = z.object({
  summary: z.string().max(600),
  noChangeNeeded: z.boolean(),
  changes: z.array(z.discriminatedUnion('op', [
    z.object({ op: z.literal('add'),    problemId: z.number().int(), afterProblemId: z.number().int().nullable(), patternSlug: z.enum(PATTERN_SLUGS), reason: z.string().max(140) }),
    z.object({ op: z.literal('remove'), problemId: z.number().int(), reason: z.string().max(140) }),
    z.object({ op: z.literal('move'),   problemId: z.number().int(), afterProblemId: z.number().int().nullable(), reason: z.string().max(140) }),
  ])).max(40),
});

// Recommend（schema 在运行时构造：id 为 candidate 的 enum）
const makeRecommendSchema = (candidateIds: number[]) => z.object({
  picks: z.array(z.object({
    problemId: z.union(candidateIds.map(id => z.literal(id))),   // → JSON Schema enum
    reason: z.string().max(120),
  })).min(1).max(5),
});
```

> 运行时构造的 schema 每次都不同，但它在 `output_config` 中，不影响 system 的 prompt cache。recommend 的 system 本来就很短。

### 6.4 上下文组装（`ai/context.ts`）

- `buildInitContext(userId)`：onboarding 答案、`today`、deadline、`effectiveDays`、每日可用分钟、可承载题量估算（`hoursPerDay*60*effDays / avgMinutes`），这个数会作为「目标题量上限」提示给模型。
- `buildReplanContext(userId, listId)`：list 当前有序题目（id、status），近 14 天 practice 汇总（按 pattern 统计 outcome 分布和 error type），`QuotaResult`（behind/ahead），weakness top 5。对于 trim，额外附上「需要削减到 ≤ X 点」，其中 X = rate × effectiveDays 的可行量。
- `buildRecommendContext(userId)`：top 2–3 weakness（含 topErrors），candidate 列表（id、title、diff、acRate），最近 5 条该 pattern 的 notes 摘要（截断到 200 字）。

### 6.5 返回值校验（`ai/validate.ts`）

```ts
function validateIds<T>(out, allowed: Set<number>, ctx): { clean; invalid: number[] } {
  // 1) 不在 allowed（init/replan：catalog ∪ problems 表；recommend：candidate 集合）→ 丢弃
  // 2) 去重（同一 problemId 多次出现保留第一次）
  // 3) replan：remove/move 的 id 必须在 list 中；add 的 id 必须不在 list 中；afterProblemId 必须在 list 或本次 add 中，否则置 null（追加到 pattern 组末尾）
  // 4) patternSlug 不合法 → 用 problems.pattern_slug 兜底
}
```

重试策略：
- 如果 `invalid.length / total > 10%` 或者 clean 后数量低于下限（init < 20，recommend < 1），就重试 1 次。重试时在 messages 末尾追加一条 user 消息："These ids are not in the catalog: [...]. Only use ids from CATALOG."
- 第二次仍不达标时，提交已清洗的部分结果，并标记 `ai_calls.invalid_id_count`。如果连部分结果都没有，proposal 记为 `status='failed'`，UI 提供「Retry」。

### 6.6 Apply（AI 不直接写 DB）

`applyProposal` 在事务里处理所有 `decision='accepted'` 的 change：
- `add` → `addProblemsToList`（`origin='ai'`，位置按 afterProblemId 计算 fractional key）。
- `remove` → 删除 list_item（`user_problems` 不动）。
- `move` → 重新计算 position。

处理完后更新 proposal 状态为 `applied` 或 `partially_applied`，然后调用 `recomputeTodayForList`。init 类型会先创建 `problem_lists(source='ai')`，`anchorDate=today`。

### 6.7 成本控制

| 手段 | 说明 |
|---|---|
| 模型分级 | 只有 init/replan/trim 用 Sonnet；推荐、总结、回顾用 Haiku（$0.10 / $0.50 per MTok） |
| effort | Haiku `low`，Sonnet `medium` |
| Prompt caching | catalog 和规则放在 cached system 里 |
| 结果缓存 | `inputHash = sha256(feature + 规范化上下文)`；recommend 24h 内同 hash 直接复用 pending 结果；replan 同 hash 且 7 天内已有 proposal 时不再调用 |
| 预算 | `ai_calls` 按用户和本地日汇总 `cost_usd`，超过 `AI_DAILY_BUDGET_USD`（默认 0.50）就拒绝，UI 显示 "AI budget reached for today" |
| 频率限制 | 手动 replan 每天 ≤ 5 次，recommend 刷新每天 ≤ 10 次 |
| 跳过调用 | weakness 全部低于阈值，或候选为空时不调用 |
| 可选 | weekly replan 可以走 Message Batches（50% 价格，异步），v0.3 之后视成本决定 |

预估：单用户每天 1 次 recommend（约 3k in / 300 out，Haiku）不到 $0.001；每周 1 次 replan（约 10k in 缓存后 / 3k out，Sonnet）约 $0.05。

### 6.8 环境变量

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=          # 仅 seed / e2e 脚本
DATABASE_URL=                        # pooler :6543
DIRECT_URL=                          # :5432，迁移用
ANTHROPIC_API_KEY=
AI_MODEL_PLANNER=claude-sonnet-5-5
AI_MODEL_FAST=claude-haiku-5-5
AI_DAILY_BUDGET_USD=0.50
CRON_SECRET=
ALLOWED_EMAILS=me@example.com       # 单用户 allowlist（逗号分隔）
APP_URL=
LEETCODE_SESSION=                    # v0.4 AC sync（可选）
```

---

## 7. Seeding 策略

### 7.1 Problem 表

1. `scripts/fetch-leetcode.ts` 手动运行，**不在部署或运行时执行**：
   - POST `https://leetcode.com/graphql`，使用题库列表 query（历史上叫 `problemsetQuestionList`，字段有 `questionFrontendId titleSlug title difficulty isPaidOnly acRate topicTags{slug}`）。LeetCode 改过 query 名或字段，所以脚本要先做一次 introspection 或 schema 探测，失败时打印明确错误。
   - 分页 `limit=100`，每页之间 sleep 1–2s，指数退避重试 3 次，带正常的 `User-Agent` 和 `Referer`。
   - 用 `zod` 校验每条记录，写入 `data/problems.snapshot.json`（按 id 排序），**commit 进仓库**。
   - likes 等可选字段拿不到时允许为 null。
2. `scripts/seed.ts`（幂等，可重复运行）：
   - upsert `patterns`（来自 `data/patterns.json`）。
   - 按 `id` upsert `problems`（`ON CONFLICT (id) DO UPDATE` 只更新 title/acRate/likes/isPremium/topicTags），**不删除**旧题。
   - upsert `preset_lists` 和 `preset_list_items`（来自 `neetcode150.json` / `neetcode250.json`，格式 `{slug, pattern, order}`）。按 slug 查 problem，**查不到就让脚本失败退出**，保证 preset 完整。
   - pattern 回填：NeetCode 题用 NeetCode 的 pattern（`pattern_source='neetcode'`）；其余题用 `patterns.json` 里的 `topicTag → pattern` 优先级映射，例如 `dynamic-programming` + `matrix` → `dp-2d`，`sliding-window` → `sliding-window`（`pattern_source='heuristic'`）；映射不到的为 null，不参与推荐。
3. NeetCode JSON 来源：一次性从 neetcode.io 公开的列表整理，人工核对数量（150/250）和 pattern 归属，作为静态数据维护。版本号记录在 `preset_lists.version`。
4. 运行方式：`pnpm db:seed`，用 `DIRECT_URL`。在 Supabase 生产环境执行一次即可，之后按季度刷新 snapshot。
5. 搜索：开启 `pg_trgm` 扩展，在 `problems.title` 上建 `gin_trgm_ops` 索引，用于 add-problem 的 combobox。

---

## 8. 关键页面与组件树

### 8.1 全局布局

```
(app)/layout.tsx
├─ <AppShell>
│  ├─ <Sidebar> Today · Lists · Log · Coach(v0.2) · Projects · Papers · Applications(v0.2) · Dashboard(v0.3) · Settings
│  ├─ <TopBar> 日期（用户时区）· <QuickLogButton/>（快捷键 `L`）· <CommandMenu/>（⌘K：搜题 → Add to Today / list）
│  └─ <main>{children}</main>
├─ <QuickLogDialogProvider>   # 全局 30 秒记录
└─ <Toaster/>
```

### 8.2 Today（`/today`）

```
TodayPage (RSC: ensureDailyPlan + getToday)
├─ <TodayHeader> 日期 · 完成 x/y · <TimeBudgetBar est={…} available={…}/>（超载 → amber warning + "Move extras to tomorrow"）
├─ <ListStatusStrip> 每个 active list：name · rate/day · On track / Behind N / Ahead N · <DeadlineEditor/>（popover，改完即刷新）
│   └─ Behind > 2 天时显示 <BehindBanner> [Raise quota] [Move deadline] [AI trim list]
├─ <CarriedPrompt> carryCount ≥ 3 的 task：Keep / Reschedule / Drop
├─ <TaskBoard> (client, dnd-kit SortableContext per group)
│   ├─ <TaskGroup "Problems">  <TaskRow kind=problem> 勾选 → <QuickLogDialog prefilled/>
│   ├─ <TaskGroup "Reviews">   (v0.3)
│   ├─ <TaskGroup "Research & Projects">
│   └─ <TaskGroup "Other">
│      TaskRow: checkbox · title（链接 LeetCode/源对象）· badges(diff, pattern, carried×n) · est · ⋯(skip/move/delete)
├─ <AddTaskBar> custom task 输入 + "Add from…"（problem 搜索 / paper / project task）
├─ <RecommendationsPanel> (v0.2) 3–5 张卡片：reason · [+ Today] [+ List] [Dismiss]
└─ <ReflectionCard> textarea + mood（当天任意时间）
```

UI 状态：
- **Empty**：没有 list，显示「Start with NeetCode 150」CTA 加 onboarding 链接。有 list 但无 deadline 时提示设置 deadline。
- **Rest day**：显示 "Rest day — reviews only"（休息日新题 quota 为 0）。
- **All done**：显示庆祝状态，提供「Pull 1 more」按钮（手动拉下一个题）。
- **Loading**：RSC streaming，TaskBoard 用 `<Suspense>` 包裹，显示 skeleton。
- **Error**：error.tsx，提供 retry。
- **Optimistic**：勾选或拖拽立即生效，失败时回滚并弹 toast。

### 8.3 Lists

```
/lists  ListsIndex: <ListCard> name · progress ring · rate · status · deadline · active toggle
/lists/new  Tabs: Preset (150/250) | Manual | AI (→ onboarding/coach)
/lists/[id]
├─ <ListHeader> name(inline edit) · <DeadlineEditor/> · <QuotaSummary/>（effective days、rate、remaining points、buffer、rest days）
├─ <ListToolbar> filter(status/difficulty) · view: Grouped by pattern | Flat order · + Add problems(<ProblemSearchCombobox/>) · Re-plan (v0.3)
└─ <PatternGroups> (dnd-kit: 组内排序 + 跨组拖拽)
    └─ <ListItemRow> drag handle · #id title · difficulty · <StatusSelect/> · last outcome · [+ Today] · ⋯
```

### 8.4 Practice Log

- `/log`：`<LogFilters/>`（日期范围、pattern、outcome、error type）加 `<LogTable/>`（分页，支持 inline edit）。
- `<QuickLogDialog>` 字段：problem（combobox，从 Today 打开时已预填）、outcome（4 个大按钮，键盘 1–4）、duration（分钟 stepper，默认按难度估时）、attempts、pattern chips（默认选中题目 pattern）、error-type chips、notes。Enter 提交，目标是 30 秒内完成。

### 8.5 Coach（v0.2+）

- `/onboarding`：多步表单（role → deadline/hours/rest days → strong/weak patterns → baseline），提交后进入 loading（"Building your plan…"，Sonnet 约 20–40 秒）。
- `/coach`：Weakness 图（条形图：pattern × score，叠加 error-type）、Recommendations、Proposals 历史。
- `/coach/proposals/[id]` diff review：
  ```
  <ProposalSummary/>  rationale
  <ChangeList> 按 op 分组（Add / Remove / Move），每行：题目 · reason · [Accept] [Reject]
  <ListPreview> 左右对比（before / after，接受状态实时预览）
  [Accept all] [Apply accepted] [Discard]
  ```

### 8.6 Projects / Papers / Applications / Dashboard

- Projects：卡片（% complete 进度条、status、target date）→ 详情：milestones 折叠列表，tasks 可排序，每行 [+ Today]。
- Papers：表格或卡片（status、priority、topics）→ 详情：sections checklist、notes（markdown textarea）、takeaways；[+ Today] 弹出可选 sub-goal 和 sections 多选。
- Applications：kanban 7 列（dnd-kit 多容器），卡片显示 company/role/next step/日期（逾期标红），点击打开 Sheet 编辑。
- Dashboard（v0.3）：`<StreakCard/>`、`<WeeklyCountsChart/>`（Recharts BarChart，按 kind 堆叠）、`<PatternMasteryHeatmap/>`（pattern × status 或 pattern × 周的 solved 数，CSS grid 色块）、`<DeadlineProgress/>`（每个 list 的 expected vs actual 折线，Recharts LineChart）。
- Calendar：`/calendar` 月视图，每格显示完成率色块和 reflection 图标，点击进入 `/today/[date]`（历史视图，可补写 reflection 和补勾选）。

---

## 9. 测试策略

### 9.1 Unit（Vitest，`tests/unit`，覆盖率目标：domain ≥ 95%）

- `dates`：`todayIn` 在 `America/Los_Angeles` 23:30、`Asia/Shanghai`、`Pacific/Auckland`（+13），以及 DST 切换日（2027-03-14 US、2027-03-28 EU）的结果；`addDays` / `diffDays` 跨年、跨闰年（2028-02-29）；`weekday` 不受进程 `TZ` 影响（测试里设置 `process.env.TZ` 为多个值重复跑）。
- `quota`：
  - golden case：2026-12-08 → 2027-02-28，NC150，休息日 [0]，得到 eff=65，rate≈2.31，quota=3。
  - 无休息日时 eff=76。deadline 在 buffer 内时 overdue。今天是休息日时 quota=0。
  - 当天完成后 `todayQuotaPoints` 不变（`todayDonePoints` 逻辑）。
  - behind/ahead 判定与 `offerRemedies` 阈值。
  - property test（fast-check）：quota ≥ 0；`Σ_{每天} todayQuotaPoints ≥ remaining`（ceil 保证按时完成）；deadline 越晚 rate 越小（单调）。
- `planner`：同一输入执行两次，第二次 `toInsert` 为空（幂等）；carry-over 增加 carryCount；dedupe（同题不会同时以 problem 和 review 出现）；多个 list 按 priority 补差额；Hard 题最多超 quota 2 点。
- `sm2`：经典序列（q=5,5,5 → 1,3,8 天…）、q<3 重置、EF 下限 1.3、clamp 到 deadline-2。
- `weakness`：衰减（14 天约 0.37 倍）、权重、90 天 horizon、多 pattern 标签。
- `candidates`：排除 solved、pending、suppressed、premium；难度上限；数量 clamp 30–50；放宽逻辑。
- `ai/validate`：幻觉 id 被丢弃、重复 id、replan 的 op 合法性、afterProblemId 兜底。

### 9.2 Integration（Vitest + 真实 Postgres）

- 环境：`supabase start`（本地 Docker）或 Testcontainers `postgres:16`，跑 drizzle 迁移，加载小型 seed（约 50 题，加一个 mini preset）。每个测试在事务内执行并回滚，或者每个文件 truncate。
- 用例：
  - `ensureDailyPlan` 并发调用 10 次（`Promise.all`），结果只有 1 个 plan，task 不重复。
  - `updateListDeadline` 后今日 auto_new 按新 quota 增减，pinned 和已完成的 task 保留。
  - `completeTask(problem)` 写入 log、更新 user_problem、创建 review；`uncompleteTask` 完整回滚。
  - `completeTask(paper)` 更新 section 和 status；project_task 完成后 % 更新。
  - `addToToday` 重复调用返回 `duplicate:true`。
  - Application 的 `nextStepOn=today` 立即出现在 Today。
  - AI service 使用 **mock Anthropic client**（注入 `callStructured` 依赖），fixture 覆盖：正常返回、含幻觉 id（触发重试）、`refusal`、`max_tokens`、预算超限。验证 DB 中只出现「待审」行，`list_items` 没有被修改。
  - 多用户隔离：用 user B 的 id 读写 user A 的资源时返回 not found。

### 9.3 E2E（Playwright）

- 认证：测试环境用 `SUPABASE_SERVICE_ROLE_KEY` 创建测试用户，用 email+password 登录（测试环境才启用的 provider），把 `storageState` 写入文件复用。生产环境只开 OAuth。
- 固定时间：通过 `page.clock.setFixedTime('2026-12-08T09:00:00-08:00')` 固定前端时间；服务端通过测试专用 header `x-test-now`（仅在 `NODE_ENV=test` 时生效）注入 `now`。
- 场景：
  1. 首次登录，从 NC150 建 list，设 deadline 2027-02-28，Today 出现 3 道题，状态条显示 "2.3/day"。
  2. 勾选一道题，QuickLog 选 `with_hint`，log 页出现记录，list 中该题变为 Solved。
  3. 把 deadline 改成 2027-01-31，Today 的新题数立即增加。
  4. 拖拽排序后刷新，顺序保持不变。
  5. Paper 点「+ Today」并填 sub-goal，完成后 section 被勾选。
  6. 推进时钟到第二天，未完成任务带 carried 标记；推进到第四天出现 Keep/Drop 提示。
  7. （v0.2）recommendation：服务端 AI 用 fixture 模式（`AI_MODE=fixture`），点 Dismiss 后刷新，该题不再出现。
  8. （v0.3）proposal diff：逐条 accept/reject，apply 后 list 正确更新。
- CI：GitHub Actions 依次运行 lint、typecheck、unit、integration（service container Postgres）、e2e（`next build && next start`，Chromium）。

### 9.4 AI 离线评测（可选）

`scripts/ai-eval.ts` 用 5–10 个固定的用户画像调用真实 API，检查：invalid id 率为 0、数量符合约束、弱 pattern 覆盖率、reason 长度。仅手动运行，结果记录在 `ai_calls`。

---

## 10. 实施任务拆解

### v0.1 MVP（无 AI；完成标准：自己连续使用 2 周）

**M0 基础设施**
1. `create-next-app`（TS、App Router、src/、ESLint），接入 Tailwind 和 shadcn/ui（button、input、dialog、popover、select、checkbox、tabs、card、badge、sheet、toast、command、calendar），加 Prettier。
2. 创建 Supabase 项目，配置 GitHub/Google OAuth 应用；`@supabase/ssr` 的 server/browser client；`middleware.ts` 负责 session refresh、未登录跳转 `/login` 和 `ALLOWED_EMAILS` 校验。
3. `/login` 页和 `/auth/callback`；首次登录时 upsert `profiles`，时区默认取浏览器的 `Intl.DateTimeFormat().resolvedOptions().timeZone`，通过 cookie 传给 callback。
4. Drizzle 配置，`db/client.ts`（`prepare:false`），写 schema 文件（第 3 节全部表，包括后续版本用的表，一次建好以减少迁移），生成并执行初始迁移，提交 `policies.sql`。
5. `requireUser()` 和统一的 `Result` / action wrapper（Zod 解析、错误映射）；`lib/constants.ts`（patterns、error types）。
6. Vitest 配置；`domain/dates.ts` 及其测试（先完成时间基础设施）。
7. Vercel 项目、环境变量、preview 部署；GitHub Actions CI（lint、typecheck、unit）。

**M1 题库与 Lists**
8. 准备 `data/patterns.json`、`neetcode150.json`、`neetcode250.json`。
9. `scripts/fetch-leetcode.ts`，生成并 commit `problems.snapshot.json`。
10. `scripts/seed.ts`（幂等 upsert，preset 完整性检查，heuristic pattern 回填），开启 `pg_trgm`，在本地和生产各执行一次。
11. `domain/ordering.ts`（fractional-indexing 的封装）。
12. `list.service`：createFromPreset（按 preset 顺序批量生成 position）、manual 创建、增删 item、reorder、archive；`user_problems` upsert。
13. `/lists` 和 `/lists/new` 页面（Preset / Manual tabs）。
14. `/lists/[id]`：按 pattern 分组显示，dnd-kit 组内和跨组拖拽，StatusSelect，ProblemSearchCombobox（`searchProblems`）。
15. `domain/quota.ts` 及完整单元测试（golden case 和 property tests）。
16. `<DeadlineEditor/>`、`<QuotaSummary/>`；`updateListDeadline`（重置 anchor）。

**M2 Practice Log**
17. `practice.service.logPractice`（log、tags、user_problem 状态推导；预留 review hook）及集成测试。
18. `<QuickLogDialog/>` 全局 provider，加快捷键 `L` 和 TopBar 按钮。
19. `/log` 页面（筛选、分页、编辑、删除，删除后重算状态）。

**M3 Daily Hub**
20. `domain/planner.ts`（纯函数）及单元测试（幂等、dedupe、carry、多 list）。v0.1 中 dueReviews 输入为空数组。
21. `daily-plan.service.ensureDailyPlan`（advisory lock、补差额、carry-over）及并发集成测试。
22. `recomputeTodayForList`，接入 deadline、设置、list 激活状态变更。
23. `addToToday`（所有 kind 加 custom，dedupe 返回 `duplicate`）。
24. `task-completion.service`：problem（必须带 QuickLog payload）、paper、project_task、custom；writeback 和 `uncompleteTask`；反向同步（在 list 或 log 中完成时联动 Today）。
25. `/today` 页面：TodayHeader、TimeBudgetBar（超载警告）、ListStatusStrip（On track/Behind/Ahead、BehindBanner 先只做 Raise quota 和 Move deadline）、TaskBoard（分组和拖拽，`pinned=true`）、AddTaskBar、CarriedPrompt。
26. `ReflectionCard`、`/calendar` 月视图、`/today/[date]` 历史页。
27. `/api/cron/hourly`（CRON_SECRET、按时区筛选、逐用户 try/catch），配置 `vercel.json`。

**M4 Projects & Papers（基础版）**
28. Projects CRUD、milestones、tasks（排序、完成、% complete），tasks 的「+ Today」。
29. Papers CRUD、sections 编辑、status/priority/topics，「+ Today」（sub-goal 和 section 多选）。

**M5 打磨与验收**
30. `/settings`（时区、可用分钟、休息日、buffer、权重模式、估时表、hide premium）。
31. Empty / loading / error 状态全覆盖；toast；键盘可达性。
32. Playwright e2e 场景 1–6；集成测试接入 CI。
33. 生产部署，自己开始使用：每天记录问题到 GitHub Issues，2 周后回顾，修完 P0/P1 再进入 v0.2。

### v0.2：Recommendations、AI init、Applications

- `ai/client.ts`（`callStructured`、refusal/max_tokens 处理、fallback）、`ai/budget.ts`、`ai_calls` 记录。
- `domain/weakness.ts` 和 `domain/candidates.ts`（含测试）；`coach.service.refreshRecommendations`（规则过滤 → Haiku 选择 → 校验 → 写入 `recommendation`）；接入 daily cron 和手动刷新；`/coach` 页与 Today 侧栏 panel；dismiss 时设置 `suppressUntil = today+30`。
- Onboarding 问卷、`POST /api/ai/init`（Sonnet，catalog caching）、proposal 预览（init 用简化的全列表 accept/remove）、`applyProposal` 创建 list。
- Applications：CRUD、kanban（dnd-kit 多容器）、`nextStepOn` → Today（立即添加加 planner 拉取）、`completeTask(application)` write-back。
- 测试：AI fixture 集成测试、e2e 场景 7。

### v0.3：Re-plan diff、spaced repetition、Dashboard

- `domain/sm2.ts` 及测试；在 `logPractice` 和 `completeTask` 中启用 review upsert；planner 接入 dueReviews；Today 增加 Reviews 分组；Mastered 建议 toast。
- `POST /api/ai/replan` 和 trim；`ai_proposal_changes`；`/coach/proposals/[id]` 的 diff review UI（逐条 accept/reject 和 before/after 预览）；weekly cron 按用户本地周日生成 proposal 并通知（Today 顶部 banner）。
- BehindBanner 的「AI trim」接通；quota boost 列。
- Dashboard：streak、周统计、pattern mastery heatmap、deadline progress 图。
- e2e 场景 8。

### v0.4：同步、摘要、PWA、回顾

- LeetCode AC 自动同步：用户在设置里粘贴 `LEETCODE_SESSION`（加密存储），每日 cron 拉取 recent AC submissions，创建 `practice_logs(source='sync', outcome='solved_alone')` 并联动 Today。失败时静默降级并提示。
- arXiv：添加 paper 时用 arXiv API（export.arxiv.org，Atom）拉 title/abstract/sections，再用 Haiku 生成 summary 和建议 sections。
- PWA：manifest、service worker（只缓存 Today 页的只读离线视图），可选 web push（早晨提醒）。
- 每周 AI retrospective：Haiku 汇总本周 log、reflection 和 completion，生成 3 条洞察和下周建议，显示在 Dashboard。

---

## 11. 风险与对策

| 风险 | 影响 | 对策 |
|---|---|---|
| **LeetCode 非官方 GraphQL 变更或限流** | seed 失败；v0.4 sync 中断 | 运行时不依赖它：题库用 commit 进仓库的 snapshot，seed 只读本地 JSON。fetch 脚本做 schema 探测、限速和重试，失败时保留旧 snapshot。新题缺失不影响核心功能（NeetCode 列表是静态的）。sync 作为可选功能，失败只提示，不阻塞 |
| **LeetCode ToS / 封禁** | 账号风险 | 抓取频率很低（每季度一次，约 40 个请求）；sync 只读用户自己的 submissions；文档中说明这是个人使用 |
| **时区 bug**（零点错位、DST、服务器 UTC） | plan 生成在错误的日期，quota 偏差 | `LocalDate` branded type；日期算术只用 day number；`today` 由 `todayIn(profile.timezone)` 统一计算并作为参数下传；DB 中业务日期用 `date` 类型；多 `TZ` 环境的单测矩阵、DST 用例；e2e 固定时钟；用户改时区后，下一次 `ensureDailyPlan` 按新时区计算（已有 plan 不动） |
| **AI hallucination**（编造 id、题名不符） | 列表污染 | 三层防护：(1) prompt 只给 catalog 表并声明硬规则；(2) recommend 用 schema enum 限制 id；(3) 服务端白名单校验加 replan 的 op 合法性校验，题名永远从 DB 取，绝不使用 AI 文本。AI 只写待审表，用户逐条 accept。重试 1 次后接受部分结果，记录 invalid 率用于监控 |
| **AI 质量差或拒答** | 建议不可用 | init/replan 以 NeetCode 为基线，AI 只做增删调；`refusal` 时走 fallback 或友好错误；规则路径（无 AI）始终可用：candidate filter 的前 5 个可以直接作为 fallback 推荐 |
| **AI 成本失控** | 账单 | 每用户每日预算、频率限制、inputHash 缓存、prompt caching、Haiku 用于高频任务；`ai_calls` 可查成本 |
| **Cron 不可靠**（Hobby 每天一次、冷启动超时、漏跑） | 早晨没有 plan | lazy generation 是主路径，cron 只是兜底；`ensureDailyPlan` 幂等，所以重复或补跑都安全；cron 逐用户隔离错误，日志进入 Vercel logs；`profiles.lastPlanDate` 便于监控；超时风险用 `maxDuration` 和分批处理（单用户场景可以忽略） |
| **并发重复生成**（cron 与页面同时触发、双标签页） | 重复 task | advisory lock 加上 `(user_id, plan_date)` 和 `(plan_id, dedupe_key)` 唯一约束，再加 `ON CONFLICT DO NOTHING` |
| **重算覆盖用户手动调整** | 用户困惑 | 只删除 `auto_new && todo && !pinned && carryCount=0` 的 task；返回 diff 并 toast "Today updated: +1 / −0" |
| **Write-back 不一致**（task 与源数据） | 状态分裂 | 单事务；`writeback` 支持 undo；源对象完成时反向同步 Today；`dedupe_key` 可定位 |
| **Supabase pooler 与 prepared statements** | 运行时报错 | `postgres(url, { prepare: false })`；迁移用 `DIRECT_URL` |
| **绕过 RLS 导致越权**（多用户化以后） | 数据泄露 | 所有 query 强制 `userId` 参数，集成测试覆盖跨用户访问，RLS 作为第二层 |
| **Scope creep**（8 个模块） | MVP 拖延 | 严格按 roadmap：v0.1 不做 AI、不做 SR；schema 一次建好，UI 逐步开放；2 周自用作为验收门槛 |

---

### Critical Files for Implementation

- `/offerbound/src/server/db/schema/index.ts`（以及 `schema/*.ts`）：全部表、enum、唯一约束，包括 `daily_plans_user_date_uq` 和 `task_items_dedupe_uq`
- `/offerbound/src/server/domain/quota.ts`：quota 计算、effective days、On track / Behind / Ahead
- `/offerbound/src/server/services/daily-plan.service.ts`（配合 `/offerbound/src/server/domain/planner.ts`）：幂等的 `ensureDailyPlan`、carry-over、`recomputeTodayForList`
- `/offerbound/src/server/services/task-completion.service.ts`：多态 write-back 与 undo
- `/offerbound/src/server/ai/client.ts`（配合 `ai/schemas.ts`、`ai/validate.ts`）：structured output、id 白名单校验、重试、预算
