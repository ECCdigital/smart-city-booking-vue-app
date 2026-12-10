import { SAMPLE_DATA } from "@/components/Mail/templateVariables.js";
import {
  resolveBookingTableMeta,
  buildCompactMetaHtml,
  HIDDEN_PDF_BOOKING_TABLE_META,
} from "@/components/PDF/pdfBookingTableMeta.js";
import {
  PDF_BOOKING_LAYOUTS,
  DEFAULT_PDF_BOOKING_LAYOUT,
} from "@/components/PDF/pdfBookingLayoutConstants.js";
import {
  formatCurrency,
  formatNegativeCurrency,
} from "@/components/PDF/pdfHandlebarsRuntime.js";
import {
  buildCancellationSingleSample,
  buildWithdrawalSettlementSample,
  discountedTotalsSample,
  originalCouponSample,
  refundedCouponSample,
} from "@/components/PDF/pdfCancellationSampleData.js";

function resolveLayout(layout) {
  return PDF_BOOKING_LAYOUTS.includes(layout)
    ? layout
    : DEFAULT_PDF_BOOKING_LAYOUT;
}

function renderPartial(Handlebars, data, name = "pdfBookingItemsTable") {
  return Handlebars.compile(`{{> ${name} }}`)(data);
}

/**
 * The positions of the original invoice, as the settlement table lists them
 * under „Ursprünglicher Rechnungsbetrag“ in the compact and detailed
 * layouts: title, amount and original unit price of each, and whether
 * that price is gross or net - gross here, as the sample prices are.
 */
function originalPositionsOf(items = []) {
  return items.map((item) => ({
    title: item.title,
    amount: item.amount,
    price: formatCurrency(item.unitPriceEur),
    priceBasis: "brutto",
  }));
}

/**
 * What the settlement table of a single booking's receipt needs: its rows,
 * the positions and the coupon of the original invoice, the booking in its
 * head, and the layout of the tenant - summary, compact or detailed, as the
 * receipt's table.
 */
function settlementTableData(settlement, base, booking, tableMeta, layout) {
  return {
    layout,
    settlement,
    positions: originalPositionsOf(base.items),
    originalCoupon: originalCouponSample(),
    booking,
    tableMeta,
    compactMetaHtml: buildCompactMetaHtml(booking, tableMeta),
  };
}

/**
 * The cancellation preview is the receipt of a single booking, as the
 * backend's `generateSingleCancellationReceipt` renders it: the settlement
 * table headed by the booking, with one row of the share kept. It carries
 * no list of bookings, as the backend gives a single receipt none.
 */
function buildCancellationPreview(base, Handlebars, tableMeta, layout) {
  // eslint-disable-next-line no-unused-vars
  const { bookings, ...single } = base;
  const booking = enrichBooking(base.booking, base.items);
  const original = discountedTotalsSample(base.items);
  const sample = buildCancellationSingleSample({
    items: base.items,
    bruttoEur: original.bruttoEur,
    vatEur: original.vatEur,
    alreadyPaid: base.alreadyPaid,
  });
  return {
    ...single,
    ...sample,
    coupon: refundedCouponSample(sample.refundPercentage / 100),
    bookingId: booking.id,
    booking,
    mainContent: renderPartial(
      Handlebars,
      settlementTableData(sample.settlement, base, booking, tableMeta, layout),
      "pdfCancellationSettlementTable"
    ),
  };
}

/**
 * The withdrawal preview is the receipt of a single booking, as the
 * backend's `generateWithdrawalReceipt` renders it: the booking settled in
 * the cancellation receipt's table, headed by the booking, and no list of
 * bookings.
 */
