"use client";

import { MoreHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { run } from "@/lib/client-action";
import { deleteListAction, setListArchivedAction, updateListAction } from "@/server/actions/lists";
import type { ListSummary } from "@/server/queries/lists";

export function ListHeader({ list }: { list: ListSummary }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(list.name);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pending, start] = useTransition();

  const saveName = () => {
    const next = name.trim();
    setEditing(false);
    if (!next || next === list.name) return setName(list.name);
    start(async () => {
      await run(updateListAction({ listId: list.id, name: next }));
    });
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex min-w-0 items-center gap-3">
        {editing ? (
          <Input
            autoFocus
            aria-label="List name"
            className="h-10 w-80 text-xl font-semibold"
            value={name}
            maxLength={100}
            onChange={(e) => setName(e.target.value)}
            onBlur={saveName}
            onKeyDown={(e) => {
              if (e.key === "Enter") saveName();
              if (e.key === "Escape") {
                setName(list.name);
                setEditing(false);
              }
            }}
          />
        ) : (
          <h1
            className="truncate text-2xl font-semibold tracking-tight"
            title="Click to rename"
            onClick={() => setEditing(true)}
          >
            {list.name}
          </h1>
        )}
        {list.archived && <span className="text-sm text-muted-foreground">Archived</span>}
      </div>

      <div className="flex items-center gap-4">
        {!list.archived && (
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            Include in daily plan
            <Switch
              checked={list.isActive}
              disabled={pending}
              onCheckedChange={(isActive) =>
                start(async () => {
                  await run(updateListAction({ listId: list.id, isActive }));
                })
              }
            />
          </label>
        )}
        <div className="flex items-center gap-2">
          <Label htmlFor="priority" className="text-sm text-muted-foreground">
            Priority
          </Label>
          <Input
            id="priority"
            type="number"
            min={0}
            max={1000}
            className="h-8 w-16"
            defaultValue={list.priority}
            title="Lower numbers fill first"
            onBlur={(e) => {
              const priority = Number(e.target.value);
              if (Number.isInteger(priority) && priority !== list.priority) {
                start(async () => {
                  await run(updateListAction({ listId: list.id, priority }));
                });
              }
            }}
          />
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="List actions">
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setEditing(true)}>Rename</DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() =>
                start(async () => {
                  await run(
                    setListArchivedAction({ listId: list.id, archived: !list.archived }),
                    list.archived ? "List restored" : "List archived",
                  );
                })
              }
            >
              {list.archived ? "Unarchive" : "Archive"}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={() => setConfirmDelete(true)}>
              Delete…
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete “{list.name}”?</DialogTitle>
            <DialogDescription>
              The list and its order go away. Your practice history and problem statuses stay. This
              cannot be undone; archive it instead to keep it.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Cancel</Button>
            </DialogClose>
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const res = await run(deleteListAction({ listId: list.id }), "List deleted");
                  if (res.ok) router.push("/lists");
                })
              }
            >
              Delete list
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
