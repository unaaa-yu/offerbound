import Form from "next/form";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import { ERROR_TYPES, OUTCOMES, PATTERNS } from "@/lib/constants";
import type { LogFilters as Filters } from "@/server/queries/logs";
import type { ErrorTag } from "@/server/services/error-tags.service";

/** A GET form, so filters live in the URL. */
export function LogFilters({ filters, errorTags }: { filters: Filters; errorTags: ErrorTag[] }) {
  return (
    <Form action="/log" aria-label="Filters" className="flex flex-wrap items-end gap-3">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="f-from">From</Label>
        <Input id="f-from" name="from" type="date" defaultValue={filters.from} className="w-40" />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="f-to">To</Label>
        <Input id="f-to" name="to" type="date" defaultValue={filters.to} className="w-40" />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="f-pattern">Pattern</Label>
        <NativeSelect
          id="f-pattern"
          name="pattern"
          defaultValue={filters.pattern ?? ""}
          className="w-48"
        >
          <option value="">All patterns</option>
          {PATTERNS.map((p) => (
            <option key={p.slug} value={p.slug}>
              {p.name}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="f-outcome">Outcome</Label>
        <NativeSelect
          id="f-outcome"
          name="outcome"
          defaultValue={filters.outcome ?? ""}
          className="w-40"
        >
          <option value="">All outcomes</option>
          {OUTCOMES.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="f-error">What went wrong</Label>
        <NativeSelect
          id="f-error"
          name="errorType"
          defaultValue={filters.errorType ?? filters.errorTagId ?? ""}
          className="w-52"
        >
          <option value="">Any</option>
          {ERROR_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
          {errorTags.length > 0 && (
            <optgroup label="Custom">
              {errorTags.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </optgroup>
          )}
        </NativeSelect>
      </div>
      <Button type="submit" variant="outline">
        Apply
      </Button>
      <Button asChild variant="ghost">
        <Link href="/log">Clear</Link>
      </Button>
    </Form>
  );
}
