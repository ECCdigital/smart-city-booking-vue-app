<template>
  <v-container class="verify-reject d-flex justify-center">
    <v-card class="verify-reject__card pa-6">
      <v-img :src="appLogo" max-width="150" class="mb-4 mx-auto" />
      <h1 class="text-h5 font-weight-bold mb-4">
        {{ $t("booking.userCancellation.confirm.title") }}
      </h1>

      <div v-if="loading" class="d-flex flex-column align-center py-6">
        <v-progress-circular indeterminate color="primary" />
        <p class="mt-4 mb-0">
          {{ $t("booking.userCancellation.confirm.loading") }}
        </p>
      </div>

      <CancellationNotice v-else-if="linkState" :state="linkState">
        <v-btn
          v-if="linkState === 'error'"
          small
          outlined
          color="error"
          class="mt-3"
          data-test="cancellation-retry"
          @click="load"
        >
          {{ $t("booking.userCancellation.confirm.retry") }}
        </v-btn>
      </CancellationNotice>

      <div v-else class="verify-reject__content">
        <div v-if="cancelled" class="text-center" data-test="cancellation-done">
          <v-icon size="45" color="success">mdi-check-circle-outline</v-icon>
          <div class="text-h6 font-weight-bold mt-2">
            {{ $t("booking.userCancellation.confirm.done.title") }}
          </div>
          <p class="mb-0">
            {{
              free
                ? $t("booking.userCancellation.confirm.done.free")
                : $t("booking.userCancellation.confirm.done.receipt")
            }}
          </p>
        </div>

        <template v-for="booking in cancelled || view.bookings">
          <CancellationBookingCard
            :key="booking.id"
            :booking="booking"
            :tenant-name="view.tenantName"
          />
          <CancellationNotice
            v-if="booking.blockedReason"
            :key="`${booking.id}-notice`"
            :state="booking.blockedReason"
          />
        </template>

        <CancellationNotice v-if="refusal" :state="refusal" />
        <template v-else-if="view.cancellable && !cancelled">
          <p class="text-body-2 mb-0">
            {{ $t("booking.userCancellation.confirm.intro") }}
          </p>
          <CancellationCustomerRefund :preview="refund" :paid="view.paid" />
          <v-alert
            v-if="failed"
            type="error"
            text
            dense
            class="mb-0"
            data-test="cancellation-submit-error"
          >
            {{ $t("booking.userCancellation.confirm.failed") }}
          </v-alert>
          <!-- Right above the button: the amount is fixed at the confirmation. -->
          <div v-if="finalAmountHint" class="text-caption text--secondary">
            {{ finalAmountHint }}
          </div>
          <v-btn
            color="primary"
            block
            :loading="confirming"
            data-test="cancellation-confirm"
            @click="confirm"
          >
            {{ $t("booking.userCancellation.confirm.submit") }}
          </v-btn>
        </template>
      </div>
    </v-card>
  </v-container>
</template>

<script>
import CancellationBookingCard from "@/components/Booking/CancellationBookingCard.vue";
import CancellationCustomerRefund from "@/components/Booking/CancellationCustomerRefund.vue";
import CancellationNotice from "@/components/Booking/CancellationNotice.vue";
import signedLinkPage from "@/mixins/signedLinkPage";
import ApiBookingService from "@/services/api/ApiBookingService";
import { customerRefundWording } from "@/utils/cancellationRefund";

/**
 * What the page says where the backend refuses the confirmation for good: the
 * state of `CancellationNotice` by the `code`. Every other failure may be
 * tried again.
 */
const REFUSALS = {
  booking_ended: "ended",
  booking_user_cancellation_disabled: "policy",
  invalid_transition: "blocked",
};

/** The link no longer counts: replaced, confirmed already or dropped. */
const isOutdated = (error) =>
  error?.response?.status === 404 ||
  error?.response?.data?.code === "cancellation_request_changed";

const one = (value) => (Array.isArray(value) ? value[0] : value);

/**
 * The page „Stornierung bestätigen“ of the mail that follows a cancellation
 * request (`/booking/verify-reject/:tenantId?id=…&hookId=…`), without a
 * sign-in. It shows what the request would cancel and refund now; the click
 * cancels. Mails from before 4.7 link here also on an instance with a
 * storefront, so the route stays there.
 */
export default {
  name: "VerifyRejectBooking",
  components: {
    CancellationBookingCard,
    CancellationCustomerRefund,
    CancellationNotice,
  },
  mixins: [signedLinkPage],
  props: {
    tenantId: {
      type: String,
    },
  },
  data() {
    return {
      loading: true,
      /** Why there is no view: `invalid`, `outdated` or `error`, else `null`. */
      linkState: null,
      view: null,
      confirming: false,
      /** The confirmation failed and may be tried again. */
      failed: false,
      /** Why the backend refused it for good, else `null`. */
      refusal: null,
      /** The bookings it cancelled, else `null`. */
      cancelled: null,
    };
  },
  computed: {
    appLogo() {
      return process.env.BASE_URL + "/app-logo.png";
    },
    link() {
      return {
        tenantId: this.tenantId,
        bookingId: one(this.$route.query.id),
        hookId: one(this.$route.query.hookId),
      };
    },
    /**
     * The refund over all bookings, which the view has at its top. Without
     * the list: the payment hint would sum its entries instead.
     */
    refund() {
      return { ...this.view, bookings: undefined };
    },
    /** Without a price there is neither an amount nor a receipt. */
    free() {
      return !(this.view.originalAmountEur > 0);
    },
    finalAmountHint() {
      return this.free ? "" : customerRefundWording(!this.view.paid).footer;
    },
  },
  created() {
    this.load();
  },
  methods: {
    async load() {
      this.linkState = null;
      if (!this.link.bookingId || !this.link.hookId) {
        this.linkState = "invalid";
        this.loading = false;
        return;
      }
      this.loading = true;
      try {
        this.view = await ApiBookingService.getHookCancellationRefundPreview(
          this.link
        );
      } catch (error) {
        this.linkState = isOutdated(error) ? "outdated" : "error";
      } finally {
        this.loading = false;
      }
    },
    async confirm() {
      if (this.confirming) return;
      this.confirming = true;
      this.failed = false;
      try {
        const { bookings } = await ApiBookingService.releaseBookingHook(
          this.link
        );
        // The list says what was cancelled, not the 200 alone.
        const cancelled = bookings.filter(
          ({ outcome }) => outcome === "cancelled"
        );
        this.cancelled = cancelled.length > 0 ? cancelled : null;
        this.failed = !this.cancelled;
      } catch (error) {
        if (isOutdated(error)) {
          this.linkState = "outdated";
          return;
        }
        this.refusal = REFUSALS[error?.response?.data?.code] || null;
        this.failed = !this.refusal;
      } finally {
        this.confirming = false;
      }
    },
  },
};
</script>

<style scoped>
.verify-reject {
  min-height: 100vh;
  align-items: center;
}

.verify-reject__card {
  width: 100%;
  border-radius: var(--scb-radius-popover) !important;
  max-width: 560px;
}

.verify-reject__content {
  display: flex;
  flex-direction: column;
  gap: var(--scb-space-4);
}
</style>
