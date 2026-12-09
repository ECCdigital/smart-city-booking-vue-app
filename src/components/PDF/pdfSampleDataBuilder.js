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
  buildCancellationSeriesSample,
  buildWithdrawalSettlementSample,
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
 * The cancellation preview is a series cancelled as a whole, as the
 * backend's PDF preview shows it: the settlement table headed by the group,
 * one row of the share kept per tier, and the calculation per date. Address,
 * place and bank details come from the shared sample.
 */
function buildCancellationPreview(base, Handlebars, tableMeta) {
  const series = buildCancellationSeriesSample();
  return {
    ...series,
    invoiceAddress: base.invoiceAddress,
    location: base.location,
    customerBankDetails: base.customerBankDetails,
    mainContent: renderPartial(
      Handlebars,
      {
        settlement: series.settlement,
        group: series.group,
        tableMeta,
        showGroupHeader: tableMeta.showBookingId || tableMeta.showBookingPeriod,
      },
      "pdfCancellationSettlementTable"
    ),
  };
}

/**
 * The withdrawal preview settles the sample booking in the cancellation
 * receipt's table, headed by the booking, as the backend's PDF preview does.
 */
function buildWithdrawalPreview(base, Handlebars, tableMeta) {
  const booking = enrichBooking(base.booking, base.items);
  const settlement = buildWithdrawalSettlementSample({
    bruttoEur: base.totals.bruttoEur,
    vatEur: base.totals.vatEur,
    alreadyPaid: base.alreadyPaid,
  });
  return {
    ...base,
    booking,
    bookings: enrichBookings(base.bookings),
    settlement,
    mainContent: renderPartial(
      Handlebars,
      { settlement, booking, tableMeta },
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
    return buildCancellationPreview(base, Handlebars, tableMeta);
  }
  if (templateType === "withdrawal") {
    return buildWithdrawalPreview(base, Handlebars, tableMeta);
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

  // layout and tableMeta for templates that call the table partials
  // themselves (`{{> pdfAggregatedReceiptTable … tableMeta=tableMeta}}`),
  // as the backend hands them to its documents.
  const result = {
    ...base,
    layout: resolvedLayout,
    tableMeta,
    booking,
    bookings,
  };

  if (templateType === "receipt") {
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
