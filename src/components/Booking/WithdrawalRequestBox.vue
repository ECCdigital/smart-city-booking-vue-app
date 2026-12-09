<template>
  <!--
    An open withdrawal request (glossary „Widerrufsanfrage“), as a section
    card like the page's others: when it came in, the refund the customer
    chose with the IBAN masked, and the decision. On a booking Annehmen runs
    the existing acceptance through the host; on a series both decisions
    take every date with a request open, each in its dialog here. Ablehnen
    asks for the mandatory reason.

    It waits for a decision, and says so three ways: the header tinted in the
    warning colour, a warning triangle, and for screen readers a region
    named by a heading that starts with „Handlungsbedarf“.
  -->
  <v-card
    v-if="request"
    outlined
    role="region"
    :aria-labelledby="headingId"
    class="withdrawal-request-box section-card"
  >
    <v-card-title class="section-header withdrawal-request-box__header">
      <v-icon>{{ icon }}</v-icon>
      <span :id="headingId" role="heading" aria-level="2">
        <span class="d-sr-only"
          >{{ $t("booking.withdrawalRequest.urgent") }}:
        </span>
        {{ title }}
      </span>
      <v-spacer />
      <v-icon class="withdrawal-request-box__urgent">mdi-alert</v-icon>
    </v-card-title>
    <v-divider />
    <v-card-text>
      <p class="text-body-2 mb-4">
        {{
          series
            ? $tc("booking.withdrawalRequest.hint-series", request.count)
            : $t("booking.withdrawalRequest.hint")
        }}
      </p>
      <div v-if="request.message" class="text-body-2">
        <span class="font-weight-bold"
          >{{ $t("booking.withdrawalRequest.message") }}:</span
        >
        <span class="withdrawal-request-box__message">{{
          request.message
        }}</span>
      </div>
      <div class="text-body-2" :class="{ 'mt-3': request.message }">
        <span class="font-weight-bold"
          >{{ $t("booking.withdrawalRequest.refund.label") }}:</span
        >
        {{ refundText }}
      </div>
      <div v-if="canDecide" class="d-flex flex-wrap justify-end mt-3">
        <v-btn
          outlined
          color="error"
          class="mr-2 mb-1 withdrawal-request-box__reject"
          @click="openReject"
        >
          <v-icon left small>mdi-close</v-icon>
          {{ $t("booking.withdrawalRequest.reject") }}
        </v-btn>
        <v-btn
          color="primary"
          class="mb-1 withdrawal-request-box__accept"
          @click="series ? openAccept() : $emit('accept')"
        >
          <v-icon left small>mdi-check</v-icon>
          {{ $t("booking.withdrawalRequest.accept") }}
        </v-btn>
      </div>
    </v-card-text>

    <v-dialog v-model="accepting" persistent max-width="520px">
      <v-card>
        <v-card-title class="d-flex align-center">
          <v-icon class="mr-2" color="orange">{{ icon }}</v-icon>
          <span class="text-h6">{{
            $t("booking.withdrawalRequest.acceptDialog.title")
          }}</span>
        </v-card-title>
        <v-card-text>
          <p class="text-body-2">
            {{
              $tc("booking.withdrawalRequest.acceptDialog.hint", request.count)
            }}
          </p>
          <v-alert v-if="error" type="error" border="left" class="mb-0">
            {{ error }}
          </v-alert>
        </v-card-text>
        <v-card-actions class="px-4 pb-4">
          <v-spacer />
          <v-btn text :disabled="inProgress" @click="accepting = false">
            {{ $t("actions.cancel") }}
          </v-btn>
          <v-btn color="primary" :loading="inProgress" @click="accept">
            {{ $t("booking.withdrawalRequest.accept") }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="rejecting" persistent max-width="520px">
      <v-card>
        <v-card-title class="d-flex align-center">
          <v-icon class="mr-2" color="error">mdi-close-circle-outline</v-icon>
          <span class="text-h6">{{
            $t("booking.withdrawalRequest.rejectDialog.title")
          }}</span>
        </v-card-title>
        <v-card-text>
          <p class="text-body-2">
            {{
              series
                ? $t("booking.withdrawalRequest.rejectDialog.hint-series")
                : $t("booking.withdrawalRequest.rejectDialog.hint")
            }}
          </p>
          <v-form ref="form" @submit.prevent="reject">
            <v-textarea
              v-model="reason"
              :label="$t('booking.withdrawalRequest.rejectDialog.reason')"
              :rules="reasonRules"
              outlined
              auto-grow
              rows="3"
              required
              :disabled="inProgress"
            />
          </v-form>
          <v-alert v-if="error" type="error" border="left" class="mb-0">
            {{ error }}
          </v-alert>
        </v-card-text>
        <v-card-actions class="px-4 pb-4">
          <v-spacer />
          <v-btn text :disabled="inProgress" @click="rejecting = false">
            {{ $t("actions.cancel") }}
          </v-btn>
          <v-btn color="error" :loading="inProgress" @click="reject">
            {{ $t("booking.withdrawalRequest.reject") }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-card>
</template>

<script>
import { mapActions } from "vuex";
import ApiBookingService from "@/services/api/ApiBookingService";
import ApiGroupBookingService from "@/services/api/ApiGroupBookingService";
import ToastService from "@/services/ToastService";
import {
  getApiErrorMessage,
  shouldRefetch,
} from "@/services/api/apiErrorMessage";
import {
  WITHDRAWAL_REQUEST_ICON,
  withdrawalRefundText,
  withdrawalRequestTitle,
} from "@/utils/withdrawalRequest";

export default {
  name: "WithdrawalRequestBox",
  props: {
    /**
     * As `openWithdrawalRequestOf()` reads it, for a series as
     * `groupWithdrawalRequestOf()` with the `ids` the acceptance names;
     * nothing renders without.
     */
    request: { type: Object, default: null },
    /** The booking whose request is decided, or `null` for a series. */
    bookingId: { type: String, default: null },
    /** The series whose open requests are decided together. */
    groupBookingId: { type: String, default: null },
    /** A series: `request.count` dates with a request open. */
    series: { type: Boolean, default: false },
    /** Whoever may transition bookings decides (`allowTransition`). */
    canDecide: { type: Boolean, default: false },
  },
  data() {
    return {
      icon: WITHDRAWAL_REQUEST_ICON,
      accepting: false,
      rejecting: false,
      reason: "",
      inProgress: false,
      error: null,
    };
  },
  computed: {
    headingId() {
      return `withdrawal-request-heading-${this._uid}`;
    },
    title() {
      return withdrawalRequestTitle(this.request);
    },
    refundText() {
      return withdrawalRefundText(this.request);
    },
    reasonRules() {
      return [
        (value) =>
          !!value?.trim() ||
          this.$t("booking.withdrawalRequest.rejectDialog.reason-required"),
      ];
    },
  },
  methods: {
    ...mapActions({ addToast: "toasts/add" }),
    openAccept() {
      this.error = null;
      this.accepting = true;
    },
    openReject() {
      this.reason = "";
      this.error = null;
      this.rejecting = true;
      this.$nextTick(() => this.$refs.form?.resetValidation());
    },
    accept() {
      // The requests shown: one sent again meanwhile is a 409, not accepted.
      const ids = this.request?.ids ?? [];
      return this.decide({
        call: () =>
          ApiGroupBookingService.acceptWithdrawal(this.groupBookingId, ids),
        doneKey: "booking.withdrawalRequest.accepted",
        failKey: "booking.withdrawalRequest.acceptError",
      });
    },
    reject() {
      if (!this.$refs.form.validate()) return;
      const reason = this.reason.trim();
      return this.decide({
        call: () =>
          this.series
            ? ApiGroupBookingService.rejectWithdrawal(
                this.groupBookingId,
                reason
              )
            : ApiBookingService.rejectWithdrawal(this.bookingId, reason),
        doneKey: "booking.withdrawalRequest.rejected",
        failKey: "booking.withdrawalRequest.rejectError",
      });
    },
    /** Runs a decision; the page reloads after it (`decided`). */
    async decide({ call, doneKey, failKey }) {
      if (this.inProgress) return;
      this.inProgress = true;
      this.error = null;
      try {
        await call();
        await this.addToast(ToastService.createToast(doneKey, "success"));
        this.close();
        this.$emit("decided");
      } catch (error) {
        // One message, in the dialog and in the toast alike.
        this.error = getApiErrorMessage(error, this.$t(`${failKey}.message`));
        await this.addToast({
          ...ToastService.createToast(failKey, "error"),
          message: this.error,
        });
        // Decided or gone meanwhile: the page shows what is current.
        if (shouldRefetch(error)) {
          this.close();
          this.$emit("decided");
        }
      } finally {
        this.inProgress = false;
      }
    },
    close() {
      this.accepting = false;
      this.rejecting = false;
    },
  },
};
</script>

<style scoped>
/* The section card's header strip, tinted: a decision is due. */
.v-card.section-card.withdrawal-request-box > .withdrawal-request-box__header {
  background-color: var(--scb-warning-tint);
}

/* Dark enough for 3:1 against the tint (WCAG 1.4.11). */
.v-card.section-card.withdrawal-request-box
  > .withdrawal-request-box__header
  > .v-icon.withdrawal-request-box__urgent {
  color: var(--v-warning-darken2);
  margin-right: 0 !important;
}

/* The customer's message keeps its line breaks. */
.withdrawal-request-box__message {
  white-space: pre-line;
}
</style>
