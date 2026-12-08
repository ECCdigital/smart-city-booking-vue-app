import { describe, expect, it } from "vitest";
import { mountComponent } from "@tests/unit/support/mount";
import BookingEditSummary from "@/components/Booking/BookingEditSummary.vue";

function prices(wrapper) {
  return wrapper
    .findAll('[data-test="booking-summary-prices"] > div')
    .wrappers.map((row) => [
      row.find("dt").text(),
      row.find("dd").text().replace(/\s/g, " "),
    ]);
}

/** The edit form's summary: under the net price the VAT and the gross price. */
describe("BookingEditSummary", () => {
  it("lists net price, VAT per rate and gross price as a description list", () => {
    const wrapper = mountComponent(BookingEditSummary, {
      propsData: {
        prices: {
          netEur: 110,
          vat: [
            { rate: 19, eur: 19 },
            { rate: 7, eur: 0.7 },
          ],
          grossEur: 129.7,
        },
      },
    });

    expect(prices(wrapper)).toEqual([
      ["Preis (netto)", "110,00 €"],
      ["zzgl. Umsatzsteuer 19 %", "19,00 €"],
      ["zzgl. Umsatzsteuer 7 %", "0,70 €"],
      ["Preis (brutto)", "129,70 €"],
    ]);
  });

  it("shows no VAT line where none applies", () => {
    const wrapper = mountComponent(BookingEditSummary, {
      propsData: { prices: { netEur: 25, vat: [], grossEur: 25 } },
    });

    expect(prices(wrapper)).toEqual([
      ["Preis (netto)", "25,00 €"],
      ["Preis (brutto)", "25,00 €"],
    ]);
  });
});
