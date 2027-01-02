import { useState } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { HrAvatar } from "@/components/hr/HrAvatar";
import { HrHistory } from "@/components/hr/HrHistory";
import { Secret } from "@/lib/salary-privacy";
import { payslip } from "@/components/hr/HrSalary";
import { dhakaToday } from "@/lib/today";
import { cn } from "@/lib/utils";
import {
  SOURCE_LABEL, STATUS_LABEL, WEEKDAYS, dayStatus, money, monthEnd, monthLabel, outstandingAdvance, printHtml, signHtml,
  summaryHtml, tableHtml, weekdayOf, type AttStatus, type Employee, type useHrData,
} from "@/lib/hr";

type Data = ReturnType<typeof useHrData>;
const CELL: Record<AttStatus, string> = {
  present: "bg-emerald-500/20 text-emerald-600 dark:text-emerald-300", absent: "bg-rose-400 text-slate-900",
  leave: "bg-amber-400 text-slate-900", weekly_off: "bg-muted text-muted-foreground", holiday: "bg-sky-500/30 text-sky-600 dark:text-sky-300",
};

const LETTER: Record<AttStatus, string> = { present: "P", absent: "A", leave: "L", weekly_off: "O", holiday: "H" };

/** Advance given and recovered, oldest first, with the running balance. */
export function advanceLedger(data: Data, id: string) {
  let balance = 0;
  return data.payments
    .filter((p) => p.employee_id === id && (p.kind === "advance" || Number(p.advance_deduction) > 0))
    .sort((a, b) => a.pay_date.localeCompare(b.pay_date) || a.kind.localeCompare(b.kind))
    .map((p) => {
      const taken = p.kind === "advance" ? Number(p.amount) : 0;
      const cut = p.kind === "salary" ? Number(p.advance_deduction) : 0;
      balance += taken - cut;
      const text = p.kind === "advance" ? `অ্যাডভান্স (${SOURCE_LABEL[p.source]})` : `বেতন থেকে (${monthLabel(p.salary_month ?? p.pay_date)})`;
      return { id: p.id, date: p.pay_date, text, taken, cut, balance };
    });
}

