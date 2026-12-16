import { describe, expect, it } from "vitest";
import CheckoutQuickSummary from "@/views/BundleCheckout/CheckoutQuickSummary.vue";
import { mountComponent } from "@tests/unit/support/mount";
import { flushPromises } from "@tests/unit/support/api";

function item(bookableId, amount, bookable = {}) {
  return {
    bookableId,
    amount,
    valid: true,
    userPriceEur: 0,
    regularPriceEur: 0,
    bookable: {
      id: bookableId,
      title: bookableId,
      priceType: "per-item",
      amount: null,
      maxAmountPerBooking: null,
      checkoutBookableIds: [],
      attachments: [],
      ...bookable,
    },
  };
}

async function mountSummary(leadItem, subsequentItems = []) {
  const wrapper = mountComponent(CheckoutQuickSummary, {
    propsData: { leadItem, subsequentItems },
  });
  await flushPromises();
  return wrapper;
}

function plusOf(wrapper, index) {
  return wrapper.findAll("button.increase-amount").at(index);
}

/**
 * The sidebar lets the customer raise the amount of every item, so each stops
 * there at the stricter of capacity and Höchstmenge je Buchung.
 */
describe("CheckoutQuickSummary - the amount of an item", () => {
  it("stops raising the lead item at its Höchstmenge je Buchung", async () => {
    const lead = item("room", 2, { amount: 10, maxAmountPerBooking: 3 });
    const wrapper = await mountSummary(lead);

    await plusOf(wrapper, 0).trigger("click");
    expect(lead.amount).toBe(3);

    await flushPromises();
    expect(plusOf(wrapper, 0).attributes("disabled")).toBe("disabled");
    await plusOf(wrapper, 0).trigger("click");
    expect(lead.amount).toBe(3);
    expect(wrapper.emitted("validate-items")).toHaveLength(1);
  });

  it("stops at the capacity when it is the stricter limit", async () => {
    const lead = item("room", 2, { amount: 2, maxAmountPerBooking: 5 });
    const wrapper = await mountSummary(lead);

    expect(plusOf(wrapper, 0).attributes("disabled")).toBe("disabled");
  });

  it("raises without a limit while neither limits", async () => {
    const lead = item("room", 7, { amount: 0, maxAmountPerBooking: null });
    const wrapper = await mountSummary(lead);

    await plusOf(wrapper, 0).trigger("click");

    expect(lead.amount).toBe(8);
  });

  it("stops raising an add-on at its limit too", async () => {
    const lead = item("room", 1, { amount: 10 });
    const addOn = item("beamer", 1, { amount: 5, maxAmountPerBooking: 2 });
    const wrapper = await mountSummary(lead, [addOn]);

    await plusOf(wrapper, 1).trigger("click");
    expect(addOn.amount).toBe(2);

    await flushPromises();
    expect(plusOf(wrapper, 1).attributes("disabled")).toBe("disabled");
  });

  it("stops at the limit from an amount between two steps", async () => {
    const lead = item("room", 1.5, { amount: 2 });
    const wrapper = await mountSummary(lead);

    await plusOf(wrapper, 0).trigger("click");

    expect(lead.amount).toBe(2);
  });
});

