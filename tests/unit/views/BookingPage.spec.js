import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Vue from "vue";
import Vuex from "vuex";
import { mountComponent } from "@tests/unit/support/mount";
import {
  clickMenuEntry,
  offeredActions,
  primaryButton,
} from "@tests/unit/support/statusPath";
import {
  flushPromises,
  lifecycleError,
  serverError,
} from "@tests/unit/support/api";
import toasts from "@/store/modules/toasts";

vi.mock("@/store", () => ({
  default: { getters: { "tenants/currentTenantId": "tenant-1" } },
}));
vi.mock("@/utils/tenantMembership", () => ({
  isTenantMember: vi.fn(() => true),
}));
vi.mock("@/services/permissions/BookingPermissionService", () => ({
  default: {
    allowUpdate: vi.fn(() => true),
    allowTransition: vi.fn(() => true),
    allowReadAny: vi.fn(() => true),
    allowReprint: vi.fn(() => true),
  },
}));
vi.mock("@/services/permissions/UserPermissionService", () => ({
  default: { allowReport: vi.fn(() => false) },
}));
vi.mock("@/services/api/ApiBookingService", () => ({
  default: {
    getBooking: vi.fn(),
    getReceipt: vi.fn(),
    getInvoice: vi.fn(),
    getCancellationReceipt: vi.fn(),
    commitBooking: vi.fn(),
    payBooking: vi.fn(),
    rejectBooking: vi.fn(),
    reinstateBooking: vi.fn(),
    getCancellationRefundPreview: vi.fn(),
    downloadBookingIcal: vi.fn(),
    generateReceipt: vi.fn(),
    generateInvoice: vi.fn(),
    reprintCancellationReceipt: vi.fn(),
    setRefundState: vi.fn(),
  },
}));
vi.mock("@/services/api/ApiGroupBookingService", () => ({
  default: {
    getGroupBookingByBooking: vi.fn(),
    commitGroupBooking: vi.fn(),
    payGroupBooking: vi.fn(),
    rejectGroupBooking: vi.fn(),
    getCancellationRefundPreview: vi.fn(),
  },
}));
vi.mock("@/utils/fileDownload", () => ({
  saveBlob: vi.fn(),
  openFileUrl: vi.fn(),
}));
vi.mock("@/layouts/Admin.vue", () => ({
  default: {
    name: "AdminLayout",
    props: ["title", "scrollBody"],
    render(h) {
      return h("div", [
        h("h1", { class: "admin-layout-title" }, this.title),
        h("div", { class: "admin-layout-header" }, this.$slots["page-header"]),
        h("div", { class: "admin-layout-body" }, this.$slots.default),
      ]);
    },
  },
}));
// The access section loads its projection on mount; it is the Locker strand's.
vi.mock("@/components/Booking/BookingAccessPoints.vue", () => ({
  default: {
    name: "BookingAccessPoints",
    render(h) {
      return h("div", { class: "booking-access-points-double" });
    },
  },
}));

import BookingPage from "@/views/BookingPage.vue";
import ApiBookingService from "@/services/api/ApiBookingService";
import ApiGroupBookingService from "@/services/api/ApiGroupBookingService";
import BookingPermissionService from "@/services/permissions/BookingPermissionService";
import UserPermissionService from "@/services/permissions/UserPermissionService";
import { isTenantMember } from "@/utils/tenantMembership";
import { saveBlob } from "@/utils/fileDownload";

const BACK = "Zurück zu Buchungen";
const COPY = "Link kopieren";
const COPIED = "Link kopiert";
const NOT_FOUND_ANY = "Diese Buchung existiert nicht mehr.";
const NOT_FOUND_OWN =
  "Der Eintrag wurde nicht gefunden. Entweder existiert er nicht mehr, oder er liegt außerhalb Ihrer Berechtigung.";

function booking(overrides = {}) {
  return {
    id: "bk-1",
    tenantId: "tenant-1",
    timeCreated: 1_700_000_000_000,
    timeBegin: 1_700_003_600_000,
    timeEnd: 1_700_007_200_000,
    priceEur: 25,
    status: "payment_due",
    paymentMethod: "CASH",
    paymentProvider: "manual",
    name: "Erika Muster",
    mail: "erika@example.org",
    bookableItems: [
      {
        amount: 2,
        userGrossPriceEur: 12.5,
        _bookableUsed: { title: "Raum 1", type: "room" },
      },
    ],
    attachments: [],
    ...overrides,
  };
}

let pending;

/** Holds `getBooking` open until the spec resolves or rejects it. */
function holdBooking() {
  pending = {};
  pending.promise = new Promise((resolve, reject) => {
    pending.resolve = resolve;
    pending.reject = reject;
  });
  ApiBookingService.getBooking.mockReturnValue(pending.promise);
}

