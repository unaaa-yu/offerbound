import type { Metadata } from "next";

import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Today · Offerbound" };

export default function TodayPage() {
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Today</h1>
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
