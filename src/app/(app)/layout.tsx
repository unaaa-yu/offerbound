import Link from "next/link";

import { QuickLogButton, QuickLogProvider } from "@/components/log/QuickLogProvider";
import { PixelIcon } from "@/components/pixel/PixelIcon";
import { Tuanzi } from "@/components/pixel/Tuanzi";
import { Nav } from "@/components/shell/nav";
import { ProgressChips } from "@/components/shell/ProgressChips";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/server/auth/session";
import { now } from "@/server/clock";
import { db } from "@/server/db/client";
import { todayIn } from "@/server/domain/dates";
import { loadCompanion } from "@/server/queries/companion";
import { listErrorTags } from "@/server/services/error-tags.service";
import { getEstMinutes } from "@/server/services/settings";

function formatLongDate(date: string) {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
}

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const today = todayIn(user.timezone, await now());
  const [estMinutes, errorTags, { progress, pet }] = await Promise.all([
    getEstMinutes(db(), user.id),
    listErrorTags(db(), user.id),
    loadCompanion(user.id, user.timezone),
  ]);

  return (
    <QuickLogProvider today={today} estMinutes={estMinutes} errorTags={errorTags}>
      <div className="flex min-h-full flex-1">
        <aside className="flex w-56 shrink-0 flex-col gap-6 border-r bg-card p-4">
          <div className="flex items-center gap-2.5 px-1 text-lg font-extrabold tracking-tight">
            <span className="grid size-9 place-items-center rounded-xl bg-primary text-primary-foreground shadow-[0_3px_0_var(--color-primary-edge)]">
              <PixelIcon shape="flame" size={18} />
            </span>
            <span>
              Offer<span className="text-primary">bound</span>
            </span>
          </div>
          <Nav />
          <Link
            href="/today"
            title={`${pet.name} · fullness ${pet.fullness}/100`}
            className="mt-auto flex items-center gap-3 rounded-xl bg-accent/60 px-3 py-2 hover:bg-accent"
            data-testid="sidebar-pet"
          >
            <Tuanzi mood={pet.mood} scale={2} />
            <span className="flex flex-col text-xs">
              <span className="font-bold">{pet.name}</span>
              <span className="text-muted-foreground">
                {{ happy: "Happy", hungry: "Hungry", sad: "Grumpy", sleep: "Sleeping" }[pet.mood]}
              </span>
            </span>
          </Link>
          <div className="flex flex-col gap-2 px-3">
            <span className="truncate text-xs text-muted-foreground" title={user.email}>
              {user.email}
            </span>
            <form action="/auth/sign-out" method="post">
              <Button type="submit" variant="outline" size="sm" className="w-full">
                Sign out
              </Button>
            </form>
          </div>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-14 items-center justify-between px-6 pt-2">
            <time dateTime={today} data-testid="header-date" className="text-sm font-medium">
              {formatLongDate(today)}
            </time>
            <div className="flex items-center gap-4">
              <ProgressChips progress={progress} coins={pet.coins} />
              <span className="text-xs text-muted-foreground">{user.timezone}</span>
              <QuickLogButton />
            </div>
          </header>
          <main className="flex-1 p-6">{children}</main>
        </div>
      </div>
    </QuickLogProvider>
  );
}
