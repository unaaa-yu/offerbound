# 界面改版：白底可爱像素风（效果图 X）

## 目标

把真实页面改成效果图 `X-light-cute-dashboard.png` 的样子：暖白背景，白色圆角卡片，团子橘色作为主色，按钮带“按下去”的立体底边，结果和状态做成带像素小图标的彩色胶囊，团子出现在题单详情页里。

这次只改外观，不加新数据。连续天数、XP、等级、宠物喂养都留到伙伴功能里做，所以效果图里这几块这次不出现。

## 改动

### 第一步：全局外观（影响所有页面）

1. `src/app/globals.css`：背景改成暖白 `#FAF7F2` 一类的颜色，卡片白色，边框改成暖灰，圆角加大（`--radius` 调到约 1rem），加一个柔和的卡片阴影变量。
2. `src/components/ui/button.tsx`：主按钮和描边按钮加 4px 的同色深一号底边，按下时下沉；圆角加大。
3. `src/components/ui/card.tsx`：圆角加大，换成柔和阴影。
4. `src/components/ui/badge.tsx`：改成胶囊形状，加几个颜色变体（绿、黄、紫、红、蓝），给结果、难度、标签共用。
5. `src/app/(app)/layout.tsx` 和 `src/components/shell/nav.tsx`：侧边栏改成白底；Logo 换成橘色圆角方块加像素图标；导航每项加像素小图标，选中时浅橘底、橘色字。

### 第二步：像素元素

6. 新建 `src/components/pixel/PixelIcon.tsx`：几个像素小图标（勾、叉、星、书、心、火），用 SVG 方块画，`shape-rendering: crispEdges`。
7. 新建 `src/components/pixel/Tuanzi.tsx`：从 `docs/design/companion/tuanzi.json` 的数据画出团子（复制一份到 `src/lib/tuanzi.ts`，避免应用依赖 docs 目录），支持四种表情。

### 第三步：页面

8. `src/lib/format.ts`：难度颜色改成胶囊样式（Easy 绿、Medium 黄、Hard 红）。
9. `src/components/log/LogTable.tsx`：结果列改成带像素图标的彩色胶囊（自己做出绿、看了提示黄、看了题解紫、没做出红），错因做成小标签。
10. `src/components/lists/ListBoard.tsx`：题目状态改成胶囊；每个模式分组的标题加像素图标和进度条。
11. `src/app/(app)/lists/[id]/page.tsx` 和 `ListHeader.tsx` / `QuotaSummary.tsx`：题单标题区做成大卡片，右边放团子和气泡（文案按今日配额给，比如“今天再做 1 题就达标啦！”）；今日配额做成单独卡片，带分段进度条。
12. `src/app/(app)/lists/page.tsx` 和 `ListCard.tsx`：题单卡片跟着换样式。

“最近 7 周”热力图需要新的查询，放到第二批，这次先不做。

## 不做

- XP、等级、连续天数、宠物喂养和团子的心情逻辑（这次团子固定显示“开心”，气泡只看今日配额）。
- 深色模式重新设计：保留能用，但不专门调。
- 不改任何数据结构和接口。

## 测试

- 现有单元测试和 e2e 测试不改。如果 e2e 依赖了文字或角色（比如按钮名），保持这些文字不变。
- `pnpm lint`、`pnpm typecheck`、`pnpm test:unit`、`pnpm test:int`、`pnpm test:e2e`。
- 本地启动后截图：题单列表、题单详情、Quick log 弹窗、/log 页、登录页，改动前后对比。

## 提交方式

改动超过 3 个文件，按上面三步分三个 commit，放在同一个 PR 里（或者接在现有的 PR #5 上），方便一步步看。
