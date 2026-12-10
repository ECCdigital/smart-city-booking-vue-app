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

function resolveLayout(layout) {
  return PDF_BOOKING_LAYOUTS.includes(layout)
    ? layout
    : DEFAULT_PDF_BOOKING_LAYOUT;
}

function renderPartial(Handlebars, data, partial = "pdfBookingItemsTable") {
  return Handlebars.compile(`{{> ${partial} }}`)(data);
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

  const resolvedLayout = resolveLayout(layout);
  const includePayment = templateType === "receipt";
  const booking = enrichBooking(base.booking, base.items, {
    includePayment,
  });
  const bookings = enrichBookings(base.bookings);
  const tableMeta = resolveBookingTableMeta(
    pdfBookingTableMeta ? { pdfBookingTableMeta } : null
  );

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
  } else if (templateType === "cancellation" && base.settlement) {
    result.mainContent = renderPartial(
      Handlebars,
      { settlement: base.settlement, booking, tableMeta },
      "pdfCancellationSettlementTable"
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
