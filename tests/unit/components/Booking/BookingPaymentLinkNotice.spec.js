import { beforeEach, describe, expect, it, vi } from "vitest";
import Vuex from "vuex";
import { mountComponent } from "@tests/unit/support/mount";
import {
  flushPromises,
  lifecycleError,
  serverError,
} from "@tests/unit/support/api";
import toasts from "@/store/modules/toasts";

vi.mock("@/store", () => ({
  default: { getters: { "tenants/currentTenantId": "tenant-1" } },
}));
vi.mock("@/services/api/ApiBookingService", () => ({
  default: {
    sendPaymentLink: vi.fn(),
    dismissPaymentLinkNotice: vi.fn(),
  },
}));

vi.mock("@/services/api/ApiGroupBookingService", () => ({
  default: {
    sendGroupPaymentLink: vi.fn(),
    dismissGroupPaymentLinkNotice: vi.fn(),
  },
}));

import BookingPaymentLinkNotice from "@/components/Booking/BookingPaymentLinkNotice.vue";
import ApiBookingService from "@/services/api/ApiBookingService";
import ApiGroupBookingService from "@/services/api/ApiGroupBookingService";

const SEND = "Geänderten Link versenden";
const DISMISS = "Nicht versenden";

function booking(overrides = {}) {
  return {
    id: "bk-1",
    tenantId: "tenant-1",
    status: "payment_due",
    paymentProvider: "giroCockpit",
    priceEur: 30,
    paymentLinkSentAt: 1,
    priceChangedAt: 2,
    ...overrides,
  };
}

function mountNotice(overrides) {
  const store = new Vuex.Store({ modules: { toasts } });
  return mountComponent(BookingPaymentLinkNotice, {
    store,
    propsData: { booking: booking(overrides) },
  });
}

function notice(wrapper) {
  return wrapper.find('[data-test="booking-payment-link-notice"]');
}

function button(wrapper, label) {
  return wrapper
    .findAll("button")
    .wrappers.find((candidate) => candidate.text() === label);
}

/**
 * The notice above Buchungsobjekte that the payment link changed: the price
 * of a booking awaiting payment over a link changed after the link went out.
 */
