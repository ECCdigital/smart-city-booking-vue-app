import { describe, expect, it } from "vitest";
import {
  filterBookingsByWithdrawalRequest,
  groupWithdrawalRequestOf,
  openWithdrawalRequestOf,
  withdrawalRefundText,
  withdrawalRequestMarker,
  withdrawalRequestTitle,
} from "@/utils/withdrawalRequest";

/**
 * The withdrawal request of the storefront's form:
 * the box at the booking and the series, the marker and the filter
 * „Widerruf offen“ in the list - all read off the hook `WITHDRAWAL_REQUEST`.
 */

const TIME = Date.UTC(2026, 11, 1, 9, 30);

function hook(payload = {}) {
  return {
    id: "h-1",
    type: "WITHDRAWAL_REQUEST",
    timeCreated: TIME,
    payload,
  };
}

function booking(overrides = {}) {
  return { id: "B-1", status: "confirmed", hooks: [], ...overrides };
}

const BANK = {
  refundMethod: "BANK_TRANSFER",
  bankDetails: { accountHolder: "***", iban: "****3000", bic: "" },
};

describe("openWithdrawalRequestOf", () => {
  it("reads the hook: when it came in, the refund and the masked IBAN", () => {
    expect(openWithdrawalRequestOf(booking({ hooks: [hook(BANK)] }))).toEqual({
      id: "h-1",
      timeCreated: TIME,
      refundMethod: "BANK_TRANSFER",
      ibanMasked: "****3000",
      message: "",
      paid: true,
    });
  });

  it("reads the customer's message to the tenant", () => {
    expect(
      openWithdrawalRequestOf(
        booking({ hooks: [hook({ ...BANK, message: " Bitte rasch. " })] })
      ).message
    ).toBe("Bitte rasch.");
  });

  it("reads an unpaid booking's request without a refund", () => {
    expect(
      openWithdrawalRequestOf(
        booking({
          status: "payment_due",
          hooks: [hook({ refundMethod: null })],
        })
      )
    ).toEqual({
      id: "h-1",
      timeCreated: TIME,
      refundMethod: null,
      ibanMasked: "",
      message: "",
      paid: false,
    });
  });

  it("knows a payment that came in after the request", () => {
    // Sent unpaid, so without a refund; marked paid afterwards.
    const request = openWithdrawalRequestOf(
      booking({ status: "confirmed", hooks: [hook({ refundMethod: null })] })
    );
    expect(request).toMatchObject({ refundMethod: null, paid: true });
  });

  it("answers null without the hook, beside a cancellation request, or on a booking no longer live", () => {
    expect(openWithdrawalRequestOf(booking())).toBeNull();
    expect(
      openWithdrawalRequestOf(booking({ hooks: [{ type: "REJECT" }] }))
    ).toBeNull();
    for (const status of ["cancelled", "rejected", "withdrawn"]) {
      expect(
        openWithdrawalRequestOf(booking({ status, hooks: [hook(BANK)] }))
      ).toBeNull();
    }
    expect(openWithdrawalRequestOf(null)).toBeNull();
  });
});

describe("groupWithdrawalRequestOf", () => {
  it("reads the request off the first member that has one", () => {
    const members = [
      booking({ id: "B-1" }),
      booking({ id: "B-2", hooks: [hook(BANK)] }),
    ];
    expect(groupWithdrawalRequestOf(members)?.ibanMasked).toBe("****3000");
    expect(groupWithdrawalRequestOf([booking()])).toBeNull();
    expect(groupWithdrawalRequestOf(undefined)).toBeNull();
  });

  it("counts the dates with a request open", () => {
    const members = [
      booking({ id: "B-1", hooks: [hook(BANK)] }),
      booking({ id: "B-2" }),
      booking({ id: "B-3", hooks: [hook(BANK)] }),
    ];
    expect(groupWithdrawalRequestOf(members)?.count).toBe(2);
  });

  it("names the hook of every date with a request open, for the acceptance", () => {
    const members = [
      booking({ id: "B-1", hooks: [{ ...hook(BANK), id: "h-1" }] }),
      booking({ id: "B-2" }),
      booking({ id: "B-3", hooks: [{ ...hook(BANK), id: "h-3" }] }),
    ];
    expect(groupWithdrawalRequestOf(members)?.ids).toEqual(["h-1", "h-3"]);
  });

  it("counts the series paid where a member is", () => {
    const members = [
      booking({ id: "B-1", status: "payment_due", hooks: [hook()] }),
      booking({ id: "B-2", status: "confirmed", hooks: [hook()] }),
    ];
    expect(groupWithdrawalRequestOf(members)?.paid).toBe(true);
    expect(groupWithdrawalRequestOf(members.slice(0, 1))?.paid).toBe(false);
  });
});

describe("the list: marker and filter „Widerruf offen“", () => {
  const open = booking({ id: "B-1", hooks: [hook(BANK)] });
  const none = booking({ id: "B-2" });
  const ended = booking({ id: "B-3", status: "withdrawn", hooks: [hook()] });

  it("filters to the open requests", () => {
    expect(filterBookingsByWithdrawalRequest([open, none, ended])).toEqual([
      open,
    ]);
  });

  it("marks a booking with an open request only", () => {
    expect(withdrawalRequestMarker(open)).toMatchObject({
      label: "Widerruf offen",
      icon: "mdi-undo-variant",
    });
    expect(withdrawalRequestMarker(none)).toBeNull();
    expect(withdrawalRequestMarker(ended)).toBeNull();
  });
});

describe("the box's wording", () => {
  it("names the day it came in", () => {
    const title = withdrawalRequestTitle({ timeCreated: TIME });
    expect(title).toMatch(/^Widerruf eingegangen am /);
    expect(title).toContain("01.12.");
    expect(withdrawalRequestTitle({ timeCreated: null })).toBe(
      "Widerruf eingegangen"
    );
  });

  it("names the refund chosen, the IBAN only masked", () => {
    expect(withdrawalRefundText({ refundMethod: "ORIGINAL_PAYMENT" })).toBe(
      "Ursprüngliche Zahlung verwenden"
    );
    expect(
      withdrawalRefundText({
        refundMethod: "BANK_TRANSFER",
        ibanMasked: "****3000",
      })
    ).toBe("Überweisung auf IBAN ****3000");
    expect(withdrawalRefundText({ refundMethod: null })).toBe(
      "Keine, die Buchung ist nicht bezahlt"
    );
  });

  it("does not call a booking unpaid that was paid after the request", () => {
    expect(withdrawalRefundText({ refundMethod: null, paid: true })).toBe(
      "Nicht angegeben, die Zahlung ist erst nach dem Widerruf eingegangen. Bitte klären Sie die Rückzahlung mit der buchenden Person."
    );
  });
});
