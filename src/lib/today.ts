// আজকের তারিখ বাংলাদেশ সময় (Asia/Dhaka) অনুযায়ী, YYYY-MM-DD ফরম্যাটে।
// toISOString() UTC তারিখ দেয়, তাই রাত ১২টা–সকাল ৬টায় আগের দিন চলে আসত।
const fmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Dhaka",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function dhakaToday(now: Date = new Date()): string {
  const parts = fmt.formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}
