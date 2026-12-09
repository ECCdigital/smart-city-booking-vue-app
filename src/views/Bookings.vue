<template>
  <AdminLayout>
    <div class="page-header">
      <!-- The search band (SearchBar) with the filter in front; the view
           switch, backlog and export in the row beneath it. -->
      <SearchBar
        v-model="searchTerm"
        :fields="$t('booking.search')"
        :filters="filterSections"
        data-test="booking-search"
        @filter="onFilter"
      >
        <template #actions>
          <ToolbarRow :views="views" :view.sync="currentView">
            <template #actions>
              <ToolbarAction
                v-if="currentView === 'kanban'"
                icon="mdi-tray-full"
                :active="showBacklog"
                :title="$t('booking.backlog.toggle')"
                @click="showBacklog = !showBacklog"
              >
                {{ $t("booking.backlog.label") }}
              </ToolbarAction>
              <BookingExportButton
                :bookings="filteredBookings"
                :tenant="tenantId"
              />
            </template>
          </ToolbarRow>
        </template>
      </SearchBar>
    </div>

    <div class="page-content">
      <!-- List view -->
      <div v-if="currentView === 'list'">
        <v-skeleton-loader type="table" class="flex">
          <BookingTable
            :bookings="statusFilteredBookings"
            :loading="loading"
            @open-booking="onOpenBooking"
            @open-group-booking="onOpenGroupBooking"
            @open-edit-booking="onOpenEditBooking"
            @transition="onTransition"
            @open-delete-dialog="onOpenDeleteDialog"
            @download-ical="onDownloadIcal"
          />
        </v-skeleton-loader>
      </div>

      <!-- Calendar view -->
      <div v-else-if="currentView === 'calendar'">
        <BookingOverviewCalendar
          :bookings="statusFilteredBookings"
          :loading="loading"
          @open-booking="onOpenBooking"
          @open-edit-booking="onOpenEditBooking"
          @transition="onTransition"
          @open-delete-dialog="onOpenDeleteDialog"
        ></BookingOverviewCalendar>
      </div>

      <!-- Kanban view -->
      <div v-else-if="currentView === 'kanban'">
        <BookingKanban
          :bookings="filteredBookings"
          :loading="loading"
          :show-backlog="showBacklog"
          @open-booking="onOpenBooking"
          @open-edit-booking="onOpenEditBooking"
          @open-group-booking="onOpenGroupBooking"
          @transition="onTransition"
          @update:booking="fetchBooking"
        >
        </BookingKanban>
      </div>
    </div>

    <v-btn
      v-if="BookingPermissionService.allowCreate()"
      color="primary"
      fixed
      large
      bottom
      right
      rounded
      :to="{ name: 'booking-create' }"
    >
      <v-icon>mdi-plus</v-icon>Buchung erstellen
    </v-btn>
    <BookingDeleteConformationDialog
      :to-delete="selectedBooking"
      :open="openDeleteDialog"
      :in-progress="loading"
      :confirmation-required="deleteConfirmationRequired"
      @close="onCloseDeleteDialog"
      @delete-booking="deleteBooking"
    />
    <BookingTransitions
      ref="transitions"
      @transitioned="onTransitioned"
      @failed="onTransitionFailed"
    />
    <GroupBookingDeleteConformationDialog
      v-if="selectedBooking.id"
      :booking-id="selectedBooking.id"
      :open="openDeleteGroupBookingDialog"
      :single-delete-disabled="
        !BookingPermissionService.allowDelete(selectedBooking)
      "
      :group-delete-disabled="!BookingPermissionService.allowDeleteAny()"
      :contains-confirmed="selectedGroupContainsConfirmed"
      :contains-payment-due="selectedGroupContainsPaymentDue"
      :paid-count="selectedGroupPaidCount"
      :contains-refund-open="selectedGroupContainsRefundOpen"
      :requires-confirmation="selectedGroupRequiresConfirmation"
      :confirmation-required="deleteConfirmationRequired"
      @close="openDeleteGroupBookingDialog = false"
      @delete-single-booking="onDeleteSingleOfSeries"
      @delete-group-booking="deleteGroupBooking"
    />
    <ProcessingIndicator ref="processingIndicator" />
  </AdminLayout>
</template>

