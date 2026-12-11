import { formatDate, formatRate, WEEKDAY_SHORT } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ListSummary } from "@/server/queries/lists";

import { QuotaStatusBadge } from "./QuotaStatusBadge";

function Stat({ label, value, testId }: { label: string; value: string; testId?: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm font-medium" data-testid={testId}>
        {value}
      </dd>
    </div>
  );
}

export function QuotaSummary({
  list,
  restWeekdays,
}: {
  list: ListSummary;
  restWeekdays: number[];
}) {
  const q = list.quota;
  const unit = list.weightMode === "uniform" ? "problems" : "pts";
  const filled = q.totalPoints ? Math.ceil((q.donePoints / q.totalPoints) * 24) : 0;
  const rest = restWeekdays.length ? restWeekdays.map((d) => WEEKDAY_SHORT[d]).join(", ") : "None";

  return (
    <section
      aria-label="Quota"
      className="flex flex-col gap-3 rounded-xl border bg-card p-5 shadow-soft"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-muted-foreground">Daily quota</h2>
        <QuotaStatusBadge quota={q} hasDeadline={!!list.deadline} />
      </div>
      {!list.deadline ? (
        <p className="text-sm text-muted-foreground">
          Set a deadline to get a daily quota. Until then this list adds nothing to Today.
        </p>
      ) : (
        <>
          <p className="text-2xl font-extrabold" data-testid="quota-rate">
            {q.overdue
              ? `Overdue: ${q.remainingPoints} ${unit} left`
              : `${formatRate(q.rate)} ${unit}/day`}
          </p>
          <div
            className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-secondary"
            role="progressbar"
            aria-label="Points done"
            aria-valuenow={q.donePoints}
            aria-valuemin={0}
            aria-valuemax={q.totalPoints}
          >
            {Array.from({ length: 24 }, (_, i) => (
              <span
                key={i}
                className={cn("flex-1", i < filled ? "bg-primary" : "bg-transparent")}
              />
            ))}
          </div>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Stat label="Today" value={`${q.todayQuotaPoints} ${unit}`} />
            <Stat label="Remaining" value={`${q.remainingPoints} / ${q.totalPoints} ${unit}`} />
            <Stat label="Effective days" value={String(q.effectiveDays)} testId="effective-days" />
            <Stat
              label="Target date"
              value={`${formatDate(q.targetDate!)} (${list.bufferDays}d buffer)`}
            />
            <Stat label="Rest days" value={rest} />
          </dl>
          {q.offerRemedies && (
            <p className="text-sm text-destructive">
              More than two days behind. Move the deadline or trim the list to catch up.
            </p>
          )}
        </>
      )}
    </section>
  );
}
