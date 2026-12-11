"use client";

import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, NotebookPen, Trash2 } from "lucide-react";
import { useMemo, useState, useTransition } from "react";

import { useQuickLog } from "@/components/log/QuickLogProvider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/select";
import { run } from "@/lib/client-action";
import { PixelIcon } from "@/components/pixel/PixelIcon";
import { DIFFICULTY_VARIANT } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  removeListItemAction,
  reorderListItemAction,
  setProblemStatusAction,
} from "@/server/actions/lists";
import type { ProblemStatus } from "@/server/domain/quota";
import type { ListDetail, ListItemView } from "@/server/queries/lists";

import { placeItem } from "./placement";
import { ProblemSearch } from "./ProblemSearch";

const STATUS_LABELS: Record<ProblemStatus, string> = {
  not_started: "Not started",
  attempted: "Attempted",
  solved: "Solved",
  mastered: "Mastered",
};

const STATUS_CLASS: Record<ProblemStatus, string> = {
  not_started: "text-muted-foreground",
  attempted:
    "border-transparent bg-amber-50 font-semibold text-amber-700 dark:bg-amber-950 dark:text-amber-300",
  solved:
    "border-transparent bg-emerald-50 font-semibold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
  mastered:
    "border-transparent bg-violet-50 font-semibold text-violet-700 dark:bg-violet-950 dark:text-violet-300",
};

type View = "grouped" | "flat";

export function ListBoard({ detail }: { detail: ListDetail }) {
  const listId = detail.list.id;
  const [items, setItems] = useState(detail.items);
  const [synced, setSynced] = useState(detail.items);
  if (synced !== detail.items) {
    setSynced(detail.items);
    setItems(detail.items);
  }

  const [view, setView] = useState<View>("grouped");
  const [statusFilter, setStatusFilter] = useState<ProblemStatus | "all">("all");
  const [difficultyFilter, setDifficultyFilter] = useState<"all" | ListItemView["difficulty"]>(
    "all",
  );
  const [showSearch, setShowSearch] = useState(false);
  const [, start] = useTransition();

  const filtered = statusFilter !== "all" || difficultyFilter !== "all";
  const visible = items.filter(
    (i) =>
      (statusFilter === "all" || i.status === statusFilter) &&
      (difficultyFilter === "all" || i.difficulty === difficultyFilter),
  );
  const groups = useMemo(
    () =>
      view === "flat"
        ? [{ key: "all", name: null as string | null, items: visible }]
        : detail.patterns
            .map((p) => ({
              key: p.slug,
              name: p.name as string | null,
              items: visible.filter((i) => i.patternSlug === p.slug),
            }))
            .filter((g) => g.items.length > 0),
    [view, visible, detail.patterns],
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const movingId = String(active.id);
    const overId = String(over.id);
    const groupOf = (id: string) => groups.find((g) => g.items.some((i) => i.id === id));
    const from = groupOf(movingId);
    const to = overId.startsWith("group:")
      ? groups.find((g) => `group:${g.key}` === overId)
      : groupOf(overId);
    if (!from || !to) return;

    const targetIds = to.items.map((i) => i.id);
    let index: number;
    if (overId.startsWith("group:")) {
      index = targetIds.filter((id) => id !== movingId).length;
    } else if (from === to) {
      const moved = arrayMove(targetIds, targetIds.indexOf(movingId), targetIds.indexOf(overId));
      index = moved.indexOf(movingId);
    } else {
      index = targetIds.indexOf(overId);
    }

    const patternSlug = view === "grouped" && from !== to ? to.key : undefined;
    const placement = placeItem(
      items.map((i) => i.id),
      movingId,
      targetIds,
      index,
    );
    const previous = items;
    const byId = new Map(items.map((i) => [i.id, i]));
    setItems(
      placement.order.map((id) => {
        const it = byId.get(id)!;
        return id === movingId && patternSlug ? { ...it, patternSlug } : it;
      }),
    );
    start(async () => {
      const res = await run(
        reorderListItemAction({
          itemId: movingId,
          beforeId: placement.beforeId,
          afterId: placement.afterId,
          patternSlug,
        }),
      );
      if (!res.ok) return setItems(previous);
      setItems((cur) =>
        cur.map((i) => (i.id === movingId ? { ...i, position: res.data.position } : i)),
      );
    });
  }

  function changeStatus(item: ListItemView, status: ProblemStatus) {
    const previous = items;
    setItems((cur) => cur.map((i) => (i.problemId === item.problemId ? { ...i, status } : i)));
    start(async () => {
      const res = await run(setProblemStatusAction({ problemId: item.problemId, status, listId }));
      if (!res.ok) setItems(previous);
    });
  }

  function remove(item: ListItemView) {
    const previous = items;
    setItems((cur) => cur.filter((i) => i.id !== item.id));
    start(async () => {
      const res = await run(removeListItemAction({ itemId: item.id, listId }), "Removed");
      if (!res.ok) setItems(previous);
    });
  }

  return (
    <section className="flex flex-col gap-4" aria-label="Problems">
      <div className="flex flex-wrap items-center gap-2">
        <NativeSelect
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as ProblemStatus | "all")}
        >
          <option value="all">All statuses</option>
          {Object.entries(STATUS_LABELS).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label="Filter by difficulty"
          value={difficultyFilter}
          onChange={(e) => setDifficultyFilter(e.target.value as typeof difficultyFilter)}
        >
          <option value="all">All difficulties</option>
          <option value="Easy">Easy</option>
          <option value="Medium">Medium</option>
          <option value="Hard">Hard</option>
        </NativeSelect>
        <div className="flex rounded-lg border bg-card p-0.5" role="group" aria-label="View">
          {(["grouped", "flat"] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => setView(v)}
              className={cn(
                "rounded-md px-3 py-1 text-sm font-semibold text-muted-foreground",
                view === v && "bg-accent text-accent-foreground",
              )}
            >
              {v === "grouped" ? "By pattern" : "Flat order"}
            </button>
          ))}
        </div>
        <span className="text-sm text-muted-foreground">
          {visible.length} of {items.length}
        </span>
        <Button className="ml-auto" variant="outline" onClick={() => setShowSearch((s) => !s)}>
          {showSearch ? "Done adding" : "Add problems"}
        </Button>
      </div>

      {showSearch && <ProblemSearch listId={listId} />}
      {filtered && (
        <p className="text-xs text-muted-foreground">Clear the filters to reorder by dragging.</p>
      )}

      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          This list is empty. Use “Add problems” to search and add some.
        </p>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <div className="flex flex-col gap-6">
            {groups.map((g) => (
              <Group
                key={g.key}
                groupKey={g.key}
                name={g.name}
                count={g.items.length}
                done={
                  g.items.filter((i) => i.status === "solved" || i.status === "mastered").length
                }
              >
                <SortableContext
                  items={g.items.map((i) => i.id)}
                  strategy={verticalListSortingStrategy}
                >
                  <ul className="flex flex-col divide-y overflow-hidden rounded-xl border bg-card shadow-soft">
                    {g.items.map((item) => (
                      <Row
                        key={item.id}
                        item={item}
                        dragDisabled={filtered}
                        onStatus={(s) => changeStatus(item, s)}
                        onRemove={() => remove(item)}
                      />
                    ))}
                  </ul>
                </SortableContext>
              </Group>
            ))}
          </div>
        </DndContext>
      )}
    </section>
  );
}

