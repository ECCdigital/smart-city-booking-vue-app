import { describe, expect, it, vi } from "vitest";
import Vuex from "vuex";
import BookableCard from "@/components/Bookable/BookableCard.vue";
import ApiBookablesService from "@/services/api/ApiBookablesService";
import { mountComponent } from "@tests/unit/support/mount";
import { flushPromises, forbiddenError } from "@tests/unit/support/api";

vi.mock("@/services/api/ApiBookablesService", () => ({
  default: {
    getBookablePrices: vi.fn(),
    publicBookableCountCheck: vi.fn().mockResolvedValue(true),
  },
}));

vi.mock("@/services/permissions/BookablePermissionService", () => ({
  default: {
    allowCreate: () => true,
    allowDelete: () => true,
    allowUpdate: () => true,
  },
}));

vi.mock("@/components/Media/MediaReferenceImage.vue", () => ({
  default: {
    name: "MediaReferenceImage",
    render(h) {
      return h("div", this.$slots.default);
    },
  },
}));

const EXTERNAL_PRICES = [
  { priceEur: 1.5, unit: "hour", external: true },
  { priceEur: 9, unit: "day", external: true },
  { priceEur: 2.5, unit: "service-fee", external: true },
];

function store(supervisionLevel = null) {
  return new Vuex.Store({
    modules: {
      tenants: {
        namespaced: true,
        getters: {
          currentTenantId: () => "t1",
          currentSupervisionLevel: () => supervisionLevel,
        },
      },
      instance: { namespaced: true, getters: { instance: () => ({}) } },
      toasts: { namespaced: true, actions: { add: () => {} } },
    },
  });
}

function item(overrides = {}) {
  return {
    id: "b1",
    tenantId: "t1",
    title: "Fahrradbox",
    description: "",
    isBookable: true,
    isPublic: true,
    priceCategories: [],
    externalProviders: [
      {
        active: true,
        provider: "ifbs",
        handles: ["pricing"],
        config: { locationId: "loc-42", amount: 1 },
      },
    ],
    ...overrides,
  };
}

async function mountCard({
  prices = EXTERNAL_PRICES,
  pricesError = null,
  supervisionLevel = null,
  ...overrides
} = {}) {
  ApiBookablesService.getBookablePrices.mockReset();
  if (pricesError) {
    ApiBookablesService.getBookablePrices.mockRejectedValue(pricesError);
  } else {
    ApiBookablesService.getBookablePrices.mockResolvedValue({ data: prices });
  }

  const wrapper = mountComponent(BookableCard, {
    store: store(supervisionLevel),
    propsData: { item: item(overrides) },
  });
  await flushPromises();
  await wrapper.vm.$nextTick();
  return wrapper;
}

function rows(wrapper) {
  return wrapper
    .findAll(".external-price-row")
    .wrappers.map((row) => row.text().replace(/\s+/g, " ").trim());
}

/**
 * The card shows what the provider charges instead of the bookable's own price
 * tiers. Since 4.3.x that answer is the flat array of `/bookables/:id/prices`;
 * the `/locker/*` price record it used to index by German key is gone.
 */
describe("BookableCard - the provider's prices", () => {
  it("reads the prices of the bookable, not of a locker location", async () => {
    await mountCard();

    expect(ApiBookablesService.getBookablePrices).toHaveBeenCalledWith(
      "b1",
      "t1"
    );
  });

  it("lists one row per rate the provider answered", async () => {
    const wrapper = await mountCard();

    const rendered = rows(wrapper);
    expect(rendered).toHaveLength(2);
    expect(rendered[0]).toContain("pro Stunde");
    expect(rendered[0]).toContain("1.50");
    expect(rendered[1]).toContain("pro Tag");
  });

  it("shows the service fee of the array answer", async () => {
    const wrapper = await mountCard();

    expect(wrapper.find(".external-price-fee").text()).toContain("2.50");
  });

  it("leaves the fee out when the provider charges none", async () => {
    const wrapper = await mountCard({
      prices: [{ priceEur: 1.5, unit: "hour", external: true }],
    });

    expect(wrapper.find(".external-price-fee").exists()).toBe(false);
  });

  it("asks for no prices when no provider handles them", async () => {
    const wrapper = await mountCard({
      externalProviders: [
        { active: true, provider: "ifbs", handles: ["availability"] },
      ],
    });

    expect(ApiBookablesService.getBookablePrices).not.toHaveBeenCalled();
    expect(wrapper.find(".external-price-row").exists()).toBe(false);
  });

  it("says nothing it cannot know when the prices are refused", async () => {
    const wrapper = await mountCard({ pricesError: forbiddenError() });

    expect(wrapper.find(".external-price-row").exists()).toBe(false);
    expect(wrapper.text()).toContain("Preise nicht verfügbar");
  });

  // The prices route answers a hidden bookable to whoever may read it, and
  // the list is read by such a reader - so the card of a bookable that is
  // not yet listed shows its provider's prices like any other.
  it("asks for a bookable that is not publicly visible", async () => {
    const wrapper = await mountCard({ isPublic: false });

    expect(ApiBookablesService.getBookablePrices).toHaveBeenCalled();
    expect(wrapper.findAll(".external-price-row").length).toBeGreaterThan(0);
  });

  describe("review badge", () => {
    const badge = (wrapper) => wrapper.find("[data-test='review-badge']");

    it.each([
      ["pending", "Prüfung ausstehend"],
      ["rejected", "Abgelehnt"],
      ["approved", "Freigegeben"],
    ])("names a %s review under supervision", async (status, label) => {
      const wrapper = await mountCard({
        supervisionLevel: "supervised",
        review: { status },
      });

      expect(badge(wrapper).text()).toBe(label);
    });

    it("stays quiet for a free tenant and for a bookable nobody submitted", async () => {
      const free = await mountCard({
        supervisionLevel: "free",
        review: { status: "pending" },
      });
      expect(badge(free).exists()).toBe(false);

      const unsubmitted = await mountCard({
        supervisionLevel: "supervised",
        review: { status: null },
      });
      expect(badge(unsubmitted).exists()).toBe(false);
    });
  });
});

