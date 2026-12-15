<template>
  <!--
    Why a page of the cancellation link has nothing to offer. The slot holds
    what helps on, such as a button.
  -->
  <v-alert
    :type="look.type"
    :icon="look.icon"
    text
    class="mb-0"
    data-test="cancellation-notice"
  >
    <div class="font-weight-bold">
      {{ $t(`booking.userCancellation.notice.${shown}.title`) }}
    </div>
    <div>{{ $t(`booking.userCancellation.notice.${shown}.text`) }}</div>
    <div v-if="hint" class="cancellation-notice__hint mt-2">{{ hint }}</div>
    <slot />
  </v-alert>
</template>

<script>
/**
 * The link does not count or no longer does, a new one is asked for, the
 * page could not load, and the reasons the backend names for a booking that
 * cannot be cancelled (`blockedReason`); `none` where no date of a series
 * is left. A reason not known here reads as
 * `blocked`.
 */
const LOOKS = {
  invalid: { type: "error", icon: "mdi-link-variant-off" },
  outdated: { type: "info", icon: "mdi-link-variant-off" },
  requested: { type: "info", icon: "mdi-email-outline" },
  error: { type: "error", icon: "mdi-alert-circle" },
  cancelled: { type: "info", icon: "mdi-close-circle" },
  rejected: { type: "info", icon: "mdi-cancel" },
  withdrawn: { type: "info", icon: "mdi-undo-variant" },
  ended: { type: "info", icon: "mdi-calendar-check" },
  policy: { type: "warning", icon: "mdi-cancel" },
  blocked: { type: "info", icon: "mdi-cancel" },
  none: { type: "info", icon: "mdi-calendar-remove" },
};

export default {
  name: "CancellationNotice",
  props: {
    state: {
      type: String,
      required: true,
    },
    /** The tenant's own words whom to ask instead, line breaks kept. */
    hint: {
      type: String,
      default: "",
    },
  },
  computed: {
    shown() {
      return this.state in LOOKS ? this.state : "blocked";
    },
    look() {
      return LOOKS[this.shown];
    },
  },
};
</script>

<style scoped>
.cancellation-notice__hint {
  white-space: pre-line;
}
</style>
