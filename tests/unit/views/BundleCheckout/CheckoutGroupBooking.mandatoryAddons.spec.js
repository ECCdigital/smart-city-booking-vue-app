import { beforeEach, describe, expect, it, vi } from "vitest";
import Vuex from "vuex";
import { mountComponent } from "@tests/unit/support/mount";
import { flushPromises } from "@tests/unit/support/api";
import ApiAuthService from "@/services/api/ApiAuthService";
import ApiCheckoutService from "@/services/api/ApiCheckoutService";
import ApiBookablesService from "@/services/api/ApiBookablesService";
import CheckoutGroupBooking from "@/views/BundleCheckout/CheckoutGroupBooking.vue";

vi.mock("@/services/api/ApiAuthService", () => ({
  default: { me: vi.fn() },
}));
vi.mock("@/services/api/ApiCheckoutService", () => ({
  default: { groupCheckout: vi.fn(), validateCheckoutItem: vi.fn() },
}));
vi.mock("@/services/api/ApiBookablesService", () => ({
  default: { getPublicBookable: vi.fn() },
}));
vi.mock("@/services/api/ApiTenantService", () => ({
  default: { getTenantActivePaymentApps: vi.fn(async () => ({ data: [] })) },
}));
vi.mock("@/services/api/ApiPaymentService", () => ({
  default: { payments: vi.fn() },
}));
vi.mock("@/services/api/ApiCouponService", () => ({ default: {} }));

const { stub } = vi.hoisted(() => ({
  stub: (name) => ({ default: { name, render: (h) => h("div") } }),
}));
vi.mock("@/views/BundleCheckout/CheckoutSeriesBooking.vue", () =>
  stub("CheckoutSeriesBooking")
);
vi.mock("@/views/BundleCheckout/CheckoutContactDetails.vue", () =>
  stub("CheckoutContactDetails")
);
vi.mock("@/views/BundleCheckout/CheckoutPaymentProvider.vue", () =>
  stub("CheckoutPaymentProvider")
);
vi.mock("@/views/BundleCheckout/CheckoutGroupBookingSummary.vue", () =>
  stub("CheckoutGroupBookingSummary")
);
vi.mock("@/views/BundleCheckout/AdditionalBookables.vue", () =>
  stub("AdditionalBookables")
);
vi.mock("@/views/BundleCheckout/BookingSidebar.vue", () =>
  stub("BookingSidebar")
);

/**
 * ECCdigital/tickets#250: every date of a series is checked and sent with the
 * amounts the backend books, the mandatory add-ons included.
 */
const OFFERS = [
  {
    id: "room",
    checkoutBookableIds: [
      { bookableId: "cleaning", mandatory: true },
      { bookableId: "drinks", mandatory: false },
    ],
  },
  { id: "cleaning", checkoutBookableIds: [] },
  {
    id: "drinks",
    checkoutBookableIds: [{ bookableId: "glasses", mandatory: true }],
  },
  { id: "glasses", checkoutBookableIds: [] },
].map((offer) => ({ ...offer, title: offer.id, permittedRoles: [] }));

async function mountSeries() {
  const store = new Vuex.Store({
    modules: {
      user: { namespaced: true, getters: { getUser: () => null } },
      toasts: { namespaced: true, actions: { add: vi.fn() } },
    },
  });
  const begin = new Date(2027, 0, 4, 10).getTime();
  const wrapper = mountComponent(CheckoutGroupBooking, {
    store,
    mocks: {
      $route: {
        query: {
          tenant: "t1",
          id: "room",
          amount: "2",
          timeBegin: String(begin),
          timeEnd: String(begin + 3600000),
        },
      },
      $router: { push: vi.fn() },
    },
  });
  await flushPromises();
  wrapper
    .findComponent({ name: "CheckoutSeriesBooking" })
    .vm.$emit("generate-series-bookings", {
      seriesStartDate: "2027-01-04",
      seriesEndDate: "2027-01-12",
      seriesFrequency: "weekly",
      seriesInterval: 1,
      selectedWeekdays: [1],
    });
  await flushPromises();
  return wrapper;
}

const amountsPerDate = (wrapper) =>
  wrapper.vm.bookingAttempts.map(({ bookableItems }) =>
    Object.fromEntries(
      bookableItems.map(({ bookableId, amount }) => [bookableId, amount])
    )
  );

describe("CheckoutGroupBooking — the mandatory add-ons", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ApiAuthService.me.mockResolvedValue({ data: {} });
    ApiBookablesService.getPublicBookable.mockImplementation(async (id) => ({
      data: OFFERS.find((offer) => offer.id === id),
    }));
    ApiCheckoutService.validateCheckoutItem.mockResolvedValue({
      status: 200,
      data: { regularPriceEur: 1, userPriceEur: 1 },
    });
  });

  it("are in every date of the series, with their price", async () => {
    const wrapper = await mountSeries();

    expect(amountsPerDate(wrapper)).toEqual([
      { room: 2, cleaning: 2 },
      { room: 2, cleaning: 2 },
    ]);
    expect(wrapper.vm.bookingAttempts[0].userPriceEur).toBe(2);
  });

  it("come and go with the add-on that requires them", async () => {
    const wrapper = await mountSeries();
    wrapper.setData({ currentStep: 2 });
    await flushPromises();
    const addOns = wrapper.findComponent({ name: "AdditionalBookables" }).vm;

    addOns.$emit("item-selected", {
      bookableId: "drinks",
      amount: 1,
      valid: null,
    });
    await flushPromises();
    const withDrinks = { room: 2, cleaning: 2, drinks: 1, glasses: 1 };
    expect(amountsPerDate(wrapper)).toEqual([withDrinks, withDrinks]);

    addOns.$emit("item-removed", "drinks");
    await flushPromises();
    const without = { room: 2, cleaning: 2 };
    expect(amountsPerDate(wrapper)).toEqual([without, without]);
    expect(wrapper.vm.bookingAttempts[0].userPriceEur).toBe(2);
  });

  it("stay loaded when an older check ends after the one that loaded them", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let isCleaningLoadable = false;
    ApiBookablesService.getPublicBookable.mockImplementation(async (id) => {
      if (id === "cleaning" && !isCleaningLoadable) throw new Error("offline");
      return { data: OFFERS.find((offer) => offer.id === id) };
    });
    const wrapper = await mountSeries();
    wrapper.setData({ currentStep: 2 });
    await flushPromises();
    const addOns = wrapper.findComponent({ name: "AdditionalBookables" }).vm;
    let endOlderCheck;
    ApiCheckoutService.validateCheckoutItem.mockReturnValueOnce(
      new Promise((resolve) => (endOlderCheck = resolve))
    );
    addOns.$emit("item-selected", {
      bookableId: "drinks",
      amount: 1,
      valid: null,
    });
    await flushPromises();

    isCleaningLoadable = true;
    addOns.$emit("item-removed", "drinks");
    await flushPromises();
    endOlderCheck({ status: 200, data: {} });
    await flushPromises();

    expect(wrapper.vm.bookingAttempts.map(({ valid }) => valid)).toEqual([
      true,
      true,
    ]);
  });
});
