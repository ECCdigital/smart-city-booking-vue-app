<template>
  <!-- The booking a page of the cancellation link is about. -->
  <div class="cancellation-booking-card" data-test="cancellation-booking">
    <div class="text-subtitle-1 font-weight-bold">
      {{ booking.title }}
    </div>
    <div class="text-body-2">
      {{ $t("booking.userCancellation.bookingNumber", { id: booking.id }) }}
    </div>
    <div v-if="period" class="text-body-2">{{ period }}</div>
    <div v-if="tenantName" class="text-body-2 text--secondary">
      {{ tenantName }}
    </div>
  </div>
</template>

<script>
import FormatService from "@/services/FormatService";

export default {
  name: "CancellationBookingCard",
  props: {
    /** `{ id, title, timeBegin, timeEnd }`, as the view of the link has it. */
    booking: {
      type: Object,
      required: true,
    },
    tenantName: {
      type: String,
      default: "",
    },
  },
  computed: {
    period() {
      return [this.booking.timeBegin, this.booking.timeEnd]
        .filter(Boolean)
        .map((time) => FormatService.dateTime(time))
        .join(" – ");
    },
  },
};
</script>

<style scoped>
.cancellation-booking-card {
  padding: var(--scb-space-3) var(--scb-space-4);
  background-color: var(--scb-hover-tint);
  border-radius: var(--scb-radius-control);
}
</style>
