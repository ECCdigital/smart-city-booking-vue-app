/**
 * The sort priority of a bookable (0 to 100, higher first) as the lists of
 * the Admin UI use it (ECCdigital/tickets#1430). A bookable without the
 * field counts as the default.
 */
import { DEFAULT_SORT_PRIORITY } from "@/entities/bookable";

/**
 * The badge of a card: none at the default or without a value, else the
 * direction off the default with the value.
 *
 * @param {number|null|undefined} sortPriority
 * @returns {{ direction: "up"|"down", value: number }|null}
 */
export function sortPriorityBadge(sortPriority) {
  if (sortPriority === undefined || sortPriority === null) return null;
  if (sortPriority === DEFAULT_SORT_PRIORITY) return null;
  return {
    direction: sortPriority > DEFAULT_SORT_PRIORITY ? "up" : "down",
    value: sortPriority,
  };
}

/**
 * The sort option „Priorität“ of a bookable list; an item without the field
 * sorts as the default. Importance rises towards the top, so the option
 * reads its direction the other way round: ascending lists the highest
 * first.
 *
 * @param {string} text - the option's label
 */
export function sortPriorityOption(text) {
  return {
    text,
    value: "sortPriority",
    fallback: DEFAULT_SORT_PRIORITY,
    reverse: true,
  };
}

/**
 * The bookables newest first, as a list hands them to its search: a stable
 * sort by priority then keeps the newest first on a tie, as the backend does.
 *
 * @param {Array<{ timeCreated?: number|string }>} bookables
 */
export function newestFirst(bookables) {
  return [...bookables].sort(
    (a, b) => new Date(b.timeCreated || 0) - new Date(a.timeCreated || 0)
  );
}