export function HrProfile({ data, emp }: { data: Data; emp: Employee }) {
  const today = dhakaToday();
  const [month, setMonth] = useState(today.slice(0, 7));
  const days = Array.from({ length: Number(monthEnd(month).slice(8)) }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
  const marks = new Map(data.attendance.filter((a) => a.employee_id === emp.id && a.att_date.startsWith(month)).map((a) => [a.att_date, a.status]));
  const cells = days.map((d) => ({ d, s: dayStatus(emp, d, marks.get(d), today) }));
  const n = (s: AttStatus) => cells.filter((c) => c.s === s).length;
  const blanks = (weekdayOf(days[0]) + 1) % 7; // week starts on Saturday
  const ledger = advanceLedger(data, emp.id);
  const salaries = data.payments.filter((p) => p.employee_id === emp.id && p.kind === "salary");
  const due = outstandingAdvance(data.payments, emp.id);
  const info = [emp.designation, emp.mobile, emp.address, emp.nid && `NID ${emp.nid}`].filter(Boolean).join(" · ");

  const print = () => {
    printHtml(
      `স্টাফ রিপোর্ট — ${monthLabel(month)}`,
      `<div style="display:flex;gap:14px;align-items:center;margin-bottom:14px">${emp.photo?.startsWith("data:image/") ? `<img src="${emp.photo.replace(/"/g, "")}" style="width:84px;height:84px;border-radius:8px">` : ""}${tableHtml(["নাম", "পদবি", "মোবাইল"], [[emp.name, emp.designation ?? "—", emp.mobile ?? "—"]])}</div>` +
        summaryHtml([["মাসিক বেতন", money(emp.monthly_salary)], ["উপস্থিত / অনুপস্থিত / ছুটি", `${n("present")} / ${n("absent")} / ${n("leave")}`], ["বাকি অ্যাডভান্স", money(due)]]) +
        "<h3>অ্যাডভান্সের খাতা</h3>" +
        tableHtml(["তারিখ", "বিবরণ", "নিয়েছেন", "কাটা হলো", "বাকি"], ledger.map((l) => [l.date, l.text, l.taken ? money(l.taken) : "—", l.cut ? money(l.cut) : "—", money(l.balance)])) +
        "<h3>বেতনের হিসাব</h3>" +
        tableHtml(["মাস", "দেওয়ার তারিখ", "বেতন", "নিট"], salaries.map((p) => [monthLabel(p.salary_month ?? p.pay_date), p.pay_date, money(p.base_salary), money(p.amount)])) +
        signHtml(["স্টাফ", "ম্যানেজার", "এমডি"]),
      false,
      true,
    );
  };

  return (
    <div className="space-y-3 min-w-0">
      <div className="flex flex-wrap items-center gap-4 pr-8">
        <HrAvatar emp={emp} className="h-24 w-24 text-3xl" />
        <div className="min-w-0 flex-1 basis-48">
          <div className="text-xl font-bold break-words">{emp.name}</div>
          <div className="text-sm break-words">{info || "—"}</div>
          <div className="text-xs text-muted-foreground">
            {emp.join_date && `যোগদান: ${emp.join_date} · `}সাপ্তাহিক ছুটি: {emp.weekly_off?.map((d) => WEEKDAYS[d]).join(", ") || "—"}
          </div>
        </div>
        <div className="flex gap-6">
          <div><div className="text-xs text-muted-foreground">মাসিক বেতন</div><Secret k={emp.id} className="text-lg font-bold">{money(emp.monthly_salary)}</Secret></div>
          <div><div className="text-xs text-muted-foreground">বাকি অ্যাডভান্স</div><b className="text-lg">{money(due)}</b></div>
        </div>
      </div>
      <Button size="sm" className="gap-1.5" onClick={print}><Printer className="h-4 w-4" />রিপোর্ট দেখুন</Button>
      <Tabs defaultValue="att">
        <TabsList className="grid w-full grid-cols-4">
          <TabsTrigger value="att">Attendance</TabsTrigger>
          <TabsTrigger value="adv">Advance</TabsTrigger>
          <TabsTrigger value="sal">Salary</TabsTrigger>
          <TabsTrigger value="his">History</TabsTrigger>
        </TabsList>
        <TabsContent value="att" className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="w-44"><Input type="month" aria-label="মাস" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} /></div>
            <div className="text-sm">উপস্থিত {n("present")} · অনুপস্থিত {n("absent")} · ছুটি {n("leave")}</div>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-sm">
            {["শনি", "রবি", "সোম", "মঙ্গল", "বুধ", "বৃহ", "শুক্র"].map((d) => <div key={d} className="text-xs text-muted-foreground">{d}</div>)}
            {Array.from({ length: blanks }, (_, i) => <div key={`b${i}`} />)}
            {cells.map((c) => (
              <div key={c.d} title={c.s ? STATUS_LABEL[c.s] : ""} className={cn("h-10 rounded-md flex flex-col items-center justify-center font-semibold leading-none", c.s ? CELL[c.s] : "border border-dashed")}>
                {Number(c.d.slice(8))}
                {c.s && c.s !== "present" && <span className="text-[9px]">{LETTER[c.s]}</span>}
              </div>
            ))}
          </div>
        </TabsContent>
        <TabsContent value="adv">
          <div className="rounded-md border divide-y">
            {ledger.length === 0 && <p className="p-4 text-center text-sm text-muted-foreground">কোনো অ্যাডভান্স নেই</p>}
            {ledger.map((l) => (
              <div key={l.id} className="flex items-center justify-between gap-2 p-2 text-sm">
                <div className="min-w-0"><div className="break-words">{l.text}</div><div className="text-xs text-muted-foreground">{l.date}</div></div>
                <div className="shrink-0 text-right">
                  <b className={l.taken ? "text-orange-500" : "text-emerald-500"}>{l.taken ? `+ ${money(l.taken)}` : `− ${money(l.cut)}`}</b>
                  <div className="text-xs text-muted-foreground">বাকি {money(l.balance)}</div>
                </div>
              </div>
            ))}
          </div>
        </TabsContent>
        <TabsContent value="sal">
          <div className="rounded-md border divide-y">
            {salaries.length === 0 && <p className="p-4 text-center text-sm text-muted-foreground">এখনো বেতন দেওয়া হয়নি</p>}
            {salaries.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-2 p-2 text-sm">
                <div><div>{monthLabel(p.salary_month ?? p.pay_date)}</div><div className="text-xs text-muted-foreground">{p.pay_date} · {SOURCE_LABEL[p.source]}</div></div>
                <div className="flex items-center gap-2"><Secret k={emp.id} className="font-bold">{money(p.amount)}</Secret>
                  <Button size="sm" variant="outline" className="gap-1" onClick={() => payslip(emp, p)}><Printer className="h-3.5 w-3.5" />স্লিপ</Button>
                </div>
              </div>
            ))}
          </div>
        </TabsContent>
        <TabsContent value="his"><HrHistory employeeId={emp.id} /></TabsContent>
      </Tabs>
    </div>
  );
}
