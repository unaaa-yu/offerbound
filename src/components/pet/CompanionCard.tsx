"use client";

import { useTransition } from "react";

import { PixelIcon } from "@/components/pixel/PixelIcon";
import { Tuanzi } from "@/components/pixel/Tuanzi";
import { Button } from "@/components/ui/button";
import { run } from "@/lib/client-action";
import { FISH_COST, FISH_FULLNESS, MOOD_LINES } from "@/server/domain/pet";
import { feedPetAction } from "@/server/actions/pet";
import type { PetView } from "@/server/queries/pet";

export function CompanionCard({ pet, happyLine }: { pet: PetView; happyLine: string }) {
  const [pending, start] = useTransition();
  const line = pet.mood === "happy" ? happyLine : MOOD_LINES[pet.mood];

  return (
    <section
      aria-label="Companion"
      className="flex flex-col items-center gap-5 rounded-xl border bg-card p-6 shadow-soft sm:flex-row sm:items-end"
    >
      <div className="flex shrink-0 flex-col items-center gap-2">
        <p
          className="max-w-52 rounded-xl border-2 border-foreground bg-card px-3 py-1.5 text-center text-sm font-bold shadow-[3px_3px_0_var(--color-primary)]"
          data-testid="pet-line"
        >
          {line}
        </p>
        <Tuanzi mood={pet.mood} scale={7} />
      </div>
      <div className="flex w-full flex-col gap-4">
        <div className="flex items-baseline justify-between">
          <h2 className="text-xl font-extrabold">{pet.name}</h2>
          <span className="text-sm font-semibold text-muted-foreground" data-testid="pet-mood">
            {{ happy: "Happy", hungry: "Hungry", sad: "Grumpy", sleep: "Sleeping" }[pet.mood]}
          </span>
        </div>
        <div className="flex flex-col gap-1.5">
          <div className="flex justify-between text-xs font-semibold text-muted-foreground">
            <span>Fullness</span>
            <span data-testid="pet-fullness">{pet.fullness} / 100</span>
          </div>
          <div
            className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-secondary"
            role="progressbar"
            aria-label="Fullness"
            aria-valuenow={pet.fullness}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            {Array.from({ length: 20 }, (_, i) => (
              <span
                key={i}
                className={i < Math.ceil(pet.fullness / 5) ? "flex-1 bg-primary" : "flex-1"}
              />
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 text-sm font-bold">
            <PixelIcon shape="coin" size={14} className="text-amber-500" />
            <span data-testid="pet-coins">{pet.coins}</span> coins
          </span>
          <Button
            disabled={pending || !pet.canFeed}
            onClick={() =>
              start(async () => {
                await run(feedPetAction({}), "Yum! Tuanzi loved it.");
              })
            }
          >
            <PixelIcon shape="fish" size={14} />
            Feed a fish · {FISH_COST} coins
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Every XP you earn is a coin. A fish fills {FISH_FULLNESS} points; Tuanzi gets hungry a
          little each working day.
        </p>
      </div>
    </section>
  );
}
