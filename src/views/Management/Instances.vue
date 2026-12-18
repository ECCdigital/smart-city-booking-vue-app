<template>
  <AdminLayout>
    <div class="page-content" ref="contentCol">
      <v-form ref="rootForm" v-model="validRoot">
        <v-progress-linear :active="isLoading" indeterminate color="primary" />

        <div class="d-flex align-center mb-2">
          <v-spacer />
          <v-chip
            :style="{ visibility: hasUnsavedChanges ? 'visible' : 'hidden' }"
            color="warning"
            text-color="black"
            small
            class="mr-2"
            label
          >
            Ungespeicherte Änderungen
          </v-chip>
        </div>

        <v-row>
          <v-col class="col-12 col-md-auto">
            <v-tabs
              v-model="activeTab"
              color="primary"
              show-arrows
              :vertical="$vuetify.breakpoint.mdAndUp"
            >
              <v-tab
                v-for="t in tabs"
                :key="t.key"
                class="d-flex justify-start"
                style="text-transform: none"
              >
                <v-icon left small>{{ t.icon }}</v-icon>
                {{ t.label }}
              </v-tab>
            </v-tabs>
          </v-col>

          <v-col class="col-12 col-md-9">
            <keep-alive>
              <component
                v-if="instance"
                :is="currentComponent"
                ref="activeChild"
                :instance="instance"
                :tenants="tenants"
                :catalog="catalog"
                :available-users="availableUserIds"
                :available-roles="availableRoles"
                :has-unsaved-changes="hasUnsavedChanges"
                @update:instance="onUpdateInstance"
                @update:catalog="onUpdateCatalog"
                @refetch="fetchInstance"
              />
            </keep-alive>
          </v-col>
        </v-row>
      </v-form>

      <SaveBar
        :anchor-el="
          $refs.contentCol && ($refs.contentCol.$el || $refs.contentCol)
        "
        @submit="submitChanges"
        @cancel="onRestoreChanges"
        show-restore
        :active="saveCalledFor"
        :in-progress="inProgress"
      />

      <UnsavedChangesDialog
        v-model="leaveDialogOpen"
        @stay="resolveLeaveConfirm(false)"
        @discard="resolveLeaveConfirm(true)"
      />
    </div>
  </AdminLayout>
</template>

<script>
import AdminLayout from "@/layouts/Admin.vue";
import ApiInstanceService from "@/services/api/ApiInstanceService";
import ApiRolesService from "@/services/api/ApiRolesService";
import ApiUsersService from "@/services/api/ApiUsersService";
import { mapActions, mapGetters } from "vuex";
import SaveBar from "@/components/commons/SaveBar.vue";
import UnsavedChangesDialog from "@/components/commons/UnsavedChangesDialog.vue";
import unsavedChangesGuard from "@/mixins/unsavedChangesGuard";
import InstanceEditGeneral from "@/components/Instance/Edit/InstanceEditGeneral.vue";
import InstanceEditLegal from "@/components/Instance/Edit/InstanceEditLegal.vue";
import InstanceEditMail from "@/components/Instance/Edit/InstanceEditMail.vue";
import InstanceEditOwners from "@/components/Instance/Edit/InstanceEditOwners.vue";
import InstanceEditCatalog from "@/components/Instance/Edit/InstanceEditCatalog.vue";
import ApiCatalogService from "@/services/api/ApiCatalogService";
import InstanceEditTenants from "@/components/Instance/Edit/InstanceEditTenants.vue";
import ApiTenantService from "@/services/api/ApiTenantService";
import InstanceEditBookables from "@/components/Instance/Edit/InstanceEditBookables.vue";
import InstanceEditSingleSignOn from "@/components/Instance/Edit/InstanceEditSingleSignOn.vue";
import InstanceEditCards from "@/components/Instance/Edit/InstanceEditCards.vue";
import InstanceEditCheckout from "@/components/Instance/Edit/InstanceEditCheckout.vue";
import { brandingForSave, defaultBranding } from "@/utils/instanceBranding";
import { catalogForSave } from "@/utils/instanceCatalog";
import { legalDocumentsForSave } from "@/utils/instanceLegalDocuments";
import i18n from "@/language/index";
import {
  getApiErrorMessage,
  isMissingSecretOf,
} from "@/services/api/apiErrorMessage";
import refusedSecrets from "@/mixins/refusedSecrets";
import {
  handOnStoredSecrets,
  secretsSavedState,
  startSavingSecrets,
  STORED_SECRET,
} from "@/utilities/stored-secret";

