import { dhakaToday } from "@/lib/today";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { DateInput } from "@/components/ui/date-input";
import { Label } from "@/components/ui/label";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { LookupSelect } from "@/components/LookupSelect";
import { formatDate } from "@/lib/modules";
import { sendStatusSms, normalizeBdMobile } from "@/lib/sms";
import { useMobileColors, mobileColorTextClass, useSetMobileColor } from "@/hooks/useMobileColors";
import { Zap, Phone, PhoneOff, PhoneCall } from "lucide-react";

type Row = Record<string, unknown> & { id: string };
type Mode = "send" | "ready" | "receive" | "call";

interface Props {
  rows: Row[];
  onChanged: () => void | Promise<void>;
}

const todayIso = () => dhakaToday();

const OPTIONS: { value: Mode; serial: string; title: string; sub: string; btn: string }[] = [
  {
    value: "send",
    serial: "১",
    title: "একাধিক BMET, vendor কে Send করো",
    sub: '"NEW" Status থেকে "File Process" Status করা হবে।',
    btn: "Send",
  },
  {
    value: "ready",
    serial: "২",
    title: "BMET, Vendor এর কাছে Ready হয়েছে।",
    sub: 'স্টাটাস পরিবর্তন - File Process থেকে Card Ready করা হবে।',
    btn: "Card Ready",
  },
  {
    value: "receive",
    serial: "৩",
    title: "BMET, Vendor থেকে Receive করা হবে।",
    sub: 'স্টাটাস পরিবর্তন - Card Ready থেকে Pending Delivery করা হবে। ও খাতায় লেখা হয়েছে।',
    btn: "Receive BMET",
  },
  {
    value: "call",
    serial: "৪",
    title: "📞 কল করা (Receive হওয়া passenger কে)",
    sub: 'Receive হওয়া তারিখ ধরে কল করুন। কথা হলে ✅, না ধরলে 📵 মার্ক করুন।',
    btn: "",
  },
];

