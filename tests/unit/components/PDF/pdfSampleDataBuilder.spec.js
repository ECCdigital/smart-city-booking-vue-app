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

/**
 * The six sample positions with amount and original unit price, and the
 * coupon of the original invoice under them, as listed.
 */
const POSITIONS = [
  "Sitzungsraum Rathaus – Position 1 (1x 12,50 € brutto)",
  "Beamer inkl. Leinwand – Position 2 (2x 19,75 € brutto)",
  "Bestuhlung (Reihe) – Position 3 (3x 27,00 € brutto)",
  "Sporthalle Feld 1 – Position 4 (1x 34,25 € brutto)",
  "Werkraum Volkshochschule – Position 5 (2x 41,50 € brutto)",
  "Marktstand Wochenmarkt – Position 6 (3x 12,50 € brutto)",
  "Rabatt (Sommeraktion): -10,00 €",
].join(" ");

function cancellationPreview(pdfBookingTableMeta = null) {
  return buildPdfPreviewSampleData(
    "cancellation",
    "detailed",
    previewHandlebars(),
    pdfBookingTableMeta
  );
}

/**
 * The live preview of the cancellation template shows the receipt of a
 * single booking: paid, cancelled two days before its start under the tier
 * that refunds half.
 */
describe("the live preview of the cancellation receipt", () => {
  it("settles the booking with one row of the share kept", () => {
    const table = text(cancellationPreview().mainContent);

    expect(table).toContain(
      "Ursprünglicher Rechnungsbetrag 233,40 € 44,35 € 277,75 € " +
        POSITIONS +
        " " +
        "Stornierung -233,40 € -44,35 € -277,75 € " +
        "Einbehalt nach Erstattungsstufe (50 %) 116,70 € 22,17 € 138,87 € " +
        "Bezahlter Betrag -233,40 € -44,35 € -277,75 € " +
        "Verbleibende Erstattung -116,70 € -22,18 € -138,88 €"
    );
    expect(table).not.toContain("Termin");
  });

  it("heads the table with the booking, not a group", () => {
    const table = text(cancellationPreview().mainContent);

    expect(table).toContain("Buchungsnummer: BK-2026-0042");
    expect(table).not.toContain("Gruppennummer");

    const none = cancellationPreview({
      showBookingId: false,
      showBookingPeriod: false,
      showPaymentDate: false,
      showPaymentMethod: false,
    }).mainContent;
    expect(none).not.toContain("pdf-booking-meta");
  });

  it("explains the one refund, without a list of bookings", () => {
    const sample = cancellationPreview();

    expect(sample.title).toBe("Stornorechnung");
    expect(sample.bookingId).toBe("BK-2026-0042");
    expect(sample.refundCalculations).toBeUndefined();
    expect(sample.bookings).toBeUndefined();
    expect(sample.group).toBeUndefined();
    expect([
      sample.timeBeforeStartText,
      sample.appliedTierLabel,
      sample.refundPercentage,
      sample.isFullRefund,
      sample.hasCancellationFee,
    ]).toEqual(["2 Tage", "bis 2 Tage vor Beginn", 50, false, true]);
    expect(
      [sample.refundAmount, sample.cancellationFee, sample.totalAmount].map(
        (amount) => text(amount)
      )
    ).toEqual(["138,88 €", "138,87 €", "-138,88 €"]);
    expect(text(sample.totals.brutto)).toBe("-138,88 €");
  });
});

function settlementTable(type, layout, pdfBookingTableMeta = null) {
  return buildPdfPreviewSampleData(
    type,
    layout,
    previewHandlebars(),
    pdfBookingTableMeta
  ).mainContent;
}

/**
 * The settlement table follows the layout of the tenant, as the receipt's
 * table does: summary, compact or detailed.
 */
