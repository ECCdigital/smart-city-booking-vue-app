import { describe, expect, it } from "vitest";
import {
  isGroupInvoiceOutdated,
  isGroupPaymentLinkOutdated,
  isInvoiceOutdated,
  isPaymentLinkOutdated,
  seriesUsesPaymentLink,
  latestInvoiceOf,
  paidPriceChange,
  usesPaymentLink,
} from "@/utils/billingNotices";

const INVOICE = { type: "invoice", name: "RG-1.pdf", timeCreated: 100 };

function booking(overrides = {}) {
  return {
    id: "bk-1",
    paymentProvider: "invoice",
    attachments: [INVOICE],
    ...overrides,
  };
}

describe("billingNotices", () => {
  describe("latestInvoiceOf", () => {
    it("picks the newest invoice and ignores other documents", () => {
      const newer = { type: "invoice", name: "RG-1-r2.pdf", timeCreated: 200 };
      expect(
        latestInvoiceOf(
          booking({
            attachments: [
              INVOICE,
              newer,
              { type: "receipt", title: "B-1.pdf", timeCreated: 300 },
            ],
          })
        )
      ).toBe(newer);
    });

    it("is null without an invoice", () => {
      expect(latestInvoiceOf(booking({ attachments: [] }))).toBeNull();
    });
  });

  describe("isInvoiceOutdated", () => {
    it("holds when period or price changed after the newest invoice", () => {
      expect(
        isInvoiceOutdated(booking({ invoiceRelevantChangedAt: 150 }))
      ).toBe(true);
    });

    it("reads ISO dates as well as milliseconds", () => {
      expect(
        isInvoiceOutdated(
          booking({
            attachments: [
              { ...INVOICE, timeCreated: "2026-12-01T10:00:00.000Z" },
            ],
            invoiceRelevantChangedAt: "2026-12-02T10:00:00.000Z",
          })
        )
      ).toBe(true);
    });

    it("does not hold without an invoice", () => {
      expect(
        isInvoiceOutdated(
          booking({ attachments: [], invoiceRelevantChangedAt: 150 })
        )
      ).toBe(false);
    });

    it("does not hold without a change of period or price", () => {
      expect(isInvoiceOutdated(booking())).toBe(false);
    });

    it("does not hold once a newer invoice was created", () => {
      expect(
        isInvoiceOutdated(
          booking({
            attachments: [
              INVOICE,
              { type: "invoice", name: "RG-1-r2.pdf", timeCreated: 200 },
            ],
            invoiceRelevantChangedAt: 150,
          })
        )
      ).toBe(false);
    });

    it("does not hold once dismissed, until period or price change again", () => {
      expect(
        isInvoiceOutdated(
          booking({
            invoiceRelevantChangedAt: 150,
            invoiceNoticeDismissedAt: 160,
          })
        )
      ).toBe(false);
      expect(
        isInvoiceOutdated(
          booking({
            invoiceRelevantChangedAt: 170,
            invoiceNoticeDismissedAt: 160,
          })
        )
      ).toBe(true);
    });

    it("does not hold for another payment provider", () => {
      expect(
        isInvoiceOutdated(
          booking({ paymentProvider: "stripe", invoiceRelevantChangedAt: 150 })
        )
      ).toBe(false);
    });
  });

  describe("isGroupInvoiceOutdated", () => {
    it("holds when a member of the aggregated invoice is outdated", () => {
      expect(
        isGroupInvoiceOutdated([
          booking({ id: "bk-1", invoiceRelevantChangedAt: 150 }),
          booking({ id: "bk-2" }),
        ])
      ).toBe(true);
    });

    it("does not hold when the outdated member has an invoice of its own", () => {
      expect(
        isGroupInvoiceOutdated([
          booking({
            id: "bk-1",
            attachments: [{ ...INVOICE, name: "RG-2.pdf" }],
            invoiceRelevantChangedAt: 150,
          }),
          booking({ id: "bk-2" }),
        ])
      ).toBe(false);
    });

    it("does not hold while no member is outdated", () => {
      expect(
        isGroupInvoiceOutdated([
          booking({ id: "bk-1" }),
          booking({ id: "bk-2" }),
        ])
      ).toBe(false);
    });
  });

  describe("the payment link", () => {
    function linked(overrides = {}) {
      return {
        status: "payment_due",
        paymentProvider: "pmPayment",
        paymentLinkSentAt: 100,
        priceChangedAt: 150,
        ...overrides,
      };
    }

    it("is used while a booking awaits payment with a provider other than the invoice", () => {
      expect(usesPaymentLink(linked())).toBe(true);
      expect(usesPaymentLink(linked({ paymentProvider: "invoice" }))).toBe(
        false
      );
      expect(usesPaymentLink(linked({ paymentProvider: "" }))).toBe(false);
      expect(usesPaymentLink(linked({ status: "confirmed" }))).toBe(false);
      expect(usesPaymentLink(linked({ status: "requested" }))).toBe(false);
    });

    it("is outdated once the price changed after it went out", () => {
      expect(isPaymentLinkOutdated(linked())).toBe(true);
      expect(isPaymentLinkOutdated(linked({ paymentLinkSentAt: 200 }))).toBe(
        false
      );
    });

    it("is outdated for a series once a member's is, while every member pays over the link", () => {
      expect(
        isGroupPaymentLinkOutdated([
          linked(),
          linked({ priceChangedAt: undefined }),
        ])
      ).toBe(true);
      expect(
        isGroupPaymentLinkOutdated([linked(), linked({ status: "confirmed" })])
      ).toBe(false);
      expect(isGroupPaymentLinkOutdated([])).toBe(false);
    });

    it("has a series pay over the link only where every member does", () => {
      expect(seriesUsesPaymentLink([linked(), linked()])).toBe(true);
      expect(
        seriesUsesPaymentLink([
          linked(),
          linked({ paymentProvider: "invoice" }),
        ])
      ).toBe(false);
      expect(seriesUsesPaymentLink([])).toBe(false);
    });

    it("is not outdated without a price change or once dismissed", () => {
      expect(isPaymentLinkOutdated(linked({ priceChangedAt: undefined }))).toBe(
        false
      );
      expect(
        isPaymentLinkOutdated(linked({ paymentLinkNoticeDismissedAt: 160 }))
      ).toBe(false);
      expect(
        isPaymentLinkOutdated(
          linked({ paymentLinkNoticeDismissedAt: 160, priceChangedAt: 170 })
        )
      ).toBe(true);
    });
  });

  describe("paidPriceChange", () => {
    it("names the paid gross price and the new one, scaled by the form's net totals", () => {
      expect(
        paidPriceChange({ status: "confirmed", priceEur: 119 }, 100, 200)
      ).toEqual({ fromEur: 119, toEur: 238 });
      expect(
        paidPriceChange({ status: "confirmed", priceEur: 30 }, 0, 25)
      ).toEqual({ fromEur: 30, toEur: 25 });
    });

    it("is null while the form's net total stays, however far from the gross price", () => {
      expect(
        paidPriceChange({ status: "confirmed", priceEur: 119 }, 100, 100.001)
      ).toBeNull();
    });

    it("is null for an unpaid or a free booking", () => {
      expect(
        paidPriceChange({ status: "payment_due", priceEur: 30 }, 25, 20)
      ).toBeNull();
      expect(
        paidPriceChange({ status: "confirmed", priceEur: 0 }, 25, 20)
      ).toBeNull();
    });
  });
});
