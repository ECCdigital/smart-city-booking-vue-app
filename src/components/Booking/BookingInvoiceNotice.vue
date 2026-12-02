<template>
  <div
    ref="anchor"
    class="booking-invoice-notice"
    :class="{ 'booking-invoice-notice--shown': outdated }"
    tabindex="-1"
  >
    <section
      v-if="outdated"
      class="booking-invoice-notice__box"
      :aria-labelledby="headingId"
      :aria-describedby="textId"
      data-test="booking-invoice-notice"
    >
      <div class="booking-invoice-notice__body">
        <v-icon class="booking-invoice-notice__icon" color="warning" small>
          mdi-alert-outline
        </v-icon>
        <div>
          <p :id="headingId" class="booking-invoice-notice__heading">
            {{ $t(`${textPrefix}.title`) }}
          </p>
          <p :id="textId" class="booking-invoice-notice__text">
            {{ $t(`${textPrefix}.text`) }}
          </p>
        </div>
      </div>
      <div
        class="booking-invoice-notice__actions"
        role="group"
        :aria-labelledby="headingId"
      >
        <v-btn
          small
          depressed
          color="primary"
          :loading="busyAction === 'send'"
          :disabled="isOtherBusy('send')"
          @click="create(true)"
        >
          {{ $t("booking.page.documents.invoice-resend") }}
        </v-btn>
        <v-btn
          small
          outlined
          color="primary"
          :loading="busyAction === 'only'"
          :disabled="isOtherBusy('only')"
          @click="create(false)"
        >
          {{ $t("booking.page.documents.invoice-recreate") }}
        </v-btn>
        <v-btn
          small
          outlined
          :loading="busyAction === 'dismiss'"
          :disabled="isOtherBusy('dismiss')"
          @click="dismiss"
        >
          {{ $t("invoice.notice.dismiss.label") }}
        </v-btn>
      </div>
      <v-alert
        v-if="errors.notice"
        type="error"
        dense
        outlined
        class="mt-3 mb-0"
      >
        {{ errors.notice }}
      </v-alert>
    </section>
    <p class="d-sr-only" role="status" aria-live="polite">
      {{ announcement }}
    </p>

    <GroupBookingCreateInvoice
      v-if="!series && groupBooking"
      :open="openAggregatedInvoice"
      :booking-id="booking.id"
      :send-email="pendingSendEmail"
      :error="errors.notice"
      :in-progress="busy.notice"
      @close="closeAggregatedInvoice"
      @create-single-invoice="produce(singleInvoiceSpec(pendingSendEmail))"
      @create-group-invoice="produce(groupInvoiceSpec(pendingSendEmail))"
    />
  </div>
</template>

<script>
import ApiBookingService from "@/services/api/ApiBookingService";
import ApiGroupBookingService from "@/services/api/ApiGroupBookingService";
import GroupBookingCreateInvoice from "@/components/Booking/GroupBookingCreateInvoice.vue";
import documentProduction from "@/mixins/documentProduction";
import {
  getBookingErrorMessage,
  getGroupBookingErrorMessage,
} from "@/utils/errorMessages";
import { groupUsesInvoicePayment } from "@/utils/groupBookingInvoices";
import {
  isGroupInvoiceOutdated,
  isInvoiceOutdated,
} from "@/utils/invoiceNotice";
import { groupInvoiceSpec, singleInvoiceSpec } from "@/utils/invoiceProduction";

let uid = 0;

/**
 * The notice above Buchungsobjekte that the invoice no longer matches the
 * booking: period or total price changed after the newest invoice. It offers
 * the "Rechnung" menu's two actions - for a series member after the single /
 * aggregated choice - and "Keine neue Rechnung". Without `booking` it is the
 * series page's notice for the aggregated invoice. Feedback is
 * `documentProduction`'s; a success asks the page to `reload`.
 *
 * A region named by its heading, not an alert: it stands from the page load
 * on, so a screen reader finds it in reading order instead of having it read
 * out unasked. Once it is gone after one of its actions, the focus stays on
 * this block's root, which stays in place, since the button that had it went
 * with the notice (WCAG 2.4.3); the status region says what happened (WCAG
 * 4.1.3).
 */
