"use client";

import { CircleHelp } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { DAILY_HUNGER, FISH_COST, FISH_FULLNESS, START_FULLNESS } from "@/server/domain/pet";
import { QUOTA_BONUS_XP, xpForLog, xpToNext } from "@/server/domain/progress";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-1.5">
      <h3 className="text-sm font-bold">{title}</h3>
      <div className="flex flex-col gap-1 text-sm text-muted-foreground">{children}</div>
    </section>
  );
}

export function PetHelp() {
  return (
    <Dialog>
      <DialogTrigger
        aria-label="How XP and coins work"
        className="grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-accent hover:text-accent-foreground"
      >
        <CircleHelp className="size-5" />
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>How XP, coins and Tuanzi work</DialogTitle>
          <DialogDescription>
            Practice earns XP, XP becomes coins, coins feed Tuanzi.
          </DialogDescription>
        </DialogHeader>
        <Section title="XP">
          <table className="w-full text-left tabular-nums">
            <thead className="text-xs">
              <tr>
                <th className="py-1 font-semibold">Outcome</th>
                <th className="font-semibold">Easy</th>
                <th className="font-semibold">Medium</th>
                <th className="font-semibold">Hard</th>
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ["solved_alone", "Solved alone"],
                  ["with_hint", "With hint"],
                  ["saw_solution", "Saw solution"],
                  ["failed", "Failed"],
                ] as const
              ).map(([o, label]) => (
                <tr key={o}>
                  <td className="py-0.5">{label}</td>
                  {(["Easy", "Medium", "Hard"] as const).map((d) => (
                    <td key={d}>{xpForLog(o, d)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            A problem counts once per day, at its best outcome. Practising it again another day
            counts again.
          </p>
          <p>+{QUOTA_BONUS_XP} XP on a day when every active list meets its daily quota.</p>
        </Section>
        <Section title="Level and streak">
          <p>
            Each level needs more XP than the last: {xpToNext(1)} for Lv.2, {xpToNext(2)} for Lv.3,
            then +50 per level.
          </p>
          <p>
            The streak counts days in a row with at least one log. Rest days don&apos;t break it,
            and today only counts once you log.
          </p>
        </Section>
        <Section title="Coins">
          <p>Every XP you earn is also a coin. Spend {FISH_COST} coins to feed Tuanzi a fish.</p>
          <p>Deleting a log takes back its XP, so coins can drop too, but never below zero.</p>
        </Section>
        <Section title="Tuanzi's fullness and mood">
          <p>
            Fullness goes from 0 to 100 and starts at {START_FULLNESS}. It drops {DAILY_HUNGER} each
            working day (not on rest days). A fish adds {FISH_FULLNESS}.
          </p>
          <p>
            Happy at 60 or more, hungry from 30 to 59, grumpy below 30. Tuanzi sleeps on rest days
            and from 11 PM to 7 AM. Tuanzi never runs away.
          </p>
        </Section>
      </DialogContent>
    </Dialog>
  );
}
