import { describe, expect, it } from "vitest";
import CheckoutAmountSelector from "@/views/BundleCheckout/CheckoutAmountSelector.vue";
import { mountComponent } from "@tests/unit/support/mount";
import { flushPromises } from "@tests/unit/support/api";

function leadItem(bookable, amount = 1) {
  return {
    bookableId: "b1",
    amount,
    valid: true,
    bookable: {
      id: "b1",
      title: "Messefläche",
      priceType: "per-square-meter",
      amount: null,
      maxAmountPerBooking: null,
      ...bookable,
    },
  };
}

async function mountSelector(item, subsequentItems = []) {
  const wrapper = mountComponent(CheckoutAmountSelector, {
    propsData: { leadItem: item, subsequentItems },
  });
  await flushPromises();
  return wrapper;
}

function plus(wrapper) {
  return wrapper.find(".mdi-plus").element.closest("button");
}

/**
 * The square meters of the lead item stop at the stricter of the capacity
 * („Verfügbare Anzahl“) and the Höchstmenge je Buchung; when the Höchstmenge
 * binds, the selector names it in the backend's words instead of the
 * capacity.
 */
describe("CheckoutAmountSelector", () => {
  it("stops at the Höchstmenge je Buchung below the capacity", async () => {
    const item = leadItem({ amount: 100, maxAmountPerBooking: 2 });
    const wrapper = await mountSelector(item);

    plus(wrapper).click();
    plus(wrapper).click();
    plus(wrapper).click();
    await flushPromises();

    expect(item.amount).toBe(2);
    expect(wrapper.find(".amount-limit").text()).toBe(
      "Höchstmenge je Buchung: 2 m²"
    );
  });

  it("names the Höchstmenge je Buchung when a typed amount exceeds it", async () => {
    const item = leadItem({ amount: 100, maxAmountPerBooking: 20 });
    const wrapper = await mountSelector(item);

    const input = wrapper.find("input");
    await input.trigger("focus");
    await input.setValue("25");
    await input.trigger("blur");
    await flushPromises();

    expect(item.amount).toBe("25");
    expect(wrapper.text()).toContain(
      "Von Messefläche können höchstens 20 m² je Buchung gebucht werden."
    );
    expect(wrapper.text()).not.toContain("Quadratmeter möglich");
  });

  it("keeps the capacity's text when the capacity is stricter", async () => {
    const item = leadItem({ amount: 10, maxAmountPerBooking: 50 }, 12);
    const wrapper = await mountSelector(item);

    expect(wrapper.find(".amount-limit").text()).toContain(
      "Maximal verfügbar:"
    );
    expect(wrapper.text()).toContain("Maximal sind 10 Quadratmeter möglich");
    expect(wrapper.text()).not.toContain("je Buchung");
  });

  /** A mandatory add-on's limits bind too (ECCdigital/tickets#250). */
  it("stops at the Höchstmenge of a synchronous add-on and names it", async () => {
    const item = leadItem(
      {
        amount: 100,
        checkoutBookableIds: [{ bookableId: "floor", mandatory: true }],
      },
      3
    );
    const wrapper = await mountSelector(item, [
      {
        bookableId: "floor",
        amount: 3,
        bookable: { id: "floor", title: "Boden", maxAmountPerBooking: 2 },
      },
    ]);

    expect(wrapper.text()).toContain(
      "Von Boden können höchstens 2 Stück je Buchung gebucht werden."
    );
    plus(wrapper).click();
    await flushPromises();
    expect(item.amount).toBe(3);
  });

  it("locks the amount while it follows an add-on", async () => {
    const item = leadItem({ amount: 100 }, 10);
    const wrapper = await mountSelector(item, [
      {
        bookableId: "drinks",
        amount: 10,
        bookable: {
          id: "drinks",
          title: "Getränke",
          checkoutBookableIds: [{ bookableId: "b1", mandatory: true }],
        },
      },
    ]);

    expect(wrapper.find("input").attributes("disabled")).toBe("disabled");
    expect(wrapper.text()).toContain("Anzahl richtet sich nach: Getränke");
  });

  it("takes an unlimited capacity of 0 as no limit", async () => {
    const item = leadItem({ amount: 0, maxAmountPerBooking: null }, 500);
    const wrapper = await mountSelector(item);

    plus(wrapper).click();
    await flushPromises();

    expect(item.amount).toBe(501);
    expect(wrapper.find(".amount-limit").exists()).toBe(false);
    expect(wrapper.text()).not.toContain("möglich");
  });

  it("stops at the limit from an amount between two steps", async () => {
    const item = leadItem({ amount: 2 }, 1.5);
    const wrapper = await mountSelector(item);

    plus(wrapper).click();

    expect(item.amount).toBe(2);
  });

  it("is not lowered where an add-on holds it up", async () => {
    const requires = (bookableId) => ({
      checkoutBookableIds: [{ bookableId, mandatory: true }],
    });
    const addOn = (id, requiredId) => ({
      bookableId: id,
      amount: 5,
      bookable: { id, title: id, ...requires(requiredId) },
    });
    const item = leadItem(requires("cleaning"), 5);
    const wrapper = await mountSelector(item, [
      addOn("cleaning", "b1"),
      addOn("video", "b1"),
    ]);

    wrapper.find(".mdi-minus").element.closest("button").click();

    expect(item.amount).toBe(5);
  });
});
