"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import type { EstMinutes } from "@/server/db/schema/users";
import type { LogRow } from "@/server/queries/logs";
import type { ErrorTag } from "@/server/services/error-tags.service";

import type { ProblemLite } from "./ProblemCombobox";
import { QuickLogDialog } from "./QuickLogDialog";
import { isQuickLogShortcut } from "./shortcut";

export type QuickLogRequest =
  | { mode: "create"; problem?: ProblemLite; listId?: string }
  | { mode: "edit"; log: LogRow }
  | { mode: "task"; taskId: string; problem: ProblemLite };

type Ctx = { open: (req?: QuickLogRequest) => void };

const QuickLogContext = createContext<Ctx | null>(null);

export function useQuickLog(): Ctx {
  const ctx = useContext(QuickLogContext);
  if (!ctx) throw new Error("useQuickLog must be used inside <QuickLogProvider>");
  return ctx;
}

export function QuickLogProvider({
  today,
  estMinutes,
  errorTags,
  children,
}: {
  today: string;
  estMinutes: EstMinutes;
  errorTags: ErrorTag[];
  children: React.ReactNode;
}) {
  const [request, setRequest] = useState<QuickLogRequest | null>(null);
  // Remounts the form for every opening so it starts from the new request.
  const [openCount, setOpenCount] = useState(0);

  const open = useCallback((req: QuickLogRequest = { mode: "create" }) => {
    setRequest(req);
    setOpenCount((n) => n + 1);
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (request || !isQuickLogShortcut(e)) return;
      if (document.querySelector("[role=dialog]")) return;
      e.preventDefault();
      open();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, request]);

  const ctx = useMemo(() => ({ open }), [open]);

  return (
    <QuickLogContext.Provider value={ctx}>
      {children}
      {request && (
        <QuickLogDialog
          key={openCount}
          request={request}
          today={today}
          estMinutes={estMinutes}
          errorTags={errorTags}
          onClose={() => setRequest(null)}
        />
      )}
    </QuickLogContext.Provider>
  );
}

export function QuickLogButton() {
  const { open } = useQuickLog();
  return (
    <Button variant="outline" size="sm" onClick={() => open()} aria-keyshortcuts="L">
      Log practice
      <kbd
        aria-hidden
        className="ml-1 rounded border bg-muted px-1 text-[10px] text-muted-foreground"
      >
        L
      </kbd>
    </Button>
  );
}
