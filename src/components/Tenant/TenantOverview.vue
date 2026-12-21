<template>
  <div class="page-content" ref="contentCol">
    <v-form ref="rootForm" v-model="validRoot">
      <v-progress-linear :active="isLoading" indeterminate color="primary" />

      <v-alert
        v-if="editsForeignTenant"
        type="info"
        text
        dense
        data-test="foreign-tenant-banner"
      >
        {{
          $t("tenant.list.edit-banner", { name: tenant?.name || tenant?.id })
        }}
      </v-alert>

      <v-alert
        v-if="loadFailed"
        type="error"
        text
        dense
        data-test="tenant-load-failed"
      >
        <div class="d-flex flex-wrap align-center">
          <span class="mr-4">{{ $t("tenant.load.failed") }}</span>
          <v-btn small outlined color="error" @click="fetchTenant">
            {{ $t("tenant.load.retry") }}
          </v-btn>
        </div>
      </v-alert>

      <div class="d-flex align-center mb-2">
        <div>
          <div class="text--secondary">
            ID: {{ tenant?.id }} • {{ tenant?.name || "Unbenannt" }}
          </div>
        </div>
        <v-spacer />
        <v-chip
          v-if="hasUnsavedChanges"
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
              v-for="t in visibleTabs"
              :key="t.key"
              class="d-flex justify-start"
              style="text-transform: none"
            >
              <v-icon left small>{{ t.icon }}</v-icon>
              {{ t.label }}
            </v-tab>
          </v-tabs></v-col
        >
        <v-col class="col-12 col-md-9">
          <keep-alive v-if="!loadFailed">
            <component
              :is="currentComponent"
              ref="activeChild"
              :tenant="tenant"
              :apps="apps"
              :webhooks="webhooks"
              :saving="inProgress"
              :workflow="workflow"
              :roles="roles"
              :challenges="verificationChallenges"
              :instance-custom-fields="instanceCustomFields"
              :has-unsaved-changes="hasUnsavedChanges"
              @update:tenant="onUpdateTenant"
              @update:apps="onUpdateApps"
              @update:webhooks="onUpdateWebhooks"
              @update:webhook="onUpdateWebhook"
              @update:workflow="onUpdateWorkflow"
              @update:challenges="onUpdateChallenges"
              @open-receipt-template="openReceiptTemplate"
              @open-invoice-template="openInvoiceTemplate"
              @open-cancellation-template="openCancellationTemplate"
              @open-withdrawal-template="openWithdrawalTemplate"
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
      :in-progress="inProgress || isLoading"
    />

    <UnsavedChangesDialog
      v-model="leaveDialogOpen"
      @stay="resolveLeaveConfirm(false)"
      @discard="resolveLeaveConfirm(true)"
    />

    <ReceiptTemplateDialog
      :open="showEditTemplateDialog"
      :receipt-template="tenant.receiptTemplate"
      :tenant-id="tenant.id"
      :pdf-booking-layout="tenant.pdfBookingLayout || defaultPdfBookingLayout"
      :pdf-booking-table-meta="tenant.pdfBookingTableMeta"
      @close="showEditTemplateDialog = false"
      @submit="onSubmitReceiptTemplate"
    />
    <InvoiceTemplateDialog
      :open="showEditInvoiceTemplateDialog"
      :invoice-template="tenant.invoiceTemplate"
      :tenant-id="tenant.id"
      :pdf-booking-layout="tenant.pdfBookingLayout || defaultPdfBookingLayout"
      :pdf-booking-table-meta="tenant.pdfBookingTableMeta"
      @close="showEditInvoiceTemplateDialog = false"
      @submit="onSubmitInvoiceTemplate"
    />
    <CancellationTemplateDialog
      :open="showEditCancellationTemplateDialog"
      :cancellation-template="tenant.cancellationTemplate"
      :tenant-id="tenant.id"
      :pdf-booking-layout="tenant.pdfBookingLayout || defaultPdfBookingLayout"
      :pdf-booking-table-meta="tenant.pdfBookingTableMeta"
      @close="showEditCancellationTemplateDialog = false"
      @submit="onSubmitCancellationTemplate"
    />
    <WithdrawalTemplateDialog
      :open="showEditWithdrawalTemplateDialog"
      :withdrawal-template="tenant.withdrawalTemplate"
      :tenant-id="tenant.id"
      :pdf-booking-layout="tenant.pdfBookingLayout || defaultPdfBookingLayout"
      :pdf-booking-table-meta="tenant.pdfBookingTableMeta"
      @close="showEditWithdrawalTemplateDialog = false"
      @submit="onSubmitWithdrawalTemplate"
    />
  </div>
