"use client";

import { X } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import { run } from "@/lib/client-action";
import { ERROR_TYPES, OUTCOMES, PATTERNS } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { createErrorTagAction, logPracticeAction, updateLogAction } from "@/server/actions/logs";
import { completeTaskAction } from "@/server/actions/today";
import type { EstMinutes } from "@/server/db/schema/users";
import type { Outcome } from "@/server/domain/status";
import type { ErrorTag } from "@/server/services/error-tags.service";
import type { ErrorType } from "@/server/services/practice.service";

import { ProblemCombobox, type ProblemLite } from "./ProblemCombobox";
import type { QuickLogRequest } from "./QuickLogProvider";
import { isTypingTarget } from "./shortcut";

const PATTERN_NAME = new Map<string, string>(PATTERNS.map((p) => [p.slug, p.name]));

export function QuickLogDialog({
  request,
  today,
  estMinutes,
  errorTags,
  onClose,
}: {
  request: QuickLogRequest;
  today: string;
  estMinutes: EstMinutes;
  errorTags: ErrorTag[];
  onClose: () => void;
}) {
  const editing = request.mode === "edit" ? request.log : null;
  const forTask = request.mode === "task" ? request : null;
  const initialProblem: ProblemLite | null = editing
    ? editing.problem
    : request.mode === "edit"
      ? null
      : (request.problem ?? null);

  const [problem, setProblem] = useState<ProblemLite | null>(initialProblem);
  const [outcome, setOutcome] = useState<Outcome | null>(editing?.outcome ?? null);
  const [duration, setDuration] = useState<string>(
    editing
      ? String(editing.durationMin ?? "")
      : initialProblem
        ? String(estMinutes[initialProblem.difficulty])
        : "",
  );
  const [durationTouched, setDurationTouched] = useState(Boolean(editing));
  const [attempts, setAttempts] = useState(String(editing?.attempts ?? 1));
  const [practicedOn, setPracticedOn] = useState(editing?.practicedOn ?? today);
  const [patternTags, setPatternTags] = useState<string[]>(
    editing?.patternTags ?? (initialProblem?.patternSlug ? [initialProblem.patternSlug] : []),
  );
  const [errorTypes, setErrorTypes] = useState<ErrorType[]>(editing?.errorTypes ?? []);
  const [createdTags, setCreatedTags] = useState<ErrorTag[]>([]);
  const [customIds, setCustomIds] = useState<string[]>(
    editing?.customErrors.map((t) => t.id) ?? [],
  );
  const [newTag, setNewTag] = useState<string | null>(null);
  const [notes, setNotes] = useState(editing?.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const comboRef = useRef<HTMLInputElement>(null);
  const outcomeRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const focusOutcome = (o: Outcome | null) => {
    const i = Math.max(
      0,
      OUTCOMES.findIndex((x) => x.value === o),
    );
    outcomeRefs.current[i]?.focus();
  };

  function chooseProblem(p: ProblemLite | null) {
    setProblem(p);
    if (!p) return;
    if (!durationTouched) setDuration(String(estMinutes[p.difficulty]));
    setPatternTags(p.patternSlug ? [p.patternSlug] : []);
    requestAnimationFrame(() => focusOutcome(outcome));
  }

  function chooseOutcome(o: Outcome) {
    setOutcome(o);
    setError(null);
    focusOutcome(o);
  }

  function submit() {
    if (!problem) {
      setError("Pick a problem.");
      comboRef.current?.focus();
      return;
    }
    if (!outcome) {
      setError("Pick an outcome (1–4).");
      focusOutcome(null);
      return;
    }
    const fields = {
      practicedOn,
      outcome,
      durationMin: duration ? Number(duration) : null,
      attempts: Number(attempts) || 1,
      patternTags,
      errorTypes,
      customErrorTagIds: customIds,
      notes: notes.trim() || null,
    };
    start(async () => {
      const { practicedOn, ...taskFields } = fields;
      const res = forTask
        ? await run(completeTaskAction({ taskId: forTask.taskId, problem: taskFields }))
        : editing
          ? await run(updateLogAction({ logId: editing.id, ...taskFields, practicedOn }))
          : await run(
              logPracticeAction({
                ...fields,
                problemId: problem.id,
                source: "quick",
                listId: request.mode === "create" ? request.listId : undefined,
              }),
            );
      if (!res.ok) return;
      const label = OUTCOMES.find((o) => o.value === outcome)!.label;
      toast.success(
        editing
          ? `Updated ${problem.title}`
          : forTask
            ? `Done: ${problem.title} (${label})`
            : `Logged ${problem.title}: ${label}`,
      );
      onClose();
    });
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLFormElement>) {
    const plainButton =
      e.target instanceof HTMLButtonElement && e.target.getAttribute("role") !== "radio";
    if (e.key === "Enter" && !plainButton && !(e.target instanceof HTMLTextAreaElement)) {
      e.preventDefault();
      submit();
      return;
    }
    const n = Number(e.key);
    if (n >= 1 && n <= 4 && !e.metaKey && !e.ctrlKey && !e.altKey && !isTypingTarget(e.target)) {
      e.preventDefault();
      chooseOutcome(OUTCOMES[n - 1].value);
    }
  }

  const toggle = <T,>(list: T[], v: T) =>
    list.includes(v) ? list.filter((x) => x !== v) : [...list, v];

  const customTags = [
    ...errorTags,
    ...createdTags.filter((c) => !errorTags.some((t) => t.id === c.id)),
  ];

  function onNewTagKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      setNewTag(null);
    } else if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      const label = newTag?.trim();
      if (!label) return setNewTag(null);
      start(async () => {
        const res = await run(createErrorTagAction({ label }));
        if (!res.ok) return;
        setCreatedTags((t) => [...t, res.data]);
        setCustomIds((ids) => [...ids, res.data.id]);
        setNewTag(null);
      });
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        className="sm:max-w-xl"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          if (problem) focusOutcome(outcome);
          else comboRef.current?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>
            {editing ? "Edit log" : forTask ? "Complete task" : "Log practice"}
          </DialogTitle>
          <DialogDescription>
            Pick a problem, press 1–4 for the outcome, then Enter.
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onKeyDown={onKeyDown}
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          {editing || forTask ? (
            <p className="text-sm font-medium" data-testid="quicklog-problem">
              #{problem!.id} {problem!.title}
            </p>
          ) : (
            <ProblemCombobox value={problem} onChange={chooseProblem} inputRef={comboRef} />
          )}

          <div
            role="radiogroup"
            aria-label="Outcome"
            className="grid grid-cols-2 gap-2 sm:grid-cols-4"
          >
            {OUTCOMES.map((o, i) => {
              const checked = outcome === o.value;
              return (
                <button
                  key={o.value}
                  ref={(el) => {
                    outcomeRefs.current[i] = el;
                  }}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  tabIndex={checked || (!outcome && i === 0) ? 0 : -1}
                  onClick={() => chooseOutcome(o.value)}
                  onKeyDown={(e) => {
                    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
                    if (!step) return;
                    e.preventDefault();
                    chooseOutcome(OUTCOMES[(i + step + OUTCOMES.length) % OUTCOMES.length].value);
                  }}
                  className={cn(
                    "flex flex-col items-start gap-0.5 rounded-md border px-3 py-2 text-left text-sm transition-colors",
                    "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                    checked
                      ? "border-primary bg-primary text-primary-foreground"
                      : "hover:bg-accent",
                  )}
                >
                  <span className="text-[10px] opacity-70">{i + 1}</span>
                  {o.label}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ql-duration">Minutes</Label>
              <Input
                id="ql-duration"
                type="number"
                min={1}
                max={600}
                value={duration}
                onChange={(e) => {
                  setDuration(e.target.value);
                  setDurationTouched(true);
                }}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ql-attempts">Attempts</Label>
              <Input
                id="ql-attempts"
                type="number"
                min={1}
                max={50}
                value={attempts}
                onChange={(e) => setAttempts(e.target.value)}
              />
            </div>
            {!forTask && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ql-date">Date</Label>
                <Input
                  id="ql-date"
                  type="date"
                  max={today}
                  value={practicedOn}
                  onChange={(e) => setPracticedOn(e.target.value)}
                />
              </div>
            )}
          </div>

          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1.5 text-sm font-medium">Patterns</legend>
            <div className="flex flex-wrap items-center gap-1.5">
              {patternTags.map((slug) => (
                <span
                  key={slug}
                  className="inline-flex items-center gap-1 rounded-md border bg-secondary px-2 py-0.5 text-xs"
                >
                  {PATTERN_NAME.get(slug) ?? slug}
                  <button
                    type="button"
                    aria-label={`Remove pattern ${PATTERN_NAME.get(slug) ?? slug}`}
                    onClick={() => setPatternTags((t) => t.filter((x) => x !== slug))}
                  >
                    <X className="size-3" />
                  </button>
                </span>
              ))}
              <NativeSelect
                aria-label="Add pattern"
                className="h-7 w-44 text-xs"
                value=""
                onChange={(e) => e.target.value && setPatternTags((t) => [...t, e.target.value])}
              >
                <option value="">Add pattern…</option>
                {PATTERNS.filter((p) => !patternTags.includes(p.slug)).map((p) => (
                  <option key={p.slug} value={p.slug}>
                    {p.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </fieldset>

          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1.5 text-sm font-medium">What went wrong</legend>
            <div className="flex flex-wrap gap-1.5">
              {ERROR_TYPES.map((t) => (
                <Chip
                  key={t.value}
                  on={errorTypes.includes(t.value)}
                  onClick={() => setErrorTypes((list) => toggle(list, t.value))}
                >
                  {t.label}
                </Chip>
              ))}
              {customTags.map((t) => (
                <Chip
                  key={t.id}
                  on={customIds.includes(t.id)}
                  onClick={() => setCustomIds((ids) => toggle(ids, t.id))}
                >
                  {t.label}
                </Chip>
              ))}
              {newTag === null ? (
                <button
                  type="button"
                  onClick={() => setNewTag("")}
                  className="rounded-md border border-dashed px-2 py-0.5 text-xs text-muted-foreground hover:bg-accent"
                >
                  + Custom
                </button>
              ) : (
                <Input
                  autoFocus
                  aria-label="New tag name"
                  placeholder="Name, then Enter"
                  maxLength={40}
                  value={newTag}
                  disabled={pending}
                  onChange={(e) => setNewTag(e.target.value)}
                  onKeyDown={onNewTagKey}
                  onBlur={() => !newTag?.trim() && setNewTag(null)}
                  className="h-7 w-48 text-xs"
                />
              )}
            </div>
          </fieldset>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ql-notes">Note</Label>
            <textarea
              id="ql-notes"
              rows={2}
              maxLength={2000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="rounded-md border bg-transparent px-3 py-2 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            />
          </div>

          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending} aria-keyshortcuts="Enter">
              {editing ? "Save" : forTask ? "Done" : "Log"}
              <kbd aria-hidden className="ml-1 text-[10px] opacity-70">
                Enter
              </kbd>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Chip({
  on,
  onClick,
  children,
}: {
  on: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "rounded-md border px-2 py-0.5 text-xs transition-colors",
        on ? "border-primary bg-primary text-primary-foreground" : "hover:bg-accent",
      )}
    >
      {children}
    </button>
  );
}
