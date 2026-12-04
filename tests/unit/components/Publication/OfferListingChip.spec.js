import { describe, expect, it } from "vitest";
import { mountComponent } from "@tests/unit/support/mount";
import OfferListingChip from "@/components/Publication/OfferListingChip.vue";

const chip = (offer) =>
  mountComponent(OfferListingChip, { propsData: { offer } }).find(
    "[data-test='listing-chip']"
  );

// The card names each channel the offer misses.
describe("OfferListingChip", () => {
  it.each([
    [false, false, "Nicht öffentlich sichtbar"],
    [true, false, "Nicht im Katalog"],
    [false, true, "Nicht auf Webseiten"],
  ])(
    "says for Auf Webseiten %s and Im Katalog %s: %s",
    (isPublic, isListedInCatalog, text) => {
      expect(chip({ isPublic, isListedInCatalog }).text()).toBe(text);
    }
  );

  it("shows nothing while the offer is listed in both channels", () => {
    expect(chip({ isPublic: true, isListedInCatalog: true }).exists()).toBe(
      false
    );
  });

  it("writes dark on the warning colour, for enough contrast", () => {
    expect(
      chip({ isPublic: false, isListedInCatalog: false }).attributes("style")
    ).toContain("color: rgba(0, 0, 0, 0.87)");
  });
});
