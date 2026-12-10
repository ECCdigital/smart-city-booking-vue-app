import { beforeEach, describe, expect, it, vi } from "vitest";
import Vuex from "vuex";
import { mountComponent } from "@tests/unit/support/mount";
import { flushPromises, lifecycleError } from "@tests/unit/support/api";
import {
  activeDialog,
  activeDialogText,
  dialogButton,
} from "@tests/unit/support/dialog";
import toasts from "@/store/modules/toasts";

vi.mock("@/store", () => ({
  default: { getters: { "tenants/currentTenantId": "tenant-1" } },
}));
vi.mock("@/services/api/ApiBookingService", () => ({
  default: {
    getBooking: vi.fn(),
    createBooking: vi.fn(),
    updateBooking: vi.fn(),
  },
}));
vi.mock("@/services/api/ApiGroupBookingService", () => ({
  default: { updateGroupBooking: vi.fn() },
}));
vi.mock("@/services/api/ApiTenantService", () => ({
  default: { getTenantActivePaymentApps: vi.fn() },
}));
vi.mock("@/services/api/ApiBookablesService", () => ({
  default: { getBookable: vi.fn(), getBookablePrices: vi.fn() },
}));
vi.mock("@/services/api/ApiBlacklistService", () => ({
  default: { isBlacklisted: vi.fn() },
}));
vi.mock("@/services/api/ApiCheckoutService", () => ({
  default: { validateCheckoutItem: vi.fn() },
}));
vi.mock("@/components/Checkout/CheckoutCalendar.vue", () => ({
  default: {
    name: "CheckoutCalendar",
    render(h) {
      return h("div");
    },
  },
}));

import BookingEdit from "@/components/Booking/BookingEdit.vue";
import ApiBookingService from "@/services/api/ApiBookingService";
import ApiGroupBookingService from "@/services/api/ApiGroupBookingService";
import ApiTenantService from "@/services/api/ApiTenantService";
import ApiCheckoutService from "@/services/api/ApiCheckoutService";
import ApiBlacklistService from "@/services/api/ApiBlacklistService";

const CONFLICT_IN_CANCELLED =
  "Die Buchung ist inzwischen in einem anderen Zustand (Storniert).";

function booking(overrides = {}) {
  return {
    id: "bk-1",
    tenantId: "tenant-1",
    name: "Erika Muster",
    mail: "erika@example.org",
    timeBegin: 1_700_000_000_000,
    timeEnd: 1_700_003_600_000,
    priceEur: 25,
    status: "requested",
    bookableItems: [
      {
        bookableId: "room-1",
        amount: 1,
        _bookableUsed: {
          id: "room-1",
          title: "Raum 1",
          type: "room",
          priceType: "per-hour",
          priceCategories: [{ priceEur: 25, fixedPrice: false }],
        },
      },
    ],
    ...overrides,
  };
}

async function mountEdit(propsData = {}) {
  ApiTenantService.getTenantActivePaymentApps.mockResolvedValue({ data: [] });
  const store = new Vuex.Store({
    modules: {
      toasts,
      tenants: {
        namespaced: true,
        getters: {
          tenants: () => [{ id: "tenant-1", name: "Stadt" }],
          currentTenantId: () => "tenant-1",
        },
      },
    },
  });
  const wrapper = mountComponent(BookingEdit, {
    store,
    propsData: {
      booking: booking(),
      bookables: [],
      workflow: {},
      groupBooking: null,
      ...propsData,
    },
  });
  await flushPromises();
  await wrapper.vm.$nextTick();
  return { wrapper, store };
}

/** A booking the form is to create: no id, no state yet. */
function draft() {
  return booking({ id: null, status: undefined, paymentProvider: "invoice" });
}

function inlineError(wrapper) {
  return wrapper.find(".booking-create-error");
}

/** The last toast the form raised; the toasts module keeps one list for every store. */
function lastToast(store) {
  const { collection } = store.state.toasts;
  return collection[collection.length - 1];
}

function nameInput(wrapper) {
  return wrapper
    .findAllComponents({ name: "v-text-field" })
    .wrappers.find((field) => field.props("label") === "Name *")
    .find("input");
}

/** The E-Mail field; its label is a slot, so it is found by its value. */
function mailInput(wrapper, mail) {
  return wrapper
    .findAllComponents({ name: "v-text-field" })
    .wrappers.find((field) => field.props("value") === mail)
    .find("input");
}

