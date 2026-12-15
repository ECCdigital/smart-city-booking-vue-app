<template>
  <v-card class="d-flex flex-column media-detail" :flat="mode !== 'panel'">
    <MediaImage
      v-if="mode === 'panel'"
      :media="media"
      :scope="scope"
      size="md"
      height="220"
      :key="media.id"
    />

    <!-- The large view on a phone: the image, what it is, and the two
         actions beneath it. -->
    <template v-if="mode === 'preview'">
      <div class="media-detail__stage">
        <MediaImage
          :media="media"
          :scope="scope"
          size="md"
          lazy-size="sm"
          height="100%"
          contain
          icon-size="96"
          :key="media.id"
        />
      </div>
      <v-card-text class="pb-2">
        <div class="text-subtitle-1 text-break font-weight-medium">
          {{ displayTitle }}
        </div>
        <div class="text--secondary">
          {{ formatBytes(media.size) }} · {{ formatDate(media.createdAt) }} ·
          {{ media.visibility === "public" ? "öffentlich" : "intern" }}
        </div>
      </v-card-text>
      <div class="media-detail__actions">
        <v-btn x-large depressed color="primary" @click="$emit('edit')">
          <v-icon left>mdi-pencil-outline</v-icon>
          {{ allowUpdate ? "Bearbeiten" : "Details" }}
        </v-btn>
        <v-btn
          x-large
          outlined
          color="error"
          :disabled="!allowDelete"
          @click="confirmDialog = true"
        >
          <v-icon left>mdi-delete-outline</v-icon>
          Löschen
        </v-btn>
      </div>
    </template>

    <v-card-text v-else>
      <div class="text-h6 text-break mb-2">{{ displayTitle }}</div>
      <div class="d-flex flex-wrap mb-3" style="gap: 6px">
        <v-chip
          small
          :color="media.visibility === 'public' ? 'success' : 'warning'"
          outlined
        >
          <v-icon left small>
            {{
              media.visibility === "public" ? "mdi-earth" : "mdi-lock-outline"
            }}
          </v-icon>
          {{ media.visibility === "public" ? "öffentlich" : "intern" }}
        </v-chip>
        <v-chip small outlined>{{ media.mimeType }}</v-chip>
        <v-chip v-for="tag in media.tags" :key="tag" small>
          <v-icon left small>mdi-tag-outline</v-icon>
          {{ tag }}
        </v-chip>
      </div>

      <div class="media-detail__facts mb-4">
        <div class="d-flex justify-space-between">
          <span class="text--secondary">Dateiname</span>
          <span class="text-break text-right">{{
            media.originalFileName
          }}</span>
        </div>
        <div class="d-flex justify-space-between">
          <span class="text--secondary">Größe</span>
          <span>{{ formatBytes(media.size) }}</span>
        </div>
        <div class="d-flex justify-space-between">
          <span class="text--secondary">Hochgeladen</span>
          <span>{{ formatDate(media.createdAt) }}</span>
        </div>
        <div v-if="media.uploadedBy" class="d-flex justify-space-between">
          <span class="text--secondary">Von</span>
          <span class="text-break text-right">{{ media.uploadedBy }}</span>
        </div>
      </div>

      <template v-if="media.variants && media.variants.length > 0">
        <div class="media-detail__section">Größenvarianten</div>
        <div class="media-variants mb-4">
          <div
            v-for="variant in media.variants"
            :key="variant.name"
            class="media-variants__row"
          >
            <span class="media-variants__preset">{{ variant.name }}</span>
            <span class="media-variants__spec">
              {{ variant.width }} × {{ variant.height }} px ·
              {{ variant.format }}
            </span>
            <span class="media-variants__size">{{
              formatBytes(variant.size)
            }}</span>
            <v-tooltip bottom>
              <template v-slot:activator="{ on, attrs }">
                <button
                  type="button"
                  class="media-variants__copy"
                  :aria-label="`URL der Variante ${variant.name} kopieren`"
                  v-bind="attrs"
                  v-on="on"
                  @click="copyUrl(variant.name)"
                >
                  <v-icon>mdi-link-variant</v-icon>
                </button>
              </template>
              <span>URL kopieren</span>
            </v-tooltip>
          </div>
        </div>
      </template>

      <div class="media-detail__section">Metadaten</div>
      <v-text-field
        v-model="form.title"
        label="Titel"
        dense
        outlined
        hide-details="auto"
        class="mb-3"
        :disabled="!allowUpdate"
      />
      <v-text-field
        v-model="form.altText"
        label="Alt-Text"
        dense
        outlined
        hide-details="auto"
        class="mb-3"
        :disabled="!allowUpdate"
      />
      <v-combobox
        v-model="form.tags"
        label="Tags"
        multiple
        small-chips
        deletable-chips
        dense
        outlined
        hide-details="auto"
        class="mb-3"
        :disabled="!allowUpdate"
      />
      <v-select
        v-model="form.visibility"
        :items="visibilityItems"
        label="Sichtbarkeit"
        dense
        outlined
        hide-details="auto"
        :aria-describedby="visibilityHintId"
        :disabled="!allowUpdate"
      />
      <dl
        :id="visibilityHintId"
        class="media-detail__visibility-hint mt-1 mb-3"
        data-test="visibility-hint"
      >
        <div v-for="option in visibilities" :key="option.value">
          <dt>{{ `${$t(option.label)}: ` }}</dt>
          <dd>{{ $t(option.hint) }}</dd>
        </div>
      </dl>
      <v-btn
        color="primary"
        small
        depressed
        :loading="saving"
        :disabled="!allowUpdate || !isDirty"
        @click="saveMetadata"
      >
        <v-icon left small>mdi-content-save-outline</v-icon>
        Speichern
      </v-btn>

      <div class="media-detail__section mt-4">Verwendung</div>
      <v-sheet outlined rounded class="pa-3">
        <div v-if="usageLoading" class="text--secondary">
          <v-progress-circular indeterminate size="16" width="2" class="mr-2" />
          Verwendung wird geprüft …
        </div>
        <div v-else-if="usageError" class="error--text d-flex align-center">
          <v-icon color="error" small class="mr-2"
            >mdi-alert-circle-outline</v-icon
          >
          Verwendung konnte nicht geladen werden.
        </div>
        <div
          v-else-if="usage.length === 0"
          class="success--text d-flex align-center"
        >
          <v-icon color="success" small class="mr-2"
            >mdi-check-circle-outline</v-icon
          >
          Wird nirgends verwendet.
        </div>
        <MediaUsageList v-else :entries="usage" />
      </v-sheet>

      <div class="d-flex mt-4">
        <v-btn small text @click="copyUrl()">
          <v-icon left small>mdi-link-variant</v-icon>
          URL kopieren
        </v-btn>
        <v-spacer />
        <v-btn
          small
          text
          color="error"
          :disabled="!allowDelete"
          @click="confirmDialog = true"
        >
          <v-icon left small>mdi-delete-outline</v-icon>
          Löschen
        </v-btn>
      </div>
    </v-card-text>

    <!-- Confirm deletion of an unused medium -->
    <v-dialog
      v-model="confirmDialog"
      max-width="480"
      scrollable
      content-class="media-dialog"
    >
      <v-card>
        <v-card-title class="d-flex align-center py-4 px-6">
          <v-icon left color="error">mdi-alert</v-icon>
          <span class="text-h5">Endgültig löschen?</span>
          <v-spacer />
          <v-btn icon @click="confirmDialog = false">
            <v-icon>mdi-close</v-icon>
          </v-btn>
        </v-card-title>
        <v-divider />
        <v-card-text class="pa-6">
          „{{ displayTitle }}" wird <strong>endgültig</strong> gelöscht — es
          gibt keinen Papierkorb.
        </v-card-text>
        <v-divider />
        <v-card-actions class="justify-end px-6 py-4">
          <v-btn outlined @click="confirmDialog = false">Abbrechen</v-btn>
          <v-btn
            color="error"
            depressed
            :loading="deleting"
            @click="deleteMedia"
          >
            <v-icon left small>mdi-delete</v-icon>
            Endgültig löschen
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Blocked by the usage proof (409): a delete, or a downgrade to intern -->
    <v-dialog
      v-model="blockedDialog"
      max-width="520"
      scrollable
      content-class="media-dialog"
    >
      <v-card>
        <v-card-title class="d-flex align-center py-4 px-6">
          <v-icon left color="warning">mdi-alert-outline</v-icon>
          <span class="text-h5">{{ blockedCopy.title }}</span>
          <v-spacer />
          <v-btn icon @click="blockedDialog = false">
            <v-icon>mdi-close</v-icon>
          </v-btn>
        </v-card-title>
        <v-divider />
        <v-card-text class="pa-6">
          <p>
            „{{ displayTitle }}" wird noch verwendet und
            {{ blockedCopy.reason }}. Entfernen Sie zuerst diese Verwendungen:
          </p>
          <v-sheet outlined rounded class="pa-3">
            <MediaUsageList :entries="blockingUsage" />
          </v-sheet>
        </v-card-text>
        <v-divider />
        <v-card-actions class="justify-end px-6 py-4">
          <v-btn outlined @click="blockedDialog = false">Schließen</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-card>
