<template>
  <AdminLayout :title="pageTitle" :hide-page-title="flowMode" scroll-body>
    <div class="event-edit" ref="contentCol" @focusout="touch">
      <v-progress-linear :active="isLoading" indeterminate color="primary" />

      <!-- An event that failed to load: its message instead of a form, so no
           other event's data shows under this id and nothing can be saved. -->
      <v-alert
        v-if="loadError"
        type="error"
        text
        class="mb-4"
        data-test="event-load-failed"
      >
        {{ $t(`event.edit.loadFailed.${loadError}`) }}
        <template v-if="loadError === 'error'" #append>
          <v-btn
            small
            text
            color="error"
            data-test="event-load-retry"
            @click="init()"
          >
            {{ $t("event.edit.loadFailed.retry") }}
          </v-btn>
        </template>
      </v-alert>

      <!-- The guided flow's bar stands in for the page title, the meta row
           and the publication band, as in the bookable editor. -->
      <FlowBar
        v-else-if="flowMode"
        :type-label="$t('event.flow.type')"
        :name="form.information.name || ''"
        :new-label="$t('event.flow.new')"
        :id="eventId"
        :steps-column="$vuetify.breakpoint.xl"
        @leave="leaveFlow"
        @copy-id="copyId"
      >
        <template #actions>
          <v-chip
            v-if="hasUnsavedChanges"
            color="warning"
            text-color="black"
            small
            label
          >
            {{ $t("bookable.edit.unsavedChanges") }}
          </v-chip>
        </template>
      </FlowBar>

      <!-- The simple page: a new event in its main cards, one below the
           other; the rest follows on its editing page. -->
      <v-alert
        v-else-if="simple"
        dense
        text
        color="primary"
        class="mb-4 text-body-2"
        data-test="event-simple-intro"
      >
        <v-icon small color="primary" class="mr-1">
          mdi-lightbulb-outline
        </v-icon>
        {{ $t("event.edit.simple.intro") }}
      </v-alert>

      <template v-else>
        <div class="event-edit__meta mb-2">
          <div class="event-edit__meta-info text--secondary">
            <v-tooltip v-if="eventId" bottom>
              <template v-slot:activator="{ on, attrs }">
                <span
                  class="event-edit__id"
                  v-bind="attrs"
                  v-on="on"
                  data-test="event-id"
                  @click="copyId"
                >
                  {{ $t("event.edit.id", { id: eventId }) }}
                  <v-icon x-small class="ml-1">mdi-content-copy</v-icon>
                </span>
              </template>
              <span>{{ $t("bookable.edit.copyId.tooltip") }}</span>
            </v-tooltip>
            <span v-else>{{ $t("event.edit.id", { id: "-" }) }}</span>
            <span class="mx-1">•</span>
            <span class="event-edit__meta-title">
              {{ form.information.name || $t("event.edit.untitled") }}
            </span>
          </div>
          <div class="event-edit__meta-actions">
            <v-btn
              small
              text
              color="primary"
              data-test="flow-enter"
              @click="enterFlow"
            >
              <v-icon left small>mdi-format-list-checks</v-icon>
              {{ $t("bookable.flow.enter") }}
            </v-btn>
            <v-chip
              v-if="hasUnsavedChanges"
              color="warning"
              text-color="black"
              small
              label
            >
              {{ $t("bookable.edit.unsavedChanges") }}
            </v-chip>
          </div>
        </div>

        <v-sheet class="mb-4 px-4 py-3 event-edit__band" rounded>
          <EventEditPublication
            :allow-public="allowPublic"
            :review="review"
            :supervision-level="supervisionLevel"
            :tenant-id="form.tenantId || tenantId"
            @update:review="setReview"
          />
        </v-sheet>

        <!-- Details to edit, or where the event stands: only for a saved
             event, as only that has tickets and bookings. -->
        <v-tabs
          v-if="eventId && loaded"
          :value="viewIndex"
          class="mb-4 event-edit__views"
          :grow="$vuetify.breakpoint.xsOnly"
          data-test="event-views"
          @change="setView"
        >
          <v-tab
            v-for="view in views"
            :key="view.key"
            :data-test="`event-view-${view.key}`"
          >
            <v-icon v-if="$vuetify.breakpoint.smAndUp" left small>
              {{ view.icon }}
            </v-icon>
            {{ $t(view.labelKey) }}
          </v-tab>
        </v-tabs>
      </template>

      <!-- The overview stays beside the management, as beside the editor. -->
      <div v-if="managementShown" class="event-edit__main">
        <EventManagement
          class="event-edit__manage"
          :event-id="eventId"
          @go="goTo"
        />
        <div v-if="$vuetify.breakpoint.lgAndUp" class="event-edit__overview">
          <EventEditOverview :issues="shownIssues" :tabs="tabs" @go="goTo" />
        </div>
      </div>

      <EventFlow
        v-else-if="flowMode && loaded"
        ref="flow"
        :is-new="!eventId"
        :issues="shownIssues"
        :in-progress="inProgress"
        :save-failed="flowSaveFailed"
        :allow-public="allowPublic"
        :review="review"
        :supervision-level="supervisionLevel"
        :tenant-id="form.tenantId || tenantId"
        @update:review="setReview"
        @save="save"
      />

      <div
        v-else-if="simple && loaded"
        class="event-edit__main"
        data-test="event-simple"
      >
        <div class="event-edit__editor" ref="editor">
          <component :is="tab.comp" v-for="tab in tabs" :key="tab.key" />
          <SectionCard
            id="event-section-visibility"
            icon="mdi-eye-outline"
            :title="$t('event.edit.cards.visibility')"
            :hint="$t('event.edit.visibility.hint')"
          >
            <EventEditPublication
              :allow-public="allowPublic"
              :review="review"
              :supervision-level="supervisionLevel"
              :tenant-id="form.tenantId || tenantId"
              @update:review="setReview"
            />
          </SectionCard>
        </div>

        <div v-if="$vuetify.breakpoint.lgAndUp" class="event-edit__overview">
          <EventEditOverview :issues="shownIssues" :tabs="tabs" @go="goTo" />
        </div>
      </div>

      <div v-else-if="loaded" class="event-edit__main">
        <div class="event-edit__nav">
          <EditorNav
            :tabs="navTabs"
            :active-key="activeTab"
            :sections="navSections"
            :alert-keys="tabsWithIssues"
            :alert-label="$t('event.edit.overview.missing')"
            :aria-label="$t('event.edit.nav.tabs')"
            :sections-aria-label="$t('event.edit.nav.sections')"
            @go="(tab, section) => goTo({ tab, section })"
          />
        </div>

        <div class="event-edit__editor" ref="editor">
          <BaseSection
            :title="$t(activeTabConfig.labelKey)"
            :icon="activeTabConfig.icon"
          />
          <keep-alive>
            <component :is="activeTabConfig.comp" :key="activeTab" />
          </keep-alive>
        </div>

        <div v-if="$vuetify.breakpoint.lgAndUp" class="event-edit__overview">
          <EventEditOverview :issues="shownIssues" :tabs="tabs" @go="goTo" />
        </div>
      </div>

      <!-- On „Veranstaltungsmanagement“ only while something is unsaved. -->
      <SaveBar
        v-if="
          !loadError && !flowMode && (!managementShown || hasUnsavedChanges)
        "
        :anchor-el="$refs.contentCol"
        :scroll-root="scrollRoot"
        :active="hasUnsavedChanges"
        :in-progress="inProgress"
        show-restore
        @submit="save"
        @cancel="onRestoreChanges"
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
import _ from "lodash";
import { mapActions, mapGetters } from "vuex";
import AdminLayout from "@/layouts/Admin.vue";
import BaseSection from "@/components/commons/BaseSection.vue";
import SectionCard from "@/components/commons/SectionCard.vue";
import EditorNav from "@/components/commons/EditorNav.vue";
import FlowBar from "@/components/commons/FlowBar.vue";
import SaveBar from "@/components/commons/SaveBar.vue";
import UnsavedChangesDialog from "@/components/commons/UnsavedChangesDialog.vue";
import unsavedChangesGuard from "@/mixins/unsavedChangesGuard";
import ApiEventService from "@/services/api/ApiEventService";
import { isOutOfReach } from "@/services/api/apiErrorMessage";
import ApiReviewService from "@/services/api/ApiReviewService";
import ToastService from "@/services/ToastService";
import { OFFER_TYPES } from "@/utils/supervision";
import {
  eventIssues,
  normalizedSchedules,
  REGISTRATION,
} from "@/utils/eventEditing";
import EventEditPublication from "@/components/Events/Edit/EventEditPublication.vue";
import EventEditOverview from "@/components/Events/Edit/EventEditOverview.vue";
import EventFlow from "@/components/Events/Edit/EventFlow.vue";
import EventManagement from "@/components/Events/Manage/EventManagement.vue";
import { isFlowMode, withMode } from "@/utils/bookableFlow";
import { EVENT_FORMATS } from "@/utils/eventParticipationLink";
import {
  EVENT_EDIT_TABS,
  SIMPLE_EVENT_TABS,
} from "@/components/Events/Edit/eventEditTabs";

