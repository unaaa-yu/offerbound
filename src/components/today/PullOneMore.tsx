"use client";

import { useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { run } from "@/lib/client-action";
import { pullOneMoreAction } from "@/server/actions/today";

export function PullOneMore({ variant = "default" }: { variant?: "default" | "outline" }) {
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      variant={variant}
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await run(pullOneMoreAction({}));
          if (res.ok) toast.success(`Added ${res.data.title}`);
        })
      }
    >
      Pull 1 more
    </Button>
  );
}
