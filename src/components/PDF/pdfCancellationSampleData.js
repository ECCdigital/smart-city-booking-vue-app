import {
  formatCurrency,
  formatNegativeCurrency,
} from "@/components/PDF/pdfHandlebarsRuntime.js";

// Keep in sync with backend: pdf-service/pdf-sample-data.js
// (buildCancellationSampleData, buildWithdrawalSampleData) and
// cancellation-settlement.js, so the live preview shows what the PDF
// preview shows.

const GROUP_BOOKING_ID = "G-2026-0042";

/**
 * A series of three dates of 119,00 € (19,00 € VAT), cancelled together on
 * 01.08.2026: the first two days before its start under the tier of 48
 * hours (50 % back), the others under the tier of 7 days (all back).
 */
const SERIES_DATES = [
  {
    day: "03",
    refundPercentage: 50,
    hoursBeforeStart: 48,
    daysBeforeStart: 2,
    appliedTierHours: 48,
    appliedTierDays: 2,
  },
  {
    day: "10",
    refundPercentage: 100,
    hoursBeforeStart: 216,
    daysBeforeStart: 9,
    appliedTierHours: 168,
    appliedTierDays: 7,
  },
  {
    day: "17",
    refundPercentage: 100,
    hoursBeforeStart: 384,
    daysBeforeStart: 16,
    appliedTierHours: 168,
    appliedTierDays: 7,
  },
].map((date, index) => {
  const priceCents = 11900;
  const vatCents = 1900;
  const refundCents = (priceCents * date.refundPercentage) / 100;
  return {
    ...date,
    id: `BK-2026-0042-${index + 1}`,
    period: `${date.day}.08.2026, 09:00 – ${date.day}.08.2026, 17:00`,
    priceCents,
    vatCents,
    refundCents,
    refundVatCents: (vatCents * date.refundPercentage) / 100,
    feeCents: priceCents - refundCents,
  };
});

function sum(field) {
  return SERIES_DATES.reduce((total, date) => total + date[field], 0);
}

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

function buildSettlement() {
  const originalCents = sum("priceCents");
  const originalVatCents = sum("vatCents");
  const kept = (percentage) =>
    SERIES_DATES.filter((date) => date.refundPercentage === percentage);
  const keptRow = (percentage, label) =>
    row(
      label,
      kept(percentage).reduce((total, date) => total + date.feeCents, 0),
      kept(percentage).reduce(
        (total, date) => total + date.vatCents - date.refundVatCents,
        0
      )
    );
  const retainedRows = [
    keptRow(50, "Einbehalt nach Erstattungsstufe (50 %, 1 Termin)"),
    keptRow(100, "Einbehalt nach Erstattungsstufe (0 %, 2 Termine)"),
  ];
  const retainedCents = sum("feeCents");
  const retainedVatCents = originalVatCents - sum("refundVatCents");

  return {
    rows: [
      row("Ursprünglicher Rechnungsbetrag", originalCents, originalVatCents),
      row("Stornierung", -originalCents, -originalVatCents),
      ...retainedRows,
      row("Bezahlter Betrag", -originalCents, -originalVatCents),
    ],
    remaining: row(
      "Verbleibende Erstattung",
      retainedCents - originalCents,
      retainedVatCents - originalVatCents
    ),
  };
}

/**
 * The sample of the cancellation receipt's PDF preview: a series cancelled
 * as a whole, as the aggregated cancellation receipt renders it. `settlement`
 * and `group` feed the partial `pdfCancellationSettlementTable`.
 */
export function buildCancellationSeriesSample() {
  const refundCents = sum("refundCents");
  const feeCents = sum("feeCents");

  return {
    title: "Sammel-Stornorechnung",
    cancellationNumber: "ST-1042-1",
    originalInvoiceNumber: "RE-1042-1",
    originalInvoiceDate: "18.07.2026",
    cancellationDate: "01.08.2026, 09:00",
    cancellationReason: "Veranstaltung wurde abgesagt",
    alreadyPaid: true,
    originalAmount: formatCurrency(sum("priceCents") / 100),
    refundAmount: formatCurrency(refundCents / 100),
    cancellationFee: formatCurrency(feeCents / 100),
    refundCalculations: SERIES_DATES.map((date) => ({
      bookingId: date.id,
      hoursBeforeStart: date.hoursBeforeStart,
      daysBeforeStart: date.daysBeforeStart,
      daysBeforeStartLabel: String(date.daysBeforeStart),
      timeBeforeStartLabel: `${date.daysBeforeStart} Tage`,
      timeBeforeStartText: `${date.daysBeforeStart} Tage`,
      appliedTierLabel: `bis ${date.appliedTierDays} Tage vor Beginn`,
      suggestedRefundPercentage: date.refundPercentage,
      refundPercentage: date.refundPercentage,
      appliedTierHours: date.appliedTierHours,
      appliedTierDays: date.appliedTierDays,
      calculationMode: "Automatisch nach Mandantenregel",
      adminOverride: false,
      isFullRefund: date.refundPercentage === 100,
      hasNoRefund: date.refundPercentage === 0,
      hasCancellationFee: date.feeCents > 0,
      refundAmount: formatCurrency(date.refundCents / 100),
      cancellationFee: formatCurrency(date.feeCents / 100),
    })),
    isFullRefund: false,
    hasNoRefund: false,
    hasCancellationFee: feeCents > 0,
    totalAmount: formatNegativeCurrency(refundCents / 100),
    bookingId: GROUP_BOOKING_ID,
    group: {
      id: GROUP_BOOKING_ID,
      period: "03.08.2026, 09:00 – 17.08.2026, 17:00",
    },
    bookings: SERIES_DATES.map((date) => ({
      id: date.id,
      period: date.period,
      refundPercentage: date.refundPercentage,
      ...negativeTotals(date.refundCents, date.refundVatCents),
    })),
    totals: negativeTotals(refundCents, sum("refundVatCents")),
    settlement: buildSettlement(),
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
  const remainingLabel =
    paidCents > 0 ? "Verbleibende Erstattung" : "Verbleibender Betrag";

  return {
    rows: [
      row("Ursprünglicher Rechnungsbetrag", originalCents, originalVatCents),
      row("Widerruf", -originalCents, -originalVatCents),
      row("Bezahlter Betrag", -paidCents, -paidVatCents),
    ],
    remaining: row(remainingLabel, -paidCents, -paidVatCents),
  };
}
