import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { profiles, quotaHits } from "@/server/db/schema";
import { addDays, asLocalDate } from "@/server/domain/dates";
import { getProgress } from "@/server/queries/progress";
import * as lists from "@/server/services/list.service";
import * as practice from "@/server/services/practice.service";

import { seedCatalog } from "../../scripts/seed";
import { testDb as db } from "./setup";

const A = "00000000-0000-4000-8000-00000000000a";
// Tuesday; Sunday is the default rest day.
const TODAY = asLocalDate("2026-12-08");
const TWO_SUM = 1;
const VALID_ANAGRAM = 242;
const THREE_SUM = 15;

beforeEach(async () => {
  await seedCatalog(db);
  await db.insert(profiles).values({ id: A, email: "a@example.com" });
});

const log = (problemId: number, outcome: practice.LogInput["outcome"], today = TODAY) =>
  practice.logPractice(db, A, { problemId, outcome, source: "quick" }, today);

const hits = () => db.select().from(quotaHits).where(eq(quotaHits.userId, A));

/** Two Easy problems due by tomorrow: today's quota is 1 point. */
async function listDueTomorrow(today = TODAY) {
  const { listId } = await lists.createManualList(
    db,
    A,
    { name: "Mini", deadline: addDays(today, 8) },
    today,
  );
  await lists.addProblemsToList(db, A, { listId, problemIds: [TWO_SUM, VALID_ANAGRAM] });
}

describe("progress", () => {
  it("starts at level 1 with nothing logged", async () => {
    expect(await getProgress(db, A, TODAY)).toEqual({
      xp: 0,
      level: 1,
      intoLevel: 0,
      toNext: 100,
      streak: 0,
    });
  });

  it("adds XP per log and counts a problem once per day", async () => {
    await log(TWO_SUM, "failed");
    await log(TWO_SUM, "solved_alone");
    await log(THREE_SUM, "with_hint");
    const p = await getProgress(db, A, TODAY);
    expect(p.xp).toBe(10 + 14);
    expect(p.streak).toBe(1);
  });

  it("records one quota hit when today's quota is met", async () => {
    await listDueTomorrow();
    await log(TWO_SUM, "failed");
    expect(await hits()).toHaveLength(0);
    await log(TWO_SUM, "solved_alone");
    await log(VALID_ANAGRAM, "solved_alone");
    expect(await hits()).toEqual([{ userId: A, day: "2026-12-08" }]);
    expect((await getProgress(db, A, TODAY)).xp).toBe(10 + 10 + 20);
  });

  it("gives no quota hit for a backdated log", async () => {
    await listDueTomorrow();
    await practice.logPractice(
      db,
      A,
      {
        problemId: TWO_SUM,
        outcome: "solved_alone",
        source: "quick",
        practicedOn: addDays(TODAY, -1),
      },
      TODAY,
    );
    expect(await hits()).toHaveLength(0);
  });

  it("gives no quota hit on a rest day", async () => {
    const sunday = asLocalDate("2026-12-06");
    await listDueTomorrow(sunday);
    await log(TWO_SUM, "solved_alone", sunday);
    expect(await hits()).toHaveLength(0);
  });
});