describe("the settlement table in the three layouts", () => {
  it("lists label and gross amount per row in the summary", () => {
    const html = settlementTable("cancellation", "summary");
    const table = text(html);

    expect(html).toContain("pdf-items--summary");
    expect(html).not.toContain("<th");
    expect(table).toContain(
      "Buchungsnummer BK-2026-0042 " +
        "Ursprünglicher Rechnungsbetrag 277,75 € " +
        "Stornierung -277,75 € " +
        "Einbehalt nach Erstattungsstufe (50 %) 138,87 € " +
        "Bezahlter Betrag -277,75 € " +
        "Verbleibende Erstattung (netto) -116,70 € " +
        "zzgl. MwSt. -22,18 € " +
        "Verbleibende Erstattung (brutto) -138,88 € " +
        "Buchungszeitraum 01.08.2026, 09:00 – 01.08.2026, 17:00 " +
        "Buchungsobjekt Sitzungsraum Rathaus – Position 1, Menge: 1"
    );
  });

  it("heads the compact table with the booking and sums up net and VAT", () => {
    const html = settlementTable("cancellation", "compact");
    const table = text(html);

    expect(html).toContain("pdf-items--compact");
    expect(table).toContain(
      "Buchung BK-2026-0042 &nbsp;·&nbsp; 01.08.2026, 09:00 – 01.08.2026, 17:00 " +
        "Position Brutto " +
        "Ursprünglicher Rechnungsbetrag 277,75 € " +
        POSITIONS +
        " Stornierung -277,75 € " +
        "Einbehalt nach Erstattungsstufe (50 %) 138,87 € " +
        "Bezahlter Betrag -277,75 € " +
        "Netto -116,70 € &nbsp;·&nbsp; zzgl. MwSt. -22,18 € " +
        "Verbleibende Erstattung -138,88 €"
    );
  });

  it("keeps net, VAT and gross per row in the detailed table", () => {
    const html = settlementTable("cancellation", "detailed");

    expect(html).toContain("pdf-items--detailed");
    expect(text(html)).toContain(
      "Position Netto MwSt. Brutto " +
        "Ursprünglicher Rechnungsbetrag 233,40 € 44,35 € 277,75 € " +
        POSITIONS +
        " Stornierung -233,40 € -44,35 € -277,75 €"
    );
  });

  it.each(["compact", "detailed"])(
    "lists each position in layout %s once, under the original amount",
    (layout) => {
      const html = settlementTable("cancellation", layout);

      expect(html.match(/<tr class="position">/g)).toHaveLength(6);
      expect(html.indexOf("Ursprünglicher Rechnungsbetrag")).toBeLessThan(
        html.indexOf('<tr class="position">')
      );
      expect(html.lastIndexOf('<tr class="position">')).toBeLessThan(
        html.indexOf("Stornierung")
      );
    }
  );

  it("adds the coupon back, by the share refunded, to the refunded positions", () => {
    expect(cancellationPreview().coupon.discountLabel).toBe("+5,00 €");
    expect(withdrawalPreview().coupon.discountLabel).toBe("+10,00 €");
  });

  it.each(["compact", "detailed"])(
    "keeps the coupon row in layout %s out of the reach of coupon styles",
    (layout) => {
      const html = settlementTable("cancellation", layout);

      // Older templates right-align `.booked-items .coupon td:last-child`.
      expect(html).toContain('<tr class="position position-coupon">');
      expect(html).not.toMatch(/class="(?:[^"]* )?coupon(?: [^"]*)?"/);
    }
  );

  it("leaves the positions out of the summary", () => {
    expect(settlementTable("cancellation", "summary")).not.toContain(
      'class="position"'
    );
  });

  it.each(["compact", "detailed"])(
    "lists the positions of the withdrawal in layout %s too",
    (layout) => {
      expect(text(settlementTable("withdrawal", layout))).toContain(
        "Ursprünglicher Rechnungsbetrag"
      );
      expect(text(settlementTable("withdrawal", layout))).toContain(POSITIONS);
    }
  );

  it.each(["summary", "compact"])(
    "leaves the booking out in layout %s where the tenant says so",
    (layout) => {
      const table = text(
        settlementTable("cancellation", layout, {
          showBookingId: false,
          showBookingPeriod: false,
          showPaymentDate: false,
          showPaymentMethod: false,
        })
      );

      expect(table).not.toContain("BK-2026-0042");
      expect(table).not.toContain("01.08.2026, 09:00");
    }
  );

  it.each(PDF_BOOKING_LAYOUTS)(
    "settles the withdrawal in layout %s without a share kept",
    (layout) => {
      const table = text(settlementTable("withdrawal", layout));

      expect(table).toContain("Widerruf -");
      expect(table).toContain("Verbleibende Erstattung");
      expect(table).not.toContain("Einbehalt");
    }
  );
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
 * The live preview of the withdrawal template shows the receipt of a single
 * booking, settled in the cancellation receipt's table: no row for a share
 * kept, since a withdrawal costs nothing.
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
      "Ursprünglicher Rechnungsbetrag 233,40 € 44,35 € 277,75 € " +
        POSITIONS +
        " " +
        "Widerruf -233,40 € -44,35 € -277,75 € " +
        "Bezahlter Betrag -233,40 € -44,35 € -277,75 € " +
        "Verbleibende Erstattung -233,40 € -44,35 € -277,75 €"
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

  it("carries no list of bookings", () => {
    expect(withdrawalPreview().bookings).toBeUndefined();
  });

  it("names the booking and the amount of its table in the text", () => {
    const sample = withdrawalPreview();

    expect(sample.bookingId).toBe("BK-2026-0042");
    expect(
      [sample.refundAmount, sample.totalAmount].map((amount) => text(amount))
    ).toEqual(["277,75 €", "-277,75 €"]);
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
