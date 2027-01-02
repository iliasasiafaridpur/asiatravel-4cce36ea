import { dhakaToday } from "@/lib/today";
import { Secret, isSalaryExpense, salaryKey } from "@/lib/salary-privacy";
import { useEffect, useMemo, useRef, useState } from "react";
import { routeOnly, tripDatesLine } from "@/lib/trip";
import { resolveHandoverPassports } from "@/lib/handover-passports";
import { createFileRoute } from "@tanstack/react-router";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { DateInput } from "@/components/ui/date-input";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser, displayName } from "@/hooks/useCurrentUser";
import { toast } from "sonner";
import {
  Lock, AlertTriangle, TrendingUp, TrendingDown, Wallet, HandCoins, BookOpen,
} from "lucide-react";
import { formatDateTime, formatDate, isAdvancePayment } from "@/lib/modules";
import { HandoverLedgerInline } from "@/components/HandoverLedgerBook";
import { ReceiptReviewCard } from "@/components/ReceiptReviewCard";
import { PageWatermark } from "@/components/PageWatermark";
import { isCashMethod, isMdReceivedMethod, isVendorReceivedMethod, vendorExpenseHitsUserBalance, methodLabel, DISCOUNT_LABEL, handoverReducesBalance } from "@/lib/payment-methods";
import { cacheRead, isOffline, readModuleCache } from "@/lib/offline-cache";

