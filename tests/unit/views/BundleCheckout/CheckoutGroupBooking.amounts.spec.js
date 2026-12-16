import { beforeEach, describe, expect, it, vi } from "vitest";
import Vue from "vue";
import Vuex from "vuex";
import { mountComponent } from "@tests/unit/support/mount";
import { flushPromises } from "@tests/unit/support/api";
import { deferred } from "@tests/unit/support/deferred";
import ApiAuthService from "@/services/api/ApiAuthService";
import ApiBookablesService from "@/services/api/ApiBookablesService";
import ApiCheckoutService from "@/services/api/ApiCheckoutService";
import ApiTenantService from "@/services/api/ApiTenantService";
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
  default: { getTenantActivePaymentApps: vi.fn() },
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
vi.mock("@/views/BundleCheckout/AdditionalBookables.vue", () =>
  stub("AdditionalBookables")
);

// Registered in main.js, which the specs do not run.
Vue.filter("currency", (value) => `${value} €`);

/**
 * ECCdigital/tickets#1725: in the checkout of a series the customer chooses
 * the amount of each item beside the dates; it counts for every date.
 */
const bookable = (id, settings = {}) => ({
  id,
  title: id,
  permittedRoles: [],
  priceType: "per-item",
  isScheduleRelated: true,
  amount: null,
  maxAmountPerBooking: null,
  autoCommitBooking: true,
  checkoutBookableIds: [],
  ...settings,
});
const requires = (bookableId, entry = {}) => ({
  checkoutBookableIds: [{ bookableId, mandatory: true, ...entry }],
});
const offers = (bookableId) => ({
  checkoutBookableIds: [{ bookableId, mandatory: false }],
});

const UNIT_PRICE = 10;

/** The checkout of `bookables`, the first the lead, on three Mondays. */
async function mountSeries(bookables, { amount = 1 } = {}) {
  ApiBookablesService.getPublicBookable.mockImplementation(async (id) => ({
    data: bookables.find((candidate) => candidate.id === id),
  }));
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
          id: bookables[0].id,
          amount: String(amount),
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
      seriesEndDate: "2027-01-18",
      seriesFrequency: "weekly",
      seriesInterval: 1,
      selectedWeekdays: [1],
    });
  await flushPromises();
  return wrapper;
}

/** The row of an item in the sidebar, as the customer sees and uses it. */
function rowOf(wrapper, title) {
  const row = wrapper
    .findAll("[data-test=series-item]")
    .filter(
      (candidate) =>
        candidate.find(".v-list-item__title").text().trim() === title
    )
    .at(0);
  const input = row.find("input");
  return {
    text: () => row.text(),
    amount: () => input.element.value,
    isLocked: () => input.element.disabled,
    plus: row.find("button.increase-amount"),
    minus: row.find("button.decrease-amount"),
    remove: row.find("[data-test=remove-item]"),
    async enter(value) {
      input.element.focus();
      await flushPromises();
      await input.setValue(value);
      input.element.blur();
      await flushPromises();
    },
  };
}

async function click(button) {
  await button.trigger("click");
  await flushPromises();
}

const amountsOf = (bookableItems) =>
  Object.fromEntries(
    bookableItems.map(({ bookableId, amount }) => [bookableId, amount])
  );
const amountsPerDate = (wrapper) =>
  wrapper.vm.bookingAttempts.map(({ bookableItems }) =>
    amountsOf(bookableItems)
  );

async function goTo(wrapper, componentName) {
  wrapper.setData({
    currentStep:
      wrapper.vm.steps.findIndex(
        ({ component }) =>
          component.name === componentName ||
          component.options?.name === componentName
      ) + 1,
  });
  await flushPromises();
  return wrapper.findComponent({ name: componentName });
}

