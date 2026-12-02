import { beforeEach, describe, expect, it, vi } from "vitest";

const userState = { data: null };
const storeState = { currentTenantId: null };

vi.mock("@/store/modules/user", () => ({
  default: { state: userState },
}));

vi.mock("@/store", () => ({
  default: {
    getters: {
      get "tenants/currentTenantId"() {
        return storeState.currentTenantId;
      },
    },
  },
}));

const BookingPermissionService = (
  await import("@/services/permissions/BookingPermissionService")
).default;

const USER_ID = "user-1";
const TENANT_ID = "tenant-1";

function signIn({ instanceOwner = false, tenants = [] } = {}) {
  userState.data = {
    user: { id: USER_ID },
    permissions: { instanceOwner, tenants },
  };
}

function membership(manageBookings = {}, overrides = {}) {
  return { tenantId: TENANT_ID, isOwner: false, manageBookings, ...overrides };
}

/**
 * `allowReprint` mirrors the backend's `booking.reprint` right (its
 * authorization table: own → signed in, any → `manageBookings.updateAny`):
 * whoever placed the booking may reissue its receipts, and so may anyone
 * who may edit every booking of the tenant (spec E8).
 */
describe("BookingPermissionService", () => {
  beforeEach(() => {
    userState.data = null;
    storeState.currentTenantId = TENANT_ID;
  });

  describe("allowReprint", () => {
    const own = { id: "bk-1", assignedUserId: USER_ID };
    const foreign = { id: "bk-2", assignedUserId: "someone-else" };

    it("lets the instance owner and the tenant owner through", () => {
      signIn({ instanceOwner: true });
      expect(BookingPermissionService.allowReprint(foreign)).toBe(true);

      signIn({ tenants: [membership({}, { isOwner: true })] });
      expect(BookingPermissionService.allowReprint(foreign)).toBe(true);
    });

    it("lets the booking's own user through without any role", () => {
      signIn({ tenants: [membership({})] });
      expect(BookingPermissionService.allowReprint(own)).toBe(true);
      expect(BookingPermissionService.allowReprint(foreign)).toBe(false);
    });

    it("lets updateAny through on a foreign booking, updateOwn not", () => {
      signIn({ tenants: [membership({ updateAny: true })] });
      expect(BookingPermissionService.allowReprint(foreign)).toBe(true);

      signIn({ tenants: [membership({ updateOwn: true })] });
      expect(BookingPermissionService.allowReprint(foreign)).toBe(false);
    });

    it("returns false without a membership for the current tenant", () => {
      signIn({ tenants: [membership({ updateAny: true }, { tenantId: "x" })] });
      expect(BookingPermissionService.allowReprint(own)).toBe(false);
    });
  });

  /**
   * `allowRead` mirrors the backend's read right: whoever placed the booking
   * may open it, and so may anyone with `manageBookings.readAny`.
   */
  describe("allowRead", () => {
    const own = { id: "bk-1", assignedUserId: USER_ID };
    const foreign = { id: "bk-2", assignedUserId: "someone-else" };

    it("lets the instance owner and the tenant owner through", () => {
      signIn({ instanceOwner: true });
      expect(BookingPermissionService.allowRead(foreign)).toBe(true);

      signIn({ tenants: [membership({}, { isOwner: true })] });
      expect(BookingPermissionService.allowRead(foreign)).toBe(true);
    });

    it("lets the booking's own user through without any role", () => {
      signIn({ tenants: [membership({})] });
      expect(BookingPermissionService.allowRead(own)).toBe(true);
      expect(BookingPermissionService.allowRead(foreign)).toBe(false);
    });

    it("lets readAny through on a foreign booking, updateOwn not", () => {
      signIn({ tenants: [membership({ readAny: true })] });
      expect(BookingPermissionService.allowRead(foreign)).toBe(true);

      signIn({ tenants: [membership({ updateOwn: true })] });
      expect(BookingPermissionService.allowRead(foreign)).toBe(false);
    });

    it("returns false without a membership for the current tenant", () => {
      signIn({ tenants: [membership({ readAny: true }, { tenantId: "x" })] });
      expect(BookingPermissionService.allowRead(own)).toBe(false);
    });
  });
  /**
   * `allowTransition` mirrors the backend's rights for the transitions
   * (`booking.commit`, `pay`, `reject`, `acceptWithdrawal`, `update` for
   * reinstate, and the same on `groupBooking`): `manageBookings.updateAny`
   * only, with no variant for the own booking - `updateOwn` does not open
   * them (#836, #837).
   */
  describe("allowTransition", () => {
    it("lets the instance owner and the tenant owner through", () => {
      signIn({ instanceOwner: true });
      expect(BookingPermissionService.allowTransition()).toBe(true);

      signIn({ tenants: [membership({}, { isOwner: true })] });
      expect(BookingPermissionService.allowTransition()).toBe(true);
    });

    it("lets updateAny through, updateOwn not", () => {
      signIn({ tenants: [membership({ updateAny: true })] });
      expect(BookingPermissionService.allowTransition()).toBe(true);

      signIn({ tenants: [membership({ updateOwn: true })] });
      expect(BookingPermissionService.allowTransition()).toBe(false);
    });

    it("returns false without a membership for the current tenant", () => {
      signIn({ tenants: [membership({ updateAny: true }, { tenantId: "x" })] });
      expect(BookingPermissionService.allowTransition()).toBe(false);
    });
  });

  /**
   * `allowReadAny` is the Reichweite of GLOSSARY.md: *any* for the instance
   * owner, the tenant owner and `manageBookings.readAny`, *own* for every
   * other member. It decides only how a 404 on the Buchungsseite is worded.
   */
  describe("allowReadAny", () => {
    it("lets the instance owner and the tenant owner through", () => {
      signIn({ instanceOwner: true });
      expect(BookingPermissionService.allowReadAny()).toBe(true);

      signIn({ tenants: [membership({}, { isOwner: true })] });
      expect(BookingPermissionService.allowReadAny()).toBe(true);
    });

    it("lets readAny through, a member without it not", () => {
      signIn({ tenants: [membership({ readAny: true })] });
      expect(BookingPermissionService.allowReadAny()).toBe(true);

      signIn({ tenants: [membership({ updateAny: true })] });
      expect(BookingPermissionService.allowReadAny()).toBe(false);
    });

    it("returns false without a membership for the current tenant", () => {
      signIn({ tenants: [membership({ readAny: true }, { tenantId: "x" })] });
      expect(BookingPermissionService.allowReadAny()).toBe(false);
    });
  });

  /**
   * `allowDelete` mirrors the backend's `booking.delete` (own →
   * `manageBookings.deleteOwn`, any → `manageBookings.deleteAny`) and holds
   * in every state - the confirmation warns, the state does not block.
   */
  describe("allowDelete", () => {
    const STATES = [
      "requested",
      "payment_due",
      "confirmed",
      "rejected",
      "cancelled",
      "withdrawn",
    ];
    const own = (status) => ({ id: "bk-1", status, assignedUserId: USER_ID });
    const foreign = (status) => ({ id: "bk-2", status, assignedUserId: "x" });

    it.each(STATES)(
      "lets deleteAny, the tenant owner and the instance owner delete a foreign %s booking",
      (status) => {
        signIn({ tenants: [membership({ deleteAny: true })] });
        expect(BookingPermissionService.allowDelete(foreign(status))).toBe(
          true
        );

        signIn({ tenants: [membership({}, { isOwner: true })] });
        expect(BookingPermissionService.allowDelete(foreign(status))).toBe(
          true
        );

        signIn({ instanceOwner: true });
        expect(BookingPermissionService.allowDelete(foreign(status))).toBe(
          true
        );
      }
    );

    it.each(STATES)("lets deleteOwn delete an own %s booking", (status) => {
      signIn({ tenants: [membership({ deleteOwn: true })] });

      expect(BookingPermissionService.allowDelete(own(status))).toBe(true);
    });

    it("refuses deleteOwn a booking of someone else", () => {
      signIn({ tenants: [membership({ deleteOwn: true })] });

      expect(BookingPermissionService.allowDelete(foreign("requested"))).toBe(
        false
      );
    });

    it("refuses a member without a delete right", () => {
      signIn({ tenants: [membership({ readAny: true })] });

      expect(BookingPermissionService.allowDelete(own("requested"))).toBe(
        false
      );
    });
  });

  /** A whole series takes `deleteAny`: the backend's `groupBooking.delete` has no `own`. */
  describe("allowDeleteAny", () => {
    it("answers deleteAny, the tenant owner and the instance owner", () => {
      signIn({ tenants: [membership({ deleteAny: true })] });
      expect(BookingPermissionService.allowDeleteAny()).toBe(true);

      signIn({ tenants: [membership({}, { isOwner: true })] });
      expect(BookingPermissionService.allowDeleteAny()).toBe(true);

      signIn({ instanceOwner: true });
      expect(BookingPermissionService.allowDeleteAny()).toBe(true);
    });

    it("refuses deleteOwn alone", () => {
      signIn({ tenants: [membership({ deleteOwn: true })] });

      expect(BookingPermissionService.allowDeleteAny()).toBe(false);
    });
  });

  /**
   * The backend's `ownerAfterEdit`: a corrected first mail never hands a
   * booking to its editor who may delete their own bookings only.
   */
  describe("mayTakeOverByMail", () => {
    it("refuses the editor's own address with deleteOwn alone", () => {
      signIn({ tenants: [membership({ updateAny: true, deleteOwn: true })] });

      expect(BookingPermissionService.mayTakeOverByMail(USER_ID)).toBe(false);
    });

    it("lets another address through", () => {
      signIn({ tenants: [membership({ updateAny: true, deleteOwn: true })] });

      expect(
        BookingPermissionService.mayTakeOverByMail("max@example.test")
      ).toBe(true);
    });

    it("lets the own address through with deleteAny, as tenant owner and as instance owner", () => {
      signIn({ tenants: [membership({ deleteAny: true })] });
      expect(BookingPermissionService.mayTakeOverByMail(USER_ID)).toBe(true);

      signIn({ tenants: [membership({}, { isOwner: true })] });
      expect(BookingPermissionService.mayTakeOverByMail(USER_ID)).toBe(true);

      signIn({ instanceOwner: true });
      expect(BookingPermissionService.mayTakeOverByMail(USER_ID)).toBe(true);
    });

    it("lets the own address through without any delete right", () => {
      signIn({ tenants: [membership({ updateAny: true })] });

      expect(BookingPermissionService.mayTakeOverByMail(USER_ID)).toBe(true);
    });
  });

  /**
   * `allowReviewProof` mirrors the backend's `booking.reviewCustomerUpload`:
   * `manageBookings.updateAny` or the tenant
   * owner; the instance owner only by what they hold in the tenant.
   */
  describe("allowReviewProof", () => {
    it("lets updateAny and the tenant owner through", () => {
      signIn({ tenants: [membership({ updateAny: true })] });
      expect(BookingPermissionService.allowReviewProof()).toBe(true);

      signIn({ tenants: [membership({}, { isOwner: true })] });
      expect(BookingPermissionService.allowReviewProof()).toBe(true);
    });

    it("refuses readAny or updateOwn alone", () => {
      signIn({ tenants: [membership({ readAny: true, updateOwn: true })] });
      expect(BookingPermissionService.allowReviewProof()).toBe(false);
    });

    it("refuses the instance owner by the special position alone", () => {
      signIn({ instanceOwner: true });
      expect(BookingPermissionService.allowReviewProof()).toBe(false);

      signIn({
        instanceOwner: true,
        tenants: [membership({ updateAny: true })],
      });
      expect(BookingPermissionService.allowReviewProof()).toBe(true);
    });
  });
});
