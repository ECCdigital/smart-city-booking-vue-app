import { describe, expect, it } from "vitest";
import {
  isPaid,
  paymentLabel,
  paymentStatusLabel,
} from "@/utils/bookingStatus";
import {
  filterBookingsByPaymentState,
  isUnpaidCancellation,
  paymentStateMarker,
  rejectPaymentOutcome,
} from "@/utils/cancellationRefund";

/**
 * The remaining payment („Restzahlung“) of a booking cancelled before it was
 * paid: its state, its filter, the audit's wording and the hint's amount.
 */
function cancelledUnpaid(paymentState, overrides = {}) {
  return {
    status: "cancelled",
    priceEur: 25,
    cancellationRefund: {
      cancelledFrom: "payment_due",
      cancellationFeeEur: 10,
      paymentState,
    },
    ...overrides,
  };
}

describe("a received remaining payment counts as paid", () => {
  it.each([
    ["completed", true, "Ja", "Bezahlt"],
    ["open", false, "Nein", "Nicht bezahlt"],
  ])("with paymentState %s", (paymentState, paid, exportLabel, statusLabel) => {
    const booking = cancelledUnpaid(paymentState);

    expect(isPaid(booking)).toBe(paid);
    expect(paymentLabel(booking)).toBe(exportLabel);
    expect(paymentStatusLabel(booking)).toBe(statusLabel);
  });
});

describe("filterBookingsByPaymentState", () => {
  const bookings = [
    { id: "bk-open", ...cancelledUnpaid("open") },
    { id: "bk-received", ...cancelledUnpaid("completed") },
    {
      id: "bk-refund-open",
      status: "cancelled",
      cancellationRefund: { cancelledFrom: "confirmed", refundState: "open" },
    },
    { id: "bk-confirmed", status: "confirmed" },
  ];

  it("keeps only the bookings whose remaining payment state is selected", () => {
    expect(
      filterBookingsByPaymentState(bookings, ["open"]).map((b) => b.id)
    ).toEqual(["bk-open"]);
    expect(
      filterBookingsByPaymentState(bookings, ["open", "completed"]).map(
        (b) => b.id
      )
    ).toEqual(["bk-open", "bk-received"]);
  });
});

describe("paymentStateMarker", () => {
  it("words the chip beside the state", () => {
    expect(paymentStateMarker("open").label).toBe("Restzahlung offen");
    expect(paymentStateMarker("completed").label).toBe("Restzahlung erhalten");
  });

  it("has no chip without a payment state", () => {
    expect(paymentStateMarker(null)).toBeNull();
  });
});

describe("isUnpaidCancellation", () => {
  const audit = { cancelledFrom: "payment_due", cancellationFeeEur: 10 };

  it("is true for a booking cancelled before it was paid", () => {
    expect(isUnpaidCancellation(audit, "cancelled")).toBe(true);
  });

  it("is false for a withdrawn booking: its payment lapses", () => {
    expect(isUnpaidCancellation(audit, "withdrawn")).toBe(false);
  });

  it("is false for a booking cancelled out of Bestätigt", () => {
    expect(
      isUnpaidCancellation({ cancelledFrom: "confirmed" }, "cancelled")
    ).toBe(false);
  });
});

describe("rejectPaymentOutcome with the preview's share kept", () => {
  it("names `feeEur` rather than the price less the refund", () => {
    expect(
      rejectPaymentOutcome({
        paid: false,
        priceEur: 40,
        refundAmountEur: 28.5,
        feeEur: 9.5,
      }).text.replace(/\s/g, " ")
    ).toBe("Der Buchende muss noch den Einbehalt von 9,50 € zahlen.");
  });
});
