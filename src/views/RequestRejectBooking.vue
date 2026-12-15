<template>
  <v-container class="request-reject d-flex justify-center">
    <v-card class="request-reject__card pa-6">
      <v-img :src="appLogo" max-width="150" class="mb-4 mx-auto" />
      <h1 class="text-h5 font-weight-bold mb-4">
        {{ $t("booking.userCancellation.request.title") }}
      </h1>

      <div v-if="loading" class="d-flex flex-column align-center py-6">
        <v-progress-circular indeterminate color="primary" />
        <p class="mt-4 mb-0">
          {{ $t("booking.userCancellation.request.loading") }}
        </p>
      </div>

      <div v-else-if="sent" class="text-center" data-test="cancellation-sent">
        <v-icon size="45" color="primary">mdi-email-outline</v-icon>
        <div class="text-h6 font-weight-bold mt-2">
          {{ $t("booking.userCancellation.request.sent.title") }}
        </div>
        <p class="mb-0">
          {{
            takesSeries
              ? $t("booking.userCancellation.request.sent.textSeries")
              : $t("booking.userCancellation.request.sent.text")
          }}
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
          {{ $t("booking.userCancellation.request.retry") }}
        </v-btn>
        <CancellationNewLink
          v-if="linkState === 'invalid' && link.bookingId"
          :tenant-id="link.tenantId"
          :booking-id="link.bookingId"
          @requested="linkState = 'requested'"
        />
      </CancellationNotice>

      <div v-else class="request-reject__content">
        <CancellationBookingCard
          :booking="view.booking"
          :tenant-name="view.tenantName"
        />

        <CancellationNotice
          v-if="!view.cancellable"
          :state="view.blockedReason"
        >
          <div v-if="view.contactHint" class="request-reject__hint mt-2">
            {{ view.contactHint }}
          </div>
        </CancellationNotice>

        <!-- The form has its own place for it, above the button. -->
        <v-alert
          v-if="!chosen && submitError"
          type="error"
          text
          dense
          class="mb-0"
          data-test="cancellation-submit-error"
        >
          {{ submitError }}
        </v-alert>

        <template v-if="chosen">
          <v-radio-group
            v-if="choosesScope"
            v-model="scope"
            class="request-reject__scope mt-0 pt-0"
            hide-details
            :label="$t('booking.userCancellation.request.scope.legend')"
            :disabled="sending"
            data-test="cancellation-scope"
            @change="onScopeChosen"
          >
            <v-radio :value="SCOPE.BOOKING">
              <template #label>
                <div>
                  {{ $t("booking.userCancellation.request.scope.booking") }}
                  <div v-if="bookingPeriod" class="text-caption">
                    {{ bookingPeriod }}
                  </div>
                </div>
              </template>
            </v-radio>
            <v-radio :value="SCOPE.SERIES">
              <template #label>
                <div>
                  {{ $t("booking.userCancellation.request.scope.series") }}
                  <div class="text-caption">
                    {{
                      $t("booking.userCancellation.request.scope.seriesHint", {
                        count: view.series.bookings.length,
                      })
                    }}
                  </div>
                </div>
              </template>
            </v-radio>
          </v-radio-group>
          <div v-else-if="takesSeries">
            <h2 class="text-subtitle-1 font-weight-bold">
              {{ $t("booking.userCancellation.request.scope.series") }}
            </h2>
            <p class="text-body-2 mb-0">
              {{ $t("booking.userCancellation.request.scope.seriesOnly") }}
            </p>
          </div>

          <p class="text-body-2 mb-0">
            {{ $t("booking.userCancellation.request.intro") }}
          </p>
          <v-alert
            v-if="chosen.openRequest"
            type="info"
            text
            dense
            class="text-body-2 mb-0"
            data-test="cancellation-open-request"
          >
            <div class="font-weight-bold">
              {{ $t("booking.userCancellation.request.open.title") }}
            </div>
            <div>{{ openRequestText }}</div>
          </v-alert>
          <CancellationDateList
            v-if="takesSeries"
            :heading="$t('booking.userCancellation.request.scope.dates')"
            :bookings="view.series.bookings"
          />
          <CancellationCustomerRefund
            :preview="chosen.refundPreview"
            :paid="chosen.paid"
          />
          <v-form
            ref="form"
            class="request-reject__content"
            @submit.prevent="send"
          >
            <v-textarea
              v-model="reason"
              outlined
              rows="3"
              hide-details="auto"
              :label="$t('booking.userCancellation.request.reason')"
              :placeholder="
                $t('booking.userCancellation.request.reasonPlaceholder')
              "
              :rules="rules.reason"
              :disabled="sending"
              data-test="cancellation-reason"
            />

            <div v-if="chosen.paid">
              <div class="text-subtitle-2 font-weight-bold">
                {{ $t("booking.userCancellation.request.bank.title") }}
              </div>
              <div class="text-body-2">
                {{
                  takesSeries
                    ? $t("booking.userCancellation.request.bank.hintSeries")
                    : $t("booking.userCancellation.request.bank.hint")
                }}
              </div>
              <v-radio-group
                v-model="bankMode"
                class="mt-2"
                hide-details
                :disabled="sending"
                @change="syncRadios"
              >
                <v-radio
                  :value="BANK_MODE.FORM"
                  :label="$t('booking.userCancellation.request.bank.form')"
                />
                <v-radio
                  :value="BANK_MODE.EMAIL"
                  :label="$t('booking.userCancellation.request.bank.email')"
                />
              </v-radio-group>
              <p
                v-if="bankMode === BANK_MODE.EMAIL"
                class="text-body-2 text--secondary mt-2 mb-0"
              >
                {{ $t("booking.userCancellation.request.bank.emailHint") }}
              </p>
              <div v-else class="request-reject__bank mt-3">
                <p class="text-body-2 text--secondary mb-0">
                  {{ $t("booking.userCancellation.request.bank.formHint") }}
                </p>
                <v-text-field
                  v-model="bankDetails.accountHolder"
                  outlined
                  dense
                  hide-details="auto"
                  autocomplete="name"
                  :label="
                    $t('booking.userCancellation.request.bank.accountHolder')
                  "
                  :disabled="sending"
                  data-test="cancellation-account-holder"
                />
                <v-text-field
                  :value="bankDetails.iban"
                  outlined
                  dense
                  hide-details="auto"
                  autocomplete="off"
                  validate-on-blur
                  placeholder="DE89 3704 0044 0532 0130 00"
                  :label="$t('booking.userCancellation.request.bank.iban')"
                  :rules="rules.iban"
                  :disabled="sending"
                  data-test="cancellation-iban"
                  @input="bankDetails.iban = formatIban($event)"
                />
                <v-text-field
                  v-model="bankDetails.bic"
                  outlined
                  dense
                  hide-details="auto"
                  autocomplete="off"
                  validate-on-blur
                  placeholder="COBADEFFXXX"
                  :label="$t('booking.userCancellation.request.bank.bic')"
                  :rules="rules.bic"
                  :disabled="sending"
                  data-test="cancellation-bic"
                />
                <v-text-field
                  v-model="bankDetails.bankName"
                  outlined
                  dense
                  hide-details="auto"
                  :label="$t('booking.userCancellation.request.bank.bankName')"
                  :disabled="sending"
                  data-test="cancellation-bank-name"
                />
              </div>
            </div>

            <v-alert
              v-if="submitError"
              type="error"
              text
              dense
              class="mb-0"
              data-test="cancellation-submit-error"
            >
              {{ submitError }}
            </v-alert>

            <!-- Right above the button: the amount is fixed at the confirmation. -->
            <div v-if="finalAmountHint" class="text-caption text--secondary">
              {{ finalAmountHint }}
            </div>
            <v-btn type="submit" color="primary" block :loading="sending">
              {{
                takesSeries
                  ? $t("booking.userCancellation.request.submitSeries")
                  : $t("booking.userCancellation.request.submit")
              }}
            </v-btn>
          </v-form>
        </template>
      </div>
    </v-card>
  </v-container>
