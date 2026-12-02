import { beforeEach, describe, expect, it, vi } from "vitest";
import Vuex from "vuex";
import { mountComponent } from "@tests/unit/support/mount";
import {
  flushPromises,
  lifecycleError,
  serverError,
} from "@tests/unit/support/api";
import i18n from "@/language/index";
import toasts from "@/store/modules/toasts";
import { BOOKING_STATUS } from "@/utils/bookingStatus";
import {
  filterCard,
  openFilterCard,
  typeSearch,
} from "@tests/unit/support/search";

vi.mock("@/store", () => ({
  default: { getters: { "tenants/currentTenantId": "tenant-1" } },
}));
vi.mock("@/services/permissions/BookingPermissionService", () => ({
  default: {
    allowCreate: vi.fn(() => true),
    allowRead: vi.fn(() => true),
    allowUpdate: vi.fn(() => true),
    allowTransition: vi.fn(() => true),
    allowDelete: vi.fn(() => true),
    allowDeleteAny: vi.fn(() => true),
    allowReadAny: vi.fn(() => true),
  },
}));
vi.mock("@/services/api/ApiBookingService", () => ({
  default: {
    getBookings: vi.fn(),
    getBooking: vi.fn(),
    commitBooking: vi.fn(),
    payBooking: vi.fn(),
    rejectBooking: vi.fn(),
    reinstateBooking: vi.fn(),
    getCancellationRefundPreview: vi.fn(),
    deleteBooking: vi.fn(),
  },
}));
vi.mock("@/services/api/ApiGroupBookingService", () => ({
  default: {
    getGroupBookings: vi.fn(),
    commitGroupBooking: vi.fn(),
    payGroupBooking: vi.fn(),
    rejectGroupBooking: vi.fn(),
    getCancellationRefundPreview: vi.fn(),
    deleteGroupBooking: vi.fn(),
  },
}));
vi.mock("@/services/api/ApiWorkflowService", () => ({
  default: { getWorkflowStates: vi.fn(), getBacklog: vi.fn() },
}));
vi.mock("@/layouts/Admin.vue", () => ({
  default: {
    name: "AdminLayout",
    render(h) {
      return h("div", this.$slots.default);
    },
  },
}));

import Bookings from "@/views/Bookings.vue";
import ApiBookingService from "@/services/api/ApiBookingService";
import ApiGroupBookingService from "@/services/api/ApiGroupBookingService";
import ApiWorkflowService from "@/services/api/ApiWorkflowService";
import BookingPermissionService from "@/services/permissions/BookingPermissionService";

const OK = { success: true, data: null, errors: [] };
const CONFLICT_IN_CONFIRMED =
  "Die Buchung ist inzwischen in einem anderen Zustand (Bestätigt).";
const GONE = "Die Buchung existiert nicht mehr.";

function booking(overrides = {}) {
  return {
    id: "bk-1",
    name: "Erika Muster",
    timeCreated: 1_700_000_000_000,
    bookableItems: [{ _bookableUsed: { title: "Raum 1" } }],
    priceEur: 25,
    paymentProvider: "invoice",
    status: "requested",
    ...overrides,
  };
}

/** One booking per state, ids `bk-<status>`. */
function bookingsInEveryState() {
  return Object.values(BOOKING_STATUS).map((status) =>
    booking({ id: `bk-${status}`, status })
  );
}

async function mountBookings({
  bookings = [booking()],
  groupBookings = [],
  workflow = { active: false },
}) {
  ApiBookingService.getBookings.mockResolvedValue({ data: bookings });
  ApiGroupBookingService.getGroupBookings.mockResolvedValue({
    data: groupBookings,
  });
  ApiWorkflowService.getWorkflowStates.mockResolvedValue(workflow);
  ApiWorkflowService.getBacklog.mockResolvedValue([]);
  ApiBookingService.getCancellationRefundPreview.mockResolvedValue({});

  const store = new Vuex.Store({
    modules: {
      toasts,
      // The app's module reads a webpack-provided global `_`; the view only
      // needs the getter and the two actions.
      loading: {
        namespaced: true,
        getters: { isLoading: () => false },
        actions: { start() {}, stop() {} },
      },
      tenants: {
        namespaced: true,
        getters: { currentTenantId: () => "tenant-1" },
      },
      // The kanban asks whether to skip its status confirmation.
      userPreferences: {
        namespaced: true,
        getters: { shouldSkipStatusConfirmation: () => () => false },
        actions: { loadSkipStatusConfirmations() {} },
      },
    },
  });
  const push = vi.fn(() => Promise.resolve());
  const wrapper = mountComponent(Bookings, {
    store,
    mocks: {
      $route: { query: {} },
      $router: { push, replace: vi.fn(() => Promise.resolve()) },
    },
  });
  await flushPromises();
  await wrapper.vm.$nextTick();
  const listLoads = ApiBookingService.getBookings.mock.calls.length;
  const groupLoads = ApiGroupBookingService.getGroupBookings.mock.calls.length;
  return {
    wrapper,
    store,
    push,
    /** How often list and group list were reloaded since mounting. */
    reloads: () => ({
      list: ApiBookingService.getBookings.mock.calls.length - listLoads,
      groups:
        ApiGroupBookingService.getGroupBookings.mock.calls.length - groupLoads,
    }),
  };
}

