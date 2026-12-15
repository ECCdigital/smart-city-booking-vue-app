<template>
  <!--
    Dates of a series on the pages of the cancellation link, each with its
    period and, where it is not taken, why. What is booked stands once above
    them where it is the same at every date. A long series is folded.
  -->
  <section :aria-labelledby="headingId" data-test="cancellation-dates">
    <h2 :id="headingId" class="text-subtitle-2 font-weight-bold">
      {{ heading }} ({{ bookings.length }})
    </h2>
    <div v-if="commonTitle" class="text-body-2">{{ commonTitle }}</div>
    <ul :id="listId" class="cancellation-date-list__list mt-2">
      <li
        v-for="(booking, index) in shown"
        :key="booking.id || index"
        class="cancellation-date-list__date"
        data-test="cancellation-date"
      >
        <div class="text-body-2 font-weight-medium">
          {{
            periodOf(booking) || $t("booking.userCancellation.dates.untimed")
          }}
        </div>
        <div v-if="detailsOf(booking)" class="text-caption text--secondary">
          {{ detailsOf(booking) }}
        </div>
        <div v-if="booking.blockedReason" class="text-caption">
          {{ reasonOf(booking) }}
        </div>
        <div
          v-if="booking.contactHint"
          class="cancellation-date-list__hint text-caption"
        >
          {{ booking.contactHint }}
        </div>
      </li>
    </ul>
    <v-btn
      v-if="foldable"
      text
      small
      color="primary"
      class="mt-1"
      :aria-expanded="String(unfolded)"
      :aria-controls="listId"
      data-test="cancellation-dates-toggle"
      @click="unfolded = !unfolded"
    >
      {{
        unfolded
          ? $t("booking.userCancellation.dates.showLess")
          : $t("booking.userCancellation.dates.showAll", {
              count: bookings.length,
            })
      }}
    </v-btn>
  </section>
</template>

<script>
import FormatService from "@/services/FormatService";

/** How many dates a folded list shows; folding away a single one saves nothing. */
const FOLDED = 5;

const REASONS = "booking.userCancellation.dates.reason";

export default {
  name: "CancellationDateList",
  props: {
    heading: {
      type: String,
      required: true,
    },
    /**
     * `{ title, timeBegin, timeEnd }` each, as the backend has them in the
     * order of the series; `id` where it names the booking, `blockedReason`
     * where the date is not taken, `contactHint` whom to ask instead. A
     * reason not known here reads as „nicht mehr stornierbar“.
     */
    bookings: {
      type: Array,
      required: true,
    },
  },
  data() {
    return { unfolded: false };
  },
  computed: {
    headingId() {
      return `cancellation-dates-${this._uid}`;
    },
    listId() {
      return `${this.headingId}-list`;
    },
    commonTitle() {
      const titles = new Set(this.bookings.map(({ title }) => title));
      return titles.size === 1 ? this.bookings[0].title : "";
    },
    /** In the order of time, dates without one last. */
    sorted() {
      const begin = ({ timeBegin }) => timeBegin || Number.MAX_SAFE_INTEGER;
      return [...this.bookings].sort((a, b) => begin(a) - begin(b));
    },
    foldable() {
      return this.bookings.length > FOLDED + 1;
    },
    shown() {
      return this.foldable && !this.unfolded
        ? this.sorted.slice(0, FOLDED)
        : this.sorted;
    },
  },
  methods: {
    periodOf({ timeBegin, timeEnd }) {
      return FormatService.dateTimeRange(timeBegin, timeEnd);
    },
    detailsOf(booking) {
      return [
        !this.commonTitle && booking.title,
        booking.id &&
          this.$t("booking.userCancellation.bookingNumber", { id: booking.id }),
      ]
        .filter(Boolean)
        .join(" · ");
    },
    reasonOf({ blockedReason }) {
      const key = `${REASONS}.${blockedReason}`;
      return this.$te(key) ? this.$t(key) : this.$t(`${REASONS}.unknown`);
    },
  },
};
</script>

<style scoped>
.cancellation-date-list__list {
  padding: 0;
  list-style: none;
  border-radius: var(--scb-radius-control);
  border: 1px solid var(--scb-surface-border);
}

.cancellation-date-list__date {
  padding: var(--scb-space-2) var(--scb-space-3);
  overflow-wrap: anywhere;
}

.cancellation-date-list__hint {
  white-space: pre-line;
}

.cancellation-date-list__date + .cancellation-date-list__date {
  border-top: 1px solid var(--scb-rule);
}
</style>
