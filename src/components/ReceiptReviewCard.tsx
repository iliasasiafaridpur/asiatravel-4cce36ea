import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

type Review = { id: string; passenger_name: string | null; amount: number; entry_date: string | null };

// ৭ দিনের বেশি পুরনো Cash টাকা: ব্যবহারকারী "হ্যাঁ" না বলা পর্যন্ত হিসাবে যোগ হয় না।
export function ReceiptReviewCard({ onChanged }: { onChanged: () => void }) {
  const [rows, setRows] = useState<Review[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await (supabase as any)
      .from("receipt_review")
      .select("id,passenger_name,amount,entry_date")
      .eq("status", "pending")
      .order("created_at", { ascending: true });
    if (!error) setRows((data ?? []) as Review[]);
  }, []);

  useEffect(() => {
    void load();
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [load]);

  const decide = async (row: Review, accept: boolean) => {
    const money = `৳ ${Number(row.amount).toLocaleString()}`;
    const question = accept
      ? `${row.passenger_name || ""} — ${money} হিসাবে যোগ হবে। নিশ্চিত?`
      : `${row.passenger_name || ""} — ${money} হিসাবে যোগ হবে না। নিশ্চিত?`;
    if (!window.confirm(question)) return;
    setBusy(true);
    const { error } = await (supabase as any).rpc("decide_receipt_review", { _id: row.id, _accept: accept });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success(accept ? "হিসাবে যোগ হয়েছে" : "বাদ দেওয়া হয়েছে");
    await load();
    onChanged();
  };

  if (rows.length === 0) return null;

  return (
    <div className="rounded-xl border-2 border-amber-500 bg-amber-500/15 p-3 space-y-2 print:hidden">
      <div className="font-bold">⚠️ পুরনো তারিখের টাকা — যাচাই করুন ({rows.length})</div>
      <div className="text-sm">টাকাটি সত্যিই এখন হাতে থাকলে "হ্যাঁ", আগেই মিটে গেলে "না" চাপুন।</div>
      {rows.map((row) => (
        <div key={row.id} className="flex flex-wrap items-center gap-2 rounded-md border bg-background/70 px-3 py-2">
          <div className="flex-1 min-w-40">
            <div className="font-semibold">{row.passenger_name || "—"}</div>
            <div className="text-xs text-muted-foreground">তারিখ: {row.entry_date || "—"}</div>
          </div>
          <div className="font-bold tabular-nums">৳ {Number(row.amount).toLocaleString()}</div>
          <Button size="sm" disabled={busy} onClick={() => void decide(row, true)}>হ্যাঁ, যোগ করুন</Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void decide(row, false)}>না</Button>
        </div>
      ))}
    </div>
  );
}
