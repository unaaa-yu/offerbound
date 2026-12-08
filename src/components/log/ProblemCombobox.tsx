"use client";

import { useEffect, useId, useState } from "react";

import { Input } from "@/components/ui/input";
import { DIFFICULTY_CLASS } from "@/lib/format";
import { cn } from "@/lib/utils";
import { searchProblemsAction } from "@/server/actions/lists";
import type { Difficulty } from "@/server/domain/quota";

export type ProblemLite = {
  id: number;
  title: string;
  difficulty: Difficulty;
  patternSlug: string | null;
};

/** WAI-ARIA combobox over the problem search: arrows move, Enter picks (the first hit if none is active), Escape closes the list. */
export function ProblemCombobox({
  value,
  onChange,
  inputRef,
}: {
  value: ProblemLite | null;
  onChange: (p: ProblemLite | null) => void;
  inputRef?: React.Ref<HTMLInputElement>;
}) {
  const id = useId();
  const [q, setQ] = useState(value?.title ?? "");
  const [hits, setHits] = useState<ProblemLite[]>([]);
  const [active, setActive] = useState(-1);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      const res = await searchProblemsAction({ q });
      if (!cancelled && res.ok) {
        setHits(res.data.slice(0, 8));
        setActive(-1);
      }
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [q, open]);

  const pick = (p: ProblemLite) => {
    onChange(p);
    setQ(p.title);
    setOpen(false);
  };

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) setOpen(true);
      else setActive((i) => Math.min(i + 1, hits.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter" && open && hits.length > 0) {
      e.preventDefault();
      e.stopPropagation();
      pick(hits[Math.max(active, 0)]);
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    }
  }

  const listId = `${id}-list`;
  const optionId = (i: number) => `${id}-opt-${i}`;
  const expanded = open && hits.length > 0;

  return (
    <div className="relative">
      <Input
        ref={inputRef}
        role="combobox"
        aria-label="Problem"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={expanded && active >= 0 ? optionId(active) : undefined}
        placeholder="Search by title or number"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
          if (value) onChange(null);
        }}
        onFocus={() => !value && setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
        autoComplete="off"
      />
      <ul
        id={listId}
        role="listbox"
        aria-label="Problems"
        hidden={!expanded}
        className="bg-popover absolute z-50 mt-1 max-h-64 w-full overflow-y-auto rounded-md border p-1 shadow-md"
      >
        {hits.map((h, i) => (
          <li
            key={h.id}
            id={optionId(i)}
            role="option"
            aria-selected={i === active}
            onMouseDown={(e) => {
              e.preventDefault();
              pick(h);
            }}
            onMouseEnter={() => setActive(i)}
            className={cn(
              "flex cursor-pointer items-center gap-3 rounded-sm px-2 py-1.5 text-sm",
              i === active && "bg-accent text-accent-foreground",
            )}
          >
            <span className="w-12 text-xs text-muted-foreground tabular-nums">#{h.id}</span>
            <span className="min-w-0 flex-1 truncate">{h.title}</span>
            <span className={cn("text-xs", DIFFICULTY_CLASS[h.difficulty])}>{h.difficulty}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
