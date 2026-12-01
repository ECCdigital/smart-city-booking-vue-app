<template>
  <div class="pb-10">
    <v-form ref="form" v-model="valid">
      <v-alert outlined v-if="isRestrictedBookable && !user" color="warning">
        Sie können dieses Angebot nur buchen, wenn Sie angemeldet sind. Bitte
        melden Sie sich an oder registrieren Sie sich, um die Buchung
        abzuschließen.
      </v-alert>

      <div class="d-flex mb-5">
        <v-btn outlined small @click="back">
          <v-icon left small>mdi-arrow-left</v-icon>
          Zurück
        </v-btn>
        <v-spacer></v-spacer>
        <v-btn
          :disabled="isNextButtonDisabled"
          color="primary"
          class="px-10"
          small
          @click="submit"
        >
          Weiter
          <v-icon right small>mdi-arrow-right</v-icon>
        </v-btn>
      </div>

      <h2 class="mb-8">Kontaktinformationen</h2>

      <v-toolbar flat color="primary" dark class="mb-8">
        <div
          v-if="user"
          class="text-subtitle-1 d-flex align-center justify-center"
        >
          <v-icon left>mdi-account</v-icon>
          <div>
            Hallo, <strong> {{ user.firstName }} {{ user.lastName }}</strong>
          </div>
          <v-btn text small class="ml-1" @click="signOut(true)">Ändern</v-btn>
        </div>
        <div v-if="!user">Buchung als <strong>Gast</strong></div>

        <v-spacer></v-spacer>
        <v-btn v-if="user && !isRestrictedBookable" text @click="signOut(false)"
          >Als Gast fortfahren</v-btn
        >
        <v-btn v-if="!user" text @click="goToLogin"
          >Anmelden oder Registrieren</v-btn
        >
      </v-toolbar>

      <v-row>
        <v-col cols="12">
          <v-text-field
            prepend-icon="mdi-account"
            hide-details
            dense
            filled
            label="Vor- und Nachname*"
            :rules="validationRules.required"
            v-model="contactDetails.name"
          ></v-text-field>
        </v-col>
      </v-row>

      <v-row>
        <v-col cols="12">
          <v-text-field
            prepend-icon="mdi-domain"
            hide-details
            dense
            filled
            :label="companyLabel"
            v-model="contactDetails.company"
            :rules="companyRequired ? validationRules.required : []"
          ></v-text-field>
        </v-col>
      </v-row>

      <v-row>
        <v-col cols="12" sm="6">
          <v-text-field
            prepend-icon="mdi-email"
            hide-details
            dense
            filled
            label="E-Mail*"
            :rules="validationRules.mail"
            v-model="contactDetails.mail"
          ></v-text-field>
        </v-col>
        <v-col cols="12" sm="6">
          <v-text-field
            prepend-icon="mdi-phone"
            hide-details
            dense
            filled
            label="Telefon"
            v-model="contactDetails.phone"
          ></v-text-field>
        </v-col>
      </v-row>

      <v-row>
        <v-col cols="12">
          <v-text-field
            prepend-icon="mdi-home"
            hide-details
            dense
            filled
            label="Straße, Hausnummer*"
            :rules="validationRules.required"
            v-model="contactDetails.street"
          ></v-text-field>
        </v-col>
      </v-row>

      <v-row>
        <v-col cols="12" sm="6">
          <v-text-field
            prepend-icon="mdi-map-marker"
            hide-details
            dense
            filled
            label="PLZ*"
            :rules="validationRules.required"
            v-model="contactDetails.zipCode"
          ></v-text-field>
        </v-col>
        <v-col cols="12" sm="6">
          <v-text-field
            prepend-icon="mdi-city"
            hide-details
            dense
            filled
            label="Ort*"
            :rules="validationRules.required"
            v-model="contactDetails.location"
          ></v-text-field>
        </v-col>
      </v-row>

      <v-row>
        <v-col cols="12">
          <v-checkbox
            v-model="isBusiness"
            class="checkout-contact-details__business mt-0"
            hide-details
            dense
          >
            <template #label>
              <span class="d-inline-flex align-center">
                Geschäftliche Buchung
                <!-- The explanation sits in the tooltip; a click on the
                     icon does not toggle the checkbox. -->
                <v-tooltip top max-width="320">
                  <template #activator="{ on, attrs }">
                    <v-icon
                      small
                      class="ml-1"
                      aria-label="Für ein Unternehmen, einen Verein oder eine Behörde. Ohne Haken gilt die Buchung als privat."
                      v-bind="attrs"
                      v-on="on"
                      @click.stop.prevent
                      >mdi-help-circle-outline</v-icon
                    >
                  </template>
                  <span
                    >Für ein Unternehmen, einen Verein oder eine Behörde. Ohne
                    Haken gilt die Buchung als privat.</span
                  >
                </v-tooltip>
              </span>
            </template>
          </v-checkbox>
        </v-col>
      </v-row>

      <v-row>
        <v-col>
          <v-textarea
            filled
            prepend-icon="mdi-comment"
            :label="commentLabel"
            :placeholder="
              commentRequired
                ? 'Bitte geben Sie den Zweck oder die geplante Nutzung dieses Objekts an. Dieses Feld ist erforderlich.'
                : ''
            "
            hide-details
            dense
            :rules="commentRequired ? validationRules.required : []"
            v-model="contactDetails.comment"
          ></v-textarea>
        </v-col>
      </v-row>

      <v-divider class="mt-5"></v-divider>
      <span class="caption">* Pflichtfelder</span>

      <h2 v-if="hasDocuments" class="mt-10 mb-8">
        {{ $t("checkout.documents-title") }}
      </h2>

      <!-- Directly above the agreements. -->
      <checkout-group-customer-uploads
        v-if="uploadFields.length > 0 && groupMembers"
        class="mt-8"
        :fields="uploadFields"
        :members="groupMembers"
        :uploads="groupCustomerUploads"
        @update:uploads="$emit('update:group-customer-uploads', $event)"
      ></checkout-group-customer-uploads>
      <checkout-customer-uploads
        v-else-if="uploadFields.length > 0"
        :fields="uploadFields"
        :files="customerUploadFiles"
        @update:files="$emit('update:customer-upload-files', $event)"
      ></checkout-customer-uploads>

      <checkout-agreements
        v-if="leadItem && leadItem.bookable.attachments.length > 0"
        :agreements="leadItem.bookable.attachments"
        ref="checkoutAgreements"
      ></checkout-agreements>
    </v-form>
    <v-dialog v-model="showLogin" width="520">
      <div
        class="d-flex align-center justify-center pa-5"
        style="width: 520px; max-width: 100vw; background-color: white"
      >
        <LoginCard
          :tenant="tenant"
          @success="onSuccess"
          :sso-active="ssoActive"
          style="width: 520px; max-width: 100vw"
        ></LoginCard>
      </div>
    </v-dialog>
  </div>
