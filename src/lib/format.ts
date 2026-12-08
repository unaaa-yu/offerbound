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

export function formatRate(rate: number): string {
  return rate.toFixed(2).replace(/\.?0+$/, "");
}

export const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
