import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  addDays,
  asLocalDate,
  diffDays,
  eachDay,
  isLocalDate,
  isValidTimeZone,
  localHour,
  todayIn,
  weekday,
  type LocalDate,
} from "@/server/domain/dates";

const d = asLocalDate;

describe(`dates (process TZ=${process.env.TZ ?? "unset"})`, () => {
  it("validates local dates, including leap days", () => {
    expect(isLocalDate("2028-02-29")).toBe(true);
    expect(isLocalDate("2027-02-29")).toBe(false);
    expect(isLocalDate("2026-13-01")).toBe(false);
    expect(isLocalDate("2026-1-01")).toBe(false);
    expect(() => asLocalDate("nope")).toThrow();
  });

  it("validates time zones", () => {
    expect(isValidTimeZone("America/Los_Angeles")).toBe(true);
    expect(isValidTimeZone("Mars/Base")).toBe(false);
  });

  it("computes today in the user's zone, not the process zone", () => {
    const at = new Date("2026-12-08T07:30:00Z");
    expect(todayIn("America/Los_Angeles", at)).toBe("2026-12-07");
    expect(todayIn("UTC", at)).toBe("2026-12-08");
    expect(todayIn("Asia/Shanghai", at)).toBe("2026-12-08");
    expect(todayIn("Pacific/Auckland", at)).toBe("2026-12-08");
    expect(todayIn("Pacific/Auckland", new Date("2026-12-08T11:00:00Z"))).toBe("2026-12-09");
  });

  it("handles the year boundary", () => {
    const at = new Date("2027-01-01T03:00:00Z");
    expect(todayIn("America/Los_Angeles", at)).toBe("2026-12-31");
    expect(todayIn("Asia/Shanghai", at)).toBe("2027-01-01");
    expect(addDays(d("2026-12-31"), 1)).toBe("2027-01-01");
  });

  it("handles the US spring-forward day (2027-03-14)", () => {
    expect(todayIn("America/Los_Angeles", new Date("2027-03-14T09:59:00Z"))).toBe("2027-03-14");
    expect(localHour("America/Los_Angeles", new Date("2027-03-14T09:59:00Z"))).toBe(1);
    expect(localHour("America/Los_Angeles", new Date("2027-03-14T10:00:00Z"))).toBe(3);
    expect(todayIn("America/Los_Angeles", new Date("2027-03-15T06:59:00Z"))).toBe("2027-03-14");
    expect(todayIn("America/Los_Angeles", new Date("2027-03-15T07:00:00Z"))).toBe("2027-03-15");
    expect(addDays(d("2027-03-13"), 1)).toBe("2027-03-14");
    expect(diffDays(d("2027-03-15"), d("2027-03-13"))).toBe(2);
  });

  it("handles the EU spring-forward day (2027-03-28)", () => {
    expect(localHour("Europe/London", new Date("2027-03-28T00:59:00Z"))).toBe(0);
    expect(localHour("Europe/London", new Date("2027-03-28T01:00:00Z"))).toBe(2);
    expect(eachDay(d("2027-03-27"), d("2027-03-29"))).toEqual([
      "2027-03-27",
      "2027-03-28",
      "2027-03-29",
    ]);
  });

  it("handles leap day 2028-02-29", () => {
    expect(addDays(d("2028-02-28"), 1)).toBe("2028-02-29");
    expect(addDays(d("2028-02-29"), 1)).toBe("2028-03-01");
    expect(addDays(d("2027-02-28"), 1)).toBe("2027-03-01");
    expect(diffDays(d("2028-03-01"), d("2028-02-28"))).toBe(2);
    expect(weekday(d("2028-02-29"))).toBe(2);
  });

  it("computes weekdays with 0 = Sunday", () => {
    expect(weekday(d("2026-12-06"))).toBe(0);
    expect(weekday(d("2026-12-08"))).toBe(2);
    expect(weekday(d("2026-12-12"))).toBe(6);
  });

  it("matches the golden quota window: 2026-12-08 to 2027-02-21 is 76 days inclusive", () => {
    const days = eachDay(d("2026-12-08"), d("2027-02-21"));
    expect(days).toHaveLength(76);
    expect(days.filter((x) => weekday(x) !== 0)).toHaveLength(65);
    expect(eachDay(d("2026-12-09"), d("2026-12-08"))).toEqual([]);
  });

  const arbDate = fc
    .date({
      min: new Date("2000-01-01T00:00:00Z"),
      max: new Date("2100-12-31T00:00:00Z"),
      noInvalidDate: true,
    })
    .map((x) => x.toISOString().slice(0, 10) as LocalDate);

  it("addDays and diffDays are inverse", () => {
    fc.assert(
      fc.property(arbDate, fc.integer({ min: -2000, max: 2000 }), (a, n) => {
        const b = addDays(a, n);
        return isLocalDate(b) && diffDays(b, a) === n;
      }),
    );
  });

  it("eachDay length equals diffDays + 1", () => {
    fc.assert(
      fc.property(arbDate, fc.integer({ min: 0, max: 400 }), (a, n) => {
        const days = eachDay(a, addDays(a, n));
        return days.length === n + 1 && days[n] === addDays(a, n);
      }),
    );
  });

  it("todayIn is within one day of the UTC date", () => {
    const zones = [
      "UTC",
      "America/Los_Angeles",
      "Asia/Shanghai",
      "Pacific/Auckland",
      "Pacific/Kiritimati",
      "Pacific/Pago_Pago",
    ];
    fc.assert(
      fc.property(
        fc.date({
          min: new Date("2000-01-01T00:00:00Z"),
          max: new Date("2100-01-01T00:00:00Z"),
          noInvalidDate: true,
        }),
        fc.constantFrom(...zones),
        (at, tz) => Math.abs(diffDays(todayIn(tz, at), todayIn("UTC", at))) <= 1,
      ),
    );
  });
});
