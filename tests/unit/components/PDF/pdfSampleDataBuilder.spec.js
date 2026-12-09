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

/** The rendered table as plain text, whitespace normalised. */
function text(html) {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function cancellationPreview(pdfBookingTableMeta = null) {
  return buildPdfPreviewSampleData(
    "cancellation",
    "detailed",
    previewHandlebars(),
    pdfBookingTableMeta
  );
}

/**
 * The live preview of the cancellation template shows a series cancelled as
 * a whole, as the backend's PDF preview does (ECCdigital/tickets#1505).
 */
describe("the live preview of the cancellation receipt", () => {
  it("settles a series with one row of the share kept per tier", () => {
    const table = text(cancellationPreview().mainContent);

    expect(table).toContain(
      "Ursprünglicher Rechnungsbetrag 300,00 € 57,00 € 357,00 €"
    );
    expect(table).toContain("Stornierung -300,00 € -57,00 € -357,00 €");
    expect(table).toContain(
      "Einbehalt nach Erstattungsstufe (50 %, 1 Termin) 50,00 € 9,50 € 59,50 €"
    );
    expect(table).toContain(
      "Einbehalt nach Erstattungsstufe (0 %, 2 Termine) 0,00 € 0,00 € 0,00 €"
    );
    expect(table).toContain("Bezahlter Betrag -300,00 € -57,00 € -357,00 €");
    expect(table).toContain(
      "Verbleibende Erstattung -250,00 € -47,50 € -297,50 €"
    );
    expect(table.indexOf("(50 %, 1 Termin)")).toBeLessThan(
      table.indexOf("(0 %, 2 Termine)")
    );
  });

  it("heads the table with the group's number and span", () => {
    const table = text(cancellationPreview().mainContent);

    expect(table).toContain("Gruppennummer: G-2026-0042");
    expect(table).toContain(
      "Buchungszeitraum: 03.08.2026, 09:00 – 17.08.2026, 17:00"
    );
  });

  it("follows the table settings of the tenant in the head", () => {
    const noId = cancellationPreview({ showBookingId: false }).mainContent;
    expect(noId).not.toContain("Gruppennummer");
    expect(noId).toContain("Buchungszeitraum");

    const none = cancellationPreview({
      showBookingId: false,
      showBookingPeriod: false,
    }).mainContent;
    expect(none).not.toContain("pdf-booking-meta");
  });

  it("explains the refund per date of the series", () => {
    const sample = cancellationPreview();

    expect(sample.title).toBe("Sammel-Stornorechnung");
    expect(
      sample.refundCalculations.map((calculation) => [
        calculation.bookingId,
        calculation.appliedTierLabel,
        calculation.refundPercentage,
        calculation.refundAmount.replace(/\s/g, " "),
      ])
    ).toEqual([
      ["BK-2026-0042-1", "bis 2 Tage vor Beginn", 50, "59,50 €"],
      ["BK-2026-0042-2", "bis 7 Tage vor Beginn", 100, "119,00 €"],
      ["BK-2026-0042-3", "bis 7 Tage vor Beginn", 100, "119,00 €"],
    ]);
    expect(sample.refundPercentage).toBeUndefined();
  });
});

function withdrawalPreview(pdfBookingTableMeta = null) {
  return buildPdfPreviewSampleData(
    "withdrawal",
    "detailed",
    previewHandlebars(),
    pdfBookingTableMeta
  );
}

/**
 * The live preview of the withdrawal template settles the booking in the
 * cancellation receipt's table, as the backend's PDF preview does: no row
 * for a share kept, since a withdrawal costs nothing.
 */
describe("the live preview of the withdrawal receipt", () => {
  it("settles the booking instead of listing its positions", () => {
    const sample = withdrawalPreview();
    const table = text(sample.mainContent);
    const [original, reversal, paid] = sample.settlement.rows;

    expect(sample.mainContent).toContain("cancellation-settlement");
    expect(table).not.toContain("Einzelpreis");
    expect(table).not.toContain("Einbehalt");
    expect(sample.settlement.rows.map((row) => row.label)).toEqual([
      "Ursprünglicher Rechnungsbetrag",
      "Widerruf",
      "Bezahlter Betrag",
    ]);
    expect(reversal.bruttoEur).toBe(-original.bruttoEur);
    expect(paid.bruttoEur).toBe(-original.bruttoEur);
    expect(sample.settlement.remaining.label).toBe("Verbleibende Erstattung");
    expect(sample.settlement.remaining.bruttoEur).toBe(-original.bruttoEur);
    expect(sample.settlement.remaining.vatEur).toBe(-original.vatEur);
  });

  it("settles the six sample positions to the cent", () => {
    expect(text(withdrawalPreview().mainContent)).toContain(
      "Ursprünglicher Rechnungsbetrag 241,81 € 45,94 € 287,75 € " +
        "Widerruf -241,81 € -45,94 € -287,75 € " +
        "Bezahlter Betrag -241,81 € -45,94 € -287,75 € " +
        "Verbleibende Erstattung -241,81 € -45,94 € -287,75 €"
    );
  });

  it("heads the table with the booking, as the tenant's settings say", () => {
    expect(text(withdrawalPreview().mainContent)).toContain(
      "Buchungsnummer: BK-2026-0042"
    );

    const none = withdrawalPreview({
      showBookingId: false,
      showBookingPeriod: false,
      showPaymentDate: false,
      showPaymentMethod: false,
    }).mainContent;
    expect(none).not.toContain("pdf-booking-meta");
  });
});

/**
 * The sample positions of the live preview: the first six of the backend's
 * PDF preview (pdf-sample-data.js), which alone shows page breaks with 60.
 */
describe("the sample positions of the live preview", () => {
  it("are six, priced as the backend's, with 19/119 of the gross as VAT", () => {
    const { items, totals } = buildPdfPreviewSampleData(
      "receipt",
      "detailed",
      previewHandlebars()
    );

    expect(items).toHaveLength(6);
    expect(items[5].title).toBe("Marktstand Wochenmarkt – Position 6");
    expect([items[4].amount, items[4].unitPriceEur]).toEqual([2, 41.5]);
    expect(text(totals.brutto)).toBe("287,75 €");
    expect(text(totals.vat)).toBe("45,94 €");
    expect(text(totals.netto)).toBe("241,81 €");
  });
});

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

  it("shows payment date, payment method and the coupon", () => {
    const hb = previewHandlebars();
    const data = buildPdfPreviewSampleData("receipt", "detailed", hb);
    const html = hb.compile(TEMPLATE)(data);

    expect(html).toContain("<th>Zahlungsdatum</th>");
    expect(html).toContain("<th>Bezahlmethode</th>");
    expect(html).toContain("Kreditkarte");
    expect(html).toContain("Rabatt (Sommeraktion): -10,00 €");
  });

  it("follows the layout of the preview", () => {
    const hb = previewHandlebars();
    const data = buildPdfPreviewSampleData("receipt", "summary", hb);

    expect(hb.compile(TEMPLATE)(data)).toContain("pdf-items--summary");
  });
});
