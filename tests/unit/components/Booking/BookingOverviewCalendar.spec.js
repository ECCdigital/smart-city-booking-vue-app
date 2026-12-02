import { beforeEach, describe, expect, it, vi } from "vitest";

const userState = { data: null };

vi.mock("@/store/modules/user", () => ({
  default: { state: userState },
}));

vi.mock("@/store", () => ({
  default: { getters: { "tenants/currentTenantId": "tenant-1" } },
}));

const BookingOverviewCalendar = (
  await import("@/components/Booking/BookingOverviewCalendar.vue")
).default;
const BookingPermissionService = (
  await import("@/services/permissions/BookingPermissionService")
).default;

const USER_ID = "user-1";

function booking(overrides = {}) {
  return {
    id: "bk-1",
    status: "confirmed",
    timeBegin: "2026-12-01T10:00:00.000Z",
    timeEnd: "2026-12-01T11:00:00.000Z",
    bookableItems: [],
    ...overrides,
  };
}

/** The events of the calendar for `bookings`, as the component builds them. */
function eventsOf(bookings) {
  return BookingOverviewCalendar.computed.events.call({
    bookings,
    getBookingTitle: () => "",
  });
}

/**
 * „Buchung löschen“ in the calendar asks `allowDelete` with the selected
 * event: with `deleteOwn` it reads the owner off it, so the event carries
 * `assignedUserId` as the booking in the list does.
 */
describe("BookingOverviewCalendar", () => {
  beforeEach(() => {
    userState.data = {
      user: { id: USER_ID },
      permissions: {
        instanceOwner: false,
        tenants: [
          {
            tenantId: "tenant-1",
            isOwner: false,
            manageBookings: { deleteOwn: true },
          },
        ],
      },
    };
  });

  it("offers the delete of an own booking with deleteOwn alone", () => {
    const [event] = eventsOf([booking({ assignedUserId: USER_ID })]);

    expect(event.assignedUserId).toBe(USER_ID);
    expect(BookingPermissionService.allowDelete(event)).toBe(true);
  });

  it("offers no delete of a foreign booking with deleteOwn alone", () => {
    const [event] = eventsOf([booking({ assignedUserId: "someone-else" })]);

    expect(BookingPermissionService.allowDelete(event)).toBe(false);
  });
});
