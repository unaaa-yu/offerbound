import type { Metadata } from "next";
import Link from "next/link";

import { MOODS } from "@/components/today/ReflectionCard";
import { cn } from "@/lib/utils";
import { requireUser } from "@/server/auth/session";
import { todayFor } from "@/server/clock";
import { db } from "@/server/db/client";
import { getCalendarMonth, isMonth } from "@/server/queries/calendar";

export const metadata: Metadata = { title: "Calendar · Offerbound" };

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTH_FMT = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

export default async function CalendarPage({ searchParams }: PageProps<"/calendar">) {
  const user = await requireUser();
  const today = await todayFor(user.timezone);
  const { month: raw } = await searchParams;
  const month = typeof raw === "string" && isMonth(raw) ? raw : today.slice(0, 7);
  const cal = await getCalendarMonth(db(), user.id, month);

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">
          {MONTH_FMT.format(new Date(`${month}-01T00:00:00Z`))}
        </h1>
        <nav aria-label="Month" className="flex gap-3 text-sm font-medium">
          <Link href={`/calendar?month=${cal.prev}`}>← Previous</Link>
          <Link href="/calendar">This month</Link>
          <Link href={`/calendar?month=${cal.next}`}>Next →</Link>
        </nav>
      </div>
      <div className="grid grid-cols-7 gap-1.5" aria-label="Days">
        {WEEKDAYS.map((d) => (
          <div
            key={d}

            className="px-1 text-xs font-semibold text-muted-foreground"
          >
            {d}
          </div>
        ))}
        {cal.weeks.flat().map((d) => {
          const future = d.date > today;
          const mood = MOODS.find((m) => m.value === d.mood);
          const body = (
            <>
              <span className="text-xs font-semibold tabular-nums">{Number(d.date.slice(8))}</span>
              {d.total > 0 && (
                <span className="text-xs tabular-nums">
                  {d.done}/{d.total}
                </span>
              )}
              <span className="mt-auto flex items-center gap-1 text-xs">
                {mood && <span title={mood.label}>{mood.emoji}</span>}
                {d.hasReflection && <span title="Reflection written">✎</span>}
              </span>
            </>
          );
          const cls = cn(
            "flex h-20 flex-col gap-0.5 rounded-lg border-2 p-1.5",
            !d.inMonth && "opacity-40",
            d.date === today && "border-primary",
            d.total > 0 && d.done === d.total && "bg-accent",
          );
          return future ? (
            <div key={d.date} className={cn(cls, "text-muted-foreground")}>
              {body}
            </div>
          ) : (
            <Link
              key={d.date}

              href={d.date === today ? "/today" : `/today/${d.date}`}
              aria-label={`${d.date}: ${d.done} of ${d.total} done${d.hasReflection ? ", reflection written" : ""}`}
              data-testid="calendar-day"
              className={cn(cls, "hover:border-primary")}
            >
              {body}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
