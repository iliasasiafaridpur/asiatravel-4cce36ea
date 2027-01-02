import { useCallback, useEffect, useRef, useState } from "react";
import { Eye, Printer, X, ZoomIn, ZoomOut } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { onReport, type ReportRequest } from "@/lib/hr-report";
import { reportDocument } from "@/lib/hr";
import { salaryShown } from "@/lib/salary-privacy";

export function HrReportViewer() {
  const [req, setReq] = useState<ReportRequest | null>(null);
  const [period, setPeriod] = useState("");
  const [width, setWidth] = useState(0);
  const [height, setHeight] = useState(1123);
  const [zoom, setZoom] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const observer = useRef<ResizeObserver | null>(null);

  useEffect(() => onReport((r) => { setReq(r); setZoom(false); setAgreed(!r.salary || salaryShown("all")); setPeriod(r.period?.value ?? ""); }), []);

  const box = useCallback((el: HTMLDivElement | null) => {
    observer.current?.disconnect();
    if (!el) return;
    observer.current = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.current.observe(el);
  }, []);

  const doc = req?.make(period);
  const pageW = doc?.landscape ? 1123 : 794;
  const fits = !width || width >= pageW;
  const scale = fits || zoom ? 1 : width / pageW;
  const fit = () => {
    const body = frame.current?.contentDocument?.body;
    if (body) setHeight(Math.max(body.scrollHeight, doc?.landscape ? 794 : 1123));
  };

  return (
    <Dialog open={!!req} onOpenChange={(o) => !o && setReq(null)}>
      <DialogContent className="!flex !flex-col !gap-0 !p-0 !left-0 !top-0 !translate-x-0 !translate-y-0 !w-screen !max-w-none !h-[100dvh] !max-h-none !rounded-none [&>button]:hidden">
        <DialogTitle className="sr-only">{doc?.title ?? "রিপোর্ট"}</DialogTitle>
        <DialogDescription className="sr-only">রিপোর্ট দেখে তারপর প্রিন্ট করুন</DialogDescription>
        <div className="flex flex-wrap items-center gap-2 border-b bg-background p-2">
          <Button variant="outline" className="gap-1.5" onClick={() => setReq(null)}><X className="h-4 w-4" />বন্ধ</Button>
          {req?.period && (
            <div className={req.period.type === "month" ? "w-44" : "w-28"}>
              <Input type={req.period.type === "month" ? "month" : "number"} aria-label="সময়" value={period}
                onChange={(e) => e.target.value && setPeriod(e.target.value)} />
            </div>
          )}
          {!fits && (
            <Button variant="outline" size="icon" aria-label={zoom ? "ছোট করে দেখুন" : "বড় করে দেখুন"} onClick={() => setZoom(!zoom)}>
              {zoom ? <ZoomOut className="h-4 w-4" /> : <ZoomIn className="h-4 w-4" />}
            </Button>
          )}
          <Button className="ml-auto gap-1.5" disabled={!agreed} onClick={() => { frame.current?.contentWindow?.focus(); frame.current?.contentWindow?.print(); }}>
            <Printer className="h-4 w-4" />প্রিন্ট
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-auto bg-neutral-600 p-2 sm:p-4">
          <div ref={box} className="w-full">
            {!agreed && (
              <div className="mx-auto mt-10 max-w-sm space-y-4 rounded-xl bg-background p-6 text-center shadow-xl">
                <Eye className="mx-auto h-9 w-9 text-primary" />
                <p className="font-semibold">এই রিপোর্টে বেতনের অঙ্ক আছে</p>
                <p className="text-sm text-muted-foreground">পাশে কেউ না থাকলে দেখুন।</p>
                <Button className="w-full" onClick={() => setAgreed(true)}>বেতনসহ রিপোর্ট দেখান</Button>
              </div>
            )}
            {agreed && doc && (
              <div className="mx-auto overflow-hidden bg-white shadow-xl" style={{ width: pageW * scale, height: height * scale }}>
                <iframe ref={frame} title={doc.title} sandbox="allow-same-origin allow-modals" onLoad={fit}
                  srcDoc={reportDocument(doc)}
                  style={{ width: pageW, height, border: 0, transform: `scale(${scale})`, transformOrigin: "top left" }} />
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
