import type { Metadata } from "next";
import Link from "next/link";

import { ListCard } from "@/components/lists/ListCard";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/server/auth/session";
import { todayFor } from "@/server/clock";
import { db } from "@/server/db/client";
import { getListsOverview } from "@/server/queries/lists";

export const metadata: Metadata = { title: "Lists · Offerbound" };

export default async function ListsPage() {
  const user = await requireUser();
  const lists = await getListsOverview(db(), user.id, await todayFor(user.timezone));
  const current = lists.filter((l) => !l.archived);
  const archived = lists.filter((l) => l.archived);

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">Lists</h1>
        <Button asChild>
          <Link href="/lists/new">New list</Link>
        </Button>
      </div>

      {current.length === 0 ? (
        <Card>
          <CardHeader className="flex flex-col items-start gap-3">
            <CardTitle>No lists yet</CardTitle>
            <CardDescription>
              Pick a curated list and set a deadline. Offerbound works out how much to do each day.
            </CardDescription>
            <Button asChild>
              <Link href="/lists/new?preset=neetcode150">Start with NeetCode 150</Link>
            </Button>
          </CardHeader>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {current.map((l) => (
            <ListCard key={l.id} list={l} />
          ))}
        </div>
      )}

      {archived.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-medium text-muted-foreground">Archived</h2>
          <div className="grid gap-4 opacity-70 sm:grid-cols-2">
            {archived.map((l) => (
              <ListCard key={l.id} list={l} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