</template>

<script>
import CancellationBookingCard from "@/components/Booking/CancellationBookingCard.vue";
import CancellationCustomerRefund from "@/components/Booking/CancellationCustomerRefund.vue";
import CancellationDateList from "@/components/Booking/CancellationDateList.vue";
import CancellationNewLink from "@/components/Booking/CancellationNewLink.vue";
import CancellationNotice from "@/components/Booking/CancellationNotice.vue";
import signedLinkPage from "@/mixins/signedLinkPage";
import FormatService from "@/services/FormatService";
import ApiBookingService from "@/services/api/ApiBookingService";
import { getApiErrorMessage } from "@/services/api/apiErrorMessage";
import { customerRefundWording } from "@/utils/cancellationRefund";
import {
  formatIban,
  isValidBic,
  isValidIban,
  normalizeBankCode,
} from "@/utils/iban";

/** How the refund of a paid booking reaches the booker. */
const BANK_MODE = Object.freeze({ FORM: "form", EMAIL: "email" });

/** What the request takes, as the backend's `scope` names it. */
const SCOPE = Object.freeze({ BOOKING: "booking", SERIES: "series" });

const one = (value) => (Array.isArray(value) ? value[0] : value);

/**
 * The page „Buchung stornieren“ the mails link to on an instance without a
 * storefront (`/booking/request-reject/:tenantId?id=…&token=…`): whoever
 * holds the signed link sends a cancellation request, without a sign-in.
 * Everything shown comes from the view of the link. Where the backend offers
 * the series of the booking, the request takes this date or the whole series;
 * the series alone where only this date cannot be cancelled. It is cancelled
 * once the link of the mail that follows is confirmed (`VerifyRejectBooking`).
 */
