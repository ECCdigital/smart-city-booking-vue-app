<template>
  <!--
    Why a page of the cancellation link has nothing to offer. The slot holds
    what helps on: a hint of the tenant, a button.
  -->
  <v-alert
    :type="look.type"
    :icon="look.icon"
    text
    class="mb-0"
    data-test="cancellation-notice"
  >
    <div class="font-weight-bold">
      {{ $t(`booking.userCancellation.notice.${state}.title`) }}
    </div>
    <div>{{ $t(`booking.userCancellation.notice.${state}.text`) }}</div>
    <slot />
  </v-alert>
</template>

<script>
/**
 * The link does not count, a new one is asked for, the page could not load, and the reasons the
 * backend names for a booking that cannot be cancelled (`blockedReason`).
 */
const LOOKS = {
  invalid: { type: "error", icon: "mdi-link-variant-off" },
  requested: { type: "info", icon: "mdi-email-outline" },
  error: { type: "error", icon: "mdi-alert-circle" },
  cancelled: { type: "info", icon: "mdi-close-circle" },
  rejected: { type: "info", icon: "mdi-cancel" },
  withdrawn: { type: "info", icon: "mdi-undo-variant" },
  ended: { type: "info", icon: "mdi-calendar-check" },
  policy: { type: "warning", icon: "mdi-cancel" },
};

export default {
  name: "CancellationNotice",
  props: {
    state: {
      type: String,
      required: true,
      validator: (state) => state in LOOKS,
    },
  },
  computed: {
    look() {
      return LOOKS[this.state];
    },
  },
};
</script>
