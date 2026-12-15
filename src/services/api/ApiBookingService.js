import store from "@/store";
import {
  checkoutUploadParts,
  hasCheckoutUploads,
} from "@/utils/customerUploads";
export default {
  getBookings(tenant, populate) {
    const t = tenant || store.getters["tenants/currentTenantId"];
    const p = populate || false;
    return ApiClient.get(`api/${t}/bookings?populate=${p}`);
  },
  getBooking(id, tenant, populate) {
    const t = tenant || store.getters["tenants/currentTenantId"];
    const p = populate || false;
    return ApiClient.get(`api/${t}/bookings/${id}?populate=${p}`);
  },
  getPublicBookings(tenant) {
    const t = tenant || store.getters["tenants/currentTenantId"];
    return ApiClient.get(`api/${t}/bookings?public=true`);
  },
  getBookingStatus(id, tenant) {
    const t = tenant || store.getters["tenants/currentTenantId"];
    return ApiClient.get(`api/${t}/bookings/${id}/status`);
  },
  getRelatedBookings(
    bookableId,
    tenant,
    includeRelatedBookables,
    includeParentBookables,
    publicOnly
  ) {
    const t = tenant || store.getters["tenants/currentTenantId"];
    const irb = includeRelatedBookables || false;
    const ipb = includeParentBookables || false;
    const po = publicOnly || false;

    //TODO: check if typo-correction interferes anywhere
    return ApiClient.get(
      `api/${t}/bookables/${bookableId}/bookings?related=${irb}&parent=${ipb}&public=${po}`
    );
  },
  /**
   * A manual booking of the administration (`POST`). With files the staff
   * hands in for its upload fields (`files` by field id) it goes as
   * multipart, as the checkout does: they are accepted with the booking.
   */
  createBooking(booking, files = {}) {
    const cleansedBooking = Object.assign(new Object(), booking);
    const url = `api/${store.getters["tenants/currentTenantId"]}/bookings`;
    if (!hasCheckoutUploads(files)) {
      return ApiClient.post(url, cleansedBooking);
    }
    const form = new FormData();
    for (const [name, value] of checkoutUploadParts(cleansedBooking, files)) {
      if (typeof value === "string") form.append(name, value);
      else form.append(name, value, value.name);
    }
    return ApiClient.post(url, form, {
      headers: { "Content-Type": "multipart/form-data" },
    });
  },
  updateBooking(booking) {
    const cleansedBooking = Object.assign(new Object(), booking);
    return ApiClient.put(
      `api/${store.getters["tenants/currentTenantId"]}/bookings`,
      cleansedBooking
    );
  },
  checkoutBooking(bookingAttempt, simulate, tenant) {
    const t = tenant || store.getters["tenants/currentTenantId"];
    return ApiClient.post(
      `api/${t}/checkout?simulate=${simulate || false}`,
      bookingAttempt
    );
  },
  async commitBooking(id) {
    const response = await ApiClient.get(
      `api/${store.getters["tenants/currentTenantId"]}/bookings/${id}/commit`
    );
    return response.data;
  },
  async payBooking(id, paymentMethod, timePaid) {
    const response = await ApiClient.post(
      `api/${store.getters["tenants/currentTenantId"]}/bookings/${id}/pay`,
      { paymentMethod: paymentMethod, timePaid }
    );
    return response.data;
  },
  /**
   * Wiederherstellen: `rejected` back to `requested`, `cancelled` back to where it was cancelled from.
   * A period other bookings took meanwhile is a 409 `booking_reinstatement_conflict`
   * unless `ignoreConflicts` is set.
   */
  async reinstateBooking(id, { ignoreConflicts = false } = {}) {
    const response = await ApiClient.post(
      `api/${store.getters["tenants/currentTenantId"]}/bookings/${id}/reinstate`,
      ignoreConflicts ? { ignoreConflicts: true } : {}
    );
    return response.data;
  },
  /**
   * Widerruf akzeptieren: a live booking to `withdrawn`, for good. Names
   * the hook of the withdrawal request the staff saw, `null` for a
   * withdrawal by mail; another request open by now is a 409.
   */
  async acceptWithdrawal(id, withdrawalRequestId) {
    const response = await ApiClient.post(
      `api/${store.getters["tenants/currentTenantId"]}/bookings/${id}/accept-withdrawal`,
      { withdrawalRequestId }
    );
    return response.data;
  },
  /**
   * Rejects the open withdrawal request (glossary „Widerrufsanfrage“) with a
   * mandatory reason; the booking stays as it is.
   */
  async rejectWithdrawal(id, reason) {
    const response = await ApiClient.post(
      `api/${store.getters["tenants/currentTenantId"]}/bookings/${id}/reject-withdrawal`,
      { reason }
    );
    return response.data;
  },
  /** Sets the refund state of a cancelled booking (glossary „Erstattungsstand“): `completed`, or back to `open`. */
  setRefundState(id, refundState) {
    return ApiClient.put(
      `api/${store.getters["tenants/currentTenantId"]}/bookings/${id}/refund-state`,
      { refundState }
    );
  },
  setPaymentState(id, paymentState) {
    return ApiClient.put(
      `api/${store.getters["tenants/currentTenantId"]}/bookings/${id}/payment-state`,
      { paymentState }
    );
  },
  async getCancellationRefundPreview(id, tenantId) {
    const t = tenantId || store.getters["tenants/currentTenantId"];
    const response = await ApiClient.get(
      `api/${t}/bookings/${id}/cancellation-refund-preview`
    );
    return response.data;
  },
  /**
   * What confirming a cancellation request would cancel now, without a
   * sign-in: the `bookings` of the request with the refund over all of them.
   * 404 for a request replaced, confirmed or gone. `link` is
   * `{ tenantId, bookingId, hookId }`.
   */
  async getHookCancellationRefundPreview(link) {
    const response = await ApiClient.get(
      `${cancellationHookUrl(link)}/cancellation-refund-preview`
    );
    return response.data;
  },
  rejectBooking(
    id,
    tenantId,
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
    return ApiClient.post(`api/${t}/bookings/${id}/reject`, payload);
  },
  /**
   * What the page of the signed cancellation link shows, without a sign-in:
   * booking, tenant, whether and why not it can be cancelled, the refund
   * preview and whether a request is open. 404 for a link that does not
   * count. `link` is `{ tenantId, bookingId, token }`.
   */
  async getCancellationRequestView({ tenantId, bookingId, token }) {
    const response = await ApiClient.get(
      cancellationRequestUrl(tenantId, bookingId),
      { params: { token } }
    );
    return response.data;
  },
  /**
   * The cancellation request of the signed link. The booking keeps its state
   * until the link of the mail that follows is confirmed. `scope` goes along
   * where the booker had the choice: „Dieser Termin“ (`booking`) or „Ganze
   * Serie“ (`series`).
   */
  requestRejectBooking(
    { tenantId, bookingId, token },
    { reason, bankDetails, scope }
  ) {
    const payload = { token, reason };
    if (scope) {
      payload.scope = scope;
    }
    if (bankDetails) {
      payload.bankDetails = bankDetails;
    }
    return ApiClient.post(cancellationRequestUrl(tenantId, bookingId), payload);
  },
  /**
   * Confirms the cancellation request of the same link. The GET itself
   * cancels: on the click only. Answers `{ bookings }`, each with `outcome`.
   */
  async releaseBookingHook(link) {
    const response = await ApiClient.get(
      `${cancellationHookUrl(link)}/release`
    );
    return response.data;
  },
  /**
   * A new cancellation link, mailed to the address of the booking. The answer
   * is the same whether there is such a booking or not.
   */
  requestCancellationLink({ tenantId, bookingId }) {
    return ApiClient.post(
      `${bookingUrl(tenantId, bookingId)}/cancellation-link`
    );
  },
  /** `confirmed` sends the confirmation a confirmed or paid booking takes. */
  deleteBooking(id, { confirmed = false } = {}) {
    return ApiClient.delete(
      `api/${store.getters["tenants/currentTenantId"]}/bookings/${id}${
        confirmed ? "?confirmed=true" : ""
      }`
    );
  },
  async generateReceipt(id) {
    const response = await ApiClient.post(
      `api/${store.getters["tenants/currentTenantId"]}/bookings/${id}/receipt`,
      {}
    );
    return response.data;
  },
  async generateInvoice(id, sendEmail = false) {
    const response = await ApiClient.post(
      `api/${store.getters["tenants/currentTenantId"]}/bookings/${id}/invoice?sendEmail=${sendEmail}`,
      {}
    );
    return response.data;
  },
  /**
   * "Keine neue Rechnung": hides the notice that the invoice no longer
   * matches the booking, for every admin, until period or price change again.
   */
  async dismissInvoiceNotice(id) {
    const response = await ApiClient.post(
      `api/${store.getters["tenants/currentTenantId"]}/bookings/${id}/invoice-notice/dismiss`,
      {}
    );
    return response.data;
  },
  /** Sends the booker the payment link again, for the current amount. */
  async sendPaymentLink(id) {
    const response = await ApiClient.post(
      `api/${store.getters["tenants/currentTenantId"]}/bookings/${id}/payment-link/send`,
      {}
    );
    return response.data;
  },
  /** "Nicht versenden": hides the notice that the payment link changed, until the price changes again. */
  async dismissPaymentLinkNotice(id) {
    const response = await ApiClient.post(
      `api/${store.getters["tenants/currentTenantId"]}/bookings/${id}/payment-link-notice/dismiss`,
      {}
    );
    return response.data;
  },
  getReceipt(id, receiptId) {
    return ApiClient.get(
      `api/${store.getters["tenants/currentTenantId"]}/bookings/${id}/receipt/${receiptId}`,
      {
        responseType: "blob",
      }
    );
  },
  getInvoice(id, invoiceId) {
    return ApiClient.get(
      `api/${store.getters["tenants/currentTenantId"]}/bookings/${id}/invoice/${invoiceId}`,
      {
        responseType: "blob",
      }
    );
  },
  /** Reissues the cancellation receipt as a revision under the same number; answers with the booking. */
  async reprintCancellationReceipt(id) {
    const response = await ApiClient.post(
      `api/${store.getters["tenants/currentTenantId"]}/bookings/${id}/cancellation-receipt`,
      {}
    );
    return response.data;
  },
  /** The withdrawal receipt („Widerrufbeleg“) of a withdrawn booking, by file name. */
  getWithdrawalReceipt(id, withdrawalReceiptId) {
    return ApiClient.get(
      `api/${store.getters["tenants/currentTenantId"]}/bookings/${id}/withdrawal-receipt/${withdrawalReceiptId}`,
      {
        responseType: "blob",
      }
    );
  },
  getCancellationReceipt(id, cancellationReceiptId) {
    return ApiClient.get(
      `api/${store.getters["tenants/currentTenantId"]}/bookings/${id}/cancellation-receipt/${cancellationReceiptId}`,
      {
        responseType: "blob",
      }
    );
  },
  async downloadBookingIcal(id) {
    return await ApiClient.get(
      `api/${store.getters["tenants/currentTenantId"]}/ical/bookings/${id}`
    );
  },
  downloadGroupBookingIcal(ids, tenant) {
    const t = tenant || store.getters["tenants/currentTenantId"];
    return ApiClient.get(`api/${t}/ical/bookings?ids=${ids.join(",")}`);
  },
  checkPublicBookingStatus(id, lastname, tenantId) {
    return ApiClient.get(`api/${tenantId}/bookings/${id}/status/public`, {
      params: {
        lastname: lastname,
      },
    });
  },
  /**
   * Checks a customer upload: `accepted`, or
   * `rejected` with a reason. The backend deletes the file and answers the
   * booking's `customerUploadState`.
   */
  reviewCustomerUpload(
    tenantId,
    bookingId,
    fieldId,
    mediaId,
    result,
    reason,
    alsoFor = null
  ) {
    const t = tenantId || store.getters["tenants/currentTenantId"];
    return ApiClient.post(
      `api/v2/${encodeURIComponent(t)}/bookings/${encodeURIComponent(
        bookingId
      )}/customer-uploads/${encodeURIComponent(fieldId)}/${encodeURIComponent(
        mediaId
      )}/review`,
      // An upload of a series: the other bookings the check counts for;
      // the backend takes all without.
      alsoFor ? { result, reason, alsoFor } : { result, reason }
    );
  },
  /** „Erneut anfordern“ of a checked upload field, with a reason. */
  requestCustomerUploadAgain(tenantId, bookingId, fieldId, reason) {
    const t = tenantId || store.getters["tenants/currentTenantId"];
    return ApiClient.post(
      `api/v2/${encodeURIComponent(t)}/bookings/${encodeURIComponent(
        bookingId
      )}/customer-uploads/${encodeURIComponent(fieldId)}/request-again`,
      { reason }
    );
  },
  /** „Nachreichen anfordern“: mails the booker the one proof not handed in. */
  requestCustomerUpload(tenantId, bookingId, fieldId) {
    const t = tenantId || store.getters["tenants/currentTenantId"];
    return ApiClient.post(
      `api/v2/${encodeURIComponent(t)}/bookings/${encodeURIComponent(
        bookingId
      )}/customer-uploads/${encodeURIComponent(fieldId)}/request`,
      {}
    );
  },
  /** „Nachweise anfordern“: mails the booker the required proofs missing. */
  remindCustomerUploads(tenantId, bookingId) {
    const t = tenantId || store.getters["tenants/currentTenantId"];
    return ApiClient.post(
      `api/v2/${encodeURIComponent(t)}/bookings/${encodeURIComponent(
        bookingId
      )}/customer-uploads/remind`,
      {}
    );
  },
  /**
   * The bookings of a signed link of the page „Nachweise einreichen“
   * (`/booking/proofs`), without a sign-in: the one of a booking's link,
   * all of a series' link, each with provider, time, offers and the
   * derived state of its uploads.
   */
  readCustomerUploadsByLink({ tenantId }, link) {
    return ApiClient.get(
      `api/v2/${encodeURIComponent(tenantId)}/customer-uploads-by-link`,
      { headers: { [CUSTOMER_UPLOAD_LINK_HEADER]: link } }
    );
  },
  /**
   * A file for an upload field, with the signed link; with the link of a
   * series for the fields of other bookings of it too, `alsoFor` as
   * `[{ bookingId, fieldId }]`.
   */
  uploadCustomerUploadByLink(
    { tenantId, bookingId },
    link,
    fieldId,
    file,
    alsoFor = []
  ) {
    const form = fileForm(file);
    if (alsoFor.length > 0) form.append("alsoFor", JSON.stringify(alsoFor));
    return ApiClient.post(
      customerUploadLinkUrl(tenantId, bookingId, fieldId),
      form,
      linkMultipart(link)
    );
  },
  /** A file in place of one not checked yet, with the signed link. */
  replaceCustomerUploadByLink(
    { tenantId, bookingId },
    link,
    fieldId,
    mediaId,
    file
  ) {
    return ApiClient.put(
      customerUploadLinkUrl(tenantId, bookingId, fieldId, mediaId),
      fileForm(file),
      linkMultipart(link)
    );
  },
  /** Deletes a file not checked yet, with the signed link. */
  removeCustomerUploadByLink({ tenantId, bookingId }, link, fieldId, mediaId) {
    return ApiClient.delete(
      customerUploadLinkUrl(tenantId, bookingId, fieldId, mediaId),
      { headers: { [CUSTOMER_UPLOAD_LINK_HEADER]: link } }
    );
  },
};

