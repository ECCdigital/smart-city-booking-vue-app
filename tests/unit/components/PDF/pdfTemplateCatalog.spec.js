import { describe, expect, it } from "vitest";
import {
  findMissingRequiredVariables,
  getPdfTemplateCatalogEntry,
  isValidPdfTemplate,
} from "@/components/PDF/pdfTemplateCatalog";
import { getVariablesForContext } from "@/components/Mail/templateVariables";

/** The HTML of a catalog entry's default blocks, as the block editor holds it. */
function defaultBlocksHtml(entry) {
  return entry
    .defaultBlocks()
    .flatMap((row) => row.columns)
    .flatMap((column) => column.blocks)
    .map((block) => block.html || block.text || "")
    .join("\n");
}

/** The withdrawal receipt („Widerrufbeleg“) beside the cancellation template. */
describe("the withdrawal receipt template", () => {
  const entry = getPdfTemplateCatalogEntry("withdrawal");

  it("is a catalog entry with its own variables and sample data", () => {
    expect(entry.title).toBe("Widerrufbeleg-Vorlage");
    expect(getVariablesForContext("withdrawal")).toBe(entry.variables);
    expect(entry.sampleData).toMatchObject({
      title: "Widerrufbeleg",
      withdrawalNumber: expect.any(String),
    });
  });

  it("starts from default blocks that carry every required variable", () => {
    const html = defaultBlocksHtml(entry);

    expect(findMissingRequiredVariables(html, entry.requiredVariables)).toEqual(
      []
    );
    expect(html).toContain("{{withdrawalNumber}}");
    expect(html).toContain("keine Kosten");
    expect(html).not.toContain("cancellationFee");
  });

  it("offers only variables the backend fills for a withdrawal", () => {
    const names = entry.variables.map((variable) => variable.name);

    expect(names).toEqual(
      expect.arrayContaining([
        "withdrawalNumber",
        "withdrawalDate",
        "hasOriginalDocument",
        "alreadyPaid",
        "refundAmount",
      ])
    );
    expect(names).not.toContain("cancellationFee");
    expect(names).not.toContain("refundCalculations");
  });

  it("wraps its body into a valid document", () => {
    expect(
      isValidPdfTemplate(
        entry.buildDocument("<p>x</p>", entry.defaultPageTemplates())
      )
    ).toBe(true);
  });
});

/**
 * The backend stores these default blocks as a new tenant's cancellation
 * template, so they keep what the backend's default always showed: how the
 * refund was calculated („Automatisch nach Mandantenregel“).
 */
describe("the cancellation template's default blocks", () => {
  it("name the calculation mode of the refund", () => {
    const html = defaultBlocksHtml(getPdfTemplateCatalogEntry("cancellation"));
    expect(html.match(/\{\{calculationMode\}\}/g)).toHaveLength(2);
  });
});

/**
 * A receipt carries its table either as `bookingEntries` or as
 * `bookingItemsTable` with the four booking fields the table then leaves out.
 */
describe("the receipt template's required table", () => {
  const entry = getPdfTemplateCatalogEntry("receipt");
  const address = "{{{receiptAddress}}}";
  const bookingFields =
    "{{booking.id}} {{booking.period}} {{booking.paymentDate}} {{booking.paymentMethod}}";

  it("is met by bookingEntries", () => {
    expect(
      findMissingRequiredVariables(
        `${address} {{{bookingEntries}}}`,
        entry.requiredVariables
      )
    ).toEqual([]);
  });

  it("is met by bookingItemsTable with all four booking fields", () => {
    expect(
      findMissingRequiredVariables(
        `${address} {{issueDate}} {{{bookingItemsTable}}} ${bookingFields}`,
        entry.requiredVariables
      )
    ).toEqual([]);
  });

  it("names the booking field bookingItemsTable lacks", () => {
    expect(
      findMissingRequiredVariables(
        `${address} {{{bookingItemsTable}}} {{booking.id}} {{booking.period}} {{booking.paymentDate}}`,
        entry.requiredVariables
      )
    ).toEqual(["{{booking.paymentMethod}}"]);
  });

  it("names bookingEntries when neither table is there", () => {
    expect(
      findMissingRequiredVariables(
        `${address} ${bookingFields}`,
        entry.requiredVariables
      )
    ).toEqual(["{{{bookingEntries}}}"]);
  });

  it("offers issueDate, bookingCount, groupBookingId and bookingItemsTable with sample data", () => {
    const names = entry.variables.map((variable) => variable.name);

    expect(names).toEqual(
      expect.arrayContaining([
        "issueDate",
        "bookingCount",
        "groupBookingId",
        "bookingItemsTable",
      ])
    );
    expect(entry.sampleData.issueDate).toMatch(/^\d{2}\.\d{2}\.\d{4}$/);
    expect(entry.sampleData.bookingCount).toBe(1);
    // The sample is a single receipt, which belongs to no series.
    expect(entry.sampleData.isAggregated).toBe(false);
    expect(entry.sampleData.groupBookingId).toBeNull();
    expect(entry.sampleData.bookingItemsTable).toContain("<table");
    expect(entry.sampleData.bookingItemsTable).not.toContain("Buchungsnummer");
  });
});

/** The tenant's tax details as issuer. */
describe("the tenant's VAT ID and tax number", () => {
  it.each(["invoice", "cancellation", "withdrawal"])(
    "are variables of the %s template with sample values",
    (key) => {
      const entry = getPdfTemplateCatalogEntry(key);
      const names = entry.variables.map((variable) => variable.name);

      expect(names).toEqual(
        expect.arrayContaining(["tenantVatId", "tenantTaxNumber"])
      );
      expect(entry.sampleData.tenantVatId).toBe("DE123456789");
      expect(entry.sampleData.tenantTaxNumber).toBe("12/345/67890");
    }
  );

  it("are not variables of the payment receipt", () => {
    const names = getPdfTemplateCatalogEntry("receipt").variables.map(
      (variable) => variable.name
    );

    expect(names).not.toContain("tenantVatId");
    expect(names).not.toContain("tenantTaxNumber");
  });

  it.each(["invoice", "cancellation", "withdrawal"])(
    "leave the default blocks of the %s template unchanged",
    (key) => {
      const html = defaultBlocksHtml(getPdfTemplateCatalogEntry(key));

      expect(html).not.toContain("tenantVatId");
      expect(html).not.toContain("tenantTaxNumber");
    }
  );
});
