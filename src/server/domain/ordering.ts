import { generateKeyBetween, generateNKeysBetween } from "fractional-indexing";

// Keys sort by code unit, not by locale. Order in SQL with COLLATE "C" or sort with comparePositions.
export function comparePositions(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function keyBetween(before: string | null, after: string | null): string {
  return generateKeyBetween(before, after);
}

export function keysAfter(last: string | null, n: number): string[] {
  return generateNKeysBetween(last, null, n);
}
