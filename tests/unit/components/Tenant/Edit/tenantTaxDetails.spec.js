import { describe, expect, it } from "vitest";
import {
  isValidVatId,
  normalizeVatId,
  trimTaxDetail,
} from "@/components/Tenant/Edit/tenantTaxDetails";

describe("isValidVatId", () => {
  it.each(["", "   ", undefined, null])("accepts an empty value (%s)", (v) => {
    expect(isValidVatId(v)).toBe(true);
  });

  it.each([
    "DE123456789",
    " DE123456789 ",
    "de123456789",
    "ATU12345678",
    "NL123456789B01",
  ])("accepts %s", (v) => {
    expect(isValidVatId(v)).toBe(true);
  });

  it.each(["123456789", "D123456789", "DE", "DE 123456789", "DE-123456789"])(
    "refuses %s",
    (v) => {
      expect(isValidVatId(v)).toBe(false);
    }
  );
});

describe("normalizeVatId", () => {
  it("trims the edges and capitalizes", () => {
    expect(normalizeVatId(" de123456789 ")).toBe("DE123456789");
  });

  it("makes a missing value empty", () => {
    expect(normalizeVatId(null)).toBe("");
  });
});

describe("trimTaxDetail", () => {
  it("removes blanks at the edges only", () => {
    expect(trimTaxDetail("  12/345 67890 ")).toBe("12/345 67890");
  });

  it("makes a missing value empty", () => {
    expect(trimTaxDetail(undefined)).toBe("");
  });
});
