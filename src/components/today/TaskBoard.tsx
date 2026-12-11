"use client";

import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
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
import { Check, GripVertical, MoreHorizontal } from "lucide-react";
import { useState, useTransition } from "react";

import { placeItem } from "@/components/lists/placement";
import { useQuickLog } from "@/components/log/QuickLogProvider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { run } from "@/lib/client-action";
import { DIFFICULTY_CLASS } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  completeTaskAction,
  deleteTaskAction,
  reorderTaskAction,
  skipTaskAction,
  uncompleteTaskAction,
  unskipTaskAction,
} from "@/server/actions/today";
import { GROUP_LABELS } from "@/server/domain/planner";
import type { TaskView } from "@/server/queries/today";

const GROUP_ORDER: string[] = [
  GROUP_LABELS.problems,
  GROUP_LABELS.reviews,
  GROUP_LABELS.research,
  GROUP_LABELS.other,
];

export function TaskBoard({
  tasks: initial,
  editable,
  canUndo = editable,
}: {
  tasks: TaskView[];
  /** Today can be changed in full. */
  editable: boolean;
  /** Completions can still be undone yesterday. */
  canUndo?: boolean;
}) {
  const quickLog = useQuickLog();
  const [tasks, setTasks] = useState(initial);
  const [synced, setSynced] = useState(initial);
  if (synced !== initial) {
    setSynced(initial);
    setTasks(initial);
  }
  const [, start] = useTransition();

  const labels = [
    ...GROUP_ORDER,
    ...new Set(tasks.map((t) => t.groupLabel).filter((g) => !GROUP_ORDER.includes(g))),
  ];
  const groups = labels
    .map((label) => ({ label, tasks: tasks.filter((t) => t.groupLabel === label) }))
    .filter((g) => g.tasks.length > 0);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const patch = (id: string, change: Partial<TaskView>) =>
    setTasks((cur) => cur.map((t) => (t.id === id ? { ...t, ...change } : t)));

  function optimistic(id: string, change: Partial<TaskView>, send: () => Promise<{ ok: boolean }>) {
    const previous = tasks;
    patch(id, change);
    start(async () => {
      const res = await send();
      if (!res.ok) setTasks(previous);
    });
  }

  function toggle(t: TaskView) {
    if (t.status === "done") {
      optimistic(t.id, { status: "todo" }, () => run(uncompleteTaskAction({ taskId: t.id })));
    } else if (t.problem) {
      quickLog.open({
        mode: "task",
        taskId: t.id,
        problem: {
          id: t.problem.id,
          title: t.problem.title,
          difficulty: t.problem.difficulty,
          patternSlug: t.problem.patternSlug,
        },
      });
    } else {
      optimistic(t.id, { status: "done" }, () => run(completeTaskAction({ taskId: t.id })));
    }
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const movingId = String(active.id);
    const overId = String(over.id);
    const group = groups.find((g) => g.tasks.some((t) => t.id === movingId));
    if (!group || !group.tasks.some((t) => t.id === overId)) return;
    const ids = group.tasks.map((t) => t.id);
    const index = arrayMove(ids, ids.indexOf(movingId), ids.indexOf(overId)).indexOf(movingId);
    const placement = placeItem(
      tasks.map((t) => t.id),
      movingId,
      ids,
      index,
    );
    const previous = tasks;
    const byId = new Map(tasks.map((t) => [t.id, t]));
    setTasks(
      placement.order.map((id) =>
        id === movingId ? { ...byId.get(id)!, pinned: true } : byId.get(id)!,
      ),
    );
    start(async () => {
      const res = await run(
        reorderTaskAction({
          taskId: movingId,
          beforeId: placement.beforeId,
          afterId: placement.afterId,
        }),
      );
      if (!res.ok) setTasks(previous);
    });
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <div className="flex flex-col gap-5">
        {groups.map((g) => (
          <section key={g.label} aria-label={g.label} data-testid={`task-group-${g.label}`}>
            <h2 className="mb-2 text-sm font-medium text-muted-foreground">{g.label}</h2>
            <SortableContext
              items={g.tasks.map((t) => t.id)}
              strategy={verticalListSortingStrategy}
            >
              <ul className="flex flex-col divide-y rounded-lg border">
                {g.tasks.map((t) => (
                  <TaskRow
                    key={t.id}
                    task={t}
                    editable={editable}
                    canUndo={canUndo}
                    onToggle={() => toggle(t)}
                    onSkip={() =>
                      optimistic(t.id, { status: "skipped" }, () =>
                        run(skipTaskAction({ taskId: t.id })),
                      )
                    }
                    onUnskip={() =>
                      optimistic(t.id, { status: "todo" }, () =>
                        run(unskipTaskAction({ taskId: t.id })),
                      )
                    }
                    onDelete={() => {
                      const previous = tasks;
                      setTasks((cur) => cur.filter((x) => x.id !== t.id));
                      start(async () => {
                        const res = await run(deleteTaskAction({ taskId: t.id }), "Task deleted");
                        if (!res.ok) setTasks(previous);
                      });
                    }}
                  />
                ))}
              </ul>
            </SortableContext>
          </section>
        ))}
      </div>
    </DndContext>
  );
}

