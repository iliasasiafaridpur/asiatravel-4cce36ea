/** Reports are shown inside the app first; printing happens from the viewer. */
export interface ReportDoc { title: string; body: string; landscape?: boolean }
export interface ReportRequest {
  period?: { type: "month" | "year"; value: string };
  /** Contains salary figures: the viewer asks before showing them. */
  salary?: boolean;
  make: (period: string) => ReportDoc;
}

let listener: ((r: ReportRequest) => void) | null = null;
export const onReport = (fn: (r: ReportRequest) => void) => {
  listener = fn;
  return () => { if (listener === fn) listener = null; };
};
export const showReport = (r: ReportRequest) => { listener?.(r); };
