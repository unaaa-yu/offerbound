import type { Metadata } from "next";
import Link from "next/link";

import { CompanionCard } from "@/components/pet/CompanionCard";
import { AddTaskBar } from "@/components/today/AddTaskBar";
import { ListStatusStrip } from "@/components/today/ListStatusStrip";
import { TaskBoard } from "@/components/today/TaskBoard";
import { TimeBudgetBar } from "@/components/today/TimeBudgetBar";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/server/auth/session";
import { todayFor } from "@/server/clock";
import { db } from "@/server/db/client";
import { loadCompanion } from "@/server/queries/companion";
import { getToday } from "@/server/queries/today";

export const metadata: Metadata = { title: "Today · Offerbound" };

export default async function TodayPage() {
  const user = await requireUser();
  const [day, { pet }] = await Promise.all([
    getToday(db(), user.id, await todayFor(user.timezone)),
    loadCompanion(user.id, user.timezone),
  ]);

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div className="flex items-baseline justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">Today</h1>
        <span className="text-sm text-muted-foreground" data-testid="done-count">
          {day.totals.done} / {day.totals.total} done
        </span>
      </div>
      <TimeBudgetBar totals={day.totals} editable />
      <ListStatusStrip lists={day.lists} />
      {day.lists.length === 0 && (
        <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed p-6">
          <p className="text-sm text-muted-foreground">
            Add a problem list and a deadline, and Today fills itself with the right number of
            problems each day.
          </p>
          <Button asChild>
            <Link href="/lists/new?preset=neetcode150">Start with NeetCode 150</Link>
          </Button>
        </div>
      )}
      <TaskBoard tasks={day.tasks} editable />
      <AddTaskBar />
      <CompanionCard pet={pet} happyLine="Full and happy! Let's solve something together." />
    </div>
  );
}