/** ECCdigital/tickets#250: synchronous or „frei wählbar“. */
describe("CheckoutQuickSummary - the amount of a mandatory add-on", () => {
  const rowOf = (wrapper, index) => ({
    input: wrapper.findAll(".centered-input input").at(index),
    minus: wrapper.findAll("button.decrease-amount").at(index),
    plus: plusOf(wrapper, index),
  });
  const requiring = (entry) => ({
    checkoutBookableIds: [
      { bookableId: "cleaning", mandatory: true, ...entry },
    ],
  });

  it("is locked while synchronous and names what it follows", async () => {
    const lead = item("room", 2, requiring({}));
    const wrapper = await mountSummary(lead, [item("cleaning", 2)]);

    const { input, minus, plus } = rowOf(wrapper, 1);
    for (const control of [input, minus, plus]) {
      expect(control.attributes("disabled")).toBe("disabled");
    }
    expect(wrapper.text()).toContain("Anzahl richtet sich nach: room");
  });

  it("stops the item it follows at its own limit", async () => {
    const lead = item("room", 1, requiring({}));
    const cleaning = item("cleaning", 1, { maxAmountPerBooking: 2 });
    const wrapper = await mountSummary(lead, [cleaning]);

    await plusOf(wrapper, 0).trigger("click");
    await plusOf(wrapper, 0).trigger("click");

    expect(lead.amount).toBe(2);
  });

  it("is chosen from 1 on when set free", async () => {
    const lead = item("room", 4, requiring({ freeAmount: true }));
    const cleaning = item("cleaning", 1, { maxAmountPerBooking: 2 });
    const subsequentItems = [cleaning];
    const wrapper = await mountSummary(lead, subsequentItems);

    const { input, minus, plus } = rowOf(wrapper, 1);
    expect(input.attributes("disabled")).toBeUndefined();
    expect(minus.attributes("disabled")).toBe("disabled");
    await plus.trigger("click");
    expect(cleaning.amount).toBe(2);

    await flushPromises();
    expect(plusOf(wrapper, 1).attributes("disabled")).toBe("disabled");
    await rowOf(wrapper, 1).minus.trigger("click");
    expect(cleaning.amount).toBe(1);
    expect(subsequentItems).toHaveLength(1);
    expect(wrapper.text()).not.toContain("richtet sich nach");
  });

  it("is not lowered where another item holds it up", async () => {
    const requires = (bookableId) => ({
      checkoutBookableIds: [{ bookableId, mandatory: true }],
    });
    const lead = item("room", 3, requires("cleaning"));
    const wrapper = await mountSummary(lead, [
      item("cleaning", 3, requires("room")),
      item("video", 3, requires("room")),
    ]);

    expect(rowOf(wrapper, 0).minus.attributes("disabled")).toBe("disabled");
    expect(rowOf(wrapper, 2).minus.attributes("disabled")).toBeUndefined();
  });

  it("goes with the chosen item it requires in turn", async () => {
    const free = (bookableId) => ({
      checkoutBookableIds: [{ bookableId, mandatory: true, freeAmount: true }],
    });
    const drinks = item("drinks", 1, free("glasses"));
    const glasses = { ...item("glasses", 1, free("drinks")), implied: true };
    const subsequentItems = [drinks, glasses];
    const wrapper = await mountSummary(item("room", 1), subsequentItems);

    expect(rowOf(wrapper, 2).minus.attributes("disabled")).toBe("disabled");
    await rowOf(wrapper, 1).minus.trigger("click");
    expect(subsequentItems).toEqual([glasses]);
  });
});

/** Private or business booking: shown in the summary and sent with the booking. */
describe("CheckoutQuickSummary — Buchungsart", () => {
  async function mountWithContact(contactDetails) {
    const wrapper = mountComponent(CheckoutQuickSummary, {
      propsData: {
        leadItem: item("room", 1),
        subsequentItems: [],
        finalCheck: true,
        contactDetails: { name: "Erika Muster", ...contactDetails },
      },
    });
    await flushPromises();
    return wrapper;
  }

  it.each([
    [{ company: "" }, "Privat", false],
    [{ company: "ACME" }, "Geschäftlich", true],
    [{ company: "ACME", isBusiness: false }, "Privat", false],
  ])("reads %j as %s and sends isBusiness %s", async (contact, label, sent) => {
    const wrapper = await mountWithContact(contact);

    expect(wrapper.text()).toMatch(new RegExp(`Buchungsart:\\s*${label}`));
    expect(wrapper.vm.compileBooking().isBusiness).toBe(sent);
  });
});

/** Beginn and Ende in German, whatever the browser's language (ECCdigital/tickets#1613). */
describe("CheckoutQuickSummary — Zeitraum", () => {
  it("shows Beginn as „30.11.2026, 12:00“", async () => {
    const wrapper = mountComponent(CheckoutQuickSummary, {
      propsData: {
        leadItem: item("room", 1, { isScheduleRelated: true }),
        subsequentItems: [],
        timeBegin: new Date(2026, 10, 30, 12, 0).getTime(),
        timeEnd: new Date(2026, 10, 30, 14, 0).getTime(),
      },
    });
    await flushPromises();

    expect(wrapper.text()).toMatch(/Beginn:\s*30\.11\.2026, 12:00(?!:)/);
    expect(wrapper.text()).toMatch(/Ende:\s*30\.11\.2026, 14:00(?!:)/);
  });
});
