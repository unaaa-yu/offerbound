import { describe, expect, it } from "vitest";

import { asLocalDate } from "@/server/domain/dates";
import { coinBalance, currentFullness, fed, petMood } from "@/server/domain/pet";

const d = asLocalDate;
// 2026-12-06 is a Sunday.
const SUN = [0];

describe("currentFullness", () => {
  it("is unchanged on the day it was stored", () => {
    expect(currentFullness(80, d("2026-12-08"), d("2026-12-08"), SUN)).toBe(80);
  });

  it("drops 17 per working day", () => {
    expect(currentFullness(80, d("2026-12-08"), d("2026-12-10"), SUN)).toBe(46);
  });

  it("does not drop on rest days", () => {
    expect(currentFullness(80, d("2026-12-05"), d("2026-12-07"), SUN)).toBe(63);
  });

  it("stops at zero", () => {
    expect(currentFullness(80, d("2026-12-01"), d("2027-03-01"), SUN)).toBe(0);
  });

  it("turns sad about three working days without food", () => {
    const f = currentFullness(80, d("2026-12-07"), d("2026-12-10"), SUN);
    expect(petMood(f, false, 12)).toBe("sad");
  });
});

describe("fed", () => {
  it("adds 35 and caps at 100", () => {
    expect(fed(40)).toBe(75);
    expect(fed(90)).toBe(100);
  });
});

describe("coinBalance", () => {
  it("is converted XP minus coins spent", () => {
    expect(coinBalance(100, 1, 30)).toBe(70);
  });

  it("adds 30 coins per level above 1", () => {
    expect(coinBalance(0, 3, 0)).toBe(60);
    expect(coinBalance(10, 2, 30)).toBe(10);
  });

  it("never goes negative", () => {
    expect(coinBalance(20, 1, 30)).toBe(0);
  });
});

describe("petMood", () => {
  it("follows fullness during the day", () => {
    expect(petMood(60, false, 12)).toBe("happy");
    expect(petMood(59, false, 12)).toBe("hungry");
    expect(petMood(30, false, 12)).toBe("hungry");
    expect(petMood(29, false, 12)).toBe("sad");
  });

  it("sleeps on rest days and at night", () => {
    expect(petMood(10, true, 12)).toBe("sleep");
    expect(petMood(90, false, 23)).toBe("sleep");
    expect(petMood(90, false, 6)).toBe("sleep");
    expect(petMood(90, false, 7)).toBe("happy");
  });
});
