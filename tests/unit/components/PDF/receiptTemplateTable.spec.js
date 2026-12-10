import { describe, expect, it, vi } from "vitest";
import Handlebars from "handlebars";
import { registerPdfRuntime } from "@/components/PDF/pdfHandlebarsRuntime.js";
import { buildPdfPreviewSampleData } from "@/components/PDF/pdfSampleDataBuilder.js";
import {
  findBlockingMissingVariables,
  getPdfTemplateCatalogEntry,
} from "@/components/PDF/pdfTemplateCatalog.js";
import PdfTemplateEditorDialog from "@/components/PDF/PdfTemplateEditorDialog.vue";

/** A fresh Handlebars instance set up as the template editor's preview does. */
function previewHandlebars() {
  const hb = Handlebars.create();
  registerPdfRuntime(hb);
  return hb;
}

const receipt = getPdfTemplateCatalogEntry("receipt");
const BOOKING_FIELDS =
  "{{booking.id}} {{booking.period}} {{booking.paymentDate}} {{booking.paymentMethod}}";

/**
 * The backend refuses a receipt template without its booking table
 * (ECCdigital/tickets#1488), so the editor does not take it over either.
 * Other required placeholders stay a warning.
 */
describe("the receipt template's table blocks taking the template over", () => {
  it("names bookingEntries when there is no table", () => {
    expect(
      findBlockingMissingVariables(
        "{{{receiptAddress}}}",
        receipt.requiredVariables
      )
    ).toEqual(["{{{bookingEntries}}}"]);
  });

  it("names booking.paymentMethod when bookingItemsTable lacks it", () => {
    expect(
      findBlockingMissingVariables(
        "{{{bookingItemsTable}}} {{booking.id}} {{booking.period}} {{booking.paymentDate}}",
        receipt.requiredVariables
      )
    ).toEqual(["{{booking.paymentMethod}}"]);
  });

  it("lets a template with bookingItemsTable and all four fields pass, without receiptAddress", () => {
    expect(
      findBlockingMissingVariables(
        `{{{bookingItemsTable}}} ${BOOKING_FIELDS}`,
        receipt.requiredVariables
      )
    ).toEqual([]);
  });

  it("blocks nothing for a type without a blocking requirement", () => {
    const invoice = getPdfTemplateCatalogEntry("invoice");
    expect(
      findBlockingMissingVariables("<p></p>", invoice.requiredVariables)
    ).toEqual([]);
  });

  /**
   * Exercised with a stand-in context, as in PdfTemplateEditorDialog.spec.js:
   * the dialog's palette, preview and block editor do not decide this.
   */
  it("the editor names what the submitted document lacks and does not submit", () => {
    const composedOutput =
      "{{{bookingItemsTable}}} {{booking.id}} {{booking.period}} {{booking.paymentDate}}";
    const blockingMissing =
      PdfTemplateEditorDialog.computed.blockingMissing.call({
        catalog: receipt,
        composedOutput,
      });
    expect(blockingMissing).toEqual(["{{booking.paymentMethod}}"]);

    const $emit = vi.fn();
    PdfTemplateEditorDialog.methods.onSave.call({
      blockingMissing,
      $emit,
      composeOutput: () => composedOutput,
    });
    expect($emit).not.toHaveBeenCalled();
  });

  it("the editor counts a field in the footer, as the backend does", () => {
    const composedOutput =
      "{{{bookingItemsTable}}} {{booking.id}} {{booking.period}} {{booking.paymentDate}}" +
      "<template data-pdf-footer>{{booking.paymentMethod}}</template>";
    expect(
      PdfTemplateEditorDialog.computed.blockingMissing.call({
        catalog: receipt,
        composedOutput,
      })
    ).toEqual([]);
  });
});

/**
 * A single receipt's template may call `{{> pdfBookingItemsTable}}` itself.
 * In the compact layout the partial shows the meta line only from
 * `compactMetaHtml`, which the receipt preview hands over as the backend does.
 */
describe("the receipt preview's own booking items table", () => {
  it.each(["detailed", "compact"])(
    "shows the booking's meta in layout %s",
    (layout) => {
      const hb = previewHandlebars();
      const data = buildPdfPreviewSampleData("receipt", layout, hb);
      const html = hb.compile("{{> pdfBookingItemsTable}}")(data);

      expect(html).toContain(data.booking.id);
      expect(html).toContain(data.booking.paymentMethod);
    }
  );
});

/** The backend hands layout and tableMeta to receipts only. */
describe("the preview of the other documents", () => {
  it.each(["invoice", "cancellation", "withdrawal"])(
    "%s carries neither layout nor tableMeta",
    (templateType) => {
      const data = buildPdfPreviewSampleData(
        templateType,
        "summary",
        previewHandlebars()
      );

      expect(data.layout).toBeUndefined();
      expect(data.tableMeta).toBeUndefined();
    }
  );
});