</template>

<script>
import { mapActions } from "vuex";
import ApiMediaService, { MEDIA_SCOPE } from "@/services/api/ApiMediaService";
import ApiBookablesService from "@/services/api/ApiBookablesService";
import MediaPermissionService from "@/services/permissions/MediaPermissionService";
import TenantPermissionService from "@/services/permissions/TenantPermissionService";
import MediaImage from "@/components/Media/MediaImage.vue";
import MediaUsageList from "@/components/Media/MediaUsageList.vue";
import FormatService from "@/services/FormatService";
import ToastService from "@/services/ToastService";
import { mediaVisibilities } from "@/utils/mediaVisibility";
import { tenantTabRoute } from "@/utils/tenantOnboarding";

const BOOKABLE_EDIT_ROUTES = {
  room: "room-edit",
  resource: "resource-edit",
  ticket: "ticket-edit",
  "event-location": "location-edit",
};

// A `hero` entry is an image Block of the instance catalog's Hero Layout or the
// Background image; both are edited on the Portal tab of the instance editor.
const PORTAL_TAB_ROUTE = { name: "instances", query: { tab: "portal" } };

// What the 409 refused, in the dialog's own words. The neutral `update` wording
// carries a save that the usage proof stopped for some other reason than the
// downgrade to intern.
const USAGE_BLOCK_COPY = {
  delete: {
    title: "Löschen nicht möglich",
    reason: "kann deshalb nicht gelöscht werden",
  },
  visibility: {
    title: "Sichtbarkeit nicht änderbar",
    reason: "kann deshalb nicht auf intern gestellt werden",
  },
  update: {
    title: "Änderung nicht möglich",
    reason: "die Änderung wurde deshalb abgelehnt",
  },
};

