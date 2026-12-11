import { and, asc, eq, ilike, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";

import type { Conn } from "@/server/db/client";
import { listItems, patterns, problemLists, problems, userProblems } from "@/server/db/schema";
import type { LocalDate } from "@/server/domain/dates";
import { comparePositions } from "@/server/domain/ordering";
import {
  computeQuota,
  isDone,
  type Difficulty,
  type ProblemStatus,
  type QuotaResult,
} from "@/server/domain/quota";
import { getOwnedList } from "@/server/services/list.service";
import { getPlanSettings, weightsFor, type PlanSettings } from "@/server/services/settings";

type ListRow = typeof problemLists.$inferSelect;

export type ListItemView = {
  id: string;
  listId: string;
  problemId: number;
  slug: string;
  title: string;
  difficulty: Difficulty;
  isPremium: boolean;
  url: string;
  patternSlug: string;
  position: string;
  status: ProblemStatus;
  firstSolvedOn: string | null;
};

export type ListSummary = {
  id: string;
  name: string;
  source: ListRow["source"];
  deadline: string | null;
  isActive: boolean;
  priority: number;
  archived: boolean;
  bufferDays: number;
  weightMode: "by_difficulty" | "uniform";
  bufferOverridden: boolean;
  weightModeOverridden: boolean;
  itemCount: number;
  doneCount: number;
  quota: QuotaResult;
};

async function itemsFor(db: Conn, userId: string, listIds: string[]) {
  if (listIds.length === 0) return [];
  const rows = await db
    .select({
      listId: listItems.listId,
      id: listItems.id,
      problemId: listItems.problemId,
      slug: problems.slug,
      title: problems.title,
      difficulty: problems.difficulty,
      isPremium: problems.isPremium,
      url: problems.url,
      patternSlug: listItems.patternSlug,
      position: listItems.position,
      status: userProblems.status,
      firstSolvedOn: userProblems.firstSolvedOn,
    })
    .from(listItems)
    .innerJoin(problems, eq(problems.id, listItems.problemId))
    .leftJoin(
      userProblems,
      and(eq(userProblems.problemId, listItems.problemId), eq(userProblems.userId, userId)),
    )
    .where(and(eq(listItems.userId, userId), inArray(listItems.listId, listIds)));
  return rows
    .map((r) => ({ ...r, status: (r.status ?? "not_started") as ProblemStatus }))
    .sort((a, b) => comparePositions(a.position, b.position));
}

type QuotaItem = { difficulty: Difficulty; status: ProblemStatus; firstSolvedOn: string | null };

function summarize(
  list: ListRow,
  items: QuotaItem[],
  settings: PlanSettings,
  today: LocalDate,
): ListSummary {
  const weightMode = list.weightMode ?? settings.weightMode;
  const bufferDays = list.bufferDays ?? settings.bufferDays;
  const weights = weightsFor(weightMode, settings);
  const todayDonePoints = items
    .filter((i) => isDone(i.status) && i.firstSolvedOn === today)
    .reduce((sum, i) => sum + weights[i.difficulty], 0);
  return {
    id: list.id,
    name: list.name,
    source: list.source,
    deadline: list.deadline,
    isActive: list.isActive,
    priority: list.priority,
    archived: list.archivedAt !== null,
    bufferDays,
    weightMode,
    bufferOverridden: list.bufferDays !== null,
    weightModeOverridden: list.weightMode !== null,
    itemCount: items.length,
    doneCount: items.filter((i) => isDone(i.status)).length,
    quota: computeQuota({
      today,
      deadline: list.deadline as LocalDate | null,
      bufferDays,
      restWeekdays: settings.restWeekdays,
      items,
      weights,
      anchorDate: list.anchorDate as LocalDate,
      anchorDonePoints: list.anchorDonePoints,
      todayDonePoints,
    }),
  };
}

export async function getListsOverview(db: Conn, userId: string, today: LocalDate) {
  const settings = await getPlanSettings(db, userId);
  const lists = await db
    .select()
    .from(problemLists)
    .where(eq(problemLists.userId, userId))
    .orderBy(asc(problemLists.priority), asc(problemLists.createdAt));
  const items = await itemsFor(
    db,
    userId,
    lists.map((l) => l.id),
  );
  return lists.map((l) =>
    summarize(
      l,
      items.filter((i) => i.listId === l.id),
      settings,
      today,
    ),
  );
}

export type ListPlan = {
  summary: ListSummary;
  weights: ReturnType<typeof weightsFor>;
  candidates: { problemId: number; title: string; difficulty: Difficulty }[];
};

/** Lists that feed the daily plan: active, not archived, with a deadline, by priority. */
export async function activeListPlans(
  db: Conn,
  userId: string,
  today: LocalDate,
): Promise<ListPlan[]> {
  const settings = await getPlanSettings(db, userId);
  const lists = await db
    .select()
    .from(problemLists)
    .where(
      and(
        eq(problemLists.userId, userId),
        eq(problemLists.isActive, true),
        isNull(problemLists.archivedAt),
        isNotNull(problemLists.deadline),
      ),
    )
    .orderBy(asc(problemLists.priority), asc(problemLists.createdAt));
  const items = await itemsFor(
    db,
    userId,
    lists.map((l) => l.id),
  );
  return lists.map((l) => {
    const own = items.filter((i) => i.listId === l.id);
    return {
      summary: summarize(l, own, settings, today),
      weights: weightsFor(l.weightMode ?? settings.weightMode, settings),
      candidates: own
        .filter((i) => !isDone(i.status))
        .map((i) => ({ problemId: i.problemId, title: i.title, difficulty: i.difficulty })),
    };
  });
}

export type ListDetail = Awaited<ReturnType<typeof getListDetail>>;

export async function getListDetail(db: Conn, userId: string, listId: string, today: LocalDate) {
  const settings = await getPlanSettings(db, userId);
  const list = await getOwnedList(db, userId, listId);
  const items: ListItemView[] = await itemsFor(db, userId, [list.id]);
  const allPatterns = await db.select().from(patterns).orderBy(asc(patterns.sortOrder));
  const groups = allPatterns
    .map((p) => ({ pattern: p, items: items.filter((i) => i.patternSlug === p.slug) }))
    .filter((g) => g.items.length > 0);
  return {
    list: summarize(list, items, settings, today),
    items,
    groups,
    patterns: allPatterns,
    restWeekdays: settings.restWeekdays,
  };
}

export type ProblemHit = {
  id: number;
  title: string;
  difficulty: Difficulty;
  isPremium: boolean;
  patternSlug: string | null;
  inList: boolean;
};

export async function searchProblems(
  db: Conn,
  userId: string,
  input: { q: string; listId?: string; difficulty?: Difficulty; limit?: number },
): Promise<ProblemHit[]> {
  const settings = await getPlanSettings(db, userId);
  const q = input.q.trim();
  const asId = /^\d+$/.test(q) ? Number(q) : null;
  const filters = [
    q
      ? or(
          ilike(problems.title, `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`),
          sql`${problems.title} % ${q}`,
          asId !== null ? eq(problems.id, asId) : undefined,
        )
      : undefined,
    input.difficulty ? eq(problems.difficulty, input.difficulty) : undefined,
    settings.hidePremium ? eq(problems.isPremium, false) : undefined,
  ];
  const inList = input.listId
    ? sql<boolean>`exists (select 1 from list_items li where li.list_id = ${input.listId} and li.user_id = ${userId} and li.problem_id = "problems"."id")`
    : sql<boolean>`false`;
  const rows = await db
    .select({
      id: problems.id,
      title: problems.title,
      difficulty: problems.difficulty,
      isPremium: problems.isPremium,
      patternSlug: problems.patternSlug,
      inList,
    })
    .from(problems)
    .where(and(...filters))
    .orderBy(
      ...[
        asId !== null ? sql`${problems.id} = ${asId} desc` : undefined,
        q ? sql`similarity(${problems.title}, ${q}) desc` : undefined,
        asc(problems.id),
      ].filter((x) => x !== undefined),
    )
    .limit(input.limit ?? 20);
  return rows;
}

/** True when every active list with a quota today has met it; false on days without any quota. */
export async function quotaMetToday(db: Conn, userId: string, today: LocalDate) {
  const settings = await getPlanSettings(db, userId);
  const lists = (
    await db
      .select()
      .from(problemLists)
      .where(and(eq(problemLists.userId, userId), eq(problemLists.isActive, true)))
  ).filter((l) => l.deadline && l.archivedAt === null);
  if (lists.length === 0) return false;
  const rows = await db
    .select({
      listId: listItems.listId,
      difficulty: problems.difficulty,
      status: userProblems.status,
      firstSolvedOn: userProblems.firstSolvedOn,
    })
    .from(listItems)
    .innerJoin(problems, eq(problems.id, listItems.problemId))
    .leftJoin(
      userProblems,
      and(eq(userProblems.problemId, listItems.problemId), eq(userProblems.userId, userId)),
    )
    .where(
      and(
        eq(listItems.userId, userId),
        inArray(
          listItems.listId,
          lists.map((l) => l.id),
        ),
      ),
    );

  let anyQuota = false;
  for (const list of lists) {
    const items = rows
      .filter((r) => r.listId === list.id)
      .map((r) => ({ ...r, status: (r.status ?? "not_started") as ProblemStatus }));
    const weights = weightsFor(list.weightMode ?? settings.weightMode, settings);
    const todayDonePoints = items
      .filter((i) => isDone(i.status) && i.firstSolvedOn === today)
      .reduce((sum, i) => sum + weights[i.difficulty], 0);
    const quota = computeQuota({
      today,
      deadline: list.deadline as LocalDate,
      bufferDays: list.bufferDays ?? settings.bufferDays,
      restWeekdays: settings.restWeekdays,
      items,
      weights,
      anchorDate: list.anchorDate as LocalDate,
      anchorDonePoints: list.anchorDonePoints,
      todayDonePoints,
    });
    if (quota.todayQuotaPoints <= 0) continue;
    anyQuota = true;
    if (todayDonePoints < quota.todayQuotaPoints) return false;
  }
  return anyQuota;
}
