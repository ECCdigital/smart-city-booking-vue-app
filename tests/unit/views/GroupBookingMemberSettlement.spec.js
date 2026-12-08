import { beforeEach, describe, expect, it, vi } from "vitest";
import Vue from "vue";
import Vuex from "vuex";
import { mountComponent } from "@tests/unit/support/mount";
import { flushPromises } from "@tests/unit/support/api";
import toasts from "@/store/modules/toasts";

vi.mock("@/store", () => ({
  default: { getters: { "tenants/currentTenantId": "tenant-1" } },
}));
vi.mock("@/utils/tenantMembership", () => ({
  isTenantMember: vi.fn(() => true),
}));
vi.mock("@/services/permissions/BookingPermissionService", () => ({
  default: {
    allowRead: vi.fn(() => true),
    allowUpdate: vi.fn(() => true),
    allowTransition: vi.fn(() => true),
    allowDelete: vi.fn(() => true),
    allowReadAny: vi.fn(() => true),
    allowReprint: vi.fn(() => true),
    allowReviewProof: vi.fn(() => true),
  },
}));
vi.mock("@/services/api/ApiBookingService", () => ({
  default: { getCancellationRefundPreview: vi.fn() },
}));
vi.mock("@/services/api/ApiGroupBookingService", () => ({
  default: {
    getGroupBooking: vi.fn(),
    getCancellationRefundPreview: vi.fn(),
  },
}));
vi.mock("@/layouts/Admin.vue", () => ({
  default: {
    name: "AdminLayout",
    props: ["title", "scrollBody"],
    render(h) {
      return h("div", [
        h("div", { class: "admin-layout-header" }, this.$slots["page-header"]),
        h("div", { class: "admin-layout-body" }, this.$slots.default),
      ]);
    },
  },
}));

import GroupBookingPage from "@/views/GroupBookingPage.vue";
import ApiGroupBookingService from "@/services/api/ApiGroupBookingService";

function member(overrides = {}) {
  return {
    id: "bk-1",
    tenantId: "tenant-1",
    name: "Erika Muster",
    mail: "erika@example.org",
    timeCreated: 1_700_000_000_000,
    timeBegin: new Date(2026, 2, 10, 10, 0).getTime(),
    timeEnd: new Date(2026, 2, 10, 12, 0).getTime(),
    bookableItems: [{ _bookableUsed: { title: "Raum 1" } }],
    priceEur: 25,
    status: "requested",
    paymentMethod: "CASH",
    paymentProvider: "manual",
    attachments: [],
    ...overrides,
  };
}

async function mountLoaded(bookings) {
  ApiGroupBookingService.getGroupBooking.mockResolvedValue({
    data: {
      id: "grp-1",
      tenantId: "tenant-1",
      timeCreated: new Date(2026, 2, 1, 9, 0).getTime(),
      bookingIds: bookings.map((b) => b.id),
      bookings,
    },
  });
  const store = new Vuex.Store({
    modules: {
      toasts,
      tenants: {
        namespaced: true,
        getters: {
          currentTenantId: () => "tenant-1",
          tenants: () => [{ id: "tenant-1", name: "Dev Tenant" }],
          currentTenant: () => ({ id: "tenant-1", name: "Dev Tenant" }),
        },
      },
    },
  });
  const route = Vue.observable({
    name: "group-booking-details",
    fullPath: "/group-bookings/grp-1?tenant=tenant-1",
    params: { groupBookingId: "grp-1" },
    query: { tenant: "tenant-1" },
  });
  const wrapper = mountComponent(GroupBookingPage, {
    store,
    mocks: {
      $route: route,
      $router: { push: vi.fn(() => Promise.resolve()), back: vi.fn() },
    },
  });
  await flushPromises();
  // The tenant watcher decides one macrotask later.
  await flushPromises();
  await wrapper.vm.$nextTick();
  return wrapper;
}

/** A member's chips of refund and remaining payment, as in the list. */
describe("GroupBookingPage member settlement chips", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("marks a member's open remaining payment beside its state", async () => {
    const wrapper = await mountLoaded([
      member({
        id: "bk-1",
        status: "cancelled",
        cancellationRefund: {
          cancelledFrom: "payment_due",
          cancellationFeeEur: 10,
          paymentState: "open",
        },
      }),
      member({ id: "bk-2" }),
    ]);

    const rows = wrapper.findAll(".group-booking-page__member");
    expect(rows.length).toBe(2);
    expect(rows.at(0).text()).toContain("Restzahlung offen");
    expect(rows.at(1).text()).not.toContain("Restzahlung");
  });
});
