import { PixelIcon } from "@/components/pixel/PixelIcon";
import type { Progress } from "@/server/queries/progress";

import { PetHelp } from "./PetHelp";

function Chip({ children, title }: { children: React.ReactNode; title: string }) {
  return (
    <span
      title={title}
      className="inline-flex items-center gap-1.5 rounded-full border bg-card px-3 py-1 text-sm font-bold tabular-nums shadow-[0_2px_0_var(--color-edge)]"
    >
      {children}
    </span>
  );
}

export function ProgressChips({ progress, coins }: { progress: Progress; coins: number }) {
  const left = progress.toNext - progress.intoLevel;
  return (
    <div className="flex items-center gap-2" data-testid="progress-chips">
      <Chip title="Days in a row with practice. Rest days don't break it.">
        <PixelIcon shape="flame" size={14} className="text-primary" />
        <span data-testid="streak">{progress.streak}</span>
        {progress.streak === 1 ? "day" : "days"}
      </Chip>
      <Chip title={`${left} XP to Lv.${progress.level + 1}`}>
        <PixelIcon shape="star" size={14} className="text-amber-500" />
        <span data-testid="xp">{progress.xp}</span> XP
      </Chip>
      <Chip title="Coins to feed Tuanzi. Every XP earns one.">
        <PixelIcon shape="coin" size={14} className="text-amber-500" />
        <span data-testid="coins">{coins}</span>
      </Chip>
      <PetHelp />
      <Chip title={`${progress.intoLevel} / ${progress.toNext} XP into this level`}>
        Lv.<span data-testid="level">{progress.level}</span>
      </Chip>
    </div>
  );
}