export default {
  name: "BookingInvoiceNotice",
  components: { GroupBookingCreateInvoice },
  mixins: [documentProduction],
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
    uid += 1;
    return {
      headingId: `booking-invoice-notice-${uid}-title`,
      textId: `booking-invoice-notice-${uid}-text`,
      busy: { notice: false },
      errors: { notice: null },
      openAggregatedInvoice: false,
      pendingSendEmail: false,
      /** "send", "only" or "dismiss" while an action runs or waits for the aggregated choice. */
      action: null,
      /** The message to announce once the notice is gone after a successful action. */
      handoff: null,
      announcement: "",
    };
  },
  computed: {
    series() {
      return !this.booking;
    },
    outdated() {
      if (!this.series) return isInvoiceOutdated(this.booking);
      const members = (this.groupBooking?.bookings || []).filter(Boolean);
      return (
        groupUsesInvoicePayment(members) && isGroupInvoiceOutdated(members)
      );
    },
    textPrefix() {
      return this.series ? "invoice.notice.series" : "invoice.notice.single";
    },
    busyAction() {
      return this.busy.notice ? this.action : null;
    },
  },
  watch: {
    outdated(outdated, before) {
      if (before && !outdated) this.handOff();
    },
  },
  methods: {
    isOtherBusy(action) {
      return this.busy.notice && this.action !== action;
    },
    singleInvoiceSpec(sendEmail) {
      return singleInvoiceSpec(this.booking.id, sendEmail);
    },
    groupInvoiceSpec(sendEmail) {
      return groupInvoiceSpec(this.groupBooking.id, sendEmail);
    },
    create(sendEmail) {
      if (this.busy.notice) return;
      this.action = sendEmail ? "send" : "only";
      if (this.series) {
        this.produce(this.groupInvoiceSpec(sendEmail));
      } else if (this.groupBooking?.id) {
        this.pendingSendEmail = sendEmail;
        this.openAggregatedInvoice = true;
      } else {
        this.produce(this.singleInvoiceSpec(sendEmail));
      }
    },
    closeAggregatedInvoice() {
      this.openAggregatedInvoice = false;
      this.action = null;
    },
    dismiss() {
      if (this.busy.notice) return;
      this.action = "dismiss";
      this.produce({
        call: () =>
          this.series
            ? ApiGroupBookingService.dismissGroupInvoiceNotice(
                undefined,
                this.groupBooking.id
              )
            : ApiBookingService.dismissInvoiceNotice(this.booking.id),
        successKey: "invoice.notice.dismiss.success",
        errorKey: "invoice.notice.dismiss.error",
        errorMessage: this.series
          ? getGroupBookingErrorMessage
          : getBookingErrorMessage,
      });
    },
    /** One action end to end; the aggregated-choice dialog closes as the call starts. */
    async produce(spec) {
      this.openAggregatedInvoice = false;
      await this.produceDocument("notice", spec);
      if (!this.errors.notice) {
        this.handoff =
          this.action === "dismiss"
            ? "invoice.notice.dismiss.done"
            : "invoice.notice.recreated";
      }
      this.action = null;
      if (!this.outdated) this.handOff();
    },
    handOff() {
      if (!this.handoff) return;
      const key = this.handoff;
      this.handoff = null;
      // Emptied first, so that the same message is announced again.
      this.announcement = "";
      this.$nextTick(() => {
        this.announcement = this.$t(key);
        this.$refs.anchor?.focus();
      });
    },
  },
};
</script>

<style scoped>
.booking-invoice-notice--shown {
  margin-bottom: var(--scb-gap-cards);
}

/* The root only holds the reading position; it is no control to show a ring for. */
.booking-invoice-notice:focus {
  outline: none;
}

.booking-invoice-notice__box {
  padding: var(--scb-space-3) var(--scb-space-4);
  border-left: 4px solid var(--v-warning-base);
  border-radius: var(--scb-radius-control);
  background: var(--scb-warning-tint);
  color: var(--scb-text);
}

.booking-invoice-notice__body {
  display: flex;
  align-items: flex-start;
  gap: var(--scb-space-2);
}

.booking-invoice-notice__icon {
  margin-top: 2px;
}

.booking-invoice-notice__heading {
  margin: 0;
  font-size: var(--scb-font-size-md);
  font-weight: var(--scb-font-weight-semibold);
  line-height: var(--scb-line-height-base);
}

.booking-invoice-notice__text {
  margin: var(--scb-space-1) 0 0;
  font-size: var(--scb-font-size-sm);
  line-height: var(--scb-line-height-base);
}

.booking-invoice-notice__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--scb-space-2);
  margin-top: var(--scb-space-3);
}

/* A focus ring of its own: the buttons' focus overlay alone is faint on the tint (WCAG 2.4.7). */
.booking-invoice-notice__actions .v-btn:focus-visible {
  outline: 2px solid var(--scb-text);
  outline-offset: 2px;
}
</style>