// The two views of a saved event, as the tabs above the editor offer them.
const EVENT_VIEWS = Object.freeze([
  {
    key: "details",
    icon: "mdi-pencil-outline",
    labelKey: "event.edit.views.details",
  },
  {
    key: "management",
    icon: "mdi-account-multiple-check-outline",
    labelKey: "event.edit.views.management",
  },
]);

/**
 * The editing page of an event, laid out as the bookable editor: tabs left,
 * cards in the middle, the overview right, the publication band above and
 * the save bar below. Its guided flow (`EventFlow`) is a mode of the same
 * page, as the bookable editor's: a new event (no `?id=`) starts in it,
 * `?mode=flow` opens an existing one there (`isFlowMode`). The route
 * `simple-event-creator` (`meta.simpleEvent`) is its simple page: a new
 * event in the main cards only (`SIMPLE_EVENT_TABS`), one below the other.
 */
export default {
  name: "EventEdit",
  components: {
    AdminLayout,
    BaseSection,
    SectionCard,
    EditorNav,
    FlowBar,
    SaveBar,
    UnsavedChangesDialog,
    EventEditPublication,
    EventEditOverview,
    EventFlow,
    EventManagement,
  },
  mixins: [unsavedChangesGuard],
  provide() {
    return {
      eventEditIssues: this.issueState,
      eventEditSimple: () => this.simple,
      // What a card may ask of the page: whether there is something unsaved,
      // and a save that stays on the page (the tab „Tickets“).
      eventEditPage: {
        isDirty: () => this.hasUnsavedChanges,
        saveAndStay: () => this.save({ stay: true }),
        // A value of the event as last loaded or saved, by its path.
        stored: (path) =>
          _.get(JSON.parse(this.originalSnapshot || "{}"), path),
      },
    };
  },
  data() {
    return {
      tabs: this.$route.meta?.simpleEvent ? SIMPLE_EVENT_TABS : EVENT_EDIT_TABS,
      views: EVENT_VIEWS,
      isLoading: false,
      // Why the event failed to load (`out-of-reach` or `error`), else `null`.
      loadError: null,
      inProgress: false,
      originalSnapshot: null,
      // Counts the loads, so only the latest one - of a page not left -
      // fills the form.
      loads: 0,
      allowPublic: true,
      scrollRoot: null,
      // A save of the guided flow that failed: its message above the footer.
      flowSaveFailed: false,
      // What the cards read (`eventEditing`): the issues, each shown at its
      // field.
      issueState: { list: [] },
      // A new event marks a missing field once it was left (`touched`, its
      // `data-field`) or a save was tried (`saveTried`), not all at once.
      touched: [],
      saveTried: false,
    };
  },
  computed: {
    ...mapGetters({
      form: "events/form",
      review: "events/review",
      registrationMode: "events/registrationMode",
      locationRefusal: "events/locationRefusal",
      tenantId: "tenants/currentTenantId",
      supervisionLevel: "tenants/currentSupervisionLevel",
    }),
    eventId() {
      return this.$route.query.id || null;
    },
    /**
     * The simple page (`SIMPLE_EVENT_TABS`). It stays so once the event is
     * saved for a ticket and holds its id.
     */
    simple() {
      return this.$route.meta?.simpleEvent === true;
    },
    flowMode() {
      if (this.simple) return false;
      return isFlowMode({
        bookableId: this.eventId,
        mode: this.$route.query.mode,
      });
    },
    /**
     * The view of a saved event: „Veranstaltungsdetails“ (the editor) or
     * „Veranstaltungsmanagement“, as `?view=management`.
     */
    activeView() {
      return this.eventId && this.$route.query.view === "management"
        ? "management"
        : "details";
    },
    viewIndex() {
      return this.views.findIndex((view) => view.key === this.activeView);
    },
    /** The event is loaded (or new): its form may show. */
    loaded() {
      return !this.isLoading && !this.loadError;
    },
    managementShown() {
      return !this.flowMode && this.loaded && this.activeView === "management";
    },
    pageTitle() {
      if (this.simple) return this.$t("event.edit.title.simple");
      return this.$t(`event.edit.title.${this.eventId ? "edit" : "new"}`);
    },
    activeTab() {
      const tab = this.$route.query.tab;
      return this.tabs.some((t) => t.key === tab) ? tab : this.tabs[0].key;
    },
    activeIndex() {
      return this.tabs.findIndex((t) => t.key === this.activeTab);
    },
    /** The tabs and the sections of the open one, as the navigation shows them. */
    navTabs() {
      return this.tabs.map((t) => ({
        key: t.key,
        icon: t.icon,
        label: this.$t(t.labelKey),
      }));
    },
    navSections() {
      return this.activeTabConfig.sections.map((id) => ({
        id,
        label: this.$t(`event.edit.cards.${id}`),
      }));
    },
    activeTabConfig() {
      return this.tabs[this.activeIndex];
    },
    issues() {
      return eventIssues(this.form, {
        registration: this.registrationMode,
        locationRefusal: this.locationRefusal,
      });
    },
    /**
     * The issues shown at the fields, in the navigation and the overview: of
     * a saved event all; of a new one those of the fields left so far, all
     * after a save was tried. A save checks every issue (`issues`).
     */
    shownIssues() {
      if (this.form.id || this.saveTried) return this.issues;
      return this.issues.filter((issue) => this.touched.includes(issue.field));
    },
    tabsWithIssues() {
      return _.uniq(this.shownIssues.map((issue) => issue.tab));
    },
    hasUnsavedChanges() {
      if (this.isLoading || !this.originalSnapshot) return false;
      return this.snapshot() !== this.originalSnapshot;
    },
  },
  watch: {
    shownIssues: {
      immediate: true,
      handler(list) {
        this.issueState.list = list;
      },
    },
    eventId(id) {
      // A new event saved in place already holds its id: nothing to load.
      if (id && id === this.form.id) return;
      this.init();
    },
  },
  methods: {
    ...mapActions({
      clearForm: "events/clearForm",
      restoreFromApi: "events/restoreFromApi",
      updateForm: "events/updateForm",
      setReview: "events/setReview",
      locationSaved: "events/locationSaved",
      restoreStoredLocation: "events/restoreStoredLocation",
      addToast: "toasts/add",
    }),
    snapshot() {
      return JSON.stringify(_.omit(this.form, ["review"]));
    },
    /** A field left (`focusout`): its issue may show from now on. */
    touch(event) {
      const field = event.target?.closest?.("[data-field]")?.dataset.field;
      if (field && !this.touched.includes(field)) this.touched.push(field);
    },
    /**
     * Loads the event, or starts a new one. A load overtaken by a newer one,
     * or by leaving the page, changes neither the form nor the page.
     */
    async init() {
      const load = ++this.loads;
      this.isLoading = true;
      this.loadError = null;
      this.touched = [];
      this.saveTried = false;
      try {
        if (this.eventId) {
          const response = await ApiEventService.getEvent(this.eventId);
          if (load !== this.loads) return;
          const payload = response.data;
          delete payload._id;
          this.restoreFromApi(payload);
        } else {
          this.clearForm();
          // The contact person is optional here: a new event starts without
          // one and adds it with „Kontaktperson hinzufügen“.
          this.updateForm({
            parent: "eventOrganizer",
            field: "addContactPerson",
            value: false,
          });
        }
      } catch (error) {
        if (load !== this.loads) return;
        // Never the event loaded before under this id: the form is emptied.
        this.clearForm();
        this.loadError = isOutOfReach(error) ? "out-of-reach" : "error";
      } finally {
        if (load === this.loads) this.isLoading = false;
      }
      this.originalSnapshot = this.snapshot();
    },
    async checkPublicLimit() {
      try {
        this.allowPublic = Boolean(
          await ApiEventService.publicEventCountCheck()
        );
      } catch (error) {
        this.allowPublic = true;
      }
    },
    setView(index) {
      const view = this.views[index]?.key;
      if (!view || view === this.activeView) return;
      const query = { ...this.$route.query, view };
      if (view === "details") delete query.view;
      this.$router.replace({ query }).catch(() => {});
    },
    /**
     * Opens a tab of the details, and in it the field or section asked for,
     * once the tab shows.
     */
    async goTo({ tab, field = null, section = null }) {
      // The simple page shows every card at once: no tab to open.
      if (this.simple) {
        const first = this.tabs.find((t) => t.key === tab)?.sections[0];
        this.$nextTick(() => {
          if (field) this.revealField(field);
          else this.scrollToSection(section || first || tab);
        });
        return;
      }
      if ((tab && tab !== this.activeTab) || this.activeView !== "details") {
        const query = { ...this.$route.query, tab: tab || this.activeTab };
        delete query.view;
        await this.$router.replace({ query }).catch(() => {});
      }
      await this.$nextTick();
      if (field) this.revealField(field);
      else if (section) this.scrollToSection(section);
      else this.$refs.editor?.scrollIntoView({ block: "start" });
    },
    scrollToSection(section) {
      document
        .getElementById(`event-section-${section}`)
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    },
    revealField(field) {
      const el = this.$refs.editor?.querySelector(`[data-field="${field}"]`);
      if (!el) return;
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      const input = el.matches("input, textarea")
        ? el
        : el.querySelector("input, textarea");
      input?.focus({ preventScroll: true });
    },
    /**
     * Saves the event; `true` once it is saved. A new event leaves for the
     * event list - with `stay`, as the tab „Tickets“ asks before a ticket, it
     * stays on the page with the id the backend answers. A save while
     * another is under way is refused: a new event would be created twice.
     * Once the page is left or the form loaded anew, the answer changes
     * neither the form nor the page.
     */
    async save({ stay = false } = {}) {
      if (this.inProgress) return false;
      if (this.issues.length) {
        this.saveTried = true;
        const [first] = this.issues;
        if (this.flowMode) this.$refs.flow?.openIssue(first);
        else this.goTo({ tab: first.tab, field: first.field });
        this.addToast(ToastService.createToast("event.edit.refused", "error"));
        return false;
      }
      this.inProgress = true;
      this.flowSaveFailed = false;
      const load = this.loads;
      const current = () => load === this.loads;
      const isNew = !this.form.id;
      try {
        this.updateForm({
          field: "schedules",
          value: normalizedSchedules(this.form),
        });
        // An online event shows no location: one the backend would refuse
        // goes back to the stored one (`eventIssues` leaves it out).
        if (this.form.format === EVENT_FORMATS.ONLINE && this.locationRefusal) {
          this.restoreStoredLocation();
        }
        const location = this.form.location;
        // What is sent is what counts as saved, not a change made meanwhile.
        const sent = _.cloneDeep(_.omit(this.form, ["review"]));
        const response = await ApiEventService.addEvent(
          this.createsTicket({ isNew, stay })
        );
        if (!current()) return false;
        if (isNew && stay) {
          // The backend answers a creation with the event it created.
          const id = response?.data?.id;
          if (id) {
            this.updateForm({ field: "id", value: id });
            sent.id = id;
            this.locationSaved(location);
            await this.refreshReview();
            if (!current()) return false;
            this.originalSnapshot = JSON.stringify(sent);
            this.addToast(
              ToastService.createToast("event.create.success", "success")
            );
            await this.$router
              .replace({
                query: withMode({ ...this.$route.query, id }, this.flowMode),
              })
              .catch(() => {});
            return true;
          }
        }
        if (isNew) {
          this.addToast(
            ToastService.createToast("event.create.success", "success")
          );
          this.allowNavigation = true;
          this.clearForm();
          await this.$router.push({ name: "events" });
          return false;
        }
        this.locationSaved(location);
        await this.refreshReview();
        if (!current()) return false;
        this.originalSnapshot = JSON.stringify(sent);
        this.addToast(
          ToastService.createToast("event.update.success", "success")
        );
        // The flow of an existing event ends on its editing page, unless a
        // ticket waits for the save.
        if (this.flowMode && !stay) await this.leaveFlow();
        return true;
      } catch (error) {
        if (this.flowMode) this.flowSaveFailed = true;
        this.addToast(
          ToastService.createToast("errors.something-wrong", "error")
        );
        console.error(error);
        return false;
      } finally {
        this.inProgress = false;
      }
    },
    /**
     * Whether the save asks the backend for the automatic ticket
     * (`withTickets`): free, without an amount of its own, bookable. A new
     * event with registration in the portal gets it, unless the save is
     * for a ticket of its own („Ticket hinzufügen“, `stay`). An existing
     * event never does.
     */
    createsTicket({ isNew, stay }) {
      return isNew && !stay && this.registrationMode === REGISTRATION.PORTAL;
    },
    /**
     * A save can move the review (the first publication wish submits the
     * event) but answers no body, so the status is read again. A failed read
     * leaves the save a success and the old status in place.
     */
    async refreshReview() {
      if (!this.form.id) return;
      const load = this.loads;
      try {
        const review = await ApiReviewService.getReview(
          this.form.tenantId || this.tenantId,
          OFFER_TYPES.EVENT,
          this.form.id
        );
        // Not into a form loaded anew or a page left meanwhile.
        if (load === this.loads) this.setReview(review);
      } catch (error) {
        // The status stays as shown until the event is loaded again.
      }
    },
    enterFlow() {
      this.$router.replace({ query: withMode(this.$route.query, true) });
    },
    /** Back to the editing page; what the flow changed stays unsaved. */
    leaveFlow() {
      return this.$router
        .replace({ query: withMode(this.$route.query, false) })
        .catch(() => {});
    },
    async onRestoreChanges() {
      if (await this.confirmDiscardChanges()) await this.init();
    },
    async copyId() {
      try {
        await navigator.clipboard.writeText(this.eventId);
        this.addToast(
          ToastService.createToast("bookable.copyId.success", "success")
        );
      } catch (error) {
        this.addToast(
          ToastService.createToast(
            "bookable.copyId.errors.something-wrong",
            "error"
          )
        );
      }
    },
  },
  created() {
    this.init();
    this.checkPublicLimit();
  },
  mounted() {
    this.scrollRoot = this.$el.closest(".admin-page__body--scroll");
  },
  beforeDestroy() {
    // A load or save still under way no longer changes the form.
    this.loads += 1;
  },
};
</script>

