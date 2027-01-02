import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, CheckCheck, Download, PartyPopper, Printer } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { HrAvatar } from "@/components/hr/HrAvatar";
import { dhakaToday } from "@/lib/today";
import { showReport } from "@/lib/hr-report";
import { cn } from "@/lib/utils";
import {
  STATUS_LABEL, dayStatus, downloadCsv, monthEnd, monthLabel, weekdayOf, worksOn,
  type AttStatus, type Attendance, type Employee, type useHrData,
} from "@/lib/hr";

type Data = ReturnType<typeof useHrData>;

const LOOK: Record<AttStatus, { code: string; on: string; cell: string }> = {
  present: { code: "P", on: "bg-emerald-400 border-emerald-400 text-slate-900 hover:bg-emerald-400", cell: "bg-emerald-500/20 text-emerald-600 dark:text-emerald-300" },
  absent: { code: "A", on: "bg-rose-400 border-rose-400 text-slate-900 hover:bg-rose-400", cell: "bg-rose-400 text-slate-900" },
  leave: { code: "L", on: "bg-amber-400 border-amber-400 text-slate-900 hover:bg-amber-400", cell: "bg-amber-400 text-slate-900" },
  weekly_off: { code: "O", on: "bg-slate-400 border-slate-400 text-slate-900 hover:bg-slate-400", cell: "bg-muted text-muted-foreground" },
  holiday: { code: "H", on: "bg-sky-400 border-sky-400 text-slate-900 hover:bg-sky-400", cell: "bg-sky-500/30 text-sky-600 dark:text-sky-300" },
};

function useMarker(data: Data) {
  const { user, profile } = useCurrentUser();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);

  /** Saves at once; `status: null` removes the mark. */
  const mark = async (date: string, items: { id: string; status: AttStatus | null }[]) => {
    if (busy || !items.length) return false;
    setBusy(true);
    const upserts = items.filter((i) => i.status).map((i) => ({
      employee_id: i.id, att_date: date, status: i.status!, marked_by: user?.id,
      marked_by_name: profile?.full_name ?? null, updated_at: new Date().toISOString(),
    }));
    const removes = items.filter((i) => !i.status).map((i) => i.id);
    // Show the change immediately; reload afterwards gets the server truth.
    qc.setQueryData(["hr-data"], (old: { attendance: Attendance[] } | undefined) => {
      if (!old) return old;
      const ids = new Set(items.map((i) => i.id));
      return {
        ...old,
        attendance: [
          ...upserts.map((u) => ({ ...u, id: `tmp-${u.employee_id}-${date}` })),
          ...old.attendance.filter((a) => !(a.att_date === date && ids.has(a.employee_id))),
        ],
      };
    });
    let error: { message: string } | null = null;
    if (upserts.length) ({ error } = await supabase.from("hr_attendance" as never).upsert(upserts as never, { onConflict: "employee_id,att_date" }));
    if (!error && removes.length) ({ error } = await supabase.from("hr_attendance" as never).delete().eq("att_date", date).in("employee_id", removes));
    if (error) toast.error("সেভ হয়নি: " + error.message);
    await data.reload();
    setBusy(false);
    return !error;
  };
  return { mark, busy };
}

