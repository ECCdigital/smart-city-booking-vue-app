<template>
  <!-- On a dropzone a click opens the file chooser; one on the trigger must
       not. The open menu itself detaches from the caller. -->
  <div class="media-visibility-trigger" @click.stop>
    <v-menu
      ref="menu"
      v-model="open"
      offset-y
      left
      nudge-bottom="4"
      max-width="320"
    >
      <template #activator="{ on: menu, attrs }">
        <v-tooltip
          v-model="tooltip"
          top
          :disabled="open"
          :open-on-focus="false"
        >
          <template #activator="{ on: hover }">
            <v-btn
              ref="trigger"
              :icon="!intern"
              :text="intern"
              class="media-visibility-trigger__button"
              :class="{ 'media-visibility-trigger__button--intern': intern }"
              :aria-label="current"
              data-test="media-visibility"
              v-bind="attrs"
              v-on="{ ...hover, ...menu }"
              @focus="tooltip = true"
              @blur="tooltip = false"
              @keydown.esc="tooltip = false"
            >
              <template v-if="intern">
                <v-icon left small color="warning">{{ selected.icon }}</v-icon>
                {{ $t(selected.label) }}
              </template>
              <v-icon v-else>mdi-cog-outline</v-icon>
            </v-btn>
          </template>
          <span>{{ current }}</span>
        </v-tooltip>
      </template>

      <v-sheet
        ref="options"
        class="media-visibility"
        @keydown.down.prevent.stop="moveFocus(1)"
        @keydown.up.prevent.stop="moveFocus(-1)"
        @keydown.tab.stop="leaveByTab"
      >
        <button
          v-for="option in options"
          :key="option.value"
          type="button"
          role="menuitemradio"
          class="media-visibility__option"
          :aria-checked="String(option.value === value)"
          @click="choose(option.value)"
        >
          <v-icon small class="media-visibility__icon">{{
            option.icon
          }}</v-icon>
          <span class="media-visibility__text">
            <span class="media-visibility__label">{{ $t(option.label) }}</span>
            <span class="media-visibility__hint">{{ $t(option.hint) }}</span>
          </span>
          <v-icon v-if="option.value === value" small color="primary">
            mdi-check
          </v-icon>
        </button>
      </v-sheet>
    </v-menu>
  </div>
</template>

<script>
import { mediaVisibilities } from "@/utils/mediaVisibility";

/**
 * The visibility new files get (ECCdigital/tickets#181), kept in the
 * background: a gear while files go up publicly, which is nearly always, and
 * a lock with the word „intern“ while they do not. Either opens the choice,
 * which explains both values.
 */
export default {
  name: "MediaVisibilityMenu",
  props: {
    // `public` or `intern` (`v-model`).
    value: { type: String, required: true },
    // The library the files go to; it decides whom „intern“ reaches.
    scope: { type: String, required: true },
  },
  data() {
    return { open: false, tooltip: false };
  },
  computed: {
    intern() {
      return this.value === "intern";
    },
    options() {
      return mediaVisibilities(this.scope);
    },
    selected() {
      return this.options.find(({ value }) => value === this.value);
    },
    current() {
      return this.$t("media.visibility.current", {
        value: this.$t(this.selected.label),
      });
    },
  },
  watch: {
    // The menu takes the pointer and the focus, so the tooltip would miss
    // that both have left the trigger and stay. After a choice the trigger has
    // the focus again, without the tooltip: `@focus` opens it at once rather
    // than after Vuetify's delay, so this comes last.
    open() {
      this.tooltip = false;
    },
  },
  mounted() {
    // The menu lays itself out some frames after it opens; only then can the
    // value in force take the focus.
    this.$watch(
      () => this.$refs.menu.isContentActive,
      (shown) => {
        if (shown) this.$nextTick(this.focusChecked);
      }
    );
  },
  methods: {
    optionElements() {
      return [...this.$refs.options.$el.querySelectorAll("button")];
    },
    focusChecked() {
      this.optionElements()
        .find((element) => element.getAttribute("aria-checked") === "true")
        ?.focus();
    },
    moveFocus(step) {
      const elements = this.optionElements();
      const index = elements.indexOf(document.activeElement) + step;
      elements[(index + elements.length) % elements.length].focus();
    },
    // Past either end the choice closes. It sits at the end of the page, so
    // the focus goes to the trigger first and the browser moves on from there.
    leaveByTab({ shiftKey }) {
      const elements = this.optionElements();
      const end = shiftKey ? elements[0] : elements[elements.length - 1];
      if (document.activeElement === end) {
        this.close();
      }
    },
    close() {
      this.open = false;
      this.$refs.trigger.$el.focus();
    },
    choose(value) {
      this.close();
      if (value !== this.value) {
        this.$emit("input", value);
      }
    },
  },
};
</script>

<style scoped>
.media-visibility-trigger {
  flex: none;
}

/* Written as the value is everywhere else. The app-wide capitals of
   `$btn-text-transform` (variables.scss) carry an `!important` themselves. */
.media-visibility-trigger__button {
  letter-spacing: normal;
  text-transform: none !important;
}

.media-visibility-trigger__button--intern {
  background: var(--scb-warning-tint);
}

.media-visibility {
  display: flex;
  flex-direction: column;
  padding: var(--scb-space-1) 0;
}

.media-visibility__option {
  display: flex;
  align-items: flex-start;
  gap: var(--scb-space-3);
  padding: var(--scb-space-3) var(--scb-space-4);
  color: var(--scb-text);
  text-align: left;
}

.media-visibility__option:hover {
  background: var(--scb-hover-tint);
}

.media-visibility__option:focus-visible {
  outline: 2px solid var(--v-primary-base);
  outline-offset: -2px;
}

.media-visibility__icon {
  margin-top: 2px;
}

.media-visibility__text {
  display: flex;
  flex: 1;
  flex-direction: column;
}

.media-visibility__label {
  font-size: var(--scb-font-size-md);
  font-weight: var(--scb-font-weight-medium);
}

.media-visibility__hint {
  font-size: var(--scb-font-size-xs);
  color: var(--scb-text-muted);
}
</style>
