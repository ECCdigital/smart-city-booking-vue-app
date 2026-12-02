import { beforeEach, describe, expect, it, vi } from "vitest";
import Vuex from "vuex";
import { mountComponent } from "@tests/unit/support/mount";
import { flushPromises, serverError } from "@tests/unit/support/api";
import toasts from "@/store/modules/toasts";

vi.mock("@/store", () => ({
  default: { getters: { "tenants/currentTenantId": "tenant-1" } },
}));
vi.mock("@/services/api/ApiBookingService", () => ({
  default: {
    generateInvoice: vi.fn(),
    dismissInvoiceNotice: vi.fn(),
  },
}));
vi.mock("@/services/api/ApiGroupBookingService", () => ({
  default: {
    generateGroupInvoice: vi.fn(),
    dismissGroupInvoiceNotice: vi.fn(),
  },
}));

import BookingInvoiceNotice from "@/components/Booking/BookingInvoiceNotice.vue";
import ApiBookingService from "@/services/api/ApiBookingService";
import ApiGroupBookingService from "@/services/api/ApiGroupBookingService";

const RESEND = "Erneut erstellen & versenden";
const RECREATE = "Erneut nur erstellen";
const DISMISS = "Keine neue Rechnung";
const INVOICE = { type: "invoice", name: "RG-1.pdf", timeCreated: 1 };

function booking(overrides = {}) {
  return {
    id: "bk-1",
    tenantId: "tenant-1",
    status: "payment_due",
    paymentProvider: "invoice",
    attachments: [INVOICE],
    invoiceRelevantChangedAt: 2,
    ...overrides,
  };
}

function series(members) {
  return { id: "grp-1", tenantId: "tenant-1", bookings: members };
}

function mountNotice(propsData) {
  const store = new Vuex.Store({ modules: { toasts } });
  return mountComponent(BookingInvoiceNotice, { store, propsData });
}

function notice(wrapper) {
  return wrapper.find('[data-test="booking-invoice-notice"]');
}

function button(wrapper, label) {
  return wrapper
    .findAll("button")
    .wrappers.find((candidate) => candidate.text() === label);
}

/**
 * The notice above Buchungsobjekte that the invoice no longer matches the
 * booking, and the series page's notice for its aggregated invoice.
 */
