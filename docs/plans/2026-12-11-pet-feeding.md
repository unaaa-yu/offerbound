# 宠物功能第二期：金币、饱腹度、喂食和心情

## 目标

刷题赚到的 XP 变成金币，可以买小鱼干喂团子。团子会饿，心情跟着饱腹度变，四个表情（开心、饿了、抱怨、睡觉）都用上。团子不会死，也不会离家出走。

## 规则

### 金币

- 每赚 1 XP 得 1 金币。余额 = 累计 XP − 已花掉的金币。
- 删除记录导致 XP 变少时，余额最低显示 0，不会出现负数欠款；余额不够时不能喂食。

### 饱腹度

- 范围 0 到 100，团子刚来的时候是 80。
- 每个非休息日掉 17 点，休息日不掉。这样大约 3 天不喂就会从“开心”掉到“抱怨”。
- 喂一条小鱼干：花 30 金币，饱腹度 +35，最多到 100。正常刷一天题大概能喂 2 到 3 次。

### 心情

按顺序判断，先满足哪条就是哪个：

1. 睡觉：休息日，或者当地时间晚上 11 点到早上 7 点。
2. 开心：饱腹度 ≥ 60。
3. 饿了：饱腹度 30 到 59。
4. 抱怨：饱腹度 < 30。

每种心情配一句气泡台词，比如饿了是“肚子咕咕叫…做一题换条小鱼干？”，抱怨是“好几天没理我了！”。

## 实现

饱腹度不需要定时任务：只存“某一天的饱腹度”，读取时按经过的非休息日扣掉。

1. `src/server/db/schema/pets.ts`（新）+ `drizzle/0004_pets.sql`：新表 `pets(user_id 主键, name 默认 'Tuanzi', fullness, fullness_on, coins_spent, created_at)`；`supabase/policies.sql` 加上行级权限。
2. `src/server/domain/pet.ts`（新）：纯函数：当前饱腹度（按天衰减）、喂食后的饱腹度、心情、金币余额、气泡台词。
3. `src/server/queries/pet.ts`（新）：读取团子状态，第一次读取时自动创建。
4. `src/server/services/pet.service.ts`（新）+ `src/server/actions/pet.ts`（新）：喂食。在事务里锁住这一行，检查余额，扣金币，加饱腹度。
5. `src/components/pet/CompanionCard.tsx`（新）+ `src/app/(app)/today/page.tsx`：Today 页放伙伴卡片：大号团子、气泡、饱腹度条、金币数和“喂小鱼干”按钮。
6. `src/app/(app)/layout.tsx` + `src/components/shell/ProgressChips.tsx`：顶部标签加一个金币；侧边栏底部放一只小团子，显示当前心情，点它去 Today 页。
7. `src/components/lists/ListHero.tsx` + `src/app/(app)/lists/[id]/page.tsx`：题单页的团子换成当前心情；开心时照旧说配额，其他心情说对应台词。

## 测试

- 单元测试 `tests/unit/pet.test.ts`：衰减跨休息日、上限和下限、喂食、心情边界、深夜睡觉、余额不为负。
- 集成测试 `tests/integration/pet.test.ts`：首次读取自动创建；喂食扣金币、加饱腹度；余额不够时报错且不改数据。
- e2e：记录一题后在 Today 页喂团子，金币和饱腹度变化。
- 现有测试不改。`pnpm lint`、`pnpm typecheck`、`pnpm test:unit`、`pnpm test:int`、`pnpm test:e2e`。

## 不做（第三期再考虑）

喂食动画、装扮商店、改名、其他宠物。
