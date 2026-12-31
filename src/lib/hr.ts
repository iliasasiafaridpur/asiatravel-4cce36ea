import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useRole } from "@/hooks/useRole";
import { fetchAllRows } from "@/lib/fetch-all";

export interface Employee {
  id: string; name: string; mobile: string | null; designation: string | null; address: string | null;
  nid: string | null; join_date: string | null; monthly_salary: number; weekly_off: number[];
  is_active: boolean; note: string | null;
}
export type AttStatus = "present" | "absent" | "leave" | "weekly_off";
export interface Attendance {
  id: string; employee_id: string; att_date: string; status: AttStatus; marked_by_name: string | null;
}
export interface Payment {
  id: string; employee_id: string; kind: "advance" | "salary"; pay_date: string; salary_month: string | null;
  amount: number; source: "md" | "user"; paid_by_name: string | null; base_salary: number; absent_days: number;
  absent_deduction: number; advance_deduction: number; other_deduction: number; bonus: number; note: string | null;
}

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const STATUS_LABEL: Record<AttStatus, string> = { present: "Present", absent: "Absent", leave: "Leave", weekly_off: "Weekly Off" };
export const STATUS_CLASS: Record<AttStatus, string> = {
  present: "text-emerald-500", absent: "text-rose-500", leave: "text-amber-500", weekly_off: "text-sky-500",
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

export function printHtml(title: string, body: string) {
  const w = window.open("", "_blank");
  if (!w) return false;
  w.document.write(`<!doctype html><meta charset="utf-8"><title>${esc(title)}</title><style>
    body{font-family:system-ui,'Noto Sans Bengali',sans-serif;margin:24px;color:#111}
    h1{font-size:18px;margin:0}h2{font-size:14px;margin:4px 0 16px}
    table{width:100%;border-collapse:collapse;font-size:13px}td,th{border:1px solid #999;padding:6px 8px;text-align:left}
    .sign{display:flex;justify-content:space-between;margin-top:64px;font-size:12px}.sign div{border-top:1px solid #333;padding:4px 24px}
  </style><h1>Asia Tours & Travels</h1><h2>${esc(title)}</h2>${body}`);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 300);
  return true;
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
    ]) + `<div class="sign"><div>Employee</div><div>Authorised</div></div>`,
  );
}
