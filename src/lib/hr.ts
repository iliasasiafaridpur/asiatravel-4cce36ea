import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useRole } from "@/hooks/useRole";
import { fetchAllRows } from "@/lib/fetch-all";
import { showReport, type ReportDoc } from "@/lib/hr-report";

export interface Employee {
  id: string; name: string; mobile: string | null; designation: string | null; address: string | null;
  nid: string | null; join_date: string | null; monthly_salary: number; weekly_off: number[];
  is_active: boolean; note: string | null; photo?: string | null;
}
export type AttStatus = "present" | "absent" | "leave" | "weekly_off" | "holiday";
export interface Attendance {
  id: string; employee_id: string; att_date: string; status: AttStatus; marked_by_name: string | null;
}
export interface Payment {
  id: string; employee_id: string; kind: "advance" | "salary"; pay_date: string; salary_month: string | null;
  amount: number; source: "md" | "user"; paid_by_name: string | null; base_salary: number; absent_days: number;
  absent_deduction: number; advance_deduction: number; other_deduction: number; bonus: number; note: string | null; installment?: number | null;
}

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const STATUS_LABEL: Record<AttStatus, string> = { present: "উপস্থিত", absent: "অনুপস্থিত", leave: "ছুটি", weekly_off: "সাপ্তাহিক ছুটি", holiday: "সরকারি ছুটি" };
export const STATUS_CLASS: Record<AttStatus, string> = {
  present: "text-emerald-500", absent: "text-rose-500", leave: "text-amber-500", weekly_off: "text-slate-400", holiday: "text-sky-500",
};
export const SOURCE_LABEL = { md: "MD Account", user: "User Cash" } as const;

export const money = (n: number) => "৳" + Number(n || 0).toLocaleString("en-IN");
export const weekdayOf = (date: string) => new Date(date + "T00:00:00Z").getUTCDay();
export const monthLabel = (date: string) =>
  new Date(date.slice(0, 7) + "-01T00:00:00Z").toLocaleDateString("bn-BD", { month: "long", year: "numeric", timeZone: "UTC" });
