import { mapActions, mapGetters } from "vuex";
import FormatService from "@/services/FormatService";
import ProcessingService from "@/services/ProcessingService";
import ToastService from "@/services/ToastService";
import ApiBookingService from "@/services/api/ApiBookingService";
import ApiMediaService, { MEDIA_SCOPE } from "@/services/api/ApiMediaService";
import BookingPermissionService from "@/services/permissions/BookingPermissionService";
import {
  getApiErrorMessage,
  unpackBlobErrorBody,
} from "@/services/api/apiErrorMessage";
import { checkDeletesFile } from "@/utils/customerUploads";
import { saveBlob } from "@/utils/fileDownload";
import { isTenantMember } from "@/utils/tenantMembership";

/** The booking routes a Dokumente group's PDFs come from, by group. */
const DOCUMENT_FETCHERS = {
  receipts: (bookingId, name) => ApiBookingService.getReceipt(bookingId, name),
  invoices: (bookingId, name) => ApiBookingService.getInvoice(bookingId, name),
  cancellations: (bookingId, name) =>
    ApiBookingService.getCancellationReceipt(bookingId, name),
  withdrawals: (bookingId, name) =>
    ApiBookingService.getWithdrawalReceipt(bookingId, name),
};

/** How long "Link kopiert" stays on the button (the codebase's copy pattern). */
const LINK_COPIED_MS = 2000;

/**
 * The shell the Buchungsseite and the Serienbuchungsseite share (spec "The
 * pages"): the five page states, the load / reload rule, "Zurück", "Link
 * kopieren", the navbar tenant switch, and the pages' shared hands - the
 * PDF and iCal downloads with their toasts, the stale-screen reload after a
 * refused transition, the date and currency formats. A host provides
 * `pageI18nPrefix` (the page's keys under it: `title`, `non-member`,
 * `not-found`, `error`), `resetEntity()` and `fetch()` - the request that
 * fills the page and throws on failure - and records `cameFromList` in its
 * own `beforeRouteEnter`: vue-router reads the guard off the component's
 * options, and the page specs call it there without a router installed, so
 * a guard in the mixin would not reach them.
 */
