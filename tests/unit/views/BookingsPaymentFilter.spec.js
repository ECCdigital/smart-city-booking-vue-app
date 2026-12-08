import { beforeEach, describe, expect, it, vi } from "vitest";
import Vuex from "vuex";
import { mountComponent } from "@tests/unit/support/mount";
import { flushPromises } from "@tests/unit/support/api";
import toasts from "@/store/modules/toasts";
import { filterCard, openFilterCard } from "@tests/unit/support/search";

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
    getCancellationRefundPreview: vi.fn(),
  },
}));
vi.mock("@/services/api/ApiGroupBookingService", () => ({
  default: {
    getGroupBookings: vi.fn(),
    getCancellationRefundPreview: vi.fn(),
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

async function mountBookings(bookings) {
  ApiBookingService.getBookings.mockResolvedValue({ data: bookings });
  ApiGroupBookingService.getGroupBookings.mockResolvedValue({ data: [] });
  ApiWorkflowService.getWorkflowStates.mockResolvedValue({ active: false });
  ApiWorkflowService.getBacklog.mockResolvedValue([]);
  ApiBookingService.getCancellationRefundPreview.mockResolvedValue({});

  const store = new Vuex.Store({
    modules: {
      toasts,
      loading: {
        namespaced: true,
        getters: { isLoading: () => false },
        actions: { start() {}, stop() {} },
      },
      tenants: {
        namespaced: true,
        getters: { currentTenantId: () => "tenant-1" },
      },
      userPreferences: {
        namespaced: true,
        getters: { shouldSkipStatusConfirmation: () => () => false },
        actions: { loadSkipStatusConfirmations() {} },
      },
    },
  });
  const wrapper = mountComponent(Bookings, {
    store,
    mocks: {
      $route: { query: {} },
      $router: {
        push: vi.fn(() => Promise.resolve()),
        replace: vi.fn(() => Promise.resolve()),
      },
    },
  });
  await flushPromises();
  await wrapper.vm.$nextTick();
  return wrapper;
}

function tableIds(wrapper) {
  return wrapper
    .findComponent({ name: "BookingTable" })
    .props("bookings")
    .map((item) => item.id);
}

/** Toggles the row `label` in the section „Restzahlung“ of the open card. */
async function toggleInPaymentSection(wrapper, label) {
  const rows = Array.from(
    filterCard().querySelectorAll("[data-test='filter-row']")
  ).filter((el) => el.textContent.trim() === label);
  // „offen“ is in the refund section too; the payment section comes after it.
  rows[rows.length - 1].click();
  await wrapper.vm.$nextTick();
}

/**
 * The filter of the remaining payment („Restzahlung“), like the refund
 * filter: offen and erhalten, for the Reichweite *any* only.
 */
describe("the remaining payment filter of the booking list", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    BookingPermissionService.allowReadAny.mockReturnValue(true);
  });

  it("keeps only the bookings whose remaining payment is open", async () => {
    const wrapper = await mountBookings(withPayments());

    const card = await openFilterCard(wrapper);
    expect(card.textContent).toContain("Restzahlung");
    await toggleInPaymentSection(wrapper, "offen");

    expect(tableIds(wrapper)).toEqual(["bk-due"]);
  });

  it("keeps only the bookings whose remaining payment came in", async () => {
    const wrapper = await mountBookings(withPayments());

    await openFilterCard(wrapper);
    await toggleInPaymentSection(wrapper, "erhalten");

    expect(tableIds(wrapper)).toEqual(["bk-received"]);
  });

  it("is not offered under the Reichweite own", async () => {
    BookingPermissionService.allowReadAny.mockReturnValue(false);
    const wrapper = await mountBookings(withPayments());

    const card = await openFilterCard(wrapper);

    expect(card.textContent).not.toContain("Restzahlung");
  });
});