describe("BookingInvoiceNotice", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("on the booking page", () => {
    it("stands as a region named by its heading, with three actions", () => {
      const wrapper = mountNotice({ booking: booking() });

      const region = notice(wrapper);
      expect(region.element.tagName).toBe("SECTION");
      expect(region.attributes("role")).toBeUndefined();
      expect(
        wrapper.find(`#${region.attributes("aria-labelledby")}`).text()
      ).toBe("Die Rechnung passt nicht mehr zur Buchung");
      expect(region.findAll("button").wrappers.map((b) => b.text())).toEqual([
        RESEND,
        RECREATE,
        DISMISS,
      ]);
    });

    it("offers no mail once the booking is paid", () => {
      const wrapper = mountNotice({
        booking: booking({ status: "confirmed" }),
      });

      expect(
        notice(wrapper)
          .findAll("button")
          .wrappers.map((b) => b.text())
      ).toEqual([RECREATE, DISMISS]);
    });

    it("adds that the old amount is settled once paid, and only then", () => {
      const PAID =
        "Die Rechnung mit dem vorherigen Betrag wurde bereits beglichen.";
      const paid = mountNotice({ booking: booking({ status: "confirmed" }) });
      expect(notice(paid).text()).toContain(
        `nachdem die Rechnung erstellt wurde. ${PAID}`
      );

      const unpaid = mountNotice({ booking: booking() });
      expect(notice(unpaid).text()).not.toContain(PAID);
    });

    it("does not stand without an invoice or without a change", () => {
      expect(
        notice(mountNotice({ booking: booking({ attachments: [] }) })).exists()
      ).toBe(false);
      expect(
        notice(
          mountNotice({
            booking: booking({ invoiceRelevantChangedAt: undefined }),
          })
        ).exists()
      ).toBe(false);
    });

    it("creates the invoice with and without the mail and asks for a reload", async () => {
      ApiBookingService.generateInvoice.mockResolvedValue({ success: true });
      const wrapper = mountNotice({ booking: booking() });

      await button(wrapper, RESEND).trigger("click");
      await flushPromises();
      await button(wrapper, RECREATE).trigger("click");
      await flushPromises();

      expect(ApiBookingService.generateInvoice.mock.calls).toEqual([
        ["bk-1", true],
        ["bk-1", false],
      ]);
      expect(wrapper.emitted("reload")).toHaveLength(2);
    });

    it("asks a series member for single or aggregated first", async () => {
      const wrapper = mountNotice({
        booking: booking(),
        groupBooking: series([booking(), booking({ id: "bk-2" })]),
      });

      await button(wrapper, RESEND).trigger("click");
      await flushPromises();

      expect(ApiBookingService.generateInvoice).not.toHaveBeenCalled();
      expect(document.querySelector(".v-dialog--active")).not.toBeNull();
    });

    it("dismisses, then keeps the focus in place and announces it", async () => {
      ApiBookingService.dismissInvoiceNotice.mockResolvedValue({});
      const wrapper = mountNotice({ booking: booking() });

      await button(wrapper, DISMISS).trigger("click");
      await flushPromises();
      expect(ApiBookingService.dismissInvoiceNotice).toHaveBeenCalledWith(
        "bk-1"
      );
      expect(wrapper.emitted("reload")).toHaveLength(1);

      await wrapper.setProps({
        booking: booking({ invoiceNoticeDismissedAt: 3 }),
      });
      await flushPromises();

      expect(notice(wrapper).exists()).toBe(false);
      expect(document.activeElement).toBe(
        wrapper.find(".booking-action-notice").element
      );
      expect(wrapper.find('[role="status"]').text()).toBe(
        "Hinweis ausgeblendet. Die bestehende Rechnung bleibt, wie sie ist."
      );
    });

    it("keeps the notice and shows the error when the dismissal fails", async () => {
      ApiBookingService.dismissInvoiceNotice.mockRejectedValue(serverError());
      const wrapper = mountNotice({ booking: booking() });

      await button(wrapper, DISMISS).trigger("click");
      await flushPromises();

      expect(notice(wrapper).exists()).toBe(true);
      expect(wrapper.find(".v-alert").exists()).toBe(true);
      expect(wrapper.find('[role="status"]').text()).toBe("");
    });
  });

  describe("on the series page", () => {
    it("stands when a member changed after the aggregated invoice", () => {
      const wrapper = mountNotice({
        groupBooking: series([
          booking(),
          booking({ id: "bk-2", invoiceRelevantChangedAt: undefined }),
        ]),
      });

      expect(notice(wrapper).text()).toContain(
        "Die Sammelrechnung passt nicht mehr zur Gruppenbuchung"
      );
    });

    it("offers no mail once every member is paid", () => {
      const wrapper = mountNotice({
        groupBooking: series([
          booking({ status: "confirmed" }),
          booking({ id: "bk-2", status: "confirmed" }),
        ]),
      });

      expect(button(wrapper, RESEND)).toBeUndefined();
      expect(button(wrapper, RECREATE)).toBeDefined();
    });

    it("still offers the mail while one member is unpaid", () => {
      const wrapper = mountNotice({
        groupBooking: series([
          booking({ status: "confirmed" }),
          booking({ id: "bk-2" }),
        ]),
      });

      expect(button(wrapper, RESEND)).toBeDefined();
    });

    it("does not stand while no member changed", () => {
      const wrapper = mountNotice({
        groupBooking: series([
          booking({ invoiceRelevantChangedAt: undefined }),
          booking({ id: "bk-2", invoiceRelevantChangedAt: undefined }),
        ]),
      });

      expect(notice(wrapper).exists()).toBe(false);
    });

    it("creates the aggregated invoice and dismisses for the series", async () => {
      ApiGroupBookingService.generateGroupInvoice.mockResolvedValue({
        success: true,
      });
      ApiGroupBookingService.dismissGroupInvoiceNotice.mockResolvedValue({});
      const wrapper = mountNotice({
        groupBooking: series([booking(), booking({ id: "bk-2" })]),
      });

      await button(wrapper, RECREATE).trigger("click");
      await flushPromises();
      await button(wrapper, DISMISS).trigger("click");
      await flushPromises();

      expect(ApiGroupBookingService.generateGroupInvoice).toHaveBeenCalledWith(
        undefined,
        "grp-1",
        false
      );
      expect(
        ApiGroupBookingService.dismissGroupInvoiceNotice
      ).toHaveBeenCalledWith(undefined, "grp-1");
      expect(wrapper.emitted("reload")).toHaveLength(2);
    });
  });
});
