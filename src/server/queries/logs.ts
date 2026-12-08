import { and, desc, eq, gte, lte, sql } from "drizzle-orm";

import type { Conn } from "@/server/db/client";
import { practiceLogs, problems } from "@/server/db/schema";
import type { LocalDate } from "@/server/domain/dates";
import type { Difficulty } from "@/server/domain/quota";
import type { Outcome } from "@/server/domain/status";
import type { ErrorTag } from "@/server/services/error-tags.service";
import { tagsForLogs, type ErrorType, type LogSource } from "@/server/services/practice.service";

export type LogFilters = {
  from?: LocalDate;
  to?: LocalDate;
  pattern?: string;
  outcome?: Outcome;
  errorType?: ErrorType;
  errorTagId?: string;
  problemId?: number;
};

export type LogRow = {
  id: string;
  practicedOn: LocalDate;
  durationMin: number | null;
  outcome: Outcome;
  attempts: number;
  notes: string | null;
  source: LogSource;
  problem: {
    id: number;
    title: string;
    difficulty: Difficulty;
    url: string;
    patternSlug: string | null;
  };
  patternTags: string[];
  errorTypes: ErrorType[];
  customErrors: ErrorTag[];
};

export type LogPage = { rows: LogRow[]; nextCursor: string | null };

type Cursor = { practicedOn: string; loggedAt: string; id: string };

const encode = (c: Cursor) => Buffer.from(JSON.stringify(c)).toString("base64url");

function decode(cursor: string): Cursor | null {
  try {
    const c = JSON.parse(Buffer.from(cursor, "base64url").toString());
    return typeof c?.practicedOn === "string" &&
      typeof c?.loggedAt === "string" &&
      typeof c?.id === "string"
      ? c
      : null;
  } catch {
    return null;
  }
}

/** Newest first, paged by (practiced_on, logged_at, id); logged_at travels as text to keep microseconds. */
export async function listLogs(
  db: Conn,
  userId: string,
  filters: LogFilters & { cursor?: string; limit?: number },
): Promise<LogPage> {
  const limit = filters.limit ?? 50;
  const cursor = filters.cursor ? decode(filters.cursor) : null;
  const tagExists = (cond: ReturnType<typeof sql>) =>
    sql`exists (select 1 from practice_log_tags t where t.log_id = ${practiceLogs.id} and ${cond})`;

  const rows = await db
    .select({
      id: practiceLogs.id,
      practicedOn: practiceLogs.practicedOn,
      loggedAt: sql<string>`${practiceLogs.loggedAt}::text`,
      durationMin: practiceLogs.durationMin,
      outcome: practiceLogs.outcome,
      attempts: practiceLogs.attempts,
      notes: practiceLogs.notes,
      source: practiceLogs.source,
      problemId: problems.id,
      title: problems.title,
      difficulty: problems.difficulty,
      url: problems.url,
      patternSlug: problems.patternSlug,
    })
    .from(practiceLogs)
    .innerJoin(problems, eq(problems.id, practiceLogs.problemId))
    .where(
      and(
        eq(practiceLogs.userId, userId),
        filters.from ? gte(practiceLogs.practicedOn, filters.from) : undefined,
        filters.to ? lte(practiceLogs.practicedOn, filters.to) : undefined,
        filters.outcome ? eq(practiceLogs.outcome, filters.outcome) : undefined,
        filters.problemId ? eq(practiceLogs.problemId, filters.problemId) : undefined,
        filters.pattern
          ? tagExists(sql`t.layer = 'pattern' and t.pattern_slug = ${filters.pattern}`)
          : undefined,
        filters.errorType
          ? tagExists(sql`t.layer = 'error' and t.error_type = ${filters.errorType}`)
          : undefined,
        filters.errorTagId
          ? tagExists(sql`t.layer = 'error' and t.error_tag_id = ${filters.errorTagId}`)
          : undefined,
        cursor
          ? sql`(${practiceLogs.practicedOn}, ${practiceLogs.loggedAt}, ${practiceLogs.id}) < (${cursor.practicedOn}::date, ${cursor.loggedAt}::timestamptz, ${cursor.id}::uuid)`
          : undefined,
      ),
    )
    .orderBy(desc(practiceLogs.practicedOn), desc(practiceLogs.loggedAt), desc(practiceLogs.id))
    .limit(limit + 1);

  const page = rows.slice(0, limit);
  const tags = await tagsForLogs(
    db,
    page.map((r) => r.id),
  );
  const last = page.at(-1);
  return {
    rows: page.map((r) => ({
      id: r.id,
      practicedOn: r.practicedOn as LocalDate,
      durationMin: r.durationMin,
      outcome: r.outcome,
      attempts: r.attempts,
      notes: r.notes,
      source: r.source,
      problem: {
        id: r.problemId,
        title: r.title,
        difficulty: r.difficulty,
        url: r.url,
        patternSlug: r.patternSlug,
      },
      ...tags.get(r.id)!,
    })),
    nextCursor:
      rows.length > limit && last
        ? encode({ practicedOn: last.practicedOn, loggedAt: last.loggedAt, id: last.id })
        : null,
  };
}