function bookingIdsOf(wrapper, componentName) {
  return wrapper
    .findComponent({ name: componentName })
    .props("bookings")
    .map((item) => item.id);
}

/** The number on the funnel's badge, or `null` while nothing is restricted. */
function funnelBadge(wrapper) {
  const badge = wrapper.find(
    "[data-test='search-filter-badge'] .v-badge__badge"
  );
  return badge.exists() && badge.isVisible() ? badge.text().trim() : null;
}

/** Clicks the element matching `selector` with `label` in the open card. */
async function clickInCard(wrapper, selector, label) {
  Array.from(filterCard().querySelectorAll(selector))
    .find((el) => el.textContent.trim() === label)
    .click();
  await wrapper.vm.$nextTick();
}

/** Clicks the status row with `label` in the open card, toggling it. */
function toggleStatus(wrapper, label) {
  return clickInCard(wrapper, "[data-test='filter-row']", label);
}

/** Clicks the segment with `label` (Alle / Einzel / Serie) in the open card. */
function chooseType(wrapper, label) {
  return clickInCard(wrapper, "[data-test='filter-segment']", label);
}

/** Clicks the button with `label` in the open card (the resets). */
function clickCardButton(wrapper, label) {
  return clickInCard(wrapper, "button", label);
}

/** The state words whose row the open card shows as selected. */
function selectedStatusLabels() {
  return Array.from(
    filterCard().querySelectorAll(
      "[data-test='filter-row'][aria-pressed='true']"
    )
  ).map((el) => el.textContent.trim());
}

/** The segment (Alle / Einzel / Serie) the open card shows as chosen. */
function selectedType() {
  return filterCard()
    .querySelector("[data-test='filter-segment'].v-btn--active")
    .textContent.trim();
}

/**
 * Whether the filter menu is open. Vuetify shows and hides the menu's
 * content two animation frames after `isActive` changes, so this waits for
 * those frames and a render before reading the content's visibility.
 */
async function filterMenuIsOpen(wrapper) {
  for (let frame = 0; frame < 2; frame += 1) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
  await wrapper.vm.$nextTick();
  const content = filterCard()?.closest(".v-menu__content");
  return !!content && content.style.display !== "none";
}

/** The labels of the reset buttons the open card shows. */
function resetButtons() {
  return Array.from(filterCard().querySelectorAll("button"))
    .map((el) => el.textContent.trim())
    .filter((text) => /zurücksetzen/i.test(text));
}

/** Switches the view through its tab in the row beneath the search. */
async function switchView(wrapper, label) {
  wrapper
    .findAll("[data-test^='view-']")
    .wrappers.find((tab) => tab.text().trim() === label)
    .trigger("click");
  await flushPromises();
  await wrapper.vm.$nextTick();
}

function toastMessages(store) {
  return store.getters["toasts/all"].map((toast) => toast.message);
}

/** Clicks the first row's menu entry with `title`. */
async function clickRowMenuEntry(wrapper, title) {
  await wrapper.find("td.controls-cell button").trigger("click");
  await wrapper.vm.$nextTick();
  const entry = Array.from(
    document.querySelectorAll(".v-menu__content .v-list-item")
  ).find(
    (el) =>
      el.querySelector(".v-list-item__title")?.textContent.trim() === title
  );
  entry.click();
  await flushPromises();
  await wrapper.vm.$nextTick();
}

/** Clicks the button with `label` inside the open dialog. */
async function clickDialogButton(wrapper, label) {
  Array.from(document.querySelectorAll(".v-dialog--active button"))
    .find((el) => el.textContent.trim() === label)
    .click();
  await flushPromises();
  await wrapper.vm.$nextTick();
}

/**
 * The list is a host of `BookingTransitions` (spec E3): its menus only raise
 * the transition, the module runs it, and the list reloads bookings and
 * groups after every successful transition and after every 409 or 404
 * (spec E5). List, calendar and kanban read the same data, so one reload
 * covers all three.
 */
