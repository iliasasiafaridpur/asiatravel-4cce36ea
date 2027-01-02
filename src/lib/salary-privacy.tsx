/** Salary figures stay masked until the eye is tapped (screen privacy, not access control). */
import { useEffect, useSyncExternalStore } from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";

const HIDE_AFTER_MS = 30_000;
export const MASK = "৳\u00a0••••••";

let open: ReadonlySet<string> = new Set();
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const emit = (next: ReadonlySet<string>) => {
  open = next;
  clearTimeout(timer);
  if (next.size) timer = setTimeout(hideSalaries, HIDE_AFTER_MS);
  listeners.forEach((l) => l());
};
export function hideSalaries() {
  if (open.size) emit(new Set());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => { listeners.delete(l); };
};
const EMPTY: ReadonlySet<string> = new Set();

/** "all" opens every figure; any other key (employee or entry id) opens just that one. */
export const salaryShown = (key: string) => open.has("all") || open.has(key);
export const toggleSalary = (key: string) => {
  const next = new Set(open);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  emit(next);
};
export function useSalaryShown() {
  const set = useSyncExternalStore(subscribe, () => open, () => EMPTY);
  return (key: string) => set.has("all") || set.has(key);
}

/** Hides everything again when the page changes or the window is left. */
export function useAutoHideSalaries(path: string) {
  useEffect(() => { hideSalaries(); }, [path]);
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === "hidden") hideSalaries(); };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, []);
}

/** The eye on its own, for one person or (k="all") the whole page. */
export function SalaryEye({ k, label, className }: { k: string; label?: string; className?: string }) {
  const shown = useSalaryShown()(k);
  const Icon = shown ? EyeOff : Eye;
  return (
    <button type="button" aria-pressed={shown} aria-label={shown ? "বেতন লুকান" : "বেতন দেখুন"} title={shown ? "বেতন লুকান" : "বেতন দেখুন"}
      onClick={(e) => { e.stopPropagation(); toggleSalary(k); }}
      className={cn("inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md hover:bg-accent",
        label ? "h-9 border px-3 text-sm font-medium" : "h-8 w-8 text-muted-foreground", className)}>
      <Icon className="h-4 w-4" />{label && (shown ? "বেতন লুকান" : label)}
    </button>
  );
}

/** A figure that is itself the button: tap the dots to see it, tap again to hide. */
export function Secret({ k, children, className }: { k: string; children: React.ReactNode; className?: string }) {
  const shown = useSalaryShown()(k);
  return (
    <button type="button" aria-label={shown ? "বেতন লুকান" : "বেতন দেখুন"} onClick={(e) => { e.stopPropagation(); toggleSalary(k); }}
      className={cn("inline-flex items-center gap-1 whitespace-nowrap align-baseline tabular-nums", className)}>
      {shown ? children : MASK}
      {shown ? <EyeOff className="h-3.5 w-3.5 opacity-60" /> : <Eye className="h-3.5 w-3.5 opacity-60" />}
    </button>
  );
}

type ExpenseLike = { id: string; category?: string | null; linked_source_id?: string | null };
/** Salary lines among cash expenses (advances stay visible). */
export const isSalaryExpense = (e: ExpenseLike) => /^\s*(salary|বেতন)/i.test(e.category ?? "");
export const salaryKey = (e: ExpenseLike) => e.linked_source_id ?? e.id;