export default {
  name: "MediaDetailPanel",
  components: { MediaImage, MediaUsageList },
  props: {
    media: { type: Object, required: true },
    scope: { type: String, required: true },
    // `panel` is the column beside the list; a phone shows the medium in two
    // steps instead: `preview` (image, Bearbeiten, Löschen, which raises
    // `edit`) and `edit` (the panel without the image it just showed).
    mode: {
      type: String,
      default: "panel",
      validator: (value) => ["panel", "preview", "edit"].includes(value),
    },
  },
  data() {
    return {
      form: {
        title: "",
        altText: "",
        tags: [],
        visibility: "public",
      },
      usage: [],
      usageLoading: false,
      usageError: false,
      saving: false,
      deleting: false,
      confirmDialog: false,
      blockedDialog: false,
      blockedReason: "delete",
      blockingUsage: [],
    };
  },
  computed: {
    visibilities() {
      return mediaVisibilities(this.scope);
    },
    visibilityItems() {
      return this.visibilities.map(({ value, label, summary }) => ({
        value,
        text: `${this.$t(label)} — ${this.$t(summary)}`,
      }));
    },
    visibilityHintId() {
      return `media-visibility-hint-${this._uid}`;
    },
    displayTitle() {
      return this.media.title || this.media.originalFileName;
    },
    allowUpdate() {
      return MediaPermissionService.allowUpdate(this.media, this.scope);
    },
    allowDelete() {
      return MediaPermissionService.allowDelete(this.media, this.scope);
    },
    blockedCopy() {
      return USAGE_BLOCK_COPY[this.blockedReason] || USAGE_BLOCK_COPY.update;
    },
    isDirty() {
      return (
        this.form.title !== (this.media.title || "") ||
        this.form.altText !== (this.media.altText || "") ||
        this.form.visibility !== this.media.visibility ||
        JSON.stringify(this.form.tags) !== JSON.stringify(this.media.tags || [])
      );
    },
  },
  watch: {
    "media.id": {
      immediate: true,
      handler() {
        this.resetForm();
        this.fetchUsage();
      },
    },
  },
  methods: {
    ...mapActions({ addToast: "toasts/add" }),
    resetForm() {
      this.form = {
        title: this.media.title || "",
        altText: this.media.altText || "",
        tags: [...(this.media.tags || [])],
        visibility: this.media.visibility,
      };
    },
    formatBytes(bytes) {
      return FormatService.bytes(bytes);
    },
    formatDate(value) {
      return value ? FormatService.date(value, "medium") : "—";
    },
    async fetchUsage() {
      this.usageLoading = true;
      this.usageError = false;
      this.usage = [];
      const mediaId = this.media.id;
      try {
        const response = await ApiMediaService.getMediaUsage(
          this.scope,
          mediaId
        );
        if (this.media.id !== mediaId) {
          return;
        }
        this.usage = await this.resolveUsageRoutes(response.data);
      } catch (error) {
        console.error(error);
        if (this.media.id === mediaId) {
          this.usageError = true;
        }
      } finally {
        if (this.media.id === mediaId) {
          this.usageLoading = false;
        }
      }
    },
    // A usage entry only names type and id; a bookable's edit route depends on
    // its bookableType, which takes one extra lookup per entry.
    async resolveUsageRoutes(entries) {
      return Promise.all(
        entries.map(async (entry) => {
          const route = await this.routeForUsage(entry);
          return { ...entry, route };
        })
      );
    },
    async routeForUsage(entry) {
      if (this.scope === MEDIA_SCOPE.INSTANCE) {
        if (entry.type === "hero") return PORTAL_TAB_ROUTE;
        return entry.type === "instance" ? { name: "instances" } : null;
      }
      switch (entry.type) {
        case "hero":
          return MediaPermissionService.isInstanceOwner()
            ? PORTAL_TAB_ROUTE
            : null;
        case "event":
          return { name: "event-edit", query: { id: entry.id } };
        case "booking":
          return { name: "booking-edit", params: { bookingId: entry.id } };
        case "instance":
          return MediaPermissionService.isInstanceOwner()
            ? { name: "instances" }
            : null;
        // A `tenant` entry is one of the tenant's legal documents.
        case "tenant":
          return TenantPermissionService.allowUpdate()
            ? tenantTabRoute("legal")
            : null;
        case "bookable":
          try {
            const response = await ApiBookablesService.getBookable(entry.id);
            const routeName = BOOKABLE_EDIT_ROUTES[response.data?.type];
            return routeName
              ? { name: routeName, query: { id: entry.id } }
              : null;
          } catch {
            return null;
          }
        default:
          return null;
      }
    },
    // 409 carries the usage proof as its body, in the shape the usage endpoint
    // answers.
    isUsageConflict(error) {
      return (
        error.response?.status === 409 && Array.isArray(error.response.data)
      );
    },
    async adoptUsageConflict(reason, entries) {
      const resolved = await this.resolveUsageRoutes(entries);
      this.blockingUsage = resolved;
      // The proof is fresher than the list fetched when the medium was picked,
      // so the usage list adopts it beside the dialog. A refused „intern“ names
      // only the usages that keep the medium public, not all of them.
      if (reason === "visibility") {
        this.fetchUsage();
      } else {
        this.usage = resolved;
      }
      this.blockedReason = reason;
      this.blockedDialog = true;
    },
    async saveMetadata() {
      this.saving = true;
      try {
        const response = await ApiMediaService.updateMedia(
          this.scope,
          this.media.id,
          {
            title: this.form.title,
            altText: this.form.altText,
            tags: this.form.tags,
            visibility: this.form.visibility,
          }
        );
        this.$emit("updated", response.data);
        this.addToast(
          ToastService.createToast("media.updateSuccess", "success")
        );
      } catch (error) {
        // The backend refuses to hide a medium that is still referenced and
        // answers the usage proof a blocked delete gets. The form keeps the
        // refused value, so switching back is one click.
        if (this.isUsageConflict(error)) {
          const reason =
            this.form.visibility === "intern" ? "visibility" : "update";
          await this.adoptUsageConflict(reason, error.response.data);
        } else {
          console.error(error);
          this.addToast(ToastService.createToast("media.updateError", "error"));
        }
      } finally {
        this.saving = false;
      }
    },
    async deleteMedia() {
      this.deleting = true;
      try {
        await ApiMediaService.deleteMedia(this.scope, this.media.id);
        this.confirmDialog = false;
        this.$emit("deleted", this.media.id);
        this.addToast(
          ToastService.createToast("media.deleteSuccess", "success")
        );
      } catch (error) {
        this.confirmDialog = false;
        if (this.isUsageConflict(error)) {
          await this.adoptUsageConflict("delete", error.response.data);
        } else {
          console.error(error);
          this.addToast(ToastService.createToast("media.deleteError", "error"));
        }
      } finally {
        this.deleting = false;
      }
    },
    // Without a size this copies the original; a variant row passes its preset
    // name, which the URL carries as `?size=`.
    async copyUrl(size) {
      const url = ApiMediaService.getAbsoluteMediaUrl(this.media, size);
      try {
        await navigator.clipboard.writeText(url);
        // A non-public medium copies fine, but the link only answers to a
        // login — the toast says so instead of promising a public URL.
        const toastKey =
          this.media.visibility === "public"
            ? "media.copySuccess"
            : "media.copySuccessIntern";
        this.addToast(ToastService.createToast(toastKey, "success"));
      } catch (error) {
        console.error(error);
      }
    },
  },
};
</script>

