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

function blockedView(blockedReason) {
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
    expect(card).toContain("21.06.26, 11:00 – 21.06.26, 15:00");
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

  it.each([
    [409, "booking_ended", "Diese Buchung ist vorbei"],
    [
      403,
      "booking_user_cancellation_disabled",
      "Diese Buchung kann nicht vom Buchenden storniert werden.",
    ],
    [409, "invalid_transition", "Diese Buchung lässt sich nicht mehr"],
  ])("names a %s %s, without another try", async (status, code, text) => {
    ApiBookingService.releaseBookingHook.mockRejectedValue(
      lifecycleError(status, code)
    );
    const wrapper = await mountPage();

    await confirm(wrapper);

    expect(find(wrapper, "notice").text()).toContain(text);
    expect(find(wrapper, "booking").text()).toContain("JQDK-AUYG");
    expect(find(wrapper, "refund").exists()).toBe(false);
    expect(wrapper.find("button").exists()).toBe(false);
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
