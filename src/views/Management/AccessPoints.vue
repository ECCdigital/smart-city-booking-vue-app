<script>
import { mapActions, mapGetters } from "vuex";
import AdminLayout from "@/layouts/Admin.vue";
import ApiTenantService from "@/services/api/ApiTenantService";
import SaveBar from "@/components/commons/SaveBar.vue";
import AccessPointManagement from "@/components/AccessPoint/AccessPointManagement.vue";
import TenantEditAccessLocks from "@/components/Tenant/Edit/TenantEditAccessLocks.vue";
import AccessPointPermissionService from "@/services/permissions/AccessPointPermissionService";
import ToastService from "@/services/ToastService";
import {
  getApiErrorMessage,
  isMissingSecretOf,
} from "@/services/api/apiErrorMessage";
import refusedSecrets from "@/mixins/refusedSecrets";
import {
  handOnStoredSecrets,
  secretsSavedState,
  startSavingSecrets,
} from "@/utilities/stored-secret";
import {
  createLockAndAccessAppDefaults,
  findTenantApp,
  LOCK_AND_ACCESS_APP_IDS,
} from "@/utilities/access-apps";

export default {
  name: "AccessPoints",
  components: {
    AdminLayout,
    SaveBar,
    AccessPointManagement,
    TenantEditAccessLocks,
  },
  mixins: [refusedSecrets],
  data() {
    return {
      activeTab: 0,
      isLoading: false,
      inProgress: false,
      tenant: {},
      apps: {},
      originalSnapshot: null,
      secretsSaved: secretsSavedState(),
      defaultApps: createLockAndAccessAppDefaults(),
    };
  },
  provide() {
    return { secretsSaved: this.secretsSaved };
  },
  computed: {
    ...mapGetters({
      tenantId: "tenants/currentTenantId",
    }),
    // No read-only management page: users who may not write doors simply do
    // not get the tab.
    allowAccessPointManagement() {
      return AccessPointPermissionService.allowWrite();
    },
    tabs() {
      const tabs = [];
      if (this.allowAccessPointManagement) {
        tabs.push({
          key: "accesspoints",
          label: this.$t("accessPoint.management.tab"),
          icon: "mdi-door-closed-lock",
        });
      }
      tabs.push({
        key: "providers",
        label: this.$t("accessPoint.management.providersTab"),
        icon: "mdi-lock",
      });
      return tabs;
    },
    currentTabKey() {
      return this.tabs[this.activeTab]?.key;
    },
    hasUnsavedChanges() {
      return (
        JSON.stringify({ tenant: this.tenant, apps: this.apps }) !==
        this.originalSnapshot
      );
    },
  },
  watch: {
    activeTab(newIndex) {
      const tabKey = this.tabs[newIndex]?.key;
      if (!tabKey || this.$route.query.tab === tabKey) return;
      this.$router.replace({ query: { ...this.$route.query, tab: tabKey } });
    },
    tenantId() {
      this.fetchTenant();
    },
  },
  methods: {
    ...mapActions({ addToast: "toasts/add" }),
    async fetchTenant() {
      if (!this.tenantId) return;

      try {
        this.isLoading = true;
        const response = await ApiTenantService.getTenant(this.tenantId);
        this.tenant = response.data || {};
        this.missingSecrets = [];
        this.initializeApps();
      } catch (e) {
        console.error(e);
      } finally {
        this.isLoading = false;
      }

      this.$nextTick(() => {
        this.originalSnapshot = JSON.stringify({
          tenant: this.tenant,
          apps: this.apps,
        });
      });
    },
    initializeApps() {
      const existing = this.tenant.applications || [];
      const map = {};
      LOCK_AND_ACCESS_APP_IDS.forEach((id) => {
        const found = findTenantApp(existing, id);
        map[id] = found ? { ...found } : { ...this.defaultApps[id] };
      });

      this.apps = map;
    },
    /**
     * The tenant's applications with the managed apps merged back in.
     * Merging rather than replacing matters: the payment apps are edited on
     * another page and must survive a save here.
     */
    mergedApps() {
      const untouched = (this.tenant.applications || []).filter(
        (app) => !LOCK_AND_ACCESS_APP_IDS.includes(app.id)
      );

      return [...untouched, ...Object.values(this.apps)];
    },
    /** The value of a secret's field, in the page or in `apps`. */
    secretValue(secret, { apps } = this) {
      const app = Object.values(apps).find((candidate) =>
        isMissingSecretOf(secret, secret.field, candidate)
      );
      return app?.[secret.field];
    },
    onUpdateTenant(next) {
      this.tenant = { ...this.tenant, ...next };
    },
    onUpdateApps(next) {
      this.apps = { ...this.apps, ...next };
    },
    async validateProviders() {
      const ref = this.$refs.providers;
      if (ref && typeof ref.validate === "function") {
        return await ref.validate();
      }
      return true;
    },
    async submitChanges() {
      const ok = await this.validateProviders();
      if (!ok) {
        setTimeout(() => {
          this.$refs.providers?.resetValidation?.();
        }, 4000);
        return;
      }

      const providers = this.$refs.providers;
      if (providers?.confirmSave && !(await providers.confirmSave())) return;

      this.inProgress = true;
      await startSavingSecrets(this.secretsSaved);
      this.missingSecrets = [];
      // The tenant keeps what is stored until the save succeeds: the
      // providers compare against it.
      const applications = this.mergedApps();
      // What the save sends, to tell a refused secret from one typed since.
      const sent = JSON.parse(JSON.stringify({ apps: this.apps }));

      try {
        await ApiTenantService.submitTenant({ ...this.tenant, applications });
        await handOnStoredSecrets(this.secretsSaved, () => {
          // The tenant takes in the marker of what is stored now.
          this.tenant.applications = this.mergedApps();
          this.originalSnapshot = JSON.stringify({
            tenant: this.tenant,
            apps: this.apps,
          });
        });
        await this.addToast(
          ToastService.createToast(
            "accessPoint.management.toasts.tenantSaved",
            "success"
          )
        );
      } catch (e) {
        this.noteRefusedSecrets(e, sent);
        const toast = ToastService.createToast(
          "accessPoint.management.toasts.tenantSaveFailed",
          "error"
        );
        await this.addToast({
          ...toast,
          message: getApiErrorMessage(e, toast.message),
        });
      } finally {
        this.inProgress = false;
      }
    },
  },
  async mounted() {
    const queryTabKey = this.$route.query.tab;
    const foundIndex = this.tabs.findIndex((t) => t.key === queryTabKey);
    this.activeTab = foundIndex !== -1 ? foundIndex : 0;

    await this.fetchTenant();
  },
};
</script>

<template>
  <AdminLayout>
    <div class="page-content" ref="contentCol">
      <v-progress-linear :active="isLoading" indeterminate color="primary" />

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
          <AccessPointManagement v-if="currentTabKey === 'accesspoints'" />

          <TenantEditAccessLocks
            v-else-if="tenant.id"
            ref="providers"
            :tenant="tenant"
            :apps="apps"
            @update:tenant="onUpdateTenant"
            @update:apps="onUpdateApps"
          />
        </v-col>
      </v-row>
    </div>

    <SaveBar
      v-if="currentTabKey === 'providers'"
      :anchor-el="
        $refs.contentCol && ($refs.contentCol.$el || $refs.contentCol)
      "
      @submit="submitChanges"
      @cancel="fetchTenant"
      show-restore
      :active="hasUnsavedChanges"
      :in-progress="inProgress"
    />
  </AdminLayout>
</template>

<style scoped>
.page-content {
  padding-bottom: calc(
    56px + /* SaveBar height */ 12px + /* bottom margin */ 12px + /* gap */ 16px
      /* extra spacing */
  );
}
</style>