export const monthEnd = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return `${ym}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
};

/** Advance still to be recovered from future salaries. */
export const outstandingAdvance = (payments: Payment[], employeeId: string, ignoreId?: string) =>
  payments
    .filter((p) => p.employee_id === employeeId && p.id !== ignoreId)
    .reduce((s, p) => s + (p.kind === "advance" ? Number(p.amount) : -Number(p.advance_deduction)), 0);

/** MD always has access; others need the switch in User Management. */
export function useHrAccess() {
  const { user } = useCurrentUser();
  const { isMd } = useRole();
  const { data, isLoading } = useQuery({
    queryKey: ["hr-access", user?.id],
    enabled: !!user?.id,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("has_hr_access" as never);
      return !error && data === (true as never);
    },
  });
  return { allowed: isMd || data === true, loading: !isMd && isLoading };
}

export function useHrData(enabled = true) {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const query = useQuery({
    queryKey: ["hr-data"],
    enabled,
    queryFn: async () => {
      const [e, a, p] = await Promise.all([
        fetchAllRows<Employee>(() => supabase.from("hr_employees" as never).select("*").order("name").order("id")),
        fetchAllRows<Attendance>(() => supabase.from("hr_attendance" as never).select("*").order("att_date", { ascending: false }).order("id")),
        fetchAllRows<Payment>(() => supabase.from("hr_payments" as never).select("*").order("pay_date", { ascending: false }).order("id")),
      ]);
      const err = e.error || a.error || p.error;
      if (err) throw new Error(err.message);
      return { employees: e.data, attendance: a.data, payments: p.data };
    },
  });
  useEffect(() => setError(query.error ? (query.error as Error).message : null), [query.error]);
  const reload = useCallback(() => qc.invalidateQueries({ queryKey: ["hr-data"] }), [qc]);
  return {
    employees: query.data?.employees ?? [],
    attendance: query.data?.attendance ?? [],
    payments: query.data?.payments ?? [],
    loading: query.isLoading,
    error,
    reload,
  };
}

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const COMPANY = "এশিয়া ট্যুরস্ এন্ড ট্রাভেলস্";

export function reportDocument({ title, body, landscape }: ReportDoc) {
  return `<!doctype html><meta charset="utf-8"><title>${esc(title)}</title><style>
    @page{size:A4 ${landscape ? "landscape" : "portrait"};margin:10mm}
    *{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    html{background:#fff}body{font-family:'Hind Siliguri','Noto Sans Bengali',system-ui,sans-serif;margin:0;padding:36px;color:#101828}
    @media print{body{padding:0}}
    header{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;border-bottom:4px solid #0b4f8a;padding-bottom:12px;margin-bottom:18px}
    header b{font-size:24px;color:#0b4f8a}header small{display:block;color:#475467;font-size:14px}h1{font-size:18px;margin:0;text-align:right}
    h3{font-size:15px;margin:20px 0 8px;color:#0b4f8a}
    table{width:100%;border-collapse:collapse;font-size:${landscape ? 11 : 14}px}
    td,th{border-bottom:1px solid #d0d5dd;padding:${landscape ? "7px 4px" : "11px 7px"};text-align:left}
    th{background:#0b4f8a;color:#fff;font-weight:600}
    thead{display:table-header-group}tr{break-inside:avoid}
    .n{text-align:right;white-space:nowrap}
    .grid{font-size:10px}.grid td,.grid th{border:1px solid #d0d5dd;text-align:center;padding:6px 1px}.grid td:first-child{text-align:left;white-space:nowrap;padding-left:5px}
    .sum{display:flex;gap:12px;margin-bottom:18px}.sum div{flex:1;border:1px solid #d0d5dd;border-radius:8px;padding:10px 14px;font-size:13px;color:#475467}.sum b{display:block;font-size:22px;color:#101828}
    tr.total td{font-weight:700;background:#eef4fb;border-bottom:3px solid #0b4f8a}
    .sign{display:flex;justify-content:space-between;margin-top:76px;font-size:14px;text-align:center;break-inside:avoid}.sign div{border-top:1px solid #101828;padding-top:5px;min-width:150px}
  </style><body><header><div><b>${esc(COMPANY)}</b><small>ফরিদপুর</small></div><h1>${esc(title)}</h1></header>${body}</body>`;
}

/** Opens the on-screen preview; the user prints from there. */
export function printHtml(title: string, body: string, landscape = false, salary = false) {
  showReport({ salary, make: () => ({ title, body, landscape }) });
  return true;
}

export const signHtml = (names: string[]) => `<div class="sign">${names.map((n) => `<div>${esc(n)}</div>`).join("")}</div>`;
export const summaryHtml = (items: [string, string][]) =>
  `<div class="sum">${items.map(([k, v]) => `<div>${esc(k)}<b>${esc(v)}</b></div>`).join("")}</div>`;

/** CSV with BOM so Excel shows Bangla correctly. */
export function downloadCsv(name: string, rows: (string | number)[][]) {
  const cell = (v: string | number) => {
    let s = String(v ?? "");
    if (typeof v === "string" && /^[=+\-@]/.test(s)) s = "'" + s;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const url = URL.createObjectURL(new Blob(["\ufeff" + rows.map((r) => r.map(cell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Employed on that date (join date respected). */
export const worksOn = (e: Employee, date: string) => !e.join_date || e.join_date <= date;

/** Saved mark, otherwise the automatic weekly off (not for future days). */
export const dayStatus = (e: Employee, date: string, saved: AttStatus | undefined, today: string): AttStatus | undefined =>
  saved ?? (date <= today && worksOn(e, date) && e.weekly_off?.includes(weekdayOf(date)) ? "weekly_off" : undefined);

/** What a month's salary looks like: the paid record, or the projection if unpaid. */
export function salaryRow(e: Employee, month: string, attendance: Attendance[], payments: Payment[]) {
  const paid = payments.find((p) => p.employee_id === e.id && p.kind === "salary" && p.salary_month?.startsWith(month));
  if (paid) {
    return {
      paid, base: Number(paid.base_salary), absentDays: Number(paid.absent_days), absent: Number(paid.absent_deduction),
      advance: Number(paid.advance_deduction), other: Number(paid.other_deduction), bonus: Number(paid.bonus), net: Number(paid.amount),
    };
  }
  const base = Number(e.monthly_salary);
  const absentDays = attendance.filter((a) => a.employee_id === e.id && a.status === "absent" && a.att_date.startsWith(month)).length;
  const absent = Math.min(Math.round((base / 30) * absentDays), base);
  const advance = Math.max(0, Math.min(advanceSchedule(payments, e.id).due, base - absent));
  return { paid: undefined, base, absentDays, absent, advance, other: 0, bonus: 0, net: base - absent - advance };
}

/** `numeric` = column indexes to right-align; `totalLast` styles the last row. */
export const tableHtml = (head: string[], rows: unknown[][], numeric: number[] = [], totalLast = false) => {
  const cls = (i: number) => (numeric.includes(i) ? ' class="n"' : "");
  return `<table><thead><tr>${head.map((h, i) => `<th${cls(i)}>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows
    .map((r, j) => `<tr${totalLast && j === rows.length - 1 ? ' class="total"' : ""}>${r.map((c, i) => `<td${cls(i)}>${esc(c)}</td>`).join("")}</tr>`)
    .join("")}</tbody></table>`;
};

export function printPayslip(emp: Employee, p: Payment) {
  const cut = (v: number) => (Number(v) ? "− " + money(v) : "—");
  return printHtml(
    `বেতন স্লিপ — ${monthLabel(p.salary_month ?? p.pay_date)}`,
    tableHtml(["স্টাফ", "পদবি", "দেওয়ার তারিখ"], [[emp.name, emp.designation ?? "—", p.pay_date]]) + "<h3>হিসাব</h3>" +
    tableHtml(["বিবরণ", "টাকা"], [
      ["মাসিক বেতন", money(p.base_salary)],
      [`অনুপস্থিতি কাটা (${p.absent_days} দিন)`, cut(p.absent_deduction)],
      ["অ্যাডভান্স কাটা", cut(p.advance_deduction)],
      ["অন্য কাটা", cut(p.other_deduction)],
      ["বোনাস", Number(p.bonus) ? "+ " + money(p.bonus) : "—"],
      ["হাতে দেওয়া হলো", money(p.amount)],
    ], [1], true) + (p.note ? `<p>মন্তব্য: ${esc(p.note)}</p>` : "") + signHtml(["স্টাফ", "অনুমোদনকারী"]),
    false,
    true,
  );
}

export function printAdvanceReceipt(emp: Employee, p: Payment, payments: Payment[]) {
  return printHtml(
    "অ্যাডভান্স রসিদ",
    tableHtml(["বিবরণ", "তথ্য"], [
      ["স্টাফ", emp.name], ["পদবি", emp.designation ?? "—"], ["তারিখ", p.pay_date],
      ["অ্যাডভান্সের পরিমাণ", money(p.amount)],
      ["মাসিক কিস্তি", p.installment ? money(p.installment) : "পরের বেতনে একবারে"],
      ["টাকা দেওয়া হলো", SOURCE_LABEL[p.source]], ["দিয়েছেন", p.paid_by_name ?? "—"],
      ["বর্তমান মোট বাকি", money(outstandingAdvance(payments, emp.id))],
      ["মন্তব্য", p.note ?? "—"],
    ]) + signHtml(["গ্রহীতা (স্টাফ)", "প্রদানকারী", "অনুমোদনকারী"]),
  );
}

/** What is left of each advance, and what the next salary should recover. */
export function advanceSchedule(payments: Payment[], employeeId: string, ignoreId?: string) {
  const events = payments
    .filter((p) => p.employee_id === employeeId && p.id !== ignoreId)
    .sort((a, b) => a.pay_date.localeCompare(b.pay_date) || a.kind.localeCompare(b.kind));
  const items: { p: Payment; left: number }[] = [];
  let carry = 0;
  const step = (i: { p: Payment; left: number }) => (i.p.installment ? Math.min(Number(i.p.installment), i.left) : i.left);
  for (const p of events) {
    if (p.kind === "advance") {
      const used = Math.min(carry, Number(p.amount));
      carry -= used;
      items.push({ p, left: Number(p.amount) - used });
      continue;
    }
    // First each advance's own instalment, then anything extra oldest-first.
    let cut = Number(p.advance_deduction);
    for (const pick of [step, (i: { left: number }) => i.left]) {
      for (const i of items) {
        const x = Math.min(cut, pick(i as { p: Payment; left: number }));
        i.left -= x;
        cut -= x;
      }
    }
    carry += cut;
  }
  const open = items.filter((i) => i.left > 0);
  return { open, due: open.reduce((s, i) => s + step(i), 0) };
}
