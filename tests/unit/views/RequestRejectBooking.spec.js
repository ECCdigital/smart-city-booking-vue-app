import { beforeEach, describe, expect, it, vi } from "vitest";
import { mountComponent } from "@tests/unit/support/mount";
import { flushPromises } from "@tests/unit/support/api";

// Only the routes of the signed link are there: a call of the public status
// route or of one of the routes gone would throw.
vi.mock("@/services/api/ApiBookingService", () => ({
  default: {
    getCancellationRequestView: vi.fn(),
    requestRejectBooking: vi.fn(),
    requestCancellationLink: vi.fn(),
  },
}));

import RequestRejectBooking from "@/views/RequestRejectBooking.vue";
import ApiBookingService from "@/services/api/ApiBookingService";

const TOKEN = "eyJ0Ijoic3RhZHRoYWxsZSJ9.c2ln";
const LINK = {
  tenantId: "stadthalle",
  bookingId: "JQDK-AUYG",
  token: TOKEN,
};

const BOOKING = {
  id: "JQDK-AUYG",
  tenantId: "stadthalle",
  title: "Großer Saal",
  bookableTitles: ["Großer Saal"],
  timeBegin: new Date(2026, 5, 21, 11, 0).getTime(),
  timeEnd: new Date(2026, 5, 21, 15, 0).getTime(),
};

