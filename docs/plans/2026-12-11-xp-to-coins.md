# XP 手动兑换金币

## 改变

之前是每赚 1 XP 自动得 1 金币。现在改成手动兑换：

- 只能兑换“当前等级里多出来的 XP”，也就是升到当前等级之后又攒下的部分。兑换比例 1 XP = 1 金币。
- 兑换后这部分 XP 被消耗掉，顶部显示的 XP 会减少，但等级不会掉：兑换完正好停在当前等级的起点。
- 当前等级没有多出来的 XP 时，兑换按钮不可用。
- 金币余额 = 兑换得到的金币 − 喂食花掉的金币。删除练习记录不再影响已经兑换的金币。

## 实现

1. `pets` 表加一列 `xp_converted`（迁移 `0005`）。
2. `src/server/domain/progress.ts` / `queries/progress.ts`：显示的 XP = 练习记录算出的 XP − 已兑换的 XP；等级、本级进度都按显示的 XP 算。
3. `src/server/domain/pet.ts`、`queries/pet.ts`：金币 = 已兑换 − 已花掉。
4. `src/server/services/pet.service.ts` + `actions/pet.ts`：新增兑换操作，在事务里锁住团子这一行，把本级多出来的 XP 全部换成金币。
5. `src/components/pet/CompanionCard.tsx`：金币数那一行右边放“兑换”按钮，标明 1 XP = 1 coin，在“喂小鱼干”按钮上面；删掉卡片底部那句说明。
6. 测试：单元测试、集成测试（兑换后等级不变、没有多余 XP 时报错）、e2e（兑换后再喂食）。旧测试里依赖“XP 自动变金币”的断言是我上一期新加的，会按新规则改写。
