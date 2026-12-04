<template>
  <div class="bookable-basics" data-test="flow-identity">
    <section
      :id="sectionElementId('general-catalog')"
      class="bookable-basics__group"
      data-test="basics-catalog"
    >
      <p class="bookable-basics__caption">
        <v-icon small>mdi-eye-outline</v-icon>
        {{ $t("bookable.identity.catalog") }}
      </p>

      <div class="bookable-basics__field" data-field="title">
        <v-text-field
          :value="bookable.title"
          :label="$t('bookable.identity.title')"
          :placeholder="$t('bookable.identity.title-placeholder')"
          :hint="$t('bookable.identity.title-hint')"
          :rules="fieldRules.title"
          :autofocus="isNew"
          persistent-hint
          hide-details="auto"
          outlined
          dense
          data-test="flow-title"
          @input="patch({ title: $event })"
        />
      </div>

      <div class="bookable-basics__field">
        <Tiptap
          :value="bookable.description"
          :label="$t('bookable.identity.description')"
          :min-height="180"
          @input="patch({ description: $event })"
        />
        <div class="bookable-basics__hint">
          {{ $t("bookable.identity.description-hint") }}
        </div>
      </div>

      <div class="bookable-basics__field" data-field="flags">
        <ChipCombobox
          :value="bookable.flags || []"
          :items="flagsAvailable"
          :label="$t('bookable.identity.flags')"
          :hint="$t('bookable.identity.flags-hint')"
          :empty-text="$t('bookable.identity.chips-empty')"
          data-test="flow-flags"
          @change="patch({ flags: $event })"
        />
      </div>

      <div class="bookable-basics__field" data-field="images">
        <div class="bookable-basics__label">
          {{ $t("bookable.identity.images") }}
        </div>
        <v-alert
          v-if="legacyCoverUrl"
          dense
          text
          type="info"
          class="text-caption"
          data-test="legacy-cover"
        >
          {{ $t("bookable.identity.legacy-cover") }}
          <span class="font-weight-medium bookable-basics__url">
            {{ legacyCoverUrl }}
          </span>
          {{ $t("bookable.identity.legacy-cover-active") }}
          <div class="mt-2">
            <v-btn
              x-small
              outlined
              color="info"
              data-test="legacy-cover-adopt"
              @click="adoptLegacyCover"
            >
              <v-icon x-small left>mdi-image-move</v-icon>
              {{ $t("bookable.identity.legacy-cover-adopt") }}
            </v-btn>
          </div>
        </v-alert>
        <MediaReferenceList
          :value="images"
          :public-only="wantsPublication"
          :public-only-reason="$t('bookable.identity.images-public-only')"
          @input="patch({ images: $event })"
        />
        <div class="bookable-basics__hint">
          {{ $t("bookable.identity.images-hint") }}
        </div>
      </div>

      <div class="bookable-basics__field" data-field="location">
        <div class="bookable-basics__label">
          {{ $t("bookable.identity.location") }}
        </div>
        <LocationInput
          :value="bookable.location"
          :stored="storedLocation"
          :tenant-id="bookable.tenantId"
          @input="patch({ location: $event })"
        />
        <div class="bookable-basics__hint">
          {{ $t("bookable.identity.location-hint") }}
        </div>
      </div>
    </section>

    <section
      :id="sectionElementId('general-admin')"
      class="bookable-basics__group"
      data-test="basics-admin"
    >
      <p class="bookable-basics__caption">
        <v-icon small>mdi-eye-off-outline</v-icon>
        {{ $t("bookable.identity.admin") }}
      </p>

      <div class="bookable-basics__field" data-field="type">
        <v-select
          :value="bookable.type"
          :items="typeItems"
          :label="$t('bookable.identity.type')"
          :hint="
            isNew
              ? $t('bookable.identity.type-hint')
              : $t('bookable.identity.type-fixed')
          "
          :readonly="!isNew"
          :append-icon="isNew ? '$dropdown' : ''"
          persistent-hint
          outlined
          dense
          data-test="flow-type"
          @change="patch({ type: $event })"
        >
          <template #item="{ item }">
            <v-icon small class="mr-2">{{ item.icon }}</v-icon>
            {{ item.text }}
          </template>
        </v-select>
      </div>

      <div v-if="isTicket" class="bookable-basics__field" data-field="eventId">
        <v-select
          :value="bookable.eventId"
          :items="events"
          item-value="id"
          item-text="information.name"
          :label="$t('bookable.identity.event')"
          :hint="$t('bookable.identity.event-hint')"
          persistent-hint
          clearable
          outlined
          dense
          data-test="flow-event"
          @change="patch({ eventId: $event || '' })"
        />
        <!-- Live region: a screen reader reads the line once an event is
             chosen. -->
        <div aria-live="polite">
          <v-alert
            v-if="eventListingKey"
            color="info"
            text
            dense
            icon="mdi-information-outline"
            class="bookable-basics__event-listing"
            data-test="flow-event-listing"
          >
            <div class="text-subtitle-1 font-weight-medium mb-2">
              {{ $t("bookable.identity.event-listing.title") }}
            </div>
            <div class="text-body-2" data-test="flow-event-listing-text">
              {{ $t(eventListingKey) }}
            </div>
            <!-- The ticket's own switches, shown only: they are set in
                 „Veröffentlichung“. The icon is decoration; the hidden text
                 tells a screen reader the state. -->
            <div
              class="bookable-basics__ticket-listing text-body-2"
              data-test="flow-ticket-listing"
            >
              <span class="bookable-basics__ticket-label">
                {{ $t("bookable.identity.event-listing.ticket") }}
              </span>
              <span
                v-for="channel in ticketChannels"
                :key="channel.field"
                class="bookable-basics__ticket-channel"
                :data-test="`flow-ticket-listing-${channel.field}`"
              >
                <v-icon small color="info" aria-hidden="true">
                  {{
                    channel.on
                      ? "mdi-checkbox-marked-outline"
                      : "mdi-checkbox-blank-outline"
                  }}
                </v-icon>
                <span>{{ $t(channel.label) }}</span>
                <span class="d-sr-only">
                  {{
                    $t(
                      channel.on
                        ? "bookable.identity.event-listing.shown"
                        : "bookable.identity.event-listing.not-shown"
                    )
                  }}
                </span>
              </span>
            </div>
          </v-alert>
        </div>
      </div>

      <div v-if="tagsShown" class="bookable-basics__field" data-field="tags">
        <ChipCombobox
          :value="bookable.tags || []"
          :items="tagsAvailable"
          :label="$t('bookable.identity.tags')"
          :hint="$t('bookable.identity.tags-hint')"
          :empty-text="$t('bookable.identity.chips-empty')"
          data-test="flow-tags"
          @change="patch({ tags: $event })"
        />
      </div>
    </section>
  </div>
