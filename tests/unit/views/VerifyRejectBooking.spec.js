import { beforeEach, describe, expect, it, vi } from "vitest";
import { mountComponent } from "@tests/unit/support/mount";
import { deferred } from "@tests/unit/support/deferred";
import {
  flushPromises,
  lifecycleError,
  serverError,
} from "@tests/unit/support/api";

// Only the two routes of the request are there: a call of the public status
// route would throw.
vi.mock("@/services/api/ApiBookingService", () => ({
  default: {
    getHookCancellationRefundPreview: vi.fn(),
    releaseBookingHook: vi.fn(),
  },
}));

import VerifyRejectBooking from "@/views/VerifyRejectBooking.vue";
import ApiBookingService from "@/services/api/ApiBookingService";

const HOOK_ID = "5b1c0f8e-hook";
const LINK = {
  tenantId: "stadthalle",
  bookingId: "JQDK-AUYG",
  hookId: HOOK_ID,
};

const BOOKING = {
  id: "JQDK-AUYG",
  tenantId: "stadthalle",
  title: "Großer Saal",
  bookableTitles: ["Großer Saal"],
  timeBegin: new Date(2026, 5, 21, 11, 0).getTime(),
  timeEnd: new Date(2026, 5, 21, 15, 0).getTime(),
};

const REFUND = {
  bookingId: "JQDK-AUYG",
  originalAmountEur: 40,
  refundAmountEur: 10,
  cancellationFeeEur: 30,
  suggestedRefundPercentage: 25,
  appliedRefundPercentage: 25,
  hoursBeforeStart: 60,
  appliedTierHours: 48,
  timeBeforeStart: { days: 2, hours: 12 },
};

/** The preview as the backend answers it for a booking that can be cancelled. */
function viewWith({ paid = true, refund = {} } = {}) {
  const refundPreview = { ...REFUND, ...refund };
  return {
    ...refundPreview,
    tenantName: "Stadt Musterhausen",
    paid,
    cancellable: true,
    bookings: [
      {
        ...BOOKING,
        status: paid ? "confirmed" : "payment_due",
        paid,
        cancellable: true,
        blockedReason: null,
        refundPreview,
      },
    ],
  };
}

const freeView = () =>
  viewWith({
    paid: false,
    refund: { originalAmountEur: 0, refundAmountEur: 0, cancellationFeeEur: 0 },
  });

function blockedView(blockedReason, contactHint = null) {
  return {
    ...Object.fromEntries(Object.keys(REFUND).map((key) => [key, null])),
    bookingId: "JQDK-AUYG",
    tenantName: "Stadt Musterhausen",
    paid: true,
    cancellable: false,
    bookings: [
      {
        ...BOOKING,
        status: "confirmed",
        paid: true,
        cancellable: false,
        blockedReason,
        contactHint,
        refundPreview: null,
      },
    ],
  };
}

async function settle(wrapper) {
  await flushPromises();
  await wrapper.vm.$nextTick();
}

async function mountPage({
  view = viewWith(),
  error,
  query = { id: "JQDK-AUYG", hookId: HOOK_ID },
} = {}) {
  if (error) {
    ApiBookingService.getHookCancellationRefundPreview.mockRejectedValue(error);
  } else {
    ApiBookingService.getHookCancellationRefundPreview.mockResolvedValue(view);
  }
  const wrapper = mountComponent(VerifyRejectBooking, {
    propsData: { tenantId: "stadthalle" },
    mocks: { $route: { query } },
  });
  await settle(wrapper);
  return wrapper;
}

/** The text with the no-break spaces of the amounts read as spaces. */
const textOf = (wrapper) => wrapper.text().replace(/\u00a0/g, " ");
const find = (wrapper, name) =>
  wrapper.find(`[data-test="cancellation-${name}"]`);
const metaOf = (name) =>
  document.head.querySelector(`meta[name="${name}"]`)?.content;

