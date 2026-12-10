<template>
  <AdminLayout scroll-body :title="pageTitle" class="booking-page">
    <template #page-header>
      <BookingPageToolbar
        :state="state"
        :tenant-name="tenantName"
        :link-copied="linkCopied"
        @back="goBack"
        @copy-link="copyLink"
      >
        <template v-if="state === 'ready' && groupBooking">
          <span class="booking-page__toolbar-dot mx-2 grey--text">·</span>
          <v-chip
            small
            outlined
            color="primary"
            class="booking-page__series"
            @click="toSeries"
          >
            <v-icon left small>mdi-calendar-multiple</v-icon>
            {{ $t("booking.page.series-chip", { id: groupBooking.id }) }}
          </v-chip>
        </template>
        <template #actions>
          <v-btn
            v-if="state === 'ready' && canUpdate"
            text
            small
            class="booking-page__edit mr-2"
            @click="toEditor"
          >
            <v-icon left small>mdi-pencil</v-icon>
            {{ $t("booking.page.edit") }}
          </v-btn>
        </template>
      </BookingPageToolbar>
    </template>

    <v-skeleton-loader
      v-if="state === 'loading'"
      type="article, list-item-three-line, table"
    />

    <BookingPageEmptyState
      v-else-if="state === 'non-member'"
      icon="mdi-account-lock-outline"
      :headline="$t('booking.page.non-member.headline')"
      :sentence="$t('booking.page.non-member.sentence')"
      :detail="queryTenant"
      :button-label="$t('booking.page.to-list')"
      @action="toList"
    />

    <BookingPageEmptyState
      v-else-if="state === 'not-found'"
      icon="mdi-file-search-outline"
      :headline="$t('booking.page.not-found.headline')"
      :sentence="notFoundSentence"
      :button-label="$t('booking.page.to-list')"
      @action="toList"
    />

    <BookingPageEmptyState
      v-else-if="state === 'error'"
      icon="mdi-alert-circle-outline"
      :headline="$t('booking.page.error.headline')"
      :sentence="errorSentence"
      :button-label="$t('booking.page.retry')"
      @action="load"
    />

    <div v-else-if="state === 'ready'" class="booking-page__body">
      <!-- Main column -->
      <div class="booking-page__main">
        <BookingStatusPath
          class="mb-4"
          :status="booking.status"
          :path="path"
          :actions="actions"
          @action="transition"
        >
          <template v-if="path.end && path.end.reason" #reason>
            <div class="text-caption font-weight-bold error--text">
              {{ $t(`booking.edit.reason.${path.end.status}`) }}
            </div>
            <div class="text-body-2">{{ path.end.reason }}</div>
          </template>
        </BookingStatusPath>

        <WithdrawalRequestBox
          class="mb-4"
          :request="withdrawalRequest"
          :booking-id="booking.id"
          :can-decide="canTransition"
          @accept="transition(acceptWithdrawalAction)"
          @decided="reload"
        />
        <BookingInvoiceNotice
          :booking="booking"
          :group-booking="groupBooking"
          @reload="reload"
        />
        <BookingPaymentLinkNotice
          :booking="booking"
          :group-booking="groupBooking"
          @reload="reload"
        />

        <v-card
          v-if="objects.length > 0"
          outlined
          class="booking-page__objects section-card"
        >
          <v-card-title class="section-header">
            <v-icon>mdi-cube-outline</v-icon>
            <span>{{ $t("booking.page.objects.title") }}</span>
          </v-card-title>
          <v-divider />
          <v-card-text>
            <div class="booking-rows">
              <div
                v-for="(item, index) in objects"
                :key="index"
                class="booking-row booking-page__object"
              >
                <div class="booking-row__main">
                  <div class="booking-row__title">
                    {{ item._bookableUsed?.title || "–" }}
                  </div>
                  <div class="booking-row__subtitle">
                    {{ objectType(item) }}
                  </div>
                </div>
                <div class="booking-row__aside">
                  <span class="text--secondary">{{ item.amount }} ×</span>
                  <span>{{ formatCurrency(item.userGrossPriceEur) }}</span>
                </div>
              </div>
            </div>
          </v-card-text>
        </v-card>

        <BookingAccessPoints :booking="booking" />

        <v-card
          v-if="customerFields.length > 0"
          outlined
          class="booking-page__customer section-card"
        >
          <v-card-title class="section-header">
            <v-icon>mdi-account-outline</v-icon>
            <span>{{ $t("booking.page.customer.title") }}</span>
            <v-spacer />
            <v-btn
              v-if="allowReportBooker"
              text
              small
              color="warning"
              class="booking-page__report"
              data-test="booking-report-user"
              :title="$t('user.report.open-user-hint')"
              @click="reportingBooker = true"
            >
              <v-icon left small>mdi-flag-outline</v-icon>
              {{ $t("user.report.open-user") }}
            </v-btn>
            <v-btn
              v-if="allowReportAddresses"
              text
              small
              color="warning"
              class="booking-page__report"
              data-test="booking-report-addresses"
              :title="$t('user.report.open-addresses-hint')"
              @click="reportingAddresses = true"
            >
              <v-icon left small>mdi-email-alert-outline</v-icon>
              {{ $t("user.report.open-addresses") }}
            </v-btn>
          </v-card-title>
          <v-divider />
          <v-card-text>
            <div class="booking-facts booking-facts--grid">
              <div
                v-for="field in customerFields"
                :key="field.key"
                class="booking-fact"
              >
                <span class="booking-fact__label">
                  {{ $t(`booking.page.customer.${field.key}`) }}
                </span>
                <span class="booking-fact__value">{{ field.value }}</span>
              </div>
            </div>
          </v-card-text>
        </v-card>

        <v-card
          v-if="customFields.length > 0"
          outlined
          class="booking-page__custom-fields section-card"
        >
          <v-card-title class="section-header">
            <v-icon>mdi-form-textbox</v-icon>
            <span>{{ $t("booking.page.custom-fields.title") }}</span>
          </v-card-title>
          <v-divider />
          <v-card-text>
            <div class="booking-facts booking-facts--grid">
              <div
                v-for="field in customFields"
                :key="field.id"
                class="booking-fact"
              >
                <span class="booking-fact__label">{{ field.caption }}</span>
                <span class="booking-fact__value">
                  {{ formatCustomFieldValue(field) }}
                </span>
              </div>
            </div>
          </v-card-text>
        </v-card>

        <v-card
          v-if="proofFields"
          outlined
          class="booking-page__proofs section-card"
        >
          <v-card-title class="section-header">
            <v-icon>mdi-file-certificate-outline</v-icon>
            <span>{{ $t("booking.page.proofs.title") }}</span>
          </v-card-title>
          <v-divider />
          <v-card-text>
            <BookingProofs
              :fields="proofFields"
              :can-review="canReviewProofs()"
              @view="viewProof"
              @download="requestProofDownload"
              @review="openProofReview(booking, $event)"
              @request-again="openProofReview(booking, $event)"
              :requesting="proofRequestsOf(booking)"
              @request="requestProof(booking, $event)"
            />
            <BookingProofReviewDialog
              :open="proofReview.open"
              :target="proofReview.target"
              :loading="proofReview.loading"
              :error="proofReview.error"
              @close="closeProofReview"
              @submit="submitProofReview"
            />
            <BookingProofViewer
              :open="proofView.open"
              :field="proofView.field"
              :upload="proofView.upload"
              @close="closeProofView"
              @download="requestProofDownload"
            />
            <BookingProofDownloadNotice
              :open="proofDownloadNotice.open"
              :file-name="
                proofDownloadNotice.upload
                  ? proofDownloadNotice.upload.originalFileName
                  : ''
              "
              :retention-days="
                proofDownloadNotice.field
                  ? proofDownloadNotice.field.retentionDays
                  : null
              "
              @close="closeProofDownloadNotice"
              @confirm="confirmProofDownload"
            />
          </v-card-text>
        </v-card>

        <v-card
          v-if="comments.length > 0"
          outlined
          class="booking-page__comments section-card"
        >
          <v-card-title class="section-header">
            <v-icon>mdi-comment-text-outline</v-icon>
            <span>{{ $t("booking.page.comments.title") }}</span>
          </v-card-title>
          <v-divider />
          <v-card-text>
            <div
              v-for="(comment, index) in comments"
              :key="comment.key"
              class="booking-page__comment"
              :class="{ 'mt-3': index > 0 }"
            >
              <div class="booking-page__comment-label">
                {{ $t(`booking.page.comments.${comment.key}`) }}
              </div>
              <div class="text-body-2 booking-page__comment-text">
                {{ comment.value }}
              </div>
            </div>
          </v-card-text>
        </v-card>

        <v-card
          v-if="hasRefund"
          outlined
          class="booking-page__refund section-card"
        >
          <v-card-title class="section-header">
            <v-icon>mdi-cash-refund</v-icon>
            <span>{{ $t("booking.page.refund.title") }}</span>
          </v-card-title>
          <v-divider />
          <v-card-text>
            <CancellationRefundAudit
              v-if="cancellationRefundAudit"
              :audit="cancellationRefundAudit"
              :status="booking.status"
            />
            <CancellationRefundState
              :class="{ 'mt-3': cancellationRefundAudit }"
              :booking="booking"
              @reload="reload"
            />
            <CancellationRefundState
              class="mt-3"
              kind="payment"
              :booking="booking"
              @reload="reload"
            />
          </v-card-text>
        </v-card>

        <v-card outlined class="booking-page__documents section-card">
          <v-card-title class="section-header">
            <v-icon>mdi-file-document-multiple-outline</v-icon>
            <span>{{ $t("booking.page.documents.title") }}</span>
          </v-card-title>
          <v-divider />
          <v-card-text>
            <BookingDocumentActions
              :booking="booking"
              :group-booking="groupBooking"
              @download="downloadDocument"
              @reload="reload"
            />
          </v-card-text>
        </v-card>
      </div>

      <!-- Detail panel -->
      <v-card outlined class="booking-page__panel section-card">
        <!-- The panel's header: who booked, and when - the strip. -->
        <v-card-title
          class="section-header section-header--stacked booking-page__strip"
        >
          <div class="booking-page__identity">
            <v-icon>mdi-account-outline</v-icon>
            <div class="section-header__text">
              <div class="section-header__title booking-page__name">
                {{ booking.name || "–" }}
                <BookedViaBadge :booked-via="booking.bookedVia" />
              </div>
              <div v-if="booking.mail" class="section-header__subtitle">
                {{ booking.mail }}
              </div>
            </div>
          </div>
          <div class="booking-facts booking-page__strip-facts">
            <div class="booking-fact booking-page__period">
              <span class="booking-fact__label booking-page__fact-label">
                {{ $t("booking.page.strip.period") }}
              </span>
              <span class="booking-fact__value booking-fact__value--strong">
                {{ period }}
              </span>
              <v-btn
                v-if="hasCalendarEntry"
                icon
                x-small
                class="booking-page__ical"
                :title="$t('booking.page.strip.download-ical')"
                @click="downloadIcal"
              >
                <v-icon small>mdi-calendar-export</v-icon>
              </v-btn>
            </div>
          </div>
        </v-card-title>
        <v-divider />
        <v-card-text>
          <div class="booking-page__payment">
            <div class="booking-caption">
              {{ $t("booking.page.payment.title") }}
            </div>
            <div class="booking-facts">
              <div class="booking-fact">
                <span class="booking-fact__label">
                  {{ $t("booking.page.payment.total") }}
                </span>
                <span class="booking-fact__value booking-fact__value--strong">
                  {{ formatCurrency(booking.priceEur) }}
                </span>
              </div>
              <div class="booking-fact">
                <span class="booking-fact__label">
                  {{ $t("booking.page.payment.status") }}
                </span>
                <span class="booking-fact__value">{{ paymentStatus }}</span>
              </div>
              <div class="booking-fact">
                <span class="booking-fact__label">
                  {{ $t("booking.page.payment.method") }}
                </span>
                <span class="booking-fact__value">
                  {{ booking.paymentMethod ? paymentMethod : "–" }}
                </span>
              </div>
              <div class="booking-fact">
                <span class="booking-fact__label">
                  {{ $t("booking.page.payment.provider") }}
                </span>
                <span class="booking-fact__value">
                  {{ booking.paymentProvider ? paymentProvider : "–" }}
                </span>
              </div>
            </div>
            <BookingPaymentLink
              class="mt-3"
              :booking="booking"
              :group-booking="groupBooking"
            />
          </div>

          <div class="booking-page__details">
            <div class="booking-caption booking-caption--spaced">
              {{ $t("booking.page.details.title") }}
            </div>
            <div class="booking-facts">
              <div class="booking-fact">
                <span class="booking-fact__label">
                  {{ $t("booking.page.details.number") }}
                </span>
                <span class="booking-fact__value">{{ booking.id }}</span>
              </div>
              <div class="booking-fact">
                <span class="booking-fact__label">
                  {{ $t("booking.page.details.created") }}
                </span>
                <span class="booking-fact__value">
                  {{
                    booking.timeCreated
                      ? formatDateTime(booking.timeCreated)
                      : "–"
                  }}
                </span>
              </div>
              <div class="booking-fact booking-page__booked-via">
                <span class="booking-fact__label">
                  {{ bookedViaTitle }}
                </span>
                <span class="booking-fact__value">{{ bookedVia }}</span>
              </div>
              <div
                v-if="bookingUser"
                class="booking-fact booking-page__booking-user"
              >
                <span class="booking-fact__label">
                  {{ $t("booking.booked-via.booking-user") }}
                </span>
                <span class="booking-fact__value">{{ bookingUser }}</span>
              </div>
              <div class="booking-fact">
                <span class="booking-fact__label">
                  {{ $t("booking.page.details.cancellation-policy") }}
                </span>
                <span class="booking-fact__value">
                  {{
                    userCancellable
                      ? $t("booking.page.details.user-cancellable")
                      : $t("booking.page.details.admin-only")
                  }}
                </span>
              </div>
              <div class="booking-fact">
                <span class="booking-fact__label">
                  {{ $t("booking.page.details.series") }}
                </span>
                <span class="booking-fact__value">
                  {{
                    groupBooking
                      ? `#${groupBooking.id}`
                      : $t("booking.page.details.no-series")
                  }}
                </span>
              </div>
            </div>
          </div>
        </v-card-text>
      </v-card>
    </div>

    <BookingTransitions
      ref="transitions"
      @transitioned="reload"
      @failed="onTransitionFailed"
    />
    <UserReportDialog
      v-if="allowReportBooker"
      :open="reportingBooker"
      :name="booking.name || booking.assignedUserId"
      :tenant-id="booking.tenantId || tenantId"
      :booking-id="booking.id"
      :report-address="booking.assignedUserId"
      :report-address-of-booking="bookerAddressInMail"
      @close="reportingBooker = false"
    />
    <UserReportDialog
      v-if="allowReportAddresses"
      :open="reportingAddresses"
      :name="booking.name || reportableAddresses[0]"
      :tenant-id="booking.tenantId || tenantId"
      :booking-id="booking.id"
      :addresses="reportableAddresses"
      @close="reportingAddresses = false"
    />
  </AdminLayout>
