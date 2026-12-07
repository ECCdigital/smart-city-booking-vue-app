<script>
import bookableEditing from "@/mixins/bookableEditing";
import { DEFAULT_SORT_PRIORITY } from "@/entities/bookable";

const MIN = 0;
const MAX = 100;

/**
 * Sortierpriorität: 0 to 100, higher stands further ahead in the lists of
 * the administration and in embeds without a fixed order. A slider from
 * „unten“ to „oben“, the number beside it and „Standard“, which sets 50.
 *
 * The field only keeps the input within 0 to 100; rounding and clamping
 * are the backend's, so it shows no message of its own. Whether it shows
 * is the frame's business, by the expert option `sortPriority`.
 */
export default {
  name: "BookableEditSortPriority",
  mixins: [bookableEditing],
  data() {
    // A new key draws the number anew, so it shows the kept value again.
    return { min: MIN, max: MAX, numberKey: 0 };
  },
  computed: {
    // A bookable stored before the field came has none: that is the default.
    value() {
      return this.bookable.sortPriority ?? DEFAULT_SORT_PRIORITY;
    },
    isDefault() {
      return this.value === DEFAULT_SORT_PRIORITY;
    },
  },
  methods: {
    setValue(input) {
      if (input === "" || input === null || input === undefined) return;
      const number = Number(input);
      if (!Number.isFinite(number)) return;
      const sortPriority = Math.min(MAX, Math.max(MIN, number));
      if (sortPriority === this.bookable.sortPriority) return;
      this.patch({ sortPriority });
    },
    reset() {
      this.setValue(DEFAULT_SORT_PRIORITY);
    },
  },
};
</script>

<template>
  <div class="sort-priority" data-test="sort-priority">
    <div class="sort-priority__label">
      {{ $t("bookable.sortPriority.label") }}
    </div>
    <div class="sort-priority__controls">
      <v-slider
        :value="value"
        :min="min"
        :max="max"
        step="1"
        hide-details
        :aria-label="$t('bookable.sortPriority.label')"
        class="sort-priority__slider"
        @input="setValue"
      >
        <template #prepend>
          <span class="sort-priority__end">
            {{ $t("bookable.sortPriority.low") }}
          </span>
        </template>
        <template #append>
          <span class="sort-priority__end">
            {{ $t("bookable.sortPriority.high") }}
          </span>
        </template>
      </v-slider>
      <v-text-field
        :key="numberKey"
        :value="value"
        :aria-label="$t('bookable.sortPriority.label')"
        type="number"
        :min="min"
        :max="max"
        step="1"
        hide-details
        outlined
        dense
        class="sort-priority__number"
        data-test="sort-priority-input"
        @input="setValue"
        @blur="numberKey++"
      />
      <v-btn
        text
        small
        :disabled="isDefault"
        data-test="sort-priority-default"
        @click="reset"
      >
        {{ $t("bookable.sortPriority.default") }}
      </v-btn>
    </div>
    <div class="sort-priority__hint">
      {{ $t("bookable.sortPriority.hint") }}
    </div>
  </div>
</template>

<style scoped>
.sort-priority__label {
  margin-bottom: var(--scb-space-2);
  font-size: var(--scb-font-size-sm);
  font-weight: var(--scb-font-weight-semibold);
  color: var(--scb-text);
}
.sort-priority__controls {
  display: flex;
  align-items: center;
  gap: var(--scb-space-3);
}
.sort-priority__slider {
  flex: 1 1 auto;
}
.sort-priority__number {
  flex: 0 0 96px;
}
.sort-priority__end {
  font-size: var(--scb-font-size-xs);
  color: var(--scb-text-muted);
}
.sort-priority__hint {
  margin-top: var(--scb-space-1);
  padding: 0 var(--scb-space-3);
  font-size: var(--scb-font-size-xs);
  line-height: var(--scb-line-height-base);
  color: var(--scb-text-muted);
}
</style>