</template>

<script>
import ApiTenantService from "@/services/api/ApiTenantService";
import {
  getApiErrorMessage,
  getMissingSecrets,
  isMissingSecretOf,
} from "@/services/api/apiErrorMessage";
import ApiWorkflowService from "@/services/api/ApiWorkflowService";
import { mapActions, mapGetters } from "vuex";

import TenantEditGeneral from "@/components/Tenant/Edit/TenantEditGeneral.vue";
import TenantEditWeb from "@/components/Tenant/Edit/TenantEditWeb.vue";
import TenantEditEmail from "@/components/Tenant/Edit/TenantEditEmail.vue";
import TenantEditPayments from "@/components/Tenant/Edit/TenantEditPayments.vue";
import TenantEditBooking from "@/components/Tenant/Edit/TenantEditBooking.vue";
import TenantEditEvents from "@/components/Tenant/Edit/TenantEditEvents.vue";
import TenantEditWorkflow from "@/components/Tenant/Edit/TenantEditWorkflow.vue";
import TenantEditVerificationChallenges from "@/components/Tenant/Edit/TenantEditVerificationChallenges.vue";
import TenantEditCatalog from "@/components/Tenant/Edit/TenantEditCatalog.vue";
import TenantEditLegal from "@/components/Tenant/Edit/TenantEditLegal.vue";
import TenantEditReadiness from "@/components/Tenant/Edit/TenantEditReadiness.vue";
import TenantEditSupervision from "@/components/Tenant/Edit/TenantEditSupervision.vue";

import ReceiptTemplateDialog from "@/components/Tenant/ReceiptTemplateDialog.vue";
import InvoiceTemplateDialog from "@/components/Tenant/InvoiceTemplateDialog.vue";
import ApiRolesService from "@/services/api/ApiRolesService";
import ApiChallengeService from "@/services/api/ApiChallengeService";
import SaveBar from "@/components/commons/SaveBar.vue";
import UnsavedChangesDialog from "@/components/commons/UnsavedChangesDialog.vue";
import unsavedChangesGuard from "@/mixins/unsavedChangesGuard";
import ApiInstanceService from "@/services/api/ApiInstanceService";
import TenantEditBookables from "@/components/Tenant/Edit/TenantEditBookables.vue";
import CancellationTemplateDialog from "@/components/Tenant/CancellationTemplateDialog.vue";
import WithdrawalTemplateDialog from "@/components/Tenant/WithdrawalTemplateDialog.vue";
import { DEFAULT_PDF_BOOKING_LAYOUT } from "@/components/PDF/pdfBookingLayoutConstants.js";
import TenantPermissionService from "@/services/permissions/TenantPermissionService";
import { isValidVatId } from "@/components/Tenant/Edit/tenantTaxDetails.js";
import {
  handOnStoredSecrets,
  secretsSavedState,
  startSavingSecrets,
  withStoredSecrets,
} from "@/utilities/stored-secret";
import {
  createLockAndAccessAppDefaults,
  findTenantApp,
} from "@/utilities/access-apps";
import {
  applicationsForSave,
  webhooksOf,
} from "@/utilities/tenant-applications";
import TenantEditWebhooks from "@/components/Tenant/Edit/TenantEditWebhooks.vue";

