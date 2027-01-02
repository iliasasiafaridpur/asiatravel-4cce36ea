import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { HandCoins, Pencil, Plus, Printer, ShieldOff, Users, Wallet } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DateInput } from "@/components/ui/date-input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { HrPayForm } from "@/components/hr/HrPayForm";
import { HrHistory } from "@/components/hr/HrHistory";
import { HrAvatar, shrinkPhoto } from "@/components/hr/HrAvatar";
import { DailyAttendance, MonthSheet, printMonthSheet } from "@/components/hr/HrAttendance";
import { PaymentActions, SalarySheet, monthSalary, printSalaryReport, printYearReport, type PayState } from "@/components/hr/HrSalary";
import { HrProfile } from "@/components/hr/HrProfile";
import { MASK, SalaryEye, Secret, useSalaryShown } from "@/lib/salary-privacy";
import { dhakaToday } from "@/lib/today";
import { cn } from "@/lib/utils";
import { SOURCE_LABEL, WEEKDAYS, advanceSchedule, money, monthLabel, outstandingAdvance, printAdvanceReceipt, printHtml, signHtml, tableHtml, useHrAccess, useHrData, type Employee } from "@/lib/hr";

export const Route = createFileRoute("/hr")({
  head: () => ({ meta: [{ title: "HR & Payroll — Travel Manager" }] }),
  component: HrPage,
});

