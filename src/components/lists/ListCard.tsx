"use client";

import Link from "next/link";
import { useTransition } from "react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { run } from "@/lib/client-action";
import { formatDate, formatRate } from "@/lib/format";
import { updateListAction } from "@/server/actions/lists";
import type { ListSummary } from "@/server/queries/lists";

import { QuotaStatusBadge } from "./QuotaStatusBadge";

export function ListCard({ list }: { list: ListSummary }) {
  const [pending, start] = useTransition();
  const pct = list.itemCount ? Math.round((list.doneCount / list.itemCount) * 100) : 0;
  const unit = list.weightMode === "uniform" ? "problems" : "pts";

  return (
    <Card className="gap-4 py-5" data-testid="list-card">
      <CardHeader className="flex items-start justify-between gap-4 px-5">
        <div className="flex min-w-0 flex-col gap-1">
          <CardTitle className="truncate text-base">
            <Link href={`/lists/${list.id}`} className="hover:underline">
              {list.name}
            </Link>
          </CardTitle>
          <span className="text-xs text-muted-foreground">
            {list.deadline ? `Deadline ${formatDate(list.deadline)}` : "No deadline"}
          </span>
        </div>
        {!list.archived && (
          <label className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
            Daily fill
            <Switch
              checked={list.isActive}
              disabled={pending}
              aria-label={`Include ${list.name} in daily plans`}
              onCheckedChange={(isActive) =>
                start(async () => {
                  await run(updateListAction({ listId: list.id, isActive }));
                })
              }
            />
          </label>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-3 px-5">
        <div
          className="h-2 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Solved"
        >
          <div className="h-full bg-primary" style={{ width: `${pct}%` }} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>
            {list.doneCount} / {list.itemCount} solved
          </span>
          <span className="flex items-center gap-2">
            {list.deadline && !list.quota.overdue && (
              <span className="text-muted-foreground">
                {formatRate(list.quota.rate)} {unit}/day
              </span>
            )}
            <QuotaStatusBadge quota={list.quota} hasDeadline={!!list.deadline} />
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
