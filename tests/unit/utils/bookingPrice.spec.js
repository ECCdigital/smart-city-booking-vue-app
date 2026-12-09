import { describe, expect, it } from "vitest";
import {
  ignoresAmount,
  priceCategoryOf,
  regularUnitPriceEur,
} from "@/utils/bookingPrice";

// Local times, as the price splits a booking at local midnight.
// 2026-09-04 is a Friday, 2026-09-05 a Saturday.
const FRIDAY = 4;
const SATURDAY = 5;
const at = (day, hours, minutes = 0) =>
  new Date(2026, 8, day, hours, minutes).getTime();

const category = (priceEur, overrides = {}) => ({
  priceEur,
  interval: { start: null, end: null },
  fixedPrice: false,
  holidays: [],
  weekdays: [],
  ...overrides,
});

const period = (timeBegin, timeEnd, amount = 1) => ({
  timeBegin,
  timeEnd,
  amount,
});

describe("the price of a manual booking, as the backend reckons it", () => {
  it("reckons an hour price by the minute", () => {
    const bookable = { priceType: "per-hour", priceCategories: [category(10)] };
    expect(
      regularUnitPriceEur(bookable, period(at(1, 10), at(1, 12, 10)))
    ).toBe(21.67);
  });

  it("counts started hours by the second (60 min 20 s = 2 h)", () => {
    const bookable = {
      priceType: "per-hour",
      priceCountStartedHours: true,
      priceCategories: [category(10)],
    };
    expect(
      regularUnitPriceEur(bookable, period(at(1, 10), at(1, 11) + 20_000))
    ).toBe(20);
  });

  it("bills each started hour at the Tarif of the day it begins on", () => {
    // Mo–Fr 10 €/h, Sa 20 €/h, Fri 23:30 to Sat 01:10: 10 € + 20 €.
    const bookable = {
      priceType: "per-hour",
      priceCountStartedHours: true,
      priceCategories: [
        category(10, { weekdays: [1, 2, 3, 4, 5] }),
        category(20, { weekdays: [6] }),
      ],
    };
    expect(
      regularUnitPriceEur(
        bookable,
        period(at(FRIDAY, 23, 30), at(SATURDAY, 1, 10))
      )
    ).toBe(30);
  });

  it("finds no gap between an hour Tarif and a flat-rate Tarif", () => {
    // 2 h 10 min: counted 3 h is past 2.5 h, the flat rate starts at 2.5 h.
    const bookable = {
      priceType: "per-hour",
      priceCountStartedHours: true,
      priceCategories: [
        category(10, { interval: { start: 0, end: 2.5 } }),
        category(80, { interval: { start: 2.5, end: null }, fixedPrice: true }),
      ],
    };
    const booking = period(at(1, 10), at(1, 12, 10));
    expect(priceCategoryOf(bookable, booking).priceEur).toBe(10);
    expect(regularUnitPriceEur(bookable, booking)).toBe(30);
  });

  it("charges a Tagespauschale once per booking", () => {
    const bookable = {
      priceType: "per-hour",
      priceCategories: [category(50, { fixedPrice: true })],
    };
    expect(
      regularUnitPriceEur(bookable, period(at(FRIDAY, 14), at(FRIDAY + 2, 12)))
    ).toBe(50);
  });

  it("counts started 24 hours of a day price with a fixed price", () => {
    const bookable = {
      priceType: "per-day",
      priceCategories: [category(24, { fixedPrice: true })],
    };
    expect(
      regularUnitPriceEur(bookable, period(at(FRIDAY, 23), at(SATURDAY, 1)))
    ).toBe(24);
    // Fri 14:00 to Mon 13:00, 71 hours: 3 days.
    expect(
      regularUnitPriceEur(bookable, period(at(FRIDAY, 14), at(FRIDAY + 3, 13)))
    ).toBe(72);
  });

  it("reckons a day price by the minute without the fixed price", () => {
    const bookable = { priceType: "per-day", priceCategories: [category(24)] };
    expect(regularUnitPriceEur(bookable, period(at(1, 10), at(1, 16)))).toBe(6);
  });

  it("has no price where a day finds no Tarif, as the backend refuses it", () => {
    const bookable = {
      priceType: "per-hour",
      priceCountStartedHours: true,
      priceCategories: [
        category(10, { weekdays: [1, 2, 3, 4, 5] }),
        category(8, { weekdays: [1, 2, 3, 4, 5], interval: { start: 5 } }),
      ],
    };
    expect(
      regularUnitPriceEur(bookable, period(at(FRIDAY, 10), at(FRIDAY, 11)))
    ).toBe(10);
    // Fri 23:30 to Sat 00:10: the only started hour begins on Friday, yet
    // Saturday needs a Tarif too.
    expect(
      regularUnitPriceEur(
        bookable,
        period(at(FRIDAY, 23, 30), at(SATURDAY, 0, 10))
      )
    ).toBeNull();
  });

  it("lets a fixed item price ignore the amount", () => {
    const item = (fixedPrice) => ({
      priceType: "per-item",
      priceCategories: [category(5, { fixedPrice })],
    });
    expect(ignoresAmount(item(true), period(null, null, 3))).toBe(true);
    expect(ignoresAmount(item(false), period(null, null, 3))).toBe(false);
    expect(regularUnitPriceEur(item(true), period(null, null, 3))).toBe(5);
  });
});
