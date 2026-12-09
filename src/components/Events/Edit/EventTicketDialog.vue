<script>
import { mapGetters } from "vuex";
import AppDialog from "@/components/commons/AppDialog.vue";
import ApiBookablesService from "@/services/api/ApiBookablesService";
import { normalizeBookable } from "@/utils/normalizeBookable";
import {
  applyTicketForm,
  defaultTicketTitle,
  hasPricePerTicket,
  hasTieredPrice,
  newTicket,
  parsePrice,
  ticketFormOf,
} from "@/utils/eventTickets";

const isBlank = (value) =>
  value === null || value === undefined || String(value).trim() === "";

/**
 * A ticket of the event in short (`eventTickets`): its name, how many there
 * are - none given, the event's Teilnahmeplätze are the limit - and the
 * price per ticket. Without `ticketId` it creates one, named
 * after the event; with it, it edits that ticket and leaves everything else
 * of it as it is - a price that is not one per ticket it only shows. „Detail-Modus öffnen“ leads to the ticket's editing page.
 * Emits `saved` and `close`.
 */
export default {
  name: "EventTicketDialog",
  components: { AppDialog },
  props: {
    open: { type: Boolean, required: true },
    ticketId: { type: String, default: null },
    eventId: { type: String, required: true },
    eventName: { type: String, default: "" },
    // The event's Teilnahmeplätze: the most tickets of one kind.
    maxAttendees: { type: Number, default: null },
  },
  data() {
    return {
      form: { title: "", amount: null, price: "" },
      ticket: null,
      template: null,
      loading: false,
      // The ticket or template of this opening has loaded: only then a save.
      loaded: false,
      saving: false,
      failed: false,
      // Counts the loads, so only the latest one's answer is taken.
      loads: 0,
    };
  },
  computed: {
    ...mapGetters({ tenantId: "tenants/currentTenantId" }),
    isNew() {
      return !this.ticketId;
    },
    tiered() {
      return !!this.ticket && hasTieredPrice(this.ticket);
    },
    // Tiered prices and other Preisarten only the detail mode edits.
    priceLocked() {
      return !!this.ticket && !hasPricePerTicket(this.ticket);
    },
    priceHint() {
      if (this.tiered) return this.$t("event.edit.tickets.dialog.priceTiered");
      if (this.priceLocked) {
        return this.$t("event.edit.tickets.dialog.priceOther");
      }
      return this.$t("event.edit.tickets.dialog.priceHint");
    },
    rules() {
      const max = this.maxAttendees;
      return {
        title: [(v) => !!(v || "").trim() || this.$t("validation.required")],
        // Empty is fine: then the event's Teilnahmeplätze are the limit.
        amount: [
          (v) =>
            isBlank(v) ||
            Number(v) >= 1 ||
            this.$t("event.edit.tickets.dialog.amountMin"),
          (v) =>
            isBlank(v) ||
            Number.isInteger(Number(v)) ||
            this.$t("event.edit.tickets.dialog.amountWhole"),
          (v) =>
            isBlank(v) ||
            !max ||
            Number(v) <= max ||
            this.$t("event.edit.tickets.dialog.amountMax", { max }),
        ],
        price: [
          (v) =>
            parsePrice(v) !== null ||
            this.$t("event.edit.tickets.dialog.priceInvalid"),
        ],
      };
    },
  },
  watch: {
    open: {
      immediate: true,
      handler(open) {
        if (open) this.load();
      },
    },
  },
  methods: {
    /**
     * Loads the ticket or the template of this opening. What an earlier
     * opening loaded is dropped first, and its late answer is not taken.
     */
    async load() {
      const load = ++this.loads;
      const current = () => load === this.loads;
      this.failed = false;
      this.loaded = false;
      this.ticket = null;
      this.template = null;
      this.form = { title: "", amount: null, price: "" };
      this.$refs.form?.resetValidation();
      this.loading = true;
      try {
        if (this.isNew) {
          const template = (
            await ApiBookablesService.getBookableTemplate(this.tenantId)
          ).data;
          if (!current()) return;
          this.template = template;
          this.form = {
            title: defaultTicketTitle(this.eventName),
            amount: null,
            price: "0,00",
          };
        } else {
          const ticket = normalizeBookable(
            (await ApiBookablesService.getBookable(this.ticketId)).data
          );
          if (!current()) return;
          this.ticket = ticket;
          this.form = ticketFormOf(ticket);
        }
        this.loaded = true;
      } catch (error) {
        if (current()) this.failed = true;
      } finally {
        if (current()) this.loading = false;
      }
    },
    async save() {
      // A save under way is not sent twice: a new ticket would be created twice.
      if (this.saving || !this.loaded || !this.$refs.form.validate()) return;
      this.saving = true;
      this.failed = false;
      try {
        const bookable = this.isNew
          ? newTicket(this.template || {}, this.eventId, this.form)
          : applyTicketForm(this.ticket, this.form);
        await ApiBookablesService.createOrUpdateBookable(bookable);
        this.$emit("saved");
        this.$emit("close");
      } catch (error) {
        this.failed = true;
      } finally {
        this.saving = false;
      }
    },
    openDetail() {
      this.$router.push({ name: "ticket-edit", query: { id: this.ticketId } });
    },
  },
};
</script>