export default {
  name: "Instances",
  components: {
    AdminLayout,
    SaveBar,
    UnsavedChangesDialog,
    InstanceEditGeneral,
    InstanceEditLegal,
    InstanceEditMail,
    InstanceEditOwners,
    InstanceEditSingleSignOn,
    InstanceEditCards,
    InstanceEditCatalog,
    InstanceEditTenants,
    InstanceEditBookables,
    InstanceEditCheckout,
  },
  mixins: [unsavedChangesGuard, refusedSecrets],
  provide() {
    return { secretsSaved: this.secretsSaved };
  },
  data() {
    return {
      instance: null,
      isLoading: false,
      inProgress: false,
      secretsSaved: secretsSavedState(),
      validRoot: true,
      originalSnapshot: null,
      selectedOwner: null,
      availableUserIds: null,
      showKeycloakClientSecret: false,
      availableRoles: [],
      activeTab: 0,
      tabs: [
        {
          key: "general",
          label: "Allgemein",
          icon: "mdi-home",
          comp: "InstanceEditGeneral",
        },
        {
          key: "legal",
          label: "Rechtliches",
          icon: "mdi-scale-balance",
          comp: "InstanceEditLegal",
        },
        {
          key: "mail",
          label: "E-Mail",
          icon: "mdi-email",
          comp: "InstanceEditMail",
        },
        {
          key: "owners",
          label: "Admin",
          icon: "mdi-shield-crown",
          comp: "InstanceEditOwners",
        },
        {
          key: "sso",
          label: i18n.t("instance.edit.sso.title"),
          icon: "mdi-shield-lock",
          comp: "InstanceEditSingleSignOn",
        },
        {
          key: "cards",
          label: i18n.t("instance.edit.cards.title"),
          icon: "mdi-card-account-details",
          comp: "InstanceEditCards",
        },
        {
          key: "tenants",
          label: "Mandanten",
          icon: "mdi-domain",
          comp: "InstanceEditTenants",
        },
        {
          key: "portal",
          label: "Portal",
          icon: "mdi-web",
          comp: "InstanceEditCatalog",
        },
        {
          key: "bookables",
          label: "Buchungsobjekte",
          icon: "mdi-calendar-check",
          comp: "InstanceEditBookables",
        },
        {
          key: "checkout",
          label: "Checkout",
          icon: "mdi-basket",
          comp: "InstanceEditCheckout",
        },
      ],
      catalog: {
        type: "instanze",
      },
      defaultKeycloak: {
        id: "keycloak",
        type: "auth",
        active: false,
        title: "",
        serverUrl: "",
        realm: "",
        publicClient: "",
        privateClient: "",
        privateClientSecret: "",
        roleMapping: {
          active: false,
          roles: [],
        },
      },
      tenants: [],
    };
  },
  computed: {
    ...mapGetters({}),
    currentComponent() {
      return this.tabs[this.activeTab]?.comp || "InstanceEditGeneral";
    },
    /**
     * Whether the SaveBar calls for „Speichern“: with unsaved changes, and
     * also while the form is invalid - the save then says what is wrong -
     * or still loads or saves.
     */
    saveCalledFor() {
      return (
        this.inProgress ||
        this.isLoading ||
        !this.validRoot ||
        this.hasUnsavedChanges
      );
    },
    hasUnsavedChanges() {
      if (
        this.isLoading ||
        !this.originalSnapshot ||
        typeof this.originalSnapshot !== "string"
      ) {
        return false;
      }
      return (
        JSON.stringify({ instance: this.instance, catalog: this.catalog }) !==
        this.originalSnapshot
      );
    },
  },
  watch: {
    activeTab(newIndex) {
      const tabKey = this.tabs[newIndex].key;
      if (this.$route.query.tab === tabKey) return;
      this.$router.replace({
        query: { ...this.$route.query, tab: tabKey },
      });
    },
  },
  methods: {
    ...mapActions({
      addToast: "toasts/add",
    }),
    async onRestoreChanges() {
      const discard = await this.confirmDiscardChanges();
      if (discard) {
        await this.fetchInstance();
      }
    },
    fetchTenants() {
      ApiTenantService.getTenants()
        .then((response) => {
          this.tenants = response.data;
        })
        .catch((error) => {
          console.log(error);
        });
    },
    normalizeKeycloakApp(raw = {}) {
      const merged = {
        ...this.defaultKeycloak,
        ...raw,
      };

      merged.roleMapping = {
        ...this.defaultKeycloak.roleMapping,
        ...(raw.roleMapping || {}),
      };

      merged.roleMapping.roles = Array.isArray(merged.roleMapping.roles)
        ? merged.roleMapping.roles.map((r) => ({
            tenantId: r.tenantId ?? null,
            keycloakRole: r.keycloakRole ?? "",
            tenantRoleId: r.tenantRoleId ?? null,
          }))
        : [];

      return merged;
    },

    normalizeCardAuthApp(raw = {}) {
      return {
        id: raw.id || "",
        type: "card-auth",
        label: raw.label || "Card Authentication",
        description: raw.description || "",
        enabled: raw.enabled || false,
        serviceUrl: raw.serviceUrl || "",
        apiToken: raw.apiToken || "",
        cardType: raw.cardType || "",
        publicIdField: {
          label: raw.publicIdField?.label || "Card Number",
          placeholder: raw.publicIdField?.placeholder || "",
          helpText: raw.publicIdField?.helpText || "",
        },
        secretField: {
          label: raw.secretField?.label || "Secret",
          placeholder: raw.secretField?.placeholder || "",
          helpText: raw.secretField?.helpText || "",
        },
      };
    },

    onUpdateInstance(next) {
      this.instance = { ...this.instance, ...next };
    },
    onUpdateCatalog(next) {
      this.catalog = { ...this.catalog, ...next };
    },
    async fetchInstance() {
      this.instance = await ApiInstanceService.getInstance();
      this.missingSecrets = [];
      await this.fetchCatalog();

      const branding = defaultBranding();
      this.instance.branding = {
        ...branding,
        ...(this.instance.branding || {}),
        theme: {
          ...branding.theme,
          ...((this.instance.branding && this.instance.branding.theme) || {}),
          colors: {
            ...branding.theme.colors,
            ...(((this.instance.branding && this.instance.branding.theme) || {})
              .colors || {}),
          },
        },
      };

      if (!this.instance.applications) this.instance.applications = [];

      const idx = this.instance.applications.findIndex(
        (app) => app?.id === "keycloak"
      );

      if (idx === -1) {
        this.instance.applications.push(this.defaultKeycloak);
      } else {
        this.instance.applications.splice(
          idx,
          1,
          this.normalizeKeycloakApp(this.instance.applications[idx])
        );
      }

      this.instance.applications = this.instance.applications.map((app) => {
        if (app.type === "card-auth") {
          return this.normalizeCardAuthApp(app);
        }
        return app;
      });

      // snapshot after fetching
      this.$nextTick(() => {
        this.originalSnapshot = JSON.stringify({
          instance: this.instance,
          catalog: this.catalog,
        });
      });
    },

    async fetchCatalog() {
      try {
        const response = await ApiCatalogService.getCatalog(this.instance.id);
        this.catalog = response.data;
      } catch (e) {
        // ignore error and load default catalog
      }
    },

    async fetchUsers() {
      this.availableUserIds = await ApiUsersService.getUsers();
    },
    async fetchRoles() {
      const response = await ApiRolesService.getRoles();
      this.availableRoles = response.data;
    },
    async validateActiveChild() {
      const ref = this.$refs.activeChild;
      if (ref && typeof ref.validate === "function") {
        return await ref.validate();
      }
      return true;
    },
    /**
     * The instance as it goes to the API: the derived read fields of the
     * branding and of the legal documents drop out wherever a media reference
     * stands, because the backend derives them from that reference on the way
     * out (§4.9 of the media spec).
     */
    instancePayload() {
      return legalDocumentsForSave({
        ...this.instance,
        branding: brandingForSave(this.instance.branding),
      });
    },
    /**
     * The catalog as it goes to the API: without the Hero Layout, which the
     * Hero Editor owns and saves through its own route.
     */
    catalogPayload() {
      return catalogForSave(this.catalog);
    },
    /**
     * A 400 `ValidationError` names its fields as JSON paths in
     * `details[].field`, a 400 `BadRequestError` (the Startstufe) its one
     * field in `params.field`; a tab that knows how to show them inline gets
     * them in the first shape.
     */
    showApiErrors(error) {
      const data = error?.response?.data;
      const child = this.$refs.activeChild;
      if (!child || typeof child.showApiErrors !== "function") return;

      if (data?.error === "ValidationError" && Array.isArray(data.details)) {
        child.showApiErrors(data.details);
      } else if (data?.error === "BadRequestError" && data.params?.field) {
        child.showApiErrors([{ field: data.params.field, code: data.code }]);
      }
    },
    /**
     * The public instance in the store anew, so the rest of the Admin UI
     * sees what was saved (the clearance of customer uploads, its limits).
     */
    async refreshPublicInstance() {
      try {
        const publicInstance = await ApiInstanceService.getPublicInstance();
        await this.$store.dispatch("instance/update", publicInstance);
      } catch (error) {
        console.error("Could not reload the public instance", error);
      }
    },
    /** The value of a secret's field, in the page or in `instance`. */
    secretValue(secret, { instance } = this) {
      const owner = secret.type
        ? (instance?.applications || []).find((app) =>
            isMissingSecretOf(secret, secret.field, app)
          )
        : instance;
      return owner?.[secret.field];
    },
    /** The API tokens of the card authentications, by the app's id. */
    cardTokens() {
      return new Map(
        this.instance.applications
          .filter((app) => app.type === "card-auth")
          .map((app) => [app.id, app.apiToken || ""])
      );
    },
    /**
     * The instance's applications once a save sent the card tokens `sent`
     * (`cardTokens()`): the marker for what is stored now in place of a
     * token still as sent, `""` staying `""`. Its field edits a copy in a
     * dialog, so the marker does not reach the instance through it. A token
     * changed since stays; with `snapshot` it too reads as what is stored, so
     * it counts as unsaved.
     */
    storedApps(sent, snapshot = false) {
      return this.instance.applications.map((app) => {
        if (app.type !== "card-auth" || !sent.has(app.id)) return app;
        const token = sent.get(app.id);
        if ((app.apiToken || "") === token) {
          return token ? { ...app, apiToken: STORED_SECRET } : app;
        }
        return snapshot
          ? { ...app, apiToken: token ? STORED_SECRET : "" }
          : app;
      });
    },
    /** Tells the open tab that its values are saved, if it wants to know. */
    notifySaved() {
      const child = this.$refs.activeChild;
      if (child && typeof child.onSaved === "function") child.onSaved();
    },
    async submitChanges() {
      const ok = await this.validateActiveChild();
      if (!ok) {
        // Without an admin the tab „Admin“ shows its banner; the save still
        // says that it failed.
        if (!this.instance.ownerUserIds?.length) {
          await this.addToast({
            message: "Instanz muss mindestens einen Admin haben",
            type: "error",
          });
        }
        return;
      }

      this.inProgress = true;
      await startSavingSecrets(this.secretsSaved);
      this.missingSecrets = [];
      const sentTokens = this.cardTokens();
      // What the save sends, to tell a refused secret from one typed since.
      const sent = JSON.parse(JSON.stringify({ instance: this.instance }));
      try {
        await ApiInstanceService.updateInstance(this.instancePayload());
        // The rest of the Admin UI reads the instance as stored at once,
        // whatever the catalog's write answers.
        await this.refreshPublicInstance();
        await ApiCatalogService.updateCatalog(this.catalogPayload());
        await handOnStoredSecrets(this.secretsSaved, () => {
          this.instance.applications = this.storedApps(sentTokens);
          this.originalSnapshot = JSON.stringify({
            instance: {
              ...this.instance,
              applications: this.storedApps(sentTokens, true),
            },
            catalog: this.catalog,
          });
        });
        this.notifySaved();
        await this.addToast({
          message: "Instanz erfolgreich aktualisiert",
          type: "success",
        });
      } catch (e) {
        this.showApiErrors(e);
        this.noteRefusedSecrets(e, sent);
        await this.addToast({
          message: getApiErrorMessage(
            e,
            "Fehler beim Aktualisieren der Instanz"
          ),
          type: "error",
        });
      } finally {
        this.inProgress = false;
      }
    },
  },
  async mounted() {
    // „Authentifizierung“ (`auth`) became „Single Sign-On“ and „Karten“; old
    // links open „Single Sign-On“.
    const queryTabKey =
      this.$route.query.tab === "auth" ? "sso" : this.$route.query.tab;
    const foundIndex = this.tabs.findIndex((t) => t.key === queryTabKey);
    this.activeTab = foundIndex !== -1 ? foundIndex : 0;

    await this.fetchInstance();
    await this.fetchUsers();
    await this.fetchRoles();
    await this.fetchTenants();
  },
};
</script>

<style scoped>
.page-content {
  padding-bottom: calc(
    56px + /* SaveBar height */ 12px + /* bottom margin */ 12px + /* gap */ 16px
      /* extra spacing */
  );
}
</style>