<style>
/* The fields of the cards (`components/Events/Edit`), as the bookable
   editor's Grunddaten lay them out. Unscoped, under the page's class. */
.event-edit .event-edit__field {
  margin-bottom: var(--scb-space-5);
}

.event-edit .event-edit__field:last-child {
  margin-bottom: 0;
}

.event-edit .event-edit__label {
  display: flex;
  align-items: baseline;
  gap: var(--scb-space-2);
  margin-bottom: var(--scb-space-2);
  font-size: var(--scb-font-size-sm);
  font-weight: var(--scb-font-weight-semibold);
  color: var(--scb-text);
}

.event-edit .event-edit__required {
  font-size: var(--scb-font-size-xs);
  font-weight: normal;
  color: var(--scb-text-muted);
}

.event-edit .event-edit__hint {
  margin-top: var(--scb-space-1);
  padding: 0 var(--scb-space-3);
  font-size: var(--scb-font-size-xs);
  line-height: var(--scb-line-height-base);
  color: var(--scb-text-muted);
}

.event-edit .event-edit__hint--top {
  margin: calc(-1 * var(--scb-space-1)) 0 var(--scb-space-2);
  padding: 0;
}

.event-edit .event-edit__error {
  margin-top: var(--scb-space-1);
  font-size: var(--scb-font-size-xs);
  color: var(--v-error-base);
}

