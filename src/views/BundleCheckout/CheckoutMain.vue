<template>
  <div>
    <v-container>
      <!-- ECCdigital/tickets#262: the offer is gone before the checkout
           opened; the words are the store front's. -->
      <v-alert
        v-if="bookableGone"
        type="error"
        icon="mdi-alert"
        border="left"
        elevation="2"
        data-test="bookable-gone"
      >
        {{ $t("checkout.bookable_not_found.message") }}
      </v-alert>
      <div v-else>
        <v-stepper
          v-if="!preventBooking && steps.length > 0"
          alt-labels
          elevation="0"
          class="mb-10"
          v-model="step"
        >
          <v-stepper-header>
            <template v-for="(_step, index) in steps">
              <v-stepper-step
                :key="`step-${index}`"
                :complete="stepComplete(index)"
                :step="index + 1"
                :rules="_step.rules"
              >
                {{ _step.title }}
              </v-stepper-step>
              <v-divider
                v-if="index < steps.length - 1"
                :key="index"
              ></v-divider>
            </template>
          </v-stepper-header>
        </v-stepper>
        <v-row>
          <v-col
            v-if="step < steps.length"
            :cols="12"
            :md="leadItem.bookable && !preventBooking ? 8 : 12"
          >
            <component
              :is="steps[step - 1].component"
              v-if="!loading"
              v-bind="currentStepProps"
              v-on="steps[step - 1].events"
            ></component>
          </v-col>
          <v-col v-if="leadItem.bookable && !preventBooking" class="col-md">
            <checkout-quick-summary
              v-if="!loading && leadItem.bookable"
              :lead-item="leadItem"
              :subsequent-items="subsequentItems"
              :time-begin="timeBegin"
              :time-end="timeEnd"
              :contact-details="contactDetails"
              :tenant="tenant"
              :coupon="coupon"
              :selected-payment-app="selectedPaymentApp"
              :trace="trace"
              :checkout-id="checkoutId"
              :final-check="step === steps.length"
              :me="me"
              :booking-discount-percent="
                step === steps.length ? 0 : leadItem.bookingDiscountPercent
              "
              :initial-book-without-discount="bookWithoutDiscount"
              :customer-upload-files="customerUploadFiles"
              :validating="runningChecks > 0"
              @back="previousPage()"
              @validate-items="validateItems()"
              @redeem-coupon="redeemCoupon"
              @remove-coupon="removeCoupon"
              @set-book-without-discount="setBookWithoutDiscount"
              @login-required="offerLogin"
              @customer-upload-refused="goToStep('checkout-contact-details')"
            ></checkout-quick-summary>
          </v-col>
        </v-row>
      </div>
    </v-container>
  </div>
</template>

<script>
import ApiAuthService from "@/services/api/ApiAuthService";
import ApiBookablesService from "@/services/api/ApiBookablesService";

import CheckoutQuickSummary from "@/views/BundleCheckout/CheckoutQuickSummary.vue";
import ApiCheckoutService from "@/services/api/ApiCheckoutService";
import CheckoutTimeSelector from "@/views/BundleCheckout/CheckoutTimeSelector.vue";
import AdditionalBookables from "@/views/BundleCheckout/AdditionalBookables.vue";
import CheckoutSignin from "@/views/BundleCheckout/CheckoutSignin.vue";
import CheckoutContactDetails from "@/views/BundleCheckout/CheckoutContactDetails.vue";
import ApiCouponService from "@/services/api/ApiCouponService";
import CheckoutNoPermission from "@/views/BundleCheckout/CheckoutNoPermission.vue";
import ApiTenantService from "@/services/api/ApiTenantService";
import CheckoutPaymentProvider from "@/views/BundleCheckout/CheckoutPaymentProvider.vue";
import CheckoutAmountSelector from "@/views/BundleCheckout/CheckoutAmountSelector.vue";
import { mapActions, mapGetters } from "vuex";
import ApiRolesService from "@/services/api/ApiRolesService";
import ToastService from "@/services/ToastService";
import { isTimeDependentBookable } from "@/utils/bookableBookingMode";
import { formatCheckoutValidationError } from "@/utils/checkoutErrors";
import { isOutOfReach } from "@/services/api/apiErrorMessage";
import { settleCheckoutItems } from "@/utils/checkoutCart";