beforeEach(() => {
  vi.clearAllMocks();
  ApiAuthService.me.mockResolvedValue({ data: {} });
  ApiTenantService.getTenantActivePaymentApps.mockResolvedValue({ data: [] });
  ApiCheckoutService.groupCheckout.mockResolvedValue({
    status: 200,
    data: { bookings: [], bookingIds: [] },
  });
  ApiCheckoutService.validateCheckoutItem.mockImplementation(
    async (_tenant, { amount }) => {
      const price = amount * UNIT_PRICE;
      return {
        status: 200,
        data: {
          regularPriceEur: price,
          userPriceEur: price,
          regularGrossPriceEur: price,
          userGrossPriceEur: price,
        },
      };
    }
  );
});

describe("CheckoutGroupBooking — the amount of an add-on set free", () => {
  const ROOM = bookable("Raum", requires("Stühle", { freeAmount: true }));

  it("is shown, checked and sent as chosen in every date", async () => {
    const wrapper = await mountSeries([ROOM, bookable("Stühle")]);
    ApiCheckoutService.validateCheckoutItem.mockClear();

    await rowOf(wrapper, "Stühle").enter("4");

    const chosen = { Raum: 1, Stühle: 4 };
    expect(amountsPerDate(wrapper)).toEqual([chosen, chosen, chosen]);
    expect(
      ApiCheckoutService.validateCheckoutItem.mock.calls
        .map(([, item]) => item)
        .filter(({ bookableId }) => bookableId === "Stühle")
        .map(({ amount }) => amount)
    ).toEqual([4, 4, 4]);

    const summary = await goTo(wrapper, "CheckoutSummary");
    const dates = summary.findAll("tbody tr");
    expect(dates).toHaveLength(3);
    for (let i = 0; i < dates.length; i++) {
      expect(dates.at(i).text()).toMatch(/Raum ×1\s*\(10,00/);
      expect(dates.at(i).text()).toMatch(/Stühle ×4\s*\(40,00/);
    }

    summary.vm.$emit("perform-checkout");
    await flushPromises();
    const [, payload] = ApiCheckoutService.groupCheckout.mock.calls[0];
    expect(
      payload.bookingAttempts.map(({ bookableItems }) =>
        amountsOf(bookableItems)
      )
    ).toEqual([chosen, chosen, chosen]);
  });

  it("is at least 1, and the add-on stays in", async () => {
    const wrapper = await mountSeries([ROOM, bookable("Stühle")]);

    expect(rowOf(wrapper, "Stühle").minus.element.disabled).toBe(true);
    expect(rowOf(wrapper, "Stühle").remove.exists()).toBe(false);

    for (const entry of ["0", "0.5", "-2", "viele", ""]) {
      await rowOf(wrapper, "Stühle").enter(entry);
      expect(rowOf(wrapper, "Stühle").amount()).toBe("1");
      expect(amountsPerDate(wrapper)[0]).toEqual({ Raum: 1, Stühle: 1 });
    }
  });

  // The price check counts whole units, the booking would not.
  it("is a whole number", async () => {
    const wrapper = await mountSeries([ROOM, bookable("Stühle")]);

    await rowOf(wrapper, "Stühle").enter("2.5");

    expect(rowOf(wrapper, "Stühle").amount()).toBe("2");
    expect(amountsPerDate(wrapper)[2]).toEqual({ Raum: 1, Stühle: 2 });
  });

  it.each([
    ["Höchstmenge je Buchung", { amount: 10, maxAmountPerBooking: 2 }],
    ["capacity", { amount: 2, maxAmountPerBooking: 10 }],
  ])("stops at its %s", async (_limit, settings) => {
    const wrapper = await mountSeries([ROOM, bookable("Stühle", settings)]);

    await click(rowOf(wrapper, "Stühle").plus);

    expect(rowOf(wrapper, "Stühle").amount()).toBe("2");
    expect(rowOf(wrapper, "Stühle").plus.element.disabled).toBe(true);

    await rowOf(wrapper, "Stühle").enter("7");
    expect(rowOf(wrapper, "Stühle").amount()).toBe("2");
    expect(amountsPerDate(wrapper)[0]).toEqual({ Raum: 1, Stühle: 2 });
  });
});

describe("CheckoutGroupBooking — the amount of a synchronous item", () => {
  const HINT = "Anzahl richtet sich nach:";

  it("is that of the lead item, locked and named, in every date", async () => {
    const wrapper = await mountSeries(
      [bookable("Raum", requires("Reinigung")), bookable("Reinigung")],
      { amount: 3 }
    );

    const cleaning = rowOf(wrapper, "Reinigung");
    expect(cleaning.amount()).toBe("3");
    expect(cleaning.isLocked()).toBe(true);
    expect(cleaning.text()).toContain(`${HINT} Raum`);

    await click(rowOf(wrapper, "Raum").minus);

    expect(rowOf(wrapper, "Reinigung").amount()).toBe("2");
    const both = { Raum: 2, Reinigung: 2 };
    expect(amountsPerDate(wrapper)).toEqual([both, both, both]);
    expect(wrapper.vm.bookingAttempts.map((a) => a.userPriceEur)).toEqual([
      40, 40, 40,
    ]);
  });

  it("caps the lead item at its own Höchstmenge je Buchung", async () => {
    const wrapper = await mountSeries([
      bookable("Raum", requires("Reinigung")),
      bookable("Reinigung", { maxAmountPerBooking: 2 }),
    ]);

    await click(rowOf(wrapper, "Raum").plus);

    expect(rowOf(wrapper, "Raum").amount()).toBe("2");
    expect(rowOf(wrapper, "Raum").plus.element.disabled).toBe(true);
  });

  it("follows a chosen add-on where that requires the lead item", async () => {
    const wrapper = await mountSeries(
      [
        bookable("Raum", offers("Getränke")),
        bookable("Getränke", requires("Raum")),
      ],
      { amount: 5 }
    );
    const addOns = await goTo(wrapper, "AdditionalBookables");

    addOns.vm.$emit("item-selected", {
      bookableId: "Getränke",
      amount: 1,
      valid: null,
    });
    await flushPromises();
    expect(rowOf(wrapper, "Raum").isLocked()).toBe(true);
    expect(rowOf(wrapper, "Raum").text()).toContain(`${HINT} Getränke`);

    await rowOf(wrapper, "Getränke").enter("10");
    const ten = { Raum: 10, Getränke: 10 };
    expect(amountsPerDate(wrapper)).toEqual([ten, ten, ten]);

    await click(rowOf(wrapper, "Getränke").remove);
    expect(rowOf(wrapper, "Raum").amount()).toBe("5");
    expect(rowOf(wrapper, "Raum").isLocked()).toBe(false);
    expect(amountsPerDate(wrapper)).toEqual([
      { Raum: 5 },
      { Raum: 5 },
      { Raum: 5 },
    ]);
  });
});

describe("CheckoutGroupBooking — a change of the amount", () => {
  it("keeps the customer on the payment step when the amount is refused", async () => {
    ApiTenantService.getTenantActivePaymentApps.mockResolvedValue({
      data: [{ id: "invoice" }, { id: "giroCockpit" }],
    });
    const wrapper = await mountSeries([bookable("Raum")]);
    await goTo(wrapper, "CheckoutPaymentProvider");

    ApiCheckoutService.validateCheckoutItem.mockRejectedValue(new Error());
    await click(rowOf(wrapper, "Raum").plus);

    expect(
      wrapper.findComponent({ name: "CheckoutPaymentProvider" }).exists()
    ).toBe(true);
    expect(rowOf(wrapper, "Raum").amount()).toBe("2");
  });

  it("keeps the summary when the payment step goes during the check", async () => {
    ApiTenantService.getTenantActivePaymentApps.mockResolvedValue({
      data: [{ id: "invoice" }, { id: "giroCockpit" }],
    });
    const free = { status: 200, data: { userPriceEur: 0 } };
    ApiCheckoutService.validateCheckoutItem.mockResolvedValue(free);
    const wrapper = await mountSeries([bookable("Raum")]);
    await goTo(wrapper, "CheckoutContactDetails");
    ApiCheckoutService.validateCheckoutItem.mockRejectedValue(new Error());
    await click(rowOf(wrapper, "Raum").plus);

    const firstDate = deferred();
    ApiCheckoutService.validateCheckoutItem
      .mockResolvedValue(free)
      .mockReturnValueOnce(firstDate.promise);
    await click(rowOf(wrapper, "Raum").minus);
    await goTo(wrapper, "CheckoutSummary");
    firstDate.resolve(free);
    await flushPromises();

    expect(wrapper.vm.steps.map(({ title }) => title)).not.toContain(
      "Zahlungsmethode"
    );
    expect(wrapper.findComponent({ name: "CheckoutSummary" }).exists()).toBe(
      true
    );
  });

  describe("that makes a free series cost something", () => {
    const FREE = { status: 200, data: { userPriceEur: 0 } };
    const PAID = { status: 200, data: { userPriceEur: 20 } };

    beforeEach(() => {
      ApiTenantService.getTenantActivePaymentApps.mockResolvedValue({
        data: [{ id: "invoice" }, { id: "giroCockpit" }],
      });
      ApiCheckoutService.validateCheckoutItem.mockResolvedValue(FREE);
    });

    /** Raises the amount and goes on to the summary before the prices are in. */
    async function raiseAndGoOn(wrapper) {
      await goTo(wrapper, "CheckoutContactDetails");
      const firstDate = deferred();
      ApiCheckoutService.validateCheckoutItem
        .mockResolvedValue(PAID)
        .mockReturnValueOnce(firstDate.promise);
      await click(rowOf(wrapper, "Raum").plus);
      await goTo(wrapper, "CheckoutSummary");
      firstDate.resolve(PAID);
      await flushPromises();
    }

    it("takes the customer back to the payment step", async () => {
      const wrapper = await mountSeries([bookable("Raum")]);

      await raiseAndGoOn(wrapper);

      expect(wrapper.findComponent({ name: "CheckoutSummary" }).exists()).toBe(
        false
      );
      wrapper
        .findComponent({ name: "CheckoutPaymentProvider" })
        .vm.$emit("submit", "invoice");
      await flushPromises();
      expect(wrapper.findComponent({ name: "CheckoutSummary" }).exists()).toBe(
        true
      );
    });

    it("keeps the summary where the payment method is chosen already", async () => {
      ApiCheckoutService.validateCheckoutItem.mockResolvedValue(PAID);
      const wrapper = await mountSeries([bookable("Raum")]);
      const payment = await goTo(wrapper, "CheckoutPaymentProvider");
      payment.vm.$emit("submit", "invoice");
      await flushPromises();
      ApiCheckoutService.validateCheckoutItem.mockResolvedValue(FREE);
      await goTo(wrapper, "CheckoutContactDetails");
      await click(rowOf(wrapper, "Raum").plus);

      await raiseAndGoOn(wrapper);

      expect(wrapper.vm.steps.map(({ title }) => title)).toContain(
        "Zahlungsmethode"
      );
      expect(wrapper.findComponent({ name: "CheckoutSummary" }).exists()).toBe(
        true
      );
    });
  });

  it("prices every date left when one is removed during the check", async () => {
    const wrapper = await mountSeries([bookable("Raum")]);
    const firstDate = deferred();
    ApiCheckoutService.validateCheckoutItem.mockReturnValueOnce(
      firstDate.promise
    );

    await click(rowOf(wrapper, "Raum").plus);
    await click(wrapper.find(".booking-item button"));
    firstDate.resolve({ status: 200, data: {} });
    await flushPromises();

    expect(wrapper.vm.bookingAttempts.map((a) => a.userPriceEur)).toEqual([
      20, 20,
    ]);
  });
});
