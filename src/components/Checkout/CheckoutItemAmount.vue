<template>
  <v-text-field
    class="centered-input"
    dense
    flat
    hide-details
    :suffix="item.bookable?.priceType === 'per-square-meter' ? 'm²' : ''"
    :value="item.amount"
    :disabled="isFollowing"
    @change="enter"
  >
    <template v-slot:prepend>
      <v-btn
        icon
        x-small
        class="decrease-amount"
        @click="decrease"
        :disabled="isFollowing || atRequiredMinimum"
      >
        <v-icon>mdi-minus</v-icon>
      </v-btn>
    </template>

    <template v-slot:append-outer>
      <v-btn
        icon
        x-small
        class="increase-amount"
        @click="increase"
        :disabled="isFollowing || atLimit"
      >
        <v-icon>mdi-plus</v-icon>
      </v-btn>
    </template>
  </v-text-field>
</template>

<script>
/**
 * The amount of an item in the checkout, of a single booking and of a series.
 * It emits `change` with the amount chosen and `remove` where the item is
 * lowered below its least amount; the checkout applies both.
 */
export default {
  name: "CheckoutItemAmount",

  props: {
    item: {
      type: Object,
      required: true,
    },
    /** The item's position in the cart (`cartOfItems`), if it has one yet. */
    position: {
      type: Object,
      default: undefined,
    },
    isLead: {
      type: Boolean,
      default: false,
    },
  },

  computed: {
    // A synchronous mandatory add-on: its amount is that of other items.
    isFollowing() {
      return this.position?.follows.length > 0;
    },

    max() {
      return this.position?.limit.max ?? null;
    },

    minAmount() {
      return this.position?.minAmount ?? 1;
    },

    atLimit() {
      return this.max !== null && Number(this.item.amount) >= this.max;
    },

    // Neither the lead item nor a mandatory add-on is to take out.
    atRequiredMinimum() {
      const stays = this.isLead || !!this.position?.isRequired;
      return stays && !(this.item.amount > this.minAmount);
    },
  },

  methods: {
    /** What is no amount stays as entered, for the checkout to refuse. */
    enter(value) {
      const amount = Number(value);
      this.$emit("change", amount > 0 ? amount : value);
    },

    increase() {
      if (this.atLimit) return;
      this.$emit(
        "change",
        Math.min(Number(this.item.amount) + 1, this.max ?? Infinity)
      );
    },

    decrease() {
      if (this.item.amount > this.minAmount) {
        this.$emit("change", this.item.amount - 1);
      } else {
        this.$emit("remove");
      }
    },
  },
};
</script>

<style>
.centered-input .v-text-field__slot input {
  text-align: center;
}
</style>
