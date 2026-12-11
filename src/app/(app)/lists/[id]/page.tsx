import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";

import { DeadlineEditor } from "@/components/lists/DeadlineEditor";
import { ListBoard } from "@/components/lists/ListBoard";
import { ListHeader } from "@/components/lists/ListHeader";
import { ListHero } from "@/components/lists/ListHero";
import { QuotaSummary } from "@/components/lists/QuotaSummary";
import { AppError } from "@/lib/result";
import { requireUser } from "@/server/auth/session";
import { todayFor } from "@/server/clock";
import { db } from "@/server/db/client";
import { getListDetail } from "@/server/queries/lists";
import { getProgress } from "@/server/queries/progress";

export const metadata: Metadata = { title: "List · Offerbound" };

async function load(id: string) {
  if (!z.uuid().safeParse(id).success) notFound();
  const user = await requireUser();
  try {
    const today = await todayFor(user.timezone);
    const [detail, progress] = await Promise.all([
      getListDetail(db(), user.id, id, today),
      getProgress(db(), user.id, today),
    ]);
    return { ...detail, progress };
  } catch (err) {
    if (err instanceof AppError && err.code === "NOT_FOUND") notFound();
    throw err;
  }
}

export default async function ListPage({ params }: PageProps<"/lists/[id]">) {
  const { id } = await params;
  const detail = await load(id);

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <Link href="/lists" className="text-sm text-muted-foreground hover:underline">
        ← All lists
      </Link>
      <ListHeader list={detail.list} />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <ListHero list={detail.list} progress={detail.progress}>
          <DeadlineEditor listId={detail.list.id} deadline={detail.list.deadline} />
        </ListHero>
        <QuotaSummary list={detail.list} restWeekdays={detail.restWeekdays} />
      </div>
      <ListBoard detail={detail} />
    </div>
  );
}
