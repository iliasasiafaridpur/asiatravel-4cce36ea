import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DateInput } from "@/components/ui/date-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { dhakaToday } from "@/lib/today";
import { cn } from "@/lib/utils";
import { MASK, SalaryEye, useSalaryShown } from "@/lib/salary-privacy";
import { HrAvatar } from "@/components/hr/HrAvatar";
import { SOURCE_LABEL, advanceSchedule, money, outstandingAdvance, useHrData, type Payment } from "@/lib/hr";

interface Props {
  kind: "advance" | "salary";
  employeeId?: string;
  month?: string; // YYYY-MM
  date?: string;
  editing?: Payment;
  onDone: () => void;
}

export function HrPayForm(props: Props) {
  const { employees, attendance, payments, loading, error, reload } = useHrData();
  const { kind, editing } = props;
  const [employeeId, setEmployeeId] = useState(editing?.employee_id ?? props.employeeId ?? "");
  const [date, setDate] = useState(editing?.pay_date ?? props.date ?? dhakaToday());
  const [month, setMonth] = useState((editing?.salary_month ?? props.month ?? dhakaToday()).slice(0, 7));
  const [source, setSource] = useState<"md" | "user" | "">(editing?.source ?? "");
  const [amount, setAmount] = useState(editing && kind === "advance" ? String(editing.amount) : "");
  const [note, setNote] = useState(editing?.note ?? "");
  const [installment, setInstallment] = useState(editing?.installment ? String(editing.installment) : "");
  // null = follow the automatic figure; a string = typed by hand.
  const [absentDed, setAbsentDed] = useState<string | null>(editing ? String(editing.absent_deduction) : null);
  const [advanceDed, setAdvanceDed] = useState<string | null>(editing ? String(editing.advance_deduction) : null);
  const [otherDed, setOtherDed] = useState(editing?.other_deduction ? String(editing.other_deduction) : "");
  const [bonus, setBonus] = useState(editing?.bonus ? String(editing.bonus) : "");
  const [saving, setSaving] = useState(false);
  const shown = useSalaryShown();

  if (loading) return <p className="text-sm text-muted-foreground py-4">Loading…</p>;
  if (error) return <p className="text-sm text-rose-500 py-4">{error}</p>;

  const emp = employees.find((e) => e.id === employeeId);
  const base = editing && kind === "salary" ? Number(editing.base_salary) : Number(emp?.monthly_salary ?? 0);
  const absentDays = attendance.filter((a) => a.employee_id === employeeId && a.status === "absent" && a.att_date.startsWith(month)).length;
  const autoAbsent = Math.min(Math.round((base / 30) * absentDays), base);
  const outstanding = employeeId ? outstandingAdvance(payments, employeeId, editing?.id) : 0;
  const absentValue = absentDed ?? String(autoAbsent);
  const advanceValue = advanceDed ?? String(Math.max(0, Math.min(advanceSchedule(payments, employeeId, editing?.id).due, base - Number(absentValue || 0))));
  const newDue = outstanding + Number(amount || 0);
  const inst = Number(installment || 0);
  const net = base - Number(absentValue || 0) - Number(advanceValue || 0) - Number(otherDed || 0) + Number(bonus || 0);
  const alreadyPaid = kind === "salary" && payments.some(
    (p) => p.kind === "salary" && p.employee_id === employeeId && p.salary_month?.startsWith(month) && p.id !== editing?.id,
  );

  const save = async () => {
    if (saving) return;
    if (!emp) return toast.error("স্টাফ বাছুন");
    if (!source) return toast.error("টাকা কোথা থেকে যাচ্ছে বাছুন");
    if (!date) return toast.error("তারিখ দিন");
    if (kind === "advance" && !(Number(amount) > 0)) return toast.error("সঠিক টাকার পরিমাণ দিন");
    if (kind === "salary" && net < 0) return toast.error("কাটার পরিমাণ বেতনের চেয়ে বেশি");
    setSaving(true);
    const { error } = kind === "advance" && inst > 0
      ? await supabase.rpc("hr_pay_advance" as never, {
          _employee_id: emp.id, _pay_date: date, _source: source, _amount: Number(amount),
          _installment: inst, _note: note || null, _replace_id: editing?.id ?? null,
        } as never)
      : await supabase.rpc("hr_pay" as never, {
      _employee_id: emp.id, _kind: kind, _pay_date: date, _source: source,
      _amount: Number(amount || 0),
      _salary_month: kind === "salary" ? `${month}-01` : null,
      _absent_days: absentDays,
      _absent_deduction: Number(absentValue || 0),
      _advance_deduction: Number(advanceValue || 0),
      _other_deduction: Number(otherDed || 0),
      _bonus: Number(bonus || 0),
      _note: note || null,
      _replace_id: editing?.id ?? null,
    } as never);
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success("✓ সেভ হয়েছে");
    await reload();
    props.onDone();
  };

  const open = !!emp && shown(emp.id);
  const pay = (v: number) => (open ? money(v) : MASK);
  const num = (label: string, value: string, set: (v: string) => void, secret = false) => (
    <div>
      <Label className="text-xs">{label}</Label>
      <Input type="number" inputMode="numeric" min={0} placeholder="0" autoComplete="off" className={cn(secret && !open && "[-webkit-text-security:disc]")} value={value} onChange={(e) => set(e.target.value)} />
    </div>
  );

  return (
    <div className="space-y-3">
      <div>
        <Label className="text-xs">স্টাফ</Label>
        <Select value={employeeId} disabled={!!editing} onValueChange={(v) => { setEmployeeId(v); setAbsentDed(null); setAdvanceDed(null); }}>
          <SelectTrigger><SelectValue placeholder="স্টাফ বাছুন" /></SelectTrigger>
          <SelectContent>
            {employees.filter((e) => e.is_active || e.id === employeeId).map((e) => (
              <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        {employees.length === 0 && <p className="text-xs text-amber-500 mt-1">আগে HR & Payroll → Employees থেকে স্টাফ যোগ করুন।</p>}
      </div>

      {emp && (
        <div className="flex items-center gap-3 rounded-md border p-2">
          <HrAvatar emp={emp} />
          <div className="min-w-0 flex-1 text-sm"><div className="font-semibold break-words">{emp.name}</div><div className="text-xs text-muted-foreground">{emp.designation || "—"} · বেতন {pay(Number(emp.monthly_salary))}</div></div>
          <SalaryEye k={emp.id} />
        </div>
      )}

      <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-2">
        <div className="min-w-0">
          <Label className="text-xs">দেওয়ার তারিখ</Label>
          <DateInput value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        {kind === "salary" && (
          <div className="min-w-0">
            <Label className="text-xs">কোন মাসের বেতন</Label>
            <Input type="month" value={month} disabled={!!editing} onChange={(e) => { setMonth(e.target.value); setAbsentDed(null); setAdvanceDed(null); }} />
          </div>
        )}
      </div>

      <div>
        <Label className="text-xs">টাকা কোথা থেকে যাবে</Label>
        <div className="grid grid-cols-2 gap-2">
          {(["md", "user"] as const).map((k) => (
            <Button key={k} type="button" variant="outline" aria-pressed={source === k} onClick={() => setSource(k)}
              className={cn("h-auto flex-col gap-0.5 whitespace-normal py-2.5", source === k && "border-primary bg-primary/15 ring-2 ring-primary hover:bg-primary/20")}>
              <span className="font-bold">{source === k ? "✓ " : ""}{SOURCE_LABEL[k]}</span>
              <span className="text-[11px] font-normal text-muted-foreground">{k === "md" ? "হাতের ক্যাশ কমবে না" : "হাতের ক্যাশ কমবে"}</span>
            </Button>
          ))}
        </div>
      </div>

      {kind === "advance" ? (
        <>
          {num("অ্যাডভান্সের পরিমাণ (৳)", amount, setAmount)}
          {num("মাসিক কিস্তি (৳) — খালি রাখলে পরের বেতনে একবারে", installment, setInstallment)}
          {emp && (
            <div className="rounded-md border p-2 text-sm space-y-1">
              <div className="flex justify-between"><span>আগের বাকি</span><b>{money(outstanding)}</b></div>
              <div className="flex justify-between"><span>দেওয়ার পর মোট বাকি</span><b>{money(newDue)}</b></div>
              {inst > 0 && Number(amount) > 0 && <div className="flex justify-between text-muted-foreground"><span>কিস্তি শেষ হতে</span><span>{Math.ceil(Number(amount) / inst)} মাস</span></div>}
              {newDue > base && <p className="text-xs text-amber-500">⚠ মোট বাকি এক মাসের বেতনের ({pay(base)}) চেয়ে বেশি হবে।</p>}
            </div>
          )}
        </>
      ) : (
        emp && (
          <>
            <div className="rounded-md border p-2 text-sm flex justify-between"><span>মাসিক বেতন</span><b>{pay(base)}</b></div>
            <div className="grid grid-cols-2 gap-2">
              {num(`অনুপস্থিতি কাটা (${absentDays} দিন)`, absentValue, setAbsentDed, true)}
              {num(`অ্যাডভান্স কাটা (বাকি ${money(outstanding)})`, advanceValue, setAdvanceDed)}
              {num("অন্য কাটা", otherDed, setOtherDed, true)}
              {num("বোনাস", bonus, setBonus, true)}
            </div>
            <div className="rounded-md border border-emerald-500/40 bg-emerald-500/10 p-2 flex justify-between">
              <span>হাতে পাবে</span><b className={net < 0 ? "text-rose-500" : ""}>{pay(net)}</b>
            </div>
          </>
        )
      )}

      <div>
        <Label className="text-xs">মন্তব্য</Label>
        <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="ঐচ্ছিক" />
      </div>
      {alreadyPaid && <p className="text-xs text-rose-500">এই মাসের বেতন আগেই দেওয়া হয়েছে।</p>}
      <Button className="w-full" onClick={save} disabled={saving || alreadyPaid}>
        {saving ? "সেভ হচ্ছে…" : kind === "salary" ? "বেতন দিন" : "অ্যাডভান্স দিন"}
      </Button>
    </div>
  );
}
