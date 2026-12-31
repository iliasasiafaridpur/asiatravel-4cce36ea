import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useRole } from "@/hooks/useRole";
import { fetchAllRows } from "@/lib/fetch-all";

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
  absent_deduction: number; advance_deduction: number; other_deduction: number; bonus: number; note: string | null;
}

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const STATUS_LABEL: Record<AttStatus, string> = { present: "Present", absent: "Absent", leave: "Leave", weekly_off: "Weekly Off", holiday: "Holiday" };
export const STATUS_CLASS: Record<AttStatus, string> = {
  present: "text-emerald-500", absent: "text-rose-500", leave: "text-amber-500", weekly_off: "text-slate-400", holiday: "text-sky-500",
};
export const SOURCE_LABEL = { md: "MD Account", user: "User Cash" } as const;

export const money = (n: number) => "৳" + Number(n || 0).toLocaleString("en-IN");
export const weekdayOf = (date: string) => new Date(date + "T00:00:00Z").getUTCDay();
export const monthLabel = (date: string) =>
  new Date(date.slice(0, 7) + "-01T00:00:00Z").toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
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

export function printHtml(title: string, body: string, landscape = false) {
  const w = window.open("", "_blank");
  if (!w) return false;
  w.document.write(`<!doctype html><meta charset="utf-8"><title>${esc(title)}</title><style>
    @page{size:A4 ${landscape ? "landscape" : "portrait"};margin:10mm}
    *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
    body{font-family:'Hind Siliguri','Noto Sans Bengali',system-ui,sans-serif;margin:16px;color:#101828}
    header{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;border-bottom:4px solid #0b4f8a;padding-bottom:10px;margin-bottom:16px}
    header b{font-size:22px;color:#0b4f8a}header small{display:block;color:#475467;font-size:13px}h1{font-size:16px;margin:0;text-align:right}
    table{width:100%;border-collapse:collapse;font-size:${landscape ? 10 : 13}px}
    td,th{border-bottom:1px solid #d0d5dd;padding:${landscape ? "5px 2px" : "9px 7px"};text-align:left}
    th{background:#0b4f8a;color:#fff}
    .grid td,.grid th{border:1px solid #d0d5dd;text-align:center}.grid th{color:#fff}.grid td:first-child{text-align:left;white-space:nowrap}
    .sum{display:flex;gap:10px;margin-bottom:14px}.sum div{flex:1;border:1px solid #d0d5dd;border-radius:8px;padding:8px 10px;font-size:12px;color:#475467}.sum b{display:block;font-size:19px;color:#101828}
    tr.total td{font-weight:700;background:#eef4fb;border-bottom:3px solid #0b4f8a}
    .sign{display:flex;justify-content:space-between;margin-top:70px;font-size:13px;text-align:center}.sign div{border-top:1px solid #101828;padding-top:4px;min-width:150px}
  </style><header><div><b>${esc(COMPANY)}</b><small>ফরিদপুর</small></div><h1>${esc(title)}</h1></header>${body}`);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 400);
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
  const advance = Math.max(0, Math.min(outstandingAdvance(payments, e.id), base - absent));
  return { paid: undefined, base, absentDays, absent, advance, other: 0, bonus: 0, net: base - absent - advance };
}

export const tableHtml = (head: string[], rows: unknown[][]) =>
  `<table><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr>${rows
    .map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`)
    .join("")}</table>`;

export function printPayslip(emp: Employee, p: Payment) {
  return printHtml(
    `Payslip — ${monthLabel(p.salary_month ?? p.pay_date)}`,
    tableHtml(["Item", "Details"], [
      ["Employee", emp.name], ["Designation", emp.designation ?? "—"], ["Pay date", p.pay_date],
      ["Monthly salary", money(p.base_salary)],
      [`Absent deduction (${p.absent_days} day)`, "− " + money(p.absent_deduction)],
      ["Advance deduction", "− " + money(p.advance_deduction)],
      ["Other deduction", "− " + money(p.other_deduction)],
      ["Bonus", "+ " + money(p.bonus)],
      ["Net paid", money(p.amount)],
      ["Paid from", SOURCE_LABEL[p.source]], ["Note", p.note ?? ""],
    ]) + signHtml(["Employee", "Authorised"]),
  );
}
