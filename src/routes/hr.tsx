import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Pencil, Plus, Printer, ShieldOff, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DateInput } from "@/components/ui/date-input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ConfirmDeleteButton } from "@/components/ConfirmDeleteButton";
import { HrPayForm } from "@/components/hr/HrPayForm";
import { HrHistory } from "@/components/hr/HrHistory";
import { dhakaToday } from "@/lib/today";
import {
  SOURCE_LABEL, STATUS_LABEL, WEEKDAYS, money, monthEnd, monthLabel, outstandingAdvance, printPayslip, useHrAccess, useHrData,
  weekdayOf, type AttStatus, type Employee, type Payment,
} from "@/lib/hr";

export const Route = createFileRoute("/hr")({
  head: () => ({ meta: [{ title: "HR & Payroll — Travel Manager" }] }),
  component: HrPage,
});

type Data = ReturnType<typeof useHrData>;
type PayState = { kind: "advance" | "salary"; employeeId?: string; month?: string; editing?: Payment } | null;

function HrPage() {
  const { allowed, loading } = useHrAccess();
  if (loading) return <div className="p-6 text-muted-foreground">Loading…</div>;
  if (!allowed) {
    return (
      <Card className="max-w-md mx-auto mt-12"><CardContent className="p-6 text-center space-y-2">
        <ShieldOff className="mx-auto h-10 w-10 text-rose-500" />
        <p className="text-sm">এই পেজ দেখার অনুমতি নেই। Admin-কে User Management থেকে চালু করতে বলুন।</p>
      </CardContent></Card>
    );
  }
  return <HrContent />;
}

