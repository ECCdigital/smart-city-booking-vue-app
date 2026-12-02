import { describe, expect, it } from "vitest";
import { missesMandatoryCheckoutBookable } from "@/utils/checkoutBookables";

const BOOKABLES = [{ id: "a" }, { id: "c" }];

describe("missesMandatoryCheckoutBookable", () => {
  it("holds for a Pflicht-Zusatz whose bookable is gone", () => {
    expect(
      missesMandatoryCheckoutBookable(
        [
          { bookableId: "c", mandatory: false },
          { bookableId: "x", mandatory: true },
        ],
        BOOKABLES
      )
    ).toBe(true);
  });

  it("does not hold for an optional one that is gone", () => {
    expect(
      missesMandatoryCheckoutBookable(
        [{ bookableId: "x", mandatory: false }],
        BOOKABLES
      )
    ).toBe(false);
  });

  it("does not hold while every Pflicht-Zusatz exists", () => {
    expect(
      missesMandatoryCheckoutBookable(
        [{ bookableId: "c", mandatory: true }],
        BOOKABLES
      )
    ).toBe(false);
  });

  it("does not hold without entries", () => {
    expect(missesMandatoryCheckoutBookable(undefined, BOOKABLES)).toBe(false);
  });
});
