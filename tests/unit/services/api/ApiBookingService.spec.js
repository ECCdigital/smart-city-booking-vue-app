import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ApiBookingService from "@/services/api/ApiBookingService";

vi.mock("@/store", () => ({
  default: { getters: { "tenants/currentTenantId": "t1" } },
}));

/**
 * Wiederherstellen is a transition of its own since 4.3.x
 * (`POST …/bookings/:id/reinstate`, spec E1.3) - it used to be a PUT with
 * `isRejected: false`, which the admin PUT no longer reads. The cancellation
 * receipt's reprint (`POST …/bookings/:id/cancellation-receipt`, spec E8)
 * had no caller in the UI before.
 */
describe("ApiBookingService", () => {
  beforeEach(() => {
    global.ApiClient = {
      post: vi
        .fn()
        .mockResolvedValue({ data: { success: true, data: null, errors: [] } }),
      put: vi.fn().mockResolvedValue({ data: {} }),
      get: vi.fn().mockResolvedValue({ data: "pdf" }),
    };
  });

  afterEach(() => {
    delete global.ApiClient;
  });

  it("posts a reinstate to the booking's reinstate route", async () => {
    const data = await ApiBookingService.reinstateBooking("bk-1");

    expect(global.ApiClient.post).toHaveBeenCalledWith(
      "api/t1/bookings/bk-1/reinstate",
      {}
    );
    expect(data).toEqual({ success: true, data: null, errors: [] });
  });

  it("posts an accepted withdrawal to the booking's accept-withdrawal route, naming the request seen", async () => {
    const data = await ApiBookingService.acceptWithdrawal("bk-1", "h-1");

    expect(global.ApiClient.post).toHaveBeenCalledWith(
      "api/t1/bookings/bk-1/accept-withdrawal",
      { withdrawalRequestId: "h-1" }
    );
    expect(data).toEqual({ success: true, data: null, errors: [] });
  });

  it("names no request for a withdrawal by mail", async () => {
    await ApiBookingService.acceptWithdrawal("bk-1", null);

    expect(global.ApiClient.post).toHaveBeenCalledWith(
      "api/t1/bookings/bk-1/accept-withdrawal",
      { withdrawalRequestId: null }
    );
  });

  it("fetches a withdrawal receipt by its file name as a blob", async () => {
    await ApiBookingService.getWithdrawalReceipt("bk-1", "WB-1.pdf");

    expect(global.ApiClient.get).toHaveBeenCalledWith(
      "api/t1/bookings/bk-1/withdrawal-receipt/WB-1.pdf",
      { responseType: "blob" }
    );
  });

  it("posts a cancellation receipt reprint and answers with the booking", async () => {
    const reprinted = { id: "bk-1", status: "cancelled", attachments: [] };
    global.ApiClient.post.mockResolvedValue({
      data: { success: true, data: reprinted, errors: [] },
    });

    const data = await ApiBookingService.reprintCancellationReceipt("bk-1");

    expect(global.ApiClient.post).toHaveBeenCalledWith(
      "api/t1/bookings/bk-1/cancellation-receipt",
      {}
    );
    expect(data).toEqual({ success: true, data: reprinted, errors: [] });
  });

  it("creates a manual booking over POST and updates one over PUT", async () => {
    await ApiBookingService.createBooking({ name: "Neu" });
    await ApiBookingService.updateBooking({ id: "bk-1", name: "Alt" });

    expect(global.ApiClient.post).toHaveBeenCalledWith("api/t1/bookings", {
      name: "Neu",
    });
    expect(global.ApiClient.put).toHaveBeenCalledWith("api/t1/bookings", {
      id: "bk-1",
      name: "Alt",
    });
  });

  it("creates a manual booking with proofs as multipart, the booking in `checkout`", async () => {
    const file = new File(["%PDF"], "ausweis.pdf", { type: "application/pdf" });

    await ApiBookingService.createBooking({ name: "Neu" }, { f1: [file] });

    const [url, form, options] = global.ApiClient.post.mock.calls[0];
    expect(url).toBe("api/t1/bookings");
    expect(JSON.parse(form.get("checkout"))).toEqual({ name: "Neu" });
    expect(form.get("customerUpload:f1").name).toBe("ausweis.pdf");
    expect(options.headers["Content-Type"]).toBe("multipart/form-data");
  });

  it("asks the booker for one proof not handed in yet", async () => {
    await ApiBookingService.requestCustomerUpload("t1", "bk-1", "f1");

    expect(global.ApiClient.post).toHaveBeenCalledWith(
      "api/v2/t1/bookings/bk-1/customer-uploads/f1/request",
      {}
    );
  });

  // A check of an upload of a series names the
  // other bookings ticked in the dialog; one of a single booking none.
  it("posts a check with the other bookings of a series it counts for", async () => {
    await ApiBookingService.reviewCustomerUpload(
      "t1",
      "B1",
      "f1",
      "m1",
      "accepted",
      "",
      ["B2"]
    );
    await ApiBookingService.reviewCustomerUpload(
      "t1",
      "B1",
      "f1",
      "m1",
      "accepted",
      ""
    );

    expect(global.ApiClient.post.mock.calls).toEqual([
      [
        "api/v2/t1/bookings/B1/customer-uploads/f1/m1/review",
        { result: "accepted", reason: "", alsoFor: ["B2"] },
      ],
      [
        "api/v2/t1/bookings/B1/customer-uploads/f1/m1/review",
        { result: "accepted", reason: "" },
      ],
    ]);
  });

  // The page of the confirmation link holds no sign-in either: the id of the
  // request comes from the link (ECCdigital/tickets#1710).
  describe("with the link that confirms a cancellation request", () => {
    const LINK = { tenantId: "amt", bookingId: "BK 1", hookId: "a/../b" };

    it("reads what the confirmation would cancel", async () => {
      global.ApiClient.get.mockResolvedValue({ data: { cancellable: true } });

      const view = await ApiBookingService.getHookCancellationRefundPreview(
        LINK
      );

      expect(global.ApiClient.get.mock.calls).toEqual([
        [
          "api/amt/bookings/BK%201/hooks/a%2F..%2Fb/cancellation-refund-preview",
        ],
      ]);
      expect(view).toEqual({ cancellable: true });
    });

    it("confirms the request and answers with its bookings", async () => {
      const bookings = [{ id: "BK 1", outcome: "cancelled" }];
      global.ApiClient.get.mockResolvedValue({ data: { bookings } });

      const answer = await ApiBookingService.releaseBookingHook(LINK);

      expect(global.ApiClient.get.mock.calls).toEqual([
        ["api/amt/bookings/BK%201/hooks/a%2F..%2Fb/release"],
      ]);
      expect(answer).toEqual({ bookings });
    });
  });

  // The page of the cancellation link holds no sign-in: tenant, booking and
  // token all come from the link (ECCdigital/tickets#1709).
  describe("with the signed cancellation link", () => {
    const LINK = { tenantId: "amt", bookingId: "BK 1", token: "eyJ0.c2ln" };

    it("reads the view of the cancellation page", async () => {
      global.ApiClient.get.mockResolvedValue({ data: { cancellable: true } });

      const view = await ApiBookingService.getCancellationRequestView(LINK);

      expect(global.ApiClient.get).toHaveBeenCalledWith(
        "api/amt/bookings/BK%201/request-reject",
        { params: { token: "eyJ0.c2ln" } }
      );
      expect(view).toEqual({ cancellable: true });
    });

    it("sends the cancellation request with the token", async () => {
      const bankDetails = { iban: "DE89370400440532013000" };

      await ApiBookingService.requestRejectBooking(LINK, {
        reason: "Krank",
        bankDetails,
      });
      await ApiBookingService.requestRejectBooking(LINK, { reason: "Krank" });

      expect(global.ApiClient.post.mock.calls).toEqual([
        [
          "api/amt/bookings/BK%201/request-reject",
          { token: "eyJ0.c2ln", reason: "Krank", bankDetails },
        ],
        [
          "api/amt/bookings/BK%201/request-reject",
          { token: "eyJ0.c2ln", reason: "Krank" },
        ],
      ]);
    });

    it.each(["booking", "series"])(
      "names what the request takes where it is chosen: %s",
      async (scope) => {
        await ApiBookingService.requestRejectBooking(LINK, {
          reason: "Krank",
          scope,
        });

        expect(global.ApiClient.post.mock.calls).toEqual([
          [
            "api/amt/bookings/BK%201/request-reject",
            { token: "eyJ0.c2ln", reason: "Krank", scope },
          ],
        ]);
      }
    );

    it("asks for a new link with the booking number alone", async () => {
      await ApiBookingService.requestCancellationLink({
        tenantId: "amt",
        bookingId: "BK 1",
      });

      expect(global.ApiClient.post.mock.calls).toEqual([
        ["api/amt/bookings/BK%201/cancellation-link"],
      ]);
    });
  });
});
