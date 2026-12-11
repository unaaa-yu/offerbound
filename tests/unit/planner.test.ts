import fc from "fast-check";
import { describe, expect, it } from "vitest";

import nc150 from "../../data/neetcode150.json";
import problems from "../../data/problems.neetcode.json";
import { asLocalDate } from "@/server/domain/dates";
import { comparePositions } from "@/server/domain/ordering";
import {
  canUncomplete,
  nextCandidate,
  planDay,
  type CarryableTask,
  type Candidate,
  type ExistingTask,
  type ListPlanInput,
  type NewTask,
  type PlannerInput,
} from "@/server/domain/planner";
import type { Difficulty } from "@/server/domain/quota";

const d = asLocalDate;
const DATE = d("2026-12-08");
const W = { Easy: 1, Medium: 2, Hard: 3 };
const EST = { Easy: 20, Medium: 35, Hard: 50 };
const bySlug = new Map(problems.map((p) => [p.slug, p]));
const NC150: Candidate[] = nc150.map((i) => {
  const p = bySlug.get(i.slug)!;
  return { problemId: p.id, title: p.title, difficulty: p.difficulty as Difficulty };
});

const list = (over: Partial<ListPlanInput> = {}): ListPlanInput => ({
  listId: "L1",
  priority: 0,
  quotaPoints: 5,
  weights: W,
  candidates: NC150,
  ...over,
});

const input = (over: Partial<PlannerInput> = {}): PlannerInput => ({
  date: DATE,
  existing: [],
  previousUnfinished: [],
  solvedProblemIds: new Set(),
  lists: [list()],
  estMinutes: EST,
  lastPosition: null,
  ...over,
});

const asExisting = (tasks: NewTask[], difficulty: (t: NewTask) => Difficulty | null) =>
  tasks.map<ExistingTask>((t) => ({
    dedupeKey: t.dedupeKey,
    kind: t.kind,
    listId: t.listId,
    status: "todo",
    difficulty: difficulty(t),
  }));

const diffOf = new Map(NC150.map((c) => [c.problemId, c.difficulty]));
const difficultyOf = (t: NewTask) => (t.problemId ? (diffOf.get(t.problemId) ?? null) : null);
const points = (tasks: NewTask[]) => tasks.reduce((s, t) => s + W[difficultyOf(t)!], 0);

const carryable = (
  over: Partial<CarryableTask> & Pick<CarryableTask, "id" | "dedupeKey">,
): CarryableTask => ({
  kind: "custom",
  title: "Send 5 applications",
  subGoal: null,
  estMinutes: 30,
  groupLabel: "Other",
  listId: null,
  problemId: null,
  paperId: null,
  projectTaskId: null,
  applicationId: null,
  difficulty: null,
  pinned: false,
  carryCount: 0,
  originDate: d("2026-12-07"),
  ...over,
});

