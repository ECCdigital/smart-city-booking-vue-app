<template>
  <div>
    <div
      v-if="loading && bookings.length === 0"
      class="elevation-2"
      style="border-radius: 25px; overflow: hidden"
    >
      <v-skeleton-loader
        type="table-thead, table-tbody, table-tfoot"
        :types="{
          'table-tbody': 'table-row-divider@6',
        }"
      ></v-skeleton-loader>
    </div>

    <div v-else class="booking-table-wrapper">
      <transition name="fade">
        <div v-if="loading" class="table-overlay">
          <v-progress-circular
            indeterminate
            color="primary"
            size="40"
          ></v-progress-circular>
        </div>
      </transition>
      <v-data-table
        class="elevation-1 accent"
        :headers="headers"
        :items="bookings"
        :sort-by="['timeCreated']"
        :sort-desc="[true]"
        :footer-props="{
          'items-per-page-all-text': 'Alle',
          'items-per-page-text': 'Buchungen pro Seite',
        }"
        fixed-header
        dense
      >
        <template v-slot:item.id="{ item }">
          <div
            class="d-flex align-center cursor-pointer"
            @click="onOpenBooking(item)"
          >
            <span
              v-if="BookingPermissionService.allowUpdate(item)"
              class="font-weight-medium booking-number cursor-pointer"
            >
              {{ truncate(item.id, 12) }}
            </span>
            <span v-else class="font-weight-medium">
              {{ truncate(item.id, 12) }}
            </span>
          </div>
        </template>

        <template v-slot:item.name="{ item }">
          <div>
            <div class="font-weight-bold">
              {{ item.name }}
              <BookedViaBadge
                v-if="isMarkedBookedVia(item)"
                :booked-via="item.bookedVia"
              />
            </div>
            <div class="text-caption grey--text">
              {{ truncate(item.company, 20) }}
            </div>
          </div>
        </template>

        <template v-slot:item.timeCreated="{ item }">
          <div class="d-flex align-center">
            <div>
              <div>{{ formatDate(item.timeCreated) }}</div>
              <div class="text-caption grey--text">
                {{ formatTime(item.timeCreated) }}
              </div>
            </div>
          </div>
        </template>

        <template v-slot:item.bookableIds="{ item }">
          <div class="bookables">
            <v-chip
              v-for="(bookable, key) in item.bookableItems.slice(0, 2)"
              :key="key"
              class="bookable-chip ma-1"
              small
              color="secondary"
              text-color="black"
              :title="bookable._bookableUsed?.title"
            >
              <v-icon left x-small>mdi-package-variant</v-icon>
              <span class="bookable-chip-title">
                {{ truncate(bookable._bookableUsed?.title, 20) }}
              </span>
            </v-chip>
            <v-chip
              v-if="item.bookableItems.length > 2"
              class="ma-1"
              small
              outlined
            >
              +{{ item.bookableItems.length - 2 }}
            </v-chip>
          </div>
        </template>

        <template v-slot:item.groupBooking="{ item }">
          <v-chip
            v-if="item.groupBooking"
            small
            color="primary"
            text-color="white"
            @click="onOpenGroupBooking(item.groupBooking)"
            class="cursor-pointer"
          >
            <v-icon left x-small>mdi-calendar-multiple</v-icon>
            {{ truncate(item.groupBooking, 10) }}
          </v-chip>
          <span v-else class="grey--text">—</span>
        </template>

        <template v-slot:item.timeBegin="{ item }">
          <div v-if="item.timeBegin" class="d-flex align-center">
            <div>
              <div>{{ formatDate(item.timeBegin) }}</div>
              <div class="text-caption grey--text">
                {{ formatTime(item.timeBegin) }}
              </div>
            </div>
          </div>
          <span v-else class="grey--text">—</span>
        </template>

        <template v-slot:item.timeEnd="{ item }">
          <div v-if="item.timeEnd" class="d-flex align-center">
            <div>
              <div>{{ formatDate(item.timeEnd) }}</div>
              <div class="text-caption grey--text">
                {{ formatTime(item.timeEnd) }}
              </div>
            </div>
          </div>
          <span v-else class="grey--text">—</span>
        </template>

        <template v-slot:item.priceEur="{ item }">
          <div class="font-weight-bold text-body-2">
            {{ formatCurrency(item.priceEur) }}
          </div>
        </template>

        <template v-slot:item.status="{ item }">
          <v-chip
            small
            :color="statusColor(displayStatus(item))"
            text-color="white"
            class="font-weight-medium"
          >
            <v-icon left x-small>{{ statusIcon(displayStatus(item)) }}</v-icon>
            {{ statusLabel(displayStatus(item)) }}
          </v-chip>
          <v-chip
            v-if="isFree(item)"
            small
            :color="freeChip.color"
            :text-color="freeChip.textColor"
            class="font-weight-medium ml-1"
          >
            <v-icon left x-small>{{ freeChip.icon }}</v-icon>
            {{ freeChip.label }}
          </v-chip>
          <v-chip
            v-for="marker in settlementMarkers(item)"
            :key="marker.label"
            small
            :color="marker.color"
            :text-color="marker.textColor"
            class="font-weight-medium ml-1"
          >
            <v-icon left x-small>{{ marker.icon }}</v-icon>
            {{ marker.label }}
          </v-chip>
          <v-chip
            v-for="marker in proofMarkers(item)"
            :key="marker.state"
            small
            :color="marker.color"
            :text-color="marker.textColor"
            class="font-weight-medium ml-1"
          >
            <v-icon left x-small>{{ marker.icon }}</v-icon>
            {{ $t(marker.labelKey) }}
          </v-chip>
          <v-chip
            v-if="withdrawalMarker(item)"
            small
            :color="withdrawalMarker(item).color"
            :text-color="withdrawalMarker(item).textColor"
            class="font-weight-medium ml-1"
          >
            <v-icon left x-small>{{ withdrawalMarker(item).icon }}</v-icon>
            {{ withdrawalMarker(item).label }}
          </v-chip>
        </template>

        <template v-slot:item.paymentMethod="{ item }">
          <div v-if="item.paymentMethod" class="d-flex align-center">
            <v-icon small class="mr-1" color="grey">mdi-credit-card</v-icon>
            <span class="text-body-2">
              {{ translatePayMethod(item.paymentMethod) }}
            </span>
          </div>
          <span v-else class="grey--text">—</span>
        </template>

        <template v-slot:item.controls="{ item }">
          <v-menu offset-y left>
            <template v-slot:activator="{ on, attrs }">
              <v-btn icon v-bind="attrs" v-on="on" small color="grey darken-1">
                <v-icon small>mdi-dots-vertical</v-icon>
              </v-btn>
            </template>
            <v-list dense>
              <v-list-item
                link
                @click="onOpenBooking(item.id)"
                :disabled="!BookingPermissionService.allowRead(item)"
              >
                <v-list-item-icon>
                  <v-icon small>mdi-information</v-icon>
                </v-list-item-icon>
                <v-list-item-title>Details ansehen</v-list-item-title>
              </v-list-item>
              <v-list-item
                v-if="hasEventId(item) || (item.timeBegin && item.timeEnd)"
                link
                @click="onDownloadIcal(item.id)"
              >
                <v-list-item-icon>
                  <v-icon small>mdi-calendar-export</v-icon>
                </v-list-item-icon>
                <v-list-item-title>Termin herunterladen</v-list-item-title>
              </v-list-item>

              <v-divider />

              <v-list-item
                link
                @click="onOpenEditBooking(item.id)"
                :disabled="!BookingPermissionService.allowUpdate(item)"
              >
                <v-list-item-icon>
                  <v-icon small>mdi-pencil</v-icon>
                </v-list-item-icon>
                <v-list-item-title>Bearbeiten</v-list-item-title>
              </v-list-item>

              <v-list-item
                v-for="action in bookingTransitionActions(item)"
                :key="action"
                link
                @click="transition(action, item.id)"
                :disabled="!BookingPermissionService.allowTransition()"
              >
                <v-list-item-icon>
                  <v-icon small :color="actionColor(action)">
                    {{ actionIcon(action) }}
                  </v-icon>
                </v-list-item-icon>
                <v-list-item-title>
                  {{ actionLabel(action, item.status) }}
                </v-list-item-title>
              </v-list-item>

              <template v-if="BookingPermissionService.allowDelete(item)">
                <v-divider />

                <v-list-item link @click="onOpenDeleteDialog(item.id)">
                  <v-list-item-icon>
                    <v-icon small color="red">mdi-delete</v-icon>
                  </v-list-item-icon>
                  <v-list-item-title>Löschen</v-list-item-title>
                </v-list-item>
              </template>
            </v-list>
          </v-menu>
        </template>

        <template v-slot:no-data>
          <div class="text-center py-8">
            <v-icon size="64" color="grey lighten-1">
              mdi-calendar-blank-outline
            </v-icon>
            <div class="text-h6 grey--text mt-4">Keine Buchungen gefunden</div>
            <div class="text-body-2 grey--text">
              Es sind noch keine Buchungen vorhanden
            </div>
          </div>
        </template>
      </v-data-table>
    </div>
  </div>
