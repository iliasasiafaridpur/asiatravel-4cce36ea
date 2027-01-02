import { Secret } from "@/lib/salary-privacy";
import { useState } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { dhakaToday } from "@/lib/today";
import { SOURCE_LABEL, STATUS_CLASS, STATUS_LABEL, money, monthLabel, printHtml, tableHtml, useHrData } from "@/lib/hr";

const TYPES = ["All", "Attendance", "Leave", "Advance", "Salary"] as const;
const TYPE_BN = { All: "সব", Attendance: "হাজিরা", Leave: "ছুটি", Advance: "অ্যাডভান্স", Salary: "বেতন" };

/** History for everyone, or for one person when `employeeId` is given (profile view). */
export function HrHistory({ employeeId }: { employeeId?: string }) {
  const { employees, attendance, payments } = useHrData();
  const [type, setType] = useState<(typeof TYPES)[number]>("All");
  const [who, setWho] = useState("all");
  const [from, setFrom] = useState(dhakaToday().slice(0, 8) + "01");
  const [to, setTo] = useState(dhakaToday());

  const selected = employeeId ?? (who === "all" ? "" : who);
  const nameOf = (id: string) => employees.find((e) => e.id === id)?.name ?? "—";
  const match = (id: string, date: string) => (!selected || id === selected) && (!from || date >= from) && (!to || date <= to);

  const att = attendance.filter((a) => match(a.employee_id, a.att_date));
  const count = (s: string) => att.filter((a) => a.status === s).length;
  const pays = payments.filter((p) => match(p.employee_id, p.pay_date));
  const total = (k: string) => pays.filter((p) => p.kind === k).reduce((s, p) => s + Number(p.amount), 0);

  const rows = [
    ...(type === "All" || type === "Attendance" || type === "Leave"
      ? att.filter((a) => type !== "Leave" || a.status === "leave").map((a) => ({
          key: a.id, date: a.att_date, id: a.employee_id, type: STATUS_LABEL[a.status], cls: STATUS_CLASS[a.status],
          detail: a.marked_by_name ? `হাজিরা দিয়েছেন ${a.marked_by_name}` : "", amount: "", secret: false,
        }))
      : []),
    ...(type === "All" || type === "Advance" || type === "Salary"
      ? pays.filter((p) => type === "All" || p.kind === type.toLowerCase()).map((p) => ({
          key: p.id, date: p.pay_date, id: p.employee_id, type: p.kind === "salary" ? "বেতন" : "অ্যাডভান্স",
          cls: p.kind === "salary" ? "text-emerald-500" : "text-orange-500",
          detail: [p.salary_month ? monthLabel(p.salary_month) : "", SOURCE_LABEL[p.source], p.paid_by_name ?? "", p.note ?? ""].filter(Boolean).join(" · "),
          amount: money(p.amount), secret: p.kind === "salary",
        }))
      : []),
  ].sort((a, b) => b.date.localeCompare(a.date) || nameOf(a.id).localeCompare(nameOf(b.id)));

  const print = () => {
    printHtml(
      `${type === "All" ? "" : TYPE_BN[type] + " "}History — ${selected ? nameOf(selected) : "সব স্টাফ"} (${from || "…"} থেকে ${to || "…"})`,
      tableHtml(["তারিখ", "স্টাফ", "ধরন", "বিবরণ", "টাকা"], rows.map((r) => [r.date, nameOf(r.id), r.type, r.detail, r.amount]), [4]),
      false,
      rows.some((r) => r.secret),
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {TYPES.map((t) => (
          <Button key={t} size="sm" variant={type === t ? "default" : "outline"} onClick={() => setType(t)}>{TYPE_BN[t]}</Button>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 sm:flex sm:items-end">
        {!employeeId && (
          <div className="min-[420px]:col-span-2 sm:w-56">
            <Label className="text-xs">স্টাফ</Label>
            <Select value={who} onValueChange={setWho}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">সব স্টাফ</SelectItem>
                {employees.map((e) => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        )}
        <div className="min-w-0"><Label className="text-xs">থেকে</Label><DateInput value={from} onChange={(e) => setFrom(e.target.value)} /></div>
        <div className="min-w-0"><Label className="text-xs">পর্যন্ত</Label><DateInput value={to} onChange={(e) => setTo(e.target.value)} /></div>
        <Button variant="secondary" className="min-[420px]:col-span-2 gap-1.5" onClick={print} disabled={!rows.length}><Printer className="h-4 w-4" />রিপোর্ট দেখুন</Button>
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm rounded-md border p-2">
        <span>উপস্থিত: <b>{count("present")}</b></span>
        <span>অনুপস্থিত: <b>{count("absent")}</b></span>
        <span>ছুটি: <b>{count("leave")}</b></span>
        <span>সাপ্তাহিক ছুটি: <b>{count("weekly_off")}</b></span>
        <span>সরকারি ছুটি: <b>{count("holiday")}</b></span>
        <span>অ্যাডভান্স: <b>{money(total("advance"))}</b></span>
        <span>বেতন: <Secret k={selected || "all"} className="font-bold">{money(total("salary"))}</Secret></span>
      </div>
      <div className="rounded-md border divide-y">
        {rows.length === 0 && <p className="p-4 text-center text-sm text-muted-foreground">কোনো তথ্য নেই</p>}
        {rows.slice(0, 500).map((r) => (
          <div key={r.key} className="p-2 flex items-start justify-between gap-2 text-sm">
            <div className="min-w-0">
              <div className="font-medium break-words">{nameOf(r.id)} · <span className={r.cls}>{r.type}</span></div>
              <div className="text-xs text-muted-foreground break-words">{r.date}{r.detail && ` · ${r.detail}`}</div>
            </div>
            {r.secret ? <Secret k={r.id} className="shrink-0 font-bold">{r.amount}</Secret> : <b className="shrink-0">{r.amount}</b>}
          </div>
        ))}
        {rows.length > 500 && <p className="p-2 text-center text-xs text-muted-foreground">প্রথম ৫০০টি দেখানো হচ্ছে — তারিখ ছোট করুন, অথবা Print দিন।</p>}
      </div>
    </div>
  );
}
