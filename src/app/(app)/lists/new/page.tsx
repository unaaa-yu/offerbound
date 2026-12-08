import type { Metadata } from "next";

import { NewListForm } from "@/components/lists/NewListForm";

export const metadata: Metadata = { title: "New list · Offerbound" };

export default async function NewListPage({ searchParams }: PageProps<"/lists/new">) {
  const { preset } = await searchParams;
  const initial =
    preset === "neetcode250" ? "neetcode250" : preset === "manual" ? "manual" : "neetcode150";
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">New list</h1>
      <NewListForm initial={initial} />
    </div>
  );
}