export default {
  name: "CheckoutMain",

  components: {
    CheckoutPaymentProvider,
    CheckoutSignin,
    AdditionalBookables,
    CheckoutQuickSummary,
    CheckoutTimeSelector,
    CheckoutContactDetails,
    CheckoutNoPermission,
    CheckoutAmountSelector,
  },

  data() {
    return {
      checkoutId: null,
      steps: [],
      loading: true,
      trace: false,
      preventBooking: false,
      loginRequired: false,
      bookableGone: false,
      bookingPermission: true,
      step: null,
      me: null,
      tenant: null,
      leadItem: {
        bookableId: null,
        amount: null,
        bookable: null,
        valid: null,
        regularPriceEur: null,
        userPriceEur: null,
        regularGrossPriceEur: null,
        userGrossPriceEur: null,
        freeBookingAllowed: false,
        bookingDiscountPercent: 0,
      },
      subsequentItems: [],
      timeBegin: null,
      timeEnd: null,
      itemBookings: [],
      contactDetails: {
        name: null,
        company: null,
        isBusiness: null,
        mail: null,
        phone: null,
        street: null,
        zipCode: null,
        location: null,
        comment: null,
      },
      // The files of the upload fields "in the checkout" by field id;
      // they go with the checkout.
      customerUploadFiles: {},
      coupon: null,

      activePaymentApps: [],
      selectedPaymentApp: null,
      allowSeriesFlag: false,
      bookWithoutDiscount: false,
      // Price checks still waiting for their answer (ECCdigital/tickets#1303).
      runningChecks: 0,
      checkCount: 0,
      // The latest price check of each item, so an older one that answers
      // late does not overwrite it. Vue 2 does not observe a WeakMap.
      latestChecks: new WeakMap(),
    };
  },

  async mounted() {
    this.resetState();
    this.trace = this.$route.query.trace === "true";
    this.tenant = this.$route.query.tenant;
    this.leadItem.bookableId = this.$route.query.id;
    this.leadItem.amount = parseInt(this.$route.query.amount || 1);
    this.timeBegin = this.parseStringToTimestamp(this.$route.query.start);
    this.timeEnd = this.parseStringToTimestamp(this.$route.query.end);
    await this.init();
    // Back from a series refused for want of a sign-in (CheckoutGroupBooking).
    if (this.$route.query.login === "1") {
      await this.offerLogin({ series: true });
    }
    await this.fetchTenant();
  },

  methods: {
    ...mapActions({
      updateTenant: "tenants/update",
      addToast: "toasts/add",
      deleteUser: "user/delete",
    }),
    async init() {
      await this.fetchMe();
      await this.getCheckoutPermissions();
      await this.fetchLeadBookable();
      if (this.bookableGone) {
        this.loading = false;
        return;
      }
      await this.fetchSubsequentBookables();
      await this.validateItems();
      await this.fetchActivePaymentApps();
      await this.checkAllowSeries();
      this.steps = this.createSteps();
      this.step = 1;
      this.loading = false;
    },

    /**
     * The backend refused the completion for want of a sign-in
     * (ECCdigital/tickets#123): the session is read again. An offer that
     * needs a sign-in (`loginRequired`, from `requiresLogin` or a role) goes
     * back to the step „Anmeldung“, which offers the login. Any other goes on
     * as a guest (ECCdigital/tickets#110): its prices are checked again, and
     * the contact details, which the ended session had filled, come next.
     *
     * Back from a series (`series`), a series open to a role only needs the
     * sign-in as well; otherwise the checkout stays at its start.
     */
    async offerLogin({ series = false } = {}) {
      await this.fetchMe();
      if (
        series &&
        this.leadItem.bookable?.groupBooking?.permittedRoles?.length > 0
      ) {
        this.loginRequired = true;
      }
      if (!this.loginRequired) {
        if (series) {
          return;
        }
        await this.validateItems();
        this.steps = this.createSteps();
        this.goToStep("checkout-contact-details");
        return;
      }
      this.steps = this.createSteps();
      this.goToStep("checkout-signin");
    },

    goToStep(component) {
      this.step =
        this.steps.findIndex((step) => step.component === component) + 1;
    },

    goToGroupBooking() {
      this.$router.push({
        name: "checkout-group-booking",
        query: {
          tenant: this.tenant,
          id: this.leadItem.bookableId,
          // Its own amount, where an add-on sets it here.
          amount: this.leadItem.chosenAmount ?? this.leadItem.amount,
          timeBegin: this.timeBegin,
          timeEnd: this.timeEnd,
        },
      });
    },

    createSteps() {
      const permissionStep = {
        title: "Berechtigung",
        rules: [() => false],
        component: "checkout-no-permission",
        props: {
          tenant: this.tenant,
        },
        events: {
          "sign-out": this.init,
        },
      };

      // Unused login step - keeping for reference
      // const loginStep = {
      //   title: "Anmeldung",
      //   component: "checkout-signin",
      //   props: {
      //     tenantId: this.tenant,
      //     me: this.me,
      //     "show-back": false,
      //   },
      //   events: {
      //     "update-me": this.fetchMe,
      //     submit: this.nextPage,
      //     back: this.previousPage,
      //   },
      // };

      const loginRequiredStep = {
        title: "Anmeldung",
        component: "checkout-signin",
        props: {
          tenantId: this.tenant,
          me: this.me,
          "show-back": false,
          "show-submit-guest": false,
        },
        events: {
          "update-me": this.init,
          login: this.init,
          submit: this.nextPage,
        },
      };

      const contactDetailsStep = {
        title: "Kontaktdaten",
        component: "checkout-contact-details",
        props: {
          me: this.me,
          leadItem: this.leadItem,
          subsequentItems: this.subsequentItems,
          contactDetails: this.contactDetails,
        },
        events: {
          back: this.previousPage,
          submit: this.nextPage,
          "update:customer-upload-files": this.setCustomerUploadFiles,
        },
      };

      const timeSelectorStep = {
        title: "Buchungszeitraum",
        component: "checkout-time-selector",
        props: {
          leadItem: this.leadItem,
          subsequentItems: this.subsequentItems,
          timeBegin: this.timeBegin,
          timeEnd: this.timeEnd,
          amount: this.leadItem.amount,
          "show-back": false,
          "show-series": this.allowSeries,
        },
        events: {
          "booking-time-selected": this.setBookingTime,
          submit: this.nextPage,
          back: this.previousPage,
          "group-booking": this.goToGroupBooking,
        },
      };

      const amountStep = {
        title: "Anzahl",
        component: "checkout-amount-selector",
        props: {
          leadItem: this.leadItem,
          subsequentItems: this.subsequentItems,
        },
        events: {
          back: this.previousPage,
          submit: this.nextPage,
          "validate-items": this.validateItems,
        },
      };

      const additionalBookableOptions = {
        title: "Ergänzungen",
        component: "additional-bookables",
        props: {
          leadItem: this.leadItem,
          subsequentItems: this.subsequentItems,
          timeBegin: this.timeBegin,
          timeEnd: this.timeEnd,
        },
        events: {
          "item-selected": this.addSubsequentItem,
          "item-removed": this.removeSubsequentItem,
          back: this.previousPage,
          submit: this.nextPage,
        },
      };

      const paymentStep = {
        title: "Zahlungsmethode",
        component: "checkout-payment-provider",
        props: {
          activePaymentApps: this.activePaymentApps,
        },
        events: {
          back: this.previousPage,
          submit: this.setPaymentApp,
        },
      };

      let stepsToReturn = [];

      if (!this.bookingPermission) {
        stepsToReturn.push(permissionStep);
      }

      if (this.loginRequired || !this.bookingPermission) {
        stepsToReturn.push(loginRequiredStep);
        timeSelectorStep.props["show-back"] = true;
      }

      if (!this.loginRequired && this.bookingPermission) {
        timeSelectorStep.props["show-back"] = false;
      }

      if (isTimeDependentBookable(this.leadItem.bookable)) {
        stepsToReturn.push(timeSelectorStep);
      }

      if (this.leadItem.bookable?.priceType === "per-square-meter") {
        stepsToReturn.push(amountStep);
      }

      if (this.leadItem.bookable?.checkoutBookableIds?.length > 0) {
        stepsToReturn.push(additionalBookableOptions);
      }

      stepsToReturn.push(contactDetailsStep);

      if (this.shouldShowPaymentStep()) {
        stepsToReturn.push(paymentStep);
      }

      stepsToReturn.push({
        title: "Zusammenfassung",
      });

      return stepsToReturn;
    },

    async removeSubsequentItem(bookableId) {
      const index = this.subsequentItems.findIndex(
        (item) => item.bookableId === bookableId
      );
      if (index !== -1) {
        this.subsequentItems.splice(index, 1);
        await this.validateItems();
      }
    },

    shouldShowPaymentStep() {
      if (this.activePaymentApps.length <= 1 || !this.leadItem.bookable) {
        return false;
      }

      return [this.leadItem, ...this.subsequentItems].some(
        (item) => (item.userPriceEur ?? 0) > 0
      );
    },

    resetState() {
      this.loading = true;
      this.leadItem = {
        bookableId: null,
        amount: null,
        bookable: null,
        valid: null,
        regularPriceEur: null,
        userPriceEur: null,
        regularGrossPriceEur: null,
        userGrossPriceEur: null,
        freeBookingAllowed: false,
        bookingDiscountPercent: 0,
      };
      this.subsequentItems = [];
      this.timeBegin = null;
      this.timeEnd = null;
      this.itemBookings = [];
      this.contactDetails = {
        name: null,
        company: null,
        isBusiness: null,
        mail: null,
        phone: null,
        street: null,
        zipCode: null,
        location: null,
        comment: null,
      };
      this.coupon = null;
    },

    fillContactDetailsFromUser(user) {
      this.contactDetails.mail = user?.id || null;
      this.contactDetails.name =
        [user?.firstName, user?.lastName].filter(Boolean).join(" ") || null;
      this.contactDetails.phone = user?.phone || null;
      this.contactDetails.street = user?.address || null;
      this.contactDetails.zipCode = user?.zipCode || null;
      this.contactDetails.location = user?.city || null;
      this.contactDetails.company = user?.company || null;
    },

    clearContactDetailsUserFields() {
      this.contactDetails.mail = null;
      this.contactDetails.name = null;
      this.contactDetails.phone = null;
      this.contactDetails.street = null;
      this.contactDetails.zipCode = null;
      this.contactDetails.location = null;
      this.contactDetails.company = null;
    },

    async fetchMe() {
      try {
        const { data } = await ApiAuthService.me(true);
        this.me = data.user;
        this.fillContactDetailsFromUser(this.me);
      } catch (error) {
        if (error.response?.status === 401) {
          await this.deleteUser();
        }

        this.me = null;
        this.clearContactDetailsUserFields();
      }
    },

    async getCheckoutPermissions() {
      try {
        await ApiCheckoutService.getCheckoutPermissions(
          this.tenant,
          this.leadItem.bookableId
        );
        this.preventBooking = false;
        // A check that passes after a refused one - signed in anew with
        // another account - takes the refusal back.
        this.bookingPermission = true;
      } catch (error) {
        console.log("Error while checking checkout permissions", error);
        // `init` awaits this method, so an error without a response - a
        // network failure - must not throw here: it would leave the checkout
        // loading forever.
        this.preventBooking = true;
        this.loginRequired = error.response?.status === 401;
        // A bookable out of reach reads like a denied one: the customer may
        // not book it either way, and the permission step is what says so.
        this.bookingPermission = !isOutOfReach(error);
      }
    },

    async fetchLeadBookable() {
      try {
        const response = await ApiBookablesService.getPublicBookable(
          this.leadItem.bookableId,
          this.tenant
        );

        if (response.data.id) {
          this.leadItem.bookable = response.data;
          // A restriction to named persons is not public: the permission
          // check answers it (401, 403), and the booking itself.
          if (
            this.leadItem.bookable.permittedRoles?.length > 0 ||
            this.leadItem.bookable.requiresLogin
          ) {
            this.loginRequired = true;
          }
        }
      } catch (error) {
        this.leadItem.bookable = null;
        this.bookableGone = error?.response?.status === 404;
      }
    },

    async fetchBookable(bookableId) {
      const { data } = await ApiBookablesService.getPublicBookable(
        bookableId,
        this.tenant
      );
      return data;
    },

    async fetchSubsequentBookables() {
      try {
        for (const bookableItem of this.subsequentItems) {
          bookableItem.bookable = await this.fetchBookable(
            bookableItem.bookableId
          );
        }
      } catch (error) {
        this.subsequentItems.forEach((item) => (item.bookable = null));
      }
    },

    async validateItems() {
      const check = ++this.checkCount;
      this.runningChecks++;
      try {
        const incomplete = await settleCheckoutItems(
          this.leadItem,
          this.subsequentItems,
          this.fetchBookable
        );
        await this.runPriceCheck(check, incomplete);
      } finally {
        this.runningChecks--;
      }
    },

    // `incomplete`: the items whose mandatory add-on did not load.
    async runPriceCheck(check, incomplete) {
      for (let item of [this.leadItem, ...this.subsequentItems]) {
        // A newer check already took the item over.
        if (this.latestChecks.get(item) > check) continue;
        this.latestChecks.set(item, check);
        const isLatest = () => this.latestChecks.get(item) === check;
        if (
          isTimeDependentBookable(item.bookable) &&
          (this.timeBegin == null || this.timeEnd == null)
        ) {
          item.valid = null;
          delete item.error;
        } else {
          try {
            if (incomplete.has(item.bookableId)) {
              throw new Error("A mandatory add-on did not load");
            }
            const response = await ApiCheckoutService.validateCheckoutItem(
              this.tenant,
              item,
              this.timeBegin,
              this.timeEnd,
              this.coupon?.id,
              this.bookWithoutDiscount,
              this.checkoutId
            );

            if (response.status === 200 && isLatest()) {
              if (response.data.checkoutId) {
                this.checkoutId = response.data.checkoutId;
              }
              item.regularPriceEur = response.data.regularPriceEur;
              item.userPriceEur = response.data.userPriceEur;
              item.regularGrossPriceEur = response.data.regularGrossPriceEur;
              item.userGrossPriceEur = response.data.userGrossPriceEur;
              item.valid = true;
              item.freeBookingAllowed =
                response.data.freeBookingAllowed || false;
              item.bookingDiscountPercent =
                response.data.bookingDiscountPercent || 0;

              delete item.error;
            }
          } catch (error) {
            if (!isLatest()) {
              continue;
            }
            this.checkoutId =
              error.response?.data?.checkoutId || this.checkoutId || null;

            item.regularPriceEur = null;
            item.userPriceEur = null;
            item.regularGrossPriceEur = null;
            item.userGrossPriceEur = null;
            item.freeBookingAllowed = false;
            item.bookingDiscountPercent = 0;

            item.valid = false;
            item.error = formatCheckoutValidationError(error.response?.data);
          } finally {
            const previousStepCount = this.steps.length;

            this.steps = this.createSteps();

            this.adjustStepAfterRebuild(previousStepCount);
          }
        }
      }
    },

    async addSubsequentItem(item) {
      const bookableItem = {
        ...item,
        bookable: await this.fetchBookable(item.bookableId),
        regularPriceEur: null,
        userPriceEur: null,
        regularGrossPriceEur: null,
        userGrossPriceEur: null,
      };

      if (this.subsequentItems.find((i) => i.bookableId === item.bookableId)) {
        return;
      }

      this.subsequentItems.push(bookableItem);
      await this.validateItems();
    },

    async setBookingTime(event) {
      this.timeBegin = event.begin;
      this.timeEnd = event.end;
      await this.validateItems();
    },

    nextPage() {
      if (this.step < this.steps.length) {
        this.step++;
      }
    },

    previousPage() {
      if (this.step > 1) {
        this.step--;
      }
    },

    async redeemCoupon(code) {
      try {
        const coupon = await ApiCouponService.getCoupon(this.tenant, code);

        this.coupon = coupon.data;
        await this.addToast(
          ToastService.createToast("checkout.redeemCoupon.success", "success")
        );
      } catch (e) {
        if (e.response.status === 404) {
          this.coupon = null;
          await this.addToast(
            ToastService.createToast(
              "checkout.redeemCoupon.error.invalid-code",
              "error"
            )
          );
        } else {
          await this.addToast(
            ToastService.createToast(
              "checkout.redeemCoupon.error.unexpected-error",
              "error"
            )
          );
        }
      } finally {
        await this.validateItems();
      }
    },

    async removeCoupon() {
      this.coupon = null;
      await this.validateItems();
    },

    stepComplete(index) {
      return this.step > index + 1;
    },

    async fetchActivePaymentApps() {
      try {
        const response = await ApiTenantService.getTenantActivePaymentApps(
          this.tenant
        );
        this.activePaymentApps = response.data;

        if (this.activePaymentApps.length === 1) {
          this.selectedPaymentApp = this.activePaymentApps[0].id;
        }
      } catch (error) {
        console.log("Error while fetching active payment apps");
      }
    },
    setPaymentApp(app) {
      this.selectedPaymentApp = app;
      this.nextPage();
    },

    async fetchTenant() {
      try {
        const response = await ApiTenantService.getTenant(this.tenant);
        await this.updateTenant(response.data);
      } catch (error) {
        console.log("Error while fetching tenant");
      }
    },
    async checkAllowSeries() {
      this.allowSeriesFlag = false;

      const item = this.leadItem;
      if (
        !item?.bookable ||
        item.bookable.isBlockPeriodRelated ||
        !item.bookable.groupBooking?.enabled
      ) {
        return;
      }

      const permitted = item.bookable.groupBooking.permittedRoles;
      if (permitted.length === 0) {
        this.allowSeriesFlag = true;
        return;
      }

      try {
        const response = await ApiRolesService.getUserRolesByTenant(
          this.tenant,
          true
        );
        this.allowSeriesFlag = response.data.some((role) =>
          permitted.includes(role.id)
        );
      } catch (error) {
        console.log("Error while fetching user roles", error);
      }
    },
    async setBookWithoutDiscount(value) {
      this.bookWithoutDiscount = value;
      await this.validateItems();
    },
    setCustomerUploadFiles(files) {
      this.customerUploadFiles = files;
    },

    adjustStepAfterRebuild(previousStepCount) {
      const newStepCount = this.steps.length;

      if (this.step > newStepCount) {
        this.step = newStepCount;
      }

      if (
        this.step === previousStepCount &&
        newStepCount !== previousStepCount
      ) {
        this.step = newStepCount;
      }
    },

    parseStringToTimestamp(dateString) {
      const timestamp = parseInt(dateString);
      if (!isNaN(timestamp)) {
        return timestamp;
      }
      return null;
    },
  },

  watch: {
    async user() {
      try {
        await this.fetchMe();
        await this.validateItems();
      } catch (error) {
        this.me = null;
      }
    },
  },

  computed: {
    ...mapGetters({
      user: "user/getUser",
    }),
    allowSeries() {
      return this.allowSeriesFlag;
    },
    currentStepProps() {
      if (this.step && this.steps.length >= this.step) {
        const currentStep = this.steps[this.step - 1];

        if (currentStep.component === "checkout-no-permission") {
          return {
            tenantId: this.tenant,
          };
        } else if (currentStep.component === "checkout-signin") {
          return {
            tenantId: this.tenant,
            me: this.me,
            "show-back": false,
            "show-submit-guest": false,
          };
        } else if (currentStep.component === "checkout-contact-details") {
          return {
            me: this.me,
            leadItem: this.leadItem,
            contactDetails: this.contactDetails,
            customerUploadFiles: this.customerUploadFiles,
          };
        } else if (currentStep.component === "checkout-time-selector") {
          const props = {
            leadItem: this.leadItem,
            subsequentItems: this.subsequentItems,
            timeBegin: this.timeBegin,
            timeEnd: this.timeEnd,
            amount: this.leadItem.amount,
            "show-series": this.allowSeries,
            "show-back": false,
          };

          currentStep.props["show-back"] = !(
            !this.loginRequired && this.bookingPermission
          );

          return props;
        } else if (currentStep.component === "checkout-amount-selector") {
          return {
            leadItem: this.leadItem,
            subsequentItems: this.subsequentItems,
          };
        } else if (currentStep.component === "additional-bookables") {
          return {
            leadItem: this.leadItem,
            subsequentItems: this.subsequentItems,
            timeBegin: this.timeBegin,
            timeEnd: this.timeEnd,
          };
        } else if (currentStep.component === "checkout-payment-provider") {
          return {
            activePaymentApps: this.activePaymentApps,
          };
        }
        return currentStep.props || {};
      }
      return {};
    },
  },
};
</script>

<style scoped></style>
