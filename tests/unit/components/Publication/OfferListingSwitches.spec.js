import { beforeEach, describe, expect, it, vi } from "vitest";
import { mountComponent } from "@tests/unit/support/mount";
import { flushPromises, forbiddenError } from "@tests/unit/support/api";
import { switchByLabel, toggleSwitch } from "@tests/unit/support/vuetify";

vi.mock("@/services/api/ApiCatalogService", () => ({
  default: { getPortalMode: vi.fn(), getPublicCatalog: vi.fn() },
}));

vi.mock("@/services/api/ApiTenantService", () => ({
  default: { getTenant: vi.fn() },
}));

import ApiCatalogService from "@/services/api/ApiCatalogService";
import ApiTenantService from "@/services/api/ApiTenantService";
import OfferListingSwitches from "@/components/Publication/OfferListingSwitches.vue";

const WEBSEITEN = "Auf Webseiten anzeigen";
const KATALOG = "Im Katalog anzeigen";

const find = (wrapper, test) => wrapper.find(`[data-test='${test}']`);
const catalogSwitch = (wrapper) => switchByLabel(wrapper, KATALOG);
const catalogInput = (wrapper) => catalogSwitch(wrapper).find("input");

function catalogIs({
  mode = "offers",
  excludedTenantIds = [],
  participation = { visible: true },
} = {}) {
  ApiCatalogService.getPortalMode.mockResolvedValue({ data: { mode } });
  ApiCatalogService.getPublicCatalog.mockResolvedValue({
    data: { excludedTenantIds },
  });
  ApiTenantService.getTenant.mockResolvedValue({
    data: { id: "t1", catalogParticipation: participation },
  });
}

async function mountSwitches(propsData = {}) {
  const patches = [];
  const wrapper = mountComponent(OfferListingSwitches, {
    propsData: { tenantId: "t1", ...propsData },
    listeners: { patch: (change) => patches.push(change) },
  });
  await flushPromises();
  return { wrapper, patches };
}

beforeEach(() => {
  vi.clearAllMocks();
  catalogIs();
});

describe("OfferListingSwitches", () => {
  it("shows both switches with what each one lists", async () => {
    const { wrapper } = await mountSwitches({ isListedInCatalog: true });

    expect(switchByLabel(wrapper, WEBSEITEN).vm.isActive).toBe(false);
    expect(catalogSwitch(wrapper).vm.isActive).toBe(true);
    expect(wrapper.text()).toContain(
      "Erscheint auf eingebundenen Webseiten und in Feeds."
    );
    expect(wrapper.text()).toContain("Erscheint im Katalog.");
  });

  it("hands each switch up as its own field", async () => {
    const { wrapper, patches } = await mountSwitches();

    await toggleSwitch(wrapper, WEBSEITEN);
    await toggleSwitch(wrapper, KATALOG);

    expect(patches).toEqual([{ isPublic: true }, { isListedInCatalog: true }]);
  });

  it("asks after the catalog of the tenant it is handed", async () => {
    await mountSwitches();

    expect(ApiCatalogService.getPortalMode).toHaveBeenCalled();
    expect(ApiCatalogService.getPublicCatalog).toHaveBeenCalled();
    expect(ApiTenantService.getTenant).toHaveBeenCalledWith("t1");
  });

  it("leaves the catalog switch usable while the catalog takes the tenant", async () => {
    const { wrapper } = await mountSwitches();

    expect(catalogInput(wrapper).attributes("disabled")).toBeUndefined();
    expect(catalogInput(wrapper).attributes("aria-describedby")).toBe(
      undefined
    );
    expect(find(wrapper, "publication-catalog-unavailable").exists()).toBe(
      false
    );
  });

  it.each([
    [
      { mode: "personal" },
      "Nicht verfügbar: Der Katalog ist nicht aktiv. Die Einstellung bleibt gespeichert.",
    ],
    [
      { excludedTenantIds: ["t1"] },
      "Nicht verfügbar: Ihr Mandant ist vom Katalog ausgeschlossen. Die Einstellung bleibt gespeichert.",
    ],
    [
      { participation: { visible: false } },
      "Nicht verfügbar: Ihr Mandant nimmt nicht am Katalog teil. Die Einstellung bleibt gespeichert.",
    ],
  ])(
    "greys the catalog switch for %o and names the reason",
    async (catalog, reason) => {
      catalogIs(catalog);
      const { wrapper } = await mountSwitches({ isListedInCatalog: true });

      expect(catalogInput(wrapper).attributes("disabled")).toBe("disabled");
      // The stored value stays as it is.
      expect(catalogSwitch(wrapper).vm.isActive).toBe(true);
      const hint = find(wrapper, "publication-catalog-unavailable");
      expect(hint.text()).toBe(reason);
      // Screen readers read the reason with the switch (WCAG 1.3.1).
      expect(catalogInput(wrapper).attributes("aria-describedby")).toBe(
        hint.attributes("id")
      );
      // The websites switch is not touched by it.
      expect(
        switchByLabel(wrapper, WEBSEITEN).find("input").attributes("disabled")
      ).toBeUndefined();
    }
  );

  it("greys the catalog switch when no instance catalog is stored", async () => {
    const notFound = new Error("Request failed with status code 404");
    notFound.response = { status: 404 };
    ApiCatalogService.getPublicCatalog.mockRejectedValue(notFound);
    const { wrapper } = await mountSwitches();

    expect(catalogInput(wrapper).attributes("disabled")).toBe("disabled");
  });

  it("keeps the catalog switch usable while the reader may not see the participation", async () => {
    ApiTenantService.getTenant.mockRejectedValue(forbiddenError());
    const { wrapper } = await mountSwitches();

    expect(catalogInput(wrapper).attributes("disabled")).toBeUndefined();
  });

  it("keeps the catalog switch usable while the catalog cannot be read", async () => {
    ApiCatalogService.getPortalMode.mockRejectedValue(new Error("offline"));
    ApiCatalogService.getPublicCatalog.mockRejectedValue(new Error("offline"));
    const { wrapper } = await mountSwitches();

    expect(catalogInput(wrapper).attributes("disabled")).toBeUndefined();
  });

  it("asks nothing without a tenant", async () => {
    const { wrapper } = await mountSwitches({ tenantId: null });

    expect(ApiCatalogService.getPortalMode).not.toHaveBeenCalled();
    expect(catalogInput(wrapper).attributes("disabled")).toBeUndefined();
  });

  it("locks both switches on the host's word", async () => {
    const { wrapper } = await mountSwitches({ disabled: true });

    expect(
      switchByLabel(wrapper, WEBSEITEN).find("input").attributes("disabled")
    ).toBe("disabled");
    expect(catalogInput(wrapper).attributes("disabled")).toBe("disabled");
  });
});