function HrContent() {
  const data = useHrData();
  const [pay, setPay] = useState<PayState>(null);
  return (
    <div className="space-y-4 p-3 md:p-4">
      <h1 className="text-2xl font-bold flex items-center gap-2"><Users className="h-6 w-6 text-primary" />HR & Payroll</h1>
      {data.error && (
        <p className="rounded-md border border-rose-500/50 p-3 text-sm text-rose-500">
          ডাটা লোড হয়নি: {data.error}. Supabase-এ HR-PAYROLL-SQL.sql চালানো হয়েছে কিনা দেখুন।
        </p>
      )}
      <Tabs defaultValue="employees">
        <TabsList className="grid w-full h-auto grid-cols-3 sm:grid-cols-5">
          <TabsTrigger value="employees">Employees</TabsTrigger>
          <TabsTrigger value="attendance">Attendance</TabsTrigger>
          <TabsTrigger value="advance">Advance</TabsTrigger>
          <TabsTrigger value="salary">Salary</TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
        </TabsList>
        <TabsContent value="employees"><Employees data={data} /></TabsContent>
        <TabsContent value="attendance"><AttendanceTab data={data} /></TabsContent>
        <TabsContent value="advance"><AdvanceTab data={data} setPay={setPay} /></TabsContent>
        <TabsContent value="salary"><SalaryTab data={data} setPay={setPay} /></TabsContent>
        <TabsContent value="history"><HrHistory /></TabsContent>
      </Tabs>
      <Dialog open={!!pay} onOpenChange={(o) => !o && setPay(null)}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{pay?.editing ? "Edit " : ""}{pay?.kind === "salary" ? "Salary" : "Advance"}</DialogTitle>
            <DialogDescription>তথ্য দিয়ে সেভ করুন।</DialogDescription>
          </DialogHeader>
          {pay && <HrPayForm {...pay} onDone={() => setPay(null)} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

const emptyForm = { name: "", mobile: "", designation: "", address: "", nid: "", join_date: "", monthly_salary: "", weekly_off: [5] as number[], is_active: true, note: "" };

function Employees({ data }: { data: Data }) {
  const [editing, setEditing] = useState<Employee | "new" | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const profile = data.employees.find((e) => e.id === profileId);

  const open = (e: Employee | "new") => {
    setForm(e === "new" ? emptyForm : {
      name: e.name, mobile: e.mobile ?? "", designation: e.designation ?? "", address: e.address ?? "", nid: e.nid ?? "",
      join_date: e.join_date ?? "", monthly_salary: String(e.monthly_salary), weekly_off: e.weekly_off ?? [], is_active: e.is_active, note: e.note ?? "",
    });
    setEditing(e);
  };

  const save = async () => {
    if (saving || !editing) return;
    if (!form.name.trim()) return toast.error("নাম দিন");
    if (!(Number(form.monthly_salary) > 0)) return toast.error("মাসিক বেতন দিন");
    setSaving(true);
    const row = { ...form, name: form.name.trim(), monthly_salary: Number(form.monthly_salary), join_date: form.join_date || null };
    const q = supabase.from("hr_employees" as never);
    const { error } = editing === "new" ? await q.insert(row as never) : await q.update(row as never).eq("id", editing.id);
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success("✓ Saved");
    setEditing(null);
    await data.reload();
  };

  const field = (label: string, key: "name" | "mobile" | "designation" | "address" | "nid" | "monthly_salary" | "note", type = "text") => (
    <div>
      <Label className="text-xs">{label}</Label>
      <Input type={type} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
    </div>
  );

  return (
    <div className="space-y-3">
      <Button className="gap-1.5" onClick={() => open("new")}><Plus className="h-4 w-4" />Add Employee</Button>
      {!data.loading && data.employees.length === 0 && <p className="text-sm text-muted-foreground">এখনো কোনো কর্মী যোগ করা হয়নি।</p>}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {data.employees.map((e) => (
          <Card key={e.id} className={e.is_active ? "" : "opacity-60"}>
            <CardContent className="p-3 space-y-1">
              <div className="flex items-start justify-between gap-2">
                <button type="button" className="text-left min-w-0" onClick={() => setProfileId(e.id)}>
                  <div className="font-semibold break-words text-primary underline-offset-2 hover:underline">{e.name}</div>
                  <div className="text-xs text-muted-foreground">{e.designation || "—"} · {e.mobile || "—"}{!e.is_active && " · Inactive"}</div>
                </button>
                <Button size="icon" variant="ghost" aria-label="Edit" onClick={() => open(e)}><Pencil className="h-4 w-4" /></Button>
              </div>
              <div className="text-sm flex justify-between"><span>Salary</span><b>{money(e.monthly_salary)}</b></div>
              <div className="text-sm flex justify-between"><span>Advance due</span><b>{money(outstandingAdvance(data.payments, e.id))}</b></div>
              <div className="text-xs text-muted-foreground">Weekly off: {e.weekly_off?.map((d) => WEEKDAYS[d]).join(", ") || "—"}</div>
              <Button size="sm" variant="outline" className="w-full" onClick={() => setProfileId(e.id)}>View Profile & History</Button>
            </CardContent>
          </Card>
        ))}
      </div>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing === "new" ? "Add Employee" : "Edit Employee"}</DialogTitle>
            <DialogDescription>কর্মীর তথ্য দিন।</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {field("Name *", "name")}
            {field("Monthly salary (৳) *", "monthly_salary", "number")}
            {field("Mobile", "mobile", "tel")}
            {field("Designation", "designation")}
            <div><Label className="text-xs">Joining date</Label><DateInput value={form.join_date} onChange={(e) => setForm({ ...form, join_date: e.target.value })} /></div>
            {field("Address", "address")}
            {field("NID", "nid")}
            <div>
              <Label className="text-xs">Weekly off</Label>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAYS.map((d, i) => (
                  <Button key={d} type="button" size="sm" variant={form.weekly_off.includes(i) ? "default" : "outline"}
                    onClick={() => setForm({ ...form, weekly_off: form.weekly_off.includes(i) ? form.weekly_off.filter((x) => x !== i) : [...form.weekly_off, i] })}>
                    {d.slice(0, 3)}
                  </Button>
                ))}
              </div>
            </div>
            {field("Note", "note")}
            {editing !== "new" && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
                Active (চাকরি ছেড়ে দিলে টিক তুলে দিন)
              </label>
            )}
            <Button className="w-full" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!profile} onOpenChange={(o) => !o && setProfileId(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          {profile && (
            <>
              <DialogHeader>
                <DialogTitle>{profile.name}</DialogTitle>
                <DialogDescription>
                  {[profile.designation, profile.mobile, profile.address, profile.nid && `NID ${profile.nid}`, profile.join_date && `Joined ${profile.join_date}`]
                    .filter(Boolean).join(" · ") || "Profile"}
                </DialogDescription>
              </DialogHeader>
              <div className="text-sm flex flex-wrap gap-x-4">
                <span>Salary: <b>{money(profile.monthly_salary)}</b></span>
                <span>Advance due: <b>{money(outstandingAdvance(data.payments, profile.id))}</b></span>
              </div>
              <HrHistory employeeId={profile.id} />
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function AttendanceTab({ data }: { data: Data }) {
  const { user, profile } = useCurrentUser();
  const [date, setDate] = useState(dhakaToday());
  const [draft, setDraft] = useState<Record<string, AttStatus>>({});
  const [saving, setSaving] = useState(false);

  const saved = new Map(data.attendance.filter((a) => a.att_date === date).map((a) => [a.employee_id, a]));
  const list = data.employees.filter((e) => saved.has(e.id) || (e.is_active && (!e.join_date || e.join_date <= date)));
  const statusOf = (e: Employee): AttStatus | undefined =>
    draft[e.id] ?? saved.get(e.id)?.status ?? (date && e.weekly_off?.includes(weekdayOf(date)) ? "weekly_off" : undefined);
  const unmarked = list.filter((e) => !statusOf(e)).length;

  const save = async () => {
    if (saving || !date) return;
    // Only rows that are new or changed, so "marked by" stays with whoever marked it.
    const rows = list.flatMap((e) => {
      const s = statusOf(e);
      if (!s || saved.get(e.id)?.status === s) return [];
      return [{ employee_id: e.id, att_date: date, status: s, marked_by: user?.id, marked_by_name: profile?.full_name ?? null, updated_at: new Date().toISOString() }];
    });
    if (!rows.length) return toast.info("নতুন কোনো পরিবর্তন নেই");
    setSaving(true);
    const { error } = await supabase.from("hr_attendance" as never).upsert(rows as never, { onConflict: "employee_id,att_date" });
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success("✓ হাজিরা সেভ হয়েছে");
    await data.reload();
    setDraft({});
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <div className="w-48"><Label className="text-xs">Date</Label><DateInput value={date} onChange={(e) => { setDate(e.target.value); setDraft({}); }} /></div>
        <Button variant="outline" onClick={() => setDraft(Object.fromEntries(list.map((e) => [e.id, statusOf(e) ?? "present"])))}>Mark rest Present</Button>
      </div>
      {date > dhakaToday() && <p className="text-xs text-amber-500">আপনি ভবিষ্যতের তারিখ বেছেছেন (আগাম Leave দেওয়ার জন্য)।</p>}
      <div className="rounded-md border divide-y">
        {list.length === 0 && <p className="p-4 text-center text-sm text-muted-foreground">No employees</p>}
        {list.map((e) => (
          <div key={e.id} className="p-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="font-medium break-words">{e.name}{!statusOf(e) && <span className="text-xs text-amber-500"> · not marked</span>}</div>
            <div className="grid grid-cols-4 gap-1 sm:w-[420px]">
              {(Object.keys(STATUS_LABEL) as AttStatus[]).map((s) => (
                <Button key={s} size="sm" className="px-0.5 text-[11px] sm:text-xs" variant={statusOf(e) === s ? "default" : "outline"}
                  onClick={() => setDraft({ ...draft, [e.id]: s })}>
                  {s === "weekly_off" ? "Off Day" : STATUS_LABEL[s]}
                </Button>
              ))}
            </div>
          </div>
        ))}
      </div>
      {unmarked > 0 && list.length > 0 && <p className="text-xs text-muted-foreground">{unmarked} জনের হাজিরা এখনো দেওয়া হয়নি।</p>}
      <Button className="w-full sm:w-auto" onClick={save} disabled={saving || !list.length}>{saving ? "Saving…" : "Save Attendance"}</Button>
    </div>
  );
}

function PaymentActions({ data, p, setPay }: { data: Data; p: Payment; setPay: (s: PayState) => void }) {
  const remove = async () => {
    const { error } = await supabase.rpc("hr_delete_payment" as never, { _id: p.id } as never);
    if (error) { toast.error(error.message); return; }
    toast.success("Deleted");
    await data.reload();
  };
  return (
    <div className="flex items-center gap-1">
      <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="Edit"
        onClick={() => setPay({ kind: p.kind, employeeId: p.employee_id, editing: p })}><Pencil className="h-3.5 w-3.5" /></Button>
      <ConfirmDeleteButton allowOwner onConfirm={remove} />
    </div>
  );
}

function AdvanceTab({ data, setPay }: { data: Data; setPay: (s: PayState) => void }) {
  const [month, setMonth] = useState(dhakaToday().slice(0, 7));
  const list = data.payments.filter((p) => p.kind === "advance" && p.pay_date.startsWith(month));
  const due = data.employees.reduce((s, e) => s + Math.max(0, outstandingAdvance(data.payments, e.id)), 0);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <Button className="gap-1.5" onClick={() => setPay({ kind: "advance" })}><Plus className="h-4 w-4" />Give Advance</Button>
        <div className="w-44"><Label className="text-xs">Month</Label><Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></div>
      </div>
      <p className="text-sm">মোট বাকি অগ্রিম (সব কর্মী): <b>{money(due)}</b></p>
      <div className="rounded-md border divide-y">
        {list.length === 0 && <p className="p-4 text-center text-sm text-muted-foreground">No advance this month</p>}
        {list.map((p) => (
          <div key={p.id} className="p-2 flex items-center justify-between gap-2 text-sm">
            <div className="min-w-0">
              <div className="font-medium break-words">{data.employees.find((e) => e.id === p.employee_id)?.name}</div>
              <div className="text-xs text-muted-foreground break-words">{p.pay_date} · {SOURCE_LABEL[p.source]} · {p.paid_by_name}{p.note && ` · ${p.note}`}</div>
            </div>
            <div className="flex items-center gap-1 shrink-0"><b>{money(p.amount)}</b><PaymentActions data={data} p={p} setPay={setPay} /></div>
          </div>
        ))}
      </div>
    </div>
  );
}

function SalaryTab({ data, setPay }: { data: Data; setPay: (s: PayState) => void }) {
  const [month, setMonth] = useState(dhakaToday().slice(0, 7));
  const paid = new Map(data.payments.filter((p) => p.kind === "salary" && p.salary_month?.startsWith(month)).map((p) => [p.employee_id, p]));
  const list = data.employees.filter((e) => paid.has(e.id) || (e.is_active && (!e.join_date || e.join_date <= monthEnd(month))));
  return (
    <div className="space-y-3">
      <div className="w-44"><Label className="text-xs">Salary month</Label><Input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} /></div>
      <p className="text-sm">{monthLabel(month)} — Paid: <b>{paid.size}/{list.length}</b> · Total paid: <b>{money([...paid.values()].reduce((s, p) => s + Number(p.amount), 0))}</b></p>
      <div className="rounded-md border divide-y">
        {list.length === 0 && <p className="p-4 text-center text-sm text-muted-foreground">No employees</p>}
        {list.map((e) => {
          const p = paid.get(e.id);
          const absent = data.attendance.filter((a) => a.employee_id === e.id && a.status === "absent" && a.att_date.startsWith(month)).length;
          return (
            <div key={e.id} className="p-2 flex items-center justify-between gap-2 text-sm">
              <div className="min-w-0">
                <div className="font-medium break-words">{e.name}</div>
                <div className="text-xs text-muted-foreground">
                  {p ? `Paid ${money(p.amount)} · ${p.pay_date} · ${SOURCE_LABEL[p.source]}` : `Salary ${money(e.monthly_salary)} · Absent ${absent} · Advance due ${money(outstandingAdvance(data.payments, e.id))}`}
                </div>
              </div>
              {p ? (
                <div className="flex items-center gap-1 shrink-0">
                  <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="Payslip"
                    onClick={() => { if (!printPayslip(e, p)) toast.error("Popup block হয়েছে — অনুমতি দিন"); }}><Printer className="h-3.5 w-3.5" /></Button>
                  <PaymentActions data={data} p={p} setPay={setPay} />
                </div>
              ) : (
                <Button size="sm" className="shrink-0" onClick={() => setPay({ kind: "salary", employeeId: e.id, month })}>Pay</Button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
