<template>
  <CancellationLinkPage
    :title="$t('booking.userCancellation.confirm.title')"
    :loading="loading"
    :loading-text="$t('booking.userCancellation.confirm.loading')"
  >
    <template #default>
      <CancellationNotice v-if="linkState" :state="linkState">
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
            :hint="booking.contactHint"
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
    </template>
  </CancellationLinkPage>
</template>

<script>
import CancellationBookingCard from "@/components/Booking/CancellationBookingCard.vue";
import CancellationCustomerRefund from "@/components/Booking/CancellationCustomerRefund.vue";
import CancellationDateList from "@/components/Booking/CancellationDateList.vue";
import CancellationLinkPage from "@/components/Booking/CancellationLinkPage.vue";
import CancellationNotice from "@/components/Booking/CancellationNotice.vue";
import signedLinkPage from "@/mixins/signedLinkPage";
import ApiBookingService from "@/services/api/ApiBookingService";
import { customerRefundWording } from "@/utils/cancellationRefund";
import { oneOf } from "@/utils/routeQuery";

/**
 * Where the backend refuses the confirmation, the booking has changed: the
 * view, read again, says what can be confirmed by now. Where it cannot be
 * read, this is what the page says: the state of `CancellationNotice` by the
 * `code`. Every other failure may be tried again.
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

/**
 * The reason this page names itself for a date whose cancellation failed and
 * whose request is gone by now: a second click cancelled it, or the request
 * was replaced or dropped - the backend does not say which.
 */
const UNCONFIRMED = "unconfirmed";

const codeOf = (error) => error?.response?.data?.code;

/** The link no longer counts: replaced, confirmed already or dropped. */
const isOutdated = (error) =>
  error?.response?.status === 404 ||
  codeOf(error) === "cancellation_request_changed";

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
    CancellationLinkPage,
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
      /** The booking or dates had changed, so nothing was cancelled. */
      changed: false,
      /** Why the backend refused it, where the view does not say; else `null`. */
      refusal: null,
      /** The bookings the last confirmation cancelled. */
      cancelledIds: [],
      /** A cancellation receipt comes for one cancelled here, over all tries. */
      receipt: false,
      /** The last confirmation cancelled a part only. */
      restFailed: false,
      refreshing: false,
      /** The view is that of before the last confirmation: its sum is old. */
      outdatedView: false,
    };
  },
  computed: {
    link() {
      return {
        tenantId: this.tenantId,
        bookingId: oneOf(this.$route.query.id),
        hookId: oneOf(this.$route.query.hookId),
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
      const t = (key) =>
        this.$t(`booking.userCancellation.confirm.dates.${key}`);
      const started = this.cancelledIds.length > 0;
      const { bookings } = this.view;
      const isCancelled = ({ id }) => this.cancelledIds.includes(id);
      const wasCancelled = (booking) =>
        started &&
        !isCancelled(booking) &&
        booking.blockedReason === "cancelled";
      const isUnconfirmed = ({ blockedReason }) =>
        blockedReason === UNCONFIRMED;
      // The heading says it already.
      const withoutReason = (booking) => ({ ...booking, blockedReason: null });
      return [
        {
          key: "left",
          heading: started ? t("left") : t("toCancel"),
          bookings: bookings.filter(({ cancellable }) => cancellable),
        },
        {
          key: "cancelled",
          heading: t("cancelled"),
          bookings: bookings.filter(isCancelled).map(withoutReason),
        },
        {
          key: "alreadyCancelled",
          heading: t("alreadyCancelled"),
          bookings: bookings.filter(wasCancelled).map(withoutReason),
        },
        {
          key: "unconfirmed",
          heading: t("unconfirmed"),
          bookings: bookings.filter(isUnconfirmed),
        },
        {
          key: "leftOut",
          heading: started ? t("notCancelled") : t("leftOut"),
          bookings: bookings.filter(
            (booking) =>
              !booking.cancellable &&
              !isCancelled(booking) &&
              !wasCancelled(booking) &&
              !isUnconfirmed(booking)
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
      if (!this.failed) this.cancelledIds = cancelled.map(({ id }) => id);
      this.view = {
        ...this.view,
        cancellable: left.length > 0,
        bookings: bookings.map((booking) => ({
          ...booking,
          cancellable: left.includes(booking),
        })),
      };
      if (left.length > 0) await this.refresh();
      // The button is gone or far below: lead on to what became of it.
      await this.$nextTick();
      this.$refs.outcome?.focus();
    },
    async onRefused(error) {
      const code = codeOf(error);
      const ofSeries =
        code === "no_date_cancellable" ||
        (this.isSeries && SERIES_CHANGES.includes(code));
      if (!ofSeries && isOutdated(error)) {
        this.linkState = "outdated";
        return;
      }
      if (!ofSeries && !REFUSALS[code]) {
        this.failed = true;
        return;
      }
      this.restFailed = false;
      this.changed = true;
      await this.refresh();
      if (!ofSeries && this.outdatedView) this.refusal = REFUSALS[code];
    },
    /**
     * Reads the view again after a refusal or a confirmation that left
     * something. Where the request is gone after a part was cancelled, the
     * rest cannot be confirmed here any more.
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
          this.view = {
            ...this.view,
            cancellable: false,
            bookings: this.view.bookings.map((booking) =>
              booking.cancellable
                ? { ...booking, cancellable: false, blockedReason: UNCONFIRMED }
                : booking
            ),
          };
        } else {
          this.linkState = "outdated";
        }
      } finally {
        this.refreshing = false;
      }
    },
    /**
     * Whether a cancellation receipt comes for the booking, by the view before
     * the click: for one with a price. The dates of one state are cancelled
     * together, and several only requested without a document.
     */
    bringsReceipt({ id }) {
      const taken = this.view.bookings.filter(({ cancellable }) => cancellable);
      const isRequested = ({ status }) => status === "requested";
      const booking = taken.find((entry) => entry.id === id);
      return (
        booking?.refundPreview?.originalAmountEur > 0 &&
        !(isRequested(booking) && taken.filter(isRequested).length > 1)
      );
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
.verify-reject__outcome:focus {
  outline: none;
}

.verify-reject__content {
  display: flex;
  flex-direction: column;
  gap: var(--scb-space-4);
}
</style>