/** The header the signed link of a booking goes in, in place of a sign-in. */
const CUSTOMER_UPLOAD_LINK_HEADER = "X-Customer-Upload-Link";

function customerUploadLinkUrl(tenantId, bookingId, ...rest) {
  return [
    `api/v2/${encodeURIComponent(tenantId)}/bookings/${encodeURIComponent(
      bookingId
    )}/customer-uploads-by-link`,
    ...rest.map(encodeURIComponent),
  ].join("/");
}

function fileForm(file) {
  const form = new FormData();
  form.append("file", file);
  return form;
}

function linkMultipart(link) {
  return {
    headers: {
      "Content-Type": "multipart/form-data",
      [CUSTOMER_UPLOAD_LINK_HEADER]: link,
    },
  };
}

/** A booking's routes for whoever holds one of its links. */
function bookingUrl(tenantId, bookingId) {
  return `api/${encodeURIComponent(tenantId)}/bookings/${encodeURIComponent(
    bookingId
  )}`;
}

/** The route of the signed cancellation link: the view and the request. */
function cancellationRequestUrl(tenantId, bookingId) {
  return `${bookingUrl(tenantId, bookingId)}/request-reject`;
}

/** The cancellation request the link of the second mail confirms. */
function cancellationHookUrl({ tenantId, bookingId, hookId }) {
  return `${bookingUrl(tenantId, bookingId)}/hooks/${encodeURIComponent(
    hookId
  )}`;
}