<script>
import Fuse from "fuse.js";
import AdminLayout from "@/layouts/Admin.vue";
import { mapActions, mapGetters } from "vuex";
import ApiBookingService from "@/services/api/ApiBookingService";
import ApiGroupBookingService from "@/services/api/ApiGroupBookingService";
import BookingDeleteConformationDialog from "@/components/Booking/BookingDeleteConformationDialog.vue";
import BookingPermissionService from "@/services/permissions/BookingPermissionService";
import BookingOverviewCalendar from "@/components/Booking/BookingOverviewCalendar.vue";
import BookingTable from "@/components/Booking/BookingTable.vue";
import BookingKanban from "@/components/Booking/BookingKanban.vue";
import BookingTransitions from "@/components/Booking/BookingTransitions.vue";
import ApiWorkflowService from "@/services/api/ApiWorkflowService";
import GroupBookingDeleteConformationDialog from "@/components/Booking/GroupBookingDeleteConformationDialog.vue";
import ToastService from "@/services/ToastService";
import ProcessingIndicator from "@/components/ProcessingIndicator.vue";
import ProcessingService from "@/services/ProcessingService";
import BookingExportButton from "@/components/Booking/BookingExportButton.vue";
import SearchBar from "@/components/commons/SearchBar.vue";
import ToolbarRow from "@/components/commons/ToolbarRow.vue";
import ToolbarAction from "@/components/commons/ToolbarAction.vue";
import { saveBlob } from "@/utils/fileDownload";
import {
  bookingPageRoute,
  groupBookingPageRoute,
} from "@/utils/bookingPageRoutes";
import {
  BOOKING_STATUS,
  deletionRequiresConfirmation,
  filterBookingsByStatus,
  isPaid,
  statusColor,
  statusIcon,
  statusLabel,
  transitionTarget,
} from "@/utils/bookingStatus";
import {
  REFUND_STATE,
  filterBookingsByPaymentState,
  filterBookingsByRefundState,
  paymentStateMarker,
  refundStateMarker,
  refundStateOf,
} from "@/utils/cancellationRefund";
import {
  WITHDRAWAL_FILTER_OPEN,
  WITHDRAWAL_REQUEST_ICON,
  filterBookingsByWithdrawalRequest,
} from "@/utils/withdrawalRequest";
import {
  BOOKED_VIA,
  bookedViaLabel,
  bookedViaTitle,
  filterBookingsByBookedVia,
} from "@/utils/bookedVia";
import {
  PROOF_MARKER_STATES,
  filterBookingsByProofState,
  proofStateMarker,
} from "@/utils/customerUploads";

/** The icon of each way in the Buchungsweg filter. */
const BOOKED_VIA_ICONS = {
  [BOOKED_VIA.USER]: "mdi-account-check-outline",
  [BOOKED_VIA.GUEST]: "mdi-account-outline",
  [BOOKED_VIA.ADMIN]: "mdi-shield-account-outline",
  [BOOKED_VIA.UNKNOWN]: "mdi-help-circle-outline",
};

/**
 * The search term survives a detour to a booking's page or the editor and
 * back to the list: it is kept in `sessionStorage`, so it is per tab and gone
 * with it. The filters stay plain component state (spec E11, N1).
 */
const SEARCH_TERM_STORAGE_KEY = "bookings.searchTerm";

function readStoredSearchTerm() {
  try {
    return window.sessionStorage.getItem(SEARCH_TERM_STORAGE_KEY) || "";
  } catch (error) {
    return "";
  }
}

function storeSearchTerm(searchTerm) {
  try {
    if (searchTerm) {
      window.sessionStorage.setItem(SEARCH_TERM_STORAGE_KEY, searchTerm);
    } else {
      window.sessionStorage.removeItem(SEARCH_TERM_STORAGE_KEY);
    }
  } catch (error) {
    // Storage may be unavailable (privacy mode); the search still works.
  }
}

