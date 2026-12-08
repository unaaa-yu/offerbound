/**
 * Idempotent catalog seed: patterns, problems and preset lists. Run with `pnpm db:seed`.
 * Uses DIRECT_URL when set. Never deletes problems; preset membership is replaced as a whole.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { sql } from "drizzle-orm";

import { createDb, type Db } from "../src/server/db/client";
import { patterns, presetListItems, presetLists, problems } from "../src/server/db/schema";

type Difficulty = "Easy" | "Medium" | "Hard";
type CatalogProblem = {
  id: number;
  slug: string;
  title: string;
  difficulty: Difficulty;
  isPremium: boolean;
  patternSlug?: string | null;
  acRate?: number | null;
  topicTags?: string[];
};
type PresetItem = { slug: string; pattern: string; order: number };

export const PRESETS = [
  { key: "neetcode150", name: "NeetCode 150", file: "data/neetcode150.json" },
  { key: "neetcode250", name: "NeetCode 250", file: "data/neetcode250.json" },
] as const;
export const PRESET_VERSION = "2026-12-08";

export type CatalogData = {
  patterns: { slug: string; name: string; sortOrder: number }[];
  problems: CatalogProblem[];
  presets: { key: string; name: string; items: PresetItem[] }[];
};

const root = join(import.meta.dirname, "..");
const readJson = <T>(p: string): T => JSON.parse(readFileSync(join(root, p), "utf8")) as T;

// Topic tag → pattern for problems outside NeetCode; the first matching rule wins.
const TAG_RULES: [string[], string][] = [
  [["trie"], "tries"],
  [["dynamic-programming", "matrix"], "dp-2d"],
  [["dynamic-programming"], "dp-1d"],
  [["backtracking"], "backtracking"],
  [["heap-priority-queue"], "heap-priority-queue"],
  [["sliding-window"], "sliding-window"],
  [["two-pointers"], "two-pointers"],
  [["binary-search"], "binary-search"],
  [["linked-list"], "linked-list"],
  [["stack"], "stack"],
  [["monotonic-stack"], "stack"],
  [["shortest-path"], "advanced-graphs"],
  [["minimum-spanning-tree"], "advanced-graphs"],
  [["graph"], "graphs"],
  [["union-find"], "graphs"],
  [["binary-tree"], "trees"],
  [["tree"], "trees"],
  [["bit-manipulation"], "bit-manipulation"],
  [["greedy"], "greedy"],
  [["geometry"], "math-geometry"],
  [["math"], "math-geometry"],
  [["hash-table"], "arrays-hashing"],
  [["array"], "arrays-hashing"],
  [["string"], "arrays-hashing"],
];

export function heuristicPattern(tags: readonly string[]): string | null {
  return TAG_RULES.find(([need]) => need.every((t) => tags.includes(t)))?.[1] ?? null;
}

export function loadCatalogData(): CatalogData {
  const neetcode = readJson<CatalogProblem[]>("data/problems.neetcode.json");
  const byId = new Map<number, CatalogProblem>();
  const snapshotPath = "data/problems.snapshot.json";
  if (existsSync(join(root, snapshotPath))) {
    for (const p of readJson<CatalogProblem[]>(snapshotPath)) {
      byId.set(p.id, { ...p, patternSlug: heuristicPattern(p.topicTags ?? []) });
    }
  }
  for (const p of neetcode) byId.set(p.id, { ...byId.get(p.id), ...p });
  return {
    patterns: readJson("data/patterns.json"),
    problems: [...byId.values()],
    presets: PRESETS.map((p) => ({
      key: p.key,
      name: p.name,
      items: readJson<PresetItem[]>(p.file),
    })),
  };
}

const neetcodeIds = () =>
  new Set(readJson<CatalogProblem[]>("data/problems.neetcode.json").map((p) => p.id));

export async function seedCatalog(db: Db, data: CatalogData = loadCatalogData()) {
  const fromNeetcode = neetcodeIds();
  const idBySlug = new Map(data.problems.map((p) => [p.slug, p.id]));
  for (const preset of data.presets) {
    const missing = preset.items.filter((i) => !idBySlug.has(i.slug)).map((i) => i.slug);
    if (missing.length)
      throw new Error(`Preset ${preset.key} references unknown slugs: ${missing.join(", ")}`);
  }

  await db.transaction(async (tx) => {
    await tx
      .insert(patterns)
      .values(data.patterns)
      .onConflictDoUpdate({
        target: patterns.slug,
        set: { name: sql`excluded.name`, sortOrder: sql`excluded.sort_order` },
      });

    const rows = data.problems.map((p) => ({
      id: p.id,
      slug: p.slug,
      title: p.title,
      difficulty: p.difficulty,
      isPremium: p.isPremium,
      topicTags: p.topicTags ?? [],
      acRate: p.acRate ?? null,
      patternSlug: p.patternSlug ?? null,
      patternSource: p.patternSlug
        ? fromNeetcode.has(p.id)
          ? ("neetcode" as const)
          : ("heuristic" as const)
        : null,
      url: `https://leetcode.com/problems/${p.slug}/`,
    }));
    for (let i = 0; i < rows.length; i += 500) {
      await tx
        .insert(problems)
        .values(rows.slice(i, i + 500))
        .onConflictDoUpdate({
          target: problems.id,
          set: {
            slug: sql`excluded.slug`,
            title: sql`excluded.title`,
            difficulty: sql`excluded.difficulty`,
            isPremium: sql`excluded.is_premium`,
            topicTags: sql`CASE WHEN cardinality(excluded.topic_tags) > 0 THEN excluded.topic_tags ELSE ${problems.topicTags} END`,
            acRate: sql`coalesce(excluded.ac_rate, ${problems.acRate})`,
            patternSlug: sql`excluded.pattern_slug`,
            patternSource: sql`excluded.pattern_source`,
            url: sql`excluded.url`,
            updatedAt: sql`now()`,
          },
        });
    }

    for (const preset of data.presets) {
      await tx
        .insert(presetLists)
        .values({ key: preset.key, name: preset.name, version: PRESET_VERSION })
        .onConflictDoUpdate({
          target: presetLists.key,
          set: { name: preset.name, version: PRESET_VERSION },
        });
      await tx.delete(presetListItems).where(sql`${presetListItems.presetKey} = ${preset.key}`);
      await tx.insert(presetListItems).values(
        preset.items.map((i) => ({
          presetKey: preset.key,
          problemId: idBySlug.get(i.slug)!,
          patternSlug: i.pattern,
          sortOrder: i.order,
        })),
      );
    }
  });
  return {
    problems: data.problems.length,
    presets: data.presets.map((p) => [p.key, p.items.length]),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!url) throw new Error("Set DIRECT_URL or DATABASE_URL");
  const db = createDb(url);
  seedCatalog(db)
    .then((r) => console.log("seeded", JSON.stringify(r)))
    .finally(() => db.$client.end());
}
