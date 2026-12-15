import { beforeEach, describe, expect, it, vi } from "vitest";
import Vuex from "vuex";
import { mountComponent } from "@tests/unit/support/mount";
import { flushPromises } from "@tests/unit/support/api";
import ApiAuthService from "@/services/api/ApiAuthService";
import ApiCheckoutService from "@/services/api/ApiCheckoutService";
import ApiBookablesService from "@/services/api/ApiBookablesService";
import CheckoutMain from "@/views/BundleCheckout/CheckoutMain.vue";

vi.mock("@/services/api/ApiAuthService", () => ({
  default: { me: vi.fn() },
}));
vi.mock("@/services/api/ApiCheckoutService", () => ({
  default: { getCheckoutPermissions: vi.fn(), validateCheckoutItem: vi.fn() },
}));
vi.mock("@/services/api/ApiBookablesService", () => ({
  default: { getPublicBookable: vi.fn() },
}));
vi.mock("@/services/api/ApiTenantService", () => ({
  default: {
    getTenantActivePaymentApps: vi.fn(async () => ({ data: [] })),
    getTenant: vi.fn(async () => ({ data: { id: "t1" } })),
  },
}));
vi.mock("@/services/api/ApiCouponService", () => ({ default: {} }));
vi.mock("@/services/api/ApiRolesService", () => ({ default: {} }));
vi.mock("@/views/BundleCheckout/CheckoutQuickSummary.vue", () => ({
  default: { name: "CheckoutQuickSummary", render: (h) => h("div") },
}));
vi.mock("@/views/BundleCheckout/AdditionalBookables.vue", () => ({
  default: { name: "AdditionalBookables", render: (h) => h("div") },
}));
vi.mock("@/views/BundleCheckout/CheckoutContactDetails.vue", () => ({
  default: { name: "CheckoutContactDetails", render: (h) => h("div") },
}));

/**
 * ECCdigital/tickets#250: the checkout shows, checks and sends the amounts
 * the backend books, the mandatory add-ons included.
 */
const offer = (id, checkoutBookableIds = []) => ({
  id,
  title: id,
  permittedRoles: [],
  priceType: "per-item",
  checkoutBookableIds,
});
const synchronous = (bookableId) => ({ bookableId, mandatory: true });
const optional = (bookableId) => ({ bookableId, mandatory: false });

async function mountCheckout(offers, query = {}) {
  ApiBookablesService.getPublicBookable.mockImplementation(async (id) => {
    const data = offers.find((candidate) => candidate.id === id);
    if (!data) throw new Error("Network Error");
    return { data };
  });
  const store = new Vuex.Store({
    modules: {
      user: {
        namespaced: true,
        state: { data: { user: null } },
        getters: { getUser: () => null },
      },
      tenants: { namespaced: true, actions: { update: vi.fn() } },
    },
  });
  const $router = { push: vi.fn() };
  const wrapper = mountComponent(CheckoutMain, {
    store,
    mocks: {
      $route: { query: { tenant: "t1", id: offers[0].id, ...query } },
      $router,
    },
  });
  await flushPromises();
  return { wrapper, $router };
}

/** The items the summary shows, as id to amount. */
function shownAmounts(wrapper) {
  const { $attrs } = wrapper.findComponent({
    name: "CheckoutQuickSummary",
  }).vm;
  return Object.fromEntries(
    [$attrs["lead-item"], ...$attrs["subsequent-items"]].map((item) => [
      item.bookableId,
      item.amount,
    ])
  );
}

/** The amounts of the last price check, one request per item. */
const checkedAmounts = () =>
  Object.fromEntries(
    ApiCheckoutService.validateCheckoutItem.mock.calls.map(([, item]) => [
      item.bookableId,
      item.amount,
    ])
  );

const addOns = (wrapper) =>
  wrapper.findComponent({ name: "AdditionalBookables" }).vm;

describe("CheckoutMain — the mandatory add-ons", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ApiAuthService.me.mockResolvedValue({ data: {} });
    ApiCheckoutService.getCheckoutPermissions.mockResolvedValue({});
    ApiCheckoutService.validateCheckoutItem.mockResolvedValue({
      status: 200,
      data: { regularPriceEur: 1, userPriceEur: 1 },
    });
  });

  it("are in the summary from the start, with their price", async () => {
    const { wrapper } = await mountCheckout(
      [offer("room", [synchronous("cleaning")]), offer("cleaning")],
      { amount: "3" }
    );

    expect(shownAmounts(wrapper)).toEqual({ room: 3, cleaning: 3 });
    expect(checkedAmounts()).toEqual({ room: 3, cleaning: 3 });
  });

  it("set the amount of the lead an add-on requires", async () => {
    const { wrapper } = await mountCheckout([
      offer("room", [optional("drinks")]),
      offer("drinks", [synchronous("room")]),
    ]);

    addOns(wrapper).$emit("item-selected", {
      bookableId: "drinks",
      amount: 10,
      valid: null,
    });
    await flushPromises();
    expect(shownAmounts(wrapper)).toEqual({ room: 10, drinks: 10 });
    expect(checkedAmounts()).toEqual({ room: 10, drinks: 10 });

    addOns(wrapper).$emit("item-removed", "drinks");
    await flushPromises();
    expect(shownAmounts(wrapper)).toEqual({ room: 1 });
  });

  it("block the booking while one did not load, until it does", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const offers = [offer("room", [synchronous("cleaning")])];
    const { wrapper } = await mountCheckout(offers);
    const lead = () =>
      wrapper.findComponent({ name: "CheckoutQuickSummary" }).vm.$attrs[
        "lead-item"
      ];
    expect(lead().valid).toBe(false);
    expect(lead().error).toBeTruthy();
    expect(checkedAmounts()).toEqual({});

    offers.push(offer("cleaning"));
    wrapper
      .findComponent({ name: "CheckoutQuickSummary" })
      .vm.$emit("validate-items");
    await flushPromises();
    expect(lead().valid).toBe(true);
    expect(shownAmounts(wrapper)).toEqual({ room: 1, cleaning: 1 });
  });

  it("stay loaded when an older check ends after the one that loaded them", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const offers = [
      offer("room", [optional("drinks")]),
      offer("drinks", [synchronous("glasses")]),
    ];
    const { wrapper } = await mountCheckout(offers);
    let endOlderCheck;
    ApiCheckoutService.validateCheckoutItem.mockReturnValueOnce(
      new Promise((resolve) => (endOlderCheck = resolve))
    );
    addOns(wrapper).$emit("item-selected", {
      bookableId: "drinks",
      amount: 1,
      valid: null,
    });
    await flushPromises();

    offers.push(offer("glasses"));
    const summary = wrapper.findComponent({ name: "CheckoutQuickSummary" }).vm;
    summary.$emit("validate-items");
    await flushPromises();
    endOlderCheck({ status: 200, data: {} });
    await flushPromises();

    expect(
      summary.$attrs["subsequent-items"].map(({ bookableId, valid }) => [
        bookableId,
        valid,
      ])
    ).toEqual([
      ["drinks", true],
      ["glasses", true],
    ]);
  });

  it("leave the lead's amount alone when set free", async () => {
    const { wrapper } = await mountCheckout([
      offer("room", [optional("drinks")]),
      offer("drinks", [{ ...synchronous("room"), freeAmount: true }]),
    ]);

    addOns(wrapper).$emit("item-selected", {
      bookableId: "drinks",
      amount: 10,
      valid: null,
    });
    await flushPromises();

    expect(checkedAmounts()).toEqual({ room: 1, drinks: 10 });
  });
});
