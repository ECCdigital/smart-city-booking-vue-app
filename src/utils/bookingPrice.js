/**
 * The regular net price of a booking as the backend's checkout reckons it
 * (`ItemCheckoutService#_internalRegularPriceEur` and `#getPriceCategory` in
 * smart-city-booking-backend), for the price preview of a manual booking.
 *
 * The booking is split at local midnight; each day picks its Tarif by its
 * weekdays and prices its share: an hour price its hours, a day price its
 * share of 24 hours. Counting started units, each started hour (hour price
 * with `priceCountStartedHours`) or started 24 hours (day price with
 * `fixedPrice`) from the booking's begin costs the full price of the day it
 * begins on. Any other fixed price is a flat rate, charged once per booking.
 * Item and m² take the highest day.
 *
 * Holidays are not known here: a holiday Tarif is never picked, where the
 * backend picks it on the holiday.
 */

// The unit of a time Preisart in milliseconds.
const TIME_UNIT_MS = Object.freeze({
  "per-hour": 3_600_000,
  "per-day": 86_400_000,
});

function timeOf(value) {
  return new Date(value).getTime();
}

function minutesBetween(start, end) {
  return Math.round((end - start) / 60_000);
}

/** Whether a Tarif counts every started unit of its Preisart in full. */
function countsStartedUnits(bookable, category) {
  switch (bookable?.priceType) {
    case "per-hour":
      return !!bookable.priceCountStartedHours && !category?.fixedPrice;
    case "per-day":
      return !!category?.fixedPrice;
    default:
      return false;
  }
}

/**
 * The booking's duration in units of its time Preisart as a Tarif bills
 * it: started units in full, by the millisecond, otherwise by the minute.
 */
function billedUnits(bookable, category, begin, end) {
  const unitMs = TIME_UNIT_MS[bookable.priceType];
  if (countsStartedUnits(bookable, category)) {
    return Math.ceil((end - begin) / unitMs);
  }
  return (minutesBetween(begin, end) * 60_000) / unitMs;
}

/** The units a Tarif bills for one day of the booking. */
function billedUnitsOfDay(bookable, category, booking, day) {
  const unitMs = TIME_UNIT_MS[bookable.priceType];
  if (!countsStartedUnits(bookable, category)) {
    return (minutesBetween(day.start, day.end) * 60_000) / unitMs;
  }
  // Started unit k begins at begin + k * unitMs; count those in the day.
  const first = Math.max(0, Math.ceil((day.start - booking.begin) / unitMs));
  const last = Math.min(
    billedUnits(bookable, category, booking.begin, booking.end),
    Math.ceil((day.end - booking.begin) / unitMs)
  );
  return Math.max(0, last - first);
}

function splitIntoDays(begin, end) {
  const days = [];
  let cursor = new Date(begin);
  while (cursor.getTime() < end) {
    const nextMidnight = new Date(cursor);
    nextMidnight.setHours(24, 0, 0, 0);
    days.push({
      start: cursor.getTime(),
      end: Math.min(end, nextMidnight.getTime()),
    });
    cursor = nextMidnight;
  }
  return days.length ? days : [{ start: begin, end }];
}

function isOpen(bound) {
  return bound === null || bound === undefined || bound === "";
}

/**
 * The Tarif of a booking, or of one of its days (`day`), as the backend
 * picks it; `null` where none fits, which the backend refuses.
 */
export function priceCategoryOf(bookable, { timeBegin, timeEnd, amount }, day) {
  const categories = bookable?.priceCategories || [];
  const hasTime = !!timeBegin && !!timeEnd;
  if (categories.length === 1 || (!hasTime && !day)) {
    return categories[0] || null;
  }

  const begin = hasTime ? timeOf(timeBegin) : null;
  const end = hasTime ? timeOf(timeEnd) : null;
  const start = day ? day.start : begin;
  const stop = day ? day.end : end;
  const dayBegin = new Date(start).getDay();
  const dayEnd = new Date(stop).getDay();
  const weekdaysOf = (category) => category.weekdays || [];

  const byWeekday = categories.filter((category) =>
    dayBegin !== dayEnd
      ? weekdaysOf(category).includes(dayBegin) ||
        weekdaysOf(category).includes(dayEnd)
      : weekdaysOf(category).includes(dayBegin)
  );
  const candidates = byWeekday.length
    ? byWeekday
    : categories.filter(
        (category) =>
          weekdaysOf(category).length === 0 &&
          (category.holidays || []).length === 0
      );

  let valueOf;
  let exactValue;
  const unitMs = TIME_UNIT_MS[bookable.priceType];
  if (unitMs) {
    valueOf = (category) =>
      hasTime ? billedUnits(bookable, category, begin, end) : 0;
    exactValue = hasTime ? (minutesBetween(begin, end) * 60_000) / unitMs : 0;
  } else if (["per-item", "per-square-meter"].includes(bookable.priceType)) {
    valueOf = () => amount;
  } else {
    return null;
  }

  const fits = (category, value) => {
    const { start: low, end: high } = category.interval || {};
    return (isOpen(low) || low <= value) && (isOpen(high) || high >= value);
  };

  return (
    candidates.find((category) => fits(category, valueOf(category))) ||
    // Bounds that are no whole unit fall between the exact and the counted
    // duration; then the exact one picks the Tarif, as in the backend.
    (exactValue !== undefined &&
      candidates.find((category) => fits(category, exactValue))) ||
    null
  );
}

/**
 * Whether the booked amount leaves the price alone: item and m² with a
 * fixed price hold once per booking.
 */
export function ignoresAmount(bookable, period) {
  return (
    ["per-item", "per-square-meter"].includes(bookable?.priceType) &&
    !!priceCategoryOf(bookable, period)?.fixedPrice
  );
}

/**
 * The regular net price of one booked unit, rounded to cents; `null` where
 * a day of the booking finds no Tarif.
 */
export function regularUnitPriceEur(bookable, period) {
  const { timeBegin, timeEnd } = period;
  const hasTime = !!timeBegin && !!timeEnd;
  const booking = hasTime
    ? { begin: timeOf(timeBegin), end: timeOf(timeEnd) }
    : null;
  const days = booking ? splitIntoDays(booking.begin, booking.end) : [null];
  const unitMs = TIME_UNIT_MS[bookable?.priceType];

  const prices = [];
  const chargedFlatRates = new Set();
  for (const day of days) {
    const category = priceCategoryOf(bookable, period, day);
    if (!category) return null;

    const isFlatRate =
      !!category.fixedPrice && !countsStartedUnits(bookable, category);
    if (isFlatRate) {
      if (chargedFlatRates.has(category)) continue;
      chargedFlatRates.add(category);
    }

    const multiplier =
      !isFlatRate && unitMs && booking
        ? billedUnitsOfDay(bookable, category, booking, day)
        : 1;
    prices.push((Number(category.priceEur) || 0) * multiplier);
  }

  const total = ["per-item", "per-square-meter"].includes(bookable.priceType)
    ? Math.max(...prices)
    : prices.reduce((sum, price) => sum + price, 0);
  return Math.round(total * 100) / 100;
}
