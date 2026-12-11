import { diffDays, type LocalDate } from "./dates";
import { keysAfter } from "./ordering";
import type { Difficulty, Weights } from "./quota";

export type TaskKind = "problem" | "review" | "paper" | "project_task" | "application" | "custom";
export type TaskStatus = "todo" | "done" | "skipped" | "carried";
export type TaskSource = "auto_new" | "auto_review" | "auto_application" | "carryover" | "manual";
export type EstTable = Record<Difficulty, number>;

export const GROUP_LABELS = {
  problems: "Problems",
  reviews: "Reviews",
  research: "Research & Projects",
  other: "Other",
} as const;

export function groupFor(kind: TaskKind): string {
  switch (kind) {
    case "problem":
      return GROUP_LABELS.problems;
    case "review":
      return GROUP_LABELS.reviews;
    case "paper":
    case "project_task":
      return GROUP_LABELS.research;
    default:
      return GROUP_LABELS.other;
  }
}

export function buildDedupeKey(kind: TaskKind, ref: string | number): string {
  return `${kind}:${ref}`;
}

/** Completions can be undone on the plan's own day and the day after, never earlier. */
export function canUncomplete(planDate: LocalDate, today: LocalDate): boolean {
  const age = diffDays(today, planDate);
  return age === 0 || age === 1;
}

export type ExistingTask = {
  dedupeKey: string;
  kind: TaskKind;
  listId: string | null;
  status: TaskStatus;
  difficulty: Difficulty | null;
};

export type CarryableTask = {
  id: string;
  kind: TaskKind;
  dedupeKey: string;
  title: string;
  subGoal: string | null;
  estMinutes: number;
  groupLabel: string | null;
  listId: string | null;
  problemId: number | null;
  paperId: string | null;
  projectTaskId: string | null;
  applicationId: string | null;
  difficulty: Difficulty | null;
  pinned: boolean;
  carryCount: number;
  originDate: LocalDate;
};

export type Candidate = { problemId: number; title: string; difficulty: Difficulty };

export type ListPlanInput = {
  listId: string;
  priority: number;
  quotaPoints: number;
  weights: Weights;
  candidates: readonly Candidate[];
};

export type PlannerInput = {
  date: LocalDate;
  existing: readonly ExistingTask[];
  previousUnfinished: readonly CarryableTask[];
  /** Problems already solved; unfinished tasks for them are not carried. */
  solvedProblemIds: ReadonlySet<number>;
  lists: readonly ListPlanInput[];
  /** Dedupe keys already planned on a later day; top-up leaves them for that day. */
  scheduledLater?: ReadonlySet<string>;
  estMinutes: EstTable;
  lastPosition: string | null;
};

export type NewTask = {
  kind: TaskKind;
  dedupeKey: string;
  title: string;
  subGoal: string | null;
  estMinutes: number;
  groupLabel: string;
  listId: string | null;
  problemId: number | null;
  paperId: string | null;
  projectTaskId: string | null;
  applicationId: string | null;
  source: TaskSource;
  pinned: boolean;
  carryCount: number;
  originDate: LocalDate;
  carriedFromId: string | null;
  position: string;
};

export type PlannerOutput = { toInsert: NewTask[]; toMarkCarried: string[] };

export function problemTask(
  c: Candidate,
  listId: string | null,
  date: LocalDate,
  est: EstTable,
  source: TaskSource,
): Omit<NewTask, "position"> {
  return {
    kind: "problem",
    dedupeKey: buildDedupeKey("problem", c.problemId),
    title: c.title,
    subGoal: null,
    estMinutes: est[c.difficulty],
    groupLabel: GROUP_LABELS.problems,
    listId,
    problemId: c.problemId,
    paperId: null,
    projectTaskId: null,
    applicationId: null,
    source,
    pinned: source === "manual",
    carryCount: 0,
    originDate: date,
    carriedFromId: null,
  };
}

/**
 * Tops up a day's plan. Calling it again with its own output as `existing` adds nothing, so the
 * service can run it on every visit; carry-over is only passed in on the first generation.
 */
export function planDay(i: PlannerInput): PlannerOutput {
  const keys = new Set(i.existing.map((t) => t.dedupeKey));
  const out: Omit<NewTask, "position">[] = [];
  const outDifficulty = new Map<string, Difficulty | null>();
  const push = (t: Omit<NewTask, "position">, difficulty: Difficulty | null) => {
    if (keys.has(t.dedupeKey)) return false;
    keys.add(t.dedupeKey);
    out.push(t);
    outDifficulty.set(t.dedupeKey, difficulty);
    return true;
  };

  for (const t of i.previousUnfinished) {
    if (t.problemId !== null && t.kind === "problem" && i.solvedProblemIds.has(t.problemId))
      continue;
    push(
      {
        kind: t.kind,
        dedupeKey: t.dedupeKey,
        title: t.title,
        subGoal: t.subGoal,
        estMinutes: t.estMinutes,
        groupLabel: t.groupLabel ?? groupFor(t.kind),
        listId: t.listId,
        problemId: t.problemId,
        paperId: t.paperId,
        projectTaskId: t.projectTaskId,
        applicationId: t.applicationId,
        source: "carryover",
        pinned: t.pinned,
        carryCount: t.carryCount + 1,
        originDate: t.originDate,
        carriedFromId: t.id,
      },
      t.difficulty,
    );
  }

  const lists = [...i.lists].sort((a, b) => a.priority - b.priority);
  for (const l of lists) {
    let have = 0;
    for (const t of i.existing) {
      // Skipped and moved-out problems still count: the day already spent them.
      if (t.kind === "problem" && t.listId === l.listId && t.difficulty) {
        have += l.weights[t.difficulty];
      }
    }
    for (const t of out) {
      const d = outDifficulty.get(t.dedupeKey);
      if (t.kind === "problem" && t.listId === l.listId && d) have += l.weights[d];
    }
    let need = l.quotaPoints - have;
    for (const c of l.candidates) {
      if (need <= 0) break;
      if (keys.has(buildDedupeKey("review", c.problemId))) continue;
      if (i.scheduledLater?.has(buildDedupeKey("problem", c.problemId))) continue;
      if (push(problemTask(c, l.listId, i.date, i.estMinutes, "auto_new"), c.difficulty)) {
        need -= l.weights[c.difficulty];
      }
    }
  }

  const positions = keysAfter(i.lastPosition, out.length);
  return {
    toInsert: out.map((t, n) => ({ ...t, position: positions[n] })),
    toMarkCarried: i.previousUnfinished.map((t) => t.id),
  };
}

/** The next problem worth pulling in by hand: the first candidate of the highest-priority list. */
export function nextCandidate(
  lists: readonly ListPlanInput[],
  takenKeys: ReadonlySet<string>,
): { listId: string; candidate: Candidate } | null {
  for (const l of [...lists].sort((a, b) => a.priority - b.priority)) {
    const c = l.candidates.find((c) => !takenKeys.has(buildDedupeKey("problem", c.problemId)));
    if (c) return { listId: l.listId, candidate: c };
  }
  return null;
}