export default {
  data() {
    return {
      state: "loading",
      error: null,
      cameFromList: false,
      linkCopied: false,
      linkCopiedTimer: null,
      tenantSwitchTimer: null,
      // The dialog before a check of a customer upload or „Erneut
      // anfordern“.
      proofReview: { open: false, target: null, loading: false, error: null },
      // A proof shown in the page, and the notice before a sensitive one is
      // downloaded.
      proofView: { open: false, field: null, upload: null },
      proofDownloadNotice: { open: false, field: null, upload: null },
      // „Nachreichen anfordern“ on its way, as `bookingId:fieldId`: each
      // call mails the booker, so a field is asked for once at a time.
      proofRequests: [],
    };
  },
  computed: {
    ...mapGetters({
      tenantId: "tenants/currentTenantId",
      currentTenant: "tenants/currentTenant",
    }),
    /** The tenant the Buchungslink names; absent, the current tenant stands in. */
    queryTenant() {
      const tenant = this.$route.query?.tenant;
      return typeof tenant === "string" && tenant !== "" ? tenant : null;
    },
    tenantName() {
      return this.currentTenant?.name || this.tenantId;
    },
    /**
     * The backend answers 404 alike for gone and out of reach; only a caller
     * whose Reichweite is *any* can be told the entity is gone.
     */
    notFoundSentence() {
      return BookingPermissionService.allowReadAny()
        ? this.$t(`${this.pageI18nPrefix}.not-found.sentence`)
        : this.$t("errors.not-found-or-forbidden.message");
    },
    errorSentence() {
      return getApiErrorMessage(
        this.error,
        this.$t("errors.something-wrong.message")
      );
    },
  },
  watch: {
    "$route.fullPath"() {
      this.load();
    },
    /**
     * A navbar switch leaves for the new tenant's list. A switch the
     * middleware made on the way to another Buchungslink is not a reason to
     * leave: then the URL names the new tenant. The middleware selects before
     * the router confirms the route, and the guards after it only await the
     * store, so the URL has settled by the next macrotask - the decision
     * waits for it.
     */
    tenantId(newTenantId) {
      clearTimeout(this.tenantSwitchTimer);
      this.tenantSwitchTimer = setTimeout(() => {
        if (newTenantId !== this.queryTenant) {
          this.toList();
        }
      }, 0);
    },
  },
  async mounted() {
    await this.load();
  },
  beforeDestroy() {
    clearTimeout(this.linkCopiedTimer);
    clearTimeout(this.tenantSwitchTimer);
  },
  methods: {
    ...mapActions({ addToast: "toasts/add" }),
    /**
     * Non-member is decided before any request (spec "The five page states"):
     * the backend would answer 404 alike, and the tenant id of the URL is the
     * one thing the page can say about it.
     */
    async load() {
      this.state = "loading";
      this.error = null;
      this.resetEntity();
      if (this.queryTenant && !isTenantMember(this.queryTenant)) {
        this.state = "non-member";
        return;
      }
      await this.reload();
    },
    /**
     * The same fetch as `load()` after an action, with the body kept in
     * place: the page refreshes rather than flickers through the skeleton.
     */
    async reload() {
      try {
        await this.fetch();
        this.state = "ready";
      } catch (error) {
        if (error?.response?.status === 404) {
          this.state = "not-found";
          return;
        }
        console.error(error);
        this.error = error;
        this.state = "error";
      }
    },
    /**
     * The Buchungslink is the address bar: the route with its `?tenant=`, as
     * the openers write it and the middleware reads it.
     */
    async copyLink() {
      try {
        await navigator.clipboard.writeText(window.location.href);
      } catch (error) {
        await this.addToast(
          ToastService.createToast("errors.something-wrong", "error")
        );
        return;
      }
      this.linkCopied = true;
      clearTimeout(this.linkCopiedTimer);
      this.linkCopiedTimer = setTimeout(() => {
        this.linkCopied = false;
      }, LINK_COPIED_MS);
    },
    /**
     * One PDF of a Dokumente group - receipt, invoice or cancellation
     * receipt - fetched as a Blob over the routes of the booking it hangs on
     * and saved under `name`, behind the snackbar; a failure toasts.
     */
    async downloadBookingDocument(bookingId, group, name) {
      const operationId = ProcessingService.showSnackbar(
        this.$t("booking.page.documents.download-progress")
      );
      try {
        const response = await DOCUMENT_FETCHERS[group](bookingId, name);
        saveBlob(new Blob([response.data], { type: "application/pdf" }), name);
      } catch (error) {
        // The request asked for a Blob, so the body is unpacked before it is read.
        const unpacked = await unpackBlobErrorBody(error);
        await this.addToast({
          title: this.$t("booking.page.documents.download-error.title"),
          message: getApiErrorMessage(
            unpacked,
            this.$t("booking.page.documents.download-error.message")
          ),
          type: "error",
        });
      } finally {
        ProcessingService.hide(operationId);
      }
    },
    /**
     * Saves a customer upload (section „Nachweise“) under its file name. The
     * backend hands it out only as a download to whoever may read the
     * tenant's bookings; a refusal toasts like a failed document.
     */
    async downloadProof(upload) {
      const operationId = ProcessingService.showSnackbar(
        this.$t("booking.page.proofs.download-progress")
      );
      try {
        const response = await ApiMediaService.getMediaFileBlob(
          MEDIA_SCOPE.TENANT,
          upload.mediaId
        );
        saveBlob(
          new Blob([response.data], {
            type: upload.mimeType || "application/octet-stream",
          }),
          upload.originalFileName || upload.mediaId
        );
      } catch (error) {
        const unpacked = await unpackBlobErrorBody(error);
        await this.addToast({
          title: this.$t("booking.page.proofs.download-error.title"),
          message: getApiErrorMessage(
            unpacked,
            this.$t("booking.page.proofs.download-error.message")
          ),
          type: "error",
        });
      } finally {
        ProcessingService.hide(operationId);
      }
    },
    /** Shows a proof (`{ field, upload }` of `BookingProofs`) in the page. */
    viewProof({ field, upload }) {
      this.proofView = { open: true, field, upload };
    },
    closeProofView() {
      this.proofView = { open: false, field: null, upload: null };
    },
    /**
     * „Herunterladen“ of a proof: a sensitive one first shows the notice
     * that its data is to be deleted, a normal one downloads at once.
     */
    requestProofDownload({ field, upload }) {
      if (checkDeletesFile(upload, field)) {
        this.proofDownloadNotice = { open: true, field, upload };
        return;
      }
      return this.downloadProof(upload);
    },
    closeProofDownloadNotice() {
      this.proofDownloadNotice = { open: false, field: null, upload: null };
    },
    confirmProofDownload() {
      const upload = this.proofDownloadNotice.upload;
      this.closeProofDownloadNotice();
      if (upload) return this.downloadProof(upload);
    },
    /** Whether the viewer may check customer uploads of this tenant. */
    canReviewProofs() {
      return BookingPermissionService.allowReviewProof();
    },
    /**
     * Opens the dialog for a check (`{ field, upload, result }` of
     * `BookingProofs`) or „Erneut anfordern“ (`{ field }`, `result` absent)
     * at one booking.
     */
    openProofReview(booking, { field, upload = null, result = null }) {
      this.proofReview = {
        open: true,
        target: {
          action: result || "requestAgain",
          bookingId: booking.id,
          tenantId: booking.tenantId || this.tenantId,
          // The booking's time, for the list of a series in the dialog.
          timeBegin: booking.timeBegin ?? null,
          timeEnd: booking.timeEnd ?? null,
          field,
          upload,
        },
        loading: false,
        error: null,
      };
    },
    closeProofReview() {
      this.proofReview = {
        open: false,
        target: null,
        loading: false,
        error: null,
      };
    },
    /**
     * Sends the check or „Erneut anfordern“, then reloads the page: the
     * note, the state and the chips are the backend's. A refusal stays in
     * the dialog. `alsoFor`: the other bookings of a series the check
     * counts for, null for an upload of one.
     */
    async submitProofReview(reason, alsoFor = null) {
      const target = this.proofReview.target;
      if (!target) return;
      this.proofReview.loading = true;
      this.proofReview.error = null;
      try {
        if (target.action === "requestAgain") {
          await ApiBookingService.requestCustomerUploadAgain(
            target.tenantId,
            target.bookingId,
            target.field.fieldId,
            reason
          );
        } else {
          await ApiBookingService.reviewCustomerUpload(
            target.tenantId,
            target.bookingId,
            target.field.fieldId,
            target.upload.mediaId,
            target.action,
            reason,
            alsoFor
          );
        }
        this.closeProofReview();
        const deleted =
          target.action !== "requestAgain" &&
          checkDeletesFile(target.upload, target.field);
        await this.addToast({
          title: this.$t(
            `booking.page.proofs.dialog.${target.action}.${
              deleted ? "done-deleted" : "done"
            }`
          ),
          type: "success",
        });
        await this.reload();
      } catch (error) {
        this.proofReview.loading = false;
        this.proofReview.error = getApiErrorMessage(
          error,
          this.$t("booking.page.proofs.dialog.error")
        );
      }
    },
    /**
     * „Nachreichen anfordern“ of a field not handed in yet (`{ field }` of
     * `BookingProofs`) at one booking: the mail goes at once, the page reads
     * the booking anew. A second click while it runs sends nothing.
     */
    async requestProof(booking, { field }) {
      const key = `${booking.id}:${field.fieldId}`;
      if (this.proofRequests.includes(key)) return;
      this.proofRequests = [...this.proofRequests, key];
      try {
        await ApiBookingService.requestCustomerUpload(
          booking.tenantId || this.tenantId,
          booking.id,
          field.fieldId
        );
        await this.addToast({
          title: this.$t("booking.page.proofs.requested", {
            label: field.label,
          }),
          type: "success",
        });
        await this.reload();
      } catch (error) {
        await this.addToast({
          title: getApiErrorMessage(
            error,
            this.$t("booking.page.proofs.request-error")
          ),
          type: "error",
        });
      } finally {
        this.proofRequests = this.proofRequests.filter((k) => k !== key);
      }
    },
    /** The fields of `booking` whose „Nachreichen anfordern“ is on its way. */
    proofRequestsOf(booking) {
      const prefix = `${booking.id}:`;
      return this.proofRequests
        .filter((key) => key.startsWith(prefix))
        .map((key) => key.slice(prefix.length));
    },
    /** Saves the iCal `request` answers under `filename`; a failure toasts as the list's does. */
    async downloadCalendar(request, filename) {
      try {
        const response = await request();
        saveBlob(
          new Blob([response.data], { type: "text/calendar;charset=utf-8" }),
          filename
        );
      } catch (error) {
        await this.addToast(
          ToastService.createToast("booking.ical.error", "error")
        );
      }
    },
    /** The module has toasted the message already; a stale screen reloads. */
    onTransitionFailed({ refetch }) {
      if (refetch) {
        this.reload();
      }
    },
    formatDateTime(value) {
      return FormatService.dateTime(value);
    },
    formatCurrency(value) {
      return FormatService.currency(value || 0);
    },
    toList() {
      this.$router.push({ name: "bookings" });
    },
    goBack() {
      if (this.cameFromList) {
        this.$router.back();
      } else {
        this.$router.push({ name: "bookings" });
      }
    },
  },
};
