import { describe, expect, it } from "vitest";
import {
  applyTicketForm,
  defaultTicketTitle,
  hasPricePerTicket,
  hasTieredPrice,
  newTicket,
  parsePrice,
  ticketFormOf,
} from "@/utils/eventTickets";

const form = (patch = {}) => ({
  title: "Weihnachtsmarkt - Regulär",
  amount: "40",
  price: "12,50",
  ...patch,
});

describe("defaultTicketTitle", () => {
  it("adds „- Regulär“ to the event's name", () => {
    expect(defaultTicketTitle(" Weihnachtsmarkt ")).toBe(
      "Weihnachtsmarkt - Regulär"
    );
  });

  it("is „Regulär“ without a name", () => {
    expect(defaultTicketTitle("")).toBe("Regulär");
  });
});

describe("parsePrice", () => {
  it.each([
    ["12,50", 12.5],
    ["8", 8],
    ["0", 0],
    ["", 0],
    ["-1", null],
    ["zwölf", null],
    ["1e307", null],
  ])("reads %s as %s", (value, expected) => {
    expect(parsePrice(value)).toBe(expected);
  });
});

describe("newTicket", () => {
  const ticket = newTicket({}, "e-1", form());

  it("is a ticket of the event, bookable without a time", () => {
    expect(ticket.type).toBe("ticket");
    expect(ticket.eventId).toBe("e-1");
    expect(ticket.isScheduleRelated).toBe(false);
    expect(ticket.isTimePeriodRelated).toBe(false);
    expect(ticket.isBlockPeriodRelated).toBe(false);
    expect(ticket.isLongRange).toBe(false);
  });

  it("takes name, number and price per item", () => {
    expect(ticket.title).toBe("Weihnachtsmarkt - Regulär");
    expect(ticket.amount).toBe(40);
    expect(ticket.priceType).toBe("per-item");
    expect(ticket.priceCategories).toHaveLength(1);
    expect(ticket.priceCategories[0].priceEur).toBe(12.5);
  });

  it("is priced per item without a fixed price, whatever the template says", () => {
    const fromDayTemplate = newTicket(
      {
        priceType: "per-day",
        priceCategories: [{ priceEur: 30, fixedPrice: true }],
      },
      "e-1",
      form()
    );
    expect(fromDayTemplate.priceType).toBe("per-item");
    expect(fromDayTemplate.priceCategories).toHaveLength(1);
    expect(fromDayTemplate.priceCategories[0].priceEur).toBe(12.5);
    expect(fromDayTemplate.priceCategories[0].fixedPrice).toBe(false);
  });

  it("leaves the number open without one: the event's places limit it", () => {
    expect(newTicket({}, "e-1", form({ amount: "" })).amount).toBe(null);
  });

  it("is bookable and shown at once, on websites and in the catalog", () => {
    expect(ticket.isBookable).toBe(true);
    expect(ticket.isPublic).toBe(true);
    expect(ticket.isListedInCatalog).toBe(true);
  });

  it("is shown in both channels, whatever the template says", () => {
    const fromHiddenTemplate = newTicket(
      { isPublic: false, isListedInCatalog: false },
      "e-1",
      form()
    );
    expect(fromHiddenTemplate.isPublic).toBe(true);
    expect(fromHiddenTemplate.isListedInCatalog).toBe(true);
  });
});

describe("applyTicketForm", () => {
  const stored = {
    id: "t-1",
    title: "Alt",
    amount: 10,
    priceType: "per-item",
    priceCategories: [{ priceEur: 5, fixedPrice: false, interval: {} }],
    flags: ["bleibt"],
  };

  it("changes name, number and price, and keeps the rest", () => {
    const next = applyTicketForm(stored, form({ price: "7" }));
    expect(next.title).toBe("Weihnachtsmarkt - Regulär");
    expect(next.amount).toBe(40);
    expect(next.priceCategories[0].priceEur).toBe(7);
    expect(next.flags).toEqual(["bleibt"]);
    expect(stored.title).toBe("Alt");
  });

  it("leaves a ticket out of the catalog that is not listed there", () => {
    const unlisted = { ...stored, isPublic: true, isListedInCatalog: false };
    expect(applyTicketForm(unlisted, form()).isListedInCatalog).toBe(false);
  });

  it("leaves tiered prices to the detail mode", () => {
    const tiered = {
      ...stored,
      priceCategories: [
        { priceEur: 5, weekdays: [1] },
        { priceEur: 8, weekdays: [6] },
      ],
    };
    expect(hasTieredPrice(tiered)).toBe(true);
    const next = applyTicketForm(tiered, form());
    expect(next.priceCategories).toEqual(tiered.priceCategories);
  });

  it("keeps a Preisart other than per item and its fixed price", () => {
    const perDay = {
      ...stored,
      priceType: "per-day",
      priceCategories: [{ priceEur: 30, fixedPrice: true, interval: {} }],
    };
    const next = applyTicketForm(perDay, form({ title: "Neu" }));
    expect(next.title).toBe("Neu");
    expect(next.priceType).toBe("per-day");
    expect(next.priceCategories).toEqual([
      { priceEur: 30, fixedPrice: true, interval: {} },
    ]);
  });
});

describe("hasPricePerTicket", () => {
  it.each([
    [
      "a price per item",
      {
        priceType: "per-item",
        priceCategories: [{ priceEur: 5, fixedPrice: false }],
      },
      true,
    ],
    ["no price yet", { priceType: "per-item", priceCategories: [] }, true],
    ["no Preisart yet", { priceCategories: [{ priceEur: 5 }] }, true],
    [
      "a day price",
      {
        priceType: "per-day",
        priceCategories: [{ priceEur: 5, fixedPrice: false }],
      },
      false,
    ],
    [
      "a price once per booking",
      {
        priceType: "per-item",
        priceCategories: [{ priceEur: 5, fixedPrice: true }],
      },
      false,
    ],
    [
      "tiered prices",
      {
        priceType: "per-item",
        priceCategories: [
          { priceEur: 5, weekdays: [1] },
          { priceEur: 8, weekdays: [6] },
        ],
      },
      false,
    ],
  ])("knows %s", (_, bookable, expected) => {
    expect(hasPricePerTicket(bookable)).toBe(expected);
  });
});

describe("ticketFormOf", () => {
  it("reads name, number and price as the form shows them", () => {
    expect(
      ticketFormOf({
        title: "Kinder",
        amount: 20,
        priceCategories: [{ priceEur: 4.5 }],
      })
    ).toEqual({ title: "Kinder", amount: 20, price: "4,50" });
  });
});
