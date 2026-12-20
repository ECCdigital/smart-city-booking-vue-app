<script>
import BaseSection from "@/components/commons/BaseSection.vue";
import SecretField from "@/components/commons/SecretField.vue";
import ApiTenantService from "@/services/api/ApiTenantService";
import { isStoredSecret } from "@/utilities/stored-secret";
import { WEBHOOK_TYPE } from "@/utilities/tenant-applications";
import { v4 as uuidv4 } from "uuid";

/**
 * The webhooks of a tenant (backend `docs/webhooks.md`): where domain events
 * go, the secret they are signed with, and which events. The choice of
 * events comes from the backend's catalogue
 * (`GET /api/tenants/:tenant/domain-event-types`), so a type added there
 * shows up here without a change. The rules mirror the backend's; the
 * backend still decides (`400 invalid_webhook_application`).
 */
export default {
  name: "TenantEditWebhooks",
  components: { BaseSection, SecretField },
  /**
   * `TenantOverview.vue` provides `secretError(field, app)`: the message of a
   * save refused for that webhook's secret, until it is typed again.
   */
  inject: { secretError: { default: () => () => [] } },
  props: {
    tenant: { type: Object, required: true },
    webhooks: { type: Array, default: () => [] },
    /**
     * Whether the page saves: nothing can be changed meanwhile, as the page
     * takes what it holds afterwards for saved.
     */
    saving: { type: Boolean, default: false },
  },
  data() {
    return {
      valid: true,
      catalogue: null,
      catalogueUnavailable: false,
      /** Counts the loads of the catalogue: only the newest one's answer counts. */
      catalogueLoads: 0,
    };
  },
  computed: {
    /** The address each stored webhook's secret is bound to, by id. */
    storedUrls() {
      return Object.fromEntries(
        (this.tenant.applications || [])
          .filter((app) => app.type === WEBHOOK_TYPE)
          .map((app) => [app.id, app.url])
      );
    },
    eventItems() {
      const patterns = this.catalogue?.patterns || [];
      const types = (this.catalogue?.types || []).map((entry) => entry.type);
      // A stored choice the catalogue does not (or no longer) name stays
      // visible, so it is not dropped unseen.
      const stored = this.webhooks.flatMap((w) => w.events || []);
      const values = [...new Set([...patterns, ...types, ...stored])];
      return values.map((value) => ({ value, text: this.eventLabel(value) }));
    },
  },
  watch: {
    "tenant.id": {
      immediate: true,
      handler(id) {
        if (id) this.loadCatalogue(id);
      },
    },
  },
  methods: {
    async loadCatalogue(tenantId) {
      // The tab stays alive over a change of tenant: the choice of the one
      // before goes at once, and an answer a newer load has overtaken is
      // dropped.
      const load = ++this.catalogueLoads;
      this.catalogue = null;
      this.catalogueUnavailable = false;
      try {
        const catalogue = await ApiTenantService.getDomainEventTypes(tenantId);
        if (load !== this.catalogueLoads) return;
        this.catalogue = catalogue;
      } catch (e) {
        if (load !== this.catalogueLoads) return;
        this.catalogueUnavailable = true;
      }
    },
    eventLabel(value) {
      if (value === "*") return this.$t("tenant.webhooks.patterns.all");
      const [resource, action] = value.split(".");
      const resourceKey = `tenant.webhooks.resources.${resource}`;
      const resourceName = this.$te(resourceKey)
        ? this.$t(resourceKey)
        : resource;
      if (action === "*") {
        return this.$t("tenant.webhooks.patterns.resource", {
          resource: resourceName,
        });
      }
      const typeKey = `tenant.webhooks.types.${resource}.${action}`;
      return this.$te(typeKey) ? `${this.$t(typeKey)} (${value})` : value;
    },
    emit(webhooks) {
      this.$emit("update:webhooks", webhooks);
    },
    /**
     * Hands on the change of one webhook, not the list: while another tab is
     * open this one no longer gets the page's list, and several secret
     * fields hand on their marker at once after a save.
     */
    change(id, patch) {
      this.$emit("update:webhook", { id, patch });
    },
    add() {
      this.emit([
        ...this.webhooks,
        {
          type: WEBHOOK_TYPE,
          id: `webhook-${uuidv4().slice(0, 8)}`,
          title: "",
          active: true,
          url: "",
          secret: "",
          events: [],
        },
      ]);
    },
    remove(index) {
      this.emit(this.webhooks.filter((_, i) => i !== index));
    },
    urlRules() {
      return [
        (v) => !!v || this.$t("tenant.webhooks.rules.required"),
        (v) =>
          /^https:\/\//i.test(v || "") ||
          this.$t("tenant.webhooks.rules.https"),
      ];
    },
    /**
     * The rules look at the webhook's secret, not at the value they are
     * called with: `SecretField` draws an empty input for a stored secret.
     */
    secretRules(webhook) {
      const secret = webhook.secret || "";
      return [
        () => !!secret || this.$t("tenant.webhooks.rules.required"),
        () =>
          !isStoredSecret(secret) ||
          this.storedUrls[webhook.id] === webhook.url ||
          this.$t("tenant.webhooks.rules.secretAgain"),
        () =>
          isStoredSecret(secret) ||
          (secret.length >= 16 && secret.length <= 256) ||
          this.$t("tenant.webhooks.rules.secretLength"),
      ];
    },
    eventRules() {
      return [
        (v) => (v && v.length > 0) || this.$t("tenant.webhooks.rules.events"),
      ];
    },
    async validate() {
      return this.$refs.form ? this.$refs.form.validate() : true;
    },
    resetValidation() {
      if (this.$refs.form) this.$refs.form.resetValidation();
    },
  },
};
</script>

