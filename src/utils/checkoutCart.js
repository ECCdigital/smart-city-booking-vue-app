import Vue from "vue";
import { bookingAmountLimit } from "@/utils/bookingAmountLimit";

function mandatoryAddonsOf(bookable) {
  return (bookable?.checkoutBookableIds ?? []).filter(
    (entry) => entry?.mandatory
  );
}

/** The stricter limit; of two alike the Höchstmenge je Buchung. */
function stricter(a, b) {
  if (b.max === null) return a;
  if (a.max === null || b.max < a.max) return b;
  return b.max === a.max && b.perBooking && !a.perBooking ? b : a;
}

/**
 * The cart of a checkout as the backend books it (its
 * `resolveCheckoutItems`): the chosen positions, the lead first, then the
 * mandatory add-ons they require, those of an add-on too.
 *
 * A synchronous add-on has the amount of the position that requires it, the
 * largest of several, also where it is the lead. One set free
 * (`freeAmount`) keeps the amount chosen, 1 without a choice. Of positions
 * that require each other the first is chosen and the others follow.
 *
 * Each position has its `amount`, `isRequired` (not to take out), `follows`
 * (the ids whose amount it has, empty where its own is chosen) and `limit`,
 * the limit of a chosen amount with those of the positions following it, and
 * the `bookable` that sets it.
 *
 * `amounts` holds the chosen amounts by id, also of an add-on that only came
 * along; an id `bookableOf` has no bookable for is left out.
 */
function resolveCheckoutCart(chosenIds, amounts, bookableOf) {
  // A Set keeps the ids added while it is walked: the add-ons of add-ons.
  const ids = new Set(chosenIds.filter((id) => bookableOf(id)));
  const requiredIds = new Set();
  const leaders = new Map();
  for (const id of ids) {
    for (const { bookableId, freeAmount } of mandatoryAddonsOf(
      bookableOf(id)
    )) {
      if (bookableId === id || !bookableOf(bookableId)) continue;
      ids.add(bookableId);
      requiredIds.add(bookableId);
      if (freeAmount !== true) {
        leaders.set(bookableId, [...(leaders.get(bookableId) ?? []), id]);
      }
    }
  }

  /** Every position the amount of `id` follows, directly or through another. */
  const followedBy = (id, found = new Set()) => {
    for (const leader of leaders.get(id) ?? []) {
      if (!found.has(leader)) {
        found.add(leader);
        followedBy(leader, found);
      }
    }
    return found;
  };
  const order = [...ids];
  const followed = new Map(order.map((id) => [id, followedBy(id)]));
  const isChosen = (id) =>
    [...followed.get(id)].every(
      (leader) =>
        followed.get(leader).has(id) &&
        order.indexOf(id) <= order.indexOf(leader)
    );

  return order.map((id) => {
    const choosable = isChosen(id);
    const chosenAmounts = [id, ...followed.get(id)]
      .filter(isChosen)
      .map((source) => Number(amounts[source]))
      .map((amount) => (amount > 0 ? amount : 1));
    const limits = order
      .filter(
        (other) => other === id || (choosable && followed.get(other).has(id))
      )
      .sort((a, b) => (b === id) - (a === id))
      .map((other) => {
        const bookable = bookableOf(other);
        return { ...bookingAmountLimit(bookable), bookable };
      });
    return {
      id,
      amount: Math.max(...chosenAmounts),
      isRequired: requiredIds.has(id),
      follows: choosable ? [] : leaders.get(id) ?? [],
      limit: limits.reduce(stricter),
    };
  });
}

/**
 * The positions of the checkout's `items`, the lead first; `extraOf` gives
 * the bookables that have no item yet.
 *
 * An item's `amount` is what is booked. While it follows another position,
 * `chosenAmount` keeps what the customer chose. `implied` marks an item that
 * only came along as a mandatory add-on.
 */
export function cartOfItems(items, extraOf = () => undefined) {
  const byId = new Map(items.map((item) => [item.bookableId, item]));
  return resolveCheckoutCart(
    items.filter((item) => !item.implied).map((item) => item.bookableId),
    Object.fromEntries(
      items.map((item) => [item.bookableId, item.chosenAmount ?? item.amount])
    ),
    (id) => byId.get(id)?.bookable ?? extraOf(id)
  );
}

/** The titles of the items whose amount `position` has. */
export function followedTitles(items, position) {
  return items
    .filter((item) => position.follows.includes(item.bookableId))
    .map((item) => item.bookable.title)
    .join(", ");
}

/**
 * Brings the items of a checkout in line with the cart the backend books:
 * sets the amounts that follow another position, adds the mandatory add-ons
 * missing in `subsequentItems` (loaded with `fetchBookable(id)`) and takes
 * out those nothing requires any more. An add-on out of reach is left out;
 * the backend refuses the cart.
 */
export async function settleCheckoutItems(
  leadItem,
  subsequentItems,
  fetchBookable
) {
  const fetched = new Map();
  const cart = () =>
    cartOfItems([leadItem, ...subsequentItems], (id) => fetched.get(id));
  // Read anew after each load: the items may have changed meanwhile.
  const unloadedIds = () => {
    const items = [leadItem, ...subsequentItems];
    const known = new Map([
      ...fetched,
      ...items.map((item) => [item.bookableId, item.bookable]),
    ]);
    return cart()
      .flatMap(({ id }) => mandatoryAddonsOf(known.get(id)))
      .map(({ bookableId }) => bookableId)
      .filter((id) => !known.has(id));
  };

  for (let ids = unloadedIds(); ids.length > 0; ids = unloadedIds()) {
    await Promise.all(
      [...new Set(ids)].map(async (id) => {
        try {
          fetched.set(id, await fetchBookable(id));
        } catch (error) {
          fetched.set(id, null);
          // Out of reach is the expected case; anything else is worth a log.
          if (error?.response?.status !== 404) console.error(error);
        }
      })
    );
  }

  const positions = new Map(cart().map((position) => [position.id, position]));
  for (let i = subsequentItems.length - 1; i >= 0; i--) {
    const { implied, bookableId } = subsequentItems[i];
    if (implied && !positions.has(bookableId)) subsequentItems.splice(i, 1);
  }

  for (const { id, amount, isRequired, follows } of positions.values()) {
    const item = [leadItem, ...subsequentItems].find(
      ({ bookableId }) => bookableId === id
    );
    if (!item) {
      subsequentItems.push({
        bookableId: id,
        amount,
        bookable: fetched.get(id),
        valid: null,
        regularPriceEur: null,
        userPriceEur: null,
        regularGrossPriceEur: null,
        userGrossPriceEur: null,
        mandatory: true,
        implied: true,
        chosenAmount: follows.length > 0 ? 1 : null,
      });
      continue;
    }
    Vue.set(item, "mandatory", isRequired);
    if (follows.length > 0) {
      Vue.set(item, "chosenAmount", item.chosenAmount ?? item.amount);
      item.amount = amount;
    } else if (item.chosenAmount != null) {
      item.amount = item.chosenAmount;
      item.chosenAmount = null;
    }
  }
}
