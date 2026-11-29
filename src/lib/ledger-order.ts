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

export function sameDayEventTime(
  date: string,
  createdAt?: string | null,
  sourceUpdatedAt?: string | null,
): string {
  if (sourceUpdatedAt && localDay(sourceUpdatedAt) === date) return iso(sourceUpdatedAt);
  if (createdAt && localDay(createdAt) === date) return iso(createdAt);
  if (createdAt && localDay(createdAt) > date) return iso(createdAt);
  return "";
}

export function ledgerSortKey(date: string, eventTime: string, tie = ""): string {
  return `${date || "0000-00-00"}|${eventTime}|${tie}`;
}