<template>
  <BaseSection
    :title="$t('tenant.webhooks.title')"
    icon="mdi-webhook"
    :hint="$t('tenant.webhooks.intro')"
  >
    <template #actions>
      <v-btn
        color="primary"
        depressed
        :disabled="saving"
        data-test="webhook-add"
        @click="add"
      >
        <v-icon left>mdi-plus</v-icon>
        {{ $t("tenant.webhooks.add") }}
      </v-btn>
    </template>

    <v-alert
      v-if="catalogueUnavailable"
      type="warning"
      text
      dense
      data-test="webhook-catalogue-unavailable"
    >
      {{ $t("tenant.webhooks.catalogueUnavailable") }}
    </v-alert>

    <div
      v-if="!webhooks.length"
      class="text--secondary"
      data-test="webhook-empty"
    >
      {{ $t("tenant.webhooks.empty") }}
    </div>

    <v-form ref="form" v-model="valid" :disabled="saving">
      <v-card
        v-for="(webhook, index) in webhooks"
        :key="webhook.id"
        outlined
        class="mb-4"
        data-test="webhook"
      >
        <v-card-title class="py-2">
          <span class="text-subtitle-1">
            {{ webhook.title || $t("tenant.webhooks.untitled") }}
          </span>
          <v-spacer />
          <v-switch
            :input-value="webhook.active"
            :label="$t('tenant.webhooks.active')"
            color="primary"
            hide-details
            class="mt-0 mr-4"
            data-test="webhook-active"
            @change="change(webhook.id, { active: !!$event })"
          />
          <v-btn
            icon
            color="error"
            :disabled="saving"
            :aria-label="$t('tenant.webhooks.remove')"
            :title="$t('tenant.webhooks.remove')"
            data-test="webhook-remove"
            @click="remove(index)"
          >
            <v-icon>mdi-delete</v-icon>
          </v-btn>
        </v-card-title>
        <v-card-text>
          <v-row dense>
            <v-col cols="12" md="5">
              <v-text-field
                background-color="accent"
                filled
                dense
                :label="$t('tenant.webhooks.name')"
                :value="webhook.title"
                data-test="webhook-title"
                @input="change(webhook.id, { title: $event })"
              />
            </v-col>
            <v-col cols="12" md="7">
              <v-text-field
                background-color="accent"
                filled
                dense
                :label="$t('tenant.webhooks.url')"
                placeholder="https://"
                :value="webhook.url"
                :rules="urlRules()"
                data-test="webhook-url"
                @input="change(webhook.id, { url: ($event || '').trim() })"
              />
            </v-col>
          </v-row>
          <v-row dense>
            <v-col cols="12" md="5">
              <SecretField
                background-color="accent"
                filled
                dense
                :label="$t('tenant.webhooks.secret')"
                :hint="$t('tenant.webhooks.secretHint')"
                persistent-hint
                :disabled="saving"
                :value="webhook.secret || ''"
                :rules="secretRules(webhook)"
                :error-messages="secretError('secret', webhook)"
                data-test="webhook-secret"
                @input="change(webhook.id, { secret: $event })"
              />
            </v-col>
            <v-col cols="12" md="7">
              <v-select
                background-color="accent"
                filled
                dense
                multiple
                chips
                small-chips
                :label="$t('tenant.webhooks.events')"
                :items="eventItems"
                :value="webhook.events"
                :rules="eventRules()"
                data-test="webhook-events"
                @change="change(webhook.id, { events: $event })"
              />
            </v-col>
          </v-row>
        </v-card-text>
      </v-card>
    </v-form>
  </BaseSection>
</template>
