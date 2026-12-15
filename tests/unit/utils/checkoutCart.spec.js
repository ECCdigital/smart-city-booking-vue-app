import { describe, expect, it, vi } from "vitest";
import { cartOfItems, settleCheckoutItems } from "@/utils/checkoutCart";

// The worked examples of ECCdigital/tickets#250; the backend books a cart by
// the same rule (`resolveCheckoutItems`).

const synchronous = (bookableId) => ({ bookableId, mandatory: true });
const free = (bookableId) => ({
  bookableId,
  mandatory: true,
  freeAmount: true,
});
const optional = (bookableId) => ({ bookableId, mandatory: false });

const offer = (id, checkoutBookableIds = [], limits = {}) => ({
  id,
  title: id,
  checkoutBookableIds,
  ...limits,
});

const item = (bookable, amount) => ({
  bookableId: bookable.id,
  amount,
  bookable,
});

/** Settles the items with the offers the backend has. */
async function settle(items, offers = []) {
  const [lead, ...subsequent] = items;
  const fetchBookable = vi.fn(async (id) => {
    const found = offers.find((candidate) => candidate.id === id);
    if (found) return found;
    throw Object.assign(new Error("gone"), { response: { status: 404 } });
  });
  const incomplete = await settleCheckoutItems(lead, subsequent, fetchBookable);
  return { items: [lead, ...subsequent], lead, subsequent, incomplete };
}

const amountsOf = (items) =>
  Object.fromEntries(
    items.map(({ bookableId, amount }) => [bookableId, amount])
  );
const positionOf = (items, id) =>
  cartOfItems(items).find((position) => position.id === id);

describe("a freely set mandatory add-on", () => {
  const room = offer("room", [optional("drinks")], { amount: 1 });
  const drinks = offer("drinks", [free("room")]);
  const video = offer("video", [free("room")]);

  it("keeps the amount chosen in every order", async () => {
    for (const cart of [
      [item(room, 1), item(drinks, 10), item(video, 1)],
      [item(video, 1), item(drinks, 10), item(room, 1)],
    ]) {
      const { items } = await settle(cart);
      expect(amountsOf(items)).toEqual({ room: 1, drinks: 10, video: 1 });
    }
  });

  it("is added once and keeps an amount chosen later", async () => {
    const { items, lead, subsequent } = await settle(
      [item(drinks, 10)],
      [room]
    );

    expect(amountsOf(items)).toEqual({ drinks: 10, room: 1 });
    expect(subsequent[0]).toMatchObject({ bookable: room, mandatory: true });
    expect(positionOf(items, "room").follows).toEqual([]);

    subsequent[0].amount = 2;
    await settleCheckoutItems(lead, subsequent, vi.fn());
    expect(subsequent[0].amount).toBe(2);
  });
});

describe("a synchronous mandatory add-on", () => {
  const cleaning = offer("cleaning", [], { maxAmountPerBooking: 2 });
  const room = offer("room", [synchronous("cleaning")], { amount: 10 });

  it("has the amount of the position that requires it", async () => {
    const { items } = await settle([item(room, 3), item(cleaning, 1)]);

    expect(amountsOf(items)).toEqual({ room: 3, cleaning: 3 });
    expect(positionOf(items, "cleaning").follows).toEqual(["room"]);
  });

  it("limits the position that requires it", async () => {
    const { items } = await settle([item(room, 1)], [cleaning]);

    expect(positionOf(items, "room").limit).toEqual({
      max: 2,
      perBooking: true,
      bookable: cleaning,
    });
  });

  it("sets the lead that an add-on requires, and gives its amount back", async () => {
    const hall = offer("hall", [optional("drinks")], { amount: 20 });
    const drinks = offer("drinks", [synchronous("hall")]);
    const { lead, subsequent } = await settle([
      item(hall, 1),
      item(drinks, 10),
    ]);

    expect(lead.amount).toBe(10);
    expect(positionOf([lead, ...subsequent], "hall").follows).toEqual([
      "drinks",
    ]);

    subsequent.pop();
    await settleCheckoutItems(lead, subsequent, vi.fn());
    expect(lead.amount).toBe(1);
  });

  it("takes the largest amount and wins over a free one", async () => {
    const { lead } = await settle([
      item(offer("hall"), 1),
      item(offer("video", [synchronous("hall")]), 1),
      item(offer("drinks", [synchronous("hall")]), 10),
      item(offer("screen", [free("hall")]), 12),
    ]);

    expect(lead.amount).toBe(10);
  });

  it("leaves the first of two that require each other to choose", async () => {
    const { items } = await settle([
      item(offer("a", [synchronous("b")]), 2),
      item(offer("b", [synchronous("a")]), 7),
    ]);

    expect(amountsOf(items)).toEqual({ a: 2, b: 2 });
    expect(positionOf(items, "a").follows).toEqual([]);
    expect(positionOf(items, "b").follows).toEqual(["a"]);
  });

  it("keeps it to choose where another item requires it too", async () => {
    const a = offer("a", [synchronous("b")]);
    const b = offer("b", [synchronous("a")]);
    const c = offer("c", [synchronous("a")]);

    const { items } = await settle([item(a, 10), item(b, 1), item(c, 1)]);
    expect(amountsOf(items)).toEqual({ a: 10, b: 10, c: 1 });
    expect(positionOf(items, "a").follows).toEqual([]);

    const raised = await settle([item(a, 2), item(b, 1), item(c, 5)]);
    expect(amountsOf(raised.items)).toEqual({ a: 5, b: 5, c: 5 });
    expect(positionOf(raised.items, "a").minAmount).toBe(5);
    expect(positionOf(raised.items, "c").minAmount).toBe(1);
  });

  it("raises an amount below 1 to that of an item it brings along", async () => {
    const a = offer("a", [synchronous("b"), free("c")]);
    const { items } = await settle(
      [item(a, 0.5)],
      [offer("b", [synchronous("a")]), offer("c", [synchronous("a")])]
    );

    expect(amountsOf(items)).toEqual({ a: 1, b: 1, c: 1 });
  });
});

