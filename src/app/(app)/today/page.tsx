import type { Metadata } from "next";

import { CompanionCard } from "@/components/pet/CompanionCard";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/server/auth/session";
import { loadCompanion } from "@/server/queries/companion";

export const metadata: Metadata = { title: "Today · Offerbound" };

export default async function TodayPage() {
  const user = await requireUser();
  const { pet } = await loadCompanion(user.id, user.timezone);
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Today</h1>
      <CompanionCard pet={pet} happyLine="Full and happy! Let's solve something together." />
      <Card>
        <CardHeader>
          <CardTitle>No plan yet</CardTitle>
          <CardDescription>
            Your daily plan will appear here once you add a problem list.
          </CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}
