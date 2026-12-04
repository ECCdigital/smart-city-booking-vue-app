<template>
  <div class="listing-switches" data-test="listing-switches">
    <v-switch
      :input-value="isPublic === true"
      :label="$t('bookable.publication.public.label')"
      :disabled="disabled"
      hide-details
      color="primary"
      class="listing-switches__switch"
      data-test="publication-public"
      data-field="isPublic"
      @change="$emit('patch', { isPublic: $event === true })"
    >
      <template v-slot:label>
        <div>
          <div class="font-weight-medium">
            {{ $t("bookable.publication.public.label") }}
          </div>
          <div class="text-caption text--secondary">
            {{ $t("bookable.publication.public.hint") }}
          </div>
        </div>
      </template>
    </v-switch>
    <div class="listing-switches__catalog">
      <v-switch
        :input-value="isListedInCatalog === true"
        :label="$t('bookable.publication.catalog.label')"
        :disabled="disabled || catalogLocked"
        :aria-describedby="catalogLocked ? reasonId : null"
        hide-details
        color="primary"
        class="listing-switches__switch"
        data-test="publication-catalog"
        data-field="isListedInCatalog"
        @change="$emit('patch', { isListedInCatalog: $event === true })"
      >
        <template v-slot:label>
          <div>
            <div class="font-weight-medium">
              {{ $t("bookable.publication.catalog.label") }}
            </div>
            <div class="text-caption text--secondary">
              {{ $t("bookable.publication.catalog.hint") }}
            </div>
          </div>
        </template>
      </v-switch>
      <p
        v-if="catalogLocked"
        :id="reasonId"
        class="listing-switches__reason"
        data-test="publication-catalog-unavailable"
      >
        <v-icon small class="listing-switches__reason-icon">
          mdi-information-outline
        </v-icon>
        <span>{{ reasonText }}</span>
      </p>
    </div>
  </div>
</template>

<script>
import ApiCatalogService from "@/services/api/ApiCatalogService";
import ApiTenantService from "@/services/api/ApiTenantService";
import { catalogAbsenceReason } from "@/utils/instanceCatalog";

let uid = 0;

/** A value read, `undefined` where the read failed: unknown, not absent. */
async function settle(read) {
  try {
    return await read();
  } catch (error) {
    return undefined;
  }
}

/**
 * The two listing switches of an offer: „Auf
 * Webseiten anzeigen“ (`isPublic`) and „Im Katalog anzeigen“
 * (`isListedInCatalog`), freely combined. A bookable's „Veröffentlichung“
 * and the event form show them alike; a change goes up as `patch`.
 *
 * Without a catalog for the tenant - its participation off, excluded from
 * the catalog, or the catalog not active - the catalog switch is greyed
 * and a line beneath, tied to it by `aria-describedby`, names the reason.
 * The stored value stays. While nothing is known, the switch stays usable.
 */
export default {
  name: "OfferListingSwitches",
  props: {
    isPublic: { type: Boolean, default: false },
    isListedInCatalog: { type: Boolean, default: false },
    tenantId: { type: String, default: null },
    /** Both switches locked, e.g. while the tenant's quota is spent. */
    disabled: { type: Boolean, default: false },
  },
  data() {
    uid += 1;
    return {
      absenceReason: null,
      reasonId: `listing-switches-reason-${uid}`,
    };
  },
  computed: {
    catalogLocked() {
      return this.absenceReason !== null;
    },
    reasonText() {
      return this.$t(
        `bookable.publication.catalog.unavailable.${this.absenceReason}`
      );
    },
  },
  watch: {
    tenantId: {
      immediate: true,
      handler(tenantId) {
        this.loadAbsenceReason(tenantId);
      },
    },
  },
  methods: {
    async loadAbsenceReason(tenantId) {
      if (!tenantId) {
        this.absenceReason = null;
        return;
      }
      const [mode, catalog, tenant] = await Promise.all([
        settle(
          async () => (await ApiCatalogService.getPortalMode()).data?.mode
        ),
        this.readCatalog(),
        settle(async () => (await ApiTenantService.getTenant(tenantId)).data),
      ]);
      // Another tenant may have been asked for meanwhile.
      if (tenantId !== this.tenantId) return;
      this.absenceReason = catalogAbsenceReason(
        { mode, catalog, tenant },
        tenantId
      );
    },
    /** The public catalog; `null` where none is stored (404). */
    async readCatalog() {
      try {
        return (await ApiCatalogService.getPublicCatalog()).data ?? undefined;
      } catch (error) {
        return error?.response?.status === 404 ? null : undefined;
      }
    },
  },
};
</script>

<style scoped>
/* The switches sit in the row of their host, beside „Buchbar“. */
.listing-switches {
  display: contents;
}

/* `.v-input` outweighs Vuetify's `flex: 0 1 auto` on selection controls. */
.listing-switches__switch.v-input,
.listing-switches__catalog {
  flex: 1 1 220px;
  max-width: 360px;
}

.listing-switches__switch {
  margin-top: var(--scb-space-1);
  padding-top: 0;
}

/* Why the catalog switch is greyed: full contrast, unlike the switch. */
.listing-switches__reason {
  display: flex;
  align-items: flex-start;
  gap: var(--scb-space-1);
  margin: var(--scb-space-1) 0 0;
  font-size: var(--scb-font-size-xs);
  line-height: var(--scb-line-height-base);
  color: var(--scb-text);
}

.listing-switches__reason-icon {
  margin-top: 1px;
}
</style>
