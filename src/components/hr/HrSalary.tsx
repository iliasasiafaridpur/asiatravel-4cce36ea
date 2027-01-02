import { useState } from "react";
import { toast } from "sonner";
import { Download, Pencil, Printer } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConfirmDeleteButton } from "@/components/ConfirmDeleteButton";
import { HrAvatar } from "@/components/hr/HrAvatar";
import { dhakaToday } from "@/lib/today";
import { showReport } from "@/lib/hr-report";
import { MASK, SalaryEye, Secret, useSalaryShown } from "@/lib/salary-privacy";
import { cn } from "@/lib/utils";
import {
  downloadCsv, money, monthEnd, monthLabel, printPayslip, salaryRow, signHtml, summaryHtml, tableHtml, worksOn,
  type Employee, type Payment, type useHrData,
} from "@/lib/hr";

type Data = ReturnType<typeof useHrData>;
export type PayState = { kind: "advance" | "salary"; employeeId?: string; month?: string; editing?: Payment } | null;

export function PaymentActions({ data, p, setPay }: { data: Data; p: Payment; setPay: (s: PayState) => void }) {
  const remove = async () => {
    const { error } = await supabase.rpc("hr_delete_payment" as never, { _id: p.id } as never);
    if (error) { toast.error(error.message); return; }
    toast.success("মুছে ফেলা হয়েছে");
    await data.reload();
  };
  return (
    <div className="flex items-center gap-1">
      <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="বদলান"
        onClick={() => setPay({ kind: p.kind, employeeId: p.employee_id, editing: p })}><Pencil className="h-3.5 w-3.5" /></Button>
      <ConfirmDeleteButton allowOwner onConfirm={remove} />
    </div>
  );
}

export const payslip = (e: Employee, p: Payment) => {
  printPayslip(e, p);
};

export function monthSalary(data: Data, month: string) {
  const rows = data.employees
    .map((emp) => ({ emp, ...salaryRow(emp, month, data.attendance, data.payments) }))
    .filter((r) => r.paid || (r.emp.is_active && worksOn(r.emp, monthEnd(month))));
  const sum = (k: "base" | "absent" | "advance" | "other" | "bonus" | "net") => rows.reduce((s, r) => s + r[k], 0);
  const paid = rows.filter((r) => r.paid);
  const paidTotal = paid.reduce((s, r) => s + r.net, 0);
  return { rows, sum, paidCount: paid.length, paidTotal, dueTotal: sum("net") - paidTotal };
}

const HEAD = ["নাম", "বেতন", "অনুপস্থিতি কাটা", "অ্যাডভান্স কাটা", "অন্য কাটা", "বোনাস", "নিট"];
const dash = (v: number) => (v ? money(v) : "—");
const SHORT = ["জানু", "ফেব্রু", "মার্চ", "এপ্রি", "মে", "জুন", "জুলা", "আগ", "সেপ্টে", "অক্টো", "নভে", "ডিসে"];

function salaryDoc(data: Data, month: string) {
  const s = monthSalary(data, month);
  const cuts = s.sum("absent") + s.sum("advance") + s.sum("other");
  const body =
    summaryHtml([["মোট দিতে হবে", money(s.sum("net"))], ["পরিশোধিত", money(s.paidTotal)], ["বাকি", money(s.dueTotal)]]) +
    tableHtml(["ক্রমিক", "নাম", "বেতন", "মোট কাটা", "বোনাস", "হাতে পাবে", "অবস্থা", "স্বাক্ষর        "], [
      ...s.rows.map((r, i) => [i + 1, r.emp.name, money(r.base), dash(r.absent + r.advance + r.other), dash(r.bonus), money(r.net), r.paid ? "পরিশোধিত" : "বাকি", ""]),
      ["", "মোট", money(s.sum("base")), dash(cuts), dash(s.sum("bonus")), money(s.sum("net")), "", ""],
    ], [2, 3, 4, 5], true) +
    signHtml(["প্রস্তুতকারী", "ম্যানেজার", "এমডি"]);
  return { title: `বেতনের রিপোর্ট — ${monthLabel(month)}`, body };
}
export const printSalaryReport = (data: Data, month: string) =>
  showReport({ salary: true, period: { type: "month", value: month }, make: (m) => salaryDoc(data, m) });