.event-edit .event-edit__summary,
.event-edit .event-edit__note {
  display: flex;
  align-items: center;
  gap: var(--scb-space-2);
  margin: 0;
  font-size: var(--scb-font-size-sm);
  color: var(--scb-text-muted);
}

.event-edit .event-edit__summary .v-icon,
.event-edit .event-edit__note .v-icon {
  color: inherit;
}

.event-edit .event-edit__choice {
  align-items: flex-start;
  margin-bottom: var(--scb-space-3) !important;
}
</style>

<style scoped>
.event-edit {
  display: flex;
  flex-direction: column;
}

.event-edit__meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--scb-space-2) var(--scb-space-4);
  min-width: 0;
}

.event-edit__meta-info {
  display: flex;
  align-items: center;
  min-width: 0;
}

.event-edit__meta-actions {
  display: flex;
  align-items: center;
  gap: var(--scb-space-2);
}

.event-edit__meta-title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.event-edit__id {
  display: inline-flex;
  align-items: center;
  padding: 2px var(--scb-space-1);
  border-radius: var(--scb-radius-control);
  cursor: pointer;
}

.event-edit__id:hover {
  background-color: var(--scb-hover-tint-strong);
}

.event-edit__views >>> .v-tab {
  text-transform: none;
  letter-spacing: normal;
  white-space: normal;
}

