"use client";

import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { run } from "@/lib/client-action";
import { deleteErrorTagAction, renameErrorTagAction } from "@/server/actions/logs";
import type { ErrorTag } from "@/server/services/error-tags.service";

export function ErrorTagsDialog({ tags }: { tags: ErrorTag[] }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        Custom tags
      </Button>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Custom tags</DialogTitle>
          <DialogDescription>
            Add new tags from the log dialog with “+ Custom”. Deleting a tag removes it from your
            logs; the logs stay.
          </DialogDescription>
        </DialogHeader>
        {tags.length === 0 ? (
          <p className="text-sm text-muted-foreground">No custom tags yet.</p>
        ) : (
          <ul className="flex flex-col gap-2" aria-label="Custom tags">
            {tags.map((t) => (
              <TagRow key={`${t.id}:${t.label}`} tag={t} />
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}

function TagRow({ tag }: { tag: ErrorTag }) {
  const [label, setLabel] = useState(tag.label);
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();
  const changed = label.trim() !== tag.label && label.trim() !== "";

  const save = () =>
    start(async () => {
      await run(renameErrorTagAction({ id: tag.id, label }), "Tag renamed");
    });
  const remove = () =>
    start(async () => {
      await run(deleteErrorTagAction({ id: tag.id }), "Tag deleted");
    });

  return (
    <li className="flex items-center gap-2">
      <Input
        aria-label={`Name of tag ${tag.label}`}
        value={label}
        maxLength={40}
        onChange={(e) => setLabel(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && changed) {
            e.preventDefault();
            save();
          }
        }}
        className="h-8"
      />
      <Button size="sm" variant="outline" disabled={!changed || pending} onClick={save}>
        Save
      </Button>
      <Button
        size="sm"
        variant={confirming ? "destructive" : "ghost"}
        disabled={pending}
        onClick={() => (confirming ? remove() : setConfirming(true))}
        onBlur={() => setConfirming(false)}
        aria-label={confirming ? `Confirm delete ${tag.label}` : `Delete ${tag.label}`}
      >
        {confirming ? "Confirm" : "Delete"}
      </Button>
    </li>
  );
}