const PAID_PREVIEW = {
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

/** The view as `notes/api-contract.md` has it: cancellable and paid. */
function viewWith(overrides = {}) {
  return {
    booking: BOOKING,
    tenantName: "Stadt Musterhausen",
    paid: true,
    cancellable: true,
    blockedReason: null,
    contactHint: null,
    refundPreview: PAID_PREVIEW,
    openRequest: false,
    ...overrides,
  };
}

const unpaidView = (preview = {}) =>
  viewWith({ paid: false, refundPreview: { ...PAID_PREVIEW, ...preview } });

const freeView = () =>
  viewWith({
    paid: false,
    refundPreview: {
      ...PAID_PREVIEW,
      originalAmountEur: 0,
      refundAmountEur: 0,
      cancellationFeeEur: 0,
    },
  });

const blockedView = (blockedReason, contactHint = null) =>
  viewWith({
    paid: false,
    cancellable: false,
    blockedReason,
    contactHint,
    refundPreview: null,
  });

/** The error body of the link's routes: `{ code, message }`. */
function refusal(status, code) {
  const error = new Error(`Request failed with status code ${status}`);
  error.response = { status, data: code ? { code, message: code } : "oops" };
  return error;
}

async function settle(wrapper) {
  await flushPromises();
  await wrapper.vm.$nextTick();
}

async function mountPage({
  view = viewWith(),
  error,
  query = { id: "JQDK-AUYG", token: TOKEN },
} = {}) {
  if (error) {
    ApiBookingService.getCancellationRequestView.mockRejectedValue(error);
  } else {
    ApiBookingService.getCancellationRequestView.mockResolvedValue(view);
  }
  const wrapper = mountComponent(RequestRejectBooking, {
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

beforeEach(() => {
  vi.clearAllMocks();
});

describe("RequestRejectBooking with a valid link", () => {
  it("shows booking and refund without asking for a name", async () => {
    const wrapper = await mountPage();
    const card = find(wrapper, "booking").text();

    expect(ApiBookingService.getCancellationRequestView).toHaveBeenCalledWith(
      LINK
    );
    expect(card).toContain("Buchung #JQDK-AUYG");
    expect(card).toContain("Großer Saal");
    expect(card).toContain("21.06.26, 11:00 – 21.06.26, 15:00");
    expect(card).toContain("Stadt Musterhausen");
    expect(textOf(wrapper)).toContain(
      "Sie bekommen voraussichtlich 10,00 € zurück."
    );
    expect(textOf(wrapper)).toContain(
      "Sie stornieren 2 Tage und 12 Stunden vor Beginn der Buchung. Es gilt die Erstattungsstufe: bis 2 Tage vor Beginn."
    );
    expect(wrapper.find("form").exists()).toBe(true);
    expect(wrapper.find("input[type='text']").exists()).toBe(false);
    expect(wrapper.text()).not.toContain("Ihr Name");
  });

  it.each([
    [
      "the hours below one day",
      { hoursBeforeStart: 13, appliedTierHours: null },
      "Sie stornieren 13 Stunden vor Beginn der Buchung.",
    ],
    [
      "a booking without a time span",
      { hoursBeforeStart: null, appliedTierHours: null },
      "Die Buchung hat keinen festen Zeitraum. Die Erstattung beträgt 25 %.",
    ],
    [
      "a booking that has begun",
      { hoursBeforeStart: -2, appliedTierHours: 0 },
      "Die Buchung hat bereits begonnen. Es gilt die Erstattungsstufe: nach Beginn.",
    ],
  ])("words the refund for %s", async (_, preview, text) => {
    const wrapper = await mountPage({
      view: viewWith({ refundPreview: { ...PAID_PREVIEW, ...preview } }),
    });

    expect(textOf(wrapper)).toContain(text);
  });

  it("tells a free booking that nothing is to pay, without amounts", async () => {
    const wrapper = await mountPage({ view: freeView() });
    const text = textOf(wrapper);

    expect(text).toContain("Es fallen für Sie keine Kosten an.");
    expect(text).not.toContain("€");
    expect(text).not.toContain("endgültige");
  });

  it("leaves the period out for a booking without times", async () => {
    const wrapper = await mountPage({
      view: viewWith({
        booking: { ...BOOKING, timeBegin: null, timeEnd: null },
      }),
    });

    expect(find(wrapper, "booking").text()).not.toContain("–");
  });

  it("says that an open request is replaced by a new one", async () => {
    const wrapper = await mountPage({ view: viewWith({ openRequest: true }) });

    expect(find(wrapper, "open-request").text()).toContain(
      "Stornoanfrage offen"
    );
    expect(find(wrapper, "open-request").text()).toContain("ersetzt");
    expect(wrapper.find("form").exists()).toBe(true);
  });

  it("says nothing of an open request where there is none", async () => {
    const wrapper = await mountPage();

    expect(find(wrapper, "open-request").exists()).toBe(false);
  });
});

describe("RequestRejectBooking without a link that counts", () => {
  it.each([
    ["without a token", { id: "JQDK-AUYG" }],
    ["without a booking number", { token: TOKEN }],
  ])("says so %s and asks the backend nothing", async (_, query) => {
    const wrapper = await mountPage({ query });

    expect(find(wrapper, "notice").text()).toContain("Link ungültig");
    expect(wrapper.find("form").exists()).toBe(false);
    expect(ApiBookingService.getCancellationRequestView).not.toHaveBeenCalled();
  });

  it("says so on a 404 of the view", async () => {
    const wrapper = await mountPage({
      error: refusal(404, "booking_not_found"),
    });

    expect(find(wrapper, "notice").text()).toContain("Link ungültig");
    expect(wrapper.find("form").exists()).toBe(false);
  });

  it("offers another try where the view could not be read", async () => {
    const wrapper = await mountPage({ error: refusal(500) });

    expect(find(wrapper, "notice").text()).toContain("Buchung nicht geladen");
    expect(wrapper.find("form").exists()).toBe(false);

    ApiBookingService.getCancellationRequestView.mockResolvedValue(viewWith());
    await find(wrapper, "retry").trigger("click");
    await settle(wrapper);

    expect(wrapper.find("form").exists()).toBe(true);
  });
});

// The answer is the same for every booking number, so is what the page says.
describe("RequestRejectBooking asking for a new link", () => {
  const SENT = "Wenn sich die Buchung online stornieren lässt, ";
  const requestLink = async (wrapper) => {
    await find(wrapper, "new-link").trigger("click");
    await settle(wrapper);
  };

  it.each([
    ["without a token", { query: { id: "JQDK-AUYG" } }],
    [
      "with a token that does not count",
      { error: refusal(404, "booking_not_found") },
    ],
  ])("sends one to the booking %s", async (_, options) => {
    const wrapper = await mountPage(options);
    ApiBookingService.requestCancellationLink.mockResolvedValue({});

    expect(find(wrapper, "new-link").text()).toBe("Neuen Link anfordern");
    await requestLink(wrapper);

    expect(ApiBookingService.requestCancellationLink.mock.calls).toEqual([
      [{ tenantId: "stadthalle", bookingId: "JQDK-AUYG" }],
    ]);
    expect(find(wrapper, "notice").text()).toContain(SENT);
    expect(find(wrapper, "new-link").exists()).toBe(false);
  });

  it("offers none without a booking number", async () => {
    const wrapper = await mountPage({ query: { token: TOKEN } });

    expect(find(wrapper, "notice").text()).toContain("Link ungültig");
    expect(find(wrapper, "new-link").exists()).toBe(false);
  });

  it.each([
    [
      "names the wait",
      { "retry-after": "1500" },
      "Ein neuer Versuch ist in 25 Min. möglich.",
    ],
    ["says later", {}, "Bitte versuchen Sie es später erneut."],
  ])("%s on a 429 and keeps the button", async (_, headers, message) => {
    const wrapper = await mountPage({ query: { id: "JQDK-AUYG" } });
    const error = refusal(429, "too_many_requests");
    error.response.headers = headers;
    ApiBookingService.requestCancellationLink.mockRejectedValue(error);

    await requestLink(wrapper);

    expect(find(wrapper, "new-link-error").text()).toContain(message);
    expect(find(wrapper, "new-link").exists()).toBe(true);
    expect(wrapper.text()).not.toContain(SENT);
  });

  it("says so where the request does not get through", async () => {
    const wrapper = await mountPage({ query: { id: "JQDK-AUYG" } });
    ApiBookingService.requestCancellationLink.mockRejectedValue(refusal(500));

    await requestLink(wrapper);

    expect(find(wrapper, "new-link-error").text()).toContain(
      "Der Link konnte nicht angefordert werden."
    );

    ApiBookingService.requestCancellationLink.mockResolvedValue({});
    await requestLink(wrapper);

    expect(find(wrapper, "notice").text()).toContain(SENT);
  });
});

describe("RequestRejectBooking for a booking that cannot be cancelled", () => {
  it.each([
    ["cancelled", "Diese Buchung wurde bereits storniert."],
    ["rejected", "Diese Buchungsanfrage wurde abgelehnt."],
    ["withdrawn", "Diese Buchung wurde widerrufen."],
    ["ended", "Diese Buchung ist vorbei"],
    ["policy", "Diese Buchung kann nicht vom Buchenden storniert werden."],
  ])("names the reason %s, with the booking", async (reason, text) => {
    const wrapper = await mountPage({ view: blockedView(reason) });

    expect(find(wrapper, "notice").text()).toContain(text);
    expect(find(wrapper, "booking").text()).toContain("JQDK-AUYG");
    expect(wrapper.find("form").exists()).toBe(false);
  });

  it("passes the tenant's hint on where the policy forbids it", async () => {
    const wrapper = await mountPage({
      view: blockedView("policy", "Bitte rufen Sie uns an: 0123 456789"),
    });

    expect(find(wrapper, "notice").text()).toContain(
      "Bitte rufen Sie uns an: 0123 456789"
    );
  });
});

async function choose(wrapper, mode) {
  await wrapper.find(`input[type="radio"][value="${mode}"]`).setChecked();
  await wrapper.vm.$nextTick();
}

async function fill(wrapper, name, value) {
  const input = find(wrapper, name);
  await input.trigger("focus");
  await input.setValue(value);
  await input.trigger("blur");
  await settle(wrapper);
}

async function submit(wrapper) {
  await wrapper.find("form").trigger("submit");
  await settle(wrapper);
}

describe("RequestRejectBooking sending the request", () => {
  beforeEach(() => {
    ApiBookingService.requestRejectBooking.mockResolvedValue({
      status: 201,
      data: "Created",
    });
  });

  it("sends reason and token and announces the second mail", async () => {
    const wrapper = await mountPage();

    await fill(wrapper, "reason", "  Krank ");
    await submit(wrapper);

    // „Klärung per E-Mail“ is the choice made beforehand.
    expect(ApiBookingService.requestRejectBooking.mock.calls).toEqual([
      [LINK, { reason: "Krank", bankDetails: undefined }],
    ]);
    expect(find(wrapper, "sent").text()).toContain("noch nicht storniert");
    expect(find(wrapper, "sent").text()).toContain("E-Mail");
    expect(wrapper.find("form").exists()).toBe(false);
  });

  it.each(["", "   "])("sends nothing with the reason „%s“", async (reason) => {
    const wrapper = await mountPage();

    await fill(wrapper, "reason", reason);
    await submit(wrapper);

    expect(wrapper.text()).toContain("Bitte geben Sie einen Grund an.");
    expect(ApiBookingService.requestRejectBooking).not.toHaveBeenCalled();
  });

  it("sends the bank details of a paid booking, IBAN and BIC compact", async () => {
    const wrapper = await mountPage();

    await fill(wrapper, "reason", "Krank");
    await choose(wrapper, "form");
    await fill(wrapper, "account-holder", "Erika Musterfrau ");
    await fill(wrapper, "iban", "de89370400440532013000");
    await fill(wrapper, "bic", "cobadeffxxx");
    await fill(wrapper, "bank-name", "Musterbank");
    expect(find(wrapper, "iban").element.value).toBe(
      "DE89 3704 0044 0532 0130 00"
    );
    await submit(wrapper);

    expect(ApiBookingService.requestRejectBooking).toHaveBeenCalledWith(LINK, {
      reason: "Krank",
      bankDetails: {
        accountHolder: "Erika Musterfrau",
        iban: "DE89370400440532013000",
        bic: "COBADEFFXXX",
        bankName: "Musterbank",
      },
    });
  });

  it("drops bank details entered before choosing „Klärung per E-Mail“", async () => {
    const wrapper = await mountPage();

    await fill(wrapper, "reason", "Krank");
    await choose(wrapper, "form");
    await fill(wrapper, "iban", "DE00");
    await choose(wrapper, "email");
    await submit(wrapper);

    expect(ApiBookingService.requestRejectBooking).toHaveBeenCalledWith(LINK, {
      reason: "Krank",
      bankDetails: undefined,
    });
  });

  it.each([
    ["iban", "DE88 3704 0044 0532 0130 00", "Diese IBAN ist ungültig."],
    ["bic", "COBA", "Dieser BIC ist ungültig."],
  ])(
    "names a wrong %s while the form is filled in, and sends nothing",
    async (name, value, message) => {
      const wrapper = await mountPage();

      await fill(wrapper, "reason", "Krank");
      await choose(wrapper, "form");
      await fill(wrapper, name, value);

      expect(wrapper.text()).toContain(message);

      await submit(wrapper);

      expect(ApiBookingService.requestRejectBooking).not.toHaveBeenCalled();
    }
  );

  it.each([
    ["an unpaid", unpaidView()],
    ["a free", freeView()],
  ])("does not ask %s booking for bank details", async (_, view) => {
    const wrapper = await mountPage({ view });

    expect(wrapper.text()).not.toContain("Bankverbindung");
    expect(wrapper.find("input[type='radio']").exists()).toBe(false);

    await fill(wrapper, "reason", "Krank");
    await submit(wrapper);

    expect(ApiBookingService.requestRejectBooking).toHaveBeenCalledWith(LINK, {
      reason: "Krank",
      bankDetails: undefined,
    });
  });
});

describe("RequestRejectBooking refused by the backend", () => {
  async function refusedWith(error, viewAfter) {
    const wrapper = await mountPage();
    ApiBookingService.requestRejectBooking.mockRejectedValue(error);
    if (viewAfter instanceof Error) {
      ApiBookingService.getCancellationRequestView.mockRejectedValue(viewAfter);
    } else if (viewAfter) {
      ApiBookingService.getCancellationRequestView.mockResolvedValue(viewAfter);
    }
    await fill(wrapper, "reason", "Krank");
    await submit(wrapper);
    return wrapper;
  }

  it.each([
    [400, "reason_required", "Bitte geben Sie einen Grund an."],
    [400, "iban_invalid", "Diese IBAN ist ungültig."],
    [400, "bic_invalid", "Dieser BIC ist ungültig."],
    [500, null, "Die Stornoanfrage konnte nicht gesendet werden."],
  ])("names a %s %s and keeps the form", async (status, code, message) => {
    const wrapper = await refusedWith(refusal(status, code));

    expect(find(wrapper, "submit-error").text()).toContain(message);
    expect(find(wrapper, "reason").element.value).toBe("Krank");
    expect(ApiBookingService.getCancellationRequestView).toHaveBeenCalledTimes(
      1
    );
  });

  it("says on a 404 that the link does not count", async () => {
    const wrapper = await refusedWith(refusal(404, "booking_not_found"));

    expect(find(wrapper, "notice").text()).toContain("Link ungültig");
    expect(wrapper.find("form").exists()).toBe(false);
  });

  it.each([
    [
      403,
      "booking_user_cancellation_disabled",
      blockedView("policy", "Bitte rufen Sie uns an."),
      "Bitte rufen Sie uns an.",
    ],
    [409, "booking_ended", blockedView("ended"), "Diese Buchung ist vorbei"],
    [
      409,
      "invalid_transition",
      blockedView("cancelled"),
      "Diese Buchung wurde bereits storniert.",
    ],
  ])(
    "reads the view again on a %s %s and shows its reason",
    async (status, code, view, message) => {
      const wrapper = await refusedWith(refusal(status, code), view);

      expect(find(wrapper, "notice").text()).toContain(message);
      expect(wrapper.find("form").exists()).toBe(false);
    }
  );

  it.each([
    [
      403,
      "booking_user_cancellation_disabled",
      "Diese Buchung kann nicht vom Buchenden storniert werden.",
    ],
    [409, "booking_ended", "Diese Buchung ist vorbei"],
    [
      409,
      "invalid_transition",
      "Die Buchung ist inzwischen in einem anderen Zustand.",
    ],
  ])(
    "names the %s %s itself where the view cannot be read again",
    async (status, code, message) => {
      const wrapper = await refusedWith(refusal(status, code), refusal(500));

      expect(find(wrapper, "submit-error").text()).toContain(message);
    }
  );
});

const seriesDate = (day) => ({
  title: "Großer Saal",
  bookableTitles: ["Großer Saal"],
  timeBegin: new Date(2026, 5, day, 11, 0).getTime(),
  timeEnd: new Date(2026, 5, day, 15, 0).getTime(),
});

/** The field `series` as the contract has it: three paid dates left. */
function seriesWith(overrides = {}) {
  return {
    offered: true,
    // In the order of the series, which is not that of time.
    bookings: [21, 28, 7].map(seriesDate),
    paid: true,
    refundPreview: {
      originalAmountEur: 120,
      refundAmountEur: 30,
      cancellationFeeEur: 90,
    },
    openRequest: false,
    ...overrides,
  };
}

const NOT_OFFERED = {
  offered: false,
  bookings: [],
  paid: false,
  refundPreview: null,
  openRequest: false,
};

const scopeInput = (wrapper, scope) =>
  wrapper.find(`[data-test="cancellation-scope"] input[value="${scope}"]`);
const datesOf = (wrapper) =>
  wrapper
    .findAll('[data-test="cancellation-date"]')
    .wrappers.map((date) => textOf(date));

describe("RequestRejectBooking choosing between this date and the series", () => {
  it.each([
    ["a single booking", null],
    ["a series that is not offered", NOT_OFFERED],
  ])("offers no choice for %s", async (_, series) => {
    const wrapper = await mountPage({ view: viewWith({ series }) });

    expect(find(wrapper, "scope").exists()).toBe(false);
    expect(wrapper.text()).not.toContain("Ganze Serie");
    expect(wrapper.find("form").exists()).toBe(true);
  });

  it("offers it where the series is, with this date chosen", async () => {
    const wrapper = await mountPage({
      view: viewWith({ series: seriesWith() }),
    });

    expect(find(wrapper, "scope").text()).toContain("Dieser Termin");
    expect(find(wrapper, "scope").text()).toContain("Ganze Serie");
    expect(find(wrapper, "scope").text()).toContain("3 Termine");
    expect(scopeInput(wrapper, "booking").element.checked).toBe(true);
    expect(datesOf(wrapper)).toEqual([]);
    expect(textOf(wrapper)).toContain("Bereits bezahlt: 40,00 €");
  });

  it("names the choice as a group for screen readers", async () => {
    const wrapper = await mountPage({
      view: viewWith({ series: seriesWith() }),
    });
    const group = wrapper.find('[role="radiogroup"]');
    const label = wrapper.find(`#${group.attributes("aria-labelledby")}`);

    expect(label.text()).toBe("Was möchten Sie stornieren?");
  });

  // Vuetify cancels the click, so the browser takes its own state back.
  it("tells the browser the choice made, which screen readers read", async () => {
    const wrapper = await mountPage({
      view: viewWith({ series: seriesWith() }),
    });

    scopeInput(wrapper, "series").element.click();
    await wrapper.vm.$nextTick();
    await wrapper.vm.$nextTick();
    scopeInput(wrapper, "booking").element.checked = true;
    await settle(wrapper);

    expect(datesOf(wrapper)).toHaveLength(3);
    expect(scopeInput(wrapper, "series").element.checked).toBe(true);
    expect(scopeInput(wrapper, "booking").element.checked).toBe(false);
  });

  it("names the bookable once where it is the same at every date", async () => {
    const view = viewWith({ series: seriesWith() });
    const wrapper = await mountPage({ view });
    await choose(wrapper, "series");

    expect(
      find(wrapper, "dates")
        .text()
        .match(/Großer Saal/g)
    ).toHaveLength(1);

    view.series.bookings[0].title = "Kleiner Saal";
    const other = await mountPage({ view });
    await choose(other, "series");

    expect(datesOf(other)).toEqual([
      expect.stringContaining("Großer Saal"),
      expect.stringContaining("Kleiner Saal"),
      expect.stringContaining("Großer Saal"),
    ]);
  });

  it("shows the dates in the order of time and their sum for the series", async () => {
    const wrapper = await mountPage({
      view: viewWith({ series: seriesWith() }),
    });

    await choose(wrapper, "series");

    expect(datesOf(wrapper)).toEqual([
      expect.stringContaining("07.06.26, 11:00 – 15:00"),
      expect.stringContaining("21.06.26, 11:00 – 15:00"),
      expect.stringContaining("28.06.26, 11:00 – 15:00"),
    ]);
    const text = textOf(wrapper);
    expect(text).toContain("Bereits bezahlt: 120,00 €");
    expect(text).toContain("Sie bekommen voraussichtlich 30,00 € zurück.");
    // Tier, time and percentage differ per date, so none is named.
    expect(text).not.toContain("vor Beginn der Buchung");
    expect(text).not.toContain("keinen festen Zeitraum");

    await choose(wrapper, "booking");

    expect(datesOf(wrapper)).toEqual([]);
    expect(textOf(wrapper)).toContain("Bereits bezahlt: 40,00 €");
    expect(textOf(wrapper)).toContain("vor Beginn der Buchung");
  });

  it("folds a long series and unfolds it on request", async () => {
    const bookings = Array.from({ length: 20 }, (_, i) => seriesDate(i + 1));
    const wrapper = await mountPage({
      view: viewWith({ series: seriesWith({ bookings }) }),
    });
    await choose(wrapper, "series");
    const toggle = find(wrapper, "dates-toggle");

    expect(datesOf(wrapper)).toHaveLength(5);
    expect(toggle.text()).toBe("Alle 20 Termine anzeigen");
    expect(toggle.attributes("aria-expanded")).toBe("false");

    await toggle.trigger("click");

    expect(datesOf(wrapper)).toHaveLength(20);
    expect(toggle.text()).toBe("Weniger anzeigen");
    expect(toggle.attributes("aria-expanded")).toBe("true");
  });

  it("asks for the bank details only where the choice is paid", async () => {
    const wrapper = await mountPage({
      view: viewWith({ series: seriesWith({ paid: false }) }),
    });

    expect(wrapper.text()).toContain("Bankverbindung für die Erstattung");

    await choose(wrapper, "series");

    expect(wrapper.text()).not.toContain("Bankverbindung für die Erstattung");
    expect(textOf(wrapper)).toContain(
      "Ein Betrag von voraussichtlich 90,00 € bleibt noch zu zahlen."
    );
  });

  it.each([
    ["booking", { openRequest: true }, {}, "an diesem Termin"],
    ["series", {}, { openRequest: true }, "an allen Terminen"],
  ])(
    "says where a new request replaces an open one: %s",
    async (scope, view, series, where) => {
      const wrapper = await mountPage({
        view: viewWith({ ...view, series: seriesWith(series) }),
      });

      for (const chosen of ["booking", "series"]) {
        await choose(wrapper, chosen);

        const notice = find(wrapper, "open-request");
        expect(notice.exists()).toBe(chosen === scope);
        if (chosen === scope) expect(notice.text()).toContain(where);
      }
    }
  );

  // The date of the link is over, cancelled or not allowed; others are left.
  it("offers the series alone where this date cannot be cancelled", async () => {
    ApiBookingService.requestRejectBooking.mockResolvedValue({ status: 201 });
    const wrapper = await mountPage({
      view: { ...blockedView("ended"), series: seriesWith() },
    });

    expect(find(wrapper, "notice").text()).toContain(
      "Diese Buchung ist vorbei"
    );
    expect(find(wrapper, "scope").exists()).toBe(false);
    expect(wrapper.text()).not.toContain("Dieser Termin");
    expect(wrapper.text()).toContain("Ganze Serie");
    expect(datesOf(wrapper)).toHaveLength(3);
    expect(textOf(wrapper)).toContain("Bereits bezahlt: 120,00 €");

    await fill(wrapper, "reason", "Krank");
    await submit(wrapper);

    expect(
      ApiBookingService.requestRejectBooking.mock.calls[0][1]
    ).toMatchObject({ scope: "series" });
  });
});

describe("RequestRejectBooking sending the choice", () => {
  beforeEach(() => {
    ApiBookingService.requestRejectBooking.mockResolvedValue({ status: 201 });
  });

  it.each(["booking", "series"])("names the scope %s", async (scope) => {
    const wrapper = await mountPage({
      view: viewWith({ series: seriesWith() }),
    });
    await choose(wrapper, scope);
    await fill(wrapper, "reason", "Krank");
    await submit(wrapper);

    expect(ApiBookingService.requestRejectBooking.mock.calls).toEqual([
      [LINK, { reason: "Krank", bankDetails: undefined, scope }],
    ]);
    expect(find(wrapper, "sent").text()).toContain("noch nicht storniert");
  });

  it.each([
    ["a single booking", null],
    ["a series that is not offered", NOT_OFFERED],
  ])("names none for %s", async (_, series) => {
    const wrapper = await mountPage({ view: viewWith({ series }) });
    await fill(wrapper, "reason", "Krank");
    await submit(wrapper);

    expect(
      ApiBookingService.requestRejectBooking.mock.calls[0][1].scope
    ).toBeUndefined();
  });

  it("sends the bank details by what is paid in the choice", async () => {
    const wrapper = await mountPage({
      view: viewWith({ series: seriesWith({ paid: false }) }),
    });
    await fill(wrapper, "reason", "Krank");
    await choose(wrapper, "form");
    await fill(wrapper, "iban", "DE89370400440532013000");
    await choose(wrapper, "series");
    await submit(wrapper);

    expect(ApiBookingService.requestRejectBooking.mock.calls).toEqual([
      [LINK, { reason: "Krank", bankDetails: undefined, scope: "series" }],
    ]);
  });
});

describe("RequestRejectBooking refused for the series", () => {
  async function refusedSeries(viewAfter, code = "series_not_cancellable") {
    const wrapper = await mountPage({
      view: viewWith({ series: seriesWith() }),
    });
    await choose(wrapper, "series");
    await fill(wrapper, "reason", "Krank");
    await choose(wrapper, "form");
    await fill(wrapper, "iban", "DE89370400440532013000");
    ApiBookingService.requestRejectBooking.mockRejectedValue(
      refusal(409, code)
    );
    if (viewAfter instanceof Error) {
      ApiBookingService.getCancellationRequestView.mockRejectedValue(viewAfter);
    } else {
      ApiBookingService.getCancellationRequestView.mockResolvedValue(viewAfter);
    }
    await submit(wrapper);
    return wrapper;
  }
  const CHANGED = "Bei der Serie hat sich inzwischen etwas geändert.";
  const expectInputsKept = (wrapper) => {
    expect(find(wrapper, "reason").element.value).toBe("Krank");
    expect(find(wrapper, "iban").element.value).toBe(
      "DE89 3704 0044 0532 0130 00"
    );
  };

  it("says so and leaves this date where the series is no longer offered", async () => {
    const wrapper = await refusedSeries(viewWith({ series: NOT_OFFERED }));

    expect(find(wrapper, "submit-error").text()).toContain(CHANGED);
    expect(find(wrapper, "submit-error").text()).toContain(
      "nur noch diesen Termin"
    );
    expect(find(wrapper, "scope").exists()).toBe(false);
    expect(datesOf(wrapper)).toEqual([]);
    expect(textOf(wrapper)).toContain("Bereits bezahlt: 40,00 €");
    expectInputsKept(wrapper);
  });

  it.each(["series_not_cancellable", "invalid_transition"])(
    "keeps the series chosen where it is still offered after %s",
    async (code) => {
      const wrapper = await refusedSeries(
        viewWith({
          series: seriesWith({ bookings: [21, 28].map(seriesDate) }),
        }),
        code
      );

      expect(find(wrapper, "submit-error").text()).toContain(CHANGED);
      expect(scopeInput(wrapper, "series").element.checked).toBe(true);
      expect(datesOf(wrapper)).toHaveLength(2);
      expectInputsKept(wrapper);
    }
  );

  it("says so beside the reason where nothing is left to cancel", async () => {
    const wrapper = await refusedSeries({
      ...blockedView("cancelled"),
      series: NOT_OFFERED,
    });

    expect(wrapper.text()).toContain(CHANGED);
    expect(find(wrapper, "notice").text()).toContain(
      "Diese Buchung wurde bereits storniert."
    );
    expect(wrapper.find("form").exists()).toBe(false);
  });

  it("says so and keeps the form where the view cannot be read again", async () => {
    const wrapper = await refusedSeries(refusal(500));

    expect(find(wrapper, "submit-error").text()).toContain(CHANGED);
    expectInputsKept(wrapper);
  });

  // The refusal was of this date, the form left is of the series.
  it("names the reason of this date once where only the series is left", async () => {
    const wrapper = await mountPage({
      view: viewWith({ series: seriesWith() }),
    });
    await fill(wrapper, "reason", "Krank");
    ApiBookingService.requestRejectBooking.mockRejectedValue(
      refusal(409, "booking_ended")
    );
    ApiBookingService.getCancellationRequestView.mockResolvedValue({
      ...blockedView("ended"),
      series: seriesWith(),
    });
    await submit(wrapper);

    expect(find(wrapper, "notice").text()).toContain(
      "Diese Buchung ist vorbei"
    );
    expect(find(wrapper, "submit-error").exists()).toBe(false);
    expect(datesOf(wrapper)).toHaveLength(3);
    expect(find(wrapper, "reason").element.value).toBe("Krank");
  });
});

// The token is the key to the booking.
describe("RequestRejectBooking in the browser", () => {
  it("sends no referrer and keeps out of search engines until it is left", async () => {
    const wrapper = await mountPage();

    expect(metaOf("referrer")).toBe("no-referrer");
    expect(metaOf("robots")).toBe("noindex, nofollow");

    wrapper.destroy();

    expect(metaOf("referrer")).toBeUndefined();
    expect(metaOf("robots")).toBeUndefined();
  });
});
