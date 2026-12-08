import { describe, expect, it } from "vitest";

import nc150 from "../../data/neetcode150.json";
import nc250 from "../../data/neetcode250.json";
import patterns from "../../data/patterns.json";
import problems from "../../data/problems.neetcode.json";
import { heuristicPattern } from "../../scripts/seed";

const bySlug = new Map(problems.map((p) => [p.slug, p]));
const patternSlugs = new Set(patterns.map((p) => p.slug));

function split(items: { slug: string }[]) {
  const c = { Easy: 0, Medium: 0, Hard: 0 };
  for (const i of items) c[bySlug.get(i.slug)!.difficulty as keyof typeof c]++;
  return c;
}

describe("catalog data", () => {
  it("has 18 patterns and unique problem ids and slugs", () => {
    expect(patterns).toHaveLength(18);
    expect(new Set(problems.map((p) => p.id)).size).toBe(problems.length);
    expect(new Set(problems.map((p) => p.slug)).size).toBe(problems.length);
    expect(problems.every((p) => patternSlugs.has(p.patternSlug))).toBe(true);
  });

  it("NeetCode 150 is 28 easy, 101 medium, 21 hard", () => {
    expect(nc150).toHaveLength(150);
    expect(split(nc150)).toEqual({ Easy: 28, Medium: 101, Hard: 21 });
  });

  it("NeetCode 250 has 250 known problems and contains NeetCode 150", () => {
    expect(nc250).toHaveLength(250);
    expect(nc250.every((i) => bySlug.has(i.slug) && patternSlugs.has(i.pattern))).toBe(true);
    const in250 = new Set(nc250.map((i) => i.slug));
    expect(nc150.every((i) => in250.has(i.slug))).toBe(true);
  });

  it("keeps preset order contiguous from 1", () => {
    for (const list of [nc150, nc250]) {
      expect(list.map((i) => i.order)).toEqual(list.map((_, i) => i + 1));
    }
  });
});

describe("heuristicPattern", () => {
  it("prefers the most specific rule", () => {
    expect(heuristicPattern(["array", "dynamic-programming", "matrix"])).toBe("dp-2d");
    expect(heuristicPattern(["array", "dynamic-programming"])).toBe("dp-1d");
    expect(heuristicPattern(["string", "trie"])).toBe("tries");
    expect(heuristicPattern(["array", "hash-table"])).toBe("arrays-hashing");
    expect(heuristicPattern(["database"])).toBeNull();
  });
});
