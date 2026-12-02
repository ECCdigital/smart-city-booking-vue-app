<template>
  <BookingActionNotice
    ref="notice"
    :shown="outdated"
    :title="$t('payment-link-notice.title')"
    :text="$t('payment-link-notice.text')"
    :actions="noticeActions"
    :busy-action="busyAction"
    :error="errors.notice"
    :announcement="announcement"
    data-test="booking-payment-link-notice"
    @act="(key) => (key === 'send' ? send() : dismiss())"
  />
</template>

<script>
import ApiBookingService from "@/services/api/ApiBookingService";
import BookingActionNotice from "@/components/Booking/BookingActionNotice.vue";
import bookingNoticeActions from "@/mixins/bookingNoticeActions";
import { getBookingErrorMessage } from "@/utils/errorMessages";
import { isPaymentLinkOutdated } from "@/utils/billingNotices";

/**
 * The notice above Buchungsobjekte that the payment link changed: the total
 * price of a booking awaiting payment over a link changed after the link
 * went to the booker. The link itself starts the payment of the current
 * amount, but the mail named the old one, and a payment page opened before
 * keeps it. "Geänderten Link versenden" mails the link with the current
 * amount, "Nicht versenden" hides the notice; a success asks the page to
 * `reload`.
 */
export default {
  name: "BookingPaymentLinkNotice",
  components: { BookingActionNotice },
  mixins: [bookingNoticeActions],
  props: {
    booking: {
      type: Object,
      required: true,
    },
  },
  computed: {
    outdated() {
      return isPaymentLinkOutdated(this.booking);
    },
    noticeActions() {
      return [
        {
          key: "send",
          label: this.$t("payment-link-notice.send.label"),
          variant: "primary",
        },
        {
          key: "dismiss",
          label: this.$t("payment-link-notice.dismiss.label"),
          variant: "neutral",
        },
      ];
    },
  },
  methods: {
    send() {
      if (!this.startNoticeAction("send")) return;
      this.produceNotice(
        {
          call: () => ApiBookingService.sendPaymentLink(this.booking.id),
          successKey: "payment-link-notice.send.success",
          errorKey: "payment-link-notice.send.error",
          errorMessage: getBookingErrorMessage,
        },
        "payment-link-notice.send.done"
      );
    },
    dismiss() {
      if (!this.startNoticeAction("dismiss")) return;
      this.produceNotice(
        {
          call: () =>
            ApiBookingService.dismissPaymentLinkNotice(this.booking.id),
          successKey: "payment-link-notice.dismiss.success",
          errorKey: "booking-notice.dismiss-error",
          errorMessage: getBookingErrorMessage,
        },
        "payment-link-notice.dismiss.done"
      );
    },
  },
};
</script>
