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
          {{ $t("booking.userCancellation.request.sent.text") }}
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

        <template v-else>
          <p class="text-body-2 mb-0">
            {{ $t("booking.userCancellation.request.intro") }}
          </p>
          <v-alert
            v-if="view.openRequest"
            type="info"
            text
            dense
            class="text-body-2 mb-0"
            data-test="cancellation-open-request"
          >
            <div class="font-weight-bold">
              {{ $t("booking.userCancellation.request.open.title") }}
            </div>
            <div>{{ $t("booking.userCancellation.request.open.text") }}</div>
          </v-alert>
          <CancellationCustomerRefund
            :preview="view.refundPreview"
            :paid="view.paid"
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

            <div v-if="view.paid">
              <div class="text-subtitle-2 font-weight-bold">
                {{ $t("booking.userCancellation.request.bank.title") }}
              </div>
              <div class="text-body-2">
                {{ $t("booking.userCancellation.request.bank.hint") }}
              </div>
              <v-radio-group
                v-model="bankMode"
                class="mt-2"
                hide-details
                :disabled="sending"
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
              {{ $t("booking.userCancellation.request.submit") }}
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
import CancellationNewLink from "@/components/Booking/CancellationNewLink.vue";
import CancellationNotice from "@/components/Booking/CancellationNotice.vue";
import signedLinkPage from "@/mixins/signedLinkPage";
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

const one = (value) => (Array.isArray(value) ? value[0] : value);

/**
 * The page „Buchung stornieren“ the mails link to on an instance without a
 * storefront (`/booking/request-reject/:tenantId?id=…&token=…`): whoever
 * holds the signed link sends a cancellation request, without a sign-in.
 * Everything shown comes from the view of the link. The booking is cancelled
 * once the link of the mail that follows is confirmed (`VerifyRejectBooking`).
 */
export default {
  name: "RequestRejectBooking",
  components: {
    CancellationBookingCard,
    CancellationCustomerRefund,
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
    /** None for a free booking. */
    finalAmountHint() {
      return this.view.refundPreview.originalAmountEur > 0
        ? customerRefundWording(!this.view.paid).footer
        : "";
    },
  },
  created() {
    this.BANK_MODE = BANK_MODE;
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
    /** `undefined` says „per E-Mail klären“, as does a form left empty. */
    bankDetailsToSend() {
      if (!this.view.paid || this.bankMode !== BANK_MODE.FORM) return undefined;
      const details = {
        accountHolder: this.bankDetails.accountHolder?.trim(),
        iban: normalizeBankCode(this.bankDetails.iban),
        bic: normalizeBankCode(this.bankDetails.bic),
        bankName: this.bankDetails.bankName?.trim(),
      };
      return Object.values(details).some(Boolean) ? details : undefined;
    },
    async send() {
      if (this.sending || !this.$refs.form.validate()) return;
      this.sending = true;
      this.submitError = "";
      try {
        await ApiBookingService.requestRejectBooking(this.link, {
          reason: this.reason.trim(),
          bankDetails: this.bankDetailsToSend(),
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
     * the booker cancel, the refusal speaks for itself above the button.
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
      try {
        this.view = await ApiBookingService.getCancellationRequestView(
          this.link
        );
      } catch {
        // The refusal is already named.
      }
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

.request-reject__bank {
  display: flex;
  flex-direction: column;
  gap: var(--scb-space-3);
}

.request-reject__hint {
  white-space: pre-line;
}
</style>