export function BmetQuickManage({ rows, onChanged }: Props) {
  const { profile } = useCurrentUser();
  const { colorFor } = useMobileColors();
  const setMobileColor = useSetMobileColor();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("send");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [vendor, setVendor] = useState<string>("");
  const [costPrices, setCostPrices] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [smsOn, setSmsOn] = useState(false);
  const [nameQuery, setNameQuery] = useState("");
  const [dateQuery, setDateQuery] = useState("");
  const [onlyPending, setOnlyPending] = useState(false);
  const [callingId, setCallingId] = useState<string | null>(null);
  const [localCallMarks, setLocalCallMarks] = useState<Record<string, { status: "talked" | "no_answer"; last_call_date: string }>>({});

  const isCall = mode === "call";
  // Agent কলাম: ২ (ready), ৩ (receive) ও ৪ (call) মোডে দেখাবে
  const showAgent = mode === "ready" || mode === "receive" || isCall;
  // Mobile কলাম: শুধু ৪ নং (call) মোডে দরকার
  const showMobile = isCall;
  // টেবিল খালি থাকলে colSpan
  const emptyColSpan = isCall ? 8 : 7 + (showAgent ? 1 : 0);

  const list = useMemo(() => {
    // বাতিল করা কার্ড চলমান কাজের তালিকায় আসবে না।
    const active = rows.filter((r) => !r.cancelled);
    let base: Row[];
    if (mode === "send") {
      base = active.filter((r) => !r.vendor_sent_date);
    } else if (mode === "ready") {
      base = active.filter((r) => r.status === "File Process");
    } else if (mode === "receive") {
      base = active.filter((r) => r.status === "Card Ready" && !r.received_date);
    } else {
      // call: যাদের vendor থেকে receive হয়েছে (received_date আছে)
      base = active.filter((r) => !!r.received_date);
      if (onlyPending) base = base.filter((r) => (localCallMarks[r.id]?.status ?? r.call_status) !== "talked");
    }

    const name = nameQuery.trim().toLowerCase();
    const date = dateQuery.trim();
    const dateField = isCall ? "received_date" : "entry_date";
    return base.filter((r) => {
      if (name && !String(r.passenger_name ?? "").toLowerCase().includes(name)) return false;
      if (date && !String(r[dateField] ?? "").includes(date)) return false;
      return true;
    });
  }, [rows, mode, nameQuery, dateQuery, onlyPending, isCall, localCallMarks]);

  // কল মোডের গণনা: মোট receive হওয়া এবং কথা বাকি কতজন
  const callStats = useMemo(() => {
    if (!isCall) return { total: 0, remaining: 0 };
    const received = rows.filter((r) => !r.cancelled && !!r.received_date);
    const remaining = received.filter((r) => (localCallMarks[r.id]?.status ?? r.call_status) !== "talked").length;
    return { total: received.length, remaining };
  }, [rows, isCall, localCallMarks]);

  const allChecked = list.length > 0 && list.every((r) => selected.has(r.id));
  const someChecked = list.some((r) => selected.has(r.id));

  const toggleAll = (v: boolean) => {
    const next = new Set(selected);
    if (v) list.forEach((r) => next.add(r.id));
    else list.forEach((r) => next.delete(r.id));
    setSelected(next);
  };

  const toggleOne = (id: string, v: boolean) => {
    const next = new Set(selected);
    if (v) next.add(id); else next.delete(id);
    setSelected(next);
  };

  const reset = () => {
    setSelected(new Set()); setVendor(""); setCostPrices({});
    setNameQuery(""); setDateQuery(""); setOnlyPending(false);
  };

  const handleModeChange = (m: Mode) => {
    setMode(m);
    reset();
    if (m === "call") setDateQuery(todayIso());
  };

  const currentOption = OPTIONS.find((o) => o.value === mode)!;

  // কল মার্ক করা — সরাসরি সেভ হবে, নাম লিস্ট থেকে যাবে না (শুধু মার্ক বসবে)
  const markCall = async (id: string, status: "talked" | "no_answer") => {
    setCallingId(id);
    try {
      const markedDate = todayIso();
      const { error } = await supabase
        .from("bmet_cards")
        .update({
          call_status: status,
          last_call_date: markedDate,
          called_by: profile?.full_name ?? null,
        })
        .eq("id", id);
      if (error) throw error;
      // মোবাইল নম্বরের রং: কথা হয়েছে → সবুজ, ধরেনি → লাল। সব মডিউল পেইজেও এই রং দেখা যাবে।
      const mobile = String(rows.find((r) => r.id === id)?.mobile ?? "").trim();
      if (mobile) {
        await setMobileColor(mobile, status === "talked" ? "green" : "red");
      }
      setLocalCallMarks((p) => ({ ...p, [id]: { status, last_call_date: markedDate } }));
      toast.success(status === "talked" ? "✅ কথা হয়েছে — মার্ক করা হলো" : "📵 ধরেনি — মার্ক করা হলো");
      await onChanged();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      toast.error("সমস্যা: " + msg);
    } finally {
      setCallingId(null);
    }
  };

  const submit = async () => {
    const ids = Array.from(selected);
    if (ids.length === 0) { toast.error("কমপক্ষে একটি রেকর্ড সিলেক্ট করুন"); return; }
    if (mode === "send" && !vendor.trim()) { toast.error("Vendor সিলেক্ট করুন"); return; }

    setSaving(true);
    try {
      const patch =
        mode === "send"
          ? { vendor_bought: vendor, vendor_sent_date: todayIso(), status: "File Process" }
          : mode === "ready"
          ? { status: "Card Ready" }
          : { status: "Pending Delivery", received_date: todayIso() };

      const { error } = await supabase.from("bmet_cards").update(patch).in("id", ids);
      if (error) throw error;

      // Persist any edited cost prices for the selected rows
      const costUpdates = ids
        .map((id) => {
          const raw = costPrices[id];
          if (raw === undefined || raw === "") return null;
          const n = Number(raw);
          if (Number.isNaN(n)) return null;
          const original = Number(rows.find((r) => r.id === id)?.cost_price ?? 0);
          if (n === original) return null;
          return { id, cost_price: n };
        })
        .filter(Boolean) as { id: string; cost_price: number }[];

      if (costUpdates.length) {
        await Promise.all(
          costUpdates.map((u) =>
            supabase.from("bmet_cards").update({ cost_price: u.cost_price }).eq("id", u.id),
          ),
        );
      }

      toast.success(`${ids.length}টি রেকর্ড আপডেট হয়েছে`);
      if (smsOn) {
        const st = String(patch.status);
        const targets = rows.filter((r) => ids.includes(r.id) && normalizeBdMobile(r.mobile));
        void Promise.all(targets.map((r) => sendStatusSms({ row: { ...r, status: st }, moduleKey: "bmet", status: st, serviceName: "BMET Card", refId: String(r.bmet_id ?? "") }).catch(() => ({ ok: false }))))
          .then((res) => { const ok = res.filter((x) => x.ok).length; toast[ok === res.length ? "success" : "error"](`SMS: ${ok}/${res.length} পাঠানো হয়েছে`); });
      }
      setSmsOn(false);
      reset();
      setOpen(false);
      await onChanged();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      toast.error("সমস্যা: " + msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Button
        type="button"
        variant="default"
        onClick={() => setOpen(true)}
        className="h-10 gap-1.5 bg-amber-500 hover:bg-amber-600 text-white"
        title="Quickly Manage BMET"
      >
        <Zap className="h-4 w-4" /> Quickly Manage Bmet
      </Button>

      <Dialog
        open={open}
        onOpenChange={(v) => {
          setOpen(v);
          if (v && mode === "call") setDateQuery(todayIso());
          if (!v) reset();
        }}
      >
        <DialogContent className="max-w-5xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Quickly Manage BMET</DialogTitle>
          </DialogHeader>

          <RadioGroup
            value={mode}
            onValueChange={(v) => handleModeChange(v as Mode)}
            className="grid grid-cols-1 md:grid-cols-2 gap-1.5"
          >
            {OPTIONS.map((opt) => (
              <label
                key={opt.value}
                className={`flex items-start gap-2 rounded-md border px-2.5 py-1.5 cursor-pointer hover:bg-muted/40 ${mode === opt.value ? "border-primary bg-muted/30" : ""}`}
              >
                <RadioGroupItem value={opt.value} id={`qm-${opt.value}`} className="mt-0.5" />
                <div className="flex flex-col gap-0.5">
                  <span className="text-xs font-medium leading-tight">
                    <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-primary/15 text-primary text-[10px] font-bold mr-1 align-middle">{opt.serial}</span>
                    {opt.title}
                  </span>
                  <span className="text-[11px] text-muted-foreground leading-tight">{opt.sub}</span>
                </div>
              </label>
            ))}
          </RadioGroup>


          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-sm text-muted-foreground">
              {isCall ? (
                <span>
                  মোট <b className="text-foreground">{callStats.total}</b> জন Receive হয়েছে · কথা বাকি <b className="text-amber-600">{callStats.remaining}</b> জন
                </span>
              ) : (
                <span>মোট {list.length} টি রেকর্ড পাওয়া গেছে · সিলেক্টেড: {selected.size}</span>
              )}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              {isCall && (
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <Checkbox checked={onlyPending} onCheckedChange={(v) => setOnlyPending(Boolean(v))} />
                  শুধু বাকি/না-ধরা দেখাও
                </label>
              )}
              <DateInput
                value={dateQuery}
                onChange={(e) => setDateQuery(e.target.value)}
                className="w-full sm:w-40 text-sm"
                aria-label={isCall ? "Receive তারিখ সার্চ" : "এন্ট্রি তারিখ সার্চ"}
              />
              <Input
                value={nameQuery}
                onChange={(e) => setNameQuery(e.target.value)}
                placeholder="নাম সার্চ..."
                className="h-8 w-full sm:w-48 text-sm"
                title="নাম সার্চ"
              />
            </div>
          </div>


          <div className="border rounded-md overflow-x-auto max-h-[50vh] overflow-y-auto">
            <Table>
              <TableHeader className="sticky top-0 bg-background z-10">
                <TableRow>
                  {!isCall && (
                    <TableHead className="w-10">
                      <Checkbox
                        checked={allChecked ? true : (someChecked ? "indeterminate" : false)}
                        onCheckedChange={(v) => toggleAll(Boolean(v))}
                        aria-label="Select all"
                      />
                    </TableHead>
                  )}
                  <TableHead>{isCall ? "Receive তারিখ" : "Date"}</TableHead>
                  <TableHead>Passenger</TableHead>
                  {showAgent && <TableHead>Agent</TableHead>}
                  <TableHead>Passport</TableHead>
                  {showMobile && <TableHead>Mobile</TableHead>}
                  <TableHead>Country</TableHead>
                  {!isCall && <TableHead>Current Vendor</TableHead>}
                  {!isCall && <TableHead className="w-32">Cost Price</TableHead>}
                  {isCall ? <TableHead className="w-20">অবস্থা</TableHead> : <TableHead>Status</TableHead>}
                  {isCall && <TableHead className="text-right w-24">কল</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={emptyColSpan} className="text-center text-muted-foreground py-8">
                      কোনো রেকর্ড পাওয়া যায়নি
                    </TableCell>
                  </TableRow>
                ) : list.map((r) => {
                  const localMark = localCallMarks[r.id];
                  const callStatus = localMark?.status ?? String(r.call_status ?? "");
                  const lastCallDate = localMark?.last_call_date ?? r.last_call_date;
                  const mobile = String(r.mobile ?? "").trim();
                  const displayMobileColor = callStatus === "talked" ? "green" : callStatus === "no_answer" ? "red" : colorFor(mobile);
                  return (
                  <TableRow key={r.id} data-state={selected.has(r.id) ? "selected" : undefined}>
                    {!isCall && (
                      <TableCell>
                        <Checkbox
                          checked={selected.has(r.id)}
                          onCheckedChange={(v) => toggleOne(r.id, Boolean(v))}
                        />
                      </TableCell>
                    )}
                    <TableCell>{formatDate((isCall ? r.received_date : r.entry_date) as string | null)}</TableCell>
                    <TableCell className="font-medium">{String(r.passenger_name ?? "")}</TableCell>
                    {showAgent && <TableCell className="text-muted-foreground">{String(r.agency_sold ?? "")}</TableCell>}
                    <TableCell>{String(r.passport ?? "")}</TableCell>
                    {showMobile && (
                      <TableCell>
                        {mobile ? (
                          <a href={`tel:${mobile}`} className={`inline-flex items-center gap-1 hover:underline font-medium ${mobileColorTextClass(displayMobileColor) || "text-primary"}`}>
                            <Phone className="h-3.5 w-3.5" /> {mobile}
                          </a>
                        ) : (
                          <span className={mobileColorTextClass(displayMobileColor)}>{mobile}</span>
                        )}
                      </TableCell>
                    )}
                    <TableCell>{String(r.country_name ?? "")}</TableCell>
                    {!isCall && <TableCell>{String(r.vendor_bought ?? "")}</TableCell>}
                    {!isCall && (
                      <TableCell>
                        <Input
                          type="number"
                          inputMode="decimal"
                          min={0}
                          value={costPrices[r.id] ?? (r.cost_price ? String(r.cost_price) : "")}
                          onChange={(e) => setCostPrices((p) => ({ ...p, [r.id]: e.target.value }))}
                          className="h-8 w-28 text-sm"
                          placeholder="0"
                        />
                      </TableCell>
                    )}
                    {isCall ? (
                      <TableCell>
                        {callStatus === "talked" ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-green-100 text-green-700 px-1.5 py-0.5 text-[11px] font-medium dark:bg-green-900/40 dark:text-green-300" title={lastCallDate ? `কথা হয়েছে · ${formatDate(lastCallDate as string)}` : "কথা হয়েছে"}>
                            ✅{lastCallDate ? ` ${formatDate(lastCallDate as string)}` : ""}
                          </span>
                        ) : callStatus === "no_answer" ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-red-100 text-red-700 px-1.5 py-0.5 text-[11px] font-medium dark:bg-red-900/40 dark:text-red-300" title={lastCallDate ? `ধরেনি · ${formatDate(lastCallDate as string)}` : "ধরেনি"}>
                            📵{lastCallDate ? ` ${formatDate(lastCallDate as string)}` : ""}
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                    ) : (
                      <TableCell>{String(r.status ?? "")}</TableCell>
                    )}
                    {isCall && (
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            type="button"
                            size="icon"
                            variant="outline"
                            disabled={callingId === r.id}
                            onClick={() => markCall(r.id, "talked")}
                            className="h-8 w-8 text-green-700 border-green-300 hover:bg-green-50 dark:text-green-300 dark:border-green-800"
                            title="কথা হয়েছে"
                            aria-label="কথা হয়েছে"
                          >
                            <PhoneCall className="h-4 w-4" />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="outline"
                            disabled={callingId === r.id}
                            onClick={() => markCall(r.id, "no_answer")}
                            className="h-8 w-8 text-red-700 border-red-300 hover:bg-red-50 dark:text-red-300 dark:border-red-800"
                            title="ধরেনি"
                            aria-label="ধরেনি"
                          >
                            <PhoneOff className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    )}
                  </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          {!isCall && (
            <div className={`flex flex-col sm:flex-row gap-3 sm:items-end pt-2 border-t ${mode === "send" ? "sm:justify-between" : "sm:justify-end"}`}>
              {mode === "send" && (
                <div className="space-y-1.5 flex-1 max-w-md">
                  <Label className="text-sm font-medium">Vendor</Label>
                  <LookupSelect kind="vendor" value={vendor} onChange={setVendor} compact />
                </div>
              )}
              <div className="flex items-center gap-2">
                <label className="flex cursor-pointer items-center gap-1.5 rounded-md border border-primary/30 bg-primary/5 px-2 py-1.5 text-sm">
                  <input type="checkbox" className="h-4 w-4 accent-primary" checked={smsOn} onChange={(e) => setSmsOn(e.target.checked)} /> SMS
                </label>
                <Button variant="outline" onClick={() => setOpen(false)}>বাতিল</Button>
                <Button onClick={submit} disabled={saving || selected.size === 0 || (mode === "send" && !vendor)}>
                  {saving ? "প্রসেস হচ্ছে..." : currentOption.btn}
                </Button>
              </div>
            </div>
          )}

          {isCall && (
            <div className="flex justify-end pt-2 border-t">
              <Button variant="outline" onClick={() => setOpen(false)}>বন্ধ করুন</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