<style scoped>
/* The panel spells out its own text colours, so both themes are named here as
   tokens — the same small-caps headings the filter column carries. */
.media-detail {
  --detail-section-color: rgba(0, 0, 0, 0.45);
  --variant-preset-color: rgba(0, 0, 0, 0.78);
  --variant-spec-color: rgba(0, 0, 0, 0.6);
  --variant-size-color: rgba(0, 0, 0, 0.87);
  --variant-rule-color: rgba(0, 0, 0, 0.06);
  --variant-copy-color: rgba(0, 0, 0, 0.54);
}

.theme--dark.media-detail {
  --detail-section-color: rgba(255, 255, 255, 0.55);
  --variant-preset-color: rgba(255, 255, 255, 0.87);
  --variant-spec-color: rgba(255, 255, 255, 0.7);
  --variant-size-color: rgba(255, 255, 255, 0.87);
  --variant-rule-color: rgba(255, 255, 255, 0.12);
  --variant-copy-color: rgba(255, 255, 255, 0.7);
}

.media-detail__stage {
  height: 42vh;
  margin: var(--scb-space-4) var(--scb-space-4) 0;
  border-radius: var(--scb-radius-surface);
  overflow: hidden;
  background: var(--scb-surface-tint);
}

.media-detail__actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--scb-space-3);
  padding: var(--scb-space-2) var(--scb-space-4)
    calc(var(--scb-space-4) + env(safe-area-inset-bottom));
}

