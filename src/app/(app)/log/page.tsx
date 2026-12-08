import type { Metadata } from "next";
import { z } from "zod";

import { LogFilters } from "@/components/log/LogFilters";
import { LogTable } from "@/components/log/LogTable";
import { ERROR_TYPES, OUTCOMES, PATTERNS } from "@/lib/constants";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db/client";
import { isLocalDate, type LocalDate } from "@/server/domain/dates";
import { listLogs, type LogFilters as Filters } from "@/server/queries/logs";

export const metadata: Metadata = { title: "Log · Offerbound" };

const localDate = z
  .string()
  .refine(isLocalDate)
  .transform((s) => s as LocalDate);

const schema = z.object({
  from: localDate.optional().catch(undefined),
  to: localDate.optional().catch(undefined),
  pattern: z
    .enum(PATTERNS.map((p) => p.slug) as [string, ...string[]])
    .optional()
    .catch(undefined),
  outcome: z
    .enum(OUTCOMES.map((o) => o.value))
    .optional()
    .catch(undefined),
  errorType: z
    .enum(ERROR_TYPES.map((e) => e.value))
    .optional()
    .catch(undefined),
});

export default async function LogPage({ searchParams }: PageProps<"/log">) {
  const user = await requireUser();
  const raw = Object.fromEntries(
    Object.entries(await searchParams).filter(
      (e): e is [string, string] => typeof e[1] === "string" && e[1] !== "",
    ),
  );
  const filters: Filters = schema.parse(raw);
  const page = await listLogs(db(), user.id, filters);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Practice log</h1>
      <LogFilters filters={filters} />
      <LogTable initial={page} filters={filters} />
    </div>
  );
}