</template>

<script>
import CheckoutAgreements from "@/views/BundleCheckout/CheckoutAgreements.vue";
import CheckoutCustomerUploads from "@/components/Checkout/CheckoutCustomerUploads.vue";
import CheckoutGroupCustomerUploads from "@/components/Checkout/CheckoutGroupCustomerUploads.vue";
import LoginCard from "@/components/Auth/LoginCard.vue";
import { mapActions, mapGetters } from "vuex";
import ApiAuthService from "@/services/api/ApiAuthService";
import { isBusinessBooking } from "@/utils/businessBooking";
import {
  checkoutUploadFieldsOfItems,
  missingCheckoutUploads,
  missingGroupCheckoutUploads,
} from "@/utils/customerUploads";

export default {
  name: "CheckoutContactDetails",
  components: {
    LoginCard,
    CheckoutAgreements,
    CheckoutCustomerUploads,
    CheckoutGroupCustomerUploads,
  },

  props: {
    leadItem: {
      type: Object,
      required: true,
    },
    /** The add-ons booked with the offer: their upload fields count too. */
    subsequentItems: {
      type: Array,
      default: () => [],
    },
    me: {
      type: Object,
    },
    contactDetails: {
      type: Object,
      required: true,
    },
    /**
     * The files of the upload fields "in the checkout" by field id;
     * `update:customer-upload-files`.
     */
    customerUploadFiles: {
      type: Object,
      default: () => ({}),
    },
    /**
     * The booking attempts of a series; null for
     * a single booking. With them the files are the group's,
     * `update:group-customer-uploads`.
     */
    groupMembers: {
      type: Array,
      default: null,
    },
    groupCustomerUploads: {
      type: Array,
      default: () => [],
    },
  },

  data() {
    return {
      showLogin: false,
      valid: true,

      validationRules: {
        required: [(v) => !!v || "Dieses Feld ist erforderlich"],
        mail: [
          (v) => !!v || "E-Mail ist erforderlich",
          (v) => /.+@.+\..+/.test(v) || "E-Mail muss gültig sein",
        ],
      },
    };
  },

  methods: {
    ...mapActions({
      deleteUser: "user/delete",
    }),
    onSuccess() {
      this.showLogin = false;
      this.contactDetails.name = this.user.firstName + " " + this.user.lastName;
      this.contactDetails.mail = this.user.id;
      this.contactDetails.company = this.user.company;
      this.contactDetails.phone = this.user.phone;
      this.contactDetails.street = this.user.address;
      this.contactDetails.zipCode = this.user.zipCode;
      this.contactDetails.location = this.user.city;
    },
    submit() {
      if (
        this.$refs.form.validate() &&
        (!this.$refs.checkoutAgreements ||
          this.$refs.checkoutAgreements.validate())
      ) {
        this.$emit("submit");
      }
    },

    back() {
      this.$emit("back");
    },
    goToLogin() {
      this.showLogin = true;
    },
    async signOut(showLogin) {
      try {
        await ApiAuthService.logout();
        await this.deleteUser();
        if (showLogin) {
          this.showLogin = true;
        }
      } catch (e) {
        console.error(e);
      }
    },
  },

  computed: {
    ...mapGetters({
      tenant: "tenants/currentTenant",
      instance: "instance/instance",
      user: "user/getUser",
    }),
    /**
     * Private or business booking: follows the company until the booker
     * sets the checkbox, then their choice.
     */
    isBusiness: {
      get() {
        return isBusinessBooking(this.contactDetails);
      },
      set(value) {
        this.$set(this.contactDetails, "isBusiness", Boolean(value));
      },
    },
    ssoActive() {
      return !!this.instance?.applications.find(
        (app) => app?.id === "keycloak" && app.active
      );
    },
    isNextButtonDisabled() {
      return (
        !this.valid ||
        (this.isRestrictedBookable && !this.user) ||
        this.missingUploads.length > 0
      );
    },
    /** The required upload fields still without a file. */
    missingUploads() {
      return this.groupMembers
        ? missingGroupCheckoutUploads(
            this.uploadFields,
            this.groupCustomerUploads,
            this.groupMembers.length
          )
        : missingCheckoutUploads(this.uploadFields, this.customerUploadFiles);
    },
    /** The fields of the offer and of its add-ons. */
    uploadFields() {
      return checkoutUploadFieldsOfItems([
        this.leadItem,
        ...this.subsequentItems,
      ]);
    },
    /** Whether the section „Dokumente“ has proofs or agreements to show. */
    hasDocuments() {
      const agreements = this.leadItem?.bookable?.attachments || [];
      return (
        this.uploadFields.length > 0 ||
        agreements.some((agreement) => agreement.show)
      );
    },
    commentRequired() {
      return this.leadItem.bookable.requiredFields?.includes("comment");
    },
    companyRequired() {
      return this.leadItem.bookable.requiredFields?.includes("company");
    },
    commentLabel() {
      return this.commentRequired
        ? "Hinweise zur Buchung*"
        : "Hinweise zur Buchung";
    },
    companyLabel() {
      return this.companyRequired ? "Firma*" : "Firma";
    },
    // By its roles alone: a restriction to named persons is not public,
    // the backend decides it at the permission check and the booking.
    isRestrictedBookable() {
      return this.leadItem.bookable.permittedRoles?.length > 0;
    },
  },
};
</script>

<style scoped lang="scss"></style>