export function yearSalary(data: Data, year: string) {
  const now = dhakaToday();
  const count = year === now.slice(0, 4) ? Number(now.slice(5, 7)) : 12; // no empty future months
  const months = Array.from({ length: count }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
  const rows = data.employees.map((emp) => {
    const mine = data.payments.filter((p) => p.employee_id === emp.id);
    const cells = months.map((m) => mine.filter((p) => p.kind === "salary" && p.salary_month?.startsWith(m)).reduce((s, p) => s + Number(p.amount), 0));
    const total = mine.filter((p) => p.kind === "salary" && p.salary_month?.startsWith(year)).reduce((s, p) => s + Number(p.amount), 0);
    const advance = mine.filter((p) => p.kind === "advance" && p.pay_date.startsWith(year)).reduce((s, p) => s + Number(p.amount), 0);
    return { emp, cells, total, advance };
  }).filter((r) => r.emp.is_active || r.total || r.advance);
  return { months, rows };
}

function yearDoc(data: Data, year: string) {
  const y = yearSalary(data, year);
  const total = (i: number) => y.rows.reduce((s, r) => s + r.cells[i], 0);
  const n = (v: number) => (v ? v.toLocaleString("en-IN") : "—");
  const head = ["নাম", ...y.months.map((_, i) => SHORT[i]), "মোট বেতন", "অ্যাডভান্স"];
  const body = tableHtml(head, [
    ...y.rows.map((r) => [r.emp.name, ...r.cells.map(n), n(r.total), n(r.advance)]),
    ["মোট", ...y.months.map((_, i) => n(total(i))), n(y.rows.reduce((s, r) => s + r.total, 0)), n(y.rows.reduce((s, r) => s + r.advance, 0))],
  ], head.map((_, i) => i).slice(1), true) + signHtml(["প্রস্তুতকারী", "ম্যানেজার", "এমডি"]);
  return { title: `বার্ষিক বেতন রিপোর্ট — ${year}`, body, landscape: true };
}
export const printYearReport = (data: Data, year: string) =>
  showReport({ salary: true, period: { type: "year", value: year }, make: (y) => yearDoc(data, y) });

export function SalarySheet({ data, setPay, openProfile }: { data: Data; setPay: (s: PayState) => void; openProfile: (id: string) => void }) {
  const [view, setView] = useState<"month" | "year">("month");
  const [month, setMonth] = useState(dhakaToday().slice(0, 7));
  const [year, setYear] = useState(dhakaToday().slice(0, 4));
  const s = monthSalary(data, month);
  const y = yearSalary(data, year);
  const shown = useSalaryShown();
  const pay = (id: string, v: number) => (shown(id) ? money(v) : MASK);
  const optional = (id: string, v: number) => (v ? pay(id, v) : "—");
  const plain = (id: string, v: number) => (!v ? "—" : shown(id) ? v.toLocaleString("en-IN") : "••••");

  const excel = () =>
    view === "month"
      ? downloadCsv(`salary-${month}`, [
          [...HEAD, "Status"],
          ...s.rows.map((r) => [r.emp.name, r.base, r.absent, r.advance, r.other, r.bonus, r.net, r.paid ? "Paid" : "Due"]),
        ])
      : downloadCsv(`salary-${year}`, [["Name", ...y.months.map((_, i) => SHORT[i]), "Total", "Advance"], ...y.rows.map((r) => [r.emp.name, ...r.cells, r.total, r.advance])]);

  const action = (r: (typeof s.rows)[number]) =>
    r.paid ? (
      <div className="flex items-center justify-end gap-1">
        <Button size="sm" variant="outline" className="gap-1 border-emerald-500/50 text-emerald-500" onClick={() => payslip(r.emp, r.paid!)}>
          <Printer className="h-3.5 w-3.5" />স্লিপ
        </Button>
        <PaymentActions data={data} p={r.paid} setPay={setPay} />
      </div>
    ) : (
      <Button size="sm" className="min-w-24" onClick={() => setPay({ kind: "salary", employeeId: r.emp.id, month })}>বেতন দিন</Button>
    );
  const cut = (v: number) => (v ? money(v) : "—");

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-md border p-0.5">
          {(["month", "year"] as const).map((v) => (
            <Button key={v} size="sm" variant={view === v ? "default" : "ghost"} onClick={() => setView(v)}>{v === "month" ? "মাস" : "সারা বছর"}</Button>
          ))}
        </div>
        {view === "month"
          ? <div className="w-44"><Input type="month" aria-label="মাস" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} /></div>
          : <div className="w-28"><Input type="number" aria-label="বছর" value={year} onChange={(e) => setYear(e.target.value)} /></div>}
        <Button variant="outline" className="gap-1.5" onClick={excel}><Download className="h-4 w-4" />Excel</Button>
        <Button variant="outline" className="gap-1.5" onClick={() => (view === "month" ? printSalaryReport(data, month) : printYearReport(data, year))}>
          <Printer className="h-4 w-4" />রিপোর্ট দেখুন
        </Button>
        <SalaryEye k="all" label="সব বেতন দেখুন" className="sm:ml-auto" />
      </div>

      {view === "month" ? (
        <>
          <div className="grid gap-2 sm:grid-cols-3">
            {([["মোট দিতে হবে", s.sum("net"), ""], [`দেওয়া হয়েছে (${s.paidCount} জন)`, s.paidTotal, "text-emerald-500"], [`বাকি (${s.rows.length - s.paidCount} জন)`, s.dueTotal, "text-amber-500"]] as const).map(([k, v, c]) => (
              <div key={k} className="rounded-xl border bg-card p-3"><div className="text-xs text-muted-foreground">{k}</div><div className={cn("text-2xl font-bold", c)}>{pay("all", v)}</div></div>
            ))}
          </div>
          {s.rows.length === 0 && <p className="rounded-xl border p-6 text-center text-sm text-muted-foreground">কোনো স্টাফ নেই</p>}
          {/* phones: cards */}
          <div className="space-y-2 lg:hidden">
            {s.rows.map((r) => (
              <div key={r.emp.id} className="rounded-xl border bg-card p-3 space-y-2">
                <div className="flex w-full items-center gap-3">
                  <button type="button" className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => openProfile(r.emp.id)}>
                    <HrAvatar emp={r.emp} />
                    <div className="min-w-0 flex-1"><div className="font-semibold break-words">{r.emp.name}</div><div className="text-xs text-muted-foreground">বেতন {pay(r.emp.id, r.base)}</div></div>
                  </button>
                  <div className="text-right"><div className="text-[11px] text-muted-foreground">হাতে পাবে</div><b className="text-lg whitespace-nowrap">{pay(r.emp.id, r.net)}</b></div>
                  <SalaryEye k={r.emp.id} />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>Absent {optional(r.emp.id, r.absent)} · অ্যাডভান্স {cut(r.advance)}{r.other ? ` · অন্য ${pay(r.emp.id, r.other)}` : ""} · বোনাস {optional(r.emp.id, r.bonus)}</span>
                  <div className="ml-auto">{action(r)}</div>
                </div>
              </div>
            ))}
          </div>
          {/* computers: sheet */}
          {s.rows.length > 0 && (
            <div className="hidden lg:block overflow-x-auto rounded-xl border bg-card">
              <table className="w-full text-sm text-right">
                <thead><tr className="border-b text-muted-foreground">{HEAD.map((h, i) => <th key={h} className={cn("p-3 font-medium", !i && "text-left")}>{h}</th>)}<th className="p-3 font-medium">অবস্থা</th></tr></thead>
                <tbody>
                  {s.rows.map((r) => (
                    <tr key={r.emp.id} className="border-b">
                      <td className="p-2 text-left">
                        <button type="button" className="flex items-center gap-2 text-left font-semibold" onClick={() => openProfile(r.emp.id)}><HrAvatar emp={r.emp} className="h-9 w-9" />{r.emp.name}</button>
                      </td>
                      <td className="p-2 whitespace-nowrap">{pay(r.emp.id, r.base)}<SalaryEye k={r.emp.id} className="ml-1 align-middle" /></td>
                      <td className="p-2 text-rose-400">{optional(r.emp.id, r.absent)}</td>
                      <td className="p-2 text-rose-400">{cut(r.advance)}</td>
                      <td className="p-2 text-rose-400">{optional(r.emp.id, r.other)}</td>
                      <td className="p-2 text-emerald-500">{optional(r.emp.id, r.bonus)}</td>
                      <td className="p-2 text-base font-bold whitespace-nowrap">{pay(r.emp.id, r.net)}</td>
                      <td className="p-2">{action(r)}</td>
                    </tr>
                  ))}
                  <tr className="font-bold">
                    <td className="p-3 text-left">মোট</td>
                    {(["base", "absent", "advance", "other", "bonus", "net"] as const).map((k) => <td key={k} className="p-2">{k === "advance" ? money(s.sum(k)) : pay("all", s.sum(k))}</td>)}
                    <td />
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-xs text-right">
            <thead><tr className="border-b text-muted-foreground"><th className="sticky left-0 bg-card p-2 text-left">নাম</th>{y.months.map((m, i) => <th key={m} className="p-2">{SHORT[i]}</th>)}<th className="p-2">মোট বেতন</th><th className="p-2">অ্যাডভান্স</th></tr></thead>
            <tbody>
              {y.rows.map((r) => (
                <tr key={r.emp.id} className="border-b">
                  <td className="sticky left-0 bg-card p-2 text-left font-semibold">{r.emp.name}<SalaryEye k={r.emp.id} className="ml-1 align-middle" /></td>
                  {r.cells.map((v, i) => <td key={i} className="p-2">{plain(r.emp.id, v)}</td>)}
                  <td className="p-2 font-bold whitespace-nowrap">{pay(r.emp.id, r.total)}</td><td className="p-2">{money(r.advance)}</td>
                </tr>
              ))}
              <tr className="font-bold">
                <td className="sticky left-0 bg-card p-2 text-left">মোট</td>
                {y.months.map((m, i) => <td key={m} className="p-2">{plain("all", y.rows.reduce((a, r) => a + r.cells[i], 0))}</td>)}
                <td className="p-2">{pay("all", y.rows.reduce((a, r) => a + r.total, 0))}</td><td className="p-2">{money(y.rows.reduce((a, r) => a + r.advance, 0))}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
