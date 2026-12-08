<template>
  <BookingActionNotice
    ref="notice"
    :shown="outdated"
    :title="$t(`${textPrefix}.title`)"
    :text="$t(`${textPrefix}.text`)"
    :actions="noticeActions"
    :busy-action="busyAction"
    :error="errors.notice"
    :announcement="announcement"
    data-test="booking-payment-link-notice"
    @act="act"
  />
</template>

<script>
import ApiBookingService from "@/services/api/ApiBookingService";
import ApiGroupBookingService from "@/services/api/ApiGroupBookingService";
import BookingActionNotice from "@/components/Booking/BookingActionNotice.vue";
import bookingNoticeActions from "@/mixins/bookingNoticeActions";
import {
  getBookingErrorMessage,
  getGroupBookingErrorMessage,
} from "@/utils/errorMessages";
import {
  isGroupPaymentLinkOutdated,
  isPaymentLinkOutdated,
  seriesUsesPaymentLink,
} from "@/utils/billingNotices";

/**
 * The notice's actions: the label, the done announcement and the success
 * toast under `keys`; the call on the series (`group`) or on the booking
 * (`single`). "sendSeries" has no `single`: it always sends the series' link.
 */
const ACTIONS = {
  send: {
    keys: "payment-link-notice.send",
    variant: "primary",
    group: "sendGroupPaymentLink",
    single: "sendPaymentLink",
    errorKey: "payment-link-notice.send.error",
  },
  sendSeries: {
    keys: "payment-link-notice.send-series",
    variant: "secondary",
    group: "sendGroupPaymentLink",
    errorKey: "payment-link-notice.send.error",
  },
  dismiss: {
    keys: "payment-link-notice.dismiss",
    variant: "neutral",
    group: "dismissGroupPaymentLinkNotice",
    single: "dismissPaymentLinkNotice",
    errorKey: "booking-notice.dismiss-error",
  },
};

/**
 * The notice above Buchungsobjekte that the payment link changed: the total
 * price of a booking awaiting payment over a link changed after the link
 * went to the booker. The link itself starts the payment of the current
 * amount, but the mail named the old one, and a payment page opened before
 * keeps it. "Geänderten Link versenden" mails the link with the current
 * amount, "Nicht versenden" hides the notice; a success asks the page to
 * `reload`. Without `booking` it is the series page's notice for the
 * series' aggregated link, sent to and dismissed for every member. With
 * both, the notice of a booking whose series pays over the link also offers
 * to send the series' changed link.
 */
export default {
  name: "BookingPaymentLinkNotice",
  components: { BookingActionNotice },
  mixins: [bookingNoticeActions],
  props: {
    /** The booking; `null` on the series page. */
    booking: {
      type: Object,
      default: null,
    },
    /** The series with its populated `bookings`: the series page's, or the booking's. */
    groupBooking: {
      type: Object,
      default: null,
    },
  },
  computed: {
    series() {
      return !this.booking;
    },
    outdated() {
      return this.series
        ? isGroupPaymentLinkOutdated(this.groupBooking?.bookings)
        : isPaymentLinkOutdated(this.booking);
    },
    /** Whether a booking's notice offers the series' link: its whole series pays over it. */
    seriesSendable() {
      return (
        !this.series &&
        !!this.groupBooking?.id &&
        seriesUsesPaymentLink(this.groupBooking.bookings)
      );
    },
    textPrefix() {
      return this.series ? "payment-link-notice.series" : "payment-link-notice";
    },
    noticeActions() {
      return ["send", this.seriesSendable && "sendSeries", "dismiss"]
        .filter(Boolean)
        .map((key) => ({
          key,
          label: this.$t(`${ACTIONS[key].keys}.label`),
          variant: ACTIONS[key].variant,
        }));
    },
  },
  methods: {
    act(key) {
      const { keys, group, single, errorKey } = ACTIONS[key];
      if (!this.startNoticeAction(key)) return;
      const series = this.series || !single;
      this.produceNotice(
        {
          call: () =>
            series
              ? ApiGroupBookingService[group](undefined, this.groupBooking.id)
              : ApiBookingService[single](this.booking.id),
          successKey: `${keys}.success`,
          errorKey,
          errorMessage: series
            ? getGroupBookingErrorMessage
            : getBookingErrorMessage,
        },
        `${keys}.done`
      );
    },
  },
};
</script>