describe("planDay", () => {
  it("fills NeetCode 150's first day to 5 points in list order", () => {
    const { toInsert } = planDay(input());
    expect(toInsert.map((t) => t.title)).toEqual([
      "Contains Duplicate",
      "Valid Anagram",
      "Two Sum",
      "Group Anagrams",
    ]);
    expect(points(toInsert)).toBe(5);
    expect(toInsert.every((t) => t.source === "auto_new" && !t.pinned && t.listId === "L1")).toBe(
      true,
    );
    expect(toInsert.map((t) => t.estMinutes)).toEqual([20, 20, 20, 35]);
  });

  it("leaves problems already scheduled on a later day for that day", () => {
    const later = new Set([`problem:${NC150[0].problemId}`]);
    const { toInsert } = planDay(input({ scheduledLater: later }));
    expect(toInsert.map((t) => t.title)).toEqual([
      "Valid Anagram",
      "Two Sum",
      "Group Anagrams",
      "Top K Frequent Elements",
    ]);
  });

  it("adds nothing when run again on its own output", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 20 }), fc.integer({ min: 0, max: 20 }), (q1, q2) => {
        const lists = [
          list({ quotaPoints: q1 }),
          list({ listId: "L2", priority: 1, quotaPoints: q2 }),
        ];
        const first = planDay(input({ lists }));
        const again = planDay(input({ lists, existing: asExisting(first.toInsert, difficultyOf) }));
        expect(again.toInsert).toEqual([]);
      }),
    );
  });

  it("overshoots each list's quota by less than one problem", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 40 }), fc.integer({ min: 0, max: 149 }), (q, skip) => {
        const candidates = NC150.slice(skip);
        const { toInsert } = planDay(input({ lists: [list({ quotaPoints: q, candidates })] }));
        const total = points(toInsert);
        const available = candidates.reduce((s, c) => s + W[c.difficulty], 0);
        if (available < q) {
          expect(total).toBe(available);
          return;
        }
        expect(total).toBeGreaterThanOrEqual(q);
        expect(total - W[difficultyOf(toInsert.at(-1)!)!]).toBeLessThan(q);
      }),
    );
  });

  it("never repeats a dedupe key and keeps positions increasing after the last one", () => {
    const lists = [list(), list({ listId: "L2", priority: 1, quotaPoints: 8 })];
    const { toInsert } = planDay(input({ lists, lastPosition: "a5" }));
    expect(new Set(toInsert.map((t) => t.dedupeKey)).size).toBe(toInsert.length);
    const positions = toInsert.map((t) => t.position);
    expect(positions.every((p) => comparePositions(p, "a5") > 0)).toBe(true);
    expect([...positions].sort(comparePositions)).toEqual(positions);
    expect(toInsert.filter((t) => t.listId === "L2").map((t) => t.title)[0]).toBe(
      "Top K Frequent Elements",
    );
  });

  it("serves lists by priority", () => {
    const lists = [
      list({ listId: "late", priority: 5, quotaPoints: 1 }),
      list({ listId: "early", priority: 1, quotaPoints: 1 }),
    ];
    const { toInsert } = planDay(input({ lists }));
    expect(toInsert.map((t) => [t.listId, t.title])).toEqual([
      ["early", "Contains Duplicate"],
      ["late", "Valid Anagram"],
    ]);
  });

  it("carries unfinished tasks once, counting them toward their list", () => {
    const prev = [
      carryable({ id: "t1", dedupeKey: "custom:t1", carryCount: 2, originDate: d("2026-12-05") }),
      carryable({
        id: "t2",
        kind: "problem",
        dedupeKey: "problem:49",
        title: "Group Anagrams",
        problemId: 49,
        listId: "L1",
        difficulty: "Medium",
        groupLabel: "Problems",
        estMinutes: 35,
      }),
      carryable({
        id: "t3",
        kind: "problem",
        dedupeKey: "problem:217",
        problemId: 217,
        listId: "L1",
        difficulty: "Easy",
      }),
    ];
    const { toInsert, toMarkCarried } = planDay(
      input({ previousUnfinished: prev, solvedProblemIds: new Set([217]) }),
    );
    expect(toMarkCarried).toEqual(["t1", "t2", "t3"]);
    const carried = toInsert.filter((t) => t.source === "carryover");
    expect(carried.map((t) => [t.carriedFromId, t.carryCount, t.originDate])).toEqual([
      ["t1", 3, "2026-12-05"],
      ["t2", 1, "2026-12-07"],
    ]);
    // 2 points carried in, so only 3 new points: Contains Duplicate, Valid Anagram, Two Sum.
    expect(toInsert.filter((t) => t.source === "auto_new").map((t) => t.problemId)).toEqual([
      217, 242, 1,
    ]);
  });

  it("does not carry a task that is already on the day", () => {
    const prev = [carryable({ id: "t1", dedupeKey: "custom:t1" })];
    const existing: ExistingTask[] = [
      { dedupeKey: "custom:t1", kind: "custom", listId: null, status: "todo", difficulty: null },
    ];
    expect(planDay(input({ previousUnfinished: prev, existing, lists: [] })).toInsert).toEqual([]);
  });

  it("brings no new problems on a rest day but still carries", () => {
    const prev = [carryable({ id: "t1", dedupeKey: "custom:t1" })];
    const { toInsert } = planDay(
      input({ previousUnfinished: prev, lists: [list({ quotaPoints: 0 })] }),
    );
    expect(toInsert.map((t) => t.dedupeKey)).toEqual(["custom:t1"]);
  });

  it("counts done and skipped tasks toward the quota and skips problems due for review", () => {
    const existing: ExistingTask[] = [
      {
        dedupeKey: "problem:217",
        kind: "problem",
        listId: "L1",
        status: "done",
        difficulty: "Easy",
      },
      {
        dedupeKey: "problem:242",
        kind: "problem",
        listId: "L1",
        status: "skipped",
        difficulty: "Easy",
      },
      { dedupeKey: "review:1", kind: "review", listId: null, status: "todo", difficulty: "Easy" },
    ];
    const { toInsert } = planDay(input({ existing }));
    expect(toInsert.map((t) => t.problemId)).toEqual([49, 347]);
  });
});

describe("canUncomplete", () => {
  it.each([
    ["2026-12-08", true],
    ["2026-12-07", true],
    ["2026-12-06", false],
    ["2026-12-09", false],
  ])("plan %s on 2026-12-08 → %s", (plan, ok) => {
    expect(canUncomplete(d(plan), DATE)).toBe(ok);
  });
});

describe("nextCandidate", () => {
  it("takes the first free problem of the highest-priority list", () => {
    const lists = [list({ listId: "b", priority: 2 }), list({ listId: "a", priority: 1 })];
    expect(nextCandidate(lists, new Set(["problem:217", "problem:242"]))).toEqual({
      listId: "a",
      candidate: NC150[2],
    });
    expect(nextCandidate([list({ candidates: [] })], new Set())).toBeNull();
  });
});
