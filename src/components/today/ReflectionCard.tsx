"use client";

import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { run } from "@/lib/client-action";
import { cn } from "@/lib/utils";
import { saveReflectionAction } from "@/server/actions/today";

export const MOODS = [
  { value: 1, emoji: "😫", label: "Rough" },
  { value: 2, emoji: "😕", label: "Meh" },
  { value: 3, emoji: "😐", label: "Okay" },
  { value: 4, emoji: "🙂", label: "Good" },
  { value: 5, emoji: "🤩", label: "Great" },
] as const;

export function ReflectionCard({
  date,
  reflection,
  mood: initialMood,
}: {
  date: string;
  reflection: string | null;
  mood: number | null;
}) {
  const [text, setText] = useState(reflection ?? "");
  const [mood, setMood] = useState(initialMood);
  const [pending, start] = useTransition();
  const save = () =>
    start(async () => {
      await run(saveReflectionAction({ date, reflection: text, mood }), "Reflection saved");
    });

  return (
    <section aria-label="Reflection" className="flex flex-col gap-3 rounded-xl border-2 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold">How did it go?</h2>
        <div role="radiogroup" aria-label="Mood" className="flex gap-1">
          {MOODS.map((m) => (
            <button
              key={m.value}
              type="button"
              role="radio"
              aria-checked={mood === m.value}
              aria-label={m.label}
              title={m.label}
              onClick={() => setMood(mood === m.value ? null : m.value)}
              className={cn(
                "flex size-8 items-center justify-center rounded-lg border-2 border-transparent text-lg transition-colors hover:bg-accent",
                mood === m.value && "border-primary bg-accent",
              )}
            >
              {m.emoji}
            </button>
          ))}
        </div>
      </div>
      <textarea
        aria-label="Reflection"
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={4000}
        rows={3}
        placeholder="What clicked, what didn't, what to try tomorrow."
        className="w-full resize-y rounded-lg border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      <Button size="sm" className="self-end" disabled={pending} onClick={save}>
        Save reflection
      </Button>
    </section>
  );
}