const shift = (date: string, n: number) => new Date(Date.parse(date + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);

export function DailyAttendance({ data, openProfile }: { data: Data; openProfile: (id: string) => void }) {
  const today = dhakaToday();
  const [date, setDate] = useState(today);
  const { mark, busy } = useMarker(data);

  const saved = new Map(data.attendance.filter((a) => a.att_date === date).map((a) => [a.employee_id, a]));
  const list = data.employees.filter((e) => saved.has(e.id) || (e.is_active && worksOn(e, date)));
  const statusOf = (e: Employee) => saved.get(e.id)?.status ?? (e.weekly_off?.includes(weekdayOf(date)) ? "weekly_off" : undefined);
  const unmarked = list.filter((e) => !statusOf(e));
  const month = date.slice(0, 7);
  const count = (id: string, s: AttStatus) => data.attendance.filter((a) => a.employee_id === id && a.status === s && a.att_date.startsWith(month)).length;

  const allPresent = async () => {
    if (date > today) return toast.error("ভবিষ্যতের তারিখে উপস্থিত দেওয়া যাবে না");
    if (!unmarked.length) return toast.info("সবার হাজিরা আগেই দেওয়া আছে");
    if (await mark(date, unmarked.map((e) => ({ id: e.id, status: "present" })))) toast.success(`✓ ${unmarked.length} জন উপস্থিত`);
  };
  const holiday = async () => {
    if (!window.confirm(`${date} তারিখে সবার সরকারি/ঈদের ছুটি দেবেন?`)) return;
    if (await mark(date, list.map((e) => ({ id: e.id, status: "holiday" })))) toast.success("✓ ছুটি দেওয়া হয়েছে");
  };

  return (
    <div className="rounded-xl border bg-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b p-3">
        <div className="flex flex-wrap items-center gap-2">
          <strong className="text-base">{date === today ? "আজকের হাজিরা" : "হাজিরা"}</strong>
          <div className="flex items-center gap-1">
            <Button size="icon" variant="outline" aria-label="আগের দিন" onClick={() => setDate(shift(date, -1))}><ChevronLeft className="h-4 w-4" /></Button>
            <div className="w-40"><DateInput value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></div>
            <Button size="icon" variant="outline" aria-label="পরের দিন" onClick={() => setDate(shift(date, 1))}><ChevronRight className="h-4 w-4" /></Button>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" className="gap-1.5" onClick={holiday} disabled={busy || !list.length}><PartyPopper className="h-4 w-4" />সরকারি ছুটি</Button>
          <Button className="gap-1.5 bg-emerald-500 text-slate-900 hover:bg-emerald-400" onClick={allPresent} disabled={busy || !list.length}>
            <CheckCheck className="h-4 w-4" />সবাই উপস্থিত
          </Button>
        </div>
      </div>
      {date > today && <p className="px-3 pt-2 text-xs text-amber-500">ভবিষ্যতের তারিখ (আগাম ছুটি দেওয়ার জন্য)।</p>}
      <div className="divide-y">
        {list.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">Employees ট্যাব থেকে আগে স্টাফ যোগ করুন।</p>}
        {list.map((e) => {
          const s = statusOf(e);
          const special = s === "weekly_off" || s === "holiday";
          return (
            <div key={e.id} className="flex flex-col gap-2 p-3 md:flex-row md:items-center md:justify-between">
              <button type="button" className="flex min-w-0 items-center gap-3 text-left" onClick={() => openProfile(e.id)}>
                <HrAvatar emp={e} />
                <div className="min-w-0">
                  <div className="font-semibold break-words">{e.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {e.designation || "—"} · এ মাসে উপস্থিত {count(e.id, "present")} · অনুপস্থিত {count(e.id, "absent")} · ছুটি {count(e.id, "leave")}
                  </div>
                  {special && <div className={cn("mt-0.5 inline-block rounded px-1.5 text-[11px] font-semibold", LOOK[s!].cell)}>{STATUS_LABEL[s!]}</div>}
                  {!s && <div className="text-[11px] text-amber-500">হাজিরা দেওয়া হয়নি</div>}
                </div>
              </button>
              <div className="grid grid-cols-3 gap-2 md:w-80 md:shrink-0">
                {(["present", "absent", "leave"] as const).map((k) => (
                  <Button key={k} variant="outline" aria-pressed={s === k} disabled={busy}
                    className={cn("h-11", s === k && LOOK[k].on, s === k && "hover:text-slate-900")}
                    onClick={() => s !== k && mark(date, [{ id: e.id, status: k }])}>
                    {STATUS_LABEL[k]}
                  </Button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <p className="border-t p-3 text-xs text-muted-foreground">ক্লিক করলেই সেভ হয়।{unmarked.length > 0 && ` ${unmarked.length} জনের হাজিরা বাকি।`}</p>
    </div>
  );
}

export function monthSheet(data: Data, month: string) {
  const today = dhakaToday();
  const days = Array.from({ length: Number(monthEnd(month).slice(8)) }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
  const marks = new Map(data.attendance.filter((a) => a.att_date.startsWith(month)).map((a) => [`${a.employee_id}|${a.att_date}`, a]));
  const rows = data.employees
    .filter((e) => (e.is_active && worksOn(e, monthEnd(month))) || days.some((d) => marks.has(`${e.id}|${d}`)))
    .map((e) => {
      const cells = days.map((d) => ({ date: d, rec: marks.get(`${e.id}|${d}`), status: dayStatus(e, d, marks.get(`${e.id}|${d}`)?.status, today) }));
      const n = (s: AttStatus) => cells.filter((c) => c.status === s).length;
      return { emp: e, cells, p: n("present"), a: n("absent"), l: n("leave") };
    });
  return { days, rows };
}

const DAY = ["রবি", "সোম", "মঙ্গল", "বুধ", "বৃহ", "শুক্র", "শনি"];
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

export function printMonthSheet(data: Data, month: string) {
  showReport({ period: { type: "month", value: month }, make: (m) => monthSheetDoc(data, m) });
}

function monthSheetDoc(data: Data, month: string) {
  const { days, rows } = monthSheet(data, month);
  const bg: Partial<Record<AttStatus, string>> = { absent: "#fecdd3", leave: "#fde68a", weekly_off: "#eceff3", holiday: "#bfdbfe" };
  const body = `<table class="grid"><tr><th>নাম</th>${days.map((d) => `<th>${Number(d.slice(8))}</th>`).join("")}<th>P</th><th>A</th><th>L</th></tr>${rows
    .map((r) => `<tr><td>${esc(r.emp.name)}</td>${r.cells
      .map((c) => `<td style="background:${(c.status && bg[c.status]) || "#fff"}">${c.status ? LOOK[c.status].code : ""}</td>`)
      .join("")}<td><b>${r.p}</b></td><td><b>${r.a}</b></td><td><b>${r.l}</b></td></tr>`)
    .join("")}</table><p style="font-size:11px">P উপস্থিত · A অনুপস্থিত · L ছুটি · O সাপ্তাহিক ছুটি · H সরকারি/ঈদের ছুটি</p>`;
  return { title: `হাজিরা শিট — ${monthLabel(month)}`, body, landscape: true };
}

export function MonthSheet({ data, openProfile }: { data: Data; openProfile: (id: string) => void }) {
  const [month, setMonth] = useState(dhakaToday().slice(0, 7));
  const [cell, setCell] = useState<{ emp: Employee; date: string; status?: AttStatus; rec?: Attendance } | null>(null);
  const { mark, busy } = useMarker(data);
  const { days, rows } = monthSheet(data, month);

  const excel = () =>
    downloadCsv(`attendance-${month}`, [
      ["Name", ...days.map((d) => Number(d.slice(8))), "Present", "Absent", "Leave"],
      ...rows.map((r) => [r.emp.name, ...r.cells.map((c) => (c.status ? LOOK[c.status].code : "")), r.p, r.a, r.l]),
    ]);
  const set = async (status: AttStatus | null) => {
    if (cell && (await mark(cell.date, [{ id: cell.emp.id, status }]))) setCell(null);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="w-44"><Input type="month" aria-label="মাস" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} /></div>
        <Button variant="outline" className="gap-1.5" onClick={excel} disabled={!rows.length}><Download className="h-4 w-4" />Excel</Button>
        <Button className="gap-1.5" onClick={() => printMonthSheet(data, month)} disabled={!rows.length}><Printer className="h-4 w-4" />রিপোর্ট দেখুন</Button>
      </div>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full border-collapse text-[11px] text-center">
          <thead>
            <tr className="border-b">
              <th className="sticky left-0 z-10 bg-card p-2 text-left min-w-24">নাম</th>
              {days.map((d) => (
                <th key={d} className="px-0 py-1 min-w-[22px] font-semibold text-muted-foreground">
                  {Number(d.slice(8))}<div className="text-[9px] font-normal">{DAY[weekdayOf(d)]}</div>
                </th>
              ))}
              <th className="px-1 text-emerald-500">P</th><th className="px-1 text-rose-500">A</th><th className="px-1 text-amber-500">L</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.emp.id} className="border-b last:border-0">
                <td className="sticky left-0 z-10 bg-card p-2 text-left">
                  <button type="button" className="font-semibold text-left max-w-28 break-words" onClick={() => openProfile(r.emp.id)}>{r.emp.name}</button>
                </td>
                {r.cells.map((c) => (
                  <td key={c.date} className="p-px">
                    <button type="button" aria-label={`${r.emp.name} ${c.date}`}
                      className={cn("h-8 w-full min-w-[20px] rounded font-bold", c.status ? LOOK[c.status].cell : "border border-dashed border-border text-muted-foreground")}
                      onClick={() => setCell({ emp: r.emp, ...c })}>
                      {c.status ? LOOK[c.status].code : ""}
                    </button>
                  </td>
                ))}
                <td className="font-bold">{r.p}</td><td className="font-bold">{r.a}</td><td className="font-bold">{r.l}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">No employees</p>}
      </div>
      <p className="text-xs text-muted-foreground">P উপস্থিত · A অনুপস্থিত · L ছুটি · O সাপ্তাহিক ছুটি · H সরকারি/ঈদের ছুটি। যেকোনো ঘরে ক্লিক করে বদলানো যায়।</p>

      <Dialog open={!!cell} onOpenChange={(o) => !o && setCell(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{cell?.emp.name}</DialogTitle>
            <DialogDescription>{cell?.date}{cell?.rec?.marked_by_name && ` · Marked by ${cell.rec.marked_by_name}`}</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-2">
            {(Object.keys(STATUS_LABEL) as AttStatus[]).map((s) => (
              <Button key={s} variant="outline" disabled={busy} className={cn("h-11", cell?.status === s && LOOK[s].on, cell?.status === s && "hover:text-slate-900")} onClick={() => set(s)}>
                {STATUS_LABEL[s]}
              </Button>
            ))}
            <Button variant="ghost" disabled={busy || !cell?.rec} className="h-11 text-rose-500" onClick={() => set(null)}>মুছে ফেলুন</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
