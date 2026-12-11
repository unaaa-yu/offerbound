import { Tuanzi } from "@/components/pixel/Tuanzi";
import { MOOD_LINES } from "@/server/domain/pet";
import type { ListSummary } from "@/server/queries/lists";
import type { PetView } from "@/server/queries/pet";
import type { Progress } from "@/server/queries/progress";

function bubbleText(list: ListSummary) {
  const q = list.quota;
  const unit = list.weightMode === "uniform" ? "problems" : "pts";
  if (!list.deadline) return "Set a deadline and I'll pace you!";
  if (q.overdue) return "Past the deadline. Let's finish strong!";
  if (q.status.kind === "behind") return `A bit behind. ${q.todayQuotaPoints} ${unit} today helps!`;
  return `${q.todayQuotaPoints} ${unit} today and we're right on pace!`;
}

export function ListHero({
  list,
  progress,
  pet,
  children,
}: {
  list: ListSummary;
  progress: Progress;
  pet: PetView;
  children: React.ReactNode;
}) {
  const pct = list.itemCount ? Math.round((list.doneCount / list.itemCount) * 100) : 0;
  return (
    <section
      aria-label="Progress"
      className="relative flex items-end justify-between gap-4 overflow-hidden rounded-xl border bg-card p-5 shadow-soft"
    >
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex items-center gap-4 rounded-xl bg-accent/60 px-4 py-3">
          <div
            className="grid size-14 shrink-0 place-items-center rounded-full text-lg font-extrabold"
            style={{
              background: `conic-gradient(var(--color-primary) ${pct * 3.6}deg, var(--color-secondary) 0)`,
            }}
          >
            <span className="grid size-10 place-items-center rounded-full bg-card">{pct}%</span>
          </div>
          <div className="flex flex-col">
            <span className="text-sm font-bold">
              {list.doneCount} / {list.itemCount} solved
            </span>
            <span className="text-xs text-muted-foreground">
              Lv.{progress.level} · {progress.intoLevel} / {progress.toNext} XP to Lv.
              {progress.level + 1}
            </span>
          </div>
        </div>
        {children}
      </div>
      <div className="flex shrink-0 flex-col items-center gap-1 self-stretch">
        <p className="max-w-44 rounded-xl border-2 border-foreground bg-card px-3 py-1.5 text-center text-xs font-bold shadow-[3px_3px_0_var(--color-primary)]">
          {pet.mood === "happy" ? bubbleText(list) : MOOD_LINES[pet.mood]}
        </p>
        <Tuanzi mood={pet.mood} scale={5} className="mt-auto" />
      </div>
    </section>
  );
}