function mountPage({
  tenant = "tenant-1",
  query = { tenant },
  from = null,
  currentTenantId = "tenant-1",
} = {}) {
  const push = vi.fn(() => Promise.resolve());
  const back = vi.fn();
  const tenantState = { currentTenantId };
  const store = new Vuex.Store({
    modules: {
      toasts,
      tenants: {
        namespaced: true,
        state: tenantState,
        getters: {
          currentTenantId: (state) => state.currentTenantId,
          tenants: () => [
            { id: "tenant-1", name: "Dev Tenant" },
            { id: "tenant-2", name: "Other Tenant" },
          ],
          currentTenant: (state, getters) =>
            getters.tenants.find((t) => t.id === state.currentTenantId),
        },
        mutations: {
          select(state, id) {
            state.currentTenantId = id;
          },
        },
      },
    },
  });
  // Observable, so that the page's `$route.fullPath` watcher sees a change
  // the way it does behind the real router.
  const route = Vue.observable({
    name: "booking-details",
    fullPath: `/bookings/bk-1?tenant=${tenant}`,
    params: { bookingId: "bk-1" },
    query,
  });
  const wrapper = mountComponent(BookingPage, {
    store,
    mocks: { $route: route, $router: { push, back } },
  });
  // The router calls the guard before the instance exists; the spec hands it
  // the mounted one.
  BookingPage.beforeRouteEnter(route, from ? { name: from } : {}, (cb) =>
    cb(wrapper.vm)
  );
  return { wrapper, store, push, back, route };
}

async function settle(wrapper) {
  await flushPromises();
  // The tenant watcher decides one macrotask later.
  await flushPromises();
  await wrapper.vm.$nextTick();
}

function toastMessages(store) {
  return store.getters["toasts/all"].map((toast) => toast.message);
}

/** Spies on the mounted transition module, so that no route is called. */
function spyOnStart(wrapper) {
  return vi
    .spyOn(wrapper.vm.$refs.transitions, "start")
    .mockImplementation(() => {});
}

function toolbar(wrapper) {
  return wrapper.find(".admin-layout-header");
}

/** The first button reading `label`, or `undefined` when there is none. */
function buttonLabelled(wrapper, label) {
  return wrapper
    .findAll("button")
    .filter((button) => button.text().includes(label)).wrappers[0];
}

/** The value beside „Zahlungsstatus“ in the Zahlung block. */
function paymentStatus(wrapper) {
  const fact = wrapper
    .find(".booking-page__payment")
    .findAll(".booking-fact")
    .filter((f) => f.find(".booking-fact__label").text() === "Zahlungsstatus")
    .at(0);
  return fact.find(".booking-fact__value").text();
}

