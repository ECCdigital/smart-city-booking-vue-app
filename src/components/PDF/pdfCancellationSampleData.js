import {
  formatAmount,
  formatCurrency,
  formatNegativeCurrency,
} from "@/components/PDF/pdfHandlebarsRuntime.js";

// Keep in sync with backend: pdf-service/pdf-service.js
// (generateSingleCancellationReceipt, generateWithdrawalReceipt) and
// cancellation-settlement.js, so the live preview shows the receipt of a
// single booking as the backend renders it.

/**
 * The coupon of the sample booking: 10,00 € off its gross amount, so the
 * settlement table shows its row under the positions.
 */
const SAMPLE_COUPON = Object.freeze({
  description: "Rabatt (Sommeraktion)",
  type: "fixed",
  discount: 10,
});

/**
 * The coupon as the original invoice states it, as the backend's
 * `_buildCoupon` does for a positive document: the discount subtracted.
 */
export function originalCouponSample() {
  return {
    ...SAMPLE_COUPON,
    discountLabel: formatNegativeCurrency(SAMPLE_COUPON.discount),
  };
}

/**
 * The coupon as a negative document states it, as the backend's
 * `_buildCoupon(…, { negative: true, scale })` does: a fixed discount scaled
 * by the share refunded, added back.
 *
 * @param {number} scale The share refunded, 1 for all
 */
export function refundedCouponSample(scale) {
  const discount = Math.round(SAMPLE_COUPON.discount * scale * 100) / 100;
  return {
    ...SAMPLE_COUPON,
    discount,
    discountLabel: `+${formatAmount(discount)} €`,
  };
}

/**
 * The gross amount and VAT of the sample booking's invoice: its positions
 * less the coupon, the VAT 19/119 of it.
 *
 * @param {Object[]} items The positions, gross
 * @returns {{ bruttoEur: number, vatEur: number }}
 */
export function discountedTotalsSample(items = []) {
  const positionsCents = items.reduce(
    (total, item) => total + Math.round(item.totalPriceEur * 100),
    0
  );
  const bruttoCents = positionsCents - Math.round(SAMPLE_COUPON.discount * 100);
  const vatCents = Math.round((bruttoCents * 19) / 119);
  return { bruttoEur: bruttoCents / 100, vatEur: vatCents / 100 };
}

/**
 * The single booking of the cancellation preview: paid, cancelled two days
 * before its start (01.08.2026, 09:00) under the tier of 48 hours, which
 * refunds half.
 */
const SINGLE_CANCELLATION = {
  cancellationDate: "30.07.2026, 09:00",
  cancellationReason: "Veranstaltung wurde abgesagt",
  refundPercentage: 50,
  hoursBeforeStart: 48,
  daysBeforeStart: 2,
  appliedTierHours: 48,
  appliedTierDays: 2,
};

/** A row of the settlement table, as `buildCancellationSettlement` makes it. */
function row(label, bruttoCents, vatCents) {
  const nettoCents = bruttoCents - vatCents;
  return {
    label,
    nettoEur: nettoCents / 100,
    vatEur: vatCents / 100,
    bruttoEur: bruttoCents / 100,
    netto: formatCurrency(nettoCents / 100 || 0),
    vat: formatCurrency(vatCents / 100 || 0),
    brutto: formatCurrency(bruttoCents / 100 || 0),
  };
}

/** The label of the last row, as the backend's `remainingLabel`. */
function remainingLabel(bruttoCents) {
  if (bruttoCents < 0) return "Verbleibende Erstattung";
  if (bruttoCents > 0) return "Verbleibende Zahlung";
  return "Verbleibender Betrag";
}

/** Negative amounts, as the backend's `buildTotals(..., { negative })`. */
function negativeTotals(bruttoCents, vatCents) {
  const nettoCents = bruttoCents - vatCents;
  return {
    nettoEur: nettoCents / 100,
    vatEur: vatCents / 100,
    bruttoEur: bruttoCents / 100,
    netto: formatNegativeCurrency(nettoCents / 100),
    vat: formatNegativeCurrency(vatCents / 100),
    brutto: formatNegativeCurrency(bruttoCents / 100),
  };
}

