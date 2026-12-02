<template>
  <div>
    <BookingActionNotice
      ref="notice"
      :shown="outdated"
      :title="$t(`${textPrefix}.title`)"
      :text="noticeText"
      :actions="noticeActions"
      :busy-action="busyAction"
      :error="errors.notice"
      :announcement="announcement"
      data-test="booking-invoice-notice"
      @act="act"
    />

    <GroupBookingCreateInvoice
      v-if="!series && groupBooking"
      :open="openAggregatedInvoice"
      :booking-id="booking.id"
      :send-email="pendingSendEmail"
      :error="errors.notice"
      :in-progress="busy.notice"
      @close="closeAggregatedInvoice"
      @create-single-invoice="
        createInvoice(singleInvoiceSpec(pendingSendEmail))
      "
      @create-group-invoice="createInvoice(groupInvoiceSpec(pendingSendEmail))"
    />
  </div>
</template>

<script>
import ApiBookingService from "@/services/api/ApiBookingService";
import ApiGroupBookingService from "@/services/api/ApiGroupBookingService";
import BookingActionNotice from "@/components/Booking/BookingActionNotice.vue";
import GroupBookingCreateInvoice from "@/components/Booking/GroupBookingCreateInvoice.vue";
import bookingNoticeActions from "@/mixins/bookingNoticeActions";
import {
  getBookingErrorMessage,
  getGroupBookingErrorMessage,
} from "@/utils/errorMessages";
import { groupUsesInvoicePayment } from "@/utils/groupBookingInvoices";
import { isPaid } from "@/utils/bookingStatus";
import {
  isGroupInvoiceOutdated,
  isInvoiceOutdated,
} from "@/utils/billingNotices";
import { groupInvoiceSpec, singleInvoiceSpec } from "@/utils/invoiceProduction";

/**
 * The notice above Buchungsobjekte that the invoice no longer matches the
 * booking: period or total price changed after the newest invoice. It offers
 * the "Rechnung" menu's two actions - for a series member after the single /
 * aggregated choice - and "Keine neue Rechnung"; once the booking is paid,
 * the invoice is only created anew, not mailed. Without `booking` it is the
 * series page's notice for the aggregated invoice. A success asks the page
 * to `reload`.
 */
export default {
  name: "BookingInvoiceNotice",
  components: { BookingActionNotice, GroupBookingCreateInvoice },
  mixins: [bookingNoticeActions],
  props: {
    /** The booking; `null` on the series page. */
    booking: {
      type: Object,
      default: null,
    },
    /** The series with its populated `bookings`: a member's, or the page's own. */
    groupBooking: {
      type: Object,
      default: null,
    },
  },
  data() {
    return {
      openAggregatedInvoice: false,
      pendingSendEmail: false,
    };
  },
  computed: {
    series() {
      return !this.booking;
    },
    members() {
      return (this.groupBooking?.bookings || []).filter(Boolean);
    },
    outdated() {
      if (!this.series) return isInvoiceOutdated(this.booking);
      return (
        groupUsesInvoicePayment(this.members) &&
        isGroupInvoiceOutdated(this.members)
      );
    },
    /** Paid already - the series once every member is: the booker settled the old amount, so no new invoice goes out by mail. */
    paid() {
      return this.series
        ? this.members.length > 0 && this.members.every(isPaid)
        : isPaid(this.booking);
    },
    textPrefix() {
      return this.series ? "invoice.notice.series" : "invoice.notice.single";
    },
    /** Once paid, the text adds that the old amount is settled. */
    noticeText() {
      const text = this.$t(`${this.textPrefix}.text`);
      return this.paid ? `${text} ${this.$t(`${this.textPrefix}.paid`)}` : text;
    },
    noticeActions() {
      const send = {
        key: "send",
        label: this.$t("booking.page.documents.invoice-resend"),
        variant: "primary",
      };
      return [
        ...(this.paid ? [] : [send]),
        {
          key: "only",
          label: this.$t("booking.page.documents.invoice-recreate"),
          variant: this.paid ? "primary" : "secondary",
        },
        {
          key: "dismiss",
          label: this.$t("invoice.notice.dismiss.label"),
          variant: "neutral",
        },
      ];
    },
  },
  methods: {
    act(key) {
      if (key === "dismiss") this.dismiss();
      else this.create(key === "send");
    },
    singleInvoiceSpec(sendEmail) {
      return singleInvoiceSpec(this.booking.id, sendEmail);
    },
    groupInvoiceSpec(sendEmail) {
      return groupInvoiceSpec(this.groupBooking.id, sendEmail);
    },
    create(sendEmail) {
      if (!this.startNoticeAction(sendEmail ? "send" : "only")) return;
      if (this.series) {
        this.createInvoice(this.groupInvoiceSpec(sendEmail));
      } else if (this.groupBooking?.id) {
        this.pendingSendEmail = sendEmail;
        this.openAggregatedInvoice = true;
      } else {
        this.createInvoice(this.singleInvoiceSpec(sendEmail));
      }
    },
    /** The aggregated-choice dialog closes as the call starts. */
    createInvoice(spec) {
      this.openAggregatedInvoice = false;
      return this.produceNotice(spec, "invoice.notice.recreated");
    },
    closeAggregatedInvoice() {
      this.openAggregatedInvoice = false;
      this.action = null;
    },
    dismiss() {
      if (!this.startNoticeAction("dismiss")) return;
      this.produceNotice(
        {
          call: () =>
            this.series
              ? ApiGroupBookingService.dismissGroupInvoiceNotice(
                  undefined,
                  this.groupBooking.id
                )
              : ApiBookingService.dismissInvoiceNotice(this.booking.id),
          successKey: "invoice.notice.dismiss.success",
          errorKey: "booking-notice.dismiss-error",
          errorMessage: this.series
            ? getGroupBookingErrorMessage
            : getBookingErrorMessage,
        },
        "invoice.notice.dismiss.done"
      );
    },
  },
};
</script>
