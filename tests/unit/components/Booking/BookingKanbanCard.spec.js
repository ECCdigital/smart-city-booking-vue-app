import { describe, expect, it, vi } from "vitest";
import { mountComponent } from "@tests/unit/support/mount";

vi.mock("@/services/permissions/BookingPermissionService", () => ({
  default: {
    allowRead: vi.fn(() => true),
    allowUpdate: vi.fn(() => false),
    allowDelete: vi.fn(() => false),
    allowTransition: vi.fn(() => false),
  },
}));

import BookingKanbanCard from "@/components/Booking/BookingKanbanCard.vue";

function mountCard(bookingItem) {
  return mountComponent(BookingKanbanCard, {
    propsData: {
      element: { id: bookingItem.id, added: Date.now(), bookingItem },
      backlog: true,
    },
  });
}

/** The kanban card marks refund and remaining payment as the list does. */
describe("BookingKanbanCard", () => {
  it("marks an open remaining payment beside Storniert", () => {
    const wrapper = mountCard({
      id: "bk-1",
      status: "cancelled",
      priceEur: 40,
      cancellationRefund: {
        cancelledFrom: "payment_due",
        cancellationFeeEur: 10,
        paymentState: "open",
      },
    });

    expect(wrapper.text()).toContain("Storniert");
    expect(wrapper.text()).toContain("Restzahlung offen");
  });

  it("has no such chip without a settlement state", () => {
    const wrapper = mountCard({
      id: "bk-2",
      status: "requested",
      priceEur: 40,
    });

    expect(wrapper.text()).not.toContain("Restzahlung");
    expect(wrapper.text()).not.toContain("Rückerstattung");
  });
});