.media-detail__facts {
  font-size: 13px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.media-detail__visibility-hint {
  font-size: var(--scb-font-size-xs);
  color: var(--scb-text-muted);
}

.media-detail__visibility-hint dt,
.media-detail__visibility-hint dd {
  display: inline;
}

.media-detail__visibility-hint dt {
  font-weight: var(--scb-font-weight-medium);
}

.media-detail__section {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--detail-section-color);
  margin-bottom: 6px;
}

/* A borderless list instead of a table: no header row, the presets separated
   by a hairline rather than by table rules. */
.media-variants {
  display: flex;
  flex-direction: column;
}

.media-variants__row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 38px;
  border-bottom: 1px solid var(--variant-rule-color);
}

.media-variants__row:last-child {
  border-bottom: 0;
}

/* 48px holds the presets the backend generates; a longer name takes the room
   it needs rather than spilling, since the preset is what the copied URL is
   keyed to and must stay readable. */
.media-variants__preset {
  flex: none;
  min-width: 48px;
  font-size: 13px;
  font-weight: 600;
  color: var(--variant-preset-color);
}

/* The measurements give way first — the preset, the file size and the copy
   action all keep their width. */
.media-variants__spec {
  flex-grow: 1;
  min-width: 0;
  font-size: 13px;
  color: var(--variant-spec-color);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.media-variants__size {
  flex: none;
  font-size: 13px;
  color: var(--variant-size-color);
}

.media-variants__copy {
  position: relative;
  /* Keeps the hover tint above the button's own background but below the
     icon. */
  isolation: isolate;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: none;
  color: var(--variant-copy-color);
  cursor: pointer;
}

.media-variants__copy .v-icon {
  font-size: 16px;
  color: inherit;
}

.media-variants__copy:hover,
.media-variants__copy:focus-visible {
  color: var(--v-primary-base);
}

.media-variants__copy:focus-visible {
  outline: 2px solid var(--v-primary-base);
  outline-offset: -2px;
}

/* The tint follows the theme's primary rather than a fixed blue: currentColor
   is primary on hover, so a 10% overlay needs no second colour. */
.media-variants__copy:hover::before {
  content: "";
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: -1;
  border-radius: inherit;
  background: currentColor;
  opacity: 0.1;
}
</style>