<template>
  <AppDialog
    :open="open"
    :title="
      isNew
        ? $t('event.edit.tickets.dialog.titleNew')
        : $t('event.edit.tickets.dialog.titleEdit')
    "
    :subtitle="eventName"
    icon="mdi-ticket-outline"
    :busy="saving"
    data-test="event-ticket-dialog"
    @close="$emit('close')"
  >
    <p class="text-body-2 text--secondary">
      {{ $t("event.edit.tickets.dialog.intro") }}
    </p>
    <v-progress-linear v-if="loading" indeterminate color="primary" />
    <v-form v-else ref="form" @submit.prevent="save">
      <v-text-field
        v-model="form.title"
        :label="$t('event.edit.tickets.dialog.name') + ' *'"
        :rules="rules.title"
        outlined
        dense
        autofocus
        data-test="ticket-title"
      />
      <v-row dense>
        <v-col cols="12" sm="6">
          <v-text-field
            v-model="form.amount"
            :label="$t('event.edit.tickets.dialog.amount')"
            :hint="
              maxAttendees
                ? $t('event.edit.tickets.dialog.amountHint', {
                    max: maxAttendees,
                  })
                : ''
            "
            :rules="rules.amount"
            type="number"
            min="1"
            :max="maxAttendees || undefined"
            persistent-hint
            outlined
            dense
            data-test="ticket-amount"
          />
        </v-col>
        <v-col cols="12" sm="6">
          <v-text-field
            v-model="form.price"
            :label="$t('event.edit.tickets.dialog.price')"
            :hint="priceHint"
            :rules="priceLocked ? [] : rules.price"
            :disabled="priceLocked"
            suffix="€"
            inputmode="decimal"
            persistent-hint
            outlined
            dense
            data-test="ticket-price"
          />
        </v-col>
      </v-row>
    </v-form>
    <v-alert
      v-if="failed"
      type="error"
      text
      dense
      class="mt-4 mb-0"
      data-test="ticket-failed"
    >
      {{ $t("event.edit.tickets.dialog.failed") }}
    </v-alert>

    <template #actions-start>
      <v-btn
        v-if="!isNew"
        text
        color="primary"
        :disabled="saving"
        data-test="ticket-detail"
        @click="openDetail"
      >
        <v-icon small left>mdi-open-in-new</v-icon>
        {{ $t("event.edit.tickets.dialog.detail") }}
      </v-btn>
    </template>
    <template #actions>
      <v-btn text :disabled="saving" @click="$emit('close')">
        {{ $t("actions.cancel") }}
      </v-btn>
      <v-btn
        color="primary"
        depressed
        :loading="saving"
        :disabled="loading || !loaded || saving"
        data-test="ticket-save"
        @click="save"
      >
        {{ $t("actions.save") }}
      </v-btn>
    </template>
  </AppDialog>
</template>
