<template>
  <FormLayout v-if="!isLoading">
    <router-view></router-view>
    <template #sidebar>
      <multi-stepper :structure="stepperMenu" :updateEvent="!!form.id" />
      <div class="event-listing mt-10" data-test="event-listing">
        <OfferListingSwitches
          :is-public="form.isPublic === true"
          :is-listed-in-catalog="form.isListedInCatalog === true"
          :tenant-id="form.tenantId || tenantId || null"
          :disabled="!allowPublic"
          @patch="patchListing"
        />
      </div>
      <div class="event-review">
        <p
          v-if="publicationWishHint"
          class="text-caption text--secondary mt-2 mb-0"
          data-test="publication-wish-hint"
        >
          <v-icon small class="mr-1">mdi-information-outline</v-icon>
          {{ $t(publicationWishHint) }}
        </p>
        <OfferReviewPanel
          class="mt-4"
          :tenant-id="form.tenantId || tenantId"
          :offer-type="offerType"
          :offer-id="form.id"
          :review="review"
          :is-public="wantsPublication"
          :supervision-level="supervisionLevel"
          @update:review="setReview"
        />
      </div>
      <template v-if="formHasChanged">
        <v-btn
          class="mt-10"
          color="primary"
          elevation="2"
          rounded
          :disabled="!participationLinkValid || !!locationRefusal"
          data-test="event-save"
          @click="submitForm"
          >Änderungen übernehmen</v-btn
        >
        <p
          v-if="!participationLinkValid"
          class="event-hint text-caption error--text mt-2 mb-0"
          data-test="participation-link-hint"
        >
          {{ $t("event.participation-link.missing") }}
        </p>
        <p
          v-if="locationRefusal"
          class="event-save-refusal text-caption error--text mt-2 mb-0"
          data-test="location-refusal"
        >
          {{ $t(locationRefusal) }}
        </p>
      </template>
    </template>
  </FormLayout>
</template>

<script>
import FormLayout from "@/layouts/Form.vue";
import MultiStepper from "@/components/MultiStepper";
import { required, email, max } from "vee-validate/dist/rules";
import { extend, setInteractionMode } from "vee-validate";
import { mapActions, mapGetters } from "vuex";
import ApiEventService from "@/services/api/ApiEventService";
import ApiReviewService from "@/services/api/ApiReviewService";
import ToastService from "@/services/ToastService";
import OfferListingSwitches from "@/components/Publication/OfferListingSwitches.vue";
import OfferReviewPanel from "@/components/Supervision/OfferReviewPanel.vue";
import { publicationWishHintKey } from "@/utils/offerReview";
import { OFFER_TYPES } from "@/utils/supervision";
import { hasValidParticipationLink } from "@/utils/eventParticipationLink";

setInteractionMode("eager");

extend("required", {
  ...required,
  message: "{_field_} muss ausgefüllt sein.",
});

extend("email", {
  ...email,
  message: "E-Mail ist ungültig.",
});

extend("max", {
  ...max,
  message:
    "{_field_} Die Anzahl an Zeichen darf nicht größer als {length} sein.",
});

export default {
  components: {
    FormLayout,
    MultiStepper,
    OfferListingSwitches,
    OfferReviewPanel,
  },

  data() {
    return {
      stepperMenu: [
        {
          routeName: "event-create-information",
        },
        {
          routeName: "event-create-event-location",
        },
        {
          routeName: "event-create-organizer",
        },
        {
          routeName: "event-create-attendees",
        },
        {
          routeName: "event-create-agenda",
        },
        {
          routeName: "event-create-attachments",
        },
        {
          routeName: "event-create-images",
        },
      ],
      formHasChanged: false,
      allowPublic: true,
      offerType: OFFER_TYPES.EVENT,
    };
  },

  computed: {
    ...mapGetters({
      form: "events/form",
      review: "events/review",
      isLoading: "loading/isLoading",
      tenantId: "tenants/currentTenantId",
      supervisionLevel: "tenants/currentSupervisionLevel",
      locationRefusal: "events/locationRefusal",
      wantsPublication: "events/wantsPublication",
    }),
    publicationWishHint() {
      return publicationWishHintKey(this.supervisionLevel);
    },
    participationLinkValid() {
      return hasValidParticipationLink(this.form);
    },
    name() {
      return this.data;
    },
    isSimpleEvent() {
      return this.$route.name === "simple-event-creator";
    },
  },
  watch: {
    form: {
      handler(newVal, oldVal) {
        if (newVal.id && newVal.id === oldVal.id) {
          this.formHasChanged = true;
        }
      },
      deep: true,
    },
  },
  methods: {
    ...mapActions({
      clearForm: "events/clearForm",
      startLoading: "loading/start",
      stopLoading: "loading/stop",
      restoreFromApi: "events/restoreFromApi",
      updateValue: "events/updateForm",
      setReview: "events/setReview",
      locationSaved: "events/locationSaved",
      addToast: "toasts/add",
    }),
    /** A listing switch changed: `{ isPublic }` or `{ isListedInCatalog }`. */
    patchListing(change) {
      Object.entries(change).forEach(([field, value]) =>
        this.updateValue({ field, value })
      );
    },
    goBack() {
      // this.$router.go(-1);
      this.$router.push({ name: "events" });
    },
    fetchEvent(id) {
      this.startLoading("fetch-event");
      ApiEventService.getEvent(id)
        .then((response) => {
          const payload = response.data;
          delete payload._id;
          this.restoreFromApi(payload);
        })
        .finally(() => {
          this.stopLoading("fetch-event");
        });
    },
    prepareCreateForm() {
      // Clear all form fields
      this.clearForm();

      // Set default bookable type based on route meta settings
      // this.updateValue({ field: 'type', value: this.$router.currentRoute.meta.type });
    },
    initialize() {
      const eventId = this.$route.query.id;
      if (!_.isNil(eventId)) {
        this.fetchEvent(eventId);
      } else {
        this.prepareCreateForm();
      }
    },
    submitForm() {
      const location = this.form.location;
      ApiEventService.addEvent()
        .then(() => {
          this.locationSaved(location);
          return this.refreshReview();
        })
        .finally(() => {
          this.formHasChanged = false;
          this.addToast(
            ToastService.createToast("event.update.success", "success")
          );
        })
        .catch((error) => {
          this.addToast(
            ToastService.createToast("errors.something-wrong", "error")
          );
          console.log(error);
        });
    },
    /**
     * A save can move the review - the first publication wish submits the
     * event - but answers no body, so the status is read again. A failed
     * read leaves the save a success and the old status in place.
     */
    async refreshReview() {
      if (!this.form.id) return;
      try {
        this.setReview(
          await ApiReviewService.getReview(
            this.form.tenantId || this.tenantId,
            this.offerType,
            this.form.id
          )
        );
      } catch (error) {
        // The status stays as shown until the event is loaded again.
      }
    },
    async allowSetPublic() {
      const eventCountCheck = await ApiEventService.publicEventCountCheck();
      this.allowPublic =
        (eventCountCheck || this.wantsPublication) && !this.isSimpleEvent;
    },
  },

  mounted() {
    this.initialize();
    this.allowSetPublic();
  },
};
</script>

<style scoped>
/* The sidebar column sizes to its content; the review texts and the reasons
   a save is locked must not widen it. */
.event-listing,
.event-review,
.event-hint,
.event-save-refusal {
  max-width: 280px;
}
</style>
