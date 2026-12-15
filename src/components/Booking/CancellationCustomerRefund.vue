<template>
  <!--
    What a cancellation leaves the booker, on the pages of the cancellation
    link: the amounts with the tier that applies, then the outcome in words.
  -->
  <div data-test="cancellation-refund">
    <CancellationRefundPanel
      v-if="!free"
      :title="wording.title"
      :original-amount-eur="preview.originalAmountEur"
      :refund-amount-eur="preview.refundAmountEur"
      :cancellation-fee-eur="preview.cancellationFeeEur"
      :policy-summary="policySummary"
      :unpaid="!paid"
    />
    <CancellationPaymentHint :outcome="outcome" />
  </div>
</template>

<script>
import CancellationPaymentHint from "@/components/Booking/CancellationPaymentHint.vue";
import CancellationRefundPanel from "@/components/Booking/CancellationRefundPanel.vue";
import {
  customerRefundWording,
  expectedRefundEur,
  formatAppliedTierRule,
  formatTimeBeforeStartForBooker,
  hasBegun,
  refundPolicyText,
  rejectPaymentOutcome,
} from "@/utils/cancellationRefund";

export default {
  name: "CancellationCustomerRefund",
  components: { CancellationPaymentHint, CancellationRefundPanel },
  props: {
    /**
     * The refund preview as the backend has it for the booker, of a series
     * the sums alone. Without its `bookings`: the payment hint would sum
     * those instead.
     */
    preview: {
      type: Object,
      required: true,
    },
    /** Paid, so money comes back; else a fee is still owed. */
    paid: {
      type: Boolean,
      required: true,
    },
  },
  computed: {
    free() {
      return !(this.preview.originalAmountEur > 0);
    },
    wording() {
      return customerRefundWording(!this.paid);
    },
    /** None for the sum of a series: tier and time differ per date. */
    policySummary() {
      if (!Number.isFinite(this.preview.suggestedRefundPercentage)) return "";
      return refundPolicyText(this.wording.policyKey, {
        time: formatTimeBeforeStartForBooker(this.preview),
        tier: formatAppliedTierRule(this.preview),
        begun: hasBegun(this.preview),
        percentage: this.preview.suggestedRefundPercentage,
      });
    },
    outcome() {
      return rejectPaymentOutcome({
        customer: true,
        free: this.free,
        paid: this.paid,
        priceEur: this.preview.originalAmountEur,
        refundAmountEur: expectedRefundEur(this.preview),
        feeEur: Number(this.preview.cancellationFeeEur || 0),
      });
    },
  },
};
</script>