type Data = ReturnType<typeof useHrData>;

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
  const [tab, setTab] = useState("overview");
  const [profileId, setProfileId] = useState<string | null>(null);
  const profile = data.employees.find((e) => e.id === profileId);

  return (
    <div className="space-y-4 p-1 md:p-4 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Users className="h-6 w-6 text-primary" />HR & Payroll</h1>
          <p className="text-sm text-muted-foreground">
            {new Date(dhakaToday() + "T00:00:00Z").toLocaleDateString("bn-BD", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <SalaryEye k="all" label="বেতন দেখুন" />
          <Button variant="outline" className="gap-1.5" onClick={() => setPay({ kind: "advance" })}><HandCoins className="h-4 w-4" />অ্যাডভান্স দিন</Button>
          <Button className="gap-1.5" onClick={() => setPay({ kind: "salary" })}><Wallet className="h-4 w-4" />বেতন দিন</Button>
        </div>
      </div>
      {data.error && (
        <p className="rounded-md border border-rose-500/50 p-3 text-sm text-rose-500">
          ডাটা লোড হয়নি: {data.error}. Supabase-এ HR-এর SQL ফাইল চালানো হয়েছে কিনা দেখুন।
        </p>
      )}
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="grid w-full h-auto grid-cols-3 md:grid-cols-6">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="attendance">Attendance</TabsTrigger>
          <TabsTrigger value="salary">Salary Sheet</TabsTrigger>
          <TabsTrigger value="advance">Advance</TabsTrigger>
          <TabsTrigger value="employees">Employees</TabsTrigger>
          <TabsTrigger value="reports">Reports</TabsTrigger>
        </TabsList>
        <TabsContent value="overview" className="space-y-3">
          <Stats data={data} />
          <DailyAttendance data={data} openProfile={setProfileId} />
        </TabsContent>
        <TabsContent value="attendance">
          <MonthSheet data={data} openProfile={setProfileId} />
        </TabsContent>
        <TabsContent value="salary"><SalarySheet data={data} setPay={setPay} openProfile={setProfileId} /></TabsContent>
        <TabsContent value="advance"><AdvanceTab data={data} setPay={setPay} openProfile={setProfileId} /></TabsContent>
        <TabsContent value="employees"><Employees data={data} openProfile={setProfileId} /></TabsContent>
        <TabsContent value="reports"><Reports data={data} /></TabsContent>
      </Tabs>

      <Dialog open={!!profile} onOpenChange={(o) => !o && setProfileId(null)}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader className="sr-only">
            <DialogTitle>{profile?.name ?? "Profile"}</DialogTitle>
            <DialogDescription>স্টাফ প্রোফাইল</DialogDescription>
          </DialogHeader>
          {profile && <HrProfile data={data} emp={profile} />}
        </DialogContent>
      </Dialog>
      <Dialog open={!!pay} onOpenChange={(o) => !o && setPay(null)}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{pay?.kind === "salary" ? "বেতন" : "অ্যাডভান্স"}{pay?.editing ? " বদলান" : ""}</DialogTitle>
            <DialogDescription>তথ্য দিয়ে সেভ করুন।</DialogDescription>
          </DialogHeader>
          {pay && <HrPayForm {...pay} onDone={() => setPay(null)} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Stats({ data }: { data: Data }) {
  const today = dhakaToday();
  const month = today.slice(0, 7);
  const todays = data.attendance.filter((a) => a.att_date === today);
  const names = (s: string) => todays.filter((a) => a.status === s).map((a) => data.employees.find((e) => e.id === a.employee_id)?.name).filter(Boolean).join(", ") || "কেউ না";
  const count = (s: string) => todays.filter((a) => a.status === s).length;
  const sal = monthSalary(data, month);
  const shown = useSalaryShown();
  const due = data.employees.reduce((s, e) => s + Math.max(0, outstandingAdvance(data.payments, e.id)), 0);
  const items: [string, string, string, string][] = [
    ["আজ উপস্থিত", String(count("present")), `মোট ${data.employees.filter((e) => e.is_active).length} জন`, "text-emerald-500"],
    ["আজ অনুপস্থিত", String(count("absent")), names("absent"), "text-rose-500"],
    ["আজ ছুটি", String(count("leave")), names("leave"), "text-amber-500"],
    [`${monthLabel(month)} বেতন বাকি`, shown("all") ? money(sal.dueTotal) : MASK, `${sal.rows.length - sal.paidCount} জন বাকি`, "text-primary"],
    ["বাকি অ্যাডভান্স", money(due), "বেতন থেকে কাটা হবে", ""],
  ];
  return (
    <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
      {items.map(([k, v, sub, c], i) => (
        <div key={k} className={cn("rounded-xl border bg-card p-3 min-w-0", i === 4 && "col-span-2 lg:col-span-1")}>
          <div className="text-xs text-muted-foreground">{k}</div>
          <div className={cn("text-2xl font-bold", c)}>{v}</div>
          <div className="text-xs text-muted-foreground truncate">{sub}</div>
        </div>
      ))}
    </div>
  );
}

function Reports({ data }: { data: Data }) {
  const [month, setMonth] = useState(dhakaToday().slice(0, 7));
  return (
    <div className="space-y-4">
      <div className="rounded-xl border bg-card p-4 space-y-3">
        <strong>এক ক্লিকে প্রিন্ট রিপোর্ট</strong>
        <div className="w-44"><Input type="month" aria-label="মাস" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} /></div>
        <div className="grid gap-2 sm:grid-cols-3">
          <Button className="gap-1.5" onClick={() => printSalaryReport(data, month)}><Printer className="h-4 w-4" />বেতনের রিপোর্ট</Button>
          <Button variant="secondary" className="gap-1.5" onClick={() => printMonthSheet(data, month)}><Printer className="h-4 w-4" />হাজিরা শিট</Button>
          <Button variant="secondary" className="gap-1.5" onClick={() => printYearReport(data, month.slice(0, 4))}><Printer className="h-4 w-4" />বার্ষিক রিপোর্ট</Button>
        </div>
      </div>
      <div className="rounded-xl border bg-card p-4 space-y-3">
        <strong>History</strong>
        <HrHistory />
      </div>
    </div>
  );
}

const emptyForm = { name: "", mobile: "", designation: "", address: "", nid: "", join_date: "", monthly_salary: "", weekly_off: [5] as number[], is_active: true, note: "" };

function Employees({ data, openProfile }: { data: Data; openProfile: (id: string) => void }) {
  const [editing, setEditing] = useState<Employee | "new" | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  // undefined = photo unchanged
  const [photo, setPhoto] = useState<string | null | undefined>(undefined);
  const [search, setSearch] = useState("");
  const shown = useSalaryShown();

  const open = (e: Employee | "new") => {
    setForm(e === "new" ? emptyForm : {
      name: e.name, mobile: e.mobile ?? "", designation: e.designation ?? "", address: e.address ?? "", nid: e.nid ?? "",
      join_date: e.join_date ?? "", monthly_salary: String(e.monthly_salary), weekly_off: e.weekly_off ?? [], is_active: e.is_active, note: e.note ?? "",
    });
    setPhoto(undefined);
    setEditing(e);
  };

  const save = async () => {
    if (saving || !editing) return;
    if (!form.name.trim()) return toast.error("নাম দিন");
    if (!(Number(form.monthly_salary) > 0)) return toast.error("মাসিক বেতন দিন");
    setSaving(true);
    const row = { ...form, name: form.name.trim(), monthly_salary: Number(form.monthly_salary), join_date: form.join_date || null, ...(photo !== undefined && { photo }) };
    const q = supabase.from("hr_employees" as never);
    const { error } = editing === "new" ? await q.insert(row as never) : await q.update(row as never).eq("id", editing.id);
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success("✓ সেভ হয়েছে");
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
      <div className="flex flex-wrap items-center gap-2">
        <Button className="gap-1.5" onClick={() => open("new")}><Plus className="h-4 w-4" />স্টাফ যোগ করুন</Button>
        <Input className="w-full sm:w-64" placeholder="নাম বা মোবাইল খুঁজুন" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      {!data.loading && data.employees.length === 0 && <p className="text-sm text-muted-foreground">এখনো কোনো স্টাফ যোগ করা হয়নি।</p>}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {data.employees.filter((e) => `${e.name} ${e.mobile ?? ""}`.toLowerCase().includes(search.trim().toLowerCase())).map((e) => (
          <Card key={e.id} className={e.is_active ? "" : "opacity-60"}>
            <CardContent className="p-4 space-y-3">
              <div className="flex items-start gap-3">
                <HrAvatar emp={e} className="h-16 w-16 text-xl" />
                <div className="min-w-0 flex-1">
                  <div className="font-bold break-words">{e.name}</div>
                  <div className="text-xs text-muted-foreground">{e.designation || "—"}{!e.is_active && " · নিষ্ক্রিয়"}</div>
                  <div className="text-xs text-muted-foreground">{e.mobile || "—"}</div>
                </div>
                <Button size="icon" variant="ghost" aria-label="বদলান" onClick={() => open(e)}><Pencil className="h-4 w-4" /></Button>
              </div>
              <div className="grid grid-cols-2 gap-2 text-sm">
                <div className="rounded-md bg-muted/50 p-2"><div className="text-[11px] text-muted-foreground">বেতন</div><Secret k={e.id} className="font-bold">{money(e.monthly_salary)}</Secret></div>
                <div className="rounded-md bg-muted/50 p-2"><div className="text-[11px] text-muted-foreground">বাকি অ্যাডভান্স</div><b>{money(outstandingAdvance(data.payments, e.id))}</b></div>
              </div>
              <div className="text-xs text-muted-foreground">সাপ্তাহিক ছুটি: {e.weekly_off?.map((d) => WEEKDAYS[d]).join(", ") || "—"}</div>
              <Button variant="outline" className="w-full" onClick={() => openProfile(e.id)}>প্রোফাইল দেখুন</Button>
            </CardContent>
          </Card>
        ))}
      </div>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing === "new" ? "স্টাফ যোগ" : "স্টাফের তথ্য বদলান"}</DialogTitle>
            <DialogDescription>স্টাফের তথ্য দিন।</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <HrAvatar
                className="h-20 w-20 text-2xl"
                emp={{ ...(editing && editing !== "new" ? editing : ({ id: "new" } as Employee)), name: form.name || "?", photo: photo === undefined ? (editing && editing !== "new" ? editing.photo : null) : photo }}
              />
              <div className="space-y-1">
                <Label className="text-xs">ছবি</Label>
                <Input type="file" accept="image/*" onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  try { setPhoto(await shrinkPhoto(f)); } catch { toast.error("এই ছবিটা খোলা যায়নি, অন্য ছবি দিন"); }
                }} />
                <Button type="button" size="sm" variant="ghost" className="text-rose-500" onClick={() => setPhoto(null)}>ছবি সরান</Button>
              </div>
            </div>
            {field("নাম *", "name")}
            <div>
              <Label className="text-xs">মাসিক বেতন (৳) *</Label>
              <div className="flex items-center gap-1">
                <Input type="number" inputMode="numeric" autoComplete="off" value={form.monthly_salary}
                  className={cn(editing && editing !== "new" && !shown(editing.id) && "[-webkit-text-security:disc]")}
                  onChange={(e) => setForm({ ...form, monthly_salary: e.target.value })} />
                {editing && editing !== "new" && <SalaryEye k={editing.id} />}
              </div>
            </div>
            {field("মোবাইল", "mobile", "tel")}
            {field("পদবি", "designation")}
            <div><Label className="text-xs">যোগদানের তারিখ</Label><DateInput value={form.join_date} onChange={(e) => setForm({ ...form, join_date: e.target.value })} /></div>
            {field("ঠিকানা", "address")}
            {field("NID", "nid")}
            <div>
              <Label className="text-xs">সাপ্তাহিক ছুটি</Label>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAYS.map((d, i) => (
                  <Button key={d} type="button" size="sm" variant={form.weekly_off.includes(i) ? "default" : "outline"}
                    onClick={() => setForm({ ...form, weekly_off: form.weekly_off.includes(i) ? form.weekly_off.filter((x) => x !== i) : [...form.weekly_off, i] })}>
                    {d.slice(0, 3)}
                  </Button>
                ))}
              </div>
            </div>
            {field("মন্তব্য", "note")}
            {editing !== "new" && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
                সক্রিয় (চাকরি ছেড়ে দিলে টিক তুলে দিন)
              </label>
            )}
            <Button className="w-full" onClick={save} disabled={saving}>{saving ? "সেভ হচ্ছে…" : "সেভ করুন"}</Button>
          </div>
        </DialogContent>
      </Dialog>

    </div>
  );
}