/* On a phone both tabs share the width, their words broken at the soft
   hyphen, instead of scrolling. */
@media (max-width: 599px) {
  .event-edit__views >>> .v-slide-group__prev,
  .event-edit__views >>> .v-slide-group__next {
    display: none;
  }

  .event-edit__views >>> .v-slide-group__content {
    flex: 1 1 auto;
    min-width: 0;
  }

  .event-edit__views >>> .v-tab {
    flex: 1 1 0;
    min-width: 0;
    padding: 0 var(--scb-space-2);
    line-height: var(--scb-line-height-tight);
  }
}

.event-edit__band {
  background-color: var(--scb-surface-raised) !important;
}

.event-edit__main {
  display: flex;
  align-items: flex-start;
  gap: var(--scb-gap-columns);
}

.event-edit__nav {
  flex: 0 0 auto;
  position: sticky;
  top: 0;
  max-height: calc(100vh - var(--scb-app-bar-height));
  overflow-x: hidden;
  overflow-y: auto;
}

.event-edit__editor {
  flex: 1 1 auto;
  min-width: 0;
  max-width: var(--scb-editor-width-max);
  padding-bottom: var(--scb-save-bar-clearance);
  scroll-margin-top: var(--scb-space-4);
}

.event-edit__manage {
  flex: 1 1 auto;
  min-width: 0;
  padding-bottom: var(--scb-save-bar-clearance);
}

.event-edit__overview {
  flex: 0 0 var(--scb-overview-width);
  max-width: var(--scb-overview-width-max);
  position: sticky;
  top: 0;
  max-height: calc(100vh - var(--scb-app-bar-height));
  overflow-x: hidden;
  overflow-y: auto;
}

@media (max-width: 959px) {
  .event-edit__main {
    flex-direction: column;
    align-items: stretch;
  }

  .event-edit__nav {
    position: static;
    max-height: none;
    overflow-y: hidden;
  }
}
</style>
