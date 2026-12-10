<template>
  <v-chip
    v-if="labelKey"
    small
    color="warning"
    text-color="rgba(0, 0, 0, 0.87)"
    class="elevation-2"
    data-test="listing-chip"
  >
    <v-icon small left>mdi-eye-off</v-icon>
    {{ $t(labelKey) }}
  </v-chip>
</template>

<script>
import { listingBadgeKey } from "@/utils/bookablePublication";

/**
 * Where an offer's card says it is not listed:
 * „Nicht auf Webseiten“, „Nicht im Katalog“, or „Nicht öffentlich sichtbar“
 * with both listing switches off; nothing while it is listed in both.
 * Where the tenant has no catalog (`catalogLocked`), it does not ask for it.
 */
export default {
  name: "OfferListingChip",
  props: {
    offer: { type: Object, required: true },
    catalogLocked: { type: Boolean, default: false },
  },
  computed: {
    labelKey() {
      return listingBadgeKey(this.offer, { catalogLocked: this.catalogLocked });
    },
  },
};
</script>
