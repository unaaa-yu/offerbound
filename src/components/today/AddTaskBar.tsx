"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

import { ProblemCombobox, type ProblemLite } from "@/components/log/ProblemCombobox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { run } from "@/lib/client-action";
import { addToTodayAction } from "@/server/actions/today";

export function AddTaskBar() {
  const [title, setTitle] = useState("");
  const [minutes, setMinutes] = useState("30");
  const [picking, setPicking] = useState(false);
  const [pending, start] = useTransition();

  const report = (res: { duplicate: boolean; title: string }) =>
    toast.success(res.duplicate ? `${res.title} is already on today` : `Added ${res.title}`);

  const addCustom = () =>
    start(async () => {
      if (!title.trim()) return;
      const res = await run(
        addToTodayAction({ kind: "custom", title, estMinutes: Number(minutes) || null }),
      );
      if (!res.ok) return;
      report(res.data);
      setTitle("");
    });

  const addProblem = (p: ProblemLite | null) => {
    if (!p) return;
    start(async () => {
      const res = await run(addToTodayAction({ kind: "problem", problemId: p.id }));
      if (!res.ok) return;
      report(res.data);
      setPicking(false);
    });
  };

  return (
    <section aria-label="Add to today" className="flex flex-col gap-2">
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          addCustom();
        }}
      >
        <Input
          aria-label="New task"
          placeholder="Add a task, e.g. Send 5 applications"
          value={title}
          maxLength={200}
          onChange={(e) => setTitle(e.target.value)}
          className="min-w-56 flex-1"
        />
        <Input
          aria-label="Estimated minutes"
          type="number"
          min={5}
          max={600}
          value={minutes}
          onChange={(e) => setMinutes(e.target.value)}
          className="w-20"
        />
        <Button type="submit" variant="outline" disabled={pending || !title.trim()}>
          Add
        </Button>
        <Button type="button" variant="ghost" onClick={() => setPicking((p) => !p)}>
          {picking ? "Cancel" : "Add problem"}
        </Button>
      </form>
      {picking && (
        <div className="max-w-md">
          <ProblemCombobox value={null} onChange={addProblem} />
        </div>
      )}
    </section>
  );
}
