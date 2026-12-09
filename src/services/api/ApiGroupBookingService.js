import store from "@/store";
export default {
  getGroupBookings(tenantId, populate = false) {
    const t = tenantId || store.getters["tenants/currentTenantId"];
    return ApiClient.get(`api/${t}/group-bookings?populate=${populate}`);
  },
  getGroupBooking(id, tenant, populate) {
    const t = tenant || store.getters["tenants/currentTenantId"];
    const p = populate || false;
    return ApiClient.get(`api/${t}/group-bookings/${id}?populate=${p}`);
  },
  getGroupBookingByBooking(bookingId, tenant, populate) {
    const t = tenant || store.getters["tenants/currentTenantId"];
    const p = populate || false;
    return ApiClient.get(
      `api/${t}/group-bookings/booking/${bookingId}?populate=${p}`
    );
  },
  async commitGroupBooking(tenantId, groupBookingId) {
    const t = tenantId || store.getters["tenants/currentTenantId"];

    const response = await ApiClient.post(
      `api/${t}/group-bookings/${groupBookingId}/commit`,
      {}
    );
    return response.data;
  },
  async payGroupBooking({ tenantId, id, paymentMethod, timePaid }) {
    const t = tenantId || store.getters["tenants/currentTenantId"];

    const response = await ApiClient.post(`api/${t}/group-bookings/${id}/pay`, {
      paymentMethod: paymentMethod,
      timePaid,
    });
    return response.data;
  },
  async getCancellationRefundPreview(tenantId, groupBookingId) {
    const t = tenantId || store.getters["tenants/currentTenantId"];
    const response = await ApiClient.get(
      `api/${t}/group-bookings/${groupBookingId}/cancellation-refund-preview`
    );
    return response.data;
  },
  /**
   * Accepts every open withdrawal request of a series at once, naming the
   * hooks of the requests the staff saw; others open by now are a 409.
   */
  async acceptWithdrawal(groupBookingId, withdrawalRequestIds) {
    const t = store.getters["tenants/currentTenantId"];
    const response = await ApiClient.post(
      `api/${t}/group-bookings/${groupBookingId}/accept-withdrawal`,
      { withdrawalRequestIds }
    );
    return response.data;
  },
  /** Rejects the open withdrawal request of a series, for all its members. */
  async rejectWithdrawal(groupBookingId, reason) {
    const t = store.getters["tenants/currentTenantId"];
    const response = await ApiClient.post(
      `api/${t}/group-bookings/${groupBookingId}/reject-withdrawal`,
      { reason }
    );
    return response.data;
  },
  async rejectGroupBooking(
    tenantId,
    groupBookingId,
    reason,
    skipCancellation,
    bankDetails,
    refundPercentage
  ) {
    const t = tenantId || store.getters["tenants/currentTenantId"];
    const payload = {
      reason: reason,
      skipCancellation: skipCancellation,
    };
    if (bankDetails) {
      payload.bankDetails = bankDetails;
    }
    if (refundPercentage !== undefined) {
      payload.refundPercentage = refundPercentage;
    }
    const response = await ApiClient.post(
      `api/${t}/group-bookings/${groupBookingId}/reject`,
      payload
    );
    return response.data;
  },
  /**
   * Wiederherstellen of a series: its cancelled and rejected members back to
   * where they were, the others untouched. A period other bookings took
   * meanwhile is a 409 `group_booking_reinstatement_conflict` unless
   * `ignoreConflicts` (every member) or `skipConflicts` (only the free ones).
   */
  async reinstateGroupBooking(
    tenantId,
    groupBookingId,
    { ignoreConflicts = false, skipConflicts = false } = {}
  ) {
    const t = tenantId || store.getters["tenants/currentTenantId"];
    const payload = {};
    if (ignoreConflicts) payload.ignoreConflicts = true;
    if (skipConflicts) payload.skipConflicts = true;
    const response = await ApiClient.post(
      `api/${t}/group-bookings/${groupBookingId}/reinstate`,
      payload
    );
    return response.data;
  },
  /** `confirmed` sends the confirmation a confirmed or paid member takes. */
  deleteGroupBooking(tenantId, groupBookingId, { confirmed = false } = {}) {
    const t = tenantId || store.getters["tenants/currentTenantId"];
    return ApiClient.delete(
      `api/${t}/group-bookings/${groupBookingId}${
        confirmed ? "?confirmed=true" : ""
      }`
    );
  },
  async generateGroupReceipt(tenantId, groupBookingId) {
    const t = tenantId || store.getters["tenants/currentTenantId"];
    const response = await ApiClient.post(
      `api/${t}/group-bookings/${groupBookingId}/receipt`,
      {}
    );
    return response.data;
  },
  /** Reissues the series' aggregated cancellation receipt as a revision; answers with the series. */
  async reprintGroupCancellationReceipt(tenantId, groupBookingId) {
    const t = tenantId || store.getters["tenants/currentTenantId"];
    const response = await ApiClient.post(
      `api/${t}/group-bookings/${groupBookingId}/cancellation-receipt`,
      {}
    );
    return response.data;
  },
  async generateGroupInvoice(tenantId, groupBookingId, sendEmail = false) {
    const t = tenantId || store.getters["tenants/currentTenantId"];
    const response = await ApiClient.post(
      `api/${t}/group-bookings/${groupBookingId}/invoice?sendEmail=${sendEmail}`,
      {}
    );
    return response.data;
  },
  /** "Keine neue Rechnung" for the series' aggregated invoice: hides the notice on every member. */
  async dismissGroupInvoiceNotice(tenantId, groupBookingId) {
    const t = tenantId || store.getters["tenants/currentTenantId"];
    const response = await ApiClient.post(
      `api/${t}/group-bookings/${groupBookingId}/invoice-notice/dismiss`,
      {}
    );
    return response.data;
  },
  /** Sends the booker the series' aggregated payment link again, for the current total. */
  async sendGroupPaymentLink(tenantId, groupBookingId) {
    const t = tenantId || store.getters["tenants/currentTenantId"];
    const response = await ApiClient.post(
      `api/${t}/group-bookings/${groupBookingId}/payment-link/send`,
      {}
    );
    return response.data;
  },
  /** "Nicht versenden" for the series: hides the payment-link notice on every member. */
  async dismissGroupPaymentLinkNotice(tenantId, groupBookingId) {
    const t = tenantId || store.getters["tenants/currentTenantId"];
    const response = await ApiClient.post(
      `api/${t}/group-bookings/${groupBookingId}/payment-link-notice/dismiss`,
      {}
    );
    return response.data;
  },
  async updateGroupBooking(tenantId, groupBookingId, updateData) {
    const t = tenantId || store.getters["tenants/currentTenantId"];
    const response = await ApiClient.put(
      `api/${t}/group-bookings/${groupBookingId}`,
      { updateData }
    );
    return response.data;
  },
};