</template>

<script>
import AdminLayout from "@/layouts/Admin.vue";
import BookingPageEmptyState from "@/components/Booking/BookingPageEmptyState.vue";
import BookingPageToolbar from "@/components/Booking/BookingPageToolbar.vue";
import BookingDocumentActions from "@/components/Booking/BookingDocumentActions.vue";
import BookingInvoiceNotice from "@/components/Booking/BookingInvoiceNotice.vue";
import BookingPaymentLinkNotice from "@/components/Booking/BookingPaymentLinkNotice.vue";
import BookingProofs from "@/components/Booking/BookingProofs.vue";
import BookingProofReviewDialog from "@/components/Booking/BookingProofReviewDialog.vue";
import BookingProofViewer from "@/components/Booking/BookingProofViewer.vue";
import BookingProofDownloadNotice from "@/components/Booking/BookingProofDownloadNotice.vue";
import BookingAccessPoints from "@/components/Booking/BookingAccessPoints.vue";
import BookingStatusPath from "@/components/Booking/BookingStatusPath.vue";
import BookingTransitions from "@/components/Booking/BookingTransitions.vue";
import BookingPaymentLink from "@/components/Booking/BookingPaymentLink.vue";
import CancellationRefundAudit from "@/components/Booking/CancellationRefundAudit.vue";
import CancellationRefundState from "@/components/Booking/CancellationRefundState.vue";
import WithdrawalRequestBox from "@/components/Booking/WithdrawalRequestBox.vue";
import { openWithdrawalRequestOf } from "@/utils/withdrawalRequest";
import ApiBookingService from "@/services/api/ApiBookingService";
import ApiGroupBookingService from "@/services/api/ApiGroupBookingService";
import bookingPageShell from "@/mixins/bookingPageShell";
import { groupBookingPageRoute } from "@/utils/bookingPageRoutes";
import BookingPermissionService from "@/services/permissions/BookingPermissionService";
import {
  filledCustomFields,
  formatCustomFieldValue,
} from "@/utils/bookingCustomFields";
import { openFileUrl } from "@/utils/fileDownload";
import { getTypeText } from "@/utils/bookables";
import {
  paymentMethodLabel,
  paymentProviderLabel,
} from "@/utils/paymentLabels";
import {
  BOOKING_ACTION,
  pathOf,
  paymentStatusLabel,
  bookingTransitionActions,
  transitionTarget,
} from "@/utils/bookingStatus";
import {
  getCancellationRefundAudit,
  paymentStateOf,
  refundStateOf,
} from "@/utils/cancellationRefund";
import { proofFieldsOf } from "@/utils/customerUploads";
import {
  bookedViaLabel,
  bookedViaTitle,
  bookingUserOf,
} from "@/utils/bookedVia";
import { bookingKindLabel } from "@/utils/businessBooking";
import BookedViaBadge from "@/components/Booking/BookedViaBadge.vue";
import UserReportDialog from "@/components/User/UserReportDialog.vue";
import UserPermissionService from "@/services/permissions/UserPermissionService";
import { reportableAddresses } from "@/utils/reports";

