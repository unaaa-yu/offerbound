const DATE_FMT = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

/** Formats a YYYY-MM-DD calendar date without shifting it through the local zone. */
export function formatDate(date: string): string {
  return DATE_FMT.format(new Date(`${date}T00:00:00Z`));
}

const LONG_DATE_FMT = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

export function formatLongDate(date: string): string {
  return LONG_DATE_FMT.format(new Date(`${date}T00:00:00Z`));
}

export function formatRate(rate: number): string {
  return rate.toFixed(2).replace(/\.?0+$/, "");
}

export const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export const DIFFICULTY_CLASS = {
  Easy: "text-emerald-700 dark:text-emerald-400",
  Medium: "text-amber-700 dark:text-amber-400",
  Hard: "text-rose-700 dark:text-rose-400",
} as const;

export const DIFFICULTY_VARIANT = {
  Easy: "green",
  Medium: "amber",
  Hard: "rose",
} as const;
