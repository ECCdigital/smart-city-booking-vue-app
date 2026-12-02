import { describe, expect, it } from "vitest";
import {
  isGroupInvoiceOutdated,
  isInvoiceOutdated,
  latestInvoiceOf,
} from "@/utils/invoiceNotice";

const INVOICE = { type: "invoice", name: "RG-1.pdf", timeCreated: 100 };

function booking(overrides = {}) {
  return {
    id: "bk-1",
    paymentProvider: "invoice",
    attachments: [INVOICE],
    ...overrides,
  };
}

describe("invoiceNotice", () => {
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
});
