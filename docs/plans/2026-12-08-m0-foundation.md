# M0 实施计划：基础设施

> 对应设计计划 `docs/design/2026-12-08-initial.md` 的任务 0–7。按 CLAUDE.md，本里程碑改动超过 3 个文件，需要你确认后再动手。

## 目标

做完以后，本地和 CI 能跑起来一个空壳 app，具体包括：

- 可以用 dev 模式登录，登录后进到一个空的 Today 页。
- 数据库按完整 schema 迁移完毕。
- `dates` 工具有完整的单元测试。
- lint、typecheck、单元、集成、e2e 五类检查都是绿的。

这一步还没有任何业务功能。

## 顺序与文件

| 步 | 内容 | 新建或修改的文件 |
| --- | --- | --- |
| 0 | 进度记录 | `docs/notes/progress.md` |
| 1 | 脚手架：Next 16、React 19、TS strict、Tailwind 4、shadcn/ui（button、input、card、label）、ESLint、Prettier | `package.json`、`pnpm-lock.yaml`、`tsconfig.json`、`next.config.ts`、`postcss.config.mjs`、`eslint.config.mjs`、`.prettierrc`、`.prettierignore`、`.gitignore`、`components.json`、`src/app/layout.tsx`、`src/app/globals.css`、`src/app/page.tsx`、`src/components/ui/*`、`src/lib/utils.ts` |
| 2 | 环境变量：用 Zod 校验，缺变量时给出明确报错 | `src/env.ts`、`.env.example` |
| 3 | 时钟：`now()`；只有在 E2E 模式下才读 `x-test-now` 的 header 或 cookie | `src/server/clock.ts` |
| 4 | 日期：`LocalDate`、`todayIn`、`addDays`、`diffDays`、`weekday`、`eachDay`、`localHour` | `src/server/domain/dates.ts` |
| 5 | DB：Drizzle 的全部表和 enum，生成初始迁移；RLS 策略，以及只在 Supabase 上执行的外键 | `drizzle.config.ts`、`src/server/db/client.ts`、`src/server/db/schema/{enums,users,catalog,lists,practice,coach,projects,daily,index}.ts`、`drizzle/0000_*.sql`、`supabase/policies.sql` |
| 6 | 本地测试库：用 pg_ctl 启动 Postgres 16，再建 `offerbound_dev` 和 `offerbound_test` 两个库并跑迁移 | `scripts/test-db.sh` |
| 7 | 认证（见下文） | `src/server/auth/{session,dev,supabase,allowlist,mode}.ts`、`src/instrumentation.ts`、`src/proxy.ts`、`src/app/(auth)/login/page.tsx`、`src/app/auth/callback/route.ts`、`src/app/auth/dev-login/route.ts`、`src/app/auth/sign-out/route.ts` |
| 8 | Action 封装：`Result<T>`，以及 `action(schema, fn)`，负责 Zod 校验、`requireUser` 和错误映射；另有 `lib/constants.ts`（patterns、error types） | `src/lib/result.ts`、`src/server/actions/_wrap.ts`、`src/lib/constants.ts` |
| 9 | 空壳页面：`(app)/layout.tsx`（侧边栏、顶栏日期、Sign out）、`/today` 占位 | `src/app/(app)/layout.tsx`、`src/app/(app)/today/page.tsx` |
| 10 | 测试：Vitest（unit 和 integration 两个 project）、Playwright（用预装的 Chromium） | `vitest.config.ts`、`playwright.config.ts`、`tests/unit/{dates,env,auth-mode,wrap,clock}.test.ts`、`tests/integration/{setup,schema}.test.ts`、`tests/e2e/{fixtures,smoke.spec}.ts` |
| 11 | CI：GitHub Actions，带 Postgres 16 service，依次跑 lint、typecheck、unit、integration、build、e2e | `.github/workflows/ci.yml` |
| 12 | 收尾：README 写本地运行步骤；更新 progress.md | `README.md`、`docs/notes/progress.md` |

完整 NC150 的测试种子依赖 M1 的数据文件，所以从 M0 挪到 M1 任务 10。M0 的 fixture 只需要一个用户。

## 认证细节

- `getAuthMode()` 返回 `supabase` 或 `dev`。返回 `dev` 需要同时满足两个条件：一是 `AUTH_MODE=dev`，二是 `E2E=1` 或者在跑 `next dev`。只要存在 `VERCEL` 环境变量，就一定返回 `supabase`。
- `instrumentation.ts` 的 `register()` 在启动时检查：`AUTH_MODE=dev` 和 `VERCEL` 同时存在时直接抛错，进程不启动。
- dev 登录：`POST /auth/dev-login` 接收一个 email，先检查 allowlist，再写入 HMAC 签名的 cookie。签名密钥是 `DEV_AUTH_SECRET`，至少 32 字节。profile id 用 email 算 uuid v5。不在 dev 模式时，这个路由返回 404。
- Supabase 登录：`/login` 提供 GitHub 按钮，`/auth/callback` 用 code 换 session，再 upsert profile。时区从浏览器写入的 `tz` cookie 读取。
- allowlist 检查两次：`proxy.ts` 一次，`getSessionUser()` 一次。

## 验证（每一项都附实际命令和输出）

- `pnpm lint`、`pnpm typecheck`、`pnpm build`
- `pnpm test:unit`，覆盖以下内容：
  - dates：用 `TZ=UTC`、`America/Los_Angeles`、`Asia/Shanghai`、`Pacific/Auckland` 各跑一遍；包括 DST 切换日 2027-03-14 和 2027-03-28，以及闰日 2028-02-29。
  - env 缺变量时报错。
  - auth mode：有 `VERCEL` 时拒绝 dev 模式。
  - 非 E2E 模式时忽略 `x-test-now`。
  - wrap 对 Zod 校验失败和未登录的返回值。
- `pnpm test:int`：迁移跑完后，检查唯一约束 `daily_plans(user_id, plan_date)`、`task_items(daily_plan_id, dedupe_key)`，以及 check 约束 `task_ref_ck`、`tag_layer_ck` 都生效。
- `pnpm test:e2e`：dev 登录后到达 Today；未登录访问 `/today` 会跳到 `/login`；生产构建且没有 `E2E` 时，`/auth/dev-login` 返回 404。
- 浏览器截图：登录页和空 Today 页各一张，贴在 PR 里。

## 风险

- shadcn 和 Tailwind 4、Next 16 的兼容性：用最新的 shadcn CLI 初始化，build 失败就先查官方文档。
- Next 16 的 `proxy.ts` 与 `@supabase/ssr` 的配合：按 Supabase 当前的 Next.js 指南写，会先查文档再写。
- 本机 Postgres 需要用 root 跑 pg_ctl：脚本只用于开发环境，CI 用 service container。

## 完成后

开一个 PR，标题是 "M0: project foundation"，请你合并。合并后我开始写 M1 的计划。
