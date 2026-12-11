import type { Metadata } from "next";
import Link from "next/link";

import { Tuanzi } from "@/components/pixel/Tuanzi";
import { AddTaskBar } from "@/components/today/AddTaskBar";
import { CarriedPrompt } from "@/components/today/CarriedPrompt";
import { ListStatusStrip } from "@/components/today/ListStatusStrip";
import { PullOneMore } from "@/components/today/PullOneMore";
import { ReflectionCard } from "@/components/today/ReflectionCard";
import { TaskBoard } from "@/components/today/TaskBoard";
import { TimeBudgetBar } from "@/components/today/TimeBudgetBar";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/server/auth/session";
import { todayFor } from "@/server/clock";
import { db } from "@/server/db/client";
import { addDays } from "@/server/domain/dates";
import { getToday } from "@/server/queries/today";
import { CARRY_PROMPT_AT } from "@/server/services/daily-plan.service";

export const metadata: Metadata = { title: "Today · Offerbound" };

export default async function TodayPage() {
  const user = await requireUser();
  const today = await todayFor(user.timezone);
  const day = await getToday(db(), user.id, today);
  const stale = day.tasks.filter(
    (t) => t.status === "todo" && !t.pinned && t.carryCount >= CARRY_PROMPT_AT,
  );
  const allDone = day.totals.total > 0 && day.totals.done === day.totals.total;
  const noDeadlines = day.lists.length > 0 && day.lists.every((l) => !l.deadline);

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div className="flex items-baseline justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">Today</h1>
        <span className="text-sm text-muted-foreground" data-testid="done-count">
          {day.totals.done} / {day.totals.total} done
        </span>
      </div>
      <TimeBudgetBar totals={day.totals} editable />
      {day.isRestDay && (
        <Banner testId="rest-day" mood="sleep">
          <span className="flex-1">
            <span className="font-semibold">Rest day.</span> No new problems today. Pull one if you
            feel like it.
          </span>
          <PullOneMore variant="outline" />
        </Banner>
      )}
      {!day.isRestDay && allDone && (
        <Banner testId="all-done" mood="happy">
          <span className="flex-1">
            <span className="font-semibold">All done for today.</span> Want a bonus one?
          </span>
          <PullOneMore />
        </Banner>
      )}
      <CarriedPrompt tasks={stale} tomorrow={addDays(today, 1)} />
      <ListStatusStrip lists={day.lists} />
      {day.lists.length === 0 && (
        <EmptyState text="Add a problem list and a deadline, and Today fills itself with the right number of problems each day.">
          <Button asChild>
            <Link href="/lists/new?preset=neetcode150">Start with NeetCode 150</Link>
          </Button>
        </EmptyState>
      )}
      {noDeadlines && (
        <EmptyState text="None of your lists has a deadline yet, so Today can't work out how many problems to plan.">
          <Button asChild variant="outline">
            <Link href={`/lists/${day.lists[0].id}`}>Set a deadline</Link>
          </Button>
        </EmptyState>
      )}
      <TaskBoard tasks={day.tasks} editable />
      <AddTaskBar />
      <ReflectionCard
        key={day.date}
        date={day.date}
        reflection={day.plan?.reflection ?? null}
        mood={day.plan?.mood ?? null}
      />
    </div>
  );
}

function Banner({
  testId,
  mood,
  children,
}: {
  testId: string;
  mood: "sleep" | "happy";
  children: React.ReactNode;
}) {
  return (
    <div
      role="status"
      data-testid={testId}
      className="flex flex-wrap items-center gap-3 rounded-xl border-2 bg-accent/60 px-4 py-3 text-sm"
    >
      <Tuanzi mood={mood} scale={2} />
      {children}
    </div>
  );
}

function EmptyState({ text, children }: { text: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed p-6">
      <p className="text-sm text-muted-foreground">{text}</p>
      {children}
    </div>
  );
}
