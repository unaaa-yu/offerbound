/**
 * Builds data/*.json from data/raw/*. Run with `pnpm data:build`; commit the outputs.
 * Sources: neetcode-gh `.problemSiteData.json` (metadata, NC150 flag), the NeetCode 250 page
 * read on 2026-12-08 (neetcode250.txt), and LeetCode GraphQL overrides.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { PATTERNS } from "../src/lib/constants";

type Difficulty = "Easy" | "Medium" | "Hard";
type SiteEntry = {
  problem: string;
  pattern: string;
  link: string;
  difficulty: Difficulty;
  code: string;
  premium?: boolean;
  neetcode150?: boolean;
};
type Problem = {
  id: number;
  slug: string;
  title: string;
  difficulty: Difficulty;
  isPremium: boolean;
  patternSlug: string;
  url: string;
};
type PresetItem = { slug: string; pattern: string; order: number };

const root = join(import.meta.dirname, "..");
const readJson = <T>(p: string): T => JSON.parse(readFileSync(join(root, p), "utf8")) as T;
const write = (p: string, data: unknown) =>
  writeFileSync(join(root, p), `${JSON.stringify(data, null, 2)}\n`);

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`build-neetcode: ${msg}`);
}

const slugByName = new Map<string, string>(PATTERNS.map((p) => [p.name, p.slug]));
const patternSlug = (name: string) => {
  const slug = slugByName.get(name);
  assert(slug, `unknown pattern "${name}"`);
  return slug;
};

const site = readJson<SiteEntry[]>("data/raw/neetcode-site.json").filter(
  (e) => e.pattern !== "JavaScript",
);
const overrides = readJson<{
  corrections: Record<string, Partial<Pick<Problem, "id" | "difficulty" | "isPremium">>>;
  extraProblems: Omit<Problem, "patternSlug" | "url">[];
}>("data/raw/leetcode-overrides.json");
const nc250Rows = readFileSync(join(root, "data/raw/neetcode250.txt"), "utf8")
  .trim()
  .split("\n")
  .map((line) => {
    const [slug, pattern] = line.split("|");
    return { slug, pattern };
  });

const problems = new Map<string, Problem>();
for (const e of site) {
  const slug = e.link.replace(/\/$/, "");
  const id = Number(/^(\d+)-/.exec(e.code)?.[1]);
  assert(Number.isInteger(id), `no id in code "${e.code}"`);
  problems.set(slug, {
    id,
    slug,
    title: e.problem,
    difficulty: e.difficulty,
    isPremium: !!e.premium,
    patternSlug: patternSlug(e.pattern),
    url: `https://leetcode.com/problems/${slug}/`,
    ...overrides.corrections[slug],
  });
}
for (const slug of Object.keys(overrides.corrections)) {
  assert(problems.has(slug), `correction for unknown slug "${slug}"`);
}
const nc250Pattern = new Map(nc250Rows.map((r) => [r.slug, patternSlug(r.pattern)]));
for (const x of overrides.extraProblems) {
  assert(!problems.has(x.slug), `extra problem "${x.slug}" already exists`);
  const p = nc250Pattern.get(x.slug);
  assert(p, `extra problem "${x.slug}" is not in NeetCode 250`);
  problems.set(x.slug, { ...x, patternSlug: p, url: `https://leetcode.com/problems/${x.slug}/` });
}

const all = [...problems.values()].sort((a, b) => a.id - b.id);
assert(new Set(all.map((p) => p.id)).size === all.length, "duplicate problem ids");

const nc150: PresetItem[] = site
  .filter((e) => e.neetcode150)
  .map((e, i) => ({
    slug: e.link.replace(/\/$/, ""),
    pattern: patternSlug(e.pattern),
    order: i + 1,
  }));
const nc250: PresetItem[] = nc250Rows.map((r, i) => ({
  slug: r.slug,
  pattern: patternSlug(r.pattern),
  order: i + 1,
}));

function difficultyCounts(items: PresetItem[]) {
  const c = { Easy: 0, Medium: 0, Hard: 0 };
  for (const it of items) {
    const p = problems.get(it.slug);
    assert(p, `preset slug "${it.slug}" has no problem`);
    c[p.difficulty]++;
  }
  return c;
}

const c150 = difficultyCounts(nc150);
assert(nc150.length === 150, `NC150 has ${nc150.length} items`);
assert(
  c150.Easy === 28 && c150.Medium === 101 && c150.Hard === 21,
  `NC150 split ${JSON.stringify(c150)}`,
);
assert(
  nc250.length === 250 && new Set(nc250.map((i) => i.slug)).size === 250,
  "NC250 must have 250 unique slugs",
);
const in250 = new Set(nc250.map((i) => i.slug));
assert(
  nc150.every((i) => in250.has(i.slug)),
  "NC150 must be a subset of NC250",
);

write(
  "data/patterns.json",
  PATTERNS.map((p, i) => ({ ...p, sortOrder: i + 1 })),
);
write("data/problems.neetcode.json", all);
write("data/neetcode150.json", nc150);
write("data/neetcode250.json", nc250);

console.log(
  `problems=${all.length} nc150=${nc150.length} ${JSON.stringify(c150)} nc250=${nc250.length} ${JSON.stringify(difficultyCounts(nc250))}`,
);
