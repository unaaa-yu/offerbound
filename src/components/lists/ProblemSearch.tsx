"use client";

import { useEffect, useState, useTransition } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { run } from "@/lib/client-action";
import { addProblemsToListAction, searchProblemsAction } from "@/server/actions/lists";
import type { ProblemHit } from "@/server/queries/lists";

export function ProblemSearch({ listId }: { listId: string }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<ProblemHit[]>([]);
  const [added, setAdded] = useState<Set<number>>(new Set());
  const [pending, start] = useTransition();

  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(async () => {
      const res = await searchProblemsAction({ q, listId });
      if (!cancelled && res.ok) setHits(res.data);
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [q, listId]);

  const add = (hit: ProblemHit) =>
    start(async () => {
      const res = await run(
        addProblemsToListAction({ listId, problemIds: [hit.id] }),
        `Added ${hit.title}`,
      );
      if (res.ok) setAdded((s) => new Set(s).add(hit.id));
    });

  return (
    <div className="flex flex-col gap-2 rounded-lg border p-3">
      <Input
        autoFocus
        type="search"
        aria-label="Search problems"
        placeholder="Search by title or number, e.g. 'two sum' or 217"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <ul className="flex max-h-72 flex-col overflow-y-auto" aria-label="Search results">
        {hits.map((h) => {
          const inList = h.inList || added.has(h.id);
          return (
            <li key={h.id} className="flex items-center gap-3 px-1 py-1.5 text-sm">
              <span className="w-12 text-xs text-muted-foreground tabular-nums">#{h.id}</span>
              <span className="min-w-0 flex-1 truncate">{h.title}</span>
              {h.isPremium && <Badge variant="outline">Premium</Badge>}
              <span className="w-14 text-xs text-muted-foreground">{h.difficulty}</span>
              <Button
                size="sm"
                variant={inList ? "ghost" : "outline"}
                disabled={inList || pending}
                onClick={() => add(h)}
                aria-label={inList ? `${h.title} is in this list` : `Add ${h.title}`}
              >
                {inList ? "In list" : "Add"}
              </Button>
            </li>
          );
        })}
        {hits.length === 0 && q && (
          <li className="px-1 py-2 text-sm text-muted-foreground">No matches.</li>
        )}
      </ul>
    </div>
  );
}