describe("the items of a checkout", () => {
  it("gain the add-ons an add-on requires and lose them with it", async () => {
    const drinks = offer("drinks", [synchronous("glasses")]);
    const { items, lead, subsequent } = await settle(
      [item(offer("room", [optional("drinks")]), 1), item(drinks, 4)],
      [offer("glasses", [synchronous("cart")]), offer("cart")]
    );

    expect(amountsOf(items)).toEqual({
      room: 1,
      drinks: 4,
      glasses: 4,
      cart: 4,
    });

    subsequent.shift();
    await settleCheckoutItems(lead, subsequent, vi.fn());
    expect(subsequent).toEqual([]);
  });

  it("keep one the customer chose once nothing requires it", async () => {
    const video = offer("video");
    const { lead, subsequent } = await settle([
      item(offer("room"), 1),
      item(video, 2),
      item(offer("screen", [synchronous("video")]), 5),
    ]);
    expect(subsequent[0]).toMatchObject({ amount: 5, mandatory: true });

    subsequent.pop();
    await settleCheckoutItems(lead, subsequent, vi.fn());
    expect(subsequent[0]).toMatchObject({ amount: 2, mandatory: false });
  });

  it("can lose a chosen one that only its own add-ons require", async () => {
    const drinks = offer("drinks", [free("glasses")]);
    const glasses = offer("glasses", [free("drinks")]);
    const { subsequent, items } = await settle(
      [item(offer("room"), 1), item(drinks, 1)],
      [glasses]
    );
    expect(subsequent).toMatchObject([
      { bookableId: "drinks", mandatory: false },
      { bookableId: "glasses", mandatory: true },
    ]);

    const video = item(offer("video", [free("drinks")]), 1);
    expect(positionOf([...items, video], "drinks").isRequired).toBe(true);

    subsequent.shift();
    await settleCheckoutItems(items[0], subsequent, vi.fn());
    expect(subsequent).toEqual([]);
  });

  it("name the item whose mandatory add-on did not load", async () => {
    const { items, incomplete } = await settle([
      item(offer("room", [synchronous("gone")]), 1),
      item(offer("video"), 1),
    ]);

    expect(amountsOf(items)).toEqual({ room: 1, video: 1 });
    expect([...incomplete]).toEqual(["room"]);
  });

  it("book at least 1 of a free mandatory add-on", async () => {
    const chair = offer("chair");
    for (const amount of ["0", "-2", "", "abc"]) {
      const { items } = await settle([
        item(offer("room", [free("chair")]), 1),
        item(chair, amount),
      ]);
      expect(amountsOf(items)).toEqual({ room: 1, chair: 1 });
    }
  });

  it("keep an invalid entry of any other for the backend to refuse", async () => {
    const { lead } = await settle([item(offer("room"), "")]);

    expect(lead.amount).toBe("");
  });
});
