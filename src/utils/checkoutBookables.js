/**
 * Whether a Pflicht-Zusatz among `entries` (a bookable's
 * `checkoutBookableIds`) points at a bookable not among `bookables`: then
 * the checkout refuses the bookable until the entry is removed. Ask it only
 * with the tenant's bookables loaded in full, or every entry reads as gone.
 *
 * @param {Array<{bookableId: string, mandatory: boolean}>} entries
 * @param {Array<{id: string}>} bookables
 * @returns {boolean}
 */
export function missesMandatoryCheckoutBookable(entries, bookables) {
  const ids = new Set((bookables || []).map((bookable) => bookable.id));
  return (entries || []).some(
    (entry) => entry?.mandatory && !ids.has(entry.bookableId)
  );
}