</template>

<script>
import Tiptap from "@/components/Tiptap.vue";
import MediaReferenceList from "@/components/Media/MediaReferenceList.vue";
import LocationInput from "@/components/commons/Location/LocationInput.vue";
import ChipCombobox from "@/components/commons/ChipCombobox.vue";
import ApiEventService from "@/services/api/ApiEventService";
import ApiTagsService from "@/services/api/ApiTagsService";
import bookableEditing from "@/mixins/bookableEditing";
import { getTypeIcon, getTypeText } from "@/utils/bookables";
import { FLOW_BOOKABLE_TYPES } from "@/utils/bookableFlow";
import { bookableEditSectionElementId } from "@/utils/bookableEditSections";
import { externalReferenceOf } from "@/utils/mediaReference";

/**
 * The Grunddaten of a bookable, the same in both modes: the editing page
 * frames them as a card in the tab „Allgemein“, the guided flow as its step
 * Identität. One column of fields in two groups, „Das sehen Buchende im
 * Katalog“ (title, description, Merkmale, images, location) and „Nur für die
 * Verwaltung“ (type, the event of a ticket, Interne Tags), each with its hint
 * beneath. The groups are the sections of the tab's sub-nav.
 *
 * The type is chosen only while the bookable is created (`isNew`); after
 * that it is read only. Events and the suggestions of Interne Tags and
 * Merkmale come from the bookable's own tenant, not the one currently
 * selected.
 */