function TaskRow({
  task: t,
  editable,
  canUndo,
  onToggle,
  onSkip,
  onUnskip,
  onDelete,
}: {
  task: TaskView;
  editable: boolean;
  canUndo: boolean;
  onToggle: () => void;
  onSkip: () => void;
  onUnskip: () => void;
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: t.id,
    disabled: !editable,
  });
  const done = t.status === "done";
  const skipped = t.status === "skipped";
  const movedOn = t.status === "carried";
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      data-testid="task-row"
      data-status={t.status}
      className={cn(
        "flex items-center gap-3 bg-background px-3 py-2",
        isDragging && "relative z-10 opacity-80 shadow-md",
      )}
    >
      {editable && (
        <button
          type="button"
          className="cursor-grab touch-none text-muted-foreground"
          aria-label={`Drag ${t.title}`}
          {...attributes}
          {...listeners}
        >
          <GripVertical className="size-4" />
        </button>
      )}
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={`${done ? "Undo" : "Complete"} ${t.title}`}
        disabled={done ? !canUndo : !editable || skipped || movedOn}
        onClick={onToggle}
        className={cn(
          "flex size-5 shrink-0 items-center justify-center rounded border transition-colors disabled:opacity-40",
          done ? "border-primary bg-primary text-primary-foreground" : "hover:border-primary",
        )}
      >
        {done && <Check className="size-3.5" />}
      </button>
      <div
        className={cn(
          "flex min-w-0 flex-1 flex-col",
          (done || skipped || movedOn) && "text-muted-foreground",
        )}
      >
        <div className="flex min-w-0 items-center gap-2">
          {t.problem ? (
            <a
              href={t.problem.url}
              target="_blank"
              rel="noreferrer"
              className={cn("truncate text-sm hover:underline", done && "line-through")}
            >
              <span className="text-xs text-muted-foreground tabular-nums">#{t.problem.id}</span>{" "}
              {t.title}
            </a>
          ) : (
            <span className={cn("truncate text-sm", done && "line-through")}>{t.title}</span>
          )}
          {t.carryCount > 0 && (
            <Badge variant="outline" title="Carried over from an earlier day">
              carried ×{t.carryCount}
            </Badge>
          )}
          {skipped && <Badge variant="outline">Skipped</Badge>}
          {movedOn && <Badge variant="outline">Moved on</Badge>}
        </div>
        {t.subGoal && <span className="truncate text-xs text-muted-foreground">{t.subGoal}</span>}
      </div>
      {t.problem && (
        <span className={cn("w-14 text-xs font-medium", DIFFICULTY_CLASS[t.problem.difficulty])}>
          {t.problem.difficulty}
        </span>
      )}
      <span className="w-12 text-right text-xs text-muted-foreground tabular-nums">
        {t.estMinutes}m
      </span>
      {editable && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="size-8"
              aria-label={`More for ${t.title}`}
            >
              <MoreHorizontal className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {t.status === "todo" && (
              <DropdownMenuItem onSelect={onSkip}>Skip today</DropdownMenuItem>
            )}
            {skipped && <DropdownMenuItem onSelect={onUnskip}>Undo skip</DropdownMenuItem>}
            {t.source === "manual" && !done && (
              <DropdownMenuItem variant="destructive" onSelect={onDelete}>
                Delete
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </li>
  );
}
