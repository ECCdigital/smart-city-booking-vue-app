<template>
  <v-card
    :class="[
      'bookable-card',
      'scb-card',
      'fill-height',
      'd-flex',
      'flex-column',
      { 'bookable-card--unavailable': !item.isBookable || !item.isPublic },
    ]"
    @click="navigateToEdit"
  >
    <div class="bookable-card-header position-relative">
      <div class="menu-container">
        <v-menu offset-y>
          <template v-slot:activator="{ on: menu, attrs }">
            <v-tooltip bottom>
              <template v-slot:activator="{ on: tooltip }">
                <v-btn
                  icon
                  class="menu-button"
                  v-bind="attrs"
                  v-on="{ ...tooltip, ...menu }"
                  @click.stop
                >
                  <v-icon>mdi-dots-vertical</v-icon>
                </v-btn>
              </template>
              <span>Schnellaktionen</span>
            </v-tooltip>
          </template>
          <v-list dense>
            <v-list-item link @click.stop="copyBookableId">
              <v-list-item-icon>
                <v-icon>mdi-identifier</v-icon>
              </v-list-item-icon>
              <v-list-item-title>ID kopieren</v-list-item-title>
            </v-list-item>
            <v-list-item
              link
              @click.stop="emitDuplicateAction"
              :disabled="duplicateDisabled"
            >
              <v-list-item-icon>
                <v-icon>mdi-content-copy</v-icon>
              </v-list-item-icon>
              <v-list-item-title>Duplizieren</v-list-item-title>
            </v-list-item>
            <v-list-item link @click.stop="gotoCheckout">
              <v-list-item-icon>
                <v-icon>mdi-cart</v-icon>
              </v-list-item-icon>
              <v-list-item-title>Zur Buchung</v-list-item-title>
            </v-list-item>
            <v-divider
              v-if="BookablePermissionService.allowDelete(item)"
            ></v-divider>
            <v-list-item
              link
              class="red--text"
              @click.stop="emitDeleteAction"
              :disabled="!BookablePermissionService.allowUpdate(item)"
              v-if="BookablePermissionService.allowDelete(item)"
            >
              <v-list-item-icon>
                <v-icon color="red">mdi-delete</v-icon>
              </v-list-item-icon>
              <v-list-item-title>Löschen</v-list-item-title>
            </v-list-item>
          </v-list>
        </v-menu>
      </div>

      <MediaReferenceImage
        v-if="coverImage"
        :reference="coverImage"
        size="sm"
        lazy-size="thumb"
        aspect-ratio="16/9"
        class="bookable-image"
        :height="200"
      >
        <div
          v-if="!item.isBookable || !item.isPublic"
          class="status-badges pa-3"
        >
          <v-tooltip bottom>
            <template v-slot:activator="{ on }">
              <v-chip
                v-if="!item.isPublic"
                small
                color="warning"
                class="mr-2 elevation-2"
                v-on="on"
              >
                <v-icon small left>mdi-eye-off</v-icon>
                Nicht gelistet
              </v-chip>
            </template>
            <span>Nicht öffentlich sichtbar</span>
          </v-tooltip>

          <v-tooltip bottom>
            <template v-slot:activator="{ on }">
              <v-chip
                v-if="!item.isBookable"
                small
                color="error"
                class="elevation-2"
                v-on="on"
              >
                <v-icon small left>mdi-cancel</v-icon>
                Nicht buchbar
              </v-chip>
            </template>
            <span>Nicht buchbar</span>
          </v-tooltip>
        </div>
      </MediaReferenceImage>

      <div v-else class="placeholder-container">
        <PlaceholderPattern variant="poly" :theme="isDark ? 'dark' : 'light'" />

        <div
          v-if="!item.isBookable || !item.isPublic"
          class="status-badges pa-3"
        >
          <v-tooltip bottom>
            <template v-slot:activator="{ on }">
              <v-chip
                v-if="!item.isPublic"
                small
                color="warning"
                class="mr-2 elevation-2"
                v-on="on"
              >
                <v-icon small left>mdi-eye-off</v-icon>
                Nicht gelistet
              </v-chip>
            </template>
            <span>Nicht öffentlich sichtbar</span>
          </v-tooltip>

          <v-tooltip bottom>
            <template v-slot:activator="{ on }">
              <v-chip
                v-if="!item.isBookable"
                small
                color="error"
                class="elevation-2"
                v-on="on"
              >
                <v-icon small left>mdi-cancel</v-icon>
                Nicht buchbar
              </v-chip>
            </template>
            <span>Nicht buchbar</span>
          </v-tooltip>
        </div>
      </div>

      <!-- The sort priority where it leaves the default 50
           (ECCdigital/tickets#1514). -->
      <v-chip
        v-if="sortPriorityBadge"
        small
        dark
        :color="
          sortPriorityBadge.direction === 'up' ? 'primary' : 'grey darken-1'
        "
        class="sort-priority-badge elevation-2"
        :title="sortPriorityLabel"
        :aria-label="sortPriorityLabel"
        data-test="sort-priority-badge"
      >
        <v-icon x-small left>
          {{
            sortPriorityBadge.direction === "up"
              ? "mdi-arrow-up-bold"
              : "mdi-arrow-down-bold"
          }}
        </v-icon>
        {{ sortPriorityBadge.value }}
      </v-chip>
    </div>

    <div class="bookable-card-title pa-4 text-center">
      <h3
        class="font-weight-bold mb-1 title-dynamic"
        :class="titleSizeClass"
        :title="item.title"
      >
        {{ item.title }}
      </h3>
      <p
        v-if="item.type === 'ticket'"
        class="text-caption bookable-card__caption mb-0 event-name-clamp"
        :title="item._populated?.event?.information?.name"
      >
        <v-icon x-small class="mr-1">mdi-calendar-star</v-icon>
        {{ item._populated?.event?.information?.name || "Unbekannt" }}
      </p>
      <ReviewStatusChip
        class="mt-1"
        :review="item.review"
        :supervision-level="supervisionLevel"
      />
    </div>

    <v-divider></v-divider>

    <v-card-text class="flex-grow-1 pa-4">
      <div v-if="item.description" class="mb-3 text-body-2">
        <p
          class="bookable-card__muted mb-0"
          v-html="shortenText(item.description)"
        ></p>
      </div>

      <!-- What the external provider charges, in place of the bookable's own
           price tiers. -->
      <div v-if="handlesExternalPricing" class="mb-3">
        <div class="d-flex align-center mb-2">
          <v-icon small class="bookable-card__muted mr-2">
            mdi-cash-multiple
          </v-icon>
          <span class="text-body-2 font-weight-bold bookable-card__muted">
            {{ $t("bookable.externalPrice.title") }}
          </span>
          <v-chip x-small class="ml-2 bookable-card__extern" outlined label>
            extern
          </v-chip>
        </div>

        <div v-if="isLoadingPrices" class="ml-7">
          <v-progress-linear indeterminate color="primary" class="my-2" />
        </div>

        <div v-else-if="hasExternalPriceData" class="ml-7">
          <div
            v-for="row in externalPriceTiers"
            :key="row.unit"
            class="d-flex align-center justify-space-between text-body-2 mb-1 external-price-row"
          >
            <div class="d-flex align-center">
              <v-icon x-small color="primary" class="mr-2">
                {{ row.icon }}
              </v-icon>
              <span class="bookable-card__muted">
                {{ $t(row.labelKey) }}
              </span>
            </div>
            <span class="font-weight-bold bookable-card__price">
              {{ formatCurrency(row.priceEur) }}
            </span>
          </div>

          <template v-if="externalServiceFee !== null">
            <v-divider class="my-2" />

            <div
              class="d-flex align-center justify-space-between text-body-2 external-price-fee"
            >
              <div class="d-flex align-center">
                <v-icon x-small color="primary" class="mr-2">
                  mdi-cash-plus
                </v-icon>
                <span class="bookable-card__muted">
                  {{ $t("bookable.externalPrice.serviceFee") }}
                </span>
              </div>
              <span class="font-weight-bold bookable-card__price">
                {{ formatCurrency(externalServiceFee) }}
              </span>
            </div>
          </template>
        </div>

        <div v-else class="ml-7 text-caption bookable-card__caption">
          Preise nicht verfügbar
        </div>
      </div>

      <!-- Normal Prices -->
      <div v-else-if="hasPriceCategories" class="mb-3">
        <div class="d-flex align-center mb-2">
          <v-icon small class="bookable-card__muted mr-2"> mdi-cash </v-icon>
          <span class="text-body-2 font-weight-bold bookable-card__muted">
            Preise
          </span>
        </div>
        <div
          v-for="(priceCategory, index) in item.priceCategories"
          :key="index"
          class="ml-7 mb-1"
        >
          <div class="d-flex align-center justify-space-between text-body-2">
            <div class="d-flex align-center">
              <span class="font-weight-bold bookable-card__price mr-2">
                {{ priceCategory.priceEur | currency("EUR", "de-DE") }}
              </span>
              <v-chip
                v-if="priceCategory.fixedPrice"
                x-small
                color="secondary"
                text-color="black"
              >
                Pauschal
              </v-chip>
            </div>
            <span
              v-if="priceCategory.interval.end || priceCategory.interval.start"
              class="bookable-card__muted"
            >
              {{
                getPrice(
                  priceCategory.interval.start,
                  priceCategory.interval.end,
                  item.priceType
                )
              }}
            </span>
          </div>
        </div>
      </div>

      <!-- Free -->
      <div v-else class="d-flex align-center mb-3 text-body-2">
        <v-icon small color="success" class="mr-2">mdi-cash-check</v-icon>
        <span class="success--text font-weight-bold">Kostenfrei</span>
      </div>

      <div v-if="item.flags && item.flags.length > 0">
        <div class="ml-3">
          <div
            v-for="(flag, index) in item.flags.slice(0, 3)"
            :key="index"
            class="d-flex align-center mb-1 text-body-2"
          >
            <v-icon x-small color="success" class="mr-2">mdi-check</v-icon>
            <span class="bookable-card__muted">{{ flag }}</span>
          </div>
          <span
            v-if="item.flags.length > 3"
            class="text-caption bookable-card__caption ml-5"
          >
            +{{ item.flags.length - 3 }} weitere
          </span>
        </div>
      </div>
    </v-card-text>

    <v-dialog
      v-model="showDeleteDialog"
      persistent
      scrollable
      max-width="500px"
      @click:outside.stop
    >
      <v-card>
        <v-card-title class="d-flex align-center py-4 px-6">
          <v-icon left color="error">mdi-alert</v-icon>
          <span class="text-h5">Buchungsobjekt löschen</span>
          <v-spacer />
          <v-btn icon @click.stop="showDeleteDialog = false">
            <v-icon>mdi-close</v-icon>
          </v-btn>
        </v-card-title>
        <v-divider />
        <v-card-text class="pa-6">
          Sind Sie sicher, dass Sie das Buchungsobjekt
          <strong>{{ item.title }}</strong> löschen wollen?
          <p class="text-body-2 bookable-card__muted mt-3 mb-0">
            Diese Aktion kann nicht rückgängig gemacht werden.
          </p>
        </v-card-text>
        <v-divider />
        <v-card-actions class="justify-end px-6 py-4">
          <v-btn outlined @click.stop="showDeleteDialog = false">
            Abbrechen
          </v-btn>
          <v-btn color="error" @click.stop="confirmDelete">
            <v-icon left small>mdi-delete</v-icon>
            Löschen
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-card>
</template>

<script>
import { mapActions, mapGetters } from "vuex";
import BookablePermissionService from "@/services/permissions/BookablePermissionService";
import ApiBookablesService from "@/services/api/ApiBookablesService";
import ToastService from "@/services/ToastService";
import PlaceholderPattern from "@/components/commons/PlaceholderPattern.vue";
import MediaReferenceImage from "@/components/Media/MediaReferenceImage.vue";
import externalPrices from "@/mixins/externalPrices";
import { handlesCapability } from "@/utils/bookableExternalProviders";
import ReviewStatusChip from "@/components/Supervision/ReviewStatusChip.vue";
import { sortPriorityBadge } from "@/utils/bookableSortPriority";

export default {
  components: { MediaReferenceImage, PlaceholderPattern, ReviewStatusChip },
  mixins: [externalPrices],
  props: {
    editRoute: String,
    fromRoute: String,
    item: {
      type: Object,
      required: true,
    },
  },
  data() {
    return {
      isDuplicateAllowed: true,
      showDeleteDialog: false,
    };
  },
  computed: {
    ...mapGetters({
      tenantId: "tenants/currentTenantId",
      instance: "instance/instance",
      supervisionLevel: "tenants/currentSupervisionLevel",
    }),
    isDark() {
      return this.$vuetify?.theme?.dark || false;
    },
    /**
     * The cover image: the first entry of the image list, determined by
     * position (§4.8). A bookable the media import has not touched yet falls
     * back to its legacy `imgUrl`.
     */
    coverImage() {
      return this.item.images?.[0] || this.item.imgUrl || null;
    },
    duplicateDisabled() {
      return (
        !this.BookablePermissionService.allowCreate() ||
        !this.isDuplicateAllowed
      );
    },
    BookablePermissionService() {
      return BookablePermissionService;
    },
    // The card shows the provider's prices exactly where the backend prices
    // with them instead of the bookable's own: when an active provider
    // handles the pricing.
    handlesExternalPricing() {
      return handlesCapability(this.item, "pricing");
    },
    hasPriceCategories() {
      return (
        this.item.priceCategories &&
        this.item.priceCategories.some((pC) => pC.priceEur > 0)
      );
    },
    sortPriorityBadge() {
      return sortPriorityBadge(this.item.sortPriority);
    },
    sortPriorityLabel() {
      const { direction, value } = this.sortPriorityBadge;
      return this.$t(`bookable.list.sort-priority-${direction}`, { value });
    },
    titleSizeClass() {
      const len = this.item.title?.length || 0;
      if (len <= 25) return "text-h6";
      if (len <= 50) return "text-subtitle-1";
      return "text-body-2";
    },
  },
  watch: {
    handlesExternalPricing: {
      immediate: true,
      handler(active) {
        if (active) {
          this.fetchExternalPrices();
        } else {
          this.externalPrices = null;
        }
      },
    },
  },
  methods: {
    ...mapActions({
      addToast: "toasts/add",
    }),
    navigateToEdit() {
      if (
        this.editRoute &&
        this.BookablePermissionService.allowUpdate(this.item)
      ) {
        this.$router.push({
          name: this.editRoute,
          query: { id: this.item.id, fromRoute: this.fromRoute },
        });
      }
    },
    getPrice(start, end, priceType) {
      const suffix = this.intervalSuffix(priceType);
      let interval = "";
      if (!start) {
        interval = `bis ${end}`;
      }
      if (!end) {
        interval = `ab ${start}`;
      }
      if (start && end) {
        interval = `${start} - ${end}`;
      }
      return `${interval} ${suffix}`;
    },
    intervalSuffix(type) {
      if (type === "per-hour") return "Std.";
      if (type === "per-day") return "Tage";
      if (type === "per-square-meter") return "m²";
      return "Stück";
    },
    formatCurrency(value) {
      return parseFloat(value || 0).toFixed(2) + " €";
    },
    /**
     * What the provider charges for this bookable. The prices route answers
     * the very categories the checkout prices with, so the card and the cart
     * cannot disagree; a bookable the route does not answer for simply shows
     * no prices.
     */
    async fetchExternalPrices() {
      if (this.externalPricesUnavailableKey(this.item)) {
        this.externalPrices = null;
        return;
      }

      await this.loadExternalPrices(this.item);
    },
    emitDeleteAction() {
      this.showDeleteDialog = true;
    },
    confirmDelete() {
      this.showDeleteDialog = false;
      this.$emit("delete");
    },
    emitDuplicateAction() {
      this.$emit("duplicate");
    },
    gotoCheckout() {
      const checkoutConfig = this.instance?.checkout || {};

      if (checkoutConfig.useLegacyCheckout) {
        const routeData = this.$router.resolve({
          name: "checkout",
          query: { id: this.item.id, tenant: this.tenantId, amount: 1 },
        });
        window.open(routeData.href, "_blank");
        return;
      }

      if (checkoutConfig.checkoutUrl) {
        const baseUrl = checkoutConfig.checkoutUrl.replace(/\/+$/, "");
        const url = `${baseUrl}/checkout/${this.item.id}/?tenantId=${this.tenantId}`;
        window.open(url, "_blank");
      }
    },
    async copyBookableId() {
      try {
        await navigator.clipboard.writeText(this.item.id);
        this.addToast(
          ToastService.createToast("bookable.copyId.success", "success")
        );
      } catch (error) {
        console.error("Failed to copy bookable id:", error);
        this.addToast(
          ToastService.createToast(
            "bookable.copyId.errors.something-wrong",
            "error"
          )
        );
      }
    },
    shortenText(text) {
      return text.substring(0, 120) + (text.length > 120 ? " ..." : "");
    },
    async setAllowDuplicate() {
      const bookableCountCheck =
        await ApiBookablesService.publicBookableCountCheck();
      this.isDuplicateAllowed = bookableCountCheck || !this.item.isPublic;
    },
  },
  mounted() {
    this.setAllowDuplicate();
  },
};
</script>

<style scoped lang="scss">
// Labels, values and icons in muted text, small notes as captions. Vuetify's
// fixed greys stayed dark under .theme--dark (ECCdigital/tickets#307).
.bookable-card__muted,
.v-icon.bookable-card__muted {
  color: var(--scb-text-muted);
}

.bookable-card__caption {
  color: var(--scb-text-caption);
}

// The theme colour, lightened under .theme--dark (ECCdigital/tickets#307).
.bookable-card__price {
  color: var(--scb-text-link);
}

// Specificity above Vuetify's `.theme--dark.v-chip` colour.
.v-chip.bookable-card__extern {
  color: var(--scb-text-link);
}

.placeholder-container {
  position: relative;
  width: 100%;
  height: 200px;
  overflow: hidden;
}

.bookable-card {
  max-width: 400px;
  position: relative;
}

.bookable-card--unavailable {
  opacity: 0.85;
}

.bookable-card-header {
  background: linear-gradient(
    135deg,
    rgba(0, 0, 0, 0.02) 0%,
    rgba(0, 0, 0, 0.01) 100%
  );
}

.bookable-card-title {
  min-height: 80px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: linear-gradient(
    135deg,
    rgba(0, 0, 0, 0.02) 0%,
    rgba(0, 0, 0, 0.01) 100%
  );
}

.theme--dark .bookable-card-header,
.theme--dark .bookable-card-title {
  background: linear-gradient(
    135deg,
    rgba(255, 255, 255, 0.05) 0%,
    rgba(255, 255, 255, 0.02) 100%
  );
}

.bookable-image {
  transition: transform var(--scb-motion-lift);
}

@media (hover: hover) and (prefers-reduced-motion: no-preference) {
  .bookable-card:hover .bookable-image {
    transform: scale(1.02);
  }
}

.status-badges {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  display: flex;
  justify-content: flex-start;
  align-items: flex-start;
  background: linear-gradient(
    to bottom,
    rgba(0, 0, 0, 0.4) 0%,
    transparent 100%
  );
}

.position-relative {
  position: relative;
}

.sort-priority-badge {
  position: absolute;
  bottom: var(--scb-space-3);
  left: var(--scb-space-3);
  z-index: 1;
}

.flex-grow-1 {
  max-height: 300px;
  overflow-y: auto;

  &::-webkit-scrollbar {
    width: 6px;
  }

  &::-webkit-scrollbar-track {
    background: rgba(0, 0, 0, 0.05);
    border-radius: 3px;
  }

  &::-webkit-scrollbar-thumb {
    background: rgba(0, 0, 0, 0.2);
    border-radius: 3px;

    &:hover {
      background: rgba(0, 0, 0, 0.3);
    }
  }
}

.theme--dark .flex-grow-1 {
  &::-webkit-scrollbar-track {
    background: rgba(255, 255, 255, 0.05);
  }

  &::-webkit-scrollbar-thumb {
    background: rgba(255, 255, 255, 0.2);

    &:hover {
      background: rgba(255, 255, 255, 0.3);
    }
  }
}

.menu-container {
  position: absolute;
  top: 8px;
  right: 8px;
  z-index: 2;
}

.menu-button {
  background-color: rgba(255, 255, 255, 0.85) !important;
  backdrop-filter: blur(4px);
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.2);
  transition: background-color 0.2s ease;

  &:hover {
    background-color: rgba(255, 255, 255, 1) !important;
  }

  .v-icon {
    color: rgba(0, 0, 0, 0.75);
  }
}

.theme--dark .menu-button {
  background-color: rgba(40, 40, 40, 0.85) !important;

  &:hover {
    background-color: rgba(60, 60, 60, 1) !important;
  }

  .v-icon {
    color: rgba(255, 255, 255, 0.9);
  }
}

.title-dynamic {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  word-break: break-word;
  transition: font-size 0.2s ease;
  width: 100%;
}

.event-name-clamp {
  display: -webkit-box;
  -webkit-line-clamp: 1;
  -webkit-box-orient: vertical;
  overflow: hidden;
  text-overflow: ellipsis;
  width: 100%;
  word-break: break-all;
}
</style>
