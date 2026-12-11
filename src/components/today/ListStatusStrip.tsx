import Link from "next/link";

import { QuotaStatusBadge } from "@/components/lists/QuotaStatusBadge";
import { formatRate } from "@/lib/format";
import type { ListSummary } from "@/server/queries/lists";

export function ListStatusStrip({ lists }: { lists: ListSummary[] }) {
  if (!lists.length) return null;
  const behind = lists.filter((l) => l.deadline && l.quota.offerRemedies);
  return (
    <section aria-label="List status" className="flex flex-col gap-2">
      <ul className="flex flex-col divide-y rounded-lg border">
        {lists.map((l) => {
          const unit = l.weightMode === "uniform" ? "problems" : "pts";
          return (
            <li
              key={l.id}
              data-testid="list-status"
              className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm"
            >
              <Link
                href={`/lists/${l.id}`}
                className="min-w-0 flex-1 truncate font-medium hover:underline"
              >
                {l.name}
              </Link>
              {l.deadline ? (
                <span className="text-muted-foreground tabular-nums">
                  {formatRate(l.quota.rate)} {unit}/day
                </span>
              ) : (
                <Link href={`/lists/${l.id}`} className="text-xs text-muted-foreground underline">
                  Set a deadline to plan it
                </Link>
              )}
              <QuotaStatusBadge quota={l.quota} hasDeadline={l.deadline !== null} />
            </li>
          );
        })}
      </ul>
      {behind.map((l) => {
        const s = l.quota.status;
        const days = s.kind === "behind" ? s.days : 0;
        return (
          <div
            key={l.id}
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-rose-300 bg-rose-50 px-3 py-2 text-sm text-rose-900 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-200"
          >
            <span>
              {l.name} is {days} {days === 1 ? "day" : "days"} behind. Move the deadline or pull
              more problems today.
            </span>
            <Link href={`/lists/${l.id}`} className="font-medium underline">
              Adjust deadline
            </Link>
          </div>
        );
      })}
    </section>
  );
}
