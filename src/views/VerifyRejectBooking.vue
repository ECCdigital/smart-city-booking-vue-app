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
        <div
          v-if="cancelledIds.length"
          ref="outcome"
          tabindex="-1"
          class="verify-reject__outcome"
        >
          <div v-if="done" class="text-center" data-test="cancellation-done">
            <v-icon size="45" color="success">mdi-check-circle-outline</v-icon>
            <div class="text-h6 font-weight-bold mt-2">
              {{ doneText("title") }}
            </div>
            <p class="mb-0">
              {{ receipt ? doneText("receipt") : doneText("free") }}
            </p>
          </div>
          <v-alert
            v-else
            type="warning"
            text
            class="mb-0"
            data-test="cancellation-partial"
          >
            <div class="font-weight-bold">
              {{ $t("booking.userCancellation.confirm.partial.title") }}
            </div>
            <div>{{ $t("booking.userCancellation.confirm.partial.text") }}</div>
          </v-alert>
        </div>

        <template v-if="isSeries">
          <div v-if="view.tenantName" class="text-body-2 text--secondary">
            {{ view.tenantName }}
          </div>
          <CancellationDateList
            v-for="group in groups"
            :key="group.key"
            :heading="group.heading"
            :bookings="group.bookings"
          />
        </template>
        <template v-for="booking in view.bookings" v-else>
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
        <CancellationNotice v-else-if="outdatedView" state="error">
          <v-btn
            small
            outlined
            color="error"
            class="mt-3"
            :loading="refreshing"
            data-test="cancellation-retry"
            @click="refresh"
          >
            {{ $t("booking.userCancellation.confirm.retry") }}
          </v-btn>
        </CancellationNotice>
        <template v-else-if="view.cancellable">
          <v-alert
            v-if="changed"
            type="info"
            text
            dense
            class="text-body-2 mb-0"
            data-test="cancellation-changed"
          >
            {{ $t("booking.userCancellation.confirm.changed") }}
          </v-alert>
          <p v-if="!cancelledIds.length" class="text-body-2 mb-0">
            {{
              isSeries
                ? $t("booking.userCancellation.confirm.introSeries")
                : $t("booking.userCancellation.confirm.intro")
            }}
          </p>
          <div v-for="part in refunds" :key="part.key">
            <h2 v-if="part.heading" class="text-subtitle-2 font-weight-bold">
              {{ part.heading }}
            </h2>
            <CancellationCustomerRefund
              :preview="part.preview"
              :paid="part.paid"
            />
          </div>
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
            {{
              cancelledIds.length
                ? $t("booking.userCancellation.confirm.submitRest")
                : $t("booking.userCancellation.confirm.submit")
            }}
          </v-btn>
        </template>
        <CancellationNotice v-else-if="isSeries && !done" state="none" />
      </div>
    </v-card>
  </v-container>
</template>

<script>
import CancellationBookingCard from "@/components/Booking/CancellationBookingCard.vue";
import CancellationCustomerRefund from "@/components/Booking/CancellationCustomerRefund.vue";
import CancellationDateList from "@/components/Booking/CancellationDateList.vue";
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

/**
 * What a series answers where its dates have changed: the link may still
 * count for others, so the page reads them again.
 */
const SERIES_CHANGES = ["cancellation_request_changed", "invalid_transition"];

const codeOf = (error) => error?.response?.data?.code;

/** The link no longer counts: replaced, confirmed already or dropped. */
const isOutdated = (error) =>
  error?.response?.status === 404 ||
  codeOf(error) === "cancellation_request_changed";

const one = (value) => (Array.isArray(value) ? value[0] : value);

/**
 * The page „Stornierung bestätigen“ of the mail that follows a cancellation
 * request (`/booking/verify-reject/:tenantId?id=…&hookId=…`), without a
 * sign-in. It shows what the request would cancel and refund now; the click
 * cancels. The request of a series has several `bookings`: the page names
 * those left out with their reason and, where a part failed, confirms the
 * rest over the same link. Mails from before 4.7 link here also on an
 * instance with a storefront, so the route stays there.
 */