export const Route = createFileRoute("/my-handover")({
  head: () => ({ meta: [
    { title: "আমার ক্যাশ হ্যান্ডওভার — Asia Travel" },
    { name: "description", content: "Asia Travel-এর কর্মীদের ক্যাশ হ্যান্ডওভার ও জমার বিবরণ।" },
    { property: "og:title", content: "আমার ক্যাশ হ্যান্ডওভার — Asia Travel" },
    { property: "og:description", content: "ক্যাশ হ্যান্ডওভার ও জমার বিবরণ।" },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: MyHandoverPage,
});

const today = () => dhakaToday();
const fmt = (n: number) => `৳ ${(n || 0).toLocaleString()}`;

type SvcDetail = {
  country?: string | null; route?: string | null; airline?: string | null;
  service_name?: string | null; flight_date?: string | null;
  bill?: number; vendor?: string | null; agent?: string | null; passport?: string | null; discount?: number;
  received?: number;
  vendor_price?: number; tracks_cost?: boolean;
  delivery_date?: string | null; has_delivery?: boolean;
  src_table?: string | null; src_id?: string | null;
};
type Receipt = {
  id: string; receipt_id?: string | null; amount: number;
  passenger_name?: string | null; entry_date: string; created_at?: string | null;
  service_table?: string | null; service_row_id?: string | null;
  service_type?: string | null;
  method?: string | null;
  source?: string | null;
  remarks?: string | null;
  discount?: number;
  svc?: SvcDetail;
};

const STATUS_EVENT_SOURCES = new Set(["status_event", "status_change", "status-delivery"]);
const isStatusEvent = (r: Receipt) =>
  STATUS_EVENT_SOURCES.has(String(r.source ?? "")) || String(r.method ?? "").toLowerCase() === "status";
const cleanStatusText = (text?: string | null) => String(text ?? "").replace(/^\s*status\s*:\s*/i, "").trim() || "Delivery";
const serviceKey = (r: Receipt) => r.service_table && r.service_row_id ? `${r.service_table}:${r.service_row_id}` : "";
type Expense = {
  id: string; expense_id?: string | null; amount: number;
  category: string; purpose?: string | null;
  entry_date: string; created_at?: string | null;
  linked_source_table?: string | null;
};

// Balance-neutral / non-cash vendor-ledger mirror rows (Opening Due, MD Sir
// Deposit, Vendor Received, Adjustment) never left this staff member's drawer,
// so they must be kept OUT of the cash-handover expense breakdown. Manual
// expenses (no linked_source_table) always count.
const expenseHitsBalance = (e: { category?: string | null; linked_source_table?: string | null }) =>
  e.linked_source_table === "vendor_ledger" ? vendorExpenseHitsUserBalance(e.category) : true;

// Module label per service table (matches MODULES schema).
const TABLE_LABELS: Record<string, string> = {
  tickets: "AIR TICKET",
  bmet_cards: "BMET কার্ড",
  saudi_visas: "সৌদি ভিসা",
  kuwait_visas: "কুয়েত ভিসা",
  others: "Other Service",
  agency_ledger: "Agency Ledger",
  extra_services: "Extra Service",
};

// Agency-ledger collective payments store service_type like
// "Service Receipt: <agent>" / "Agent Receipt: <agent>". The agent name is
// already shown in the name/first column, so just label it as an agency payment.
const cleanSvcType = (text?: string | null) => {
  const s = (text ?? "").trim();
  if (!s) return "";
  if (/^(?:Service Receipt|Agent Receipt|Customer\/Sub-Agent[^:]*)\s*:/i.test(s)) return "এজেন্সি পেমেন্ট";
  return s;
};

// Emoji icon per service table for the report's service-info block.

// Columns + mapper to pull full service/financial info per table (mirrors Handover Book).
const SVC_CONFIGS: Record<string, { cols: string; map: (r: Record<string, unknown>) => SvcDetail }> = {
  tickets: {
    cols: "id,airline,trip_road,flight_date,sold_price,vendor_bought,agency_sold,passport,discount_amount,cost_price,received,status",
    map: (r) => {
      const isBook = String(r.status ?? "").toUpperCase() === "BOOK";
      return {
        airline: r.airline as string, route: r.trip_road as string, flight_date: r.flight_date as string,
        bill: Number(r.sold_price ?? 0), vendor: isBook ? null : (r.vendor_bought as string),
        agent: r.agency_sold as string, passport: r.passport as string,
        discount: Number(r.discount_amount ?? 0), received: Number(r.received ?? 0), vendor_price: isBook ? 0 : Number(r.cost_price ?? 0),
        tracks_cost: !isBook, has_delivery: false,
      };
    },
  },
  bmet_cards: {
    cols: "id,country_name,sold_price,vendor_bought,agency_sold,passport,discount_amount,cost_price,received_amount,delivery_date",
    map: (r) => ({
      country: r.country_name as string, bill: Number(r.sold_price ?? 0), vendor: r.vendor_bought as string,
      agent: r.agency_sold as string, passport: r.passport as string, discount: Number(r.discount_amount ?? 0),
      received: Number(r.received_amount ?? 0),
      vendor_price: Number(r.cost_price ?? 0), tracks_cost: true, delivery_date: r.delivery_date as string, has_delivery: true,
    }),
  },
  saudi_visas: {
    cols: "id,sold_price,vendor_bought,agency_sold,passport,discount_amount,cost_price,received_amount,delivery_date",
    map: (r) => ({
      country: "Saudi Arabia", bill: Number(r.sold_price ?? 0), vendor: r.vendor_bought as string,
      agent: r.agency_sold as string, passport: r.passport as string, discount: Number(r.discount_amount ?? 0),
      received: Number(r.received_amount ?? 0),
      vendor_price: Number(r.cost_price ?? 0), tracks_cost: true, delivery_date: r.delivery_date as string, has_delivery: true,
    }),
  },
  kuwait_visas: {
    cols: "id,sold_price,vendor_bought,agency_sold,passport,discount_amount,cost_price,received,delivery_date",
    map: (r) => ({
      country: "Kuwait", bill: Number(r.sold_price ?? 0), vendor: r.vendor_bought as string,
      agent: r.agency_sold as string, passport: r.passport as string, discount: Number(r.discount_amount ?? 0),
      received: Number(r.received ?? 0),
      vendor_price: Number(r.cost_price ?? 0), tracks_cost: true, delivery_date: r.delivery_date as string, has_delivery: true,
    }),
  },
  others: {
    cols: "id,service_name,airline,trip_road,flight_date,country_route,sold_price,vendor_bought,agency_sold,passport,discount_amount,cost_price,received_amount,delivery_date",
    map: (r) => ({
      service_name: r.service_name as string, airline: r.airline as string, route: r.trip_road as string,
      flight_date: r.flight_date as string, country: r.country_route as string, bill: Number(r.sold_price ?? 0),
      vendor: r.vendor_bought as string, agent: r.agency_sold as string, passport: r.passport as string,
      discount: Number(r.discount_amount ?? 0), received: Number(r.received_amount ?? 0), vendor_price: Number(r.cost_price ?? 0), tracks_cost: true,
      delivery_date: r.delivery_date as string, has_delivery: true,
    }),
  },
  extra_services: {
    cols: "id,service_name,service_price,received_amount,discount_amount,vendor_cost,vendor_name,agency_sold,passport,source_table,source_id",
    map: (r) => ({
      service_name: r.service_name as string, bill: Number(r.service_price ?? 0),
      received: Number(r.received_amount ?? 0), discount: Number(r.discount_amount ?? 0),
      vendor: r.vendor_name as string, vendor_price: Number(r.vendor_cost ?? 0),
      agent: r.agency_sold as string, passport: r.passport as string,
      tracks_cost: true, has_delivery: false,
      src_table: (r.source_table as string | null) ?? null, src_id: (r.source_id as string | null) ?? null,
    }),
  },
  agency_ledger: {
    cols: "id,country_route,agent_name,passport,total_bill,discount_amount,received_amount,service_type,source_table,source_id",
    map: (r) => ({
      service_name: TABLE_LABELS[r.service_type as string] || undefined,
      // Agency ledger has NO vendor of its own — the agency is the customer.
      // The real vendor lives in the underlying source job; keep vendor null
      // here and let resolveAgencyVendors() fill in the true vendor name.
      country: r.country_route as string, bill: Number(r.total_bill ?? 0), vendor: null,
      agent: r.agent_name as string, passport: r.passport as string, discount: Number(r.discount_amount ?? 0), received: Number(r.received_amount ?? 0), tracks_cost: false, has_delivery: false,
      src_table: (r.source_table as string | null) ?? null, src_id: (r.source_id as string | null) ?? null,
    }),
  },
};

// পূর্বেই সম্পূর্ণ পরিশোধ (বাকি নেই) কিনা যাচাই করতে source row-এর প্রকৃত
// received amount ব্যবহার করা হয়। booking-এর সময় সরাসরি জমা করা টাকার কোনো
// আলাদা receipt থাকে না, তাই শুধু receipt দিয়ে হিসাব করলে ভুল হয়।
const svcRealDue = (svc?: SvcDetail | null) => {
  const bill = Number(svc?.bill ?? 0);
  if (bill <= 0) return 0;
  return Math.max(0, bill - Number(svc?.received ?? 0) - Number(svc?.discount ?? 0));
};

// Resolve the true vendor name (and cost) for agency_ledger service rows from
// their underlying source job, so the "V:" line shows the actual vendor.
async function resolveAgencyVendors(svcMap: Record<string, SvcDetail>) {
  const bySrc: Record<string, Array<{ key: string; id: string }>> = {};
  for (const [key, detail] of Object.entries(svcMap)) {
    if (key.startsWith("agency_ledger:") && detail.src_table && detail.src_id) {
      (bySrc[detail.src_table] ??= []).push({ key, id: detail.src_id });
    }
  }
  if (Object.keys(bySrc).length === 0) return;
  await Promise.all(
    Object.entries(bySrc).map(async ([tbl, refs]) => {
      const vField = tbl === "extra_services" ? "vendor_name" : "vendor_bought";
      const cField = tbl === "extra_services" ? "vendor_cost" : "cost_price";
      const ids = Array.from(new Set(refs.map((r) => r.id)));
      const { data } = await supabase
        .from(tbl as never)
        .select(`id,${vField},${cField}`)
        .in("id", ids);
      const map: Record<string, { vendor: string | null; cost: number }> = {};
      for (const row of (data ?? []) as Array<Record<string, unknown>>) {
        map[String(row.id)] = { vendor: (row[vField] as string | null) ?? null, cost: Number(row[cField] ?? 0) };
      }
      for (const ref of refs) {
        const src = map[ref.id];
        const info = svcMap[ref.key];
        if (src && info && src.vendor) {
          info.vendor = src.vendor;
          info.vendor_price = src.cost;
          info.tracks_cost = true;
        }
      }
    }),
  );
}

// Build the secondary line: module/service name, country, then ticket details.
function svcLine(rec: Receipt): string {
  const tbl = rec.service_table ?? "";
  const svc = rec.svc ?? {};
  const bits: string[] = [];
  const label = svc.service_name || cleanSvcType(rec.service_type) || TABLE_LABELS[tbl] || "Service";
  if (label) bits.push(label);
  if (svc.country) bits.push(String(svc.country));
  if (svc.airline) bits.push(String(svc.airline));
  if (svc.route) bits.push(routeOnly(String(svc.route)));
  const dl = tripDatesLine(svc.route, svc.flight_date);
  if (dl) bits.push(dl);
  return bits.join(" · ");
}

const partyKey = (name?: string | null) => String(name ?? "").trim().replace(/[\s\-_,.]+/g, " ").toLowerCase();

const withoutTotalAgencyStatusRows = (rows: Receipt[], totalAgents: Set<string>) =>
  rows.filter((rec) => {
    if (!isStatusEvent(rec)) return true;
    const agent = partyKey(rec.svc?.agent);
    return !(agent && totalAgents.has(agent));
  });

// আমাদের পক্ষে নেট: vendor-এর ক্ষেত্রে অ্যাডভান্স (ভেন্ডর আমাদের কাছে ঋণী), agency-র ক্ষেত্রে বকেয়া।
const netOf = (kind: "vendor" | "agency", b: { due: number; advance: number }) =>
  kind === "vendor" ? b.advance - b.due : b.due - b.advance;

// সর্বশেষ Submit to MD-এর Balance Note remarks থেকে প্রতিটি পার্টির তখনকার "Current balance" পড়ে।
const parseBalanceNoteRemarks = (text: string) => {
  const vendor: Record<string, { due: number; advance: number }> = {};
  const agency: Record<string, { due: number; advance: number }> = {};
  let kind: "vendor" | "agency" | null = null;
  for (const raw of (text || "").split("\n")) {
    const line = raw.trim();
    if (/^vendor\s*:/i.test(line)) { kind = "vendor"; continue; }
    if (/^agency\s*:/i.test(line)) { kind = "agency"; continue; }
    const m = /^(.+?):\s*(?:opening balance|current balance)-(.*)$/.exec(line);
    if (!m || !kind) continue;
    // "opening ... Current balance-..." লাইনে আসল current অংশটুকুই নিতে হবে।
    const ci = m[2].search(/Current balance-/i);
    const seg = (ci >= 0 ? m[2].slice(ci + "Current balance-".length) : m[2]).replace(/\(.*\)\s*$/, "");
    const dueM = /Due\s*(-?[\d,]+)\/-/.exec(seg);
    const advM = /Adv\s*(-?[\d,]+)\/-/.exec(seg);
    if (!dueM && !advM) continue;
    (kind === "vendor" ? vendor : agency)[m[1].trim()] = {
      due: dueM ? Number(dueM[1].replace(/,/g, "")) : 0,
      advance: advM ? Number(advM[1].replace(/,/g, "")) : 0,
    };
  }
  return { vendor, agency };
};

// Balance Note-এর ভেন্ডর/এজেন্সি লিস্ট — প্রতিটি সারিতে চেকবক্স + Due/Adv ব্যালেন্স।
function BalanceList({ title, rows, checkedSet, onToggle, loading, kind, openingMap }: {
  title: string;
  rows: { name: string; due: number; advance: number }[];
  checkedSet: Set<string>;
  onToggle: (name: string, on: boolean) => void;
  loading: boolean;
  kind: "vendor" | "agency";
  openingMap?: Record<string, { due: number; advance: number }> | null;
}) {
  return (
    <div className="rounded-md border overflow-hidden">
      <div className="px-2 py-1 text-[11px] font-semibold border-b bg-muted/40">{title}</div>
      <div className="max-h-40 overflow-y-auto">
        {loading ? (
          <div className="px-2 py-2 text-[11px] text-muted-foreground">লোড হচ্ছে…</div>
        ) : rows.length === 0 ? (
          <div className="px-2 py-2 text-[11px] text-muted-foreground">কোনো তথ্য নেই</div>
        ) : (
          rows.map((r) => (
            <label key={r.name} className="flex items-center justify-between gap-2 px-2 py-1 text-xs border-b last:border-b-0 cursor-pointer hover:bg-muted/40">
              <span className="flex items-center gap-1.5 min-w-0">
                <Checkbox className="h-3.5 w-3.5 shrink-0" checked={checkedSet.has(r.name)} onCheckedChange={(v) => onToggle(r.name, v === true)} />
                <span className="truncate">{r.name}</span>
              </span>
              <span className="tabular-nums shrink-0 text-[11px] whitespace-nowrap">
                <span className="text-muted-foreground">Due </span>{fmt(r.due)}
                <span className="text-muted-foreground"> · Adv </span>{fmt(r.advance)}
                {openingMap && openingMap[r.name] && (
                  <span className="font-medium text-rose-600">
                    {" "}({fmt(netOf(kind, r) - netOf(kind, openingMap[r.name]))}/-)
                  </span>
                )}
              </span>
            </label>
          ))
        )}
      </div>
    </div>
  );
}

function MyHandoverPage() {
  const { user, profile } = useCurrentUser();
  const [closingDate, setClosingDate] = useState(today());
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [totalAgents, setTotalAgents] = useState<Set<string>>(new Set());
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [cash, setCash] = useState("");
  const [remarks, setRemarks] = useState("");
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [recByService, setRecByService] = useState<Record<string, Receipt[]>>({});
  // ---- Balance Note (Submit to MD-এর Remarks-এ) ----
  const [balanceNoteOn, setBalanceNoteOn] = useState(false);
  const [openingBalOn, setOpeningBalOn] = useState(false);
  const [vendorBals, setVendorBals] = useState<{ name: string; due: number; advance: number }[]>([]);
  const [agentBals, setAgentBals] = useState<{ name: string; due: number; advance: number }[]>([]);
  const [balsLoading, setBalsLoading] = useState(false);
  const [checkedVendors, setCheckedVendors] = useState<Set<string>>(new Set());
  const [checkedAgents, setCheckedAgents] = useState<Set<string>>(new Set());
  // Opening balance: সর্বশেষ Submit to MD-এর পরে প্রতিটি vendor/agency-র ব্যালেন্স (DB RPC থেকে)।
  const [openingMaps, setOpeningMaps] = useState<{
    vendor: Record<string, { due: number; advance: number }>;
    agency: Record<string, { due: number; advance: number }>;
  } | null>(null);
  const [openingDate, setOpeningDate] = useState<string | null>(null); // null = লোড হয়নি, "" = কোনো Submit-ই হয়নি
  const [openingLoading, setOpeningLoading] = useState(false);
  const balsTried = useRef(false);
  const openingTried = useRef(false);

  // When navigated from "MD-কে পাঠানো" list, highlight the target handover card.
  useEffect(() => {
    if (!user?.id) return;
    const targetId = sessionStorage.getItem("highlight-handover");
    if (!targetId) return;
    sessionStorage.removeItem("highlight-handover");
    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      window.dispatchEvent(new CustomEvent("ledger-highlight-handover", { detail: targetId }));
      const found = document.getElementById(`handover-card-${targetId}`);
      if (found || tries > 12) clearInterval(timer);
    }, 600);
    return () => clearInterval(timer);
  }, [user?.id]);


  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    (async () => {
      setLoading(true);

      // ---- OFFLINE: hydrate everything from the saved snapshot (off_ / cache_v2_) ----
      if (isOffline()) {
        const allRec = (cacheRead<Receipt[]>("payment_receipts") ?? []);
        const totalAgentSet = new Set(
          (cacheRead<Array<{ name?: string | null; settle_mode?: string | null }>>("agents") ?? [])
            .filter((a) => (a.settle_mode ?? "total") === "total")
            .map((a) => partyKey(a.name))
            .filter(Boolean),
        );

        const allExp = (cacheRead<Expense[]>("cash_expenses") ?? []) as (Expense & {
          spent_by?: string | null; handover_id?: string | null;
        })[];
        // Mirror the live filters against the cached rows.
        const recs = allRec.filter((row) => {
          const x = row as Receipt & {
            received_by?: string | null; approval_status?: string | null; handover_id?: string | null;
          };
          return (
            x.received_by === user.id &&
            x.approval_status === "pending_md" &&
            (x.entry_date ?? "") <= closingDate &&
            !x.handover_id &&
            String(x.source ?? "") !== "discount" &&
            String(x.method ?? "").toLowerCase() !== "discount"
          );
        }).sort((a, b) => {
          const d = (b.entry_date ?? "").localeCompare(a.entry_date ?? "");
          return d !== 0 ? d : (b.created_at ?? "").localeCompare(a.created_at ?? "");
        });
        const exps = allExp.filter((x) =>
          x.spent_by === user.id && (x.entry_date ?? "") <= closingDate && !x.handover_id,
        ).filter(expenseHitsBalance);

        // Enrich receipts with service info from the module snapshots.
        const svcByTable: Record<string, Set<string>> = {};
        for (const rec of recs) {
          if (!rec.service_table || !rec.service_row_id) continue;
          if (!SVC_CONFIGS[rec.service_table]) continue;
          (svcByTable[rec.service_table] ??= new Set()).add(rec.service_row_id);
        }
        const svcMap: Record<string, SvcDetail> = {};
        for (const [tbl, ids] of Object.entries(svcByTable)) {
          const cfg = SVC_CONFIGS[tbl];
          const rows = readModuleCache(tbl);
          for (const row of rows as Array<Record<string, unknown>>) {
            if (ids.has(String(row.id))) svcMap[`${tbl}:${String(row.id)}`] = cfg.map(row);
          }
        }
        await resolveAgencyVendors(svcMap);
        const passports = await resolveHandoverPassports(Object.keys(svcMap), async (table, ids) =>
          (readModuleCache(table) as Record<string, unknown>[]).filter(row => ids.includes(String(row.id))),
        );
        for (const [key, passport] of Object.entries(passports)) {
          const info = svcMap[key];
          if (info && passport) info.passport = passport;
        }
        for (const rec of recs) {
          const k = rec.service_table && rec.service_row_id ? `${rec.service_table}:${rec.service_row_id}` : "";
          rec.svc = k ? svcMap[k] : undefined;
          rec.discount = rec.svc?.discount ?? 0;
        }

        // Build পূর্বের জমা / বাকি history from the full cached receipts.
        const byService: Record<string, Receipt[]> = {};
        for (const row of allRec) {
          if (!row.service_table || !row.service_row_id) continue;
          if (String(row.source ?? "") === "discount") continue;
          const k = `${row.service_table}:${row.service_row_id}`;
          if (svcByTable[row.service_table]?.has(row.service_row_id)) {
            (byService[k] ??= []).push(row);
          }
        }

        if (cancelled) return;
        setRecByService(byService);
        setTotalAgents(totalAgentSet);
        setReceipts(withoutTotalAgencyStatusRows(recs, totalAgentSet));
        setExpenses(exps);
        setLoading(false);
        return;
      }

      const [r, e, ag] = await Promise.all([
        supabase
          .from("payment_receipts")
          .select("id,receipt_id,amount,passenger_name,entry_date,created_at,service_table,service_row_id,service_type,method,source,remarks")
          .eq("received_by", user.id)
          .eq("approval_status", "pending_md")
          .lte("entry_date", closingDate)
          .is("handover_id", null)
          .not("source", "eq", "discount")
          .not("method", "ilike", "discount")
          .order("entry_date", { ascending: false })
          .order("created_at", { ascending: false }),
        supabase
          .from("cash_expenses")
          .select("id,expense_id,amount,category,purpose,entry_date,created_at,linked_source_table,linked_source_id")
          .eq("spent_by", user.id)
          .lte("entry_date", closingDate)
          .is("handover_id", null)
          .order("entry_date", { ascending: false })
          .order("created_at", { ascending: false }),
        supabase
          .from("agents")
          .select("name,settle_mode")
          .eq("settle_mode", "total"),
      ]);
      if (cancelled) return;
      if (r.error) toast.error(r.error.message);
      if (e.error) toast.error(e.error.message);
      const recs = ((r.data ?? []) as unknown) as Receipt[];

      // Enrich each receipt with full service/financial info from its underlying service row.
      const svcByTable: Record<string, Set<string>> = {};
      for (const rec of recs) {
        if (!rec.service_table || !rec.service_row_id) continue;
        if (!SVC_CONFIGS[rec.service_table]) continue;
        svcByTable[rec.service_table] ??= new Set();
        svcByTable[rec.service_table].add(rec.service_row_id);
      }
      const svcMap: Record<string, SvcDetail> = {};
      await Promise.all(
        Object.entries(svcByTable).map(async ([tbl, ids]) => {
          const cfg = SVC_CONFIGS[tbl];
          const { data } = await supabase
            .from(tbl as never)
            .select(cfg.cols)
            .in("id", Array.from(ids));
          for (const row of (data ?? []) as Array<Record<string, unknown>>) {
            svcMap[`${tbl}:${String(row.id)}`] = cfg.map(row);
          }
        })
      );
      await resolveAgencyVendors(svcMap);
      const passports = await resolveHandoverPassports(Object.keys(svcMap), async (table, ids, columns) => {
        const { data, error } = await supabase.from(table as never).select(columns).in("id", ids);
        if (error) { toast.error("পাসপোর্টের তথ্য লোড হয়নি: " + error.message); return []; }
        return (data ?? []) as unknown as Record<string, unknown>[];
      });
      for (const [key, passport] of Object.entries(passports)) {
        const info = svcMap[key];
        if (info && passport) info.passport = passport;
      }
      for (const rec of recs) {
        const k = rec.service_table && rec.service_row_id ? `${rec.service_table}:${rec.service_row_id}` : "";
        rec.svc = k ? svcMap[k] : undefined;
        rec.discount = rec.svc?.discount ?? 0;
      }

      // Load ALL receipts for each service row so we can show পূর্বের জমা / বাকি (paid history).
      const byService: Record<string, Receipt[]> = {};
      const entries = Object.entries(svcByTable);
      if (entries.length > 0) {
        await Promise.all(
          entries.map(async ([tbl, ids]) => {
            const { data } = await supabase
              .from("payment_receipts")
              .select("id,receipt_id,amount,passenger_name,entry_date,created_at,service_table,service_row_id,service_type,method,source,remarks")
              .eq("service_table", tbl)
              .in("service_row_id", Array.from(ids))
              .not("source", "eq", "discount");
            for (const row of ((data ?? []) as unknown as Receipt[])) {
              if (!row.service_table || !row.service_row_id) continue;
              (byService[`${row.service_table}:${row.service_row_id}`] ??= []).push(row);
            }
          })
        );
      }
      setRecByService(byService);


      const totalAgentSet = new Set(
        (((ag?.data ?? []) as Array<{ name?: string | null }>))
          .map((a) => partyKey(a.name))
          .filter(Boolean),
      );
      setTotalAgents(totalAgentSet);
      setReceipts(withoutTotalAgencyStatusRows(recs, totalAgentSet));
      setExpenses((((e.data ?? []) as unknown) as Expense[]).filter(expenseHitsBalance));
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [user?.id, closingDate, reloadTick]);

  // Only Cash counts as the staff's physical cash. Non-cash goes to MD directly.
  const totalReceived = receipts.reduce((s, r) => s + (isCashMethod(r.method) ? Number(r.amount || 0) : 0), 0);
  const totalMdReceived = receipts.reduce((s, r) => s + (isMdReceivedMethod(r.method) ? Number(r.amount || 0) : 0), 0);
  const totalVendorReceived = receipts.reduce((s, r) => s + (isVendorReceivedMethod(r.method) ? Number(r.amount || 0) : 0), 0);
  const totalExpense = expenses.reduce((s, r) => s + Number(r.amount || 0), 0);
  // Item counts that MATCH each amount bucket (avoid showing the mixed
  // visible-receipt count under the cash-only chip).
  const moneyRow = (r: Receipt) => !isStatusEvent(r) && Number(r.amount || 0) > 0;
  const cashCount = receipts.filter((r) => moneyRow(r) && isCashMethod(r.method)).length;
  const mdCount = receipts.filter((r) => moneyRow(r) && isMdReceivedMethod(r.method)).length;
  // Discount lives on the service ROW; each receipt for that row carries the same
  // value. Count once per service row so multi-installment bookings don't inflate it.
  const totalDiscount = (() => {
    const seen = new Set<string>();
    let sum = 0;
    for (const r of receipts) {
      const k = serviceKey(r);
      if (!k) { sum += Number(r.discount || 0); continue; }
      if (seen.has(k)) continue;
      seen.add(k);
      sum += Number(r.discount || 0);
    }
    return sum;
  })();
  const netCash = totalReceived - totalExpense;
  const moneyServiceKeys = useMemo(() => new Set(
    receipts.filter((r) => !isStatusEvent(r) && Number(r.amount || 0) > 0).map(serviceKey).filter(Boolean)
  ), [receipts]);

  // ---- Balance Note: vendor/agency current balance লিস্ট + ওপেনিং ব্যালেন্স ----
  useEffect(() => {
    if (!balanceNoteOn || balsTried.current || isOffline()) return;
    balsTried.current = true;
    setBalsLoading(true);
    (async () => {
      try {
        const [v, a] = await Promise.all([
          supabase.rpc("get_vendor_balances" as never),
          supabase.rpc("get_agent_balances" as never),
        ]);
        if (v.error || a.error) {
          toast.error("Balance Note লোড করা যায়নি");
          return;
        }
        const map = (rows: unknown, nameKey: string) =>
          (((rows ?? []) as Array<Record<string, unknown>>))
            .map((r) => ({ name: String(r[nameKey] ?? "").trim(), due: Number(r.balance_due ?? 0), advance: Number(r.advance_balance ?? 0) }))
            .filter((r) => r.name)
            .sort((x, y) => x.name.localeCompare(y.name));
        setVendorBals(map(v.data, "vendor_name"));
        setAgentBals(map(a.data, "agent_name"));
      } catch {
        toast.error("Balance Note লোড করা যায়নি");
      } finally {
        setBalsLoading(false);
      }
    })();
  }, [balanceNoteOn]);

  // Opening balance: সর্বশেষ Submit to MD-এর সময়ের "Current balance" (ওই হ্যান্ডওভারের Balance Note remarks থেকে;
  // remarks-এ না থাকা পার্টির জন্য DB RPC-এর as-of হিসাব ফলব্যাক)।
  useEffect(() => {
    if (!openingBalOn || openingTried.current || openingMaps || openingLoading) return;
    openingTried.current = true;
    setOpeningLoading(true);
    (async () => {
      try {
        const { data: lastHand, error: handErr } = await supabase
          .from("cash_handovers")
          .select("closing_date, entry_date, remarks")
          .in("status", ["pending", "approved"])
          .order("closing_date", { ascending: false })
          .limit(1);
        if (handErr) throw new Error(handErr.message);
        const row = (lastHand?.[0] ?? null) as { closing_date?: string | null; entry_date?: string | null; remarks?: string | null } | null;
        const asof = String(row?.closing_date || row?.entry_date || "");
        if (!asof) {
          // কোনো Submit to MD-ই হয়নি → ওপেনিং = বর্তমান ব্যালেন্স (পার্থক্য 0)
          setOpeningDate("");
          return;
        }
        const { data: asofRows, error: asofErr } = await supabase.rpc("get_party_balances_asof" as never, { p_asof: asof } as never);
        if (asofErr) throw new Error(asofErr.message);
        const vendor: Record<string, { due: number; advance: number }> = {};
        const agency: Record<string, { due: number; advance: number }> = {};
        for (const r of ((asofRows ?? []) as Array<Record<string, unknown>>)) {
          const name = String(r.party_name ?? "").trim();
          if (!name) continue;
          const entry = { due: Number(r.balance_due ?? 0), advance: Number(r.advance_balance ?? 0) };
          if (String(r.party_kind ?? "") === "agency") agency[name] = entry;
          else vendor[name] = entry;
        }
        // সর্বশেষ Submit-এর Balance Note-এ লেখা "Current balance"-ই আসল ওপেনিং — ওভাররাইড করে।
        const parsed = parseBalanceNoteRemarks(String(row?.remarks ?? ""));
        setOpeningMaps({
          vendor: { ...vendor, ...parsed.vendor },
          agency: { ...agency, ...parsed.agency },
        });
        setOpeningDate(asof);
      } catch {
        toast.error("Opening balance লোড করা যায়নি");
      } finally {
        setOpeningLoading(false);
      }
    })();
  }, [openingBalOn, openingMaps, openingLoading]);

  // Remarks লাইন: "নাম: opening balance-Due X/- Adv Y/- Current balance-Due X/- Adv Y/- (পার্থক্য/-)"
  const balanceNote = useMemo(() => {
    if (!balanceNoteOn) return "";
    const parts = (b: { due: number; advance: number }) => {
      const arr: string[] = [];
      if (Math.round(b.due) !== 0) arr.push(`Due ${Math.round(b.due)}/-`);
      if (Math.round(b.advance) !== 0) arr.push(`Adv ${Math.round(b.advance)}/-`);
      return arr.length ? arr.join(" ") : "0/-";
    };
    // আমাদের পক্ষে নেট: vendor-এর ক্ষেত্রে অ্যাডভান্স (ভেন্ডর আমাদের কাছে ঋণী), agency-র ক্ষেত্রে বকেয়া।
    const net = (kind: "vendor" | "agency", b: { due: number; advance: number }) =>
      kind === "vendor" ? b.advance - b.due : b.due - b.advance;
    const line = (kind: "vendor" | "agency", name: string, cur: { due: number; advance: number }) => {
      const open = openingDate === "" ? cur : openingMaps?.[kind]?.[name] ?? null;
      if (openingBalOn && open) {
        const diff = Math.round(net(kind, cur) - net(kind, open));
        return `${name}: opening balance-${parts(open)} Current balance-${parts(cur)} (${diff}/-)`;
      }
      return `${name}: current balance-${parts(cur)}`;
    };
    const lines: string[] = [];
    const vendorRows = vendorBals.filter((v) => checkedVendors.has(v.name));
    const agentRows = agentBals.filter((a) => checkedAgents.has(a.name));
    if (vendorRows.length) {
      lines.push("Vendor :");
      for (const v of vendorRows) lines.push(line("vendor", v.name, v));
    }
    if (agentRows.length) {
      lines.push("Agency :");
      for (const a of agentRows) lines.push(line("agency", a.name, a));
    }
    return lines.join("\n");
  }, [balanceNoteOn, openingBalOn, openingDate, openingMaps, vendorBals, agentBals, checkedVendors, checkedAgents]);

  // Textarea-এ Balance Note + নিজের লেখা একসাথে দেখায়; এডিট করলে নোট ছাড়া অংশটি ম্যানুয়াল হিসেবে থাকে।
  const finalRemarks = useMemo(() => [balanceNote, remarks].filter((s) => s.trim()).join("\n"), [balanceNote, remarks]);
  const stripNote = (val: string) => {
    if (!balanceNote) return val;
    if (val.startsWith(balanceNote)) return val.slice(balanceNote.length).replace(/^\n/, "");
    const i = val.indexOf(balanceNote);
    if (i === -1) return val;
    return (val.slice(0, i) + val.slice(i + balanceNote.length)).replace(/^\n+|\n+$/g, "");
  };
  const visibleReceipts = useMemo(
    () => receipts.filter((r) => {
      if (!isStatusEvent(r)) return true;
      // status event = ডেলিভারি নোট। একই service-এ টাকা receive হলে সেটি দেখাবে।
      if (moneyServiceKeys.has(serviceKey(r))) return false;
      // সম্পূর্ণ পরিশোধ হলেও delivery-এর আগে payment নেওয়া থাকলে সেটি Advance।
      // সেই Advance কাজের delivery event Cash Handover-এ অবশ্যই রাখতে হবে।
      const key = serviceKey(r);
      const hadAdvance = Boolean(r.svc?.delivery_date) && (recByService[key] ?? []).some(
        (payment) => !isStatusEvent(payment) && isAdvancePayment(payment.entry_date, r.svc?.delivery_date),
      );
      if (svcRealDue(r.svc) <= 0.005 && !hadAdvance) return false;
      return true;
    }),
    [receipts, moneyServiceKeys, recByService]
  );

  // মোটের উপর হিসাবের agency (যেমন Jahangir QA): প্রতিটি passenger আলাদা করে
  // receive দেখাবে না — passbook-এর মতো agency-র নামে এক লাইনে মোট received
  // দেখাবে (total bill হিসাব), ঠিক total-mode vendor-এর মতো।
  const agencyOf = (r: Receipt): string => {
    const a = String(r.svc?.agent ?? "").trim();
    if (a) return a;
    const m = String(r.service_type ?? "").match(/Receipt:\s*(.+)$/i);
    return m ? m[1].trim() : "";
  };
  const isTotalAgencyPay = (r: Receipt) =>
    String(r.source ?? "") === "agency_ledger_payment" && totalAgents.has(partyKey(agencyOf(r)));

  const incomeItems = useMemo(() => {
    type Item =
      | { kind: "receipt"; key: string; r: Receipt }
      | { kind: "agency"; key: string; agency: string; amount: number; count: number; method?: string | null; cat: "cash" | "md" | "vendor" };
    const items: Item[] = [];
    const groups = new Map<string, { agency: string; amount: number; count: number; method?: string | null; cat: "cash" | "md" | "vendor" }>();
    for (const r of visibleReceipts) {
      if (isTotalAgencyPay(r)) {
        const agency = agencyOf(r);
        const cat = isVendorReceivedMethod(r.method) ? "vendor" : isMdReceivedMethod(r.method) ? "md" : "cash";
        const key = `${agency}|${cat}`;
        const g = groups.get(key) ?? { agency, amount: 0, count: 0, method: r.method, cat };
        g.amount += Number(r.amount || 0);
        g.count += 1;
        groups.set(key, g);
      } else {
        items.push({ kind: "receipt", key: r.id, r });
      }
    }
    for (const [key, g] of groups) items.push({ kind: "agency", key, ...g });
    return items;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleReceipts, totalAgents]);


  const submit = async () => {
    const cashText = cash.trim();
    const amt = Number(cashText);
    if (cashText === "" || !Number.isFinite(amt) || amt < 0) return toast.error("সঠিক টাকার পরিমাণ দিন");
    if (receipts.length + expenses.length === 0) return toast.error("এই closing date পর্যন্ত handover করার মতো কোনো pending আয়/খরচ নেই");
    setSaving(true);
    const { error } = await supabase.rpc("submit_handover" as never, {
      _submitted_amount: amt,
      _closing_date: closingDate,
      _remarks: finalRemarks || null,
    } as never);
    if (error) {
      setSaving(false);
      return toast.error(error.message);
    }
    toast.success("Handover submitted. Awaiting MD approval.");
    setSaving(false);
    setCash("");
    setRemarks("");
    setCheckedVendors(new Set());
    setCheckedAgents(new Set());
    setOpeningBalOn(false);
    setReloadTick((t) => t + 1);
  };

  const declared = Number(cash) || 0;
  const variance = declared - netCash;

  return (
    <div className="relative z-10 container mx-auto p-3 sm:p-5 space-y-4 max-w-7xl">
      <ReceiptReviewCard onChanged={() => setReloadTick((t) => t + 1)} />
      <PageWatermark text="HANDOVER HISTORY" size="sm" />
      {/* Header */}
      <div className="flex items-center gap-3 pb-2 border-b">
        <div className="h-10 w-10 rounded-lg bg-sky-500/15 flex items-center justify-center">
          <HandCoins className="h-5 w-5 text-sky-400" />
        </div>
        <div className="min-w-0">
          <h1 className="text-lg sm:text-xl font-bold">আমার ক্যাশ হিসাব</h1>
          <p className="text-xs text-muted-foreground">নিজের পেমেন্ট/ডেলিভারি হিসাব MD-কে পাঠানো ও হিস্টোরি</p>
        </div>
      </div>

      {/* Metric chips */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <div className="rounded-lg border bg-emerald-500/10 p-3">
          <div className="flex items-center gap-1 text-[10px] uppercase text-emerald-600 dark:text-emerald-400">
            <TrendingUp className="h-3 w-3" /> নগদ আয়
          </div>
          <div className="text-base font-semibold tabular-nums mt-1">{fmt(totalReceived)}</div>
              <div className="text-[10px] text-muted-foreground">{cashCount} নগদ এন্ট্রি</div>
          {totalMdReceived > 0 && (
            <div className="text-[10px] text-sky-600 dark:text-sky-400 mt-0.5">MD রিসিভ: {fmt(totalMdReceived)} ({mdCount})</div>
          )}
          {totalVendorReceived > 0 && (
            <div className="text-[10px] text-orange-600 dark:text-orange-400 mt-0.5">Vendor Rece: {fmt(totalVendorReceived)}</div>
          )}
        </div>
        <div className="rounded-lg border bg-rose-500/10 p-3">
          <div className="flex items-center gap-1 text-[10px] uppercase text-rose-600 dark:text-rose-400">
            <TrendingDown className="h-3 w-3" /> ব্যয়
          </div>
          <div className="text-base font-semibold tabular-nums mt-1">{fmt(totalExpense)}</div>
          <div className="text-[10px] text-muted-foreground">{expenses.length} expense</div>
        </div>
        <div className="rounded-lg border bg-amber-500/10 p-3">
          <div className="text-[10px] uppercase text-amber-600 dark:text-amber-400">ডিসকাউন্ট</div>
          <div className="text-base font-semibold tabular-nums mt-1">{fmt(totalDiscount)}</div>
          <div className="text-[10px] text-muted-foreground">ক্যাশ নয় — শুধু নোট</div>
        </div>
        <div className="rounded-lg border bg-primary/10 p-3">
          <div className="flex items-center gap-1 text-[10px] uppercase text-primary">
            <Wallet className="h-3 w-3" /> Net Cash
          </div>
          <div className="text-base font-semibold tabular-nums mt-1">{fmt(netCash)}</div>
          <div className="text-[10px] text-muted-foreground">আয় − ব্যয়</div>
        </div>
      </div>

      {/* Submit Handover */}
      <Card>
        <CardContent className="p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Lock className="h-4 w-4" /> MD-কে হিসাব পাঠান
          </div>
          <p className="text-xs text-muted-foreground">
            আপনার আইডির pending পেমেন্ট, delivery ও delivery but due — Submit to MD দিলে Kaium Khan-এর MD panel-এ যাবে।
          </p>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">Closing Date</Label>
              <DateInput value={closingDate} onChange={(e) => setClosingDate(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">Physical Cash Counted (৳) *</Label>
              <Input
                type="number"
                inputMode="numeric"
                placeholder={String(netCash || 0)}
                value={cash}
                onChange={(e) => setCash(e.target.value)}
              />
            </div>
          </div>

          {/* Income detail */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <div className="rounded-lg border">
              <div className="px-3 py-2 text-xs font-semibold border-b bg-muted/30">
                আয়/ডেলিভারি বিবরণ — {incomeItems.length}
              </div>
              <div className="max-h-48 overflow-y-auto text-sm">
                {loading ? (
                  <div className="p-3 text-muted-foreground">লোড হচ্ছে…</div>
                ) : incomeItems.length === 0 ? (
                  <div className="p-3 text-muted-foreground">কোনো pending receipt নেই</div>
                ) : (
                  incomeItems.map((it, idx) => {
                    if (it.kind === "agency") {
                      const vendorRecv = it.cat === "vendor";
                      const mdRecv = it.cat === "md";
                      return (
                      <div key={it.key} className={`flex items-center justify-between gap-2 px-3 py-1.5 border-b last:border-b-0 row-tint-${idx % 4}`}>
                        <div className="min-w-0">
                          <div className="text-sm truncate font-medium">{it.agency}</div>
                          <div className="text-xs text-muted-foreground truncate">
                            এজেন্সি (মোটের উপর) · {it.count} পেমেন্ট
                          </div>
                          {mdRecv && (
                            <div className="text-[11px] text-sky-600 dark:text-sky-400">MD রিসিভ · {methodLabel(it.method)}</div>
                          )}
                          {vendorRecv && (
                            <div className="text-[11px] text-orange-600 dark:text-orange-400">Vendor Rece</div>
                          )}
                        </div>
                        <div className="text-right">
                          <div className={`text-sm tabular-nums font-semibold ${vendorRecv ? "text-orange-600 dark:text-orange-400" : mdRecv ? "text-sky-600 dark:text-sky-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                            {mdRecv || vendorRecv ? "" : "+"}{fmt(it.amount)}
                          </div>
                        </div>
                      </div>
                      );
                    }
                    const r = it.r;
                    const statusEvt = isStatusEvent(r);
                    const mdRecv = isMdReceivedMethod(r.method) && !statusEvt;
                    const vendorRecv = isVendorReceivedMethod(r.method) && !statusEvt;
                    return (
                    <div key={r.id} className={`flex items-center justify-between gap-2 px-3 py-1.5 border-b last:border-b-0 row-tint-${idx % 4}`}>
                      <div className="min-w-0">
                        <div className="text-sm truncate">{r.passenger_name || "—"}</div>
                        <div className="text-xs text-muted-foreground truncate">
                          {svcLine(r) || (r.receipt_id || r.id.slice(0, 8))}
                        </div>
                        {statusEvt && (
                          <div className="text-[11px] text-violet-600 dark:text-violet-400">
                            {cleanStatusText(r.remarks)} — ডেলিভারি তথ্য
                          </div>
                        )}
                        {mdRecv && (
                          <div className="text-[11px] text-sky-600 dark:text-sky-400">MD রিসিভ · {methodLabel(r.method)}</div>
                        )}
                        {vendorRecv && (
                          <div className="text-[11px] text-orange-600 dark:text-orange-400">Vendor Rece</div>
                        )}
                      </div>
                      <div className="text-right">
                        {statusEvt ? (
                          <div className="text-[11px] font-semibold text-violet-600 dark:text-violet-400">📦 Delivery</div>
                        ) : (
                          <div className={`text-sm tabular-nums font-semibold ${vendorRecv ? "text-orange-600 dark:text-orange-400" : mdRecv ? "text-sky-600 dark:text-sky-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                            {mdRecv || vendorRecv ? "" : "+"}{fmt(Number(r.amount))}
                          </div>
                        )}
                        {Number(r.discount || 0) > 0 && (
                          <div className="text-xs tabular-nums text-amber-600 dark:text-amber-400">
                            {DISCOUNT_LABEL} {fmt(Number(r.discount))}
                          </div>
                        )}
                      </div>
                    </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Expense detail */}
            <div className="rounded-lg border">
              <div className="px-3 py-2 text-xs font-semibold border-b bg-muted/30">
                ব্যয় বিবরণ (এই তারিখ পর্যন্ত) — {expenses.length}
              </div>
              <div className="max-h-48 overflow-y-auto text-sm">
                {loading ? (
                  <div className="p-3 text-muted-foreground">লোড হচ্ছে…</div>
                ) : expenses.length === 0 ? (
                  <div className="p-3 text-muted-foreground">কোনো ব্যয় নেই</div>
                ) : (
                  expenses.map((e, idx) => (
                    <div key={e.id} className={`flex items-center justify-between gap-2 px-3 py-1.5 border-b last:border-b-0 row-tint-${idx % 4}`}>
                      <div className="min-w-0">
                        <div className="text-sm truncate">{e.category}{e.purpose ? ` — ${e.purpose}` : ""}</div>
                        <div className="text-xs text-muted-foreground font-mono">
                          {e.expense_id || e.id.slice(0, 8)} • {formatDateTime(e.created_at || e.entry_date)}
                        </div>
                      </div>
                      <div className="text-sm tabular-nums font-semibold text-rose-600 dark:text-rose-400">
                        {isSalaryExpense(e) ? <Secret k={salaryKey(e)}>−{fmt(Number(e.amount))}</Secret> : <>−{fmt(Number(e.amount))}</>}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {declared > 0 && Math.abs(variance) > 0 && (
            <div className={`flex items-center gap-2 rounded-md p-2 text-xs ${
              variance > 0 ? "bg-emerald-500/10 text-emerald-600" : "bg-amber-500/10 text-amber-600"
            }`}>
              <AlertTriangle className="h-3.5 w-3.5" />
              Variance: {variance > 0 ? "+" : ""}{fmt(variance)} vs Net Cash
            </div>
          )}

          <div>
            <div className="flex items-center justify-between gap-2">
              <Label className="text-xs">Remarks (optional)</Label>
              <label className="flex items-center gap-1.5 text-xs font-medium cursor-pointer select-none">
                <Checkbox checked={balanceNoteOn} onCheckedChange={(v) => setBalanceNoteOn(v === true)} className="h-3.5 w-3.5" />
                Balance Note
              </label>
            </div>
            {balanceNote ? (
              <div className="grid sm:grid-cols-2 rounded-md border overflow-hidden">
                <div className="p-2 text-sm whitespace-pre-wrap break-words border-b sm:border-b-0 sm:border-r max-h-60 overflow-y-auto">
                  {balanceNote.split("\n").map((ln, i) => {
                    const m = /^(.*)(\(-?\d+\/-\))\s*$/.exec(ln);
                    return (
                      <div key={i}>
                        {m ? (<>{m[1]}<span className="font-semibold text-destructive">{m[2]}</span></>) : ln}
                      </div>
                    );
                  })}
                </div>
                <Textarea
                  rows={4}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="এখানে নিজের নোট লিখুন (Enter দিয়ে নতুন লাইন)…"
                  className="border-0 rounded-none focus-visible:ring-0 min-h-full resize-y"
                />
              </div>
            ) : (
              <Textarea
                rows={3}
                value={finalRemarks}
                onChange={(e) => setRemarks(stripNote(e.target.value))}
                placeholder="MD এর জন্য নোট…"
              />
            )}
            {balanceNoteOn && (
              <div className="mt-2 rounded-md border p-2 space-y-2">
                <label className="flex items-center gap-2 text-xs font-medium cursor-pointer select-none">
                  <Checkbox checked={openingBalOn} onCheckedChange={(v) => setOpeningBalOn(v === true)} className="h-3.5 w-3.5" />
                  Opening Balance
                  <span className="font-normal text-muted-foreground truncate">
                    {openingLoading
                      ? "লোড হচ্ছে…"
                      : openingDate
                      ? `— সর্বশেষ Submit to MD (${formatDate(openingDate)})-এর সময়ের current balance`
                      : openingDate === ""
                      ? "— আগে কোনো Submit to MD হয়নি"
                      : "— সর্বশেষ Submit to MD-এর সময়ের current balance"}
                  </span>
                </label>
                <div className="grid sm:grid-cols-2 gap-2">
                  <BalanceList
                    title="Vendor Current Balance"
                    rows={vendorBals}
                    checkedSet={checkedVendors}
                    onToggle={(name, on) => setCheckedVendors((prev) => { const n = new Set(prev); if (on) n.add(name); else n.delete(name); return n; })}
                    loading={balsLoading}
                    kind="vendor"
                    openingMap={openingBalOn && openingDate ? openingMaps?.vendor : null}
                  />
                  <BalanceList
                    title="Agency Current Balance"
                    rows={agentBals}
                    checkedSet={checkedAgents}
                    onToggle={(name, on) => setCheckedAgents((prev) => { const n = new Set(prev); if (on) n.add(name); else n.delete(name); return n; })}
                    loading={balsLoading}
                    kind="agency"
                    openingMap={openingBalOn && openingDate ? openingMaps?.agency : null}
                  />
                </div>
              </div>
            )}
          </div>

          <div className="flex justify-end">
            <Button onClick={submit} disabled={saving || cash.trim() === "" || receipts.length + expenses.length === 0} className="gap-1.5">
              <Lock className="h-4 w-4" />
              {saving ? "Submitting…" : "Submit to MD"}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* History */}
      <Card>
        <CardContent className="p-4">
          <div className="flex items-center gap-2 text-sm font-semibold mb-3">
            <BookOpen className="h-4 w-4" />
            আমার হিসাব বই (Handover History)
          </div>
          <HandoverLedgerInline mode="mine" enabled={!!user?.id} allowCancel selectable onChanged={() => setReloadTick((t) => t + 1)} />
          <p className="mt-2 text-[11px] text-muted-foreground">টিপস: একাধিক হ্যান্ডওভার চেকবক্সে নির্বাচন করে "নির্বাচিত প্রিন্ট" দিয়ে একসাথে প্রিন্ট করুন।</p>
        </CardContent>
      </Card>
    </div>
  );
}
