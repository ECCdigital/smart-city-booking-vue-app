<script>
import OfferListingSwitches from "@/components/Publication/OfferListingSwitches.vue";
import OfferReviewPanel from "@/components/Supervision/OfferReviewPanel.vue";
import eventEditing from "@/mixins/eventEditing";
import { publicationWishHintKey } from "@/utils/offerReview";
import { OFFER_TYPES } from "@/utils/supervision";

/**
 * The band over the event editing page, as the bookable editor's
 * „Veröffentlichung“: who can find the event, the two listing switches
 * „Auf Webseiten anzeigen“ and „Im Katalog anzeigen“ and what they do, and
 * the review status beside it. Either switch is the Veröffentlichungswunsch.
 */
export default {
  name: "EventEditPublication",
  components: { OfferListingSwitches, OfferReviewPanel },
  mixins: [eventEditing],
  props: {
    // Whether the event may be listed: the tenant's limit of public events.
    allowPublic: { type: Boolean, default: true },
    review: { type: Object, default: null },
    supervisionLevel: { type: String, default: null },
    tenantId: { type: String, default: null },
  },
  data() {
    return { offerType: OFFER_TYPES.EVENT };
  },
  computed: {
    wishHint() {
      return publicationWishHintKey(this.supervisionLevel);
    },
    // At the limit an event that already wants publication may still change
    // its switches; one that does not, may not start to.
    locked() {
      return !this.allowPublic && !this.wantsPublication;
    },
  },
  methods: {
    /** A listing switch changed: `{ isPublic }` or `{ isListedInCatalog }`. */
    patchListing(change) {
      Object.entries(change).forEach(([field, value]) =>
        this.update(null, field, value)
      );
    },
  },
};
</script>

<template>
  <section class="event-publication" data-test="event-publication">
    <!-- On the simple page its card „Sichtbarkeit“ asks it. -->
    <h3 v-if="!simple" class="event-publication__question">
      {{ $t("bookable.publication.question") }}
    </h3>
    <div class="event-publication__switches" data-test="event-listing">
      <OfferListingSwitches
        :is-public="form.isPublic === true"
        :is-listed-in-catalog="form.isListedInCatalog === true"
        :tenant-id="form.tenantId || tenantId || null"
        :disabled="locked"
        @patch="patchListing"
      />
    </div>
    <p class="event-publication__effect">
      <v-icon small>mdi-information-outline</v-icon>
      <span>
        {{
          wantsPublication
            ? $t("event.edit.publication.effect.public")
            : $t("event.edit.publication.effect.hidden")
        }}
        <template v-if="locked">
          {{ $t("event.edit.publication.limit") }}
        </template>
        <template v-if="wishHint">{{ $t(wishHint) }}</template>
      </span>
    </p>
    <OfferReviewPanel
      :tenant-id="tenantId"
      :offer-type="offerType"
      :offer-id="form.id"
      :review="review"
      :is-public="wantsPublication"
      :supervision-level="supervisionLevel"
      :show-effect="false"
      @update:review="$emit('update:review', $event)"
    />
  </section>
</template>

<style scoped>
.event-publication {
  display: grid;
  gap: var(--scb-space-3);
}

/* The two listing switches side by side where there is room. */
.event-publication__switches {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--scb-space-6);
}

.event-publication__question {
  margin: 0;
  font-size: var(--scb-font-size-header);
  font-weight: var(--scb-font-weight-semibold);
}

.event-publication__effect {
  display: flex;
  gap: var(--scb-space-2);
  align-items: flex-start;
  margin: 0;
  font-size: var(--scb-font-size-sm);
  color: var(--scb-text-muted);
}

.event-publication__effect .v-icon {
  color: inherit;
}
</style>
