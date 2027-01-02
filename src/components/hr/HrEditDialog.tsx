import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { HrPayForm } from "@/components/hr/HrPayForm";
import { useHrData } from "@/lib/hr";

/** Edit a salary / advance entry from outside HR & Payroll (My Accounts). */
export function HrEditDialog({ paymentId, onClose }: { paymentId: string; onClose: () => void }) {
  const { payments, loading } = useHrData();
  const p = payments.find((x) => x.id === paymentId);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{p?.kind === "salary" ? "বেতন" : "অ্যাডভান্স"} বদলান</DialogTitle>
          <DialogDescription>তথ্য ঠিক করে সেভ করুন।</DialogDescription>
        </DialogHeader>
        {p ? <HrPayForm kind={p.kind} employeeId={p.employee_id} editing={p} onDone={onClose} />
          : <p className="text-sm text-muted-foreground">{loading ? "Loading…" : "এন্ট্রি পাওয়া যায়নি"}</p>}
      </DialogContent>
    </Dialog>
  );
}