/**
 * The Buchungsseite (GLOSSARY.md): one booking at `/bookings/:bookingId`,
 * reachable by a Buchungslink that names its tenant in `?tenant=`. It is a
 * host of `BookingTransitions` (spec E3): the state as a headline over its
 * path with the state's transitions; every action on the page ends in
 * `reload()`, and so does a refused transition that says the screen is
 * stale (spec E5). The shell - states, toolbar, load / reload, "Link
 * kopieren", the tenant switch - is `bookingPageShell`'s.
 */
export default {
  name: "BookingPage",
  components: {
    AdminLayout,
    BookedViaBadge,
    BookingAccessPoints,
    BookingDocumentActions,
    BookingInvoiceNotice,
    BookingPaymentLinkNotice,
    BookingProofs,
    BookingProofReviewDialog,
    BookingProofViewer,
    BookingProofDownloadNotice,
    BookingPageEmptyState,
    BookingPageToolbar,
    BookingPaymentLink,
    BookingStatusPath,
    BookingTransitions,
    CancellationRefundAudit,
    CancellationRefundState,
    WithdrawalRequestBox,
    UserReportDialog,
  },
  mixins: [bookingPageShell],
  data() {
    return {
      booking: null,
      groupBooking: null,
      /** The dialog „Benutzer melden“. */
      reportingBooker: false,
      /** The dialog „E-Mailadresse melden“. */
      reportingAddresses: false,
    };
  },
  computed: {
    /**
     * „Benutzer melden“ in the card „Kunde“: a booking with a booker whose
     * address is the only one in `mail`, for a role that may report. Whether
     * the booker has an account the backend says.
     */
    allowReportBooker() {
      return (
        !!this.booking?.assignedUserId &&
        this.reportableAddresses.length === 0 &&
        UserPermissionService.allowReport(this.tenantId)
      );
    },
    /** Whether the booker's address is of the booking's `mail`. */
    bookerAddressInMail() {
      const bookerAddress = this.booking?.assignedUserId?.trim().toLowerCase();
      return reportableAddresses(this.booking?.mail).includes(bookerAddress);
    },
    /**
     * The addresses of the booking's `mail` but the booker's: a user's id is
     * their address, reported as the user.
     */
    reportableAddresses() {
      const bookerAddress = this.booking?.assignedUserId?.trim().toLowerCase();
      return reportableAddresses(this.booking?.mail).filter(
        (address) => address !== bookerAddress
      );
    },
    /**
     * „E-Mailadresse melden“ in the card „Kunde“: a guest booking, or one whose
     * `mail` differs from the booker's address, for a role that may report.
     * Only one of the two report buttons shows.
     */
    allowReportAddresses() {
      return (
        this.reportableAddresses.length > 0 &&
        UserPermissionService.allowReport(this.tenantId)
      );
    },
    pageI18nPrefix() {
      return "booking.page";
    },
    bookingId() {
      return this.$route.params.bookingId;
    },
    pageTitle() {
      return this.$t("booking.page.title", { id: this.bookingId });
    },
    canUpdate() {
      return (
        !!this.booking && BookingPermissionService.allowUpdate(this.booking)
      );
    },
    /** The transitions need `updateAny`; updating the own booking is not enough. */
    canTransition() {
      return BookingPermissionService.allowTransition();
    },
    /** An iCal needs a period, or an event behind one of the objects. */
    hasCalendarEntry() {
      return (
        (!!this.booking.timeBegin && !!this.booking.timeEnd) ||
        this.objects.some((item) => item._bookableUsed?.eventId)
      );
    },
    period() {
      const { timeBegin, timeEnd } = this.booking;
      if (!timeBegin || !timeEnd) {
        return "–";
      }
      return `${this.formatDateTime(timeBegin)} – ${this.formatDateTime(
        timeEnd
      )}`;
    },
    paymentStatus() {
      return paymentStatusLabel(this.booking);
    },
    paymentMethod() {
      return paymentMethodLabel(this.booking.paymentMethod);
    },
    paymentProvider() {
      return paymentProviderLabel(this.booking.paymentProvider);
    },
    bookedViaTitle() {
      return bookedViaTitle();
    },
    bookedVia() {
      return bookedViaLabel(this.booking.bookedVia);
    },
    /** The account of a user who booked for someone else, or `null`. */
    bookingUser() {
      return bookingUserOf(this.booking);
    },
    /** The state read as a path (spec N2). */
    path() {
      return pathOf(this.booking);
    },
    /** The transitions the state allows, for whoever may transition bookings. */
    actions() {
      if (!this.canTransition) {
        return [];
      }
      return bookingTransitionActions(this.booking);
    },
    objects() {
      return Object.values(this.booking.bookableItems || {});
    },
    /** The customer as a key-value grid of the filled fields only. */
    customerFields() {
      const keys = {
        name: "name",
        company: "company",
        mail: "mail",
        phone: "phone",
        street: "street",
        "zip-code": "zipCode",
        location: "location",
      };
      const fields = Object.entries(keys)
        .map(([key, field]) => ({ key, value: this.booking[field] }))
        .filter((field) => field.value != null && field.value !== "");
      if (fields.length === 0) return [];
      // Private or business, always stated: it decides the withdrawal.
      return [
        ...fields,
        { key: "kind", value: bookingKindLabel(this.booking) },
      ];
    },
    customFields() {
      return filledCustomFields(this.booking);
    },
    comments() {
      return [
        { key: "customer", value: this.booking.comment },
        { key: "internal", value: this.booking.internalComments },
      ].filter((comment) => comment.value);
    },
    userCancellable() {
      return this.booking?.cancellationPolicy?.userCancellable !== false;
    },
    cancellationRefundAudit() {
      return getCancellationRefundAudit(this.booking);
    },
    /** The open withdrawal request of the storefront's form, or `null`. */
    withdrawalRequest() {
      return openWithdrawalRequestOf(this.booking);
    },
    acceptWithdrawalAction() {
      return BOOKING_ACTION.ACCEPT_WITHDRAWAL;
    },
    /** The card „Erstattung“: a cancelled booking with a refund audit, a refund or a remaining payment state. */
    hasRefund() {
      return (
        !!this.cancellationRefundAudit ||
        !!refundStateOf(this.booking) ||
        !!paymentStateOf(this.booking)
      );
    },
    /** The section „Nachweise“: only where the answer carries their state. */
    proofFields() {
      return proofFieldsOf(this.booking);
    },
  },
  beforeRouteEnter(to, from, next) {
    next((vm) => {
      vm.cameFromList = from?.name === "bookings";
    });
  },
  methods: {
    resetEntity() {
      this.booking = null;
      this.groupBooking = null;
    },
    async fetch() {
      const response = await ApiBookingService.getBooking(
        this.bookingId,
        undefined,
        true
      );
      this.booking = response.data;
      this.groupBooking = await this.loadGroupBooking();
    },
    transition(action) {
      this.$refs.transitions.start(
        action,
        transitionTarget(this.booking, this.groupBooking)
      );
    },
    /**
     * The series a member belongs to, for the toolbar chip. Its failure
     * leaves the chip off and never fails the page: the booking is the page.
     * A booking without a series answers 200 with `null` (backend 4.3.1 on)
     * or 404 (before); neither is worth a log line, anything else is.
     */
    async loadGroupBooking() {
      try {
        const response = await ApiGroupBookingService.getGroupBookingByBooking(
          this.bookingId,
          undefined,
          true
        );
        return response.data?.id ? response.data : null;
      } catch (error) {
        if (error?.response?.status !== 404) {
          console.error(error);
        }
        return null;
      }
    },
    toEditor() {
      this.$router.push({
        name: "booking-edit",
        params: { bookingId: this.bookingId },
      });
    },
    toSeries() {
      this.$router.push(
        groupBookingPageRoute(this.groupBooking.id, this.tenantId)
      );
    },
    formatCustomFieldValue,
    /** The row's subtitle: the object's kind in words, or nothing. */
    objectType(item) {
      return getTypeText(item._bookableUsed?.type) || "–";
    },
    /**
     * One download per Dokumente group: receipts, invoices and cancellation
     * receipts come as a Blob over the booking's routes, an attachment is
     * opened under its own URL.
     */
    downloadDocument({ group, item }) {
      const name = item.title || item.name;
      if (group === "attachments") {
        openFileUrl(item.url, name);
        return;
      }
      return this.downloadBookingDocument(this.bookingId, group, name);
    },
    /** The same file the list's "Termin herunterladen" saves. */
    downloadIcal() {
      return this.downloadCalendar(
        () => ApiBookingService.downloadBookingIcal(this.bookingId),
        `buchung-${this.bookingId}.ics`
      );
    },
  },
  metaInfo() {
    return { title: this.pageTitle };
  },
};
</script>

