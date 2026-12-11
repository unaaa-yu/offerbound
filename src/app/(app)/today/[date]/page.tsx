import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { ReflectionCard } from "@/components/today/ReflectionCard";
import { TaskBoard } from "@/components/today/TaskBoard";
import { formatLongDate } from "@/lib/format";
import { requireUser } from "@/server/auth/session";
import { todayFor } from "@/server/clock";
import { db } from "@/server/db/client";
import { canUncomplete } from "@/server/domain/planner";
import { isLocalDate } from "@/server/domain/dates";
import { getDay } from "@/server/queries/today";

export const metadata: Metadata = { title: "Day · Offerbound" };

export default async function DayPage({ params }: PageProps<"/today/[date]">) {
  const { date } = await params;
  if (!isLocalDate(date)) notFound();
  const user = await requireUser();
  const today = await todayFor(user.timezone);
  if (date === today) redirect("/today");
  if (date > today) notFound();
  const day = await getDay(db(), user.id, date, { past: true });

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">{formatLongDate(date)}</h1>
        <div className="flex items-baseline gap-4 text-sm">
          <span className="text-muted-foreground" data-testid="done-count">
            {day.totals.done} / {day.totals.total} done
          </span>
          <Link href={`/calendar?month=${date.slice(0, 7)}`} className="font-medium underline">
            Calendar
          </Link>
        </div>
      </div>
      {day.tasks.length ? (
        <TaskBoard tasks={day.tasks} editable={false} canUndo={canUncomplete(date, today)} />
      ) : (
        <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
          Nothing was planned this day.
        </p>
      )}
      <ReflectionCard
        key={date}
        date={date}
        reflection={day.plan?.reflection ?? null}
        mood={day.plan?.mood ?? null}
      />
    </div>
  );
}