describe("BookableCard - the prices in dark mode", () => {
  // A dark primary colour (VUE_APP_PRIMARY_COLOR_DARK) all but vanished on
  // the dark card (ECCdigital/tickets#307). The link token lightens it under
  // .theme--dark; the bare Vuetify class `primary--text` cannot.
  it("draws the provider's rates and fee in the link colour", async () => {
    const wrapper = await mountCard();
    const prices = wrapper.findAll(".bookable-card__price");

    expect(prices).toHaveLength(3);
    prices.wrappers.forEach((price) =>
      expect(price.classes()).not.toContain("primary--text")
    );
  });

  it("draws the chip „extern“ in the link colour", async () => {
    const wrapper = await mountCard();
    const chip = wrapper.find(".bookable-card__extern");

    expect(chip.text()).toBe("extern");
    expect(chip.classes()).not.toContain("primary--text");
  });

  it("draws the bookable's own price tiers in the link colour", async () => {
    const wrapper = await mountCard({
      externalProviders: [],
      priceCategories: [{ priceEur: 5, fixedPrice: false, interval: {} }],
    });
    const prices = wrapper.findAll(".bookable-card__price");

    expect(prices).toHaveLength(1);
    expect(prices.at(0).classes()).not.toContain("primary--text");
  });
});

describe("BookableCard - text in dark mode", () => {
  // Vuetify's fixed greys (`grey--text text--darken-2`, …) stayed dark under
  // .theme--dark. Labels and values read --scb-text-muted, notes
  // --scb-text-caption; both follow the theme.
  it.each([
    ["the provider's prices", {}],
    [
      "the bookable's own prices",
      {
        externalProviders: [],
        priceCategories: [{ priceEur: 5, interval: { start: 1, end: 2 } }],
        flags: ["a", "b", "c", "d"],
      },
    ],
  ])("uses no fixed Vuetify grey with %s", async (_label, overrides) => {
    const wrapper = await mountCard(overrides);

    expect(wrapper.find(".bookable-card__muted").exists()).toBe(true);
    expect(wrapper.findAll(".grey--text")).toHaveLength(0);
  });
});

/**
 * The card names a sort priority off the default 50 on its image: up with
 * the value above it, down below it (ECCdigital/tickets#1514, variant A).
 */
describe("BookableCard - the sort priority", () => {
  const badge = (wrapper) => wrapper.find("[data-test='sort-priority-badge']");

  it("shows ↑ 80 on the image for a priority of 80", async () => {
    const wrapper = await mountCard({
      externalProviders: [],
      sortPriority: 80,
    });

    expect(badge(wrapper).text()).toBe("80");
    expect(badge(wrapper).find(".mdi-arrow-up-bold").exists()).toBe(true);
    expect(
      wrapper
        .find(".bookable-card-header [data-test='sort-priority-badge']")
        .exists()
    ).toBe(true);
  });

  it("shows ↓ 20 for a priority of 20", async () => {
    const wrapper = await mountCard({
      externalProviders: [],
      sortPriority: 20,
    });

    expect(badge(wrapper).text()).toBe("20");
    expect(badge(wrapper).find(".mdi-arrow-down-bold").exists()).toBe(true);
  });

  it("shows none at the default 50", async () => {
    const wrapper = await mountCard({
      externalProviders: [],
      sortPriority: 50,
    });

    expect(badge(wrapper).exists()).toBe(false);
  });
});