export default {
  name: "VerifyRejectBooking",
  components: {
    CancellationBookingCard,
    CancellationCustomerRefund,
    CancellationDateList,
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
      /** Dates of the series had changed, so nothing was cancelled. */
      changed: false,
      /** Why the backend refused it for good, else `null`. */
      refusal: null,
      /** The bookings cancelled here, over all tries. */
      cancelledIds: [],
      /** A cancellation receipt comes for one of them. */
      receipt: false,
      /** The last confirmation cancelled a part only. */
      restFailed: false,
      refreshing: false,
      /** The view is that of before the last confirmation: its sum is old. */
      outdatedView: false,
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
    isSeries() {
      return this.view.bookings.length > 1;
    },
    /** Cancelled, with nothing left to confirm. */
    done() {
      return this.cancelledIds.length > 0 && !this.view.cancellable;
    },
    /** The dates of a series by what becomes or became of them. */
    groups() {
      const isCancelled = ({ id }) => this.cancelledIds.includes(id);
      const t = (key) =>
        this.$t(`booking.userCancellation.confirm.dates.${key}`);
      const started = this.cancelledIds.length > 0;
      const { bookings } = this.view;
      return [
        {
          key: "left",
          heading: started ? t("left") : t("toCancel"),
          bookings: bookings.filter(({ cancellable }) => cancellable),
        },
        {
          key: "cancelled",
          heading: t("cancelled"),
          // The heading says it: read again, the reason does too.
          bookings: bookings
            .filter(isCancelled)
            .map((booking) => ({ ...booking, blockedReason: null })),
        },
        {
          key: "leftOut",
          heading: started ? t("notCancelled") : t("leftOut"),
          bookings: bookings.filter(
            (booking) => !booking.cancellable && !isCancelled(booking)
          ),
        },
      ].filter((group) => group.bookings.length > 0);
    },
    /**
     * The refund over all bookings, which the view has at its top - for
     * paid and unpaid dates left together one each.
     */
    refunds() {
      const { unpaidRefundPreview: unpaid, paid, ...view } = this.view;
      const t = (key) =>
        this.$t(`booking.userCancellation.confirm.refund.${key}`);
      const all = {
        key: "all",
        heading: unpaid ? t("paid") : "",
        preview: { ...view, bookings: undefined },
        paid,
      };
      return unpaid
        ? [
            all,
            {
              key: "unpaid",
              heading: t("unpaid"),
              preview: unpaid,
              paid: false,
            },
          ]
        : [all];
    },
    finalAmountHint() {
      const { originalAmountEur, paid, unpaidRefundPreview } = this.view;
      // Without a price there is no amount.
      if (!(originalAmountEur > 0)) return "";
      return customerRefundWording(!paid || !!unpaidRefundPreview).footer;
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
      this.changed = false;
      try {
        const { bookings } = await ApiBookingService.releaseBookingHook(
          this.link
        );
        await this.onConfirmed(bookings);
      } catch (error) {
        await this.onRefused(error);
      } finally {
        this.confirming = false;
      }
    },
    /** The list says what was cancelled, not the 200 alone. */
    async onConfirmed(bookings) {
      const withOutcome = (wanted) =>
        bookings.filter(({ outcome }) => outcome === wanted);
      const cancelled = withOutcome("cancelled");
      const left = withOutcome("failed");
      this.receipt = this.receipt || cancelled.some(this.bringsReceipt);
      this.failed = cancelled.length === 0;
      this.restFailed = left.length > 0 && !this.failed;
      this.settle(bookings, cancelled, left);
      if (left.length > 0) await this.refresh();
      // The button is gone or far below: lead on to what became of it.
      await this.$nextTick();
      this.$refs.outcome?.focus();
    },
    /** Takes over what became of the bookings; `left` can be confirmed again. */
    settle(bookings, cancelled, left = []) {
      this.cancelledIds = [
        ...this.cancelledIds,
        ...cancelled.map(({ id }) => id),
      ];
      this.view = {
        ...this.view,
        cancellable: left.length > 0,
        bookings: bookings.map((booking) => ({
          ...booking,
          cancellable: left.includes(booking),
        })),
      };
    },
    async onRefused(error) {
      const code = codeOf(error);
      if (
        code === "no_date_cancellable" ||
        (this.isSeries && SERIES_CHANGES.includes(code))
      ) {
        this.restFailed = false;
        this.changed = true;
        await this.refresh();
        return;
      }
      if (isOutdated(error)) {
        this.linkState = "outdated";
        return;
      }
      this.refusal = REFUSALS[code] || null;
      this.failed = !this.refusal;
    },
    /**
     * Reads the view again after a confirmation that left something. Where
     * the request is gone after a part was cancelled, a second click at the
     * same moment has done the rest.
     */
    async refresh() {
      this.refreshing = true;
      try {
        this.view = await ApiBookingService.getHookCancellationRefundPreview(
          this.link
        );
        this.outdatedView = false;
      } catch (error) {
        if (!isOutdated(error)) {
          this.outdatedView = true;
        } else if (this.restFailed) {
          this.outdatedView = false;
          const { bookings } = this.view;
          this.settle(
            bookings,
            bookings.filter(({ cancellable }) => cancellable)
          );
        } else {
          this.linkState = "outdated";
        }
      } finally {
        this.refreshing = false;
      }
    },
    /**
     * Whether a cancellation receipt comes for the booking: for one with a
     * price, at a series not for a date only requested.
     */
    bringsReceipt({ id }) {
      if (!this.isSeries) return this.view.originalAmountEur > 0;
      const { status, refundPreview } =
        this.view.bookings.find((booking) => booking.id === id) || {};
      return status !== "requested" && refundPreview?.originalAmountEur > 0;
    },
    doneText(key) {
      return this.$t(
        `booking.userCancellation.confirm.${
          this.isSeries ? "doneSeries" : "done"
        }.${key}`
      );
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

.verify-reject__outcome:focus {
  outline: none;
}

.verify-reject__content {
  display: flex;
  flex-direction: column;
  gap: var(--scb-space-4);
}
</style>
