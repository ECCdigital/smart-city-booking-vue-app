import { describe, expect, it } from "vitest";
import { priceBreakdown } from "@/utils/priceBreakdown";

/** Net price, VAT and gross price as the backend's checkout works them out. */
describe("priceBreakdown", () => {
  it("adds the VAT of each position to its net price", () => {
    expect(
      priceBreakdown([
        { netEur: 100, vatRate: 19 },
        { netEur: 10, vatRate: 7 },
      ])
    ).toEqual({
      netEur: 110,
      vat: [
        { rate: 19, eur: 19 },
        { rate: 7, eur: 0.7 },
      ],
      grossEur: 129.7,
    });
  });

  it("sums the VAT of one rate", () => {
    expect(
      priceBreakdown([
        { netEur: 10, vatRate: 19 },
        { netEur: 20, vatRate: 19 },
      ]).vat
    ).toEqual([{ rate: 19, eur: 5.7 }]);
  });

  it("rounds each position to the cent before and after the VAT", () => {
    expect(priceBreakdown([{ netEur: 33.333, vatRate: 19 }])).toEqual({
      netEur: 33.33,
      vat: [{ rate: 19, eur: 6.33 }],
      grossEur: 39.66,
    });
  });

  it("has no VAT where no rate is set", () => {
    expect(priceBreakdown([{ netEur: 25 }, { netEur: 5, vatRate: 0 }])).toEqual(
      { netEur: 30, vat: [], grossEur: 30 }
    );
    expect(priceBreakdown()).toEqual({ netEur: 0, vat: [], grossEur: 0 });
  });
});