async function confirm(wrapper) {
  await find(wrapper, "confirm").trigger("click");
  await settle(wrapper);
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("VerifyRejectBooking with a link that counts", () => {
  it("shows booking and refund and cancels nothing by opening", async () => {
    const wrapper = await mountPage();
    const card = find(wrapper, "booking").text();

    expect(
      ApiBookingService.getHookCancellationRefundPreview
    ).toHaveBeenCalledWith(LINK);
    expect(card).toContain("Buchung #JQDK-AUYG");
    expect(card).toContain("Großer Saal");
    expect(card).toContain("21.06.26, 11:00 – 15:00");
    expect(card).toContain("Stadt Musterhausen");
    expect(textOf(wrapper)).toContain("Bereits bezahlt: 40,00 €");
    expect(textOf(wrapper)).toContain(
      "Sie bekommen voraussichtlich 10,00 € zurück."
    );
    expect(textOf(wrapper)).toContain(
      "Sie stornieren 2 Tage und 12 Stunden vor Beginn der Buchung. Es gilt die Erstattungsstufe: bis 2 Tage vor Beginn."
    );
    expect(ApiBookingService.releaseBookingHook).not.toHaveBeenCalled();
  });

  it("tells a free booking that nothing is to pay, without amounts", async () => {
    const wrapper = await mountPage({ view: freeView() });
    const text = textOf(wrapper);

    expect(text).toContain("Es fallen für Sie keine Kosten an.");
    expect(text).not.toContain("€");
    expect(text).not.toContain("endgültige");
  });
});

describe("VerifyRejectBooking with nothing to confirm", () => {
  it("says on a 404 that the link no longer counts, without another try", async () => {
    const wrapper = await mountPage({
      error: lifecycleError(404, "booking_hook_not_found"),
    });

    expect(find(wrapper, "notice").text()).toContain("Link gilt nicht mehr");
    expect(wrapper.find("button").exists()).toBe(false);
  });

  it.each([
    ["without the id of the request", { id: "JQDK-AUYG" }],
    ["without a booking number", { hookId: HOOK_ID }],
  ])("asks the backend nothing %s", async (_, query) => {
    const wrapper = await mountPage({ query });

    expect(find(wrapper, "notice").text()).toContain("Link ungültig");
    expect(wrapper.find("button").exists()).toBe(false);
    expect(
      ApiBookingService.getHookCancellationRefundPreview
    ).not.toHaveBeenCalled();
  });

  it.each([
    ["ended", "Diese Buchung ist vorbei"],
    ["policy", "Diese Buchung kann nicht vom Buchenden storniert werden."],
    ["cancelled", "Diese Buchung wurde bereits storniert."],
    ["rejected", "Diese Buchungsanfrage wurde abgelehnt."],
    ["withdrawn", "Diese Buchung wurde widerrufen."],
    ["a reason to come", "Diese Buchung lässt sich nicht mehr stornieren."],
  ])("names the reason „%s“, with the booking", async (reason, text) => {
    const wrapper = await mountPage({ view: blockedView(reason) });

    expect(find(wrapper, "notice").text()).toContain(text);
    expect(find(wrapper, "booking").text()).toContain("JQDK-AUYG");
    expect(find(wrapper, "refund").exists()).toBe(false);
    expect(wrapper.find("button").exists()).toBe(false);
  });

  it("passes the tenant's hint on where the policy forbids it", async () => {
    const wrapper = await mountPage({
      view: blockedView("policy", "Bitte rufen Sie uns an: 0123 456789"),
    });

    expect(find(wrapper, "notice").text()).toContain(
      "Bitte rufen Sie uns an: 0123 456789"
    );
  });

  it("offers another try where the booking could not be loaded", async () => {
    const wrapper = await mountPage({ error: serverError() });

    expect(find(wrapper, "notice").text()).toContain("Buchung nicht geladen");
    expect(find(wrapper, "confirm").exists()).toBe(false);

    ApiBookingService.getHookCancellationRefundPreview.mockResolvedValue(
      viewWith()
    );
    await find(wrapper, "retry").trigger("click");
    await settle(wrapper);

    expect(find(wrapper, "notice").exists()).toBe(false);
    expect(find(wrapper, "confirm").exists()).toBe(true);
  });
});

describe("VerifyRejectBooking confirming", () => {
  const cancelled = { bookings: [{ ...BOOKING, outcome: "cancelled" }] };

  it("cancels on the click and announces the cancellation receipt", async () => {
    ApiBookingService.releaseBookingHook.mockResolvedValue(cancelled);
    const wrapper = await mountPage();

    await confirm(wrapper);

    expect(ApiBookingService.releaseBookingHook.mock.calls).toEqual([[LINK]]);
    expect(find(wrapper, "done").text()).toContain("Buchung storniert");
    expect(find(wrapper, "done").text()).toContain(
      "Den Stornobeleg erhalten Sie per E-Mail."
    );
    expect(find(wrapper, "booking").text()).toContain("JQDK-AUYG");
    expect(wrapper.find("button").exists()).toBe(false);
  });

  it("promises no receipt for a free booking", async () => {
    ApiBookingService.releaseBookingHook.mockResolvedValue(cancelled);
    const wrapper = await mountPage({ view: freeView() });

    await confirm(wrapper);

    expect(find(wrapper, "done").text()).toContain("per E-Mail");
    expect(find(wrapper, "done").text()).not.toContain("Stornobeleg");
  });

  it("sends one confirmation for two clicks", async () => {
    const answer = deferred();
    ApiBookingService.releaseBookingHook.mockReturnValue(answer.promise);
    const wrapper = await mountPage();

    await confirm(wrapper);
    await confirm(wrapper);

    expect(ApiBookingService.releaseBookingHook).toHaveBeenCalledTimes(1);
    expect(find(wrapper, "done").exists()).toBe(false);

    answer.resolve(cancelled);
    await settle(wrapper);

    expect(find(wrapper, "done").exists()).toBe(true);
  });

  it.each([
    [404, "booking_hook_not_found"],
    [409, "cancellation_request_changed"],
  ])("says on a %s %s that the link no longer counts", async (...refusal) => {
    ApiBookingService.releaseBookingHook.mockRejectedValue(
      lifecycleError(...refusal)
    );
    const wrapper = await mountPage();

    await confirm(wrapper);

    expect(find(wrapper, "notice").text()).toContain("Link gilt nicht mehr");
    expect(wrapper.find("button").exists()).toBe(false);
  });

  describe.each([
    [409, "booking_ended", "Diese Buchung ist vorbei"],
    [
      403,
      "booking_user_cancellation_disabled",
      "Diese Buchung kann nicht vom Buchenden storniert werden.",
    ],
    [409, "invalid_transition", "Diese Buchung lässt sich nicht mehr"],
  ])("refused with a %s %s", (status, code, text) => {
    /** The page after the click, `read` as the view read again. */
    async function refused(read) {
      ApiBookingService.releaseBookingHook.mockRejectedValueOnce(
        lifecycleError(status, code)
      );
      const wrapper = await mountPage();
      const view = ApiBookingService.getHookCancellationRefundPreview;
      if (read instanceof Error) view.mockRejectedValue(read);
      else view.mockResolvedValue(read);
      await confirm(wrapper);
      return wrapper;
    }

    it("names the reason the view has by now, without another try", async () => {
      const wrapper = await refused(blockedView("cancelled"));

      expect(wrapper.findAll('[data-test="cancellation-notice"]')).toHaveLength(
        1
      );
      expect(find(wrapper, "notice").text()).toContain(
        "Diese Buchung wurde bereits storniert."
      );
      expect(find(wrapper, "booking").text()).toContain("JQDK-AUYG");
      expect(find(wrapper, "refund").exists()).toBe(false);
      expect(wrapper.find("button").exists()).toBe(false);
    });

    it("offers the button again where the booking can still be cancelled", async () => {
      const wrapper = await refused(viewWith());

      expect(find(wrapper, "changed").text()).toContain(
        "Inzwischen hat sich etwas geändert"
      );
      expect(find(wrapper, "notice").exists()).toBe(false);

      ApiBookingService.releaseBookingHook.mockResolvedValue(cancelled);
      await confirm(wrapper);

      expect(find(wrapper, "done").exists()).toBe(true);
    });

    it("names the refusal where the view cannot be read again", async () => {
      const wrapper = await refused(serverError());

      expect(find(wrapper, "notice").text()).toContain(text);
      expect(find(wrapper, "booking").text()).toContain("JQDK-AUYG");
      expect(wrapper.find("button").exists()).toBe(false);
    });
  });

  it("says it failed where the answer names no cancelled booking", async () => {
    ApiBookingService.releaseBookingHook.mockResolvedValue({
      bookings: [{ ...BOOKING, outcome: "failed" }],
    });
    const wrapper = await mountPage();

    await confirm(wrapper);

    expect(find(wrapper, "done").exists()).toBe(false);
    expect(find(wrapper, "submit-error").exists()).toBe(true);
    expect(find(wrapper, "confirm").exists()).toBe(true);
  });

  it.each([
    ["a failure of the backend", serverError()],
    ["no answer", new Error("Network Error")],
  ])("can be tried again after %s", async (_, error) => {
    ApiBookingService.releaseBookingHook.mockRejectedValueOnce(error);
    ApiBookingService.releaseBookingHook.mockResolvedValue(cancelled);
    const wrapper = await mountPage();

    await confirm(wrapper);

    expect(find(wrapper, "submit-error").text()).toContain(
      "Die Stornierung konnte nicht bestätigt werden."
    );

    await confirm(wrapper);

    expect(find(wrapper, "submit-error").exists()).toBe(false);
    expect(find(wrapper, "done").exists()).toBe(true);
  });
});

const IDS = ["JQDK-AUYG", "KTPM-HJJP", "MUMQ-GXRB", "PPKA-FAUS"];

const seriesDate = (index) => ({
  ...BOOKING,
  id: IDS[index],
  timeBegin: new Date(2026, 5, 7 + 7 * index, 11, 0).getTime(),
  timeEnd: new Date(2026, 5, 7 + 7 * index, 15, 0).getTime(),
});

/**
 * The preview of a series' request as the contract has it: a date per entry
 * of `reasons`, `null` where confirming cancels it. Each costs 40 € and
 * refunds 25 %.
 */
function seriesView(reasons, overrides = {}) {
  const left = reasons.filter((reason) => reason === null).length;
  return {
    ...Object.fromEntries(Object.keys(REFUND).map((key) => [key, null])),
    originalAmountEur: left ? left * 40 : null,
    refundAmountEur: left ? left * 10 : null,
    cancellationFeeEur: left ? left * 30 : null,
    unpaidRefundPreview: null,
    bookingId: IDS[0],
    tenantName: "Stadt Musterhausen",
    paid: true,
    cancellable: left > 0,
    bookings: reasons.map((blockedReason, index) => ({
      ...seriesDate(index),
      status: blockedReason === "cancelled" ? "cancelled" : "confirmed",
      paid: blockedReason !== "cancelled",
      cancellable: blockedReason === null,
      blockedReason,
      refundPreview: blockedReason === null ? REFUND : null,
    })),
    ...overrides,
  };
}

/** The answer of the confirmation: an outcome per date, or why it is left out. */
const outcomes = (...entries) => ({
  bookings: entries.map((entry, index) => ({
    ...seriesDate(index),
    ...(["cancelled", "failed"].includes(entry)
      ? { outcome: entry, blockedReason: null }
      : { outcome: "left_out", blockedReason: entry.leftOut }),
  })),
});

/** The dates under the headings of the page: `{ heading: [text, …] }`. */
function groupsOf(wrapper) {
  return Object.fromEntries(
    wrapper
      .findAll('[data-test="cancellation-dates"]')
      .wrappers.map((group) => [
        group.find("h2").text(),
        group
          .findAll('[data-test="cancellation-date"]')
          .wrappers.map((date) => textOf(date)),
      ])
  );
}
const idsIn = (dates = []) =>
  IDS.filter((id) => dates.some((date) => date.includes(id)));

describe("VerifyRejectBooking with the request of a series", () => {
  it("shows every date with its period and the sum over all", async () => {
    const wrapper = await mountPage({ view: seriesView([null, null, null]) });
    const groups = groupsOf(wrapper);

    expect(Object.keys(groups)).toEqual(["Diese Termine werden storniert (3)"]);
    expect(groups["Diese Termine werden storniert (3)"][1]).toContain(
      "14.06.26, 11:00 – 15:00"
    );
    expect(wrapper.text()).toContain("Stadt Musterhausen");
    const text = textOf(wrapper);
    expect(text).toContain("Bereits bezahlt: 120,00 €");
    expect(text).toContain("Sie bekommen voraussichtlich 30,00 € zurück.");
    expect(text).not.toContain("vor Beginn der Buchung");
    expect(text).not.toContain("keinen festen Zeitraum");
    expect(find(wrapper, "confirm").exists()).toBe(true);
  });

  it.each([
    ["cancelled", "Bereits storniert."],
    ["rejected", "Die Buchungsanfrage wurde abgelehnt."],
    ["withdrawn", "Widerrufen."],
    ["ended", "Der Termin ist vorbei."],
    ["policy", "Dieser Termin kann nicht vom Buchenden storniert werden."],
    ["replaced", "Für diesen Termin gibt es eine neuere Stornoanfrage."],
    ["dropped", "Für diesen Termin gilt die Stornoanfrage nicht mehr."],
    ["a reason to come", "Dieser Termin lässt sich nicht mehr stornieren."],
  ])(
    "names a date left out as „%s“ apart from the others",
    async (reason, text) => {
      const wrapper = await mountPage({
        view: seriesView([null, reason, null]),
      });
      const groups = groupsOf(wrapper);

      expect(idsIn(groups["Diese Termine werden storniert (2)"])).toEqual([
        IDS[0],
        IDS[2],
      ]);
      const leftOut = groups["Diese Termine werden nicht storniert (1)"];
      expect(idsIn(leftOut)).toEqual([IDS[1]]);
      expect(leftOut[0]).toContain(text);
      expect(textOf(wrapper)).toContain("Bereits bezahlt: 80,00 €");
      expect(find(wrapper, "confirm").exists()).toBe(true);
    }
  );

  it("passes the tenant's hint on at a date its policy leaves out", async () => {
    const view = seriesView([null, "policy"]);
    view.bookings[1].contactHint = "Bitte rufen Sie uns an: 0123 456789";
    const wrapper = await mountPage({ view });

    expect(
      groupsOf(wrapper)["Diese Termine werden nicht storniert (1)"][0]
    ).toContain("Bitte rufen Sie uns an: 0123 456789");
  });

  it("says where no date is left and offers no button", async () => {
    const wrapper = await mountPage({ view: seriesView(["ended", "policy"]) });

    expect(find(wrapper, "notice").text()).toContain(
      "Kein Termin mehr zu stornieren"
    );
    expect(
      idsIn(groupsOf(wrapper)["Diese Termine werden nicht storniert (2)"])
    ).toEqual([IDS[0], IDS[1]]);
    expect(find(wrapper, "refund").exists()).toBe(false);
    expect(wrapper.find("button").exists()).toBe(false);
  });

  it("names what comes back for the paid dates and what the others still owe", async () => {
    const view = seriesView([null, null, null], {
      originalAmountEur: 80,
      refundAmountEur: 20,
      cancellationFeeEur: 60,
      unpaidRefundPreview: {
        originalAmountEur: 40,
        refundAmountEur: 10,
        cancellationFeeEur: 30,
      },
    });
    const wrapper = await mountPage({ view });
    const text = textOf(wrapper);

    expect(text).toContain("Bezahlte Termine");
    expect(text).toContain("Sie bekommen voraussichtlich 20,00 € zurück.");
    expect(text).toContain("Noch nicht bezahlte Termine");
    expect(text).toContain(
      "Ein Betrag von voraussichtlich 30,00 € bleibt noch zu zahlen."
    );
  });

  it("names no such halves where all dates are paid", async () => {
    const wrapper = await mountPage({ view: seriesView([null, null]) });

    expect(wrapper.text()).not.toContain("Bezahlte Termine");
  });
});

describe("VerifyRejectBooking confirming the request of a series", () => {
  it("says which dates are cancelled and which were left out", async () => {
    ApiBookingService.releaseBookingHook.mockResolvedValue(
      outcomes("cancelled", "cancelled", { leftOut: "ended" })
    );
    const wrapper = await mountPage({ view: seriesView([null, null, null]) });

    await confirm(wrapper);

    expect(find(wrapper, "done").text()).toContain("Termine storniert");
    expect(find(wrapper, "done").text()).toContain("Stornobeleg");
    const groups = groupsOf(wrapper);
    expect(idsIn(groups["Storniert (2)"])).toEqual([IDS[0], IDS[1]]);
    expect(idsIn(groups["Nicht storniert (1)"])).toEqual([IDS[2]]);
    expect(groups["Nicht storniert (1)"][0]).toContain(
      "Der Termin ist vorbei."
    );
    expect(wrapper.find("button").exists()).toBe(false);
    expect(
      ApiBookingService.getHookCancellationRefundPreview
    ).toHaveBeenCalledTimes(1);
  });

  it("sets a date cancelled before the click apart, without a reason", async () => {
    ApiBookingService.releaseBookingHook.mockResolvedValue(
      outcomes("cancelled", { leftOut: "cancelled" })
    );
    const wrapper = await mountPage({ view: seriesView([null, null]) });

    await confirm(wrapper);

    const groups = groupsOf(wrapper);
    expect(Object.keys(groups)).toEqual([
      "Storniert (1)",
      "Bereits storniert (1)",
    ]);
    expect(idsIn(groups["Bereits storniert (1)"])).toEqual([IDS[1]]);
    expect(groups["Bereits storniert (1)"][0]).not.toContain("storniert");
  });

  // The button goes or moves down under a long list.
  it.each([
    ["all", ["cancelled", "cancelled"], seriesView([null, null]), "done"],
    [
      "a part",
      ["cancelled", "failed"],
      seriesView(["cancelled", null]),
      "partial",
    ],
  ])("leads on to what became of %s", async (_, entries, view, name) => {
    ApiBookingService.releaseBookingHook.mockResolvedValue(
      outcomes(...entries)
    );
    const wrapper = await mountPage({ view: seriesView([null, null]) });
    ApiBookingService.getHookCancellationRefundPreview.mockResolvedValue(view);

    await confirm(wrapper);

    expect(document.activeElement.contains(find(wrapper, name).element)).toBe(
      true
    );
    expect(document.activeElement).not.toBe(document.body);
  });

  // A request without approval is cancelled without a document.
  it("promises no receipt for dates only requested", async () => {
    const view = seriesView([null, null], { paid: false });
    view.bookings.forEach((booking) => {
      booking.status = "requested";
      booking.paid = false;
    });
    ApiBookingService.releaseBookingHook.mockResolvedValue(
      outcomes("cancelled", "cancelled")
    );
    const wrapper = await mountPage({ view });

    await confirm(wrapper);

    expect(find(wrapper, "done").text()).toContain("per E-Mail");
    expect(find(wrapper, "done").text()).not.toContain("Stornobeleg");
  });

  // Alone in its state it is cancelled like a single booking, with a document.
  it.each([
    ["with a price", REFUND, true],
    ["without one", { ...REFUND, originalAmountEur: 0 }, false],
  ])(
    "announces a receipt for a lone date requested %s",
    async (_, refundPreview, expected) => {
      const view = seriesView([null, "ended"], { paid: false });
      Object.assign(view.bookings[0], {
        status: "requested",
        paid: false,
        refundPreview,
      });
      ApiBookingService.releaseBookingHook.mockResolvedValue(
        outcomes("cancelled", { leftOut: "ended" })
      );
      const wrapper = await mountPage({ view });

      await confirm(wrapper);

      expect(find(wrapper, "done").text().includes("Stornobeleg")).toBe(
        expected
      );
    }
  );

  describe("where a part failed", () => {
    async function partlyFailed(previewAfter) {
      ApiBookingService.releaseBookingHook.mockResolvedValueOnce(
        outcomes("cancelled", "failed", "failed")
      );
      const wrapper = await mountPage({ view: seriesView([null, null, null]) });
      if (previewAfter instanceof Error) {
        ApiBookingService.getHookCancellationRefundPreview.mockRejectedValue(
          previewAfter
        );
      } else {
        ApiBookingService.getHookCancellationRefundPreview.mockResolvedValue(
          previewAfter
        );
      }
      await confirm(wrapper);
      return wrapper;
    }

    it("says which, with the refund of those left, and confirms them again", async () => {
      const wrapper = await partlyFailed(seriesView(["cancelled", null, null]));

      expect(find(wrapper, "done").exists()).toBe(false);
      expect(find(wrapper, "partial").text()).toContain(
        "Nicht alle Termine sind storniert"
      );
      let groups = groupsOf(wrapper);
      expect(idsIn(groups["Storniert (1)"])).toEqual([IDS[0]]);
      expect(idsIn(groups["Noch nicht storniert (2)"])).toEqual([
        IDS[1],
        IDS[2],
      ]);
      expect(textOf(wrapper)).toContain("Bereits bezahlt: 80,00 €");

      ApiBookingService.releaseBookingHook.mockResolvedValueOnce(
        outcomes({ leftOut: "cancelled" }, "cancelled", "cancelled")
      );
      await confirm(wrapper);

      expect(ApiBookingService.releaseBookingHook.mock.calls).toEqual([
        [LINK],
        [LINK],
      ]);
      expect(find(wrapper, "partial").exists()).toBe(false);
      expect(find(wrapper, "done").exists()).toBe(true);
      groups = groupsOf(wrapper);
      expect(Object.keys(groups)).toEqual([
        "Storniert (2)",
        "Bereits storniert (1)",
      ]);
      expect(idsIn(groups["Bereits storniert (1)"])).toEqual([IDS[0]]);
      expect(wrapper.find("button").exists()).toBe(false);
    });

    it("names the reason where the rest can no longer be cancelled", async () => {
      const wrapper = await partlyFailed(
        seriesView(["cancelled", "ended", "replaced"])
      );

      expect(idsIn(groupsOf(wrapper)["Storniert (1)"])).toEqual([IDS[0]]);
      expect(idsIn(groupsOf(wrapper)["Nicht storniert (2)"])).toEqual([
        IDS[1],
        IDS[2],
      ]);
      expect(find(wrapper, "confirm").exists()).toBe(false);
    });

    // A second click at the same moment has done the rest.
    it("takes the rest for unconfirmed, not for cancelled, where the request is gone", async () => {
      const wrapper = await partlyFailed(
        lifecycleError(404, "booking_hook_not_found")
      );

      expect(find(wrapper, "done").exists()).toBe(true);
      expect(Object.keys(groupsOf(wrapper))).toEqual([
        "Storniert (1)",
        "Nicht bestätigt (2)",
      ]);
      expect(textOf(wrapper)).toContain(
        "Ob dieser Termin storniert ist, steht nicht fest."
      );
      expect(wrapper.find("button").exists()).toBe(false);
    });

    it("offers no confirmation at an old amount where the new one is not read", async () => {
      const wrapper = await partlyFailed(serverError());

      expect(idsIn(groupsOf(wrapper)["Storniert (1)"])).toEqual([IDS[0]]);
      expect(find(wrapper, "refund").exists()).toBe(false);
      expect(find(wrapper, "confirm").exists()).toBe(false);

      ApiBookingService.getHookCancellationRefundPreview.mockResolvedValue(
        seriesView(["cancelled", null, null])
      );
      await find(wrapper, "retry").trigger("click");
      await settle(wrapper);

      expect(textOf(wrapper)).toContain("Bereits bezahlt: 80,00 €");
      expect(find(wrapper, "confirm").exists()).toBe(true);
    });
  });

  describe("refused", () => {
    async function refusedWith(code, previewAfter) {
      const wrapper = await mountPage({ view: seriesView([null, null, null]) });
      ApiBookingService.releaseBookingHook.mockRejectedValue(
        lifecycleError(409, code)
      );
      if (previewAfter instanceof Error) {
        ApiBookingService.getHookCancellationRefundPreview.mockRejectedValue(
          previewAfter
        );
      } else {
        ApiBookingService.getHookCancellationRefundPreview.mockResolvedValue(
          previewAfter
        );
      }
      await confirm(wrapper);
      return wrapper;
    }

    it("says on a no_date_cancellable that none is left, without another try", async () => {
      const wrapper = await refusedWith(
        "no_date_cancellable",
        seriesView(["ended", "ended", "policy"])
      );

      expect(find(wrapper, "notice").text()).toContain(
        "Kein Termin mehr zu stornieren"
      );
      expect(find(wrapper, "submit-error").exists()).toBe(false);
      expect(wrapper.find("button").exists()).toBe(false);
    });

    // Unlike for a single booking the link may still count for the others.
    it.each(["cancellation_request_changed", "invalid_transition"])(
      "reads the dates again on a %s and lets the rest be confirmed",
      async (code) => {
        const wrapper = await refusedWith(
          code,
          seriesView([null, "replaced", null])
        );

        expect(find(wrapper, "changed").text()).toContain(
          "Inzwischen hat sich etwas geändert"
        );
        expect(
          idsIn(groupsOf(wrapper)["Diese Termine werden storniert (2)"])
        ).toEqual([IDS[0], IDS[2]]);
        expect(textOf(wrapper)).toContain("Bereits bezahlt: 80,00 €");
        expect(find(wrapper, "confirm").exists()).toBe(true);
      }
    );

    it("says that the link no longer counts where the request is gone", async () => {
      const wrapper = await refusedWith(
        "invalid_transition",
        lifecycleError(404, "booking_hook_not_found")
      );

      expect(find(wrapper, "notice").text()).toContain("Link gilt nicht mehr");
      expect(wrapper.find("button").exists()).toBe(false);
    });

    // All other dates of the series were deleted meanwhile.
    it("names the reason of a last date on a no_date_cancellable", async () => {
      const wrapper = await mountPage();
      ApiBookingService.releaseBookingHook.mockRejectedValue(
        lifecycleError(409, "no_date_cancellable")
      );
      ApiBookingService.getHookCancellationRefundPreview.mockResolvedValue(
        blockedView("ended")
      );

      await confirm(wrapper);

      expect(find(wrapper, "notice").text()).toContain(
        "Diese Buchung ist vorbei"
      );
      expect(wrapper.find("button").exists()).toBe(false);
    });
  });
});

describe("VerifyRejectBooking keeping the id of the request", () => {
  it("sends no referrer and stays out of search engines while it is open", async () => {
    const wrapper = await mountPage();

    expect(metaOf("referrer")).toBe("no-referrer");
    expect(metaOf("robots")).toBe("noindex, nofollow");

    wrapper.destroy();

    expect(metaOf("referrer")).toBeUndefined();
    expect(metaOf("robots")).toBeUndefined();
  });

  it("names it nowhere on the page", async () => {
    const wrapper = await mountPage();

    expect(wrapper.html()).not.toContain(HOOK_ID);
    expect(wrapper.find("a").exists()).toBe(false);
  });
});
