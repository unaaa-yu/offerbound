"use client";

import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { run } from "@/lib/client-action";
import { updateListDeadlineAction } from "@/server/actions/lists";

export function DeadlineEditor({ listId, deadline }: { listId: string; deadline: string | null }) {
  const [value, setValue] = useState(deadline ?? "");
  const [pending, start] = useTransition();
  const dirty = value !== (deadline ?? "");

  const save = (next: string | null) =>
    start(async () => {
      await run(updateListDeadlineAction({ listId, deadline: next }), "Deadline saved");
    });

  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        save(value || null);
      }}
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="deadline">Deadline</Label>
        <Input
          id="deadline"
          type="date"
          className="w-44"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      </div>
      <Button type="submit" size="sm" disabled={!dirty || pending}>
        Save
      </Button>
      {deadline && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={pending}
          onClick={() => {
            setValue("");
            save(null);
          }}
        >
          Clear
        </Button>
      )}
    </form>
  );
}