function Group({
  groupKey,
  name,
  count,
  done,
  children,
}: {
  groupKey: string;
  name: string | null;
  count: number;
  done: number;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `group:${groupKey}` });
  return (
    <div className="flex flex-col gap-2" data-testid={`group-${groupKey}`}>
      {name && (
        <h3
          ref={setNodeRef}
          className={cn(
            "flex items-center gap-2.5 rounded-lg px-1 py-0.5 text-base font-bold",
            isOver && "bg-accent",
          )}
        >
          <span className="grid size-7 place-items-center rounded-lg bg-primary text-primary-foreground shadow-[0_2px_0_var(--color-primary-edge)]">
            <PixelIcon shape="heart" size={14} />
          </span>
          {name}
          <span className="text-sm font-semibold text-muted-foreground tabular-nums">
            {done}/{count}
          </span>
          <span className="h-2 w-28 overflow-hidden rounded-full bg-secondary" aria-hidden>
            <span
              className="block h-full rounded-full bg-primary"
              style={{ width: `${count ? (done / count) * 100 : 0}%` }}
            />
          </span>
        </h3>
      )}
      {children}
    </div>
  );
}

function Row({
  item,
  dragDisabled,
  onStatus,
  onRemove,
}: {
  item: ListItemView;
  dragDisabled: boolean;
  onStatus: (s: ProblemStatus) => void;
  onRemove: () => void;
}) {
  const quickLog = useQuickLog();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
    disabled: dragDisabled,
  });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      data-testid="list-item"
      data-problem-id={item.problemId}
      className={cn(
        "flex items-center gap-3 bg-card px-3 py-2",
        isDragging && "relative z-10 opacity-80 shadow-md",
      )}
    >
      <button
        type="button"
        className="cursor-grab touch-none text-muted-foreground disabled:cursor-not-allowed disabled:opacity-30"
        aria-label={`Drag ${item.title}`}
        disabled={dragDisabled}
        {...attributes}
        {...listeners}
      >
        <GripVertical className="size-4" />
      </button>
      <span className="w-12 shrink-0 text-xs text-muted-foreground tabular-nums">
        #{item.problemId}
      </span>
      <a
        href={item.url}
        target="_blank"
        rel="noreferrer"
        className="min-w-0 flex-1 truncate text-sm hover:underline"
      >
        {item.title}
      </a>
      {item.isPremium && <Badge variant="outline">Premium</Badge>}
      <span className="w-20">
        <Badge variant={DIFFICULTY_VARIANT[item.difficulty]}>{item.difficulty}</Badge>
      </span>
      <NativeSelect
        aria-label={`Status of ${item.title}`}
        className={cn("h-8 w-32 rounded-full", STATUS_CLASS[item.status])}
        value={item.status}
        onChange={(e) => onStatus(e.target.value as ProblemStatus)}
      >
        {Object.entries(STATUS_LABELS).map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </NativeSelect>
      <Button
        variant="ghost"
        size="icon"
        className="size-8"
        aria-label={`Log practice for ${item.title}`}
        onClick={() =>
          quickLog.open({
            mode: "create",
            listId: item.listId,
            problem: {
              id: item.problemId,
              title: item.title,
              difficulty: item.difficulty,
              patternSlug: item.patternSlug,
            },
          })
        }
      >
        <NotebookPen className="size-4" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="size-8"
        aria-label={`Remove ${item.title}`}
        onClick={onRemove}
      >
        <Trash2 className="size-4" />
      </Button>
    </li>
  );
}