<style scoped>
/* Two columns as the media library draws them: the booking in the wide
   column, its facts in a sticky panel beside it. */
.booking-page__body {
  display: flex;
  align-items: flex-start;
  gap: var(--scb-gap-columns);
}

.booking-page__main {
  flex: 1;
  min-width: 0;
}

.booking-page__main > .v-card,
.booking-page__main > .section-card {
  margin-bottom: var(--scb-gap-cards) !important;
}

.booking-page__panel {
  width: var(--scb-panel-width);
  flex: none;
  position: sticky;
  top: 0;
  margin-bottom: var(--scb-gap-cards);
}

/* The strip stacks the identity over the period, and its facts keep the
   weight of facts rather than the header's. */
.booking-page__identity {
  display: flex;
  align-items: flex-start;
  min-width: 0;
}

.booking-page__strip-facts {
  margin-top: var(--scb-space-3);
  font-weight: 400;
}

.booking-page__period .booking-page__ical {
  flex: none;
  margin: -4px -4px -4px 0;
  align-self: center;
}

.booking-page__comment-label {
  font-size: var(--scb-font-size-xs);
  color: var(--scb-text-muted);
  margin-bottom: 2px;
}

.booking-page__comment-text {
  white-space: pre-wrap;
}

/* $scb-bp-md / $scb-bp-sm of tokens.scss; a scoped style cannot read them. */
@media (max-width: 1264px) {
  .booking-page__panel {
    width: var(--scb-panel-width-narrow);
  }
}

@media (max-width: 959px) {
  .booking-page__body {
    flex-direction: column;
    align-items: stretch;
  }
  .booking-page__panel {
    width: 100%;
    position: static;
  }
}
</style>
