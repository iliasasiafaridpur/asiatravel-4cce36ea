import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { adminResetUserPassword } from "@/lib/admin-users.functions";
import { Card, CardContent } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { ShieldCheck, ShieldOff, KeyRound, Copy, Check, Pencil } from "lucide-react";
import { toast } from "sonner";


export const Route = createFileRoute("/users")({
  head: () => ({ meta: [{ title: "User Management — Asia Travel" }] }),
  component: UsersPage,
});

interface ProfileRow {
  user_id: string;
  full_name: string;
  mobile: string | null;
  designation: string | null;
  role: string;
  is_active: boolean;
  created_at: string;
}

function UsersPage() {
  const { profile, loading } = useCurrentUser();
  const [rows, setRows] = useState<ProfileRow[]>([]);
  const [busy, setBusy] = useState(false);
  const resetPasswordFn = useServerFn(adminResetUserPassword);
  const [resetTarget, setResetTarget] = useState<ProfileRow | null>(null);
  const [tempResult, setTempResult] = useState<{ name: string; password: string } | null>(null);
  const [copied, setCopied] = useState(false);


  const isAdmin = profile?.role === "admin";
  // Loaded separately so the user list still works before the HR SQL has been run.
  const [hrIds, setHrIds] = useState<Set<string> | null>(null);
  const loadHr = async () => {
    const { data, error } = await supabase.from("profiles").select("user_id,hr_access" as "user_id");
    if (error) setHrIds(null);
    else setHrIds(new Set((data as unknown as { user_id: string; hr_access: boolean }[]).filter((x) => x.hr_access).map((x) => x.user_id)));
  };
  const toggleHr = async (r: ProfileRow, v: boolean) => {
    setBusy(true);
    const { data, error } = await supabase.from("profiles").update({ hr_access: v } as never).eq("user_id", r.user_id).select("user_id");
    if (error) toast.error(error.message);
    else if (!data?.length) toast.error("অনুমতি বদলানো যায়নি");
    else { toast.success(v ? "HR & Payroll চালু" : "HR & Payroll বন্ধ"); await loadHr(); }
    setBusy(false);
  };

  const load = async () => {
    const { data, error } = await supabase.from("profiles")
      .select("user_id,full_name,mobile,designation,role,is_active,created_at")
      .order("created_at", { ascending: false });
    if (error) toast.error(error.message);
    else setRows((data as ProfileRow[]) ?? []);
  };

  useEffect(() => { if (isAdmin) { void load(); void loadHr(); } }, [isAdmin]);

  if (loading) return <div className="p-6 text-muted-foreground">লোড হচ্ছে…</div>;
  if (!isAdmin) {
    return (
      <div className="max-w-md mx-auto mt-12">
        <Card><CardContent className="p-6 text-center space-y-2">
          <ShieldOff className="mx-auto h-10 w-10 text-rose-500" />
          <h2 className="text-lg font-bold">Access Denied</h2>
          <p className="text-sm text-muted-foreground">শুধু Admin এই পেইজ দেখতে পারবেন।</p>
        </CardContent></Card>
      </div>
    );
  }

  const toggleActive = async (r: ProfileRow, v: boolean) => {
    setBusy(true);
    const { error } = await supabase.from("profiles")
      .update({ is_active: v }).eq("user_id", r.user_id);
    if (error) toast.error(error.message);
    else { toast.success(v ? "Activated" : "Deactivated"); await load(); }
    setBusy(false);
  };

  const editName = async (r: ProfileRow) => {
    const name = window.prompt("ইউজারের পূর্ণ নাম লিখুন", r.full_name);
    if (name === null) return;
    if (!name.trim()) { toast.error("নাম খালি রাখা যাবে না"); return; }
    const mobile = window.prompt("মোবাইল নাম্বার লিখুন", r.mobile ?? "");
    if (mobile === null) return;
    setBusy(true);
    const { data, error } = await supabase.from("profiles")
      .update({ full_name: name.trim(), mobile: mobile.trim() || null })
      .eq("user_id", r.user_id)
      .select("user_id");
    if (error) toast.error(error.message);
    else if (!data?.length) toast.error("নাম বদলানোর অনুমতি নেই");
    else { toast.success("নাম আপডেট হয়েছে"); await load(); }
    setBusy(false);
  };

  const changeRole = async (r: ProfileRow, role: string) => {
    setBusy(true);
    const { error } = await supabase.from("profiles")
      .update({ role }).eq("user_id", r.user_id);
    if (error) { toast.error(error.message); setBusy(false); return; }
    // sync user_roles table
    if (role === "admin") {
      await supabase.from("user_roles").upsert({ user_id: r.user_id, role: "admin" } as never);
    } else {
      await supabase.from("user_roles").delete().eq("user_id", r.user_id).eq("role", "admin");
    }
    toast.success("Role আপডেটেড");
    await load();
    setBusy(false);
  };

  const doReset = async () => {
    if (!resetTarget) return;
    setBusy(true);
    try {
      const res = await resetPasswordFn({ data: { userId: resetTarget.user_id } });
      setTempResult({ name: resetTarget.full_name, password: res.tempPassword });
      setResetTarget(null);
      toast.success("পাসওয়ার্ড রিসেট হয়েছে");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "রিসেট ব্যর্থ");
    } finally {
      setBusy(false);
    }
  };

  const copyTemp = async () => {
    if (!tempResult) return;
    try {
      await navigator.clipboard.writeText(tempResult.password);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* ignore */ }
  };

  return (
    <div className="space-y-4 max-w-6xl mx-auto">
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-6 w-6 text-emerald-600" />
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold">User Management</h1>
          <p className="text-sm text-muted-foreground">নতুন user activate করুন ও role পরিবর্তন করুন</p>
        </div>
      </div>

      <Card>
        <CardContent className="p-0 overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>নাম</TableHead>
                <TableHead>মোবাইল</TableHead>
                <TableHead>পদবি</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-center">Active</TableHead>
                <TableHead className="text-center whitespace-nowrap">HR & Payroll</TableHead>
                <TableHead className="text-right">পাসওয়ার্ড</TableHead>
              </TableRow>

            </TableHeader>
            <TableBody>
              {rows.length === 0 && (
                <TableRow><TableCell colSpan={7} className="text-center text-muted-foreground py-8">কোনো user নেই</TableCell></TableRow>
              )}

              {rows.map((r) => (
                <TableRow key={r.user_id}>
                  <TableCell className="font-medium">
                    <div className="flex items-center gap-1">
                      <span>{r.full_name}</span>
                      <Button variant="ghost" size="icon" className="h-7 w-7" disabled={busy}
                        onClick={() => void editName(r)} title="নাম সম্পাদনা">
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </TableCell>
                  <TableCell className="font-mono text-xs">{r.mobile ?? "—"}</TableCell>
                  <TableCell>{r.designation ?? "—"}</TableCell>
                  <TableCell>
                    <Select value={r.role} onValueChange={(v) => changeRole(r, v)} disabled={busy}>
                      <SelectTrigger className="w-28 h-8"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="staff">Staff</SelectItem>
                        <SelectItem value="md">MD (Owner)</SelectItem>
                        <SelectItem value="admin">Admin</SelectItem>
                      </SelectContent>
                    </Select>
                  </TableCell>
                  <TableCell>
                    {r.is_active
                      ? <Badge className="bg-emerald-500/15 text-emerald-600 border-emerald-500/30">Active</Badge>
                      : <Badge className="bg-amber-500/15 text-amber-600 border-amber-500/30">Pending</Badge>}
                  </TableCell>
                  <TableCell className="text-center">
                    <Switch checked={r.is_active} disabled={busy}
                      onCheckedChange={(v) => toggleActive(r, v)} />
                  </TableCell>
                  <TableCell className="text-center">
                    <Switch aria-label="HR & Payroll" checked={r.role === "md" || !!hrIds?.has(r.user_id)}
                      disabled={busy || !hrIds || r.role === "md"} onCheckedChange={(v) => toggleHr(r, v)} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Button variant="outline" size="sm" className="h-8"
                      disabled={busy} onClick={() => setResetTarget(r)}>
                      <KeyRound className="h-3.5 w-3.5 mr-1" /> রিসেট
                    </Button>
                  </TableCell>
                </TableRow>

              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-4 text-sm space-y-1">
          <div className="font-semibold">নতুন ইউজার যোগ করার নিয়ম</div>
          <div>১. Supabase → Authentication → Users → Add user → Create new user</div>
          <div>২. Email: মোবাইল নাম্বার@asiatravel.local (যেমন 01712345678@asiatravel.local)</div>
          <div>৩. পাসওয়ার্ড দিন, Auto Confirm User টিক রাখুন, Create user চাপুন</div>
          <div>৪. এই পাতায় রিফ্রেশ করে নাম লিখুন, Role ঠিক করুন, Active চালু করুন</div>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button variant="outline" onClick={() => void load()}>রিফ্রেশ</Button>
      </div>

      <AlertDialog open={!!resetTarget} onOpenChange={(o) => { if (!o) setResetTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <KeyRound className="h-5 w-5" /> পাসওয়ার্ড রিসেট করবেন?
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2">
                <div>
                  <b>{resetTarget?.full_name}</b> এর জন্য একটি অস্থায়ী পাসওয়ার্ড তৈরি হবে।
                </div>
                <div className="text-amber-600">
                  ব্যবহারকারী এই অস্থায়ী পাসওয়ার্ড দিয়ে লগইন করার পর সাথে সাথে নিজের নতুন পাসওয়ার্ড দিতে বাধ্য হবেন।
                </div>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>বাতিল</AlertDialogCancel>
            <AlertDialogAction disabled={busy} onClick={(e) => { e.preventDefault(); void doReset(); }}>
              {busy ? "রিসেট হচ্ছে…" : "রিসেট করুন"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={!!tempResult} onOpenChange={(o) => { if (!o) setTempResult(null); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>অস্থায়ী পাসওয়ার্ড</DialogTitle>
            <DialogDescription>
              এটি <b>{tempResult?.name}</b> কে দিন। তিনি লগইন করলেই নতুন পাসওয়ার্ড দিতে হবে।
              এই পাসওয়ার্ড আর দেখা যাবে না।
            </DialogDescription>
          </DialogHeader>
          <div className="flex items-center gap-2">
            <code className="flex-1 rounded-md border bg-muted px-3 py-2 text-lg font-bold tracking-wider text-center">
              {tempResult?.password}
            </code>
            <Button variant="outline" size="icon" onClick={() => void copyTemp()} title="কপি করুন">
              {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
            </Button>
          </div>
          <DialogFooter>
            <Button onClick={() => setTempResult(null)}>বুঝেছি</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