export default {
  components: {
    SearchBar,
    ToolbarRow,
    ToolbarAction,
    BookingExportButton,
    ProcessingIndicator,
    GroupBookingDeleteConformationDialog,
    BookingTable,
    BookingOverviewCalendar,
    BookingDeleteConformationDialog,
    BookingTransitions,
    AdminLayout,
    BookingKanban,
  },
  data() {
    return {
      showBacklog: false,
      fuse: null,
      value: "",
      searchTerm: readStoredSearchTerm(),
      bookingTypeFilter: "all",
      // The list's status filter (spec E11, N1): nothing selected means no
      // filter; plain component state - nothing persists it.
      statusFilter: [],
      // The refund filter (glossary „Erstattungsstand“), like the status
      // filter: nothing selected means no filter.
      refundFilter: [],
      // „Widerruf offen“, like the refund filter.
      withdrawalFilter: [],
      // The filter of the remaining payment („Restzahlung“), the same way.
      paymentFilter: [],
      // The Buchungsweg filter, like the status filter.
      bookedViaFilter: [],
      // The proof filter, like the status filter.
      proofFilter: [],
      api: {
        users: [],
        bookings: [],
        groupBookings: [],
      },
      headers: [
        {
          text: "Id",
          align: "start",
          value: "id",
        },
        { text: "Buchungsobjekte", value: "bookableIds" },
        { text: "Von", value: "timeBegin" },
        { text: "Bis", value: "timeEnd" },
        { text: "Erstellt am", value: "timeCreated" },
        { text: "Name", value: "name" },
        { text: "Preis", value: "priceEur" },
        { text: "Status", value: "status" },
        { text: "Zahlungsart", value: "payMethod" },
        { text: "", value: "controls", sortable: false },
      ],
      openDeleteDialog: false,
      openDeleteGroupBookingDialog: false,
      /** The backend answered 409 `confirmation_required` to the last delete. */
      deleteConfirmationRequired: false,
      selectedBooking: {},
      selectedGroupBooking: {},
      currentView: "list",
      workflow: {},
    };
  },
  computed: {
    ...mapGetters({
      loading: "loading/isLoading",
      tenantId: "tenants/currentTenantId",
    }),
    BookingPermissionService() {
      return BookingPermissionService;
    },
    /** The views in the row beneath the search; the kanban with a workflow. */
    views() {
      const views = [
        {
          value: "list",
          label: this.$t("booking.view.list"),
          icon: "mdi-list-box-outline",
        },
        {
          value: "calendar",
          label: this.$t("booking.view.calendar"),
          icon: "mdi-calendar-blank-outline",
        },
      ];
      if (this.workflow.active) {
        views.push({
          value: "kanban",
          label: this.$t("booking.view.kanban"),
          icon: "mdi-table-column",
        });
      }
      return views;
    },
    /**
     * The filter card behind the funnel (spec N1): the booking type as a
     * segment switch, the five states, the four Buchungswege and the two
     * states each of refund and remaining payment as checkbox lists. One restriction for a type other than "all", one per selected
     * state. Refund and remaining payment only for the Reichweite *any*: under *own*
     * the backend leaves them out, and the filter would match nothing.
     */
    filterSections() {
      const sections = [
        {
          key: "type",
          label: this.$t("booking.filter.type"),
          multiple: false,
          segmented: true,
          empty: "all",
          selected: this.bookingTypeFilter,
          options: [
            {
              value: "all",
              label: this.$t("booking.filter.typeAll"),
              icon: "mdi-view-grid-outline",
            },
            {
              value: "single",
              label: this.$t("booking.filter.typeSingle"),
              icon: "mdi-calendar-check-outline",
            },
            {
              value: "series",
              label: this.$t("booking.filter.typeSeries"),
              icon: "mdi-calendar-multiple",
            },
          ],
        },
        {
          key: "status",
          label: this.$t("booking.filter.status"),
          selected: this.statusFilter,
          options: Object.values(BOOKING_STATUS).map((status) => ({
            value: status,
            label: statusLabel(status),
            color: statusColor(status),
            icon: statusIcon(status),
          })),
        },
        // Every reach reads `bookedVia`, so this one is always offered.
        {
          key: "bookedVia",
          label: bookedViaTitle(),
          selected: this.bookedViaFilter,
          options: Object.values(BOOKED_VIA).map((way) => ({
            value: way,
            label: bookedViaLabel(way),
            icon: BOOKED_VIA_ICONS[way],
          })),
        },
      ];
      if (BookingPermissionService.allowReadAny()) {
        sections.push({
          key: "refund",
          label: this.$t("booking.filter.refund"),
          selected: this.refundFilter,
          options: Object.values(REFUND_STATE).map((state) => ({
            value: state,
            label: this.$t(`booking.refundState.value.${state}`),
            icon: refundStateMarker(state).icon,
          })),
        });
        sections.push({
          key: "payment",
          label: this.$t("booking.filter.payment"),
          selected: this.paymentFilter,
          options: Object.values(REFUND_STATE).map((state) => ({
            value: state,
            label: this.$t(`booking.paymentState.value.${state}`),
            icon: paymentStateMarker(state).icon,
          })),
        });
        // The proof states, like the refund states: the backend answers
        // them only to whoever reads the tenant's bookings.
        sections.push({
          key: "proof",
          label: this.$t("booking.filter.proof"),
          selected: this.proofFilter,
          options: PROOF_MARKER_STATES.map((state) => ({
            value: state,
            label: this.$t(proofStateMarker(state).labelKey),
            color: proofStateMarker(state).color,
            icon: proofStateMarker(state).icon,
          })),
        });
      }
      // The open withdrawal requests: every reach
      // reads the bookings' hooks, so this one is always offered.
      sections.push({
        key: "withdrawal",
        label: this.$t("booking.withdrawalRequest.filter"),
        selected: this.withdrawalFilter,
        options: [
          {
            value: WITHDRAWAL_FILTER_OPEN,
            label: this.$t("booking.withdrawalRequest.marker"),
            icon: WITHDRAWAL_REQUEST_ICON,
          },
        ],
      });
      return sections;
    },
    /** The selected series' members; one that is not loaded is `undefined`. */
    selectedGroupMembers() {
      if (!this.selectedGroupBooking?.bookingIds) return [];
      return this.selectedGroupBooking.bookingIds.map((bookingId) =>
        this.api.bookings.find((item) => item.id === bookingId)
      );
    },
    selectedGroupContainsConfirmed() {
      return this.selectedGroupMembers.some(
        (booking) => booking?.status === BOOKING_STATUS.CONFIRMED
      );
    },
    selectedGroupContainsPaymentDue() {
      return this.selectedGroupMembers.some(
        (booking) => booking?.status === BOOKING_STATUS.PAYMENT_DUE
      );
    },
    /** A confirmed or paid member: the series goes only after the checkbox. */
    selectedGroupRequiresConfirmation() {
      return this.selectedGroupMembers.some(deletionRequiresConfirmation);
    },
    /** The paid members with a price - confirmed, cancelled or withdrawn. */
    selectedGroupPaidCount() {
      return this.selectedGroupMembers.filter(
        (booking) => isPaid(booking) && Number(booking?.priceEur) > 0
      ).length;
    },
    /**
     * A paid member whose money the booker may still be owed, as the
     * dialog of one booking says it: confirmed, or cancelled or withdrawn
     * with its refund still open.
     */
    selectedGroupContainsRefundOpen() {
      return this.selectedGroupMembers.some(
        (booking) =>
          isPaid(booking) &&
          Number(booking?.priceEur) > 0 &&
          (booking.status === BOOKING_STATUS.CONFIRMED ||
            refundStateOf(booking) === REFUND_STATE.OPEN)
      );
    },
    mappedBookings() {
      return this.api.bookings.map((booking) => {
        return {
          ...booking,
          groupBooking: this.api.groupBookings.find((groupBooking) =>
            groupBooking.bookingIds.includes(booking.id)
          )?.id,
        };
      });
    },
    filteredBookings() {
      let bookings = this.mappedBookings || [];

      if (this.searchTerm) {
        // A restored term can be there before the bookings - and the index -
        // are; nothing matches until they arrive.
        if (!this.fuse) {
          return [];
        }
        const terms = this.searchTerm.trim().split(/\s+/);
        const searchQuery = {
          $and: terms.map((term) => ({
            $or: [
              { id: `'${term}` },
              { mail: `'${term}` },
              { comment: `'${term}` },
              { name: `'${term}` },
              { street: `'${term}` },
              { zipCode: `'${term}` },
              { location: `'${term}` },
              { company: `'${term}` },
              { phone: `'${term}` },
              { "bookableItems.bookableId": `'${term}` },
              { "bookableItems._bookableUsed.id": `'${term}` },
              { "bookableItems._bookableUsed.title": `'${term}` },
              { "bookableItems._bookableUsed.description": `'${term}` },
              { "bookableItems._bookableUsed.type": `'${term}` },
              { "bookableItems._bookableUsed.eventId": `'${term}` },
              { "bookableItems._bookableUsed.priceEur": `'${term}` },
              { "bookableItems._bookableUsed.attachments.id": `'${term}` },
              { "bookableItems._bookableUsed.attachments.type": `'${term}` },
              { "bookableItems._bookableUsed.attachments.title": `'${term}` },
              { "bookableItems._bookableUsed.attachments.url": `'${term}` },
              { "_populated.bookable.flags": `'${term}` },
              { "_populated.bookable.tags": `'${term}` },
              { "_populated.bookable.bookingNotes": `'${term}` },
              { groupBooking: `'${term}` },
            ],
          })),
        };

        const results = this.fuse.search(searchQuery);
        bookings = results.map((result) => result.item);
      }

      bookings = this.applyBookingTypeFilter(bookings);
      if (this.refundFilter.length > 0) {
        bookings = filterBookingsByRefundState(bookings, this.refundFilter);
      }
      if (this.withdrawalFilter.length > 0) {
        bookings = filterBookingsByWithdrawalRequest(bookings);
      }
      if (this.paymentFilter.length > 0) {
        bookings = filterBookingsByPaymentState(bookings, this.paymentFilter);
      }
      if (this.bookedViaFilter.length > 0) {
        bookings = filterBookingsByBookedVia(bookings, this.bookedViaFilter);
      }
      if (this.proofFilter.length > 0) {
        bookings = filterBookingsByProofState(bookings, this.proofFilter);
      }
      return bookings;
    },
    /**
     * What the table and the calendar show. The kanban stays on
     * `filteredBookings` - its columns are workflow states, not booking states.
     */
    statusFilteredBookings() {
      if (this.statusFilter.length === 0) {
        return this.filteredBookings;
      }
      return filterBookingsByStatus(this.filteredBookings, this.statusFilter);
    },
  },
  watch: {
    tenantId() {
      this.fetchBookings();
      this.fetchGroupBookings();
    },
    searchTerm(searchTerm) {
      storeSearchTerm(searchTerm);
    },
    currentView(newView) {
      this.$router.replace({ query: { view: newView } }).catch((err) => {
        if (err.name !== "NavigationDuplicated") {
          throw err;
        }
      });
    },
  },
  methods: {
    ...mapActions({
      addToast: "toasts/add",
      startLoading: "loading/start",
      stopLoading: "loading/stop",
    }),
    onFilter(key, selection) {
      if (key === "type") this.bookingTypeFilter = selection;
      if (key === "status") this.statusFilter = selection;
      if (key === "refund") this.refundFilter = selection;
      if (key === "withdrawal") this.withdrawalFilter = selection;
      if (key === "payment") this.paymentFilter = selection;
      if (key === "bookedVia") this.bookedViaFilter = selection;
      if (key === "proof") this.proofFilter = selection;
    },
    applyBookingTypeFilter(bookings) {
      if (this.bookingTypeFilter === "single") {
        return bookings.filter((booking) => !booking.groupBooking);
      }
      if (this.bookingTypeFilter === "series") {
        return bookings.filter((booking) => !!booking.groupBooking);
      }
      return bookings;
    },
    /**
     * A menu raised a transition (spec E3): the module runs it against the
     * booking and, for a series member, its series and members.
     */
    onTransition(action, bookingId) {
      const booking = this.api.bookings.find((item) => item.id === bookingId);
      this.$refs.transitions.start(
        action,
        transitionTarget(booking, this.groupBookingOf(bookingId))
      );
    },
    async onTransitioned() {
      await this.reloadBookings();
    },
    /**
     * After a 409 or 404 the module asks for a reload (spec E5), so that list,
     * calendar and kanban show the server's state instead of the one the
     * transition was attempted against.
     */
    async onTransitionFailed({ refetch }) {
      if (refetch) {
        await this.reloadBookings();
      }
    },
    async reloadBookings() {
      await this.fetchBookings();
      await this.fetchGroupBookings();
    },

    async fetchBookings() {
      await this.startLoading("fetch-bookings");

      await ApiBookingService.getBookings(undefined, true)
        .then((response) => {
          this.api.bookings = response.data;
        })
        .finally(async () => {
          this.initializeFuse();
          this.stopLoading("fetch-bookings");
        })
        .catch((error) => {
          console.log(error);
        });
    },
    async fetchBooking(id) {
      try {
        const response = await ApiBookingService.getBooking(
          id,
          undefined,
          true
        );
        const booking = response.data;
        const index = this.api.bookings.findIndex((b) => b.id === id);
        if (index !== -1) {
          this.api.bookings[index] = booking;
        } else {
          this.api.bookings.push(booking);
        }
      } catch (error) {
        console.log(error);
      }
    },
    async fetchGroupBookings() {
      await this.startLoading("fetch-grp-bookings");

      await ApiGroupBookingService.getGroupBookings()
        .then((response) => {
          this.api.groupBookings = response.data;
        })
        .finally(() => {
          this.stopLoading("fetch-grp-bookings");
          this.initializeFuse();
        })
        .catch((error) => {
          console.log(error);
        });
    },
    /**
     * `confirmed` comes from the dialog, set only after its checkbox: the
     * confirmation a confirmed or paid booking takes at the backend.
     */
    async deleteBooking(bookingId, { confirmed = false } = {}) {
      const booking = this.api.bookings.find((item) => item.id === bookingId);
      // Gone since the dialog opened, such as deleted by someone else.
      if (!booking) {
        await this.reportDeleteFailure();
        return;
      }
      if (!BookingPermissionService.allowDelete(booking)) {
        await this.addToast(
          ToastService.createToast("booking.delete.not-allowed", "error")
        );
        return;
      }
      const optionId = ProcessingService.showOverlay("Lösche Buchung...");
      try {
        await this.startLoading("delete-booking");
        await ApiBookingService.deleteBooking(bookingId, { confirmed });
        await this.fetchBookings();
        await this.fetchGroupBookings();
        this.openDeleteDialog = false;
        this.openDeleteGroupBookingDialog = false;
      } catch (error) {
        if (!this.askForDeleteConfirmation(error)) {
          await this.reportDeleteFailure();
        }
      } finally {
        await this.stopLoading("delete-booking");
        ProcessingService.hide(optionId);
      }
    },
    /**
     * Any other refusal of a delete - such as a booking that is not the
     * user's after all - is said in a toast; the dialog closes and the list
     * reloads, so it shows what the backend holds.
     */
    async reportDeleteFailure() {
      await this.addToast(
        ToastService.createToast("booking.delete.error", "error")
      );
      this.openDeleteDialog = false;
      this.openDeleteGroupBookingDialog = false;
      await this.fetchBookings();
      await this.fetchGroupBookings();
    },
    /**
     * A 409 `confirmation_required` keeps the dialog open with its warning,
     * so the next „Löschen“ sends the confirmation - also for members of a
     * series that are not loaded here.
     */
    askForDeleteConfirmation(error) {
      const answer = error?.response;
      if (
        answer?.status !== 409 ||
        answer.data?.code !== "confirmation_required"
      ) {
        return false;
      }
      this.deleteConfirmationRequired = true;
      return true;
    },
    async deleteGroupBooking(bookingId, { confirmed = false } = {}) {
      const groupBooking = this.api.groupBookings.find((groupBooking) =>
        groupBooking.bookingIds.includes(bookingId)
      );
      if (!BookingPermissionService.allowDeleteAny()) {
        await this.addToast(
          ToastService.createToast("booking.delete.not-allowed", "error")
        );
        return;
      }
      const optionId = ProcessingService.showOverlay("Lösche Serienbuchung...");
      try {
        await this.startLoading("delete-booking");
        await ApiGroupBookingService.deleteGroupBooking(null, groupBooking.id, {
          confirmed,
        });
        await this.fetchBookings();
        await this.fetchGroupBookings();
        this.openDeleteDialog = false;
        this.openDeleteGroupBookingDialog = false;
      } catch (error) {
        if (!this.askForDeleteConfirmation(error)) {
          await this.reportDeleteFailure();
        }
      } finally {
        ProcessingService.hide(optionId);
        await this.stopLoading("delete-booking");
      }
    },
    /** "Details" leads to the Buchungsseite; `?tenant=` completes the Buchungslink. */
    onOpenBooking(bookingId) {
      this.$router.push(bookingPageRoute(bookingId, this.tenantId));
    },
    /**
     * The series a booking belongs to, with its members populated, so that
     * `BookingTransitions` can act on a member with its series (spec E3); `null` for
     * a single booking.
     */
    groupBookingOf(bookingId) {
      const groupBooking = this.api.groupBookings.find((item) =>
        item.bookingIds.includes(bookingId)
      );
      return groupBooking ? this.withMembers(groupBooking) : null;
    },
    /** A series with its members populated from the loaded bookings. */
    withMembers(groupBooking) {
      return {
        ...groupBooking,
        bookings: groupBooking.bookingIds
          .map((id) => this.api.bookings.find((booking) => booking.id === id))
          .filter(Boolean),
      };
    },
    /** "Gruppenbuchung" leads to the Serienbuchungsseite, with `?tenant=` as above. */
    onOpenGroupBooking(groupBookingId) {
      this.$router.push(groupBookingPageRoute(groupBookingId, this.tenantId));
    },
    onOpenEditBooking(bookingId) {
      this.$router.push({
        name: "booking-edit",
        params: { bookingId },
      });
    },
    onOpenDeleteDialog(bookingId) {
      this.deleteConfirmationRequired = false;
      const hasGroupBooking = this.api.groupBookings.find((groupBooking) =>
        groupBooking.bookingIds.includes(bookingId)
      );
      this.selectedBooking = Object.assign(
        {},
        this.api.bookings.find((booking) => booking.id === bookingId)
      );
      if (hasGroupBooking) {
        this.selectedGroupBooking = Object.assign({}, hasGroupBooking);
        this.openDeleteGroupBookingDialog = true;
      } else {
        this.selectedGroupBooking = null;
        this.openDeleteDialog = true;
      }
    },
    /**
     * „Nur diese Buchung löschen“ leads to the dialog of that one booking,
     * with its own warnings rather than the series', where it is confirmed.
     */
    onDeleteSingleOfSeries() {
      this.deleteConfirmationRequired = false;
      this.openDeleteGroupBookingDialog = false;
      this.openDeleteDialog = true;
    },
    onCloseDeleteDialog() {
      this.fetchBookings();
      this.fetchGroupBookings();
      this.openDeleteDialog = false;
    },
    initializeFuse() {
      const options = {
        includeScore: true,
        threshold: 0.3,
        useExtendedSearch: true,
        keys: [
          "id",
          "mail",
          "comment",
          "name",
          "street",
          "zipCode",
          "location",
          "company",
          "phone",

          "bookableItems.bookableId",
          "bookableItems._bookableUsed.id",
          "bookableItems._bookableUsed.title",
          "bookableItems._bookableUsed.type",
          "bookableItems._bookableUsed.eventId",
          "bookableItems._bookableUsed.priceEur",

          "bookableItems._bookableUsed.attachments.id",
          "bookableItems._bookableUsed.attachments.type",
          "bookableItems._bookableUsed.attachments.title",
          "bookableItems._bookableUsed.attachments.url",

          "_populated.bookable.flags",
          "_populated.bookable.tags",
          "_populated.bookable.bookingNotes",

          "groupBooking",
        ],
      };
      this.fuse = new Fuse(this.mappedBookings, options);
    },
    async fetchWorkflow() {
      this.workflow = await ApiWorkflowService.getWorkflowStates();
    },
    async onDownloadIcal(bookingId) {
      try {
        const response = await ApiBookingService.downloadBookingIcal(bookingId);
        saveBlob(
          new Blob([response.data], { type: "text/calendar;charset=utf-8" }),
          `buchung-${bookingId}.ics`
        );
      } catch (error) {
        await this.addToast(
          ToastService.createToast("booking.ical.error", "error")
        );
      }
    },
  },
  async mounted() {
    ProcessingService.setComponent(this.$refs.processingIndicator);

    try {
      await this.fetchBookings();
      await this.fetchWorkflow();
      await this.fetchGroupBookings();
    } catch (error) {
      console.error("Error fetching initial data:", error);
    }
  },
  async created() {
    const viewFromQuery = this.$route.query.view;
    if (
      viewFromQuery &&
      ["list", "calendar", "kanban"].includes(viewFromQuery)
    ) {
      this.currentView = viewFromQuery;
    }
  },
};
</script>

<style scoped lang="scss">
::v-deep .active-button {
  color: black !important;
  background-color: var(--v-secondary-base) !important;
}

html,
body {
  height: 100%;
  margin: 0;
}

.page-container {
  display: flex;
  flex-direction: column;
}

.page-header {
  flex: 0 0 auto;
}

.page-content {
  flex: 1 1 auto;
  overflow-y: auto;
  margin-bottom: 80px;
}

.page-footer {
  flex: 0 0 auto;
}
</style>
