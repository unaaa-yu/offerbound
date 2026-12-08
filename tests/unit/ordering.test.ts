import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { comparePositions, keyBetween, keysAfter } from "@/server/domain/ordering";

describe("ordering keys", () => {
  it("generates increasing keys after the last one", () => {
    const keys = keysAfter(null, 200);
    expect([...keys].sort(comparePositions)).toEqual(keys);
    expect(new Set(keys).size).toBe(200);
    const more = keysAfter(keys.at(-1)!, 5);
    expect(comparePositions(keys.at(-1)!, more[0])).toBe(-1);
  });

  it("inserts between neighbours", () => {
    const [a, b] = keysAfter(null, 2);
    const mid = keyBetween(a, b);
    expect(comparePositions(a, mid)).toBe(-1);
    expect(comparePositions(mid, b)).toBe(-1);
    expect(comparePositions(keyBetween(null, a), a)).toBe(-1);
  });

  it("stays ordered after 1000 inserts at the same spot", () => {
    const [a, b] = keysAfter(null, 2);
    let hi = b;
    for (let i = 0; i < 1000; i++) {
      const k = keyBetween(a, hi);
      expect(comparePositions(a, k)).toBe(-1);
      expect(comparePositions(k, hi)).toBe(-1);
      hi = k;
    }
  });

  it("keeps a random sequence of inserts sorted", () => {
    fc.assert(
      fc.property(fc.array(fc.nat(), { minLength: 1, maxLength: 100 }), (picks) => {
        const list: string[] = [];
        for (const p of picks) {
          const i = list.length ? p % (list.length + 1) : 0;
          list.splice(i, 0, keyBetween(list[i - 1] ?? null, list[i] ?? null));
        }
        return list.every((k, i) => i === 0 || comparePositions(list[i - 1], k) === -1);
      }),
    );
  });
});
