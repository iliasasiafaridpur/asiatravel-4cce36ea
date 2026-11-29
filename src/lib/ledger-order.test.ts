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
