"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { run } from "@/lib/client-action";
import { cn } from "@/lib/utils";
import { createListFromPresetAction, createManualListAction } from "@/server/actions/lists";

type Choice = "neetcode150" | "neetcode250" | "manual";

const CHOICES: { value: Choice; title: string; body: string }[] = [
  { value: "neetcode150", title: "NeetCode 150", body: "150 core problems in 18 patterns." },
  {
    value: "neetcode250",
    title: "NeetCode 250",
    body: "NeetCode 150 plus 100 more, beginner friendly.",
  },
  { value: "manual", title: "Empty list", body: "Start blank and add problems by search." },
];

export function NewListForm({ initial }: { initial: Choice }) {
  const router = useRouter();
  const [choice, setChoice] = useState<Choice>(initial);
  const [name, setName] = useState("");
  const [deadline, setDeadline] = useState("");
  const [pending, start] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const res =
        choice === "manual"
          ? await run(createManualListAction({ name, deadline: deadline || null }))
          : await run(
              createListFromPresetAction({
                presetKey: choice,
                name: name || undefined,
                deadline: deadline || null,
              }),
            );
      if (res.ok) router.push(`/lists/${res.data.listId}`);
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-6">
      <fieldset className="grid gap-3 sm:grid-cols-3">
        <legend className="mb-2 text-sm font-medium">Start from</legend>
        {CHOICES.map((c) => (
          <label
            key={c.value}
            className={cn(
              "flex cursor-pointer flex-col gap-1 rounded-lg border p-4 text-sm has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50",
              choice === c.value && "border-primary bg-accent",
            )}
          >
            <input
              type="radio"
              name="source"
              value={c.value}
              checked={choice === c.value}
              onChange={() => setChoice(c.value)}
              aria-label={c.title}
              aria-describedby={`source-${c.value}`}
              className="sr-only"
            />
            <span className="font-medium">{c.title}</span>
            <span id={`source-${c.value}`} className="text-muted-foreground">
              {c.body}
            </span>
          </label>
        ))}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor="name">Name{choice === "manual" ? "" : " (optional)"}</Label>
          <Input
            id="name"
            value={name}
            required={choice === "manual"}
            maxLength={100}
            placeholder={
              choice === "manual" ? "My list" : CHOICES.find((c) => c.value === choice)!.title
            }
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="deadline">Deadline (optional)</Label>
          <Input
            id="deadline"
            type="date"
            value={deadline}
            onChange={(e) => setDeadline(e.target.value)}
          />
        </div>
      </div>

      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Creating…" : "Create list"}
        </Button>
      </div>
    </form>
  );
}