function AdvanceTab({ data, setPay, openProfile }: { data: Data; setPay: (s: PayState) => void; openProfile: (id: string) => void }) {
  const [month, setMonth] = useState(dhakaToday().slice(0, 7));
  const list = data.payments.filter((p) => p.kind === "advance" && p.pay_date.startsWith(month));
  const rows = data.employees
    .map((emp) => {
      const mine = data.payments.filter((p) => p.employee_id === emp.id);
      const taken = mine.filter((p) => p.kind === "advance").reduce((s, p) => s + Number(p.amount), 0);
      const due = outstandingAdvance(data.payments, emp.id);
      return { emp, taken, cut: taken - due, due, next: advanceSchedule(data.payments, emp.id).due };
    })
    .filter((r) => r.taken > 0);
  const sum = (k: "taken" | "cut" | "due" | "next") => rows.reduce((s, r) => s + r[k], 0);
  const report = () =>
    printHtml(
      "অ্যাডভান্সের রিপোর্ট",
      tableHtml(["নাম", "মোট নিয়েছে", "কাটা হয়েছে", "বাকি", "পরের বেতনে কাটবে"], [
        ...rows.map((r) => [r.emp.name, money(r.taken), money(r.cut), money(r.due), money(r.next)]),
        ["মোট", money(sum("taken")), money(sum("cut")), money(sum("due")), money(sum("next"))],
      ], [1, 2, 3, 4], true) + signHtml(["প্রস্তুতকারী", "ম্যানেজার", "এমডি"]),
    );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button className="gap-1.5" onClick={() => setPay({ kind: "advance" })}><Plus className="h-4 w-4" />অ্যাডভান্স দিন</Button>
        <Button variant="outline" className="gap-1.5" onClick={report} disabled={!rows.length}><Printer className="h-4 w-4" />রিপোর্ট দেখুন</Button>
      </div>
      <div className="rounded-xl border bg-card p-3">
        <div className="text-xs text-muted-foreground">মোট বাকি অ্যাডভান্স (সব স্টাফ)</div>
        <div className="text-2xl font-bold">{money(sum("due"))}</div>
      </div>
      {rows.length > 0 && (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm text-right">
            <thead><tr className="border-b text-xs text-muted-foreground"><th className="p-2 text-left">নাম</th><th className="p-2">মোট নিয়েছে</th><th className="p-2">কাটা হয়েছে</th><th className="p-2">বাকি</th><th className="p-2">পরের বেতনে</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.emp.id} className="border-b last:border-0">
                  <td className="p-2 text-left"><button type="button" className="font-semibold text-left" onClick={() => openProfile(r.emp.id)}>{r.emp.name}</button></td>
                  <td className="p-2">{money(r.taken)}</td><td className="p-2">{money(r.cut)}</td>
                  <td className="p-2 font-bold">{money(r.due)}</td><td className="p-2">{money(r.next)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
        <strong>দেওয়া অ্যাডভান্স</strong>
        <div className="w-44"><Input type="month" aria-label="মাস" value={month} onChange={(e) => setMonth(e.target.value)} /></div>
      </div>
      <div className="rounded-md border divide-y">
        {list.length === 0 && <p className="p-4 text-center text-sm text-muted-foreground">এই মাসে কোনো অ্যাডভান্স নেই</p>}
        {list.map((p) => {
          const emp = data.employees.find((e) => e.id === p.employee_id);
          return (
            <div key={p.id} className="p-2 flex flex-wrap items-center justify-between gap-2 text-sm">
              <div className="min-w-0">
                <div className="font-medium break-words">{emp?.name}</div>
                <div className="text-xs text-muted-foreground break-words">
                  {p.pay_date} · {SOURCE_LABEL[p.source]} · {p.paid_by_name}{p.installment ? ` · কিস্তি ${money(p.installment)}` : ""}{p.note && ` · ${p.note}`}
                </div>
              </div>
              <div className="ml-auto flex items-center gap-1">
                <b>{money(p.amount)}</b>
                {emp && <Button size="sm" variant="outline" className="gap-1" onClick={() => printAdvanceReceipt(emp, p, data.payments)}><Printer className="h-3.5 w-3.5" />রসিদ</Button>}
                <PaymentActions data={data} p={p} setPay={setPay} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