describe("Bookings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  /**
   * The filter card behind the funnel (spec E11, N1): the booking type as a
   * segment switch and the five states as a checkbox list, narrowing the
   * table and the calendar - not the kanban, whose columns are workflow
   * states. Nothing selected means no filter; plain component state, no
   * persistence.
   */
  describe("the status filter", () => {
    it("starts with nothing selected and the table shows every booking", async () => {
      const { wrapper } = await mountBookings({
        bookings: bookingsInEveryState(),
      });

      const card = await openFilterCard(wrapper);

      expect(funnelBadge(wrapper)).toBeNull();
      expect(card.textContent).toContain("Keine Filter ausgewählt");
      expect(selectedStatusLabels()).toEqual([]);
      expect(bookingIdsOf(wrapper, "BookingTable")).toEqual([
        "bk-requested",
        "bk-payment_due",
        "bk-confirmed",
        "bk-rejected",
        "bk-cancelled",
        "bk-withdrawn",
      ]);
    });

    it("keeps only the bookings of the selected states in the table", async () => {
      const { wrapper } = await mountBookings({
        bookings: bookingsInEveryState(),
      });

      await openFilterCard(wrapper);
      await toggleStatus(wrapper, "Angefragt");
      await toggleStatus(wrapper, "Bestätigt");

      expect(selectedStatusLabels()).toEqual(["Angefragt", "Bestätigt"]);
      expect(bookingIdsOf(wrapper, "BookingTable")).toEqual([
        "bk-requested",
        "bk-confirmed",
      ]);
    });

    it("applies to the calendar as well", async () => {
      const { wrapper } = await mountBookings({
        bookings: bookingsInEveryState(),
      });

      await openFilterCard(wrapper);
      await toggleStatus(wrapper, "Storniert");
      await switchView(wrapper, "Kalender");

      expect(bookingIdsOf(wrapper, "BookingOverviewCalendar")).toEqual([
        "bk-cancelled",
      ]);
    });

    it("leaves the kanban alone, whose columns are workflow states", async () => {
      const { wrapper } = await mountBookings({
        bookings: bookingsInEveryState(),
        workflow: {
          active: true,
          states: [
            { id: "st-1", name: "Neu", tasks: [{ id: "bk-requested" }] },
          ],
        },
      });

      await openFilterCard(wrapper);
      await toggleStatus(wrapper, "Angefragt");
      await switchView(wrapper, "Kanban");

      expect(bookingIdsOf(wrapper, "BookingWorkflow")).toEqual([
        "bk-requested",
        "bk-payment_due",
        "bk-confirmed",
        "bk-rejected",
        "bk-cancelled",
        "bk-withdrawn",
      ]);
    });

    it("counts the restrictions on the funnel and in the card's subtitle", async () => {
      const { wrapper } = await mountBookings({
        bookings: bookingsInEveryState(),
      });

      const card = await openFilterCard(wrapper);
      await chooseType(wrapper, "Einzel");

      expect(funnelBadge(wrapper)).toBe("1");
      expect(card.textContent).toContain("1 Filter aktiv");

      await toggleStatus(wrapper, "Angefragt");
      await toggleStatus(wrapper, "Bestätigt");

      expect(funnelBadge(wrapper)).toBe("3");
      expect(card.textContent).toContain("3 Filter aktiv");
    });

    it("offers a reset per section only while that section restricts", async () => {
      const { wrapper } = await mountBookings({
        bookings: bookingsInEveryState(),
      });

      await openFilterCard(wrapper);
      expect(resetButtons()).toEqual([]);

      await chooseType(wrapper, "Serie");
      await toggleStatus(wrapper, "Abgelehnt");
      expect(resetButtons()).toEqual([
        "Alle zurücksetzen",
        "zurücksetzen",
        "zurücksetzen",
      ]);

      // The type section's reset comes first in the card.
      await clickCardButton(wrapper, "zurücksetzen");
      expect(selectedType()).toBe("Alle");
      expect(selectedStatusLabels()).toEqual(["Abgelehnt"]);
      expect(resetButtons()).toEqual(["Alle zurücksetzen", "zurücksetzen"]);

      await clickCardButton(wrapper, "zurücksetzen");
      expect(selectedStatusLabels()).toEqual([]);
      expect(resetButtons()).toEqual([]);
      expect(bookingIdsOf(wrapper, "BookingTable")).toHaveLength(6);
    });

    it("resets type and status together with Alle zurücksetzen", async () => {
      const { wrapper } = await mountBookings({
        bookings: bookingsInEveryState(),
      });

      await openFilterCard(wrapper);
      await chooseType(wrapper, "Einzel");
      await toggleStatus(wrapper, "Storniert");
      await clickCardButton(wrapper, "Alle zurücksetzen");

      expect(selectedType()).toBe("Alle");
      expect(selectedStatusLabels()).toEqual([]);
      expect(funnelBadge(wrapper)).toBeNull();
      expect(bookingIdsOf(wrapper, "BookingTable")).toHaveLength(6);
    });

    it("stays open while toggling", async () => {
      const { wrapper } = await mountBookings({
        bookings: bookingsInEveryState(),
      });

      await openFilterCard(wrapper);
      expect(await filterMenuIsOpen(wrapper)).toBe(true);

      await toggleStatus(wrapper, "Angefragt");
      await chooseType(wrapper, "Einzel");

      expect(await filterMenuIsOpen(wrapper)).toBe(true);
    });
  });

  /**
   * „Buchung erstellen“ is there only for whom the API lets create a
   * booking (`manageBookings.create`, tenant owner, instance owner);
   * everyone else would run into a 403.
   */
  describe("Buchung erstellen", () => {
    const createButton = (wrapper) =>
      wrapper
        .findAll(".v-btn")
        .wrappers.find((button) => button.text() === "Buchung erstellen");

    it("is offered to whom may create a booking", async () => {
      const { wrapper } = await mountBookings({});

      expect(createButton(wrapper)).toBeDefined();
      expect(createButton(wrapper).classes()).not.toContain("v-btn--disabled");
    });

    it("is not there without the right to create a booking", async () => {
      BookingPermissionService.allowCreate.mockReturnValue(false);
      try {
        const { wrapper } = await mountBookings({});

        expect(createButton(wrapper)).toBeUndefined();
      } finally {
        BookingPermissionService.allowCreate.mockReturnValue(true);
      }
    });
  });

  /**
   * The refund filter (glossary „Erstattungsstand“): offen and erfolgt as a
   * checkbox list beside the states, narrowing every view - for the
   * Reichweite *any* only, since under *own* the bookings come without it.
   */
  describe("the refund filter", () => {
    function withRefunds() {
      const refund = (refundState) => ({
        cancelledFrom: "confirmed",
        refundAmountEur: 20,
        refundState,
      });
      return [
        booking({
          id: "bk-open",
          status: "cancelled",
          cancellationRefund: refund("open"),
        }),
        booking({
          id: "bk-completed",
          status: "cancelled",
          cancellationRefund: refund("completed"),
        }),
        booking({ id: "bk-unpaid", status: "cancelled" }),
        booking({ id: "bk-requested" }),
      ];
    }

    beforeEach(() => {
      BookingPermissionService.allowReadAny.mockReturnValue(true);
    });

    it("keeps only the bookings whose refund is open", async () => {
      const { wrapper } = await mountBookings({ bookings: withRefunds() });

      const card = await openFilterCard(wrapper);
      expect(card.textContent).toContain("Rückerstattung");
      await toggleStatus(wrapper, "offen");

      expect(funnelBadge(wrapper)).toBe("1");
      expect(bookingIdsOf(wrapper, "BookingTable")).toEqual(["bk-open"]);
    });

    it("keeps open and completed refunds together", async () => {
      const { wrapper } = await mountBookings({ bookings: withRefunds() });

      await openFilterCard(wrapper);
      await toggleStatus(wrapper, "offen");
      await toggleStatus(wrapper, "erfolgt");

      expect(bookingIdsOf(wrapper, "BookingTable")).toEqual([
        "bk-open",
        "bk-completed",
      ]);
    });

    it("is not offered under the Reichweite own", async () => {
      BookingPermissionService.allowReadAny.mockReturnValue(false);
      const { wrapper } = await mountBookings({ bookings: withRefunds() });

      const card = await openFilterCard(wrapper);

      expect(card.textContent).not.toContain("Rückerstattung");
      expect(card.textContent).not.toContain("Restzahlung");
    });
  });

  /**
   * The filter of the remaining payment („Restzahlung“), like the refund
   * filter: offen and erhalten, for the Reichweite *any* only.
   */
  describe("the remaining payment filter", () => {
    function withPayments() {
      const payment = (paymentState) => ({
        cancelledFrom: "payment_due",
        cancellationFeeEur: 10,
        paymentState,
      });
      return [
        booking({
          id: "bk-due",
          status: "cancelled",
          cancellationRefund: payment("open"),
        }),
        booking({
          id: "bk-received",
          status: "cancelled",
          cancellationRefund: payment("completed"),
        }),
        booking({ id: "bk-requested" }),
      ];
    }

    beforeEach(() => {
      BookingPermissionService.allowReadAny.mockReturnValue(true);
    });

    it("keeps only the bookings whose remaining payment came in", async () => {
      const { wrapper } = await mountBookings({ bookings: withPayments() });

      const card = await openFilterCard(wrapper);
      expect(card.textContent).toContain("Restzahlung");
      await toggleStatus(wrapper, "erhalten");

      expect(funnelBadge(wrapper)).toBe("1");
      expect(bookingIdsOf(wrapper, "BookingTable")).toEqual(["bk-received"]);
    });
  });

  /**
   * The Buchungsweg filter: Benutzer, Gast, Admin and Unbekannt as a
   * checkbox list, narrowing every view; Unbekannt keeps the bookings
   * without one. Every reach reads `bookedVia`, so it is always offered.
   */
  describe("the Buchungsweg filter", () => {
    function viaEveryWay() {
      return [
        booking({ id: "bk-user", bookedVia: "user" }),
        booking({ id: "bk-guest", bookedVia: "guest" }),
        booking({ id: "bk-admin", bookedVia: "admin" }),
        booking({ id: "bk-old" }),
      ];
    }

    it("keeps only the guest bookings", async () => {
      const { wrapper } = await mountBookings({ bookings: viaEveryWay() });

      const card = await openFilterCard(wrapper);
      expect(card.textContent).toContain("Buchungsweg");
      await toggleStatus(wrapper, "Gast");

      expect(funnelBadge(wrapper)).toBe("1");
      expect(bookingIdsOf(wrapper, "BookingTable")).toEqual(["bk-guest"]);
    });

    it("keeps signed-in and unknown bookings together", async () => {
      const { wrapper } = await mountBookings({ bookings: viaEveryWay() });

      await openFilterCard(wrapper);
      await toggleStatus(wrapper, "Benutzer");
      await toggleStatus(wrapper, "Unbekannt");

      expect(bookingIdsOf(wrapper, "BookingTable")).toEqual([
        "bk-user",
        "bk-old",
      ]);
    });

    it("is offered under the Reichweite own too", async () => {
      BookingPermissionService.allowReadAny.mockReturnValue(false);
      const { wrapper } = await mountBookings({ bookings: viaEveryWay() });

      const card = await openFilterCard(wrapper);

      expect(card.textContent).toContain("Buchungsweg");
    });
  });

  /**
   * The openers lead to the Buchungsseite and the Serienbuchungsseite (spec
   * "Openers and the retired dialogs"): every push carries `?tenant=` so the
   * address bar always shows the complete Buchungslink.
   */
  /**
   * The search term survives a detour to a booking's page or the editor and
   * back: it lives in `sessionStorage`, per tab; clearing the field forgets it.
   */
  describe("the search term", () => {
    const SEARCH = "input[data-test='booking-search']";

    beforeEach(() => {
      window.sessionStorage.clear();
    });

    it("narrows the table to what it matches once the user stops typing", async () => {
      const { wrapper } = await mountBookings({
        bookings: [
          booking({ id: "bk-erika", name: "Erika Muster" }),
          booking({ id: "bk-max", name: "Max Mustermann" }),
        ],
      });

      await typeSearch(wrapper.find(SEARCH), "Erika");

      expect(bookingIdsOf(wrapper, "BookingTable")).toEqual(["bk-erika"]);
    });

    it("is remembered while the list is left and restored on return", async () => {
      const first = await mountBookings({});

      await typeSearch(first.wrapper.find(SEARCH), "Erika");
      first.wrapper.destroy();

      const second = await mountBookings({});

      expect(second.wrapper.find(SEARCH).element.value).toBe("Erika");
    });

    it("is forgotten once the field is cleared", async () => {
      const first = await mountBookings({});

      await typeSearch(first.wrapper.find(SEARCH), "Erika");
      await typeSearch(first.wrapper.find(SEARCH), "");
      first.wrapper.destroy();

      const second = await mountBookings({});

      expect(second.wrapper.find(SEARCH).element.value).toBe("");
    });
  });

  describe("the openers", () => {
    it("opens the Buchungsseite with the tenant from Details ansehen", async () => {
      const { wrapper, push } = await mountBookings({});

      await clickRowMenuEntry(wrapper, "Details ansehen");

      expect(push).toHaveBeenCalledWith({
        name: "booking-details",
        params: { bookingId: "bk-1" },
        query: { tenant: "tenant-1" },
      });
    });

    it("opens the Serienbuchungsseite with the tenant from the series chip", async () => {
      const { wrapper, push } = await mountBookings({
        groupBookings: [{ id: "grp-1", bookingIds: ["bk-1"] }],
      });

      await wrapper
        .findAll("td .v-chip")
        .wrappers.find((chip) => chip.text().trim() === "grp-1")
        .trigger("click");
      await wrapper.vm.$nextTick();

      expect(push).toHaveBeenCalledWith({
        name: "group-booking-details",
        params: { groupBookingId: "grp-1" },
        query: { tenant: "tenant-1" },
      });
    });

    it("renders no details dialog", async () => {
      const { wrapper } = await mountBookings({});

      await clickRowMenuEntry(wrapper, "Details ansehen");

      expect(document.querySelector(".v-dialog--active")).toBeNull();
    });
  });

  describe("after a transition", () => {
    it("reloads bookings and groups once Freigeben went through", async () => {
      const { wrapper, reloads } = await mountBookings({});
      ApiBookingService.commitBooking.mockResolvedValue(OK);

      await clickRowMenuEntry(wrapper, "Freigeben");

      expect(ApiBookingService.commitBooking).toHaveBeenCalledWith("bk-1");
      expect(reloads()).toEqual({ list: 1, groups: 1 });
    });

    it("reinstates a rejected booking over the reinstate route and reloads", async () => {
      const { wrapper, reloads } = await mountBookings({
        bookings: [booking({ status: "rejected" })],
      });
      ApiBookingService.reinstateBooking.mockResolvedValue(OK);

      await clickRowMenuEntry(wrapper, "Wiederherstellen");
      expect(ApiBookingService.reinstateBooking).not.toHaveBeenCalled();
      await clickDialogButton(wrapper, "Wiederherstellen");

      expect(ApiBookingService.reinstateBooking).toHaveBeenCalledWith("bk-1", {
        ignoreConflicts: false,
      });
      expect(reloads()).toEqual({ list: 1, groups: 1 });
    });
  });

  describe("after a refused transition", () => {
    it("shows the state the booking moved to and reloads on a 409", async () => {
      const { wrapper, store, reloads } = await mountBookings({});
      ApiBookingService.commitBooking.mockRejectedValue(
        lifecycleError(409, "invalid_transition", {
          bookingId: "bk-1",
          status: "confirmed",
          transition: "confirm",
        })
      );

      await clickRowMenuEntry(wrapper, "Freigeben");

      expect(toastMessages(store)).toContain(CONFLICT_IN_CONFIRMED);
      expect(reloads()).toEqual({ list: 1, groups: 1 });
    });

    it("says the booking is gone and reloads on a 404", async () => {
      const { wrapper, store, reloads } = await mountBookings({});
      ApiBookingService.commitBooking.mockRejectedValue(
        lifecycleError(404, "booking_not_found", { bookingId: "bk-1" })
      );

      await clickRowMenuEntry(wrapper, "Freigeben");

      expect(toastMessages(store)).toContain(GONE);
      expect(reloads()).toEqual({ list: 1, groups: 1 });
    });

    it("keeps the consistency check's message and does not reload on a 200 with success false", async () => {
      const { wrapper, store, reloads } = await mountBookings({});
      ApiBookingService.commitBooking.mockResolvedValue({
        success: false,
        data: null,
        errors: [{ code: "PAYMENT_PROVIDER_REQUIRED" }],
      });

      await clickRowMenuEntry(wrapper, "Freigeben");

      expect(toastMessages(store)).toContain(
        "Die Buchung konnte nicht freigegeben werden."
      );
      expect(reloads()).toEqual({ list: 0, groups: 0 });
    });

    it("falls back to the generic message and does not reload on a 500", async () => {
      const { wrapper, store, reloads } = await mountBookings({});
      ApiBookingService.commitBooking.mockRejectedValue(serverError());

      await clickRowMenuEntry(wrapper, "Freigeben");

      expect(toastMessages(store)).toContain(
        "Die Buchung konnte nicht freigegeben werden."
      );
      expect(reloads()).toEqual({ list: 0, groups: 0 });
    });
  });

  describe("a series member", () => {
    it("is handed to the module with its series, which asks about the whole series", async () => {
      const { wrapper, store, reloads } = await mountBookings({
        bookings: [booking(), booking({ id: "bk-2" })],
        groupBookings: [{ id: "grp-1", bookingIds: ["bk-1", "bk-2"] }],
      });
      ApiGroupBookingService.commitGroupBooking.mockRejectedValue(
        lifecycleError(409, "invalid_transition", { bookingIds: ["bk-2"] })
      );

      await clickRowMenuEntry(wrapper, "Freigeben");
      await clickDialogButton(wrapper, "Serie freigeben");

      expect(ApiGroupBookingService.commitGroupBooking).toHaveBeenCalledWith(
        null,
        "grp-1"
      );
      const expected =
        "Die Buchung ist inzwischen in einem anderen Zustand. Betroffene Buchungen: bk-2";
      expect(toastMessages(store)).toContain(expected);
      expect(
        wrapper
          .findComponent({ name: "GroupBookingCommitDialog" })
          .props("error")
      ).toBe(expected);
      expect(reloads()).toEqual({ list: 1, groups: 1 });
    });
  });

  describe("the dialogs of the transitions", () => {
    it("open from the row menu for Als bezahlt markieren and Ablehnen", async () => {
      const { wrapper } = await mountBookings({
        bookings: [booking({ status: "payment_due" })],
      });

      await clickRowMenuEntry(wrapper, "Als bezahlt markieren");

      expect(
        wrapper.findComponent({ name: "BookingPayDialog" }).props("open")
      ).toBe(true);
    });

    it("still read the naked `invalid_refund_percentage` string of a 400", async () => {
      const { wrapper, store, reloads } = await mountBookings({});
      const error = new Error("Request failed with status code 400");
      error.response = { status: 400, data: "invalid_refund_percentage" };
      ApiBookingService.rejectBooking.mockRejectedValue(error);

      await clickRowMenuEntry(wrapper, "Ablehnen");
      const dialog = wrapper.findComponent({
        name: "BookingRejectConformationDialog",
      });
      expect(dialog.props("open")).toBe(true);
      dialog.vm.$emit("reject-booking", "bk-1", "Grund", false, undefined, 50);
      await flushPromises();
      await wrapper.vm.$nextTick();

      expect(toastMessages(store)).toContain(
        i18n.t("booking.cancellationRefund.percentageRange")
      );
      expect(reloads()).toEqual({ list: 0, groups: 0 });
    });
  });

  /**
   * The delete sends the confirmation the backend asks for of a confirmed
   * or paid booking (`?confirmed=true`) once the dialog has warned about
   * it; a 409 `confirmation_required` keeps the dialog open with its
   * warning, and the next „Löschen“ sends it - also for a series whose
   * members are not all loaded.
   */
  describe("deleting", () => {
    function dialogText() {
      return document.querySelector(".v-dialog--active")?.textContent || "";
    }

    /** Ticks „Ich habe den Hinweis gelesen …“ in the open dialog. */
    async function acknowledge(wrapper) {
      document.querySelector(".v-dialog--active input[type=checkbox]").click();
      await wrapper.vm.$nextTick();
    }

    it("sends the confirmation for a confirmed booking only after the checkbox", async () => {
      ApiBookingService.deleteBooking.mockResolvedValue({});
      const { wrapper } = await mountBookings({
        bookings: [booking({ status: "confirmed" })],
      });

      await clickRowMenuEntry(wrapper, "Löschen");
      await clickDialogButton(wrapper, "Löschen");
      expect(ApiBookingService.deleteBooking).not.toHaveBeenCalled();

      await acknowledge(wrapper);
      await clickDialogButton(wrapper, "Löschen");

      expect(ApiBookingService.deleteBooking).toHaveBeenCalledWith("bk-1", {
        confirmed: true,
      });
    });

    it("sends none for a requested booking", async () => {
      ApiBookingService.deleteBooking.mockResolvedValue({});
      const { wrapper } = await mountBookings({ bookings: [booking()] });

      await clickRowMenuEntry(wrapper, "Löschen");
      await clickDialogButton(wrapper, "Löschen");

      expect(ApiBookingService.deleteBooking).toHaveBeenCalledWith("bk-1", {
        confirmed: false,
      });
    });

    it.each([
      ["refused", 403, "forbidden"],
      ["not found", 404, "booking_not_found"],
    ])(
      "says so in a toast when the delete is %s, closes the dialog and reloads",
      async (_, status, code) => {
        ApiBookingService.deleteBooking.mockRejectedValue(
          lifecycleError(status, code)
        );
        const { wrapper, store, reloads } = await mountBookings({
          bookings: [booking()],
        });

        await clickRowMenuEntry(wrapper, "Löschen");
        await clickDialogButton(wrapper, "Löschen");

        expect(toastMessages(store)).toContain(
          "Die Buchung konnte nicht gelöscht werden."
        );
        expect(
          wrapper
            .findComponent({ name: "BookingDeleteConformationDialog" })
            .props("open")
        ).toBe(false);
        expect(reloads()).toEqual({ list: 1, groups: 1 });
      }
    );

    it("says so in a toast when the delete of a series fails", async () => {
      ApiGroupBookingService.deleteGroupBooking.mockRejectedValue(
        lifecycleError(500, "internal")
      );
      const { wrapper, store } = await mountBookings({
        bookings: [booking()],
        groupBookings: [{ id: "grp-1", bookingIds: ["bk-1"] }],
      });

      await clickRowMenuEntry(wrapper, "Löschen");
      await clickDialogButton(wrapper, "Serie löschen");

      expect(toastMessages(store)).toContain(
        "Die Buchung konnte nicht gelöscht werden."
      );
    });

    it("leads „Nur diese Buchung löschen“ to the dialog of that booking, with its own warning", async () => {
      ApiBookingService.deleteBooking.mockResolvedValue({});
      const { wrapper } = await mountBookings({
        bookings: [booking({ status: "confirmed" }), booking({ id: "bk-2" })],
        groupBookings: [{ id: "grp-1", bookingIds: ["bk-1", "bk-2"] }],
      });

      await clickRowMenuEntry(wrapper, "Löschen");
      await clickDialogButton(wrapper, "Nur diese Buchung löschen");

      expect(ApiBookingService.deleteBooking).not.toHaveBeenCalled();
      expect(dialogText()).toContain(
        "Sind Sie sicher, dass Sie die Buchung bk-1 löschen wollen?"
      );
      expect(dialogText()).toContain(
        "Diese Buchung wurde bestätigt und ist bereits bezahlt"
      );
      expect(dialogText()).not.toContain("Diese Serie enthält");

      await acknowledge(wrapper);
      await clickDialogButton(wrapper, "Löschen");

      expect(ApiBookingService.deleteBooking).toHaveBeenCalledWith("bk-1", {
        confirmed: true,
      });
    });

    it("asks again after a 409 confirmation_required for a series with members not loaded, then sends it", async () => {
      ApiGroupBookingService.deleteGroupBooking
        .mockRejectedValueOnce(
          lifecycleError(409, "confirmation_required", {
            bookingIds: ["bk-elsewhere"],
          })
        )
        .mockResolvedValueOnce({});
      const { wrapper } = await mountBookings({
        bookings: [booking()],
        groupBookings: [{ id: "grp-1", bookingIds: ["bk-1", "bk-elsewhere"] }],
      });

      await clickRowMenuEntry(wrapper, "Löschen");
      await clickDialogButton(wrapper, "Serie löschen");

      expect(
        ApiGroupBookingService.deleteGroupBooking
      ).toHaveBeenLastCalledWith(null, "grp-1", { confirmed: false });
      expect(dialogText()).toContain(
        "Das Löschen betrifft bestätigte oder bezahlte Buchungen"
      );

      await acknowledge(wrapper);
      await clickDialogButton(wrapper, "Serie löschen");

      expect(
        ApiGroupBookingService.deleteGroupBooking
      ).toHaveBeenLastCalledWith(null, "grp-1", { confirmed: true });
    });

    it("says so in a toast when the booking is gone from the list before „Löschen“", async () => {
      const { wrapper, store } = await mountBookings({ bookings: [booking()] });

      await clickRowMenuEntry(wrapper, "Löschen");
      wrapper.vm.api.bookings = [];
      await clickDialogButton(wrapper, "Löschen");

      expect(ApiBookingService.deleteBooking).not.toHaveBeenCalled();
      expect(toastMessages(store)).toContain(
        "Die Buchung konnte nicht gelöscht werden."
      );
    });

    describe("the refund in the dialog of a series", () => {
      const REFUND =
        "Bitte stellen Sie sicher, dass der Buchende seine Rückzahlung erhalten hat, bevor Sie die Serie löschen.";
      const cancelledPaid = (refundState) =>
        booking({
          id: "bk-2",
          status: "cancelled",
          cancellationRefund: {
            cancelledFrom: "confirmed",
            refundAmountEur: 20,
            refundState,
          },
        });

      async function seriesDialogWith(member) {
        const { wrapper } = await mountBookings({
          bookings: [booking(), member],
          groupBookings: [{ id: "grp-1", bookingIds: ["bk-1", "bk-2"] }],
        });
        await clickRowMenuEntry(wrapper, "Löschen");
        return dialogText();
      }

      it("is asked for while a paid member's refund is open", async () => {
        const text = await seriesDialogWith(cancelledPaid("open"));

        expect(text).toContain("eine bereits bezahlte Buchung");
        expect(text).toContain(REFUND);
      });

      it("is asked for of a confirmed paid member", async () => {
        const text = await seriesDialogWith(
          booking({ id: "bk-2", status: "confirmed" })
        );

        expect(text).toContain(REFUND);
      });

      it("is not asked for once the refund is completed", async () => {
        const text = await seriesDialogWith(cancelledPaid("completed"));

        expect(text).toContain("eine bereits bezahlte Buchung");
        expect(text).not.toContain(REFUND);
      });
    });
  });
});
