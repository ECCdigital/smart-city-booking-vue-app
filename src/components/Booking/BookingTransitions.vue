<template>
  <div class="booking-transitions">
    <v-dialog
      v-if="booking"
      :value="dialog === 'confirm'"
      persistent
      max-width="520px"
    >
      <v-card>
        <v-card-title class="d-flex align-center py-4 px-6">
          <v-icon left>mdi-check</v-icon>
          <span class="text-h5">{{
            $t("booking.proofState.release-title")
          }}</span>
          <v-spacer />
          <v-btn icon @click="closeDialog">
            <v-icon>mdi-close</v-icon>
          </v-btn>
        </v-card-title>
        <v-divider />
        <v-card-text class="pa-6">
          <BookingProofReleaseHint :bookings="[booking]" class="mb-4" />
          <p class="mb-0">
            {{ $t("booking.proofState.release-question", { id: booking.id }) }}
          </p>
          <v-alert
            v-if="error"
            type="error"
            border="left"
            elevation="2"
            class="mt-4 mb-0"
          >
            {{ error }}
          </v-alert>
        </v-card-text>
        <v-divider />
        <v-card-actions class="justify-end px-6 py-4">
          <v-btn outlined @click="closeDialog">Abbrechen</v-btn>
          <v-btn color="primary" :loading="inProgress" @click="confirmSingle">
            <v-icon left small>mdi-check</v-icon>
            {{ $t("booking.action.confirm") }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
    <GroupBookingCommitDialog
      v-if="booking"
      :booking-id="booking.id"
      :group-bookings="members"
      :series-only="seriesOnly"
      :open="dialog === 'commitGroup'"
      :in-progress="inProgress"
      :error="error"
      @close="closeDialog"
      @commit-single-booking="confirmSingle"
      @commit-group-booking="confirmGroup"
    />
    <BookingPayDialog
      v-if="booking"
      :booking-id="booking.id"
      :open="dialog === 'pay'"
      :has-group-booking="!!groupBooking"
      :group-bookings="members"
      :series-only="seriesOnly"
      :in-progress="inProgress"
      :error="error"
      @close="closeDialog"
      @pay-single-booking="paySingle"
      @pay-group-booking="payGroup"
    />
    <BookingRejectConformationDialog
      v-if="booking"
      :to-reject="booking"
      :open="dialog === 'cancel'"
      :loading="inProgress"
      :error="error"
      @close="closeDialog"
      @reject-booking="cancelSingle"
    />
    <GroupBookingRejectConformationDialog
      v-if="booking"
      :to-reject="booking"
      :group-booking-id="groupBooking?.id"
      :group-bookings="members"
      :series-only="seriesOnly"
      :open="dialog === 'cancelGroup'"
      :in-progress="inProgress"
      :error="error"
      @close="closeDialog"
      @reject-single-booking="cancelSingle"
      @reject-group-booking="cancelGroup"
    />
    <GroupBookingReinstateDialog
      v-if="booking"
      :to-reinstate="booking"
      :group-bookings="members"
      :series-only="seriesOnly"
      :conflicts="groupConflicts"
      :open="dialog === 'reinstateGroup'"
      :in-progress="inProgress"
      :error="error"
      @close="closeDialog"
      @reinstate-single-booking="reinstate"
      @reinstate-group-booking="reinstateGroup"
    />
    <v-dialog
      v-if="booking"
      :value="dialog === 'reinstate'"
      persistent
      scrollable
      max-width="520px"
    >
      <v-card>
        <v-card-title class="d-flex align-center py-4 px-6">
          <v-icon left>mdi-restore</v-icon>
          <span class="text-h5">{{
            $t("booking.reinstate.dialog.title")
          }}</span>
          <v-spacer />
          <v-btn icon @click="closeDialog">
            <v-icon>mdi-close</v-icon>
          </v-btn>
        </v-card-title>
        <v-divider />
        <v-card-text class="pa-6">
          <p class="mb-0">{{ reinstateHint }}</p>
          <v-alert
            v-if="conflicts.length > 0"
            type="warning"
            border="left"
            text
            class="mt-4 mb-0 reinstate-conflicts"
          >
            <p class="mb-2">
              {{ $tc("booking.reinstate.conflict.intro", conflictRows.length) }}
            </p>
            <ul class="mb-2">
              <li
                v-for="{ conflict, other } in conflictRows"
                :key="`${conflict.bookableId}-${other.id}`"
              >
                <a
                  :href="bookingHref(other.id)"
                  target="_blank"
                  rel="noopener"
                  >{{ other.id }}</a
                >
                {{ $t("booking.reinstate.conflict.for") }} „<span
                  :class="{
                    'reinstate-conflicts__taken': !takenThrough(other),
                  }"
                  >{{ String(conflict.title || "").trim() }}</span
                >“<template v-if="other.parent">
                  {{ $t("booking.reinstate.conflict.via-parent") }} „<span
                    class="reinstate-conflicts__taken"
                    >{{ String(other.parent.title || "").trim() }}</span
                  >“</template
                ><template v-else-if="other.child">
                  {{ $t("booking.reinstate.conflict.via-child") }} „<span
                    class="reinstate-conflicts__taken"
                    >{{ String(other.child.title || "").trim() }}</span
                  >“</template
                >
                ({{ formatPeriod(other) }})
              </li>
            </ul>
            <p class="mb-0">{{ $t("booking.reinstate.conflict.question") }}</p>
          </v-alert>
          <v-alert
            v-if="error"
            type="error"
            border="left"
            elevation="2"
            class="mt-4 mb-0"
          >
            {{ error }}
          </v-alert>
        </v-card-text>
        <v-divider />
        <v-card-actions class="justify-end px-6 py-4">
          <v-btn outlined @click="closeDialog">Abbrechen</v-btn>
          <v-btn color="primary" :loading="inProgress" @click="reinstate">
            <v-icon left small>mdi-restore</v-icon>
            {{
              conflicts.length > 0
                ? $t("booking.reinstate.conflict.proceed")
                : $t("booking.action.reinstate")
            }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
    <v-dialog
      v-if="booking"
      :value="dialog === 'acceptWithdrawal'"
      persistent
      max-width="520px"
    >
      <v-card>
        <v-card-title class="d-flex align-center">
          <v-icon class="mr-2" color="orange">mdi-undo-variant</v-icon>
          <span class="text-h6">{{
            $t("booking.acceptWithdrawal.dialog.title")
          }}</span>
        </v-card-title>
        <v-card-text>
          <i18n
            path="booking.acceptWithdrawal.dialog.hint"
            tag="p"
            class="text-body-2"
          >
            <template #id>
              <strong
                ><em>{{ booking.id }}</em></strong
              >
            </template>
          </i18n>
          <p class="mb-0 text-body-2">{{ withdrawalPaymentHint }}</p>
        </v-card-text>
        <v-card-text v-if="error" class="pt-0">
          <v-alert type="error" border="left" elevation="2" class="mb-0">
            {{ error }}
          </v-alert>
        </v-card-text>
        <v-card-actions class="px-4 pb-4">
          <v-spacer />
          <v-btn text @click="closeDialog">Abbrechen</v-btn>
          <v-btn
            color="primary"
            :loading="inProgress"
            @click="acceptWithdrawal"
          >
            {{ $t("booking.action.acceptWithdrawal") }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<script>
import { mapActions } from "vuex";
import ApiBookingService from "@/services/api/ApiBookingService";
import ApiGroupBookingService from "@/services/api/ApiGroupBookingService";
import GroupBookingCommitDialog from "@/components/Booking/GroupBookingCommitDialog.vue";
import BookingPayDialog from "@/components/Booking/BookingPayDialog.vue";
import BookingProofReleaseHint from "@/components/Booking/BookingProofReleaseHint.vue";
import BookingRejectConformationDialog from "@/components/Booking/BookingRejectConformationDialog.vue";
import GroupBookingRejectConformationDialog from "@/components/Booking/GroupBookingRejectConformationDialog.vue";
import GroupBookingReinstateDialog from "@/components/Booking/GroupBookingReinstateDialog.vue";
import ProcessingService from "@/services/ProcessingService";
import ToastService from "@/services/ToastService";
import {
  getBookingErrorMessage,
  getGroupBookingErrorMessage,
} from "@/utils/errorMessages";
import {
  BOOKING_ACTION,
  BOOKING_STATUS,
  MIXED,
  allowsAction,
  groupAllowsAction,
  groupBookingStatus,
  isFree,
} from "@/utils/bookingStatus";
import {
  getApiErrorMessage,
  getBookingValidationReasons,
  getGroupReinstatementConflicts,
  getReinstatementConflicts,
  shouldRefetch,
} from "@/services/api/apiErrorMessage";
import FormatService from "@/services/FormatService";
import { openProofCountOf } from "@/utils/customerUploads";
import { openWithdrawalRequestOf } from "@/utils/withdrawalRequest";
import { bookingPageRoute } from "@/utils/bookingPageRoutes";

/**
 * The one place the admin's four transitions run (spec E2, E3): Freigeben,
 * Als bezahlt markieren, Ablehnen / Stornieren and Wiederherstellen, each an
 * immediate call of its own route. A host mounts this once, renders only the
 * triggers, and drives it through `start(action, target)`; it answers with
 * `transitioned` on success and `failed` after it has handled the error
 * (spec E5): the message is read centrally, toasted, kept inline in the
 * open dialog, and `refetch` tells the host to reload after a 409 or 404.
 */
export default {
  name: "BookingTransitions",
  components: {
    BookingProofReleaseHint,
    GroupBookingCommitDialog,
    BookingPayDialog,
    BookingRejectConformationDialog,
    GroupBookingRejectConformationDialog,
    GroupBookingReinstateDialog,
  },
  data() {
    return {
      target: null,
      dialog: null,
      inProgress: false,
      error: null,
      /** What a reinstatement would book twice; once named, the next click reinstates anyway. */
      conflicts: [],
      /** The members a series reinstatement would book twice, once the route named them. */
      groupConflicts: [],
    };
  },
  computed: {
    booking() {
      return this.target?.booking || null;
    },
    groupBooking() {
      return this.target?.groupBooking || null;
    },
    members() {
      return this.target?.bookings || [];
    },
    /** The host acts on the series as a whole; the dialogs offer no "Nur diese Buchung". */
    seriesOnly() {
      return this.target?.seriesOnly === true;
    },
    reinstateHint() {
      const key =
        this.booking?.status === BOOKING_STATUS.CANCELLED
          ? "booking.reinstate.dialog.hint-cancelled"
          : "booking.reinstate.dialog.hint-rejected";
      return this.$t(key, { id: this.booking?.id });
    },
    /** One row per booking in the way, with the position it collides on. */
    conflictRows() {
      return this.conflicts.flatMap((conflict) =>
        (conflict.bookings || []).map((other) => ({ conflict, other }))
      );
    },
    /**
     * A withdrawal costs nothing: a paid booking is refunded in full, the
     * price of one not yet confirmed or paid lapses.
     */
    withdrawalPaymentHint() {
      const key = "booking.acceptWithdrawal.dialog";
      if (isFree(this.booking)) return this.$t(`${key}.hint-no-cost`);
      return this.booking?.status === BOOKING_STATUS.CONFIRMED
        ? this.$t(`${key}.hint-refund`)
        : this.$t(`${key}.hint-lapse`);
    },
  },
  methods: {
    ...mapActions({ addToast: "toasts/add" }),

    /**
     * `target` is `{ booking }` for a single booking or
     * `{ booking, groupBooking, bookings }` for a member of a series, where
     * `bookings` are the members and `booking` the one the action was
     * triggered from (`transitionTarget()` builds both). A series drawer
     * adds `seriesOnly: true` to act on the whole series: the group dialogs
     * then offer no "Nur diese Buchung", and the action is gated on the
     * members' shared state instead of the one member's. Availability is
     * otherwise the host's business (`allowsAction`); the module only
     * refuses what the state forbids.
     */
    start(action, target) {
      this.target = target;
      this.error = null;
      this.conflicts = [];
      this.groupConflicts = [];
      if (this.seriesOnly) {
        // There is no series-wide withdrawal: a withdrawal is accepted per
        // booking.
        if (action === BOOKING_ACTION.ACCEPT_WITHDRAWAL) {
          this.refuse(action, "group-booking.transition.not-allowed");
          return;
        }
        if (!groupAllowsAction(this.members, action)) {
          this.groupAllows(action);
          return;
        }
      } else if (!allowsAction(this.booking, action)) {
        this.refuse(action, "booking.transition.not-allowed");
        return;
      }
      switch (action) {
        case BOOKING_ACTION.CONFIRM:
          if (this.groupBooking) {
            this.openDialog("commitGroup");
          } else if (openProofCountOf(this.booking) > 0) {
            // Open or unchecked proofs only warn: the release stays allowed.
            this.openDialog("confirm");
          } else {
            this.confirmSingle();
          }
          break;
        case BOOKING_ACTION.PAY:
          this.openDialog("pay");
          break;
        case BOOKING_ACTION.CANCEL:
          this.openDialog(this.groupBooking ? "cancelGroup" : "cancel");
          break;
        case BOOKING_ACTION.REINSTATE:
          this.openDialog(this.groupBooking ? "reinstateGroup" : "reinstate");
          break;
        case BOOKING_ACTION.ACCEPT_WITHDRAWAL:
          // A member of a series is withdrawn alone.
          this.openDialog("acceptWithdrawal");
          break;
        default:
          break;
      }
    },

    /**
     * The dialogs mount with the target (`v-if="booking"`). Opening one in
     * the same tick would create it already open, and its `open` watcher -
     * which loads the refund preview the cancel dialogs need before they
     * let the user confirm - would never fire. So the dialog is opened one
     * tick after the target is set.
     */
    openDialog(dialog) {
      this.$nextTick(() => {
        this.dialog = dialog;
      });
    },
    closeDialog() {
      this.dialog = null;
      this.error = null;
      this.conflicts = [];
      this.groupConflicts = [];
    },

    async confirmSingle() {
      const booking = this.booking;
      if (booking.priceEur > 0 && !booking.paymentProvider) {
        return this.refuse(
          BOOKING_ACTION.CONFIRM,
          "booking.commit.no-payment-method"
        );
      }
      return this.run(BOOKING_ACTION.CONFIRM, {
        overlay: "Buchung wird freigegeben...",
        call: () => ApiBookingService.commitBooking(booking.id),
        successKey: "booking.commit.success",
        errorKey: "booking.commit.error",
        result: { bookingId: booking.id },
      });
    },
    async confirmGroup() {
      if (!(await this.groupAllows(BOOKING_ACTION.CONFIRM))) return false;
      return this.run(BOOKING_ACTION.CONFIRM, {
        overlay: "Serienbuchung wird freigegeben...",
        call: () =>
          ApiGroupBookingService.commitGroupBooking(null, this.groupBooking.id),
        successKey: "group-booking.commit.success",
        errorKey: "group-booking.commit.error",
        result: { groupBookingId: this.groupBooking.id },
        group: true,
      });
    },

    async paySingle({ id, paymentMethod, timePaid }) {
      return this.run(BOOKING_ACTION.PAY, {
        overlay: "Zahlung wird verarbeitet...",
        call: () => ApiBookingService.payBooking(id, paymentMethod, timePaid),
        successKey: "booking.pay.success",
        errorKey: "booking.pay.error",
        result: { bookingId: id },
      });
    },
    async payGroup({ paymentMethod, timePaid }) {
      if (!(await this.groupAllows(BOOKING_ACTION.PAY))) return false;
      return this.run(BOOKING_ACTION.PAY, {
        overlay: "Zahlung wird verarbeitet...",
        call: () =>
          ApiGroupBookingService.payGroupBooking({
            id: this.groupBooking.id,
            paymentMethod,
            timePaid,
          }),
        successKey: "group-booking.pay.success",
        errorKey: "group-booking.pay.error",
        result: { groupBookingId: this.groupBooking.id },
        group: true,
      });
    },

    async cancelSingle(
      id,
      rejectReason,
      skipCancellation,
      bankDetails,
      refundPercentage
    ) {
      return this.run(BOOKING_ACTION.CANCEL, {
        overlay:
          this.booking?.status === BOOKING_STATUS.REQUESTED
            ? "Buchung wird abgelehnt..."
            : "Buchung wird storniert...",
        // `POST …/reject` answers 200 with an empty body.
        call: () =>
          ApiBookingService.rejectBooking(
            id,
            null,
            rejectReason,
            skipCancellation,
            bankDetails,
            refundPercentage
          ),
        successKey: "booking.reject.success",
        errorKey: "booking.reject.error",
        result: { bookingId: id },
      });
    },
    async cancelGroup(
      id,
      rejectReason,
      skipCancellation,
      bankDetails,
      refundPercentage
    ) {
      if (!(await this.groupAllows(BOOKING_ACTION.CANCEL))) return false;
      return this.run(BOOKING_ACTION.CANCEL, {
        overlay: "Serienbuchung wird storniert...",
        call: () =>
          ApiGroupBookingService.rejectGroupBooking(
            null,
            this.groupBooking.id,
            rejectReason,
            skipCancellation,
            bankDetails,
            refundPercentage
          ),
        successKey: "group-booking.reject.success",
        errorKey: "group-booking.reject.error",
        result: { groupBookingId: this.groupBooking.id },
        group: true,
      });
    },

    /**
     * The first click asks the route as it is; a period other bookings took
     * meanwhile comes back as conflicts, shown in the dialog without a toast
     * or reload. The next click reinstates anyway. A member reinstated alone
     * from the series dialog shows its conflicts in the single dialog.
     */
    async reinstate() {
      const booking = this.booking;
      const ignoreConflicts = this.conflicts.length > 0;
      return this.run(BOOKING_ACTION.REINSTATE, {
        overlay: "Buchung wird wiederhergestellt...",
        call: () =>
          ApiBookingService.reinstateBooking(booking.id, { ignoreConflicts }),
        successKey: "booking.reinstate.success",
        errorKey: "booking.reinstate.error",
        result: { bookingId: booking.id },
        handleError: (error) => {
          const conflicts = getReinstatementConflicts(error);
          if (conflicts) {
            this.conflicts = conflicts;
            this.dialog = "reinstate";
          }
          return conflicts !== null;
        },
      });
    },
    /** The parent or dependent a booking holds the position through, if any. */
    takenThrough(other) {
      return other.parent || other.child || null;
    },
    bookingHref(bookingId) {
      return this.$router?.resolve(
        bookingPageRoute(bookingId, this.booking?.tenantId)
      ).href;
    },
    formatPeriod({ timeBegin, timeEnd }) {
      return `${FormatService.dateTime(timeBegin)} – ${FormatService.dateTime(
        timeEnd
      )}`;
    },

    /**
     * The series' cancelled and rejected members back where they were. The
     * first click asks the route as it is; periods other bookings took
     * meanwhile come back as conflicts per member, shown in the dialog
     * without a toast or reload. The next click reinstates all of them
     * (`ignoreConflicts`) or only the conflict-free ones (`skipConflicts`).
     */
    async reinstateGroup({ ignoreConflicts = false, skipConflicts = false }) {
      if (!(await this.groupAllows(BOOKING_ACTION.REINSTATE))) return false;
      return this.run(BOOKING_ACTION.REINSTATE, {
        overlay: "Serienbuchung wird wiederhergestellt...",
        call: () =>
          ApiGroupBookingService.reinstateGroupBooking(
            null,
            this.groupBooking.id,
            { ignoreConflicts, skipConflicts }
          ),
        successKey: "group-booking.reinstate.success",
        errorKey: "group-booking.reinstate.error",
        result: { groupBookingId: this.groupBooking.id },
        group: true,
        handleError: (error) => {
          const conflicts = getGroupReinstatementConflicts(error);
          if (conflicts) {
            this.groupConflicts = conflicts;
          }
          return conflicts !== null;
        },
      });
    },

    async acceptWithdrawal() {
      const booking = this.booking;
      // The request the staff saw, `null` for a withdrawal by mail.
      const requestId = openWithdrawalRequestOf(booking)?.id ?? null;
      let requestChanged = false;
      const done = await this.run(BOOKING_ACTION.ACCEPT_WITHDRAWAL, {
        overlay: "Widerruf wird akzeptiert...",
        call: () => ApiBookingService.acceptWithdrawal(booking.id, requestId),
        successKey: "booking.acceptWithdrawal.success",
        errorKey: "booking.acceptWithdrawal.error",
        result: { bookingId: booking.id },
        handleError: (error) => {
          requestChanged =
            error?.response?.data?.code === "withdrawal_request_changed";
          return false;
        },
      });
      // Another request is open now: the dialog closes, so no retry sends
      // the stale one. The reloaded page starts a fresh confirmation.
      if (requestChanged) this.closeDialog();
      return done;
    },

    /**
     * A series-wide action runs only where the members share one state
     * (spec E9) - a reinstate where one member is cancelled or rejected.
     * The group dialogs do not offer it otherwise; this is the net behind
     * them, for a call that reaches the module anyway.
     */
    async groupAllows(action) {
      if (groupAllowsAction(this.members, action)) {
        return true;
      }
      const key =
        groupBookingStatus(this.members) === MIXED
          ? "group-booking.transition.mixed"
          : "group-booking.transition.not-allowed";
      await this.refuse(action, key);
      return false;
    },

    /**
     * One transition end to end: overlay, the call, the consistency check's
     * 200 `{ success: false, errors }`, the thrown error, and the events.
     * On success the open dialog closes; on failure it stays, with the
     * message inline.
     */
    async run(
      action,
      {
        overlay,
        call,
        successKey,
        errorKey,
        result,
        group = false,
        handleError = () => false,
      }
    ) {
      const operationId = ProcessingService.showOverlay(overlay);
      this.inProgress = true;
      this.error = null;
      try {
        const data = await call();
        if (data && data.success === false) {
          return this.failConsistency(action, errorKey, data.errors, group);
        }
        await this.addToast(ToastService.createToast(successKey, "success"));
        this.dialog = null;
        this.$emit("transitioned", { action, ...result });
        return true;
      } catch (error) {
        // An error the action answers itself keeps the dialog open as it is.
        if (handleError(error)) return false;
        return this.failTransition(action, error, errorKey);
      } finally {
        this.inProgress = false;
        ProcessingService.hide(operationId);
      }
    },

    /**
     * The route answered 200 with `success: false`: the first error's code
     * picks the message, and a body without errors gets the action's generic
     * one - the dialog stays open either way, never without a word.
     */
    async failConsistency(action, errorKey, errors, group) {
      const code = errors?.[0]?.code;
      const message = code
        ? group
          ? getGroupBookingErrorMessage(code, errors[0].meta)
          : getBookingErrorMessage(code)
        : this.$t(`${errorKey}.message`);
      await this.addToast(ToastService.createToast(errorKey, "error"));
      return this.fail(action, null, message, false);
    },

    /** The route refused (spec E5). */
    async failTransition(action, error, errorKey) {
      const fallback = this.$t(`${errorKey}.message`);
      const reasons = getBookingValidationReasons(error);
      let message = getApiErrorMessage(error, fallback);
      // `POST …/reject` answers a bad percentage with the naked string.
      if (error?.response?.data === "invalid_refund_percentage") {
        message = this.$t("booking.cancellationRefund.percentageRange");
      } else if (reasons.length > 0) {
        message = this.$tc("booking.transition-failed", reasons.length, {
          message: fallback,
          reasons: reasons.join(", "),
        });
      }
      await this.addToast({
        title: this.$t(`${errorKey}.title`),
        message,
        type: "error",
      });
      return this.fail(action, error, message, shouldRefetch(error));
    },

    /** Nothing was called: the module refused the action itself. */
    async refuse(action, key) {
      await this.addToast(ToastService.createToast(key, "error"));
      return this.fail(action, null, this.$t(`${key}.message`), false);
    },

    fail(action, error, message, refetch) {
      this.error = message;
      this.$emit("failed", { action, error, message, refetch });
      return false;
    },
  },
};
</script>

<style scoped>
/* The object booked twice, as the warning names it. */
.reinstate-conflicts__taken {
  font-weight: 600;
}
</style>
