import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { seedCatalog } from "../../scripts/seed";
import { testDb as db } from "./setup";

async function counts() {
  const [row] = await db.execute<{
    problems: number;
    patterns: number;
    items: number;
    presets: number;
  }>(sql`
    select (select count(*)::int from problems) as problems,
           (select count(*)::int from patterns) as patterns,
           (select count(*)::int from preset_list_items) as items,
           (select count(*)::int from preset_lists) as presets`);
  return row;
}

describe("seedCatalog", () => {
  it("is idempotent", async () => {
    await seedCatalog(db);
    const first = await counts();
    await seedCatalog(db);
    expect(await counts()).toEqual(first);
    expect(first).toEqual({ problems: 436, patterns: 18, items: 400, presets: 2 });
  });

  it("rejects a preset that references an unknown slug", async () => {
    await expect(
      seedCatalog(db, {
        patterns: [],
        problems: [],
        presets: [{ key: "x", name: "X", items: [{ slug: "nope", pattern: "stack", order: 1 }] }],
      }),
    ).rejects.toThrow(/unknown slugs: nope/);
  });

  it("keeps NeetCode 150 at 28 / 101 / 21 in the database", async () => {
    await seedCatalog(db);
    const rows = await db.execute<{ difficulty: string; n: number }>(sql`
      select p.difficulty, count(*)::int as n from preset_list_items i
      join problems p on p.id = i.problem_id where i.preset_key = 'neetcode150' group by 1`);
    expect(Object.fromEntries(rows.map((r) => [r.difficulty, r.n]))).toEqual({
      Easy: 28,
      Medium: 101,
      Hard: 21,
    });
  });
});
