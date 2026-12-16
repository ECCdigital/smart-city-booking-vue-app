<script>
import SortableList from "@/components/SortableList.vue";
import BookableTypeChip from "@/components/commons/BookableTypeChip.vue";
import bookableEditing from "@/mixins/bookableEditing";
import otherBookables from "@/mixins/otherBookables";

/**
 * Zusatzobjekte: the bookables offered alongside this one in the checkout,
 * each optional or mandatory, in order. The area as the editing page frames
 * it in a card and the step „Weitere Einstellungen“ in a row.
 */
export default {
  name: "BookableEditCheckoutBookables",
  components: { SortableList, BookableTypeChip },
  mixins: [bookableEditing, otherBookables],
  computed: {
    checkoutBookableIds() {
      return this.bookable.checkoutBookableIds || [];
    },
  },
  methods: {
    entryId: (entry) => entry.bookableId,
    newEntry: (bookableId) => ({ bookableId, mandatory: false }),
    patchEntry(index, change) {
      this.patch({
        checkoutBookableIds: this.checkoutBookableIds.map((entry, i) =>
          i === index ? { ...entry, ...change } : entry
        ),
      });
    },
  },
};
</script>

<template>
  <div>
    <p class="mb-3 text-caption">
      {{ $t("bookable.areas.checkoutBookables.intro") }}
    </p>
    <p v-if="bookablesForbidden" class="mb-3 text-caption text--secondary">
      {{ $t("bookable.select.forbidden") }}
    </p>
    <SortableList
      :items="checkoutBookableIds"
      :available-items="bookablesWithoutSelf"
      :entry-id="entryId"
      :new-entry="newEntry"
      :show-missing="bookablesLoaded"
      test-id="checkout"
      @update:items="patch({ checkoutBookableIds: $event })"
    >
      <template v-slot:detail="{ itemObject }">
        <BookableTypeChip :type="itemObject.type" />
      </template>
      <template v-slot:entry="{ entry, index }">
        <v-list-item-content>
          <v-checkbox
            class="ml-6"
            dense
            :input-value="entry.mandatory"
            :label="$t('bookable.edit.list.mandatory')"
            hide-details
            data-test="checkout-mandatory"
            @change="patchEntry(index, { mandatory: !!$event })"
          ></v-checkbox>
          <!-- Whether the amount of a Pflicht-Zusatz follows the bookable
               that requires it; an entry without the setting does. -->
          <v-radio-group
            v-if="entry.mandatory"
            class="ml-6 mt-2"
            dense
            hide-details
            :label="$t('bookable.edit.list.amount')"
            :value="entry.freeAmount === true ? 'free' : 'synchronous'"
            data-test="checkout-amount"
            @change="patchEntry(index, { freeAmount: $event === 'free' })"
          >
            <v-radio
              value="synchronous"
              :label="$t('bookable.edit.list.amount-synchronous')"
            ></v-radio>
            <v-radio
              value="free"
              :label="$t('bookable.edit.list.amount-free')"
            ></v-radio>
          </v-radio-group>
        </v-list-item-content>
      </template>
      <!-- The entry as it was set, not to change: its bookable is gone. -->
      <template v-slot:missing="{ entry }">
        <v-list-item-content>
          <v-checkbox
            class="ml-6"
            dense
            disabled
            :input-value="entry.mandatory"
            :label="$t('bookable.edit.list.mandatory')"
            hide-details
            data-test="checkout-missing-mandatory"
          ></v-checkbox>
        </v-list-item-content>
      </template>
      <!-- Why a gone Pflicht-Zusatz matters, as a warning under its row. -->
      <template v-slot:missing-note="{ entry }">
        <p
          v-if="entry.mandatory"
          class="checkout-missing-hint"
          data-test="checkout-missing-hint"
        >
          <v-icon small color="warning" class="checkout-missing-hint__icon">
            mdi-alert
          </v-icon>
          <span>{{ $t("bookable.edit.list.missing-mandatory") }}</span>
        </p>
      </template>
    </SortableList>
  </div>
</template>

<style scoped>
/* The system's warning: the orange triangle in front, the orange tint
   behind, the text in the body colour for its contrast (WCAG 1.4.3). */
.checkout-missing-hint {
  display: flex;
  align-items: flex-start;
  gap: var(--scb-space-2);
  margin: 0;
  padding: var(--scb-space-2) var(--scb-space-3);
  font-size: var(--scb-font-size-sm);
  line-height: var(--scb-line-height-base);
  color: var(--scb-text);
  background-color: var(--scb-warning-tint);
  border-radius: var(--scb-radius-control);
}

/* As high as one line of the text: level with its first line. */
.checkout-missing-hint__icon {
  flex: 0 0 auto;
  height: calc(var(--scb-font-size-sm) * var(--scb-line-height-base));
  align-items: center;
}
</style>
