import { describe, expect, it } from "vitest";
import { getPdfTemplateCatalogEntry } from "@/components/PDF/pdfTemplateCatalog";

/** The HTML of a catalog entry's default blocks, as the block editor holds it. */
function defaultBlocksHtml(entry) {
  return entry
    .defaultBlocks()
    .flatMap((row) => row.columns)
    .flatMap((column) => column.blocks)
    .map((block) => block.html || block.text || "")
    .join("\n");
}

/** The tenant's tax details as issuer (ECCdigital/tickets#1600). */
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
