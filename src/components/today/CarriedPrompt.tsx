"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { run } from "@/lib/client-action";
import { resolveCarriedAction } from "@/server/actions/today";
import type { TaskView } from "@/server/queries/today";

export function CarriedPrompt({ tasks, tomorrow }: { tasks: TaskView[]; tomorrow: string }) {
  if (!tasks.length) return null;
  return (
    <section aria-label="Carried tasks" className="flex flex-col gap-2">
      {tasks.map((t) => (
        <CarriedRow key={t.id} task={t} tomorrow={tomorrow} />
      ))}
    </section>
  );
}

function CarriedRow({ task: t, tomorrow }: { task: TaskView; tomorrow: string }) {
  const [rescheduling, setRescheduling] = useState(false);
  const [date, setDate] = useState(tomorrow);
  const [pending, start] = useTransition();
  const resolve = (
    input: { action: "keep" } | { action: "drop" } | { action: "reschedule"; date: string },
    done: string,
  ) =>
    start(async () => {
      const res = await run(resolveCarriedAction({ taskId: t.id, ...input }));
      if (res.ok) toast.success(done);
    });

  return (
    <div
      role="status"
      data-testid="carried-prompt"
      className="flex flex-wrap items-center gap-2 rounded-lg border-2 border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100"
    >
      <span className="min-w-0 flex-1">
        <span className="font-semibold">{t.title}</span> has moved {t.carryCount} days in a row.
        Still want it?
      </span>
      {rescheduling ? (
        <form
          className="flex items-center gap-1"
          onSubmit={(e) => {
            e.preventDefault();
            resolve({ action: "reschedule", date }, `Moved ${t.title} to ${date}`);
          }}
        >
          <Input
            type="date"
            aria-label={`New day for ${t.title}`}
            min={tomorrow}
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="h-8 w-40"
            required
          />
          <Button type="submit" size="sm" disabled={pending}>
            Move
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setRescheduling(false)}>
            Cancel
          </Button>
        </form>
      ) : (
        <div className="flex gap-1">
          <Button
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => resolve({ action: "keep" }, `Keeping ${t.title}`)}
          >
            Keep
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => setRescheduling(true)}
          >
            Reschedule
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => resolve({ action: "drop" }, `Dropped ${t.title}`)}
          >
            Drop
          </Button>
        </div>
      )}
    </div>
  );
}