export default {
  name: "BookableEditIdentity",
  components: { Tiptap, MediaReferenceList, LocationInput, ChipCombobox },
  mixins: [bookableEditing],
  props: {
    isNew: { type: Boolean, default: false },
  },
  data() {
    return { events: [], tagsAvailable: [], flagsAvailable: [] };
  },
  computed: {
    /**
     * Where the chosen event is listed, as one line beneath the picker: on
     * websites, in the catalog, in both or in neither. Nothing while no
     * event is chosen or the chosen one is not among the tenant's.
     */
    /** The ticket's listing switches, in the order of „Veröffentlichung“. */
    ticketChannels() {
      return [
        ["isPublic", "websites-label"],
        ["isListedInCatalog", "catalog-label"],
      ].map(([field, label]) => ({
        field,
        label: `bookable.identity.event-listing.${label}`,
        on: this.bookable[field] === true,
      }));
    },
    eventListingKey() {
      const event = this.events.find(({ id }) => id === this.bookable.eventId);
      if (!event) return null;
      const onWebsites = event.isPublic === true;
      const inCatalog = event.isListedInCatalog === true;
      let where = "none";
      if (onWebsites && inCatalog) where = "both";
      else if (onWebsites) where = "websites";
      else if (inCatalog) where = "catalog";
      return `bookable.identity.event-listing.${where}`;
    },
    typeItems() {
      const types = FLOW_BOOKABLE_TYPES.includes(this.bookable.type)
        ? FLOW_BOOKABLE_TYPES
        : [...FLOW_BOOKABLE_TYPES, this.bookable.type];
      return types.map((type) => ({
        value: type,
        text: getTypeText(type) || type,
        icon: getTypeIcon(type),
      }));
    },
    isTicket() {
      return this.bookable.type === "ticket";
    },
    tagsShown() {
      return this.expertOptionShown("tags");
    },
    /**
     * The location as stored, against which the input measures „unchanged“:
     * none for a new bookable. Outside `BookableEdit` nothing is provided,
     * and the input measures against the location it opened with.
     */
    storedLocation() {
      if (this.isNew) return null;
      const stored = this.bookableExpertMode.stored;
      return stored ? stored.location ?? null : undefined;
    },
    images() {
      return this.bookable.images || [];
    },
    /**
     * A bookable the media import has not touched yet still carries its cover
     * in the legacy `imgUrl`. It is shown, never moved without a click on
     * „Als Bild übernehmen“.
     */
    legacyCoverUrl() {
      return this.images.length === 0 ? this.bookable.imgUrl || "" : "";
    },
  },
  watch: {
    // Loaded again each time the bookable becomes a ticket.
    isTicket: {
      immediate: true,
      handler(ticket) {
        if (ticket) this.fetchEvents();
      },
    },
    tagsShown: {
      immediate: true,
      handler(shown) {
        if (shown && !this.tagsAvailable.length) this.fetchTags();
      },
    },
  },
  created() {
    this.fetchFlags();
  },
  methods: {
    sectionElementId(id) {
      return bookableEditSectionElementId(id);
    },
    async fetchEvents() {
      try {
        const response = await ApiEventService.getEvents(
          this.bookable.tenantId
        );
        this.events = response?.data || [];
      } catch (error) {
        console.error(error);
        this.events = [];
      }
    },
    async fetchFlags() {
      try {
        const response = await ApiTagsService.getFlags(this.bookable.tenantId);
        this.flagsAvailable = (response?.data || []).filter(Boolean);
      } catch (error) {
        console.error(error);
      }
    },
    async fetchTags() {
      try {
        const response = await ApiTagsService.getTags(this.bookable.tenantId);
        this.tagsAvailable = (response?.data || []).filter(Boolean);
      } catch (error) {
        console.error(error);
      }
    },
    // The legacy cover becomes the first image - as an external reference,
    // which is what the old address is - and `imgUrl` is retired, in one patch.
    adoptLegacyCover() {
      this.patch({
        images: [externalReferenceOf(this.legacyCoverUrl), ...this.images],
        imgUrl: "",
      });
    },
  },
};
</script>

<style scoped>
.bookable-basics__group + .bookable-basics__group {
  margin-top: var(--scb-space-6);
}
.bookable-basics__caption {
  display: flex;
  align-items: center;
  gap: var(--scb-space-2);
  margin-bottom: var(--scb-space-4);
  font-size: var(--scb-font-size-xs);
  color: var(--scb-text-muted);
}
.bookable-basics__caption .v-icon {
  color: inherit;
}
.bookable-basics__field {
  margin-bottom: var(--scb-space-5);
}
.bookable-basics__group:last-child .bookable-basics__field:last-child {
  margin-bottom: 0;
}
.bookable-basics__label {
  margin-bottom: var(--scb-space-2);
  font-size: var(--scb-font-size-sm);
  font-weight: var(--scb-font-weight-semibold);
  color: var(--scb-text);
}
.bookable-basics__hint {
  margin-top: var(--scb-space-1);
  padding: 0 var(--scb-space-3);
  font-size: var(--scb-font-size-xs);
  line-height: var(--scb-line-height-base);
  color: var(--scb-text-muted);
}
.bookable-basics__event-listing {
  margin: var(--scb-space-3) 0 0;
}
.bookable-basics__ticket-listing {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 var(--scb-space-4);
  margin-top: var(--scb-space-4);
}
.bookable-basics__ticket-label {
  font-weight: var(--scb-font-weight-semibold);
}
.bookable-basics__ticket-channel {
  display: inline-flex;
  align-items: center;
  gap: var(--scb-space-1);
}
.bookable-basics__url {
  word-break: break-all;
}
</style>
