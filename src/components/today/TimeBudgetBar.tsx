"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { run } from "@/lib/client-action";
import { cn } from "@/lib/utils";
import { moveExtrasToTomorrowAction, setAvailableMinutesAction } from "@/server/actions/today";
import type { DayView } from "@/server/queries/today";

const hours = (m: number) => {
  const h = Math.floor(m / 60);
  const r = m % 60;
  return h ? (r ? `${h}h ${r}m` : `${h}h`) : `${r}m`;
};

export function TimeBudgetBar({
  totals,
  editable,
}: {
  totals: DayView["totals"];
  editable: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(String(totals.available));
  const [pending, start] = useTransition();
  const pct = totals.available ? Math.min(100, (totals.estMinutes / totals.available) * 100) : 100;

  const save = () =>
    start(async () => {
      const res = await run(setAvailableMinutesAction({ minutes: Number(value) || 0 }));
      if (res.ok) setEditing(false);
    });
  const moveExtras = () =>
    start(async () => {
      const res = await run(moveExtrasToTomorrowAction({}));
      if (res.ok)
        toast.success(res.data.moved ? `Moved ${res.data.moved} to tomorrow` : "Nothing to move");
    });

  return (
    <section aria-label="Time budget" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span
          data-testid="time-budget"
          className={cn("font-medium", totals.overloaded && "text-amber-700 dark:text-amber-400")}
        >
          {hours(totals.estMinutes)} planned of {hours(totals.available)}
        </span>
        {editable &&
          (editing ? (
            <form
              className="flex items-center gap-1"
              onSubmit={(e) => {
                e.preventDefault();
                save();
              }}
            >
              <Input
                aria-label="Available minutes today"
                type="number"
                min={0}
                max={1440}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                className="h-7 w-20"
                autoFocus
              />
              <span className="text-xs text-muted-foreground">min</span>
              <Button size="sm" variant="outline" type="submit" disabled={pending} className="h-7">
                Save
              </Button>
            </form>
          ) : (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 text-xs"
              onClick={() => setEditing(true)}
            >
              Change available time
            </Button>
          ))}
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div
          className={cn("h-full rounded-full", totals.overloaded ? "bg-amber-500" : "bg-primary")}
          style={{ width: `${pct}%` }}
        />
      </div>
      {totals.overloaded && editable && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200"
        >
          <span>
            Today is {hours(totals.estMinutes - totals.available)} over your available time.
          </span>
          <Button size="sm" variant="outline" disabled={pending} onClick={moveExtras}>
            Move extras to tomorrow
          </Button>
        </div>
      )}
    </section>
  );
}
