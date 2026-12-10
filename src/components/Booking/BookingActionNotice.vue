<template>
  <div
    class="booking-action-notice"
    :class="{ 'booking-action-notice--shown': shown }"
    tabindex="-1"
  >
    <section
      v-if="shown"
      class="booking-action-notice__box"
      :aria-labelledby="headingId"
      :aria-describedby="textId"
      :data-test="dataTest"
    >
      <div class="booking-action-notice__body">
        <v-icon class="booking-action-notice__icon" color="warning" small>
          mdi-alert-outline
        </v-icon>
        <div>
          <p :id="headingId" class="booking-action-notice__heading">
            {{ title }}
          </p>
          <p :id="textId" class="booking-action-notice__text">
            {{ text }}
          </p>
        </div>
      </div>
      <div
        class="booking-action-notice__actions"
        role="group"
        :aria-labelledby="headingId"
      >
        <v-btn
          v-for="action in actions"
          :key="action.key"
          small
          :depressed="action.variant === 'primary'"
          :outlined="action.variant !== 'primary'"
          :color="action.variant === 'neutral' ? undefined : 'primary'"
          :loading="busyAction === action.key"
          :disabled="!!busyAction && busyAction !== action.key"
          @click="act(action.key)"
        >
          {{ action.label }}
        </v-btn>
      </div>
      <v-alert v-if="error" type="error" dense outlined class="mt-3 mb-0">
        {{ error }}
      </v-alert>
    </section>
    <p class="d-sr-only" role="status" aria-live="polite">
      {{ announcement }}
    </p>
  </div>
</template>

<script>
let uid = 0;

/**
 * A notice above Buchungsobjekte that a change to the booking asks for an
 * action: a heading, a text, the actions as buttons and the error of the
 * last one. `actions` are `{ key, label, variant }`, the variant "primary"
 * (filled), "secondary" (outlined in the theme color) or "neutral"
 * (outlined); a click emits `act` with the key. While `busyAction` runs, its
 * button shows `loading` and the others wait. A region named by its heading, not an alert: it stands
 * from the page load on, so a screen reader finds it in reading order
 * instead of having it read out unasked.
 *
 * The root stays in place while the notice is hidden: once the notice is
 * gone after one of its actions, the host calls `focus()`, so that the focus
 * stays where it stood, since the button that had it went with the notice
 * (WCAG 2.4.3); `announcement` is read out by the status region (WCAG 4.1.3).
 */
export default {
  name: "BookingActionNotice",
  props: {
    shown: {
      type: Boolean,
      default: false,
    },
    title: {
      type: String,
      required: true,
    },
    text: {
      type: String,
      required: true,
    },
    actions: {
      type: Array,
      required: true,
    },
    busyAction: {
      type: String,
      default: null,
    },
    error: {
      type: String,
      default: null,
    },
    announcement: {
      type: String,
      default: "",
    },
    dataTest: {
      type: String,
      default: "booking-action-notice",
    },
  },
  data() {
    uid += 1;
    return {
      headingId: `booking-action-notice-${uid}-title`,
      textId: `booking-action-notice-${uid}-text`,
    };
  },
  methods: {
    act(key) {
      if (!this.busyAction) this.$emit("act", key);
    },
    focus() {
      this.$el.focus();
    },
  },
};
</script>

<style scoped>
.booking-action-notice--shown {
  margin-bottom: var(--scb-gap-cards);
}

/* The root only holds the reading position; it is no control to show a ring for. */
.booking-action-notice:focus {
  outline: none;
}

.booking-action-notice__box {
  padding: var(--scb-space-3) var(--scb-space-4);
  border-left: 4px solid var(--v-warning-base);
  border-radius: var(--scb-radius-control);
  background: var(--scb-warning-tint);
  color: var(--scb-text);
}

.booking-action-notice__body {
  display: flex;
  align-items: flex-start;
  gap: var(--scb-space-2);
}

.booking-action-notice__icon {
  margin-top: 2px;
}

.booking-action-notice__heading {
  margin: 0;
  font-size: var(--scb-font-size-md);
  font-weight: var(--scb-font-weight-semibold);
  line-height: var(--scb-line-height-base);
}

.booking-action-notice__text {
  margin: var(--scb-space-1) 0 0;
  font-size: var(--scb-font-size-sm);
  line-height: var(--scb-line-height-base);
}

.booking-action-notice__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--scb-space-2);
  margin-top: var(--scb-space-3);
}

/* A focus ring of its own: the buttons' focus overlay alone is faint on the tint (WCAG 2.4.7). */
.booking-action-notice__actions .v-btn:focus-visible {
  outline: 2px solid var(--scb-text);
  outline-offset: 2px;
}
</style>