describe("BookingPaymentLinkNotice", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("stands as a region named by its heading, with two actions", () => {
    const wrapper = mountNotice();

    const region = notice(wrapper);
    expect(region.element.tagName).toBe("SECTION");
    expect(
      wrapper.find(`#${region.attributes("aria-labelledby")}`).text()
    ).toBe("Der Zahlungslink für die Buchung hat sich geändert");
    expect(region.text()).toContain(
      "Der Gesamtpreis der Buchung wurde geändert, bitte versenden Sie den angepassten Zahlungslink."
    );
    expect(region.findAll("button").wrappers.map((b) => b.text())).toEqual([
      SEND,
      DISMISS,
    ]);
  });

  it("does not stand for an invoice, once paid, or without a price change", () => {
    expect(notice(mountNotice({ paymentProvider: "invoice" })).exists()).toBe(
      false
    );
    expect(notice(mountNotice({ status: "confirmed" })).exists()).toBe(false);
    expect(notice(mountNotice({ priceChangedAt: undefined })).exists()).toBe(
      false
    );
  });

  it("sends the changed link, then announces it and keeps the focus in place", async () => {
    ApiBookingService.sendPaymentLink.mockResolvedValue({});
    const wrapper = mountNotice();

    await button(wrapper, SEND).trigger("click");
    await flushPromises();
    expect(ApiBookingService.sendPaymentLink).toHaveBeenCalledWith("bk-1");
    expect(wrapper.emitted("reload")).toHaveLength(1);

    await wrapper.setProps({ booking: booking({ paymentLinkSentAt: 3 }) });
    await flushPromises();

    expect(notice(wrapper).exists()).toBe(false);
    expect(document.activeElement).toBe(wrapper.element);
    expect(wrapper.find('[role="status"]').text()).toBe(
      "Der angepasste Zahlungslink wurde versendet."
    );
  });

  it("hides the notice on Nicht versenden", async () => {
    ApiBookingService.dismissPaymentLinkNotice.mockResolvedValue({});
    const wrapper = mountNotice();

    await button(wrapper, DISMISS).trigger("click");
    await flushPromises();

    expect(ApiBookingService.dismissPaymentLinkNotice).toHaveBeenCalledWith(
      "bk-1"
    );
    expect(wrapper.emitted("reload")).toHaveLength(1);
  });

  it("keeps the notice and shows the error when sending fails", async () => {
    ApiBookingService.sendPaymentLink.mockRejectedValue(serverError());
    const wrapper = mountNotice();

    await button(wrapper, SEND).trigger("click");
    await flushPromises();

    expect(notice(wrapper).exists()).toBe(true);
    expect(notice(wrapper).find(".v-alert").exists()).toBe(true);
    expect(wrapper.find('[role="status"]').text()).toBe("");
  });

  it("names a refused send in words and asks for a reload", async () => {
    ApiBookingService.sendPaymentLink.mockRejectedValue(
      lifecycleError(409, "no_payment_link", { bookingId: "bk-1" })
    );
    const wrapper = mountNotice();

    await button(wrapper, SEND).trigger("click");
    await flushPromises();

    expect(notice(wrapper).find(".v-alert").text()).toBe(
      "Für diese Buchung gibt es keinen Zahlungslink."
    );
    expect(wrapper.emitted("reload")).toHaveLength(1);
  });

  describe("for a booking of a series", () => {
    const SEND_SERIES = "Geänderten Link für die gesamte Serie versenden";

    function mountMember(members) {
      const store = new Vuex.Store({ modules: { toasts } });
      return mountComponent(BookingPaymentLinkNotice, {
        store,
        propsData: {
          booking: booking(),
          groupBooking: {
            id: "grp-1",
            tenantId: "tenant-1",
            bookings: members,
          },
        },
      });
    }

    it("offers to send the series' link where the whole series pays over it", () => {
      const wrapper = mountMember([booking(), booking({ id: "bk-2" })]);

      expect(notice(wrapper).text()).toContain(
        "Der Zahlungslink für die Buchung hat sich geändert"
      );
      expect(
        notice(wrapper)
          .findAll("button")
          .wrappers.map((b) => b.text())
      ).toEqual([SEND, SEND_SERIES, DISMISS]);
    });

    it("does not offer it while a member pays otherwise", () => {
      const wrapper = mountMember([
        booking(),
        booking({ id: "bk-2", status: "confirmed" }),
      ]);

      expect(button(wrapper, SEND_SERIES)).toBeUndefined();
    });

    it("sends the series' link and announces it", async () => {
      ApiGroupBookingService.sendGroupPaymentLink.mockResolvedValue({});
      const wrapper = mountMember([booking(), booking({ id: "bk-2" })]);

      await button(wrapper, SEND_SERIES).trigger("click");
      await flushPromises();
      expect(ApiGroupBookingService.sendGroupPaymentLink).toHaveBeenCalledWith(
        undefined,
        "grp-1"
      );
      expect(ApiBookingService.sendPaymentLink).not.toHaveBeenCalled();
      expect(wrapper.emitted("reload")).toHaveLength(1);

      await wrapper.setProps({ booking: booking({ paymentLinkSentAt: 3 }) });
      await flushPromises();

      expect(wrapper.find('[role="status"]').text()).toBe(
        "Der angepasste Zahlungslink für die gesamte Serie wurde versendet."
      );
    });
  });

  describe("on the series page", () => {
    function mountSeries(members) {
      const store = new Vuex.Store({ modules: { toasts } });
      return mountComponent(BookingPaymentLinkNotice, {
        store,
        propsData: {
          groupBooking: {
            id: "grp-1",
            tenantId: "tenant-1",
            bookings: members,
          },
        },
      });
    }

    it("stands for the Serienbuchung when a member's price changed", () => {
      const wrapper = mountSeries([
        booking(),
        booking({ id: "bk-2", priceChangedAt: undefined }),
      ]);

      expect(notice(wrapper).text()).toContain(
        "Der Zahlungslink für die Serienbuchung hat sich geändert"
      );
      expect(notice(wrapper).text()).toContain(
        "Der Gesamtpreis der Serienbuchung wurde geändert"
      );
    });

    it("does not stand while a member pays otherwise or no price changed", () => {
      expect(
        notice(
          mountSeries([booking(), booking({ id: "bk-2", status: "confirmed" })])
        ).exists()
      ).toBe(false);
      expect(
        notice(
          mountSeries([
            booking({ priceChangedAt: undefined }),
            booking({ id: "bk-2", priceChangedAt: undefined }),
          ])
        ).exists()
      ).toBe(false);
    });

    it("sends and dismisses for the series", async () => {
      ApiGroupBookingService.sendGroupPaymentLink.mockResolvedValue({});
      ApiGroupBookingService.dismissGroupPaymentLinkNotice.mockResolvedValue(
        {}
      );
      const wrapper = mountSeries([booking(), booking({ id: "bk-2" })]);

      await button(wrapper, SEND).trigger("click");
      await flushPromises();
      await button(wrapper, DISMISS).trigger("click");
      await flushPromises();

      expect(ApiGroupBookingService.sendGroupPaymentLink).toHaveBeenCalledWith(
        undefined,
        "grp-1"
      );
      expect(
        ApiGroupBookingService.dismissGroupPaymentLinkNotice
      ).toHaveBeenCalledWith(undefined, "grp-1");
      expect(ApiBookingService.sendPaymentLink).not.toHaveBeenCalled();
      expect(wrapper.emitted("reload")).toHaveLength(2);
    });
  });
});