function buildWithdrawalPreview(base, Handlebars, tableMeta, layout) {
  // eslint-disable-next-line no-unused-vars
  const { bookings, ...single } = base;
  const booking = enrichBooking(base.booking, base.items);
  const original = discountedTotalsSample(base.items);
  const settlement = buildWithdrawalSettlementSample({
    ...original,
    alreadyPaid: base.alreadyPaid,
  });
  // A withdrawal annuls the whole invoice, paid or not.
  const originalEur = settlement.rows[0].bruttoEur;
  return {
    ...single,
    bookingId: booking.id,
    originalAmount: formatCurrency(originalEur),
    refundAmount: formatCurrency(originalEur),
    totalAmount: formatNegativeCurrency(originalEur),
    coupon: refundedCouponSample(1),
    booking,
    settlement,
    mainContent: renderPartial(
      Handlebars,
      settlementTableData(settlement, base, booking, tableMeta, layout),
      "pdfCancellationSettlementTable"
    ),
  };
}

function buildSummaryItems(items = []) {
  return items.map((item) => ({
    label: item.title,
    amount: item.amount,
  }));
}

function enrichBooking(booking, items, { includePayment = false } = {}) {
  return {
    ...booking,
    hasPayment: includePayment,
    summaryItems: booking.summaryItems || buildSummaryItems(items),
  };
}

function enrichBookings(bookings = []) {
  return bookings.map((row) => ({
    ...row,
    summaryItems: row.summaryItems || buildSummaryItems(row.items || []),
  }));
}

/**
 * The single receipt's `bookingItemsTable`: the same table as
 * `bookingEntries`, rendered with every switch of `pdfBookingTableMeta` off,
 * so it carries neither booking number, period nor payment.
 */
function renderBookingItemsTable(Handlebars, tablePayload) {
  const tableMeta = resolveBookingTableMeta(
    null,
    HIDDEN_PDF_BOOKING_TABLE_META
  );
  return renderPartial(Handlebars, {
    ...tablePayload,
    tableMeta,
    compactMetaHtml: buildCompactMetaHtml(tablePayload.booking, tableMeta),
  });
}

/**
 * Builds preview sample data for the PDF template editor, rendering
 * bookingEntries / mainContent with the same partials as the backend.
 */
export function buildPdfPreviewSampleData(
  templateType,
  layout,
  Handlebars,
  pdfBookingTableMeta = null
) {
  const base = SAMPLE_DATA[templateType];
  if (!base || !Handlebars) {
    return base || {};
  }

  const tableMeta = resolveBookingTableMeta(
    pdfBookingTableMeta ? { pdfBookingTableMeta } : null
  );
  if (templateType === "cancellation") {
    return buildCancellationPreview(
      base,
      Handlebars,
      tableMeta,
      resolveLayout(layout)
    );
  }
  if (templateType === "withdrawal") {
    return buildWithdrawalPreview(
      base,
      Handlebars,
      tableMeta,
      resolveLayout(layout)
    );
  }

  const resolvedLayout = resolveLayout(layout);
  const includePayment = templateType === "receipt";
  const booking = enrichBooking(base.booking, base.items, {
    includePayment,
  });
  const bookings = enrichBookings(base.bookings);

  const tablePayload = {
    layout: resolvedLayout,
    items: base.items,
    coupon: base.coupon,
    totals: base.totals,
    booking,
    tableMeta,
    compactMetaHtml: buildCompactMetaHtml(booking, tableMeta),
  };

  const result = {
    ...base,
    booking,
    bookings,
  };

  if (templateType === "receipt") {
    // For templates that call the table partials themselves
    // (`{{> pdfAggregatedReceiptTable … tableMeta=tableMeta}}`,
    // `{{> pdfBookingItemsTable}}`), as the backend hands them to receipts
    // only.
    result.layout = resolvedLayout;
    result.tableMeta = tableMeta;
    result.compactMetaHtml = tablePayload.compactMetaHtml;
    const receiptTable = { ...tablePayload, tableClass: "booking-detail" };
    result.bookingEntries = renderPartial(Handlebars, receiptTable);
    result.bookingItemsTable = renderBookingItemsTable(
      Handlebars,
      receiptTable
    );
  } else {
    result.mainContent = renderPartial(Handlebars, {
      ...tablePayload,
      tableClass: "booked-items",
      booking: enrichBooking(base.booking, base.items, {
        includePayment: false,
      }),
    });
  }

  return result;
}

export { DEFAULT_PDF_BOOKING_LAYOUT } from "@/components/PDF/pdfBookingLayoutConstants.js";
