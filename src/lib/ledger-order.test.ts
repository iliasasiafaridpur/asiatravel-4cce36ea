import { describe, expect, it } from "vitest";
import { ledgerSortKey, sameDayEventTime } from "./ledger-order";

const at = (y: number, mo: number, d: number, h: number) => new Date(y, mo - 1, d, h).toISOString();

describe("same-day ledger order", () => {
  it("bill received after a payment on the same day sorts after it", () => {
    const pay = ledgerSortKey("2026-11-26", sameDayEventTime("2026-11-26", at(2026, 11, 26, 10)));
    // created on 20th, received (source updated) on 26th at 12:00
    const bill = ledgerSortKey("2026-11-26", sameDayEventTime("2026-11-26", at(2026, 11, 20, 9), at(2026, 11, 26, 12)));
    expect(bill > pay).toBe(true);
  });
  it("bill received before the payment on the same day sorts before it", () => {
    const pay = ledgerSortKey("2026-11-26", sameDayEventTime("2026-11-26", at(2026, 11, 26, 10)));
    const bill = ledgerSortKey("2026-11-26", sameDayEventTime("2026-11-26", at(2026, 11, 20, 9), at(2026, 11, 26, 8)));
    expect(bill < pay).toBe(true);
  });
  it("different dates still order by date first", () => {
    const a = ledgerSortKey("2026-11-25", sameDayEventTime("2026-11-25", at(2026, 11, 25, 23)));
    const b = ledgerSortKey("2026-11-26", "");
    expect(a < b).toBe(true);
  });
});

describe("time serial with several timestamps", () => {
  const at = (d: number, h: number) => new Date(2026, 10, d, h).toISOString();
  it("bill received before payment stays before it even if edited later the same day", () => {
    const pay = ledgerSortKey("2026-11-26", sameDayEventTime("2026-11-26", at(26, 10)));
    // booked 20th, received 26th 08:00, row touched again 26th 11:00 (payment marking)
    const bill = ledgerSortKey("2026-11-26", sameDayEventTime("2026-11-26", at(20, 9), at(26, 11), at(26, 8)));
    expect(bill < pay).toBe(true);
  });
  it("bill whose only timestamps are after the day sorts after that day's payment", () => {
    const pay = ledgerSortKey("2026-11-26", sameDayEventTime("2026-11-26", at(26, 10)));
    const bill = ledgerSortKey("2026-11-26", sameDayEventTime("2026-11-26", at(20, 9), at(27, 9)));
    expect(bill > pay).toBe(true);
  });
});