/** The positions refunded: each scaled by the refund, formatted negative. */
function refundedItems(items, scale) {
  return items.map((item) => {
    const unitPriceEur = item.unitPriceEur * scale;
    const totalPriceEur = item.totalPriceEur * scale;
    return {
      ...item,
      unitPriceEur,
      totalPriceEur,
      unitPrice: formatNegativeCurrency(unitPriceEur),
      totalPrice: formatNegativeCurrency(totalPriceEur),
    };
  });
}

/**
 * The sample of the cancellation receipt's preview: a single booking, as
 * the backend's `generateSingleCancellationReceipt` renders it - the
 * calculation of its one refund, the positions and totals refunded, and the
 * settlement table with one row of the share kept.
 *
 * @param {{ items: Object[], bruttoEur: number, vatEur: number, alreadyPaid: boolean }} booking
 */
export function buildCancellationSingleSample({
  items,
  bruttoEur,
  vatEur,
  alreadyPaid,
}) {
  const { refundPercentage, appliedTierDays, daysBeforeStart } =
    SINGLE_CANCELLATION;
  const scale = refundPercentage / 100;
  const originalCents = Math.round(Math.abs(bruttoEur) * 100);
  const originalVatCents = Math.round(Math.abs(vatEur) * 100);
  const refundCents = Math.round(originalCents * scale);
  const refundVatCents = Math.round(originalVatCents * scale);
  const retainedCents = originalCents - refundCents;
  const retainedVatCents = originalVatCents - refundVatCents;
  const paidCents = alreadyPaid ? originalCents : 0;
  const paidVatCents = alreadyPaid ? originalVatCents : 0;
  const remainingCents = retainedCents - paidCents;

  return {
    ...SINGLE_CANCELLATION,
    alreadyPaid,
    daysBeforeStartLabel: String(daysBeforeStart),
    timeBeforeStartLabel: `${daysBeforeStart} Tage`,
    timeBeforeStartText: `${daysBeforeStart} Tage`,
    appliedTierLabel: `bis ${appliedTierDays} Tage vor Beginn`,
    suggestedRefundPercentage: refundPercentage,
    calculationMode: "Automatisch nach Mandantenregel",
    adminOverride: false,
    isFullRefund: refundPercentage === 100,
    hasNoRefund: refundPercentage === 0,
    hasCancellationFee: retainedCents > 0,
    originalAmount: formatCurrency(originalCents / 100),
    refundAmount: formatCurrency(refundCents / 100),
    cancellationFee: formatCurrency(retainedCents / 100),
    totalAmount: formatNegativeCurrency(refundCents / 100),
    items: refundedItems(items, scale),
    totals: negativeTotals(refundCents, refundVatCents),
    settlement: {
      rows: [
        row("Ursprünglicher Rechnungsbetrag", originalCents, originalVatCents),
        row("Stornierung", -originalCents, -originalVatCents),
        row(
          `Einbehalt nach Erstattungsstufe (${100 - refundPercentage} %)`,
          retainedCents,
          retainedVatCents
        ),
        row("Bezahlter Betrag", -paidCents, -paidVatCents),
      ],
      remaining: row(
        remainingLabel(remainingCents),
        remainingCents,
        retainedVatCents - paidVatCents
      ),
    },
  };
}

/**
 * The settlement table of the withdrawal receipt, as the backend's
 * `buildWithdrawalSettlement`: the invoice reversed in full („Widerruf“),
 * what was paid set against it, no row for a share kept, since a withdrawal
 * costs nothing.
 *
 * @param {{ bruttoEur: number, vatEur: number, alreadyPaid: boolean }} amounts
 */
export function buildWithdrawalSettlementSample({
  bruttoEur,
  vatEur,
  alreadyPaid,
}) {
  const originalCents = Math.round(Math.abs(bruttoEur) * 100);
  const originalVatCents = Math.round(Math.abs(vatEur) * 100);
  const paidCents = alreadyPaid ? originalCents : 0;
  const paidVatCents = alreadyPaid ? originalVatCents : 0;

  return {
    rows: [
      row("Ursprünglicher Rechnungsbetrag", originalCents, originalVatCents),
      row("Widerruf", -originalCents, -originalVatCents),
      row("Bezahlter Betrag", -paidCents, -paidVatCents),
    ],
    remaining: row(remainingLabel(-paidCents), -paidCents, -paidVatCents),
  };
}
