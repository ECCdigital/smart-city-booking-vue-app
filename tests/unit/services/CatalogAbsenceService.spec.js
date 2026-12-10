import { beforeEach, describe, expect, it, vi } from "vitest";
import { mountComponent } from "@tests/unit/support/mount";
import { flushPromises } from "@tests/unit/support/api";

vi.mock("@/services/api/ApiCatalogService", () => ({
  default: { getPortalMode: vi.fn(), getPublicCatalog: vi.fn() },
}));

vi.mock("@/services/api/ApiTenantService", () => ({
  default: { getTenant: vi.fn() },
}));

import ApiCatalogService from "@/services/api/ApiCatalogService";
import ApiTenantService from "@/services/api/ApiTenantService";
import CatalogAbsenceService from "@/services/CatalogAbsenceService";
import OfferListingChip from "@/components/Publication/OfferListingChip.vue";
import { listingBadgeKey } from "@/utils/bookablePublication";

function portalIs(mode) {
  ApiCatalogService.getPortalMode.mockResolvedValue({ data: { mode } });
  ApiCatalogService.getPublicCatalog.mockResolvedValue({
    data: { excludedTenantIds: [] },
  });
  ApiTenantService.getTenant.mockResolvedValue({
    data: { id: "t1", catalogParticipation: { visible: true } },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  CatalogAbsenceService.clear();
  portalIs("offers");
});

// The cards of a list ask why the catalog is closed for their tenant; one
// read answers all of them (ECCdigital/tickets#1418).
describe("CatalogAbsenceService", () => {
  it("names no reason while the tenant has a catalog", async () => {
    expect(await CatalogAbsenceService.reasonOf("t1")).toBeNull();
  });

  it("names the reason where the portal plays out no offers", async () => {
    portalIs("personal");
    expect(await CatalogAbsenceService.reasonOf("t1")).toBe("inactive");
  });

  it("reads once for every card of a tenant", async () => {
    await Promise.all([
      CatalogAbsenceService.reasonOf("t1"),
      CatalogAbsenceService.reasonOf("t1"),
      CatalogAbsenceService.reasonOf("t1"),
    ]);
    expect(ApiCatalogService.getPortalMode).toHaveBeenCalledTimes(1);
    expect(ApiTenantService.getTenant).toHaveBeenCalledTimes(1);
  });

  it("reads anew when asked fresh", async () => {
    await CatalogAbsenceService.reasonOf("t1");
    portalIs("personal");
    expect(await CatalogAbsenceService.reasonOf("t1", { fresh: true })).toBe(
      "inactive"
    );
  });

  it("names no reason without a tenant, and reads nothing", async () => {
    expect(await CatalogAbsenceService.reasonOf(null)).toBeNull();
    expect(ApiCatalogService.getPortalMode).not.toHaveBeenCalled();
  });
});

describe("the listing badge where the tenant has no catalog", () => {
  it.each([
    [true, false, null],
    [true, true, null],
    [false, false, "bookable.publication.listing.hidden"],
    [false, true, "bookable.publication.listing.hidden"],
  ])(
    "Auf Webseiten %s, Im Katalog %s: %s",
    (isPublic, isListedInCatalog, key) => {
      expect(
        listingBadgeKey(
          { isPublic, isListedInCatalog },
          { catalogLocked: true }
        )
      ).toBe(key);
    }
  );

  it("shows no „Nicht im Katalog“ chip on a card shown on websites", async () => {
    const wrapper = mountComponent(OfferListingChip, {
      propsData: {
        offer: { isPublic: true, isListedInCatalog: false },
        catalogLocked: true,
      },
    });
    await flushPromises();
    expect(wrapper.find("[data-test='listing-chip']").exists()).toBe(false);
  });
});
