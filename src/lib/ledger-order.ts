/**
 * Same-day ordering for party ledgers (display only, no accounting change).
 * A bill counts on its effective date (e.g. BMET received date), which can be
 * later than when the row was created. Within one day we order by the moment
 * the entry actually happened that day: the source's last update on that day
 * (when it was received), else creation time on that day, else start of day.
 */
const localDay = (ts: string): string => {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

const iso = (ts: string) => new Date(ts).toISOString();

/**
 * Time serial within one day: the earliest candidate timestamp that falls on
 * `date` (e.g. the moment a bill was received that day). If none falls on that
 * day, the earliest one after it (entered later, so it sorts after that day's
 * earlier entries). Timestamps only before the day give "" (start of day).
 */
export function sameDayEventTime(date: string, ...candidates: Array<string | null | undefined>): string {
  const valid = candidates
    .filter((c): c is string => Boolean(c) && localDay(c as string) !== "")
    .map((c) => ({ day: localDay(c), at: iso(c) }));
  const onDay = valid.filter((v) => v.day === date).map((v) => v.at).sort();
  if (onDay.length) return onDay[0];
  const after = valid.filter((v) => v.day > date).map((v) => v.at).sort();
  if (after.length) return after[0];
  return "";
}

export function ledgerSortKey(date: string, eventTime: string, tie = ""): string {
  return `${date || "0000-00-00"}|${eventTime}|${tie}`;
}