describe("BookingPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    isTenantMember.mockReturnValue(true);
    BookingPermissionService.allowUpdate.mockReturnValue(true);
    BookingPermissionService.allowTransition.mockReturnValue(true);
    BookingPermissionService.allowReadAny.mockReturnValue(true);
    UserPermissionService.allowReport.mockReturnValue(false);
    ApiBookingService.getBooking.mockResolvedValue({ data: booking() });
    ApiGroupBookingService.getGroupBookingByBooking.mockRejectedValue(
      lifecycleError(404, "group_booking_not_found")
    );
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("the five states", () => {
    it("loading: the toolbar offers only „Zurück“ over a skeleton body", async () => {
      holdBooking();
      const { wrapper } = mountPage();
      await wrapper.vm.$nextTick();

      expect(wrapper.find(".admin-layout-title").text()).toBe("Buchung #bk-1");
      expect(toolbar(wrapper).text()).toContain(BACK);
      expect(toolbar(wrapper).text()).not.toContain(COPY);
      expect(toolbar(wrapper).text()).not.toContain("Bearbeiten");
      expect(wrapper.find(".v-skeleton-loader").exists()).toBe(true);
    });

    it("ready: shows the body once the booking answered, and reloads on a new URL", async () => {
      const { wrapper, route } = mountPage();
      await settle(wrapper);

      expect(wrapper.find(".v-skeleton-loader").exists()).toBe(false);
      expect(wrapper.find(".booking-page__body").exists()).toBe(true);
      expect(wrapper.text()).toContain("Erika Muster");
      expect(ApiBookingService.getBooking).toHaveBeenCalledWith(
        "bk-1",
        undefined,
        true
      );

      ApiBookingService.getBooking.mockResolvedValue({
        data: booking({ name: "Max Muster" }),
      });
      route.fullPath = "/bookings/bk-1?tenant=tenant-2";
      await settle(wrapper);

      expect(wrapper.text()).toContain("Max Muster");
    });

    it("forgets the previous booking's series when a new URL fails to load", async () => {
      ApiGroupBookingService.getGroupBookingByBooking.mockResolvedValue({
        data: { id: "G-1", bookingIds: ["bk-1"] },
      });
      const { wrapper, route } = mountPage();
      await settle(wrapper);
      expect(wrapper.find(".booking-page__series").exists()).toBe(true);

      ApiBookingService.getBooking.mockRejectedValue(serverError(404));
      route.fullPath = "/bookings/bk-1?tenant=tenant-1&x=1";
      await settle(wrapper);

      expect(wrapper.find(".booking-page__series").exists()).toBe(false);
    });

    it("non-member: sends no request, names the tenant of the URL and leads to the list", async () => {
      isTenantMember.mockReturnValue(false);
      const { wrapper, push } = mountPage({ tenant: "tenant-foreign" });
      await settle(wrapper);

      expect(isTenantMember).toHaveBeenCalledWith("tenant-foreign");
      expect(ApiBookingService.getBooking).not.toHaveBeenCalled();
      expect(wrapper.text()).toContain("Kein Zugriff auf diesen Mandanten");
      expect(wrapper.text()).toContain(
        "Diese Buchung gehört zu einem Mandanten, dem Sie nicht angehören."
      );
      expect(wrapper.find(".booking-page-empty-state__detail").text()).toBe(
        "tenant-foreign"
      );

      await wrapper.find(".booking-page-empty-state__action").trigger("click");
      expect(push).toHaveBeenCalledWith({ name: "bookings" });
    });

    it("not found: reads „existiert nicht mehr“ for Reichweite any", async () => {
      ApiBookingService.getBooking.mockRejectedValue(
        lifecycleError(404, "booking_not_found")
      );
      const { wrapper, push } = mountPage();
      await settle(wrapper);

      expect(wrapper.text()).toContain("Buchung nicht gefunden");
      expect(wrapper.text()).toContain(NOT_FOUND_ANY);
      expect(wrapper.text()).not.toContain(NOT_FOUND_OWN);

      await wrapper.find(".booking-page-empty-state__action").trigger("click");
      expect(push).toHaveBeenCalledWith({ name: "bookings" });
    });

    it("not found: reads the not-found-or-forbidden text for Reichweite own", async () => {
      BookingPermissionService.allowReadAny.mockReturnValue(false);
      ApiBookingService.getBooking.mockRejectedValue(serverError(404));
      const { wrapper } = mountPage();
      await settle(wrapper);

      expect(wrapper.text()).toContain("Buchung nicht gefunden");
      expect(wrapper.text()).toContain(NOT_FOUND_OWN);
      expect(wrapper.text()).not.toContain(NOT_FOUND_ANY);
    });

    it("error: any other failure offers „Erneut versuchen“, which loads again", async () => {
      ApiBookingService.getBooking.mockRejectedValue(serverError(500));
      const { wrapper } = mountPage();
      await settle(wrapper);

      expect(wrapper.text()).toContain("Buchung konnte nicht geladen werden");
      expect(wrapper.text()).toContain(
        "Leider ist ein Fehler aufgetreten. Bitte versuchen Sie es erneut."
      );

      ApiBookingService.getBooking.mockResolvedValue({ data: booking() });
      const retry = wrapper.find(".booking-page-empty-state__action");
      expect(retry.text()).toBe("Erneut versuchen");
      await retry.trigger("click");
      await settle(wrapper);

      expect(ApiBookingService.getBooking).toHaveBeenCalledTimes(2);
      expect(wrapper.find(".booking-page__body").exists()).toBe(true);
    });
  });

  describe("the toolbar", () => {
    it("„Zurück“ goes back when the list was the previous route, and pushes it otherwise", async () => {
      const fromList = mountPage({ from: "bookings" });
      await settle(fromList.wrapper);
      await buttonLabelled(fromList.wrapper, BACK).trigger("click");
      expect(fromList.back).toHaveBeenCalledTimes(1);
      expect(fromList.push).not.toHaveBeenCalled();

      const pasted = mountPage();
      await settle(pasted.wrapper);
      await buttonLabelled(pasted.wrapper, BACK).trigger("click");
      expect(pasted.back).not.toHaveBeenCalled();
      expect(pasted.push).toHaveBeenCalledWith({ name: "bookings" });
    });

    it("names the current tenant", async () => {
      const { wrapper } = mountPage();
      await settle(wrapper);

      expect(toolbar(wrapper).text()).toContain("Mandant: Dev Tenant");
    });

    it("offers „Bearbeiten“ only to whoever may update, leading to the editor", async () => {
      const { wrapper, push } = mountPage();
      await settle(wrapper);
      await buttonLabelled(wrapper, "Bearbeiten").trigger("click");
      expect(push).toHaveBeenCalledWith({
        name: "booking-edit",
        params: { bookingId: "bk-1" },
      });

      BookingPermissionService.allowUpdate.mockReturnValue(false);
      const readOnly = mountPage();
      await settle(readOnly.wrapper);
      expect(toolbar(readOnly.wrapper).text()).not.toContain("Bearbeiten");
    });

    it("shows the series chip only for a series member, linking with ?tenant=", async () => {
      const single = mountPage();
      await settle(single.wrapper);
      expect(single.wrapper.find(".booking-page__series").exists()).toBe(false);

      ApiGroupBookingService.getGroupBookingByBooking.mockResolvedValue({
        data: { id: "G-1", bookingIds: ["bk-1", "bk-2"] },
      });
      const member = mountPage();
      await settle(member.wrapper);
      const chip = member.wrapper.find(".booking-page__series");
      expect(chip.text()).toContain("Teil der Serie #G-1");
      await chip.trigger("click");
      expect(member.push).toHaveBeenCalledWith({
        name: "group-booking-details",
        params: { groupBookingId: "G-1" },
        query: { tenant: "tenant-1" },
      });
    });

    // From backend 4.3.1 on a booking without a series answers 200 with
    // `null`; an older backend answers 404. Neither is an error.
    it.each([
      [
        "200 with null",
        () =>
          ApiGroupBookingService.getGroupBookingByBooking.mockResolvedValue({
            data: null,
          }),
      ],
      [
        "404",
        () =>
          ApiGroupBookingService.getGroupBookingByBooking.mockRejectedValue(
            lifecycleError(404, "group_booking_not_found")
          ),
      ],
    ])(
      "a booking without a series (%s) reads „Serie: keine“ and logs nothing",
      async (_answer, answerWith) => {
        answerWith();
        const { wrapper } = mountPage();
        await settle(wrapper);

        const fact = wrapper
          .findAll(".booking-fact")
          .filter((f) => f.text().startsWith("Serie")).wrappers[0];
        expect(fact.find(".booking-fact__value").text()).toBe("keine");
        expect(wrapper.find(".booking-page__series").exists()).toBe(false);
        expect(console.error).not.toHaveBeenCalled();
      }
    );

    it("„Link kopieren“ copies the address and reads „Link kopiert“ for two seconds", async () => {
      const writeText = vi.fn(() => Promise.resolve());
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText },
        configurable: true,
      });
      const { wrapper } = mountPage();
      await settle(wrapper);

      vi.useFakeTimers();
      try {
        await buttonLabelled(wrapper, COPY).trigger("click");
        await wrapper.vm.$nextTick();
        await wrapper.vm.$nextTick();

        expect(writeText).toHaveBeenCalledWith(window.location.href);
        expect(buttonLabelled(wrapper, COPIED).exists()).toBe(true);

        vi.advanceTimersByTime(2000);
        await wrapper.vm.$nextTick();
        expect(buttonLabelled(wrapper, COPIED)).toBeUndefined();
        expect(buttonLabelled(wrapper, COPY).exists()).toBe(true);
      } finally {
        vi.useRealTimers();
      }
    });

    it("„Link kopieren“ toasts when the clipboard refuses", async () => {
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText: vi.fn(() => Promise.reject(new Error("denied"))) },
        configurable: true,
      });
      const { wrapper, store } = mountPage();
      await settle(wrapper);

      await buttonLabelled(wrapper, COPY).trigger("click");
      await settle(wrapper);

      expect(store.getters["toasts/all"].map((t) => t.type)).toEqual(["error"]);
      expect(buttonLabelled(wrapper, COPIED)).toBeUndefined();
    });

    it("„Link kopieren“ is present in the empty states, not while loading", async () => {
      holdBooking();
      const loading = mountPage();
      await loading.wrapper.vm.$nextTick();
      expect(buttonLabelled(loading.wrapper, COPY)).toBeUndefined();

      isTenantMember.mockReturnValue(false);
      const nonMember = mountPage({ tenant: "tenant-foreign" });
      await settle(nonMember.wrapper);
      expect(buttonLabelled(nonMember.wrapper, COPY).exists()).toBe(true);
    });
  });

  describe("the body", () => {
    it("heads the panel with the customer and the Zeitraum", async () => {
      const { wrapper } = mountPage();
      await settle(wrapper);

      const labels = wrapper
        .findAll(".booking-page__fact-label")
        .wrappers.map((label) => label.text());
      expect(labels).toEqual(["Zeitraum"]);
      const strip = wrapper.find(".booking-page__strip").text();
      expect(strip).toContain("Erika Muster");
      expect(strip).toContain("erika@example.org");
      expect(strip).toContain("Zeitraum");
      expect(strip).toMatch(/\d{2}\.\d{2}\.\d{2}, \d{2}:\d{2} –/);
    });

    it("lists the objects with type, amount and unit price", async () => {
      const { wrapper } = mountPage();
      await settle(wrapper);

      const row = wrapper.find(".booking-page__object").text();
      expect(row).toContain("Raum 1");
      expect(row).toContain("2");
      expect(row).toMatch(/12,50\s€/);
    });

    it("shows customer fields, custom fields and remarks only where filled", async () => {
      const bare = mountPage();
      await settle(bare.wrapper);
      const customer = bare.wrapper.find(".booking-page__customer").text();
      expect(customer).toContain("Name");
      expect(customer).not.toContain("Firma");
      expect(bare.wrapper.find(".booking-page__custom-fields").exists()).toBe(
        false
      );
      expect(bare.wrapper.find(".booking-page__comments").exists()).toBe(false);

      ApiBookingService.getBooking.mockResolvedValue({
        data: booking({
          company: "ACME",
          customFieldDefinitions: [
            { id: "f1", caption: "Teilnehmer", inputType: "numeric" },
            { id: "f2", caption: "Catering", inputType: "boolean" },
          ],
          customFieldValues: [{ fieldId: "f1", value: 12 }],
          internalComments: "Schlüssel liegt am Empfang",
        }),
      });
      const filled = mountPage();
      await settle(filled.wrapper);
      expect(filled.wrapper.find(".booking-page__customer").text()).toContain(
        "ACME"
      );
      // Private or business is always stated, read off the company here.
      expect(filled.wrapper.find(".booking-page__customer").text()).toContain(
        "Geschäftlich"
      );
      expect(bare.wrapper.find(".booking-page__customer").text()).toContain(
        "Privat"
      );
      const fields = filled.wrapper.find(".booking-page__custom-fields").text();
      expect(fields).toContain("Teilnehmer");
      expect(fields).toContain("12");
      expect(fields).not.toContain("Catering");
      const comments = filled.wrapper.find(".booking-page__comments").text();
      expect(comments).toContain("Interne Bemerkung");
      expect(comments).toContain("Schlüssel liegt am Empfang");
    });

    it("offers „E-Mailadresse melden“ to a role that may report", async () => {
      const hidden = mountPage();
      await settle(hidden.wrapper);
      expect(
        hidden.wrapper.find('[data-test="booking-report-addresses"]').exists()
      ).toBe(false);

      UserPermissionService.allowReport.mockReturnValue(true);
      const { wrapper } = mountPage();
      await settle(wrapper);

      expect(
        wrapper.find('[data-test="booking-report-addresses"]').text()
      ).toContain("E-Mailadresse melden");
      expect(wrapper.vm.reportableAddresses).toEqual(["erika@example.org"]);
      expect(wrapper.find('[data-test="booking-report-user"]').exists()).toBe(
        false
      );
    });

    it("offers only „Benutzer melden“ when the mail is the booker's", async () => {
      ApiBookingService.getBooking.mockResolvedValue({
        data: booking({
          assignedUserId: "Erika@example.org",
          mail: "erika@example.org",
        }),
      });
      UserPermissionService.allowReport.mockReturnValue(true);
      const { wrapper } = mountPage();
      await settle(wrapper);

      expect(
        wrapper.find('[data-test="booking-report-user"]').text()
      ).toContain("Benutzer melden");
      expect(
        wrapper.find('[data-test="booking-report-addresses"]').exists()
      ).toBe(false);
    });

    it("offers only „E-Mailadresse melden“ when the mail is not the booker's", async () => {
      ApiBookingService.getBooking.mockResolvedValue({
        data: booking({
          assignedUserId: "erika@example.org",
          mail: ["erika@example.org", "max@example.org"],
        }),
      });
      UserPermissionService.allowReport.mockReturnValue(true);
      const { wrapper } = mountPage();
      await settle(wrapper);

      expect(wrapper.find('[data-test="booking-report-user"]').exists()).toBe(
        false
      );
      expect(
        wrapper.find('[data-test="booking-report-addresses"]').exists()
      ).toBe(true);
      expect(wrapper.vm.reportableAddresses).toEqual(["max@example.org"]);
    });

    it("leaves out the objects and the customer block when they are empty", async () => {
      ApiBookingService.getBooking.mockResolvedValue({
        data: booking({ bookableItems: {}, name: "", mail: null }),
      });
      const { wrapper } = mountPage();
      await settle(wrapper);

      expect(wrapper.find(".booking-page__objects").exists()).toBe(false);
      expect(wrapper.find(".booking-page__customer").exists()).toBe(false);
    });

    it("shows Zahlung and Details", async () => {
      const { wrapper } = mountPage();
      await settle(wrapper);

      const payment = wrapper.find(".booking-page__payment").text();
      expect(payment).toMatch(/25,00\s€/);
      expect(paymentStatus(wrapper)).toBe("Nicht bezahlt");
      expect(payment).toContain("Bar");
      expect(payment).toContain("Manuelle Zahlung");

      const details = wrapper.find(".booking-page__details").text();
      expect(details).toContain("bk-1");
      expect(details).toContain("Selbststornierung erlaubt");
      expect(details).toContain("Serie");
    });

    it.each([
      [{ bookedVia: "user" }, "Benutzer"],
      [{ bookedVia: "admin" }, "Admin"],
      [{}, "Unbekannt"],
    ])("marks the name of %o with the badge %s", async (extra, word) => {
      ApiBookingService.getBooking.mockResolvedValue({
        data: booking(extra),
      });
      const { wrapper } = mountPage();
      await settle(wrapper);

      const name = wrapper.find(".booking-page__name");
      expect(name.find(".booked-via-badge").text()).toBe(word);
    });

    it.each([
      [{ bookedVia: "guest" }, "Gast"],
      [{}, "Unbekannt"],
    ])("names the Buchungsweg of %o as %s in Details", async (extra, word) => {
      ApiBookingService.getBooking.mockResolvedValue({
        data: booking(extra),
      });
      const { wrapper } = mountPage();
      await settle(wrapper);

      const fact = wrapper.find(".booking-page__booked-via");
      expect(fact.text()).toContain("Buchungsweg");
      expect(fact.text()).toContain(word);
    });

    // A user who booked for someone else: the booking's mail is not the
    // account's, so Details names the account under the Buchungsweg.
    it.each([
      [
        "names the booking user when the mail is another",
        { bookedVia: "user", assignedUserId: "max@example.org" },
        "max@example.org",
      ],
      [
        "names nobody when the user booked with their own mail",
        { bookedVia: "user", assignedUserId: "Erika@Example.org" },
        null,
      ],
      [
        "names nobody for a booking made by an admin",
        { bookedVia: "admin", assignedUserId: "max@example.org" },
        null,
      ],
    ])("%s", async (_, extra, bookingUser) => {
      ApiBookingService.getBooking.mockResolvedValue({
        data: booking(extra),
      });
      const { wrapper } = mountPage();
      await settle(wrapper);

      const fact = wrapper.find(".booking-page__booking-user");
      if (bookingUser) {
        expect(fact.text()).toContain("Gebucht von");
        expect(fact.text()).toContain(bookingUser);
      } else {
        expect(fact.exists()).toBe(false);
      }
    });

    it.each([
      ["confirmed", { priceEur: 25 }, "Bezahlt"],
      ["payment_due", { priceEur: 25 }, "Nicht bezahlt"],
      ["confirmed", { priceEur: 0 }, "Kostenfrei"],
    ])(
      "names the Zahlungsstatus of a booking at %s %o as %s, not Ja/Nein",
      async (status, extra, word) => {
        ApiBookingService.getBooking.mockResolvedValue({
          data: booking({ status, ...extra }),
        });
        const { wrapper } = mountPage();
        await settle(wrapper);
        expect(paymentStatus(wrapper)).toBe(word);
      }
    );

    it("offers the Zahlungslink while an online payment is pending, and the refund audit once cancelled", async () => {
      ApiBookingService.getBooking.mockResolvedValue({
        data: booking({
          status: "payment_due",
          paymentProvider: "giroCockpit",
        }),
      });
      const pending = mountPage();
      await settle(pending.wrapper);
      expect(pending.wrapper.find(".booking-page__payment").text()).toContain(
        "Zahlungslink"
      );
      expect(pending.wrapper.text()).not.toContain(
        "Erstattung bei Stornierung"
      );
      expect(pending.wrapper.find(".booking-page__refund").exists()).toBe(
        false
      );

      ApiBookingService.getBooking.mockResolvedValue({
        data: booking({
          status: "cancelled",
          cancellationRefund: {
            originalAmountEur: 25,
            refundAmountEur: 20,
            cancellationFeeEur: 5,
            appliedRefundPercentage: 80,
            daysBeforeStart: 3,
          },
        }),
      });
      const cancelled = mountPage();
      await settle(cancelled.wrapper);
      const payment = cancelled.wrapper.find(".booking-page__payment").text();
      expect(payment).not.toContain("Zahlungslink");
      expect(payment).not.toContain("Erstattung bei Stornierung");
      const refund = cancelled.wrapper.find(
        ".booking-page__main .booking-page__refund"
      );
      expect(refund.text()).toContain("Erstattung bei Stornierung");
      expect(refund.text()).toMatch(/20,00\s€/);
    });

    // The refund was fixed at the cancellation, so the audit names no tier and
    // no time before the start.
    it("names no tier and no time before the start in the refund audit", async () => {
      ApiBookingService.getBooking.mockResolvedValue({
        data: booking({
          status: "cancelled",
          cancellationRefund: {
            originalAmountEur: 25,
            refundAmountEur: 2.75,
            cancellationFeeEur: 22.25,
            suggestedRefundPercentage: 11,
            appliedRefundPercentage: 11,
            hoursBeforeStart: 30,
            appliedTierHours: 26,
          },
        }),
      });
      const { wrapper } = mountPage();
      await settle(wrapper);

      const refund = wrapper.find(".booking-page__refund");
      expect(refund.text()).toContain("Erstattung bei Stornierung");
      expect(refund.find(".cancellation-refund-panel__policy").exists()).toBe(
        false
      );
      expect(refund.text()).not.toContain("Erstattungsstufe");
    });

    it("says in the refund audit that the administration overrode the rule", async () => {
      ApiBookingService.getBooking.mockResolvedValue({
        data: booking({
          status: "cancelled",
          cancellationRefund: {
            originalAmountEur: 25,
            refundAmountEur: 12.5,
            cancellationFeeEur: 12.5,
            suggestedRefundPercentage: 11,
            appliedRefundPercentage: 50,
            hoursBeforeStart: 30,
            appliedTierHours: 26,
            adminOverride: true,
          },
        }),
      });
      const { wrapper } = mountPage();
      await settle(wrapper);

      expect(
        wrapper
          .find(".booking-page__refund .cancellation-refund-panel__policy")
          .text()
      ).toBe(
        "Die Mandantenregel schlug 11 % vor. Angewendet wurden 50 % (Admin-Überschreibung)."
      );
    });

    it("shows the refund state under the refund audit and reloads after the tick", async () => {
      ApiBookingService.getBooking.mockResolvedValue({
        data: booking({
          status: "cancelled",
          cancellationRefund: {
            cancelledFrom: "confirmed",
            originalAmountEur: 25,
            refundAmountEur: 20,
            cancellationFeeEur: 5,
            refundState: "open",
          },
        }),
      });
      ApiBookingService.setRefundState.mockResolvedValue({ data: {} });
      const { wrapper } = mountPage();
      await settle(wrapper);
      const refund = wrapper.find(".booking-page__refund");
      expect(refund.find(".cancellation-refund-state__value").text()).toBe(
        "offen"
      );
      const loads = ApiBookingService.getBooking.mock.calls.length;

      await refund
        .find(".cancellation-refund-state__mark input")
        .trigger("click");
      await settle(wrapper);

      expect(ApiBookingService.setRefundState).toHaveBeenCalledWith(
        "bk-1",
        "completed"
      );
      expect(ApiBookingService.getBooking.mock.calls.length).toBe(loads + 1);
    });

    it("lists the Dokumente under Belege and Anhänge and downloads a receipt", async () => {
      ApiBookingService.getBooking.mockResolvedValue({
        data: booking({
          attachments: [{ type: "receipt", title: "BELEG-1.pdf" }],
        }),
      });
      ApiBookingService.getReceipt.mockResolvedValue({ data: new Blob() });
      const { wrapper } = mountPage();
      await settle(wrapper);

      expect(wrapper.find(".booking-page__panel").text()).not.toContain(
        "Dokumente"
      );
      const documents = wrapper
        .find(".booking-page__main .booking-page__documents")
        .text();
      expect(documents).toContain("Belege (1)");
      expect(documents).not.toContain("Rechnungen");
      expect(documents).not.toContain("Stornobelege");
      expect(documents).toContain("Anhänge (0)");
      expect(documents).toContain("keine");

      await wrapper.find(".booking-documents__download").trigger("click");
      expect(ApiBookingService.getReceipt).toHaveBeenCalledWith(
        "bk-1",
        "BELEG-1.pdf"
      );
    });
  });

  describe("the state block", () => {
    it.each([
      ["requested", "Angefragt"],
      ["confirmed", "Bestätigt"],
      ["cancelled", "Storniert"],
    ])("shows %s as %s in the headline", async (status, word) => {
      ApiBookingService.getBooking.mockResolvedValue({
        data: booking({ status }),
      });
      const { wrapper } = mountPage();
      await settle(wrapper);
      expect(wrapper.find(".booking-status-word").text()).toBe(word);
    });

    it("marks a free booking as Kostenfrei beside the state", async () => {
      ApiBookingService.getBooking.mockResolvedValue({
        data: booking({ priceEur: 0 }),
      });
      const free = mountPage();
      await settle(free.wrapper);
      expect(free.wrapper.find(".booking-status-free").text()).toBe(
        "Kostenfrei"
      );

      ApiBookingService.getBooking.mockResolvedValue({ data: booking() });
      const priced = mountPage();
      await settle(priced.wrapper);
      expect(priced.wrapper.find(".booking-status-free").exists()).toBe(false);
    });

    it("names the paid date under Bestätigt where the booking carries one", async () => {
      ApiBookingService.getBooking.mockResolvedValue({
        data: booking({
          status: "confirmed",
          timePaid: new Date(2026, 2, 5, 14, 30).getTime(),
        }),
      });
      const { wrapper } = mountPage();
      await settle(wrapper);
      expect(wrapper.text()).toContain("bezahlt 05.03.2026, 14:30");
    });

    it("shows the reason of a cancelled booking under the path", async () => {
      ApiBookingService.getBooking.mockResolvedValue({
        data: booking({ status: "cancelled", rejectionReason: "Zu spät" }),
      });
      const { wrapper } = mountPage();
      await settle(wrapper);
      const block = wrapper.find(".booking-status-reason");
      expect(block.text()).toContain("Stornierungsgrund");
      expect(block.text()).toContain("Zu spät");
    });
  });

  describe("the Dokumente actions", () => {
    it("offers „Beleg erstellen“ beside Belege and reloads the page after it", async () => {
      ApiBookingService.getBooking.mockResolvedValue({
        data: booking({ status: "confirmed" }),
      });
      ApiBookingService.generateReceipt.mockResolvedValue({ success: true });
      const { wrapper } = mountPage();
      await settle(wrapper);

      await buttonLabelled(wrapper, "Beleg erstellen").trigger("click");
      await settle(wrapper);

      expect(ApiBookingService.generateReceipt).toHaveBeenCalledWith("bk-1");
      expect(ApiBookingService.getBooking).toHaveBeenCalledTimes(2);
      expect(wrapper.find(".v-skeleton-loader").exists()).toBe(false);
    });
  });

  describe("the iCal on Zeitraum", () => {
    it("downloads the booking's calendar file, as the list's „Termin herunterladen“ does", async () => {
      ApiBookingService.downloadBookingIcal.mockResolvedValue({
        data: "BEGIN:VCALENDAR",
      });
      const { wrapper } = mountPage();
      await settle(wrapper);

      const icon = wrapper.find(".booking-page__ical");
      expect(icon.attributes("title")).toBe("Termin herunterladen");
      await icon.trigger("click");
      await settle(wrapper);

      expect(ApiBookingService.downloadBookingIcal).toHaveBeenCalledWith(
        "bk-1"
      );
      expect(saveBlob).toHaveBeenCalledTimes(1);
      const [blob, filename] = saveBlob.mock.calls[0];
      expect(blob.type).toBe("text/calendar;charset=utf-8");
      expect(filename).toBe("buchung-bk-1.ics");
    });

    it("offers no iCal without a period", async () => {
      ApiBookingService.getBooking.mockResolvedValue({
        data: booking({ timeBegin: null, timeEnd: null }),
      });
      const { wrapper } = mountPage();
      await settle(wrapper);
      expect(wrapper.find(".booking-page__ical").exists()).toBe(false);
    });

    it("toasts when the calendar file cannot be generated", async () => {
      ApiBookingService.downloadBookingIcal.mockRejectedValue(serverError());
      const { wrapper, store } = mountPage();
      await settle(wrapper);

      await wrapper.find(".booking-page__ical").trigger("click");
      await settle(wrapper);

      expect(saveBlob).not.toHaveBeenCalled();
      expect(toastMessages(store)).toContainEqual(
        expect.stringContaining("iCal-Datei")
      );
    });
  });

  /**
   * The page is a host of `BookingTransitions` (spec E3): the state as a
   * headline over its path with the state's transitions, handed to the
   * mounted module; every transition ends in `reload()`, and so does a
   * refused one that says the screen is stale (spec E5).
   */
  describe("the transitions", () => {
    it.each([
      ["requested", "Freigeben", ["Ablehnen", "Widerruf akzeptieren"]],
      [
        "payment_due",
        "Als bezahlt markieren",
        ["Stornieren", "Widerruf akzeptieren"],
      ],
      ["confirmed", null, ["Stornieren", "Widerruf akzeptieren"]],
      ["rejected", "Wiederherstellen", null],
      ["cancelled", "Wiederherstellen", null],
      ["withdrawn", null, null],
    ])(
      "offers at %s the button %s and the menu %j",
      async (status, button, menu) => {
        ApiBookingService.getBooking.mockResolvedValue({
          data: booking({ status }),
        });
        const { wrapper } = mountPage();
        await settle(wrapper);
        expect(await offeredActions(wrapper)).toEqual({ button, menu });
      }
    );

    it("offers no Widerruf akzeptieren for a business booking", async () => {
      ApiBookingService.getBooking.mockResolvedValue({
        data: booking({ status: "confirmed", company: "ACME" }),
      });
      const { wrapper } = mountPage();
      await settle(wrapper);
      expect(await offeredActions(wrapper)).toEqual({
        button: null,
        menu: ["Stornieren"],
      });
    });

    /**
     * The transitions need `manageBookings.updateAny` in the backend, with no
     * variant for the own booking: whoever may only update their own booking
     * keeps „Bearbeiten“ but gets no transition (#836, #837).
     */
    it("offers nothing to whoever may not transition, keeping „Bearbeiten“", async () => {
      BookingPermissionService.allowTransition.mockReturnValue(false);
      const { wrapper } = mountPage();
      await settle(wrapper);
      expect(await offeredActions(wrapper)).toEqual({
        button: null,
        menu: null,
      });
      expect(toolbar(wrapper).text()).toContain("Bearbeiten");
    });

    it("hands a single booking to the transition module", async () => {
      ApiBookingService.getBooking.mockResolvedValue({
        data: booking({ status: "requested" }),
      });
      const { wrapper } = mountPage();
      await settle(wrapper);
      const start = spyOnStart(wrapper);

      await primaryButton(wrapper).trigger("click");

      expect(start).toHaveBeenCalledWith("confirm", {
        booking: booking({ status: "requested" }),
      });
    });

    it("hands a series member with its series and members", async () => {
      const members = [
        booking({ status: "confirmed" }),
        booking({ id: "bk-2", status: "confirmed" }),
      ];
      const groupBooking = {
        id: "grp-1",
        bookingIds: ["bk-1", "bk-2"],
        bookings: members,
      };
      ApiBookingService.getBooking.mockResolvedValue({ data: members[0] });
      ApiGroupBookingService.getGroupBookingByBooking.mockResolvedValue({
        data: groupBooking,
      });
      const { wrapper } = mountPage();
      await settle(wrapper);
      const start = spyOnStart(wrapper);

      await clickMenuEntry(wrapper, "Stornieren");

      expect(start).toHaveBeenCalledWith("cancel", {
        booking: members[0],
        groupBooking,
        bookings: members,
      });
    });

    it("reloads the booking after a transition, and after a stale failure", async () => {
      const { wrapper } = mountPage();
      await settle(wrapper);
      const transitions = wrapper.findComponent({ name: "BookingTransitions" });

      transitions.vm.$emit("transitioned", {
        action: "confirm",
        bookingId: "bk-1",
      });
      await settle(wrapper);
      expect(ApiBookingService.getBooking).toHaveBeenCalledTimes(2);

      transitions.vm.$emit("failed", {
        action: "confirm",
        error: null,
        message: "Nein",
        refetch: false,
      });
      await settle(wrapper);
      expect(ApiBookingService.getBooking).toHaveBeenCalledTimes(2);

      transitions.vm.$emit("failed", {
        action: "confirm",
        error: null,
        message: "Weg",
        refetch: true,
      });
      await settle(wrapper);
      expect(ApiBookingService.getBooking).toHaveBeenCalledTimes(3);
    });

    it("toasts the mapped message on a 409 and reloads, keeping the body in place", async () => {
      ApiBookingService.getBooking.mockResolvedValue({
        data: booking({ status: "requested" }),
      });
      ApiBookingService.commitBooking.mockRejectedValue(
        lifecycleError(409, "invalid_transition", { status: "confirmed" })
      );
      const { wrapper, store } = mountPage();
      await settle(wrapper);
      ApiBookingService.getBooking.mockResolvedValue({
        data: booking({ status: "confirmed" }),
      });

      await primaryButton(wrapper).trigger("click");
      await settle(wrapper);

      expect(toastMessages(store)).toContainEqual(
        expect.stringContaining("inzwischen in einem anderen Zustand")
      );
      expect(ApiBookingService.getBooking).toHaveBeenCalledTimes(2);
      expect(wrapper.find(".booking-status-word").text()).toBe("Bestätigt");
      expect(wrapper.find(".v-skeleton-loader").exists()).toBe(false);
    });
  });

  describe("a tenant switch while on the page", () => {
    it("leaves for the list when the navbar picks a tenant the URL does not name", async () => {
      const { wrapper, store, push } = mountPage();
      await settle(wrapper);

      store.commit("tenants/select", "tenant-2");
      await settle(wrapper);

      expect(push).toHaveBeenCalledWith({ name: "bookings" });
    });

    it("stays when the switch came from the URL of a new Buchungslink", async () => {
      const { wrapper, store, push, route } = mountPage();
      await settle(wrapper);

      route.query = { tenant: "tenant-2" };
      route.fullPath = "/bookings/bk-1?tenant=tenant-2";
      store.commit("tenants/select", "tenant-2");
      await settle(wrapper);

      expect(push).not.toHaveBeenCalled();
      expect(ApiBookingService.getBooking).toHaveBeenCalledTimes(2);
    });
  });
});
