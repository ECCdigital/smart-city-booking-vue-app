import { describe, expect, it } from "vitest";
import {
  formatIban,
  isValidBic,
  isValidIban,
  normalizeBankCode,
} from "@/utils/iban";

describe("iban", () => {
  it("reads IBAN and BIC without spaces and in capitals", () => {
    expect(normalizeBankCode(" de89 3704 0044 0532 0130 00 ")).toBe(
      "DE89370400440532013000"
    );
    expect(normalizeBankCode(null)).toBe("");
  });

  it("prints an IBAN in groups of four", () => {
    expect(formatIban("de89370400440532013000")).toBe(
      "DE89 3704 0044 0532 0130 00"
    );
    expect(formatIban("")).toBe("");
  });

  it.each(["DE89 3704 0044 0532 0130 00", "GB82 WEST 1234 5698 7654 32"])(
    "takes the valid IBAN %s",
    (iban) => {
      expect(isValidIban(iban)).toBe(true);
    }
  );

  it.each(["DE88 3704 0044 0532 0130 00", "DE89", "3704 0044", ""])(
    "refuses the IBAN „%s“",
    (iban) => {
      expect(isValidIban(iban)).toBe(false);
    }
  );

  it("takes a BIC of 8 or 11 characters", () => {
    expect(isValidBic("cobadeff")).toBe(true);
    expect(isValidBic("COBADEFFXXX")).toBe(true);
    expect(isValidBic("COBADEFFX")).toBe(false);
  });
});