</template>

<script>
import BookingPermissionService from "@/services/permissions/BookingPermissionService";
import {
  actionColor,
  actionIcon,
  actionLabel,
  freeMarker,
  isFree,
  displayStatus,
  statusColor,
  statusIcon,
  statusLabel,
  statusRank,
  bookingTransitionActions,
} from "@/utils/bookingStatus";
import { settlementMarkers } from "@/utils/cancellationRefund";
import { withdrawalRequestMarker } from "@/utils/withdrawalRequest";
import { proofStateMarker, proofStatesOf } from "@/utils/customerUploads";
import { BOOKED_VIA } from "@/utils/bookedVia";
import BookedViaBadge from "@/components/Booking/BookedViaBadge.vue";

export default {
  name: "BookingTable",
  components: { BookedViaBadge },
  props: {
    bookings: {
      type: Array,
      default: () => [],
    },
    loading: {
      type: Boolean,
      default: false,
    },
    showGroupBooking: {
      type: Boolean,
      default: true,
    },
  },
  data() {
    return {
      defaultHeaders: [
        {
          text: "Buchung",
          align: "start",
          value: "id",
        },
        { text: "Name", value: "name" },
        // A soft hyphen and the narrowest width the content allows: the
        // header breaks as „Buchungs-/datum“ above the date.
        {
          text: "Buchungs­datum",
          value: "timeCreated",
          width: "1%",
          class: "wrapping-header",
        },
        { text: "Buchungsobjekte", value: "bookableIds", sortable: false },
        { text: "Serie", value: "groupBooking" },
        { text: "Von", value: "timeBegin" },
        { text: "Bis", value: "timeEnd" },
        { text: "Preis", value: "priceEur" },
        {
          text: "Status",
          value: "status",
          cellClass: "status-cell",
          sort: (a, b) => statusRank(a) - statusRank(b),
        },
        { text: "Zahlungsart", value: "paymentMethod" },
        {
          text: "",
          value: "controls",
          sortable: false,
          cellClass: "controls-cell",
        },
      ],
    };
  },
  computed: {
    BookingPermissionService() {
      return BookingPermissionService;
    },
    freeChip() {
      return freeMarker();
    },
    headers() {
      return this.showGroupBooking
        ? this.defaultHeaders
        : this.defaultHeaders.filter(
            (header) => header.value !== "groupBooking"
          );
    },
  },
  methods: {
    actionColor,
    actionIcon,
    actionLabel,
    /** Guest and admin bookings carry a badge; a signed-in one is the rule. */
    isMarkedBookedVia(item) {
      return [BOOKED_VIA.GUEST, BOOKED_VIA.ADMIN].includes(item.bookedVia);
    },
    displayStatus,
    isFree,
    statusColor,
    statusIcon,
    statusLabel,
    bookingTransitionActions,
    /** The chips of refund (glossary „Erstattungsstand“) and remaining payment beside the state. */
    settlementMarkers,
    /** The proof chips beside the state, the most urgent first, or none. */
    proofMarkers(booking) {
      return proofStatesOf(booking).map(proofStateMarker);
    },
    /** „Widerruf offen“ beside the state while a withdrawal request waits. */
    withdrawalMarker(booking) {
      return withdrawalRequestMarker(booking);
    },
    formatDate(date) {
      return Intl.DateTimeFormat("de-DE", {
        dateStyle: "short",
      }).format(new Date(date));
    },
    formatTime(date) {
      return Intl.DateTimeFormat("de-DE", {
        timeStyle: "short",
      }).format(new Date(date));
    },
    hasEventId(item) {
      return item.bookableItems.some((b) => b._bookableUsed.eventId);
    },
    formatCurrency(amount) {
      return Intl.NumberFormat("de-DE", {
        style: "currency",
        currency: "EUR",
      }).format(amount || 0);
    },
    translatePayMethod(paymentMethod) {
      const methods = {
        CASH: "Bar",
        TRANSFER: "Überweisung",
        CREDIT_CARD: "Kreditkarte",
        DEBIT_CARD: "EC-Karte",
        PAYPAL: "PayPal",
        OTHER: "Sonstiges",
        GIROPAY: "Giropay",
        APPLE_PAY: "Apple Pay",
        GOOGLE_PAY: "Google Pay",
        EPS: "EPS",
        IDEAL: "iDEAL",
        MAESTRO: "Maestro",
        PAYDIRECT: "paydirekt",
        SOFORT: "SOFORT",
        BLUECODE: "Bluecode",
      };
      return methods[paymentMethod] || "Unbekannt";
    },
    truncate(text, max = 25) {
      if (!text) return "";
      return text.length > max ? text.slice(0, max - 1) + "…" : text;
    },
    onOpenBooking(bookingId) {
      if (typeof bookingId === "object" && bookingId.id) {
        bookingId = bookingId.id;
      }

      this.$emit("open-booking", bookingId);
    },
    onOpenEditBooking(bookingId) {
      this.$emit("open-edit-booking", bookingId);
    },
    onOpenDeleteDialog(bookingId) {
      this.$emit("open-delete-dialog", bookingId);
    },
    onOpenGroupBooking(groupBookingId) {
      this.$emit("open-group-booking", groupBookingId);
    },
    onDownloadIcal(bookingId) {
      this.$emit("download-ical", bookingId);
    },
    /** A transition of `BOOKING_ACTION`; the host runs it through `BookingTransitions`. */
    transition(action, bookingId) {
      this.$emit("transition", action, bookingId);
    },
  },
};
</script>

<style scoped>
.booking-number {
  color: var(--scb-text-link);
}

/* The column stays narrow: chips that don't fit side by side wrap below
   each other, a long title ends in an ellipsis. */
.bookables {
  display: flex;
  flex-wrap: wrap;
  max-width: 220px;
}

.bookable-chip {
  max-width: 100%;
}

/* Only the title is cut: the icon sits on a negative margin and would be
   clipped by an overflow on the whole content. */
.bookable-chip ::v-deep .v-chip__content {
  max-width: 100%;
}

.bookable-chip-title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* Headers don't wrap by default; this one may, at its soft hyphen. */
.booking-table-wrapper ::v-deep th.wrapping-header {
  white-space: normal;
}

.booking-table-wrapper {
  position: relative;
  border-radius: 25px;
  overflow: hidden;
}

.table-overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(255, 255, 255, 0.7);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 10;
  border-radius: 25px;
}

.theme--dark .table-overlay {
  background: rgba(40, 40, 40, 0.7);
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease;
}

.fade-enter,
.fade-leave-to {
  opacity: 0;
}
</style>
