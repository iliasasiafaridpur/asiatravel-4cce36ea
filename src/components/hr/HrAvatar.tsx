import { cn } from "@/lib/utils";
import type { Employee } from "@/lib/hr";

const COLORS = ["bg-sky-300", "bg-violet-300", "bg-pink-300", "bg-orange-300", "bg-green-300", "bg-yellow-200"];

export function HrAvatar({ emp, className }: { emp: Employee; className?: string }) {
  const color = COLORS[[...emp.id].reduce((s, c) => s + c.charCodeAt(0), 0) % COLORS.length];
  const base = cn("h-11 w-11 shrink-0 rounded-full", className);
  if (emp.photo) return <img src={emp.photo} alt={emp.name} className={cn(base, "object-cover")} />;
  return (
    <div aria-hidden className={cn(base, color, "flex items-center justify-center font-bold text-slate-900")}>
      {Array.from(emp.name.trim())[0]}
    </div>
  );
}

/** Crop to a square and shrink, so a phone photo becomes a ~20 KB image. */
export async function shrinkPhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const side = Math.min(img.width, img.height);
    const c = document.createElement("canvas");
    c.width = c.height = 320;
    c.getContext("2d")!.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 320, 320);
    return c.toDataURL("image/jpeg", 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}
