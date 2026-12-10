import { describe, expect, it } from "vitest";
import CheckoutUtils from "@/views/MultiCheckout/CheckoutUtils";

// 30.11.2026, 12:00 local time, so the time zone of the run does not matter.
const TS = new Date(2026, 10, 30, 12, 0).getTime();

/**
 * The checkout shows Beginn and Ende in German like the rest of the Admin UI,
 * whatever language the browser runs in (ECCdigital/tickets#1613).
 */
describe("CheckoutUtils.dateToLocaleString", () => {
  it("shows date and time in German without seconds", () => {
    expect(CheckoutUtils.dateToLocaleString(TS)).toBe("30.11.2026, 12:00");
  });

  it("shows only the date", () => {
    expect(CheckoutUtils.dateToLocaleString(TS, true, false)).toBe(
      "30.11.2026"
    );
  });

  it("shows only the time", () => {
    expect(CheckoutUtils.dateToLocaleString(TS, false, true)).toBe("12:00");
  });

  it("shows a dash without a value", () => {
    expect(CheckoutUtils.dateToLocaleString(null)).toBe("-");
  });
});