export default {
  name: "RequestRejectBooking",
  components: {
    CancellationBookingCard,
    CancellationCustomerRefund,
    CancellationDateList,
    CancellationNewLink,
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
      /**
       * Why there is no view: `invalid`, then `requested` once a new link is
       * asked for, or `error`; else `null`.
       */
      linkState: null,
      view: null,
      scope: SCOPE.BOOKING,
      reason: "",
      bankMode: BANK_MODE.EMAIL,
      bankDetails: { accountHolder: "", iban: "", bic: "", bankName: "" },
      sending: false,
      submitError: "",
      sent: false,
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
        token: one(this.$route.query.token),
      };
    },
    /** May be so where this date itself cannot be cancelled. */
    offersSeries() {
      return this.view.series?.offered === true;
    },
    choosesScope() {
      return this.view.cancellable && this.offersSeries;
    },
    takesSeries() {
      return (
        this.offersSeries &&
        (!this.view.cancellable || this.scope === SCOPE.SERIES)
      );
    },
    /**
     * What the request takes, with `paid`, `refundPreview` and `openRequest`
     * alike for this date and the series; `null` where nothing is left.
     */
    chosen() {
      if (this.takesSeries) return this.view.series;
      return this.view.cancellable ? this.view : null;
    },
    bookingPeriod() {
      const { timeBegin, timeEnd } = this.view.booking;
      return FormatService.dateTimeRange(timeBegin, timeEnd);
    },
    /** At a date of a series an earlier link may go on counting for others. */
    openRequestText() {
      const t = (key) =>
        this.$t(`booking.userCancellation.request.open.${key}`);
      if (this.takesSeries) return t("textSeries");
      return this.view.series ? t("textDate") : t("text");
    },
    /** None for a free booking. */
    finalAmountHint() {
      return this.chosen.refundPreview.originalAmountEur > 0
        ? customerRefundWording(!this.chosen.paid).footer
        : "";
    },
  },
  created() {
    this.BANK_MODE = BANK_MODE;
    this.SCOPE = SCOPE;
    this.rules = {
      reason: [
        (value) =>
          !!value?.trim() ||
          this.$t("errors.bad-request-codes.reason_required"),
      ],
      iban: [
        (value) =>
          !value ||
          isValidIban(value) ||
          this.$t("errors.bad-request-codes.iban_invalid"),
      ],
      bic: [
        (value) =>
          !value ||
          isValidBic(value) ||
          this.$t("errors.bad-request-codes.bic_invalid"),
      ],
    };
    this.load();
  },
  methods: {
    formatIban,
    async load() {
      this.linkState = null;
      if (!this.link.bookingId || !this.link.token) {
        this.linkState = "invalid";
        this.loading = false;
        return;
      }
      this.loading = true;
      try {
        this.view = await ApiBookingService.getCancellationRequestView(
          this.link
        );
      } catch (error) {
        this.linkState = error?.response?.status === 404 ? "invalid" : "error";
      } finally {
        this.loading = false;
      }
    },
    onScopeChosen() {
      this.submitError = "";
      this.syncRadios();
    },
    /**
     * Vuetify cancels the click of a radio, so the browser takes back its own
     * state, the one a screen reader tells: the choice before. Hands it the
     * one shown once the click is through.
     */
    syncRadios() {
      setTimeout(() => {
        this.$el.querySelectorAll('input[type="radio"]').forEach((input) => {
          input.checked = input.getAttribute("aria-checked") === "true";
        });
      });
    },
    /** `undefined` says „per E-Mail klären“, as does a form left empty. */
    bankDetailsToSend() {
      if (!this.chosen.paid || this.bankMode !== BANK_MODE.FORM)
        return undefined;
      const details = {
        accountHolder: this.bankDetails.accountHolder?.trim(),
        iban: normalizeBankCode(this.bankDetails.iban),
        bic: normalizeBankCode(this.bankDetails.bic),
        bankName: this.bankDetails.bankName?.trim(),
      };
      return Object.values(details).some(Boolean) ? details : undefined;
    },
    /** Named where the series is offered, else the request is as ever. */
    scopeToSend() {
      if (!this.offersSeries) return undefined;
      return this.takesSeries ? SCOPE.SERIES : SCOPE.BOOKING;
    },
    async send() {
      if (this.sending || !this.$refs.form.validate()) return;
      this.sending = true;
      this.submitError = "";
      try {
        await ApiBookingService.requestRejectBooking(this.link, {
          reason: this.reason.trim(),
          bankDetails: this.bankDetailsToSend(),
          scope: this.scopeToSend(),
        });
        this.sent = true;
      } catch (error) {
        await this.onRefused(error);
      } finally {
        this.sending = false;
      }
    },
    /**
     * A 403 or 409 says the booking can no longer be cancelled: the view,
     * read again, names the reason. Where it cannot be read or still lets
     * the booker cancel, the refusal speaks for itself above the button. Of
     * a series it says that its dates have changed and what is left now.
     */
    async onRefused(error) {
      const status = error?.response?.status;
      if (status === 404) {
        this.linkState = "invalid";
        return;
      }
      this.submitError = getApiErrorMessage(
        error,
        this.$t("booking.userCancellation.request.failed")
      );
      if (status !== 403 && status !== 409) return;
      const wasSeries = this.takesSeries;
      if (wasSeries) this.submitError = this.seriesChangedText("unread");
      try {
        this.view = await ApiBookingService.getCancellationRequestView(
          this.link
        );
      } catch {
        // The refusal is already named.
        return;
      }
      if (wasSeries) {
        this.submitError = this.seriesChangedText(this.seriesLeft());
      } else if (!this.view.cancellable) {
        // Named as the reason of this date, where the series is still offered.
        this.submitError = "";
      }
      if (!this.offersSeries) this.scope = SCOPE.BOOKING;
    },
    seriesLeft() {
      if (this.offersSeries) return "offered";
      return this.view.cancellable ? "bookingOnly" : "gone";
    },
    seriesChangedText(left) {
      return this.$t(`booking.userCancellation.request.seriesChanged.${left}`);
    },
  },
};
</script>

<style scoped>
.request-reject {
  min-height: 100vh;
  align-items: center;
}

.request-reject__card {
  width: 100%;
  border-radius: var(--scb-radius-popover) !important;
  max-width: 560px;
}

.request-reject__content {
  display: flex;
  flex-direction: column;
  gap: var(--scb-space-4);
}

/* The legend stands above the choices, as a heading of the form. */
.request-reject__scope >>> legend {
  height: auto;
  font-size: 1rem;
  font-weight: bold;
  color: var(--scb-text);
}

.request-reject__bank {
  display: flex;
  flex-direction: column;
  gap: var(--scb-space-3);
}

.request-reject__hint {
  white-space: pre-line;
}
</style>
