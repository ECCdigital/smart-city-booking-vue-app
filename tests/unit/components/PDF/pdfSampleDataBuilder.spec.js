import { describe, expect, it } from "vitest";
import Handlebars from "handlebars";
import { registerPdfRuntime } from "@/components/PDF/pdfHandlebarsRuntime.js";
import { buildPdfPreviewSampleData } from "@/components/PDF/pdfSampleDataBuilder.js";
import { PDF_BOOKING_LAYOUTS } from "@/components/PDF/pdfBookingLayoutConstants.js";

/** A fresh Handlebars instance set up as the template editor's preview does. */
function previewHandlebars() {
  const hb = Handlebars.create();
  registerPdfRuntime(hb);
  return hb;
}

const BOOKING_META = [
  "BK-2026-0042",
  "01.08.2026, 09:00",
  "15.07.2026, 10:24",
  "Überweisung",
];

describe("the receipt preview's bookingItemsTable", () => {
  it.each(PDF_BOOKING_LAYOUTS)(
    "in layout %s keeps items and totals and leaves the booking fields out",
    (layout) => {
      const data = buildPdfPreviewSampleData(
        "receipt",
        layout,
        previewHandlebars()
      );

      expect(data.bookingItemsTable).toContain("Gesamt (brutto)");
      expect(data.bookingItemsTable).toContain(data.totals.brutto);
      BOOKING_META.forEach((value) => {
        expect(data.bookingItemsTable).not.toContain(value);
        expect(data.bookingEntries).toContain(value);
      });
    }
  );
});

/**
 * A receipt template may call the series table itself; the preview hands it
 * tableMeta and layout as the backend does, so payment and discounts show.
 */
describe("the receipt preview's aggregated receipt table", () => {
  const TEMPLATE =
    "{{> pdfAggregatedReceiptTable bookings=bookings totals=totals tableMeta=tableMeta}}";

  it("shows payment date and payment method", () => {
    const hb = previewHandlebars();
    const data = buildPdfPreviewSampleData("receipt", "detailed", hb);
    const html = hb.compile(TEMPLATE)(data);

    expect(html).toContain("<th>Zahlungsdatum</th>");
    expect(html).toContain("<th>Bezahlmethode</th>");
    expect(html).toContain("Kreditkarte");
  });

  it("has rows that add up to the totals beneath them", () => {
    const data = buildPdfPreviewSampleData(
      "receipt",
      "detailed",
      previewHandlebars()
    );
    const euros = (label) =>
      Number(label.replace(/[^\d,-]/g, "").replace(",", "."));
    const rowsNetto = data.bookings.reduce(
      (sum, row) => sum + euros(row.netto),
      0
    );

    expect(data.bookings.flatMap((row) => row.items)).toEqual(data.items);
    expect(rowsNetto).toBeCloseTo(data.totals.nettoEur, 1);
  });

  it("follows the layout of the preview", () => {
    const hb = previewHandlebars();
    const data = buildPdfPreviewSampleData("receipt", "summary", hb);

    expect(hb.compile(TEMPLATE)(data)).toContain("pdf-items--summary");
  });
});
