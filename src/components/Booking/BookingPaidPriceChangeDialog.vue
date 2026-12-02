<template>
  <AppDialog
    :open="open"
    :title="$t('booking.paid-price-change.title')"
    icon="mdi-alert"
    color="warning"
    plain-icon
    data-test="booking-paid-price-change"
    @close="$emit('close')"
  >
    <i18n path="booking.paid-price-change.message" tag="p" class="text-body-1">
      <template #change>
        <strong>{{
          $t("booking.paid-price-change.change", {
            from: formatCurrency(fromEur),
            to: formatCurrency(toEur),
          })
        }}</strong>
      </template>
    </i18n>
    <p class="text-body-1 mb-0">
      {{ $t("booking.paid-price-change.question") }}
    </p>
    <template #actions>
      <v-btn outlined @click="$emit('discard')">
        {{ $t("booking.paid-price-change.discard") }}
      </v-btn>
      <v-btn color="primary" depressed @click="$emit('confirm')">
        {{ $t("booking.paid-price-change.confirm") }}
      </v-btn>
    </template>
  </AppDialog>
</template>

<script>
import AppDialog from "@/components/commons/AppDialog.vue";
import FormatService from "@/services/FormatService";

/**
 * Asks before a save changes the price of a booking already paid: from
 * `fromEur` to `toEur`. Emits `confirm` to save, `discard` to drop the
 * changes and `close` to go back to them.
 */
export default {
  name: "BookingPaidPriceChangeDialog",
  components: { AppDialog },
  props: {
    open: { type: Boolean, default: false },
    fromEur: { type: Number, default: 0 },
    toEur: { type: Number, default: 0 },
  },
  methods: {
    formatCurrency(value) {
      return FormatService.currency(value);
    },
  },
};
</script>