async function submit(wrapper) {
  wrapper.findComponent({ name: "SaveBar" }).vm.$emit("submit");
  await flushPromises();
  await wrapper.vm.$nextTick();
}

/** The two savers: a create is a POST, an update a PUT. */
function savers() {
  return [ApiBookingService.createBooking, ApiBookingService.updateBooking];
}
function saveAnswers(value) {
  savers().forEach((saver) => saver.mockResolvedValue(value));
}
function saveFails(error) {
  savers().forEach((saver) => saver.mockRejectedValue(error));
}
function putBody() {
  return savers().find((saver) => saver.mock.calls.length).mock.calls[0][0];
}

/**
 * The form edits content; the state is moved on the booking page (spec E2).
 * An existing booking has no status section here - no actions, no reason,
 * no refund audit - and the save PUT carries content only (spec E1.1). A
 * create carries the chosen Anfangszustand as `status` (spec E10); a create
 * the backend refuses is named at the Anfangszustand and as a toast (spec
 * E5), an update refused only as a toast. Nothing here sends a flag.
 */
describe("BookingEdit", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ApiBlacklistService.isBlacklisted.mockResolvedValue(false);
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  describe("an existing booking", () => {
    it.each(["requested", "rejected", "cancelled"])(
      "shows no status section at %s - the booking page runs the transitions",
      async (status) => {
        const { wrapper } = await mountEdit({
          booking: booking({ status, rejectionReason: "Zu spät" }),
        });

        expect(
          wrapper.findComponent({ name: "BookingInitialState" }).exists()
        ).toBe(false);
        expect(wrapper.find(".booking-status-path").exists()).toBe(false);
        expect(wrapper.find("button.booking-action").exists()).toBe(false);
        expect(wrapper.find(".booking-status-reason").exists()).toBe(false);
      }
    );
  });

  describe("the item price", () => {
    // 1 h 10 min at 25 €/h.
    function seventyMinutes(bookableOverrides = {}) {
      const base = booking();
      const [item] = base.bookableItems;
      return booking({
        timeEnd: base.timeBegin + 70 * 60_000,
        bookableItems: [
          {
            ...item,
            _bookableUsed: { ...item._bookableUsed, ...bookableOverrides },
          },
        ],
      });
    }

    it("reckons an hour price by the minute", async () => {
      const { wrapper } = await mountEdit({ booking: seventyMinutes() });

      const [item] = wrapper.vm.bookableItems;
      expect(wrapper.vm.calculateItemPrice(item)).toBeCloseTo(29.17, 2);
    });

    it("counts every started hour in full when the bookable says so", async () => {
      const { wrapper } = await mountEdit({
        booking: seventyMinutes({ priceCountStartedHours: true }),
      });

      const [item] = wrapper.vm.bookableItems;
      expect(wrapper.vm.calculateItemPrice(item)).toBe(50);
    });

    it("picks a Tagespauschale Tarif by the minutes, not the counted hours", async () => {
      const { wrapper } = await mountEdit({
        booking: seventyMinutes({
          priceCountStartedHours: true,
          priceCategories: [
            {
              priceEur: 50,
              fixedPrice: true,
              interval: { start: 0, end: 1.5 },
            },
            {
              priceEur: 80,
              fixedPrice: true,
              interval: { start: 2, end: null },
            },
          ],
        }),
      });

      const [item] = wrapper.vm.bookableItems;
      expect(wrapper.vm.calculateItemPrice(item)).toBe(50);
    });
  });

  describe("the paid date", () => {
    function paymentDateField(wrapper) {
      return wrapper
        .findAllComponents({ name: "v-text-field" })
        .wrappers.find((field) => field.props("label") === "Bezahldatum");
    }

    it("is editable at Bestätigt only, not on a booking cancelled out of it", async () => {
      const confirmed = await mountEdit({
        booking: booking({ status: "confirmed", timePaid: 1_700_000_000_000 }),
      });
      expect(paymentDateField(confirmed.wrapper).props("disabled")).toBe(false);

      const cancelled = await mountEdit({
        booking: booking({
          status: "cancelled",
          timePaid: 1_700_000_000_000,
          cancellationRefund: { cancelledFrom: "confirmed" },
        }),
      });
      expect(paymentDateField(cancelled.wrapper).props("disabled")).toBe(true);
    });
  });

  /** Private or business: the checkbox follows the company until the admin sets it. */
  describe("Geschäftliche Buchung", () => {
    function businessBox(wrapper) {
      return wrapper
        .findAllComponents({ name: "v-checkbox" })
        .wrappers.find((box) => box.props("label") === "Geschäftliche Buchung")
        .find("input");
    }

    it("reads a booking without the answer off the company", async () => {
      const withCompany = await mountEdit({
        booking: booking({ company: "ACME" }),
      });
      const withoutCompany = await mountEdit({
        booking: booking({ company: "" }),
      });

      expect(businessBox(withCompany.wrapper).element.checked).toBe(true);
      expect(businessBox(withoutCompany.wrapper).element.checked).toBe(false);
    });

    it("shows the stored answer over the company", async () => {
      const { wrapper } = await mountEdit({
        booking: booking({ company: "ACME", isBusiness: false }),
      });

      expect(businessBox(wrapper).element.checked).toBe(false);
    });

    it("sends no answer until the admin sets it, then the one set", async () => {
      const untouched = await mountEdit({ booking: booking({ company: "" }) });
      saveAnswers({ data: {} });
      await submit(untouched.wrapper);
      expect(putBody()).not.toHaveProperty("isBusiness");

      vi.clearAllMocks();
      const touched = await mountEdit({ booking: booking({ company: "" }) });
      saveAnswers({ data: {} });
      await businessBox(touched.wrapper).trigger("click");
      await submit(touched.wrapper);
      expect(putBody()).toMatchObject({ isBusiness: true });
    });
  });

  describe("Speichern", () => {
    it("sends content only on an update - no flag, no status", async () => {
      const { wrapper } = await mountEdit({
        booking: booking({
          _id: "mongo-1",
          status: "confirmed",
          isCommitted: true,
          isPayed: true,
          isRejected: false,
        }),
      });
      saveAnswers({ data: {} });
      await nameInput(wrapper).setValue("Max Muster");

      await submit(wrapper);

      expect(putBody()).toMatchObject({ id: "bk-1", name: "Max Muster" });
      ["_id", "status", "isCommitted", "isPayed", "isRejected"].forEach((key) =>
        expect(putBody()).not.toHaveProperty(key)
      );
      expect(wrapper.emitted("saved")).toHaveLength(1);
    });

    describe("a corrected first mail of a booking made by an admin", () => {
      async function editMail(bookedVia) {
        const { wrapper } = await mountEdit({
          booking: booking({
            bookedVia,
            mail: "max@exmaple.test",
            assignedUserId: "max@exmaple.test",
          }),
        });
        saveAnswers({ data: {} });
        await mailInput(wrapper, "max@exmaple.test").setValue(
          "max@example.test"
        );
        await submit(wrapper);
        return wrapper;
      }

      it("asks before the booking moves to the other account", async () => {
        const wrapper = await editMail("admin");

        expect(ApiBookingService.updateBooking).not.toHaveBeenCalled();
        expect(activeDialogText()).toContain("max@exmaple.test");
        expect(activeDialogText()).toContain("max@example.test");
        wrapper.destroy();
      });

      it("saves once the admin confirms", async () => {
        const wrapper = await editMail("admin");

        dialogButton("Änderung speichern").click();
        await flushPromises();

        expect(ApiBookingService.updateBooking).toHaveBeenCalledTimes(1);
        expect(putBody()).toMatchObject({ mail: "max@example.test" });
        expect(wrapper.emitted("saved")).toHaveLength(1);
        wrapper.destroy();
      });

      it("saves nothing when the admin cancels, and keeps the form", async () => {
        const wrapper = await editMail("admin");

        dialogButton("Abbrechen").click();
        await flushPromises();

        expect(ApiBookingService.updateBooking).not.toHaveBeenCalled();
        expect(wrapper.emitted("saved")).toBeUndefined();
        expect(wrapper.vm.selectedBooking.mail).toBe("max@example.test");
        wrapper.destroy();
      });

      it("saves a booking made via an account without asking", async () => {
        const wrapper = await editMail("user");

        expect(ApiBookingService.updateBooking).toHaveBeenCalledTimes(1);
        wrapper.destroy();
      });
    });

    describe("a new price for a booking already paid", () => {
      /**
       * Paid at 30 € gross; the form's net total for its hour of Raum 1 is
       * 25 €. Renames the booker and sets the net price to `netEur`.
       */
      async function editPaid(overrides = {}, netEur = 50) {
        const { wrapper } = await mountEdit({
          booking: booking({ status: "confirmed", priceEur: 30, ...overrides }),
        });
        saveAnswers({ data: {} });
        await nameInput(wrapper).setValue("Max Muster");
        if (netEur !== null) {
          await wrapper
            .findAllComponents({ name: "v-text-field" })
            .wrappers.find(
              (field) =>
                field.props("label") === "Preis (netto, überschreibbar)"
            )
            .find("input")
            .setValue(String(netEur));
        }
        await submit(wrapper);
        return wrapper;
      }

      it("asks first, naming the paid and the new gross price", async () => {
        const wrapper = await editPaid();

        expect(ApiBookingService.updateBooking).not.toHaveBeenCalled();
        const text = activeDialogText().replace(/\s/g, " ");
        expect(text).toContain("Preis von 30,00 € zu 60,00 € ändert");
        expect(text).toContain("Wollen Sie die Änderung speichern?");
        expect(
          activeDialog().querySelector("strong").textContent.replace(/\s/g, " ")
        ).toBe("Preis von 30,00 € zu 60,00 € ändert");
        expect(activeDialog().querySelector(".v-icon").className).toContain(
          "mdi-alert"
        );
        wrapper.destroy();
      });

      it("names the dialog by its title", async () => {
        const wrapper = await editPaid();

        const dialog = activeDialog().closest('[role="dialog"]');
        const title = document.getElementById(
          dialog.getAttribute("aria-labelledby")
        );
        expect(title.textContent.trim()).toBe("Buchung bereits bezahlt");
        wrapper.destroy();
      });

      it("saves once the admin confirms", async () => {
        const wrapper = await editPaid();

        dialogButton("Speichern").click();
        await flushPromises();

        expect(ApiBookingService.updateBooking).toHaveBeenCalledTimes(1);
        expect(wrapper.emitted("saved")).toHaveLength(1);
        wrapper.destroy();
      });

      it("drops the changes on Verwerfen and saves nothing", async () => {
        const wrapper = await editPaid();

        dialogButton("Verwerfen").click();
        await flushPromises();

        expect(ApiBookingService.updateBooking).not.toHaveBeenCalled();
        expect(wrapper.vm.selectedBooking.name).toBe("Erika Muster");
        wrapper.destroy();
      });

      it("does not ask where the net price stays, though the paid gross price differs from it", async () => {
        const wrapper = await editPaid({}, null);

        expect(activeDialog()).toBeFalsy();
        expect(ApiBookingService.updateBooking).toHaveBeenCalledTimes(1);
        wrapper.destroy();
      });

      it("does not ask for a booking not paid yet", async () => {
        const wrapper = await editPaid({ status: "payment_due" });

        expect(ApiBookingService.updateBooking).toHaveBeenCalledTimes(1);
        wrapper.destroy();
      });
    });

    it("saves the comment of the series alone, not the series", async () => {
      const { wrapper } = await mountEdit({
        groupBooking: {
          id: "grp-1",
          tenantId: "tenant-1",
          bookingIds: ["bk-1", "bk-2"],
          mail: "erika@example.org",
          hooks: [],
          internalComments: "Alt",
        },
      });
      saveAnswers({ data: {} });
      ApiGroupBookingService.updateGroupBooking.mockResolvedValue({});
      await wrapper
        .findAllComponents({ name: "v-textarea" })
        .wrappers.find(
          (field) => field.props("label") === "Interne Bemerkung der Serie"
        )
        .find("textarea")
        .setValue("Neu");

      await submit(wrapper);

      expect(ApiGroupBookingService.updateGroupBooking).toHaveBeenCalledWith(
        "tenant-1",
        "grp-1",
        { internalComments: "Neu" }
      );
    });

    it.each(["rejected", "cancelled"])(
      "saves a %s booking without a reason - the reason is asked where it is rejected or cancelled",
      async (status) => {
        const { wrapper } = await mountEdit({
          booking: booking({ status, rejectionReason: null }),
        });
        saveAnswers({ data: {} });
        await nameInput(wrapper).setValue("Max Muster");

        await submit(wrapper);

        expect(ApiBookingService.updateBooking).toHaveBeenCalledTimes(1);
        expect(putBody()).toMatchObject({ id: "bk-1", name: "Max Muster" });
        expect(wrapper.emitted("saved")).toHaveLength(1);
      }
    );

    it("sends the chosen initial state and no flag on a create", async () => {
      const { wrapper } = await mountEdit({ booking: draft() });
      saveAnswers({ data: {} });
      wrapper
        .findComponent({ name: "BookingInitialState" })
        .vm.$emit("update:initial-state", {
          selection: "paid",
          paymentMethod: "CASH",
          timePaid: 1_700_000_000_000,
        });

      await submit(wrapper);

      expect(putBody()).toMatchObject({
        status: "confirmed",
        paymentMethod: "CASH",
        timePaid: 1_700_000_000_000,
      });
      ["isCommitted", "isPayed", "isRejected"].forEach((key) =>
        expect(putBody()).not.toHaveProperty(key)
      );
      expect(wrapper.emitted("saved")).toHaveLength(1);
    });

    it("creates as Angefragt when nothing else was chosen", async () => {
      const { wrapper } = await mountEdit({ booking: draft() });
      saveAnswers({ data: {} });

      await submit(wrapper);

      expect(putBody().status).toBe("requested");
    });

    it("names the missing payment at the Anfangszustand and as a toast when the create is refused with a 400", async () => {
      const { wrapper, store } = await mountEdit({ booking: draft() });
      const MISSING_PAYMENT =
        "Eine als bezahlt angelegte Buchung braucht Zahlungsart und Zahldatum.";
      saveFails(
        lifecycleError(400, "missing_payment_details", {
          status: "confirmed",
          missing: ["paymentMethod"],
        })
      );

      await submit(wrapper);

      expect(inlineError(wrapper).text()).toBe(MISSING_PAYMENT);
      expect(
        wrapper.findComponent({ name: "BookingInitialState" }).element
          .nextElementSibling
      ).toBe(inlineError(wrapper).element);
      expect(lastToast(store)).toMatchObject({
        type: "error",
        title: "Fehler beim Erstellen",
        message: MISSING_PAYMENT,
      });
      expect(wrapper.emitted("reload")).toBeUndefined();
      expect(wrapper.emitted("saved")).toBeUndefined();
    });

    it("names a refused initial state at the Anfangszustand without a reload on a 400", async () => {
      const { wrapper } = await mountEdit({ booking: draft() });
      saveFails(lifecycleError(400, "invalid_status", { status: "cancelled" }));

      await submit(wrapper);

      expect(inlineError(wrapper).text()).toBe(
        "In diesem Zustand kann keine Buchung angelegt werden."
      );
      expect(wrapper.emitted("reload")).toBeUndefined();
    });

    it("shows a conflict of the create at the Anfangszustand on a 409", async () => {
      const { wrapper, store } = await mountEdit({ booking: draft() });
      const CONFLICT = "Der Vorgang ist in diesem Zustand nicht möglich.";
      saveFails(
        lifecycleError(409, "compartments_unavailable", {
          bookableId: "room-1",
          capacity: 1,
          occupied: 1,
        })
      );

      await submit(wrapper);

      expect(inlineError(wrapper).text()).toBe(CONFLICT);
      expect(lastToast(store)).toMatchObject({ message: CONFLICT });
      expect(wrapper.emitted("saved")).toBeUndefined();
    });

    it("clears the message on the next save", async () => {
      const { wrapper } = await mountEdit({ booking: draft() });
      saveFails(lifecycleError(400, "invalid_status", { status: "cancelled" }));
      await submit(wrapper);
      expect(inlineError(wrapper).exists()).toBe(true);

      saveAnswers({ data: {} });
      await submit(wrapper);

      expect(inlineError(wrapper).exists()).toBe(false);
      expect(wrapper.emitted("saved")).toHaveLength(1);
    });

    it("names a refused update as a toast only and asks for a reload on a 409", async () => {
      const { wrapper, store } = await mountEdit();
      saveFails(
        lifecycleError(409, "invalid_transition", { status: "cancelled" })
      );

      await submit(wrapper);

      expect(lastToast(store)).toMatchObject({
        type: "error",
        title: "Fehler beim Bearbeiten",
        message: CONFLICT_IN_CANCELLED,
      });
      expect(inlineError(wrapper).exists()).toBe(false);
      expect(wrapper.emitted("reload")).toHaveLength(1);
      expect(wrapper.emitted("saved")).toBeUndefined();
    });
  });

  /**
   * A save with a required field still missing marks that field, besides
   * the toast, and sends nothing. A create checks the whole form, an update
   * the custom fields only.
   */
  describe("a required field still missing", () => {
    const RATING = {
      id: "rating",
      caption: "Bewerten Sie uns",
      inputType: "string",
      usageOptions: { context: "checkout", requiredInCheckout: true },
    };

    function withRating(base) {
      const [item] = base.bookableItems;
      return {
        ...base,
        bookableItems: [
          {
            ...item,
            _bookableUsed: { ...item._bookableUsed, customFields: [RATING] },
          },
        ],
        customFieldDefinitions: [RATING],
        customFieldValues: [],
      };
    }

    function invalidLabels(wrapper) {
      return wrapper
        .findAll(".v-input.error--text label")
        .wrappers.map((label) => label.text().replace(/\s+/g, " "));
    }

    it("marks a missing custom field on a create", async () => {
      const { wrapper, store } = await mountEdit({
        booking: withRating(draft()),
      });
      saveAnswers({ data: {} });

      await submit(wrapper);

      expect(invalidLabels(wrapper)).toEqual(["Bewerten Sie uns *"]);
      expect(ApiBookingService.createBooking).not.toHaveBeenCalled();
      expect(lastToast(store)).toMatchObject({
        title: "Fehlende Angaben",
        type: "error",
      });
    });

    it("marks the missing custom field on an update", async () => {
      const { wrapper } = await mountEdit({ booking: withRating(booking()) });
      saveAnswers({ data: {} });

      await submit(wrapper);

      expect(invalidLabels(wrapper)).toEqual(["Bewerten Sie uns *"]);
      expect(ApiBookingService.updateBooking).not.toHaveBeenCalled();
    });
  });

  /**
   * The end lies after the begin (ECCdigital/tickets#493). The form names a
   * backwards period before the save; the backend refuses it as well.
   */
  describe("a period that ends before it begins", () => {
    const BEGIN = 1_700_000_000_000;
    const ENDS_AFTER_BEGIN = "Die Endzeit muss nach der Startzeit liegen.";

    function periodError(wrapper) {
      return wrapper.find(".booking-period-error");
    }

    it.each([
      ["before the begin", BEGIN - 3_600_000],
      ["at the begin", BEGIN],
    ])(
      "is named at the period and not created when it ends %s",
      async (_, timeEnd) => {
        const { wrapper, store } = await mountEdit({
          booking: { ...draft(), timeBegin: BEGIN, timeEnd },
        });
        saveAnswers({ data: {} });

        expect(periodError(wrapper).text()).toBe(ENDS_AFTER_BEGIN);

        await submit(wrapper);

        expect(ApiBookingService.createBooking).not.toHaveBeenCalled();
        expect(lastToast(store)).toMatchObject({
          title: "Ungültige Endzeit",
          message: ENDS_AFTER_BEGIN,
          type: "error",
        });
      }
    );

    it("is not saved on an existing booking", async () => {
      const { wrapper } = await mountEdit({
        booking: booking({ timeBegin: BEGIN, timeEnd: BEGIN - 3_600_000 }),
      });
      saveAnswers({ data: {} });

      await submit(wrapper);

      expect(ApiBookingService.updateBooking).not.toHaveBeenCalled();
    });

    it("asks for no availability", async () => {
      const { wrapper } = await mountEdit({
        booking: { ...draft(), timeBegin: BEGIN, timeEnd: BEGIN - 3_600_000 },
      });

      await wrapper.vm.validateAllBookableItems();
      await flushPromises();

      expect(ApiCheckoutService.validateCheckoutItem).not.toHaveBeenCalled();
    });

    it("names nothing when the end lies after the begin", async () => {
      const { wrapper } = await mountEdit({ booking: draft() });

      expect(periodError(wrapper).exists()).toBe(false);
    });
  });

  /**
   * The staff books backwards (ECCdigital/tickets#188). The form validates
   * over the self-booking's validation, which refuses a begin in the past;
   * for the staff that is no conflict. The backend names a conflict first.
   */
  describe("the availability of a backwards booking", () => {
    function refusal(data, status = 400) {
      return Object.assign(new Error("refused"), {
        response: { status, data },
      });
    }

    function summary(wrapper) {
      return wrapper.findComponent({ name: "BookingEditSummary" }).text();
    }

    it("adds the bookable's VAT to the net price in the summary", async () => {
      const room = booking().bookableItems[0];
      const { wrapper } = await mountEdit({
        booking: booking({
          bookableItems: [
            {
              ...room,
              _bookableUsed: { ...room._bookableUsed, priceValueAddedTax: 19 },
            },
          ],
        }),
      });

      const text = summary(wrapper).replace(/\s+/g, "");
      expect(text).toContain("Preis(netto)25,00€");
      expect(text).toContain("zzgl.Umsatzsteuer19%4,75€");
      expect(text).toContain("Preis(brutto)29,75€");
    });

    it("shows no conflict for a begin in the past", async () => {
      ApiCheckoutService.validateCheckoutItem.mockRejectedValue(
        refusal({ error: "checkout.time_in_past", checkoutId: "c1" })
      );
      const { wrapper } = await mountEdit({ booking: draft() });

      await wrapper.vm.validateAllBookableItems();
      await flushPromises();

      expect(summary(wrapper)).toContain("Kein Konflikt erkannt");
      expect(wrapper.text()).not.toContain("bereits belegt");
    });

    it("still warns of a conflict", async () => {
      const message = "Raum 1 ist im gewählten Zeitraum nicht verfügbar.";
      ApiCheckoutService.validateCheckoutItem.mockRejectedValue(
        refusal({ error: message }, 409)
      );
      const { wrapper } = await mountEdit({ booking: draft() });

      await wrapper.vm.validateAllBookableItems();
      await flushPromises();

      expect(summary(wrapper)).toContain(message);
      expect(wrapper.text()).toContain("bereits belegt");
    });
  });
  /** The warning of a mail on the blacklist. */
  describe("Blacklist", () => {
    function warning(wrapper) {
      return wrapper.findComponent({
        name: "BlacklistWarningConformationDialog",
      });
    }
    function mailInput(wrapper) {
      return wrapper
        .findAllComponents({ name: "v-text-field" })
        .wrappers.find((field) => field.props("value") === "erika@example.org")
        .find("input");
    }

    it("warns before a manual booking to a mail on the blacklist and saves only when confirmed", async () => {
      const { wrapper } = await mountEdit({ booking: draft() });
      saveAnswers({ data: {} });
      ApiBlacklistService.isBlacklisted.mockResolvedValue(true);

      await submit(wrapper);

      expect(ApiBlacklistService.isBlacklisted).toHaveBeenCalledWith(
        "manualBooking",
        "erika@example.org",
        "tenant-1"
      );
      expect(warning(wrapper).props("open")).toBe(true);
      expect(warning(wrapper).props("addresses")).toEqual([
        "erika@example.org",
      ]);
      expect(ApiBookingService.createBooking).not.toHaveBeenCalled();

      warning(wrapper).vm.$emit("confirm");
      await flushPromises();

      expect(ApiBookingService.createBooking).toHaveBeenCalledTimes(1);
      expect(wrapper.emitted("saved")).toHaveLength(1);
    });

    it("saves nothing when the warning is left", async () => {
      const { wrapper } = await mountEdit({ booking: draft() });
      saveAnswers({ data: {} });
      ApiBlacklistService.isBlacklisted.mockResolvedValue(true);
      await submit(wrapper);

      warning(wrapper).vm.$emit("cancel");
      await flushPromises();

      expect(warning(wrapper).props("open")).toBe(false);
      expect(ApiBookingService.createBooking).not.toHaveBeenCalled();
    });

    it("does not ask again for the mail a booking already has", async () => {
      const { wrapper } = await mountEdit();
      saveAnswers({ data: {} });

      await submit(wrapper);

      expect(ApiBlacklistService.isBlacklisted).not.toHaveBeenCalled();
      expect(ApiBookingService.updateBooking).toHaveBeenCalledTimes(1);
    });

    it("asks for a changed mail of a booking", async () => {
      const { wrapper } = await mountEdit();
      saveAnswers({ data: {} });
      ApiBlacklistService.isBlacklisted.mockResolvedValue(true);
      await mailInput(wrapper).setValue("max@firma.de");

      await submit(wrapper);

      expect(ApiBlacklistService.isBlacklisted).toHaveBeenCalledWith(
        "bookingMail",
        "max@firma.de",
        "tenant-1"
      );
      expect(ApiBookingService.updateBooking).not.toHaveBeenCalled();
    });
  });
});