export default {
  name: "TenantOverview",
  components: {
    CancellationTemplateDialog,
    WithdrawalTemplateDialog,
    SaveBar,
    UnsavedChangesDialog,
    TenantEditGeneral,
    TenantEditWeb,
    TenantEditEmail,
    TenantEditPayments,
    TenantEditBooking,
    TenantEditEvents,
    TenantEditWorkflow,
    ReceiptTemplateDialog,
    InvoiceTemplateDialog,
    TenantEditVerificationChallenges,
    TenantEditCatalog,
    TenantEditBookables,
    TenantEditLegal,
    TenantEditReadiness,
    TenantEditSupervision,
    TenantEditWebhooks,
  },
  mixins: [unsavedChangesGuard],
  provide() {
    return { secretsSaved: this.secretsSaved, secretError: this.secretError };
  },
  data() {
    return {
      isLoading: false,
      /** The tenant chosen could not be read: the page is empty and saves nothing. */
      loadFailed: false,
      inProgress: false,
      /** Counts the loads of the tenant: a save ends only on the page it began on. */
      tenantLoads: 0,
      /** The save under way: `{ tenantId, settled }`, a promise. */
      runningSave: null,
      secretsSaved: secretsSavedState(),
      // The secrets the last save was refused for (`secret_required`), each
      // with the value its field had then, while that field is unchanged.
      missingSecrets: [],
      validRoot: true,
      defaultPdfBookingLayout: DEFAULT_PDF_BOOKING_LAYOUT,
      activeTab: 0,
      roles: [],
      tabs: [
        {
          key: "general",
          label: "Allgemein",
          icon: "mdi-home",
          comp: "TenantEditGeneral",
        },
        { key: "web", label: "Web", icon: "mdi-web", comp: "TenantEditWeb" },
        {
          key: "email",
          label: "E-Mail",
          icon: "mdi-email",
          comp: "TenantEditEmail",
        },
        {
          key: "payments",
          label: "Zahlungen",
          icon: "mdi-credit-card",
          comp: "TenantEditPayments",
        },
        {
          key: "bookables",
          label: "Buchungsobjekte",
          icon: "mdi-calendar-check",
          comp: "TenantEditBookables",
        },
        {
          key: "booking",
          label: "Buchung",
          icon: "mdi-calendar",
          comp: "TenantEditBooking",
        },
        {
          key: "events",
          label: "Events",
          icon: "mdi-calendar-multiselect",
          comp: "TenantEditEvents",
        },
        {
          key: "workflow",
          label: "Workflow",
          icon: "mdi-chart-tree",
          comp: "TenantEditWorkflow",
        },
        {
          key: "verification",
          label: "Verifikation",
          icon: "mdi-check-decagram",
          comp: "TenantEditVerificationChallenges",
        },
        {
          key: "catalogs",
          label: "Kataloge",
          icon: "mdi-book-open-page-variant",
          comp: "TenantEditCatalog",
        },
        {
          key: "webhooks",
          label: this.$t("tenant.webhooks.tab"),
          icon: "mdi-webhook",
          comp: "TenantEditWebhooks",
        },
        {
          key: "legal",
          label: "Rechtliches",
          icon: "mdi-scale-balance",
          comp: "TenantEditLegal",
        },
        {
          key: "readiness",
          label: this.$t("tenant.readiness.tab"),
          icon: "mdi-clipboard-check-outline",
          comp: "TenantEditReadiness",
          permission: "readiness",
        },
        {
          key: "supervision",
          label: this.$t("supervision.history.tab"),
          icon: "mdi-history",
          comp: "TenantEditSupervision",
          permission: "supervisionHistory",
        },
      ],
      instanceCustomFields: [],
      originalSnapshot: null,
      tenant: {},
      apps: {},
      webhooks: [],
      workflow: {
        active: false,
        states: [],
        archive: [],
        eventStateMapping: {
          onCommit: "",
          onReject: "",
          onPay: "",
          onCreate: "",
        },
      },
      verificationChallenges: [],
      showEditTemplateDialog: false,
      showEditInvoiceTemplateDialog: false,
      showEditCancellationTemplateDialog: false,
      showEditWithdrawalTemplateDialog: false,
      defaultApps: {
        giroCockpit: {
          type: "payment",
          id: "giroCockpit",
          title: "S-Public Services",
          paymentMerchantId: "",
          paymentProjectId: "",
          paymentSecret: "",
          paymentPurposeSuffix: "",
          paymentMode: "",
          active: false,
        },
        pmPayment: {
          type: "payment",
          id: "pmPayment",
          title: "pmPayment",
          paymentMerchantId: "",
          paymentProjectId: "",
          paymentSecret: "",
          paymentMode: "",
          active: false,
        },
        ePayBL: {
          type: "payment",
          id: "ePayBL",
          title: "ePayBL",
          baseUrl: "",
          merchantId: "",
          managerId: "",
          budgetAccount: "",
          objectNumber: "",
          paymentMethods: [],
          clientP12: "",
          certPassphrase: "",
          active: false,
        },
        invoice: {
          type: "payment",
          id: "invoice",
          title: "Rechnung",
          bank: "",
          iban: "",
          bic: "",
          accountHolder: "",
          tenantVatId: "",
          tenantTaxNumber: "",
          daysUntilPaymentDue: null,
          active: false,
        },
        ...createLockAndAccessAppDefaults(),
      },
    };
  },
  computed: {
    ...mapGetters({
      tenantId: "tenants/currentTenantId",
    }),
    /**
     * Whether the SaveBar calls for „Speichern“: with unsaved changes, and
     * also while the form is invalid - the save then says what is wrong -
     * or still loads or saves.
     */
    saveCalledFor() {
      return (
        !this.loadFailed &&
        (this.inProgress ||
          this.isLoading ||
          !this.validRoot ||
          this.hasUnsavedChanges)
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
        JSON.stringify({
          tenant: this.tenant,
          apps: this.apps,
          webhooks: this.webhooks,
          workflow: this.workflow,
          verificationChallenges: this.verificationChallenges,
        }) !== this.originalSnapshot
      );
    },
    visibleTabs() {
      return this.tabs.filter((tab) => this.isTabVisible(tab));
    },
    // Opened from the guided setup: the way back to the step it came from.
    /**
     * The instance owner editing a tenant that is not one of their own: the
     * page says so, since it looks the same as the owner's own tenant page.
     */
    editsForeignTenant() {
      return (
        TenantPermissionService.isInstanceOwner() === true &&
        !TenantPermissionService.isTenantOwner(this.tenantId)
      );
    },
    currentComponent() {
      return this.visibleTabs[this.activeTab]?.comp || "TenantEditGeneral";
    },
    missingSecretValues() {
      return this.missingSecrets.map((secret) => this.secretValue(secret));
    },
  },
  watch: {
    missingSecretValues() {
      // Once its field changed after the refused save, a secret leaves the
      // list until the next save: typing and emptying does not bring its
      // mark back.
      const kept = this.missingSecrets.filter(
        (secret) => this.secretValue(secret) === secret.value
      );
      if (kept.length !== this.missingSecrets.length) {
        this.missingSecrets = kept;
      }
    },
    activeTab(newIndex) {
      const tabKey = this.visibleTabs[newIndex]?.key;
      if (!tabKey) return;
      if (this.$route.query.tab === tabKey) return;
      this.$router.replace({
        query: { ...this.$route.query, tab: tabKey },
      });
    },
    tenantId: {
      async handler() {
        await this.fetchTenant();
        await this.fetchRoles();
      },
    },
  },
  methods: {
    ...mapActions({ addToast: "toasts/add" }),
    async onRestoreChanges() {
      const discard = await this.confirmDiscardChanges();
      if (discard) {
        await this.fetchTenant();
      }
    },
    // A tab may name the tenant operation it needs. `updateTenant` is tenant
    // ownership (instance owners trump it) - the marker used to be called
    // `manageTenants`, after a role dimension 4.3.x no longer has.
    isTabVisible(tab) {
      if (!tab.permission) return true;
      if (tab.permission === "updateTenant") {
        return TenantPermissionService.allowUpdate();
      }
      if (tab.permission === "readiness") {
        return TenantPermissionService.allowReadiness();
      }
      if (tab.permission === "supervisionHistory") {
        return TenantPermissionService.allowSupervisionHistory();
      }
      return true;
    },
    async fetchRoles() {
      try {
        const response = await ApiRolesService.getTenantRoles(true);
        this.roles = response.data || [];
      } catch (e) {
        console.error(e);
      }
    },
    async fetchTenant() {
      this.tenantLoads += 1;
      const load = this.tenantLoads;
      const tenantId = this.tenantId;
      this.isLoading = true;
      // Chosen again while its save still runs: read before it is through,
      // the page would show, and save again, what the save replaces.
      if (this.runningSave?.tenantId === tenantId) {
        await this.runningSave.settled;
        if (this.tenantLoads !== load) return;
      }
      const loaded = await this.readTenant(tenantId);
      // Another load began meanwhile: this answer is not for the page, and
      // the page goes on loading.
      if (this.tenantLoads !== load) return;

      this.loadFailed = !loaded;
      this.originalSnapshot = null;
      this.tenant = loaded?.tenant || {};
      this.missingSecrets = [];
      this.initializeApps();
      this.workflow = loaded?.workflow || this.emptyWorkflow(tenantId);
      this.verificationChallenges = loaded?.verificationChallenges || [];
      this.isLoading = false;
      if (!loaded) return;

      this.$nextTick(() => {
        if (this.tenantLoads !== load) return;
        this.originalSnapshot = JSON.stringify({
          tenant: this.tenant,
          apps: this.apps,
          webhooks: this.webhooks,
          workflow: this.workflow,
          verificationChallenges: this.verificationChallenges,
          catalog: this.catalog,
        });
      });
    },
    /**
     * The tenant with its workflow and challenges as stored, without touching
     * the page; null where the tenant could not be read.
     */
    async readTenant(tenantId) {
      try {
        const [response, workflow, verificationChallenges] = await Promise.all([
          ApiTenantService.getTenant(tenantId),
          ApiWorkflowService.getWorkflow(tenantId),
          this.readChallenges(tenantId),
        ]);
        if (!response.data) return null;
        return {
          tenant: response.data,
          workflow: workflow?.id ? workflow : null,
          verificationChallenges,
        };
      } catch (e) {
        console.error(e);
        return null;
      }
    },
    resetCurrentValidation() {
      const ref = this.$refs.activeChild;
      if (ref?.resetValidation) ref.resetValidation();
    },
    initializeApps() {
      const existing = this.tenant.applications || [];
      const map = {};
      Object.keys(this.defaultApps).forEach((k) => {
        const found = findTenantApp(existing, k);
        map[k] = found ? { ...found } : { ...this.defaultApps[k] };
      });
      // Die Zugangs- und Schließsystem-Apps werden unter "Zutritt &
      // Schließsysteme" gepflegt; hier werden sie nur unverändert
      // mitgespeichert.
      this.apps = map;
      this.webhooks = webhooksOf(existing);
    },
    replaceApps() {
      this.tenant.applications = applicationsForSave(
        this.tenant.applications,
        this.apps,
        this.webhooks
      );
    },
    emptyWorkflow(tenantId) {
      return {
        active: false,
        states: [],
        archive: [],
        description: "",
        name: "",
        eventStateMapping: "",
        tenantId,
      };
    },
    async readChallenges(tenantId) {
      try {
        const response = await ApiChallengeService.getChallenges(tenantId);
        return response.data || [];
      } catch (e) {
        console.error(e);
        return [];
      }
    },
    onUpdateTenant(next) {
      this.tenant = { ...this.tenant, ...next };
    },
    onUpdateApps(next) {
      this.apps = { ...this.apps, ...next };
    },
    onUpdateWebhooks(next) {
      this.webhooks = next;
    },
    onUpdateWebhook({ id, patch }) {
      this.webhooks = this.webhooks.map((webhook) =>
        webhook.id === id ? { ...webhook, ...patch } : webhook
      );
    },
    onUpdateWorkflow(next) {
      this.workflow = { ...this.workflow, ...next };
    },
    onUpdateChallenges(next) {
      this.verificationChallenges = next;
    },
    async validateActiveChild() {
      const ref = this.$refs.activeChild;
      if (ref && typeof ref.validate === "function") {
        return await ref.validate();
      }
      return true;
    },
    /**
     * The VAT ID of the invoice app, checked also when its tab is not the
     * one open: keep-alive keeps a malformed value typed there, and the
     * backend would refuse it. The tab „Zahlungen“ then opens and its own
     * check points to the field.
     */
    async validateTenantVatId() {
      if (isValidVatId(this.apps.invoice?.tenantVatId)) return true;
      await this.addToast({
        message: this.$t("tenant.taxDetails.vatIdInvalid"),
        type: "error",
      });
      const index = this.visibleTabs.findIndex((t) => t.key === "payments");
      if (index !== -1 && this.activeTab !== index) {
        this.activeTab = index;
        await this.$nextTick();
        await this.validateActiveChild();
      }
      return false;
    },
    async submitChanges() {
      const ok =
        (await this.validateActiveChild()) &&
        (await this.validateTenantVatId());
      if (!ok) {
        setTimeout(() => {
          const ref = this.$refs.activeChild;
          if (ref && typeof ref.resetValidation === "function") {
            ref.resetValidation();
          }
        }, 4000);
        return;
      }

      this.inProgress = true;
      await startSavingSecrets(this.secretsSaved);
      this.replaceApps();
      this.missingSecrets = [];
      // What the save sends. Input that comes later is not part of it, and
      // stays unsaved.
      const sent = JSON.parse(
        JSON.stringify({
          tenant: this.tenant,
          apps: this.apps,
          webhooks: this.webhooks,
          workflow: this.workflow,
          verificationChallenges: this.verificationChallenges,
        })
      );
      const tenantId = sent.tenant.id;
      let settle;
      const settled = new Promise((resolve) => (settle = resolve));
      this.runningSave = { tenantId, settled };
      // Another tenant may be chosen, or the page loaded anew, while the save
      // runs: it then ends for its own tenant and leaves the page alone.
      const load = this.tenantLoads;
      const onPage = () => this.tenantLoads === load;
      // What is stored, moved on with every answer, also when a later request
      // fails: the next save compares with this, so it repeats nothing and
      // sends a change taken back.
      const stored = JSON.parse(this.originalSnapshot);
      const keep = (part) => {
        Object.assign(stored, part);
        if (onPage()) this.originalSnapshot = JSON.stringify(stored);
      };
      const isChanged = (key) =>
        JSON.stringify(sent[key]) !== JSON.stringify(stored[key]);

      try {
        if (isChanged("tenant")) {
          await ApiTenantService.submitTenant(sent.tenant);
          keep({
            tenant: sent.tenant,
            apps: sent.apps,
            webhooks: sent.webhooks,
          });
        }

        let workflowSaved = true;
        if (isChanged("workflow")) {
          const workflow = sent.workflow.id
            ? await ApiWorkflowService.updateWorkflow(sent.workflow, tenantId)
            : await ApiWorkflowService.createWorkflow(sent.workflow, tenantId);
          // The service logs a failed request and answers nothing: the
          // change stays on the page for the next save, and the challenges
          // are saved all the same.
          workflowSaved = !!workflow;
          if (workflowSaved) {
            keep({ workflow });
            if (onPage()) this.workflow = workflow;
          }
        }

        if (isChanged("verificationChallenges")) {
          await this.saveChallenges(
            sent.verificationChallenges,
            stored.verificationChallenges,
            {
              tenantId,
              keep: (list) => keep({ verificationChallenges: list }),
              onCreated: (index, id) => {
                if (onPage()) this.setChallengeId(index, id);
              },
            }
          );
        }

        if (!workflowSaved) {
          throw new Error("The workflow was not saved");
        }

        if (onPage()) {
          await handOnStoredSecrets(this.secretsSaved, () => {
            // The markers the fields handed on, in what was sent.
            const apps = withStoredSecrets(sent.apps, this.apps);
            const webhooks = withStoredSecrets(sent.webhooks, this.webhooks);
            const applications = applicationsForSave(
              sent.tenant.applications,
              apps,
              webhooks
            );
            const tenant = {
              ...withStoredSecrets(sent.tenant, this.tenant),
              applications,
            };
            this.tenant.applications = JSON.parse(JSON.stringify(applications));
            keep({ tenant, apps, webhooks });
          });
        }

        await this.addToast({
          message: onPage()
            ? "Änderungen wurden erfolgreich gespeichert."
            : `Änderungen an „${sent.tenant.name}“ wurden erfolgreich gespeichert.`,
          type: "success",
        });
      } catch (e) {
        const message = getApiErrorMessage(
          e,
          "Fehler beim Speichern der Änderungen."
        );
        if (onPage()) {
          // A field changed while the save ran is not marked.
          this.missingSecrets = getMissingSecrets(e)
            .map((secret) => ({
              ...secret,
              value: this.secretValue(secret, sent),
            }))
            .filter((secret) => this.secretValue(secret) === secret.value);
        }
        await this.addToast({
          message: onPage() ? message : `${sent.tenant.name}: ${message}`,
          type: "error",
        });
      } finally {
        this.inProgress = false;
        this.runningSave = null;
        settle();
      }
    },
    /**
     * Sends what differs between the challenges `sent` and those `stored`,
     * one request each. `keep` gets the stored list after every answer, so a
     * later failure makes the next save repeat nothing; the backend gives a
     * new challenge its id, which `onCreated` gets with the index in `sent`.
     */
    async saveChallenges(sent, stored, { tenantId, keep, onCreated }) {
      let now = [...stored];
      const saved = [];
      for (const [index, challenge] of sent.entries()) {
        const old = challenge.id && now.find((c) => c.id === challenge.id);
        let result = challenge;
        if (!old) {
          const response = await ApiChallengeService.createChallenge(
            tenantId,
            challenge
          );
          const id = response?.data?.id;
          if (id) {
            result = { ...challenge, id };
            onCreated(index, id);
          }
          now = [...now, result];
          keep(now);
        } else if (JSON.stringify(challenge) !== JSON.stringify(old)) {
          await ApiChallengeService.updateChallenge(tenantId, challenge);
          now = now.map((c) => (c === old ? result : c));
          keep(now);
        }
        saved.push(result);
      }

      for (const old of stored) {
        if (!saved.some((c) => c.id === old.id)) {
          await ApiChallengeService.deleteChallenge(tenantId, old.id);
          now = now.filter((c) => c !== old);
          keep(now);
        }
      }
      // In the order of the page.
      keep(saved);
    },
    /** The id the backend gave the new challenge at `index`. */
    setChallengeId(index, id) {
      this.verificationChallenges = this.verificationChallenges.map((c, i) =>
        i === index ? { ...c, id } : c
      );
    },
    /**
     * The value of a secret's field, in the page or in `tenant`, `apps` and
     * `webhooks`.
     */
    secretValue(secret, { tenant, apps, webhooks } = this) {
      const owner = secret.type
        ? [...Object.values(apps), ...webhooks].find((app) =>
            isMissingSecretOf(secret, secret.field, app)
          )
        : tenant;
      return owner?.[secret.field];
    },
    /**
     * The `error-messages` of a secret's field, provided to the tabs: the
     * message of the last refused save until the field changes. `app` is the
     * application the secret belongs to, none for the tenant's own.
     */
    secretError(field, app = null) {
      const secret = this.missingSecrets.find((s) =>
        isMissingSecretOf(s, field, app)
      );
      return secret ? [secret.message] : [];
    },
    openReceiptTemplate() {
      this.showEditTemplateDialog = true;
    },
    openInvoiceTemplate() {
      this.showEditInvoiceTemplateDialog = true;
    },
    openCancellationTemplate() {
      this.showEditCancellationTemplateDialog = true;
    },
    openWithdrawalTemplate() {
      this.showEditWithdrawalTemplateDialog = true;
    },
    onSubmitReceiptTemplate(template) {
      this.onUpdateTenant({ receiptTemplate: template });
      this.showEditTemplateDialog = false;
    },
    onSubmitInvoiceTemplate(template) {
      this.onUpdateTenant({ invoiceTemplate: template });
      this.showEditInvoiceTemplateDialog = false;
    },
    onSubmitCancellationTemplate(template) {
      this.onUpdateTenant({ cancellationTemplate: template });
      this.showEditCancellationTemplateDialog = false;
    },
    onSubmitWithdrawalTemplate(template) {
      this.onUpdateTenant({ withdrawalTemplate: template });
      this.showEditWithdrawalTemplateDialog = false;
    },
    async fetchInstanceCustomFields() {
      try {
        const bookableCustomFields =
          await ApiInstanceService.getBookableCustomFields();
        this.instanceCustomFields = bookableCustomFields || [];
      } catch (e) {
        console.error(e);
      }
    },
  },
  async mounted() {
    const queryTabKey = this.$route.query.tab;
    const foundIndex = this.visibleTabs.findIndex((t) => t.key === queryTabKey);
    this.activeTab = foundIndex !== -1 ? foundIndex : 0;

    await this.fetchTenant();
    await this.fetchRoles();
    await this.fetchInstanceCustomFields();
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
