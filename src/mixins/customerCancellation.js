import ApiBookingService from "@/services/api/ApiBookingService";
import { BOOKING_STATUS, isFree, isPaid } from "@/utils/bookingStatus";
import {
  customerRefundWording,
  expectedRefundEur,
  formatAppliedTierRule,
  formatTimeBeforeStartForBooker,
  hasBegun,
  refundPolicyText,
  rejectPaymentOutcome,
} from "@/utils/cancellationRefund";

/**
 * What the page „Stornierung bestätigen“ tells the customer about the money:
 * whether the booking is paid, the wording of the refund panel - a refund,
 * or what drops away and what is still due - and the payment hint. „Buchung
 * stornieren“ reads both off the view of its signed link instead
 * (`CancellationCustomerRefund`).
 *
 * The page keeps `bookingNumber`, the `tenantId` prop and the refund preview
 * (`refundPreview`, `loadingRefundPreview`, `refundPreviewError`); the mixin
 * adds `bookingStatus`, `null` while unknown: the page then words the panel
 * for a refund and leaves the hint out.
 *
 * Only a booking that can still be cancelled gets the hint: an ended one is
 * read off the public status route without its cancellation, so whether it
 * was paid is not known there. A request is rejected free of charge: nothing
 * remains to pay, and what was paid comes back in full.
 */
const CANCELLABLE = [
  BOOKING_STATUS.REQUESTED,
  BOOKING_STATUS.PAYMENT_DUE,
  BOOKING_STATUS.CONFIRMED,
];

export default {
  data() {
    return {
      bookingStatus: null,
    };
  },
  computed: {
    /** The booking is known and can still be cancelled. */
    cancellable() {
      return (
        !!this.bookingStatus && CANCELLABLE.includes(this.bookingStatus.status)
      );
    },
    /** Still a request: its rejection costs nothing. */
    request() {
      return (
        this.cancellable &&
        this.bookingStatus.status === BOOKING_STATUS.REQUESTED
      );
    },
    /** A price is set but not paid yet, and not a request: nothing comes back, the rest is due. */
    unpaid() {
      return (
        this.cancellable &&
        !this.request &&
        !isFree(this.bookingStatus) &&
        !isPaid(this.bookingStatus)
      );
    },
    refundWording() {
      return customerRefundWording(this.unpaid);
    },
    paymentOutcome() {
      if (!this.cancellable) return null;
      return rejectPaymentOutcome({
        customer: true,
        request: this.request,
        free: isFree(this.bookingStatus),
        paid: isPaid(this.bookingStatus),
        priceEur: this.bookingStatus.priceEur,
        refundAmountEur: expectedRefundEur(this.refundPreview),
        // The panel's amount, so hint and panel name the same one.
        feeEur: this.refundPreview
          ? Number(this.refundPreview.cancellationFeeEur || 0)
          : null,
        previewFailed: this.refundPreviewError,
      });
    },
    refundPolicySummary() {
      if (!this.refundPreview) return "";
      return refundPolicyText(this.refundWording.policyKey, {
        time: formatTimeBeforeStartForBooker(this.refundPreview),
        tier: formatAppliedTierRule(this.refundPreview),
        begun: hasBegun(this.refundPreview),
        percentage: this.refundPreview.suggestedRefundPercentage,
      });
    },
    /** The note on the final amount, with the panel, right above the button. */
    showFinalAmountHint() {
      return (
        !this.loadingRefundPreview &&
        !!this.refundPreview &&
        Number(this.refundPreview.originalAmountEur) > 0
      );
    },
  },
  methods: {
    /**
     * The booking's entry of the public status route: its state and price.
     * Throws where the route fails; the page decides what that means.
     */
    async fetchBookingStatus() {
      const response = await ApiBookingService.getBookingStatus(
        this.bookingNumber,
        this.tenantId
      );
      const data = response && response.data;
      if (!Array.isArray(data)) return data || null;
      return (
        data.find((entry) => entry && entry.bookingId === this.bookingNumber) ||
        data[0] ||
        null
      );
    },
  },
};
