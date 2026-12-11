"use client";

import { Pencil, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";

import { PixelIcon, type PixelShape } from "@/components/pixel/PixelIcon";
import { Badge } from "@/components/ui/badge";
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
import { run } from "@/lib/client-action";
import { ERROR_TYPES, OUTCOMES, PATTERNS } from "@/lib/constants";
import { DIFFICULTY_VARIANT, formatDate } from "@/lib/format";
import { deleteLogAction, listLogsAction } from "@/server/actions/logs";
import type { LogFilters, LogPage, LogRow } from "@/server/queries/logs";

import { useQuickLog } from "./QuickLogProvider";

const OUTCOME_LABEL = new Map<string, string>(OUTCOMES.map((o) => [o.value, o.label]));
const ERROR_LABEL = new Map<string, string>(ERROR_TYPES.map((e) => [e.value, e.label]));
const PATTERN_NAME = new Map<string, string>(PATTERNS.map((p) => [p.slug, p.name]));
const OUTCOME_STYLE: Record<
  string,
  { variant: "green" | "amber" | "violet" | "rose"; icon: PixelShape }
> = {
  solved_alone: { variant: "green", icon: "check" },
  with_hint: { variant: "amber", icon: "star" },
  saw_solution: { variant: "violet", icon: "eye" },
  failed: { variant: "rose", icon: "x" },
};

export function LogTable({ initial, filters }: { initial: LogPage; filters: LogFilters }) {
  const quickLog = useQuickLog();
  const [prevInitial, setPrevInitial] = useState(initial);
  const [rows, setRows] = useState(initial.rows);
  const [cursor, setCursor] = useState(initial.nextCursor);
  const [deleting, setDeleting] = useState<LogRow | null>(null);
  const [pending, start] = useTransition();

  if (initial !== prevInitial) {
    setPrevInitial(initial);
    setRows(initial.rows);
    setCursor(initial.nextCursor);
  }

  const loadMore = () =>
    start(async () => {
      if (!cursor) return;
      const res = await run(listLogsAction({ ...filters, cursor }));
      if (!res.ok) return;
      setRows((r) => [...r, ...res.data.rows]);
      setCursor(res.data.nextCursor);
    });

  const confirmDelete = () =>
    start(async () => {
      if (!deleting) return;
      const res = await run(deleteLogAction({ logId: deleting.id }), "Log deleted");
      if (res.ok) setDeleting(null);
    });

  if (rows.length === 0) {
    return (
      <div className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">
        No practice logged yet{Object.values(filters).some(Boolean) ? " for these filters" : ""}.
        Press <kbd className="rounded border bg-muted px-1">L</kbd> to log one.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-x-auto rounded-xl border bg-card shadow-soft">
        <table className="w-full text-sm">
          <thead className="border-b text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">Date</th>
              <th className="px-3 py-2 font-medium">Problem</th>
              <th className="px-3 py-2 font-medium">Outcome</th>
              <th className="px-3 py-2 text-right font-medium">Min</th>
              <th className="px-3 py-2 text-right font-medium">Tries</th>
              <th className="px-3 py-2 font-medium">Tags</th>
              <th className="px-3 py-2 font-medium">Note</th>
              <th className="px-3 py-2">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((r) => (
              <tr key={r.id} data-testid="log-row" className="align-top">
                <td className="px-3 py-2 whitespace-nowrap tabular-nums">
                  {formatDate(r.practicedOn)}
                </td>
                <td className="px-3 py-2">
                  <a
                    href={r.problem.url}
                    target="_blank"
                    rel="noreferrer"
                    className="hover:underline"
                  >
                    <span className="text-xs text-muted-foreground tabular-nums">
                      #{r.problem.id}
                    </span>{" "}
                    {r.problem.title}
                  </a>
                  <Badge variant={DIFFICULTY_VARIANT[r.problem.difficulty]} className="mt-1">
                    {r.problem.difficulty}
                  </Badge>
                </td>
                <td className="px-3 py-2 whitespace-nowrap">
                  <Badge variant={OUTCOME_STYLE[r.outcome]?.variant ?? "outline"}>
                    {OUTCOME_STYLE[r.outcome] && (
                      <PixelIcon shape={OUTCOME_STYLE[r.outcome].icon} size={12} />
                    )}
                    {OUTCOME_LABEL.get(r.outcome)}
                  </Badge>
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{r.durationMin ?? "–"}</td>
                <td className="px-3 py-2 text-right tabular-nums">{r.attempts}</td>
                <td className="px-3 py-2">
                  <div className="flex flex-wrap gap-1">
                    {r.patternTags.map((t) => (
                      <Badge key={t} variant="sky">
                        {PATTERN_NAME.get(t) ?? t}
                      </Badge>
                    ))}
                    {r.errorTypes.map((t) => (
                      <Badge key={t} variant="rose">
                        {ERROR_LABEL.get(t) ?? t}
                      </Badge>
                    ))}
                    {r.customErrors.map((t) => (
                      <Badge key={t.id} variant="rose">
                        {t.label}
                      </Badge>
                    ))}
                  </div>
                </td>
                <td className="max-w-64 px-3 py-2 text-muted-foreground">
                  <p className="line-clamp-2 break-words">{r.notes}</p>
                </td>
                <td className="px-3 py-2">
                  <div className="flex justify-end gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      aria-label={`Edit log for ${r.problem.title} on ${r.practicedOn}`}
                      onClick={() => quickLog.open({ mode: "edit", log: r })}
                    >
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      aria-label={`Delete log for ${r.problem.title} on ${r.practicedOn}`}
                      onClick={() => setDeleting(r)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {cursor && (
        <Button variant="outline" className="self-center" disabled={pending} onClick={loadMore}>
          Load more
        </Button>
      )}

      <Dialog open={deleting !== null} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this log?</DialogTitle>
            <DialogDescription>
              {deleting &&
                `${deleting.problem.title}, ${formatDate(deleting.practicedOn)}. The problem's status is recomputed from the logs that remain, unless you set it by hand.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="ghost">Cancel</Button>
            </DialogClose>
            <Button variant="destructive" disabled={pending} onClick={confirmDelete}>
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
