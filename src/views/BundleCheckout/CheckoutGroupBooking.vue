<template>
  <div style="max-width: 1400px; margin: auto">
    <v-container>
      <div>
        <v-stepper
          v-if="steps.length > 0"
          v-model="currentStep"
          alt-labels
          elevation="0"
          class="mb-10"
        >
          <v-stepper-header>
            <template v-for="(_step, index) in steps">
              <v-stepper-step
                v-if="currentStep"
                :key="`step-${index}`"
                :complete="stepComplete(index)"
                :step="index + 1"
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
          <v-col cols="12" :md="bookingAttempts.length === 0 ? 12 : 8">
            <component
              :is="steps[currentStep - 1]?.component"
              :progress="progress"
              :loading="loading"
              v-bind="steps[currentStep - 1]?.props"
              v-on="steps[currentStep - 1]?.events"
            ></component>
          </v-col>
          <v-col
            v-if="bookingAttempts.length > 0 && currentStep !== steps.length"
            cols="12"
            md="4"
          >
            <booking-sidebar
              :booking-attempts="bookingAttempts"
              :lead-item="leadItem"
              :subsequent-items="subsequentItems"
              @set-item-amount="setItemAmount"
              @remove-booking-attempt="removeBookingAttempt"
              @remove-subsequent-item="removeSubsequentItem"
            ></booking-sidebar>
          </v-col>
        </v-row>
      </div>
    </v-container>
  </div>
</template>

<script>
import ApiBookablesService from "@/services/api/ApiBookablesService";
import ApiCheckoutService from "@/services/api/ApiCheckoutService";
import ApiPaymentService from "@/services/api/ApiPaymentService";
import ApiAuthService from "@/services/api/ApiAuthService";
import ApiTenantService from "@/services/api/ApiTenantService";
import { continuesToProvider, payableBookings } from "@/utils/checkoutNextStep";
import CheckoutContactDetails from "@/views/BundleCheckout/CheckoutContactDetails.vue";
import { isBusinessBooking } from "@/utils/businessBooking";
import CheckoutPaymentProvider from "@/views/BundleCheckout/CheckoutPaymentProvider.vue";
import CheckoutSeriesBooking from "@/views/BundleCheckout/CheckoutSeriesBooking.vue";
import CheckoutGroupBookingSummary from "@/views/BundleCheckout/CheckoutGroupBookingSummary.vue";
import AdditionalBookables from "@/views/BundleCheckout/AdditionalBookables.vue";
import { mapActions, mapGetters } from "vuex";
import ApiCouponService from "@/services/api/ApiCouponService";
import BookingSidebar from "@/views/BundleCheckout/BookingSidebar.vue";
import ToastService from "@/services/ToastService";
import { isTimeDependentBookable } from "@/utils/bookableBookingMode";
import { cartOfItems, settleCheckoutItems } from "@/utils/checkoutCart";
import {
  checkoutUploadErrorKey,
  checkoutUploadFieldsOfItems,
  checkoutUploadRefusalOf,
  formatsLabel,
} from "@/utils/customerUploads";
import {
  addressBlacklistedRefusal,
  formatCheckoutValidationError,
  getGroupCheckoutErrorToastKey,
  isLoginRefusal,
  LOGIN_REQUIRED_TOAST_KEY,
} from "@/utils/checkoutErrors";

export default {
  name: "CheckoutGroupBooking",
  components: {
    CheckoutContactDetails,
    CheckoutPaymentProvider,
    CheckoutSeriesBooking,
    CheckoutGroupBookingSummary: CheckoutGroupBookingSummary,
    AdditionalBookables,
    BookingSidebar,
  },
  data() {
    return {
      currentStep: 1,
      isSubmitting: false,
      // The instance's mail address of a refusal of the address on the
      // blacklist, null while there is none.
      blacklistRefusal: null,
      progress: {
        loading: false,
        percentage: 0,
      },
      // Price checks still waiting for their answer (ECCdigital/tickets#1303).
      runningChecks: 0,
      checkCount: 0,
      // The latest price check of each item, so an older one that answers
      // late does not overwrite it. Vue 2 does not observe a WeakMap.
      latestChecks: new WeakMap(),
      loading: false,
      leadItem: {
        bookableId: null,
        amount: null,
        bookable: null,
        valid: null,
        regularPriceEur: null,
        userPriceEur: null,
        regularGrossPriceEur: null,
        userGrossPriceEur: null,
      },
      tenantId: null,
      bookingAttempts: [],
      me: null,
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
      activePaymentApps: [],
      selectedPaymentApp: null,
      subsequentItems: [],
      // The files of the upload fields "in the checkout" of the series,
      // each for the bookings chosen; they go
      // with the group checkout.
      groupCustomerUploads: [],

      coupon: null,
      couponError: null,

      // First booking data
      dateBeginModel: null,
      dateEndModel: null,
      timeBeginModel: null,
      timeEndModel: null,

      // Series booking data
      startDateMenu: false,
      endDateMenu: false,
      seriesStartDate: null,
      seriesEndDate: null,
      seriesFrequency: "weekly",
      seriesInterval: 1,
      selectedWeekdays: [],
      frequencyOptions: [
        { text: "Wöchentlich", value: "weekly" },
        { text: "Monatlich", value: "monthly" },
      ],

      headers: [
        { text: "Startzeit", value: "timeBegin" },
        { text: "Endzeit", value: "timeEnd" },
        { text: "Preis", value: "price" },
        { text: "Buchbar", value: "valid" },
        { text: "Aktionen", value: "actions", sortable: false },
      ],
    };
  },
  computed: {
    ...mapGetters({
      user: "user/getUser",
    }),
    steps() {
      return this.createSteps();
    },
    selectedSeriesTimeBegin() {
      return this.bookingAttempts[0]?.timeBegin || null;
    },
    selectedSeriesTimeEnd() {
      return this.bookingAttempts[0]?.timeEnd || null;
    },
    /** The series as its times: a file of the group names its bookings by position. */
    seriesSignature() {
      return this.bookingAttempts
        .map((attempt) => `${attempt.timeBegin}-${attempt.timeEnd}`)
        .join(",");
    },
  },
  watch: {
    // A price check can add or drop the payment step: the customer stays on
    // the step they are on, or goes to the one in its place. A payment step
    // they passed without choosing a method takes them back.
    steps(steps, before) {
      const positionOf = (component) =>
        steps.findIndex((step) => step.component === component) + 1;
      const current = before[this.currentStep - 1]?.component;
      const position =
        positionOf(current) || Math.min(this.currentStep, steps.length);
      const payment = positionOf(CheckoutPaymentProvider);

      this.currentStep =
        payment && !this.selectedPaymentApp
          ? Math.min(position, payment)
          : position;
    },
    // Another series: the files chosen for the bookings of the old one go.
    seriesSignature() {
      this.groupCustomerUploads = [];
    },
  },
  methods: {
    ...mapActions({
      addToast: "toasts/add",
    }),
    createSteps() {
      const seriesBookingStep = {
        title: "Serie erstellen",
        component: CheckoutSeriesBooking,
        props: {
          leadItem: this.leadItem,
          bookingAttempts: this.bookingAttempts,
          dateBeginModel: this.dateBeginModel,
          dateEndModel: this.dateEndModel,
          timeBeginModel: this.timeBeginModel,
          timeEndModel: this.timeEndModel,
          firstBookingDate: this.seriesStartDate,
        },
        events: {
          back: this.backToSingleBooking,
          "generate-series-bookings": this.generateSeriesBookings,
          "remove-booking-attempt": this.removeBookingAttempt,
          "validate-and-continue": this.validateAndContinue,
          "change-booking-time": this.changeBookingTime,
        },
      };

      const additionalBookablesStep = {
        title: "Ergänzungen",
        component: AdditionalBookables,
        props: {
          leadItem: this.leadItem,
          subsequentItems: this.subsequentItems,
          timeBegin: this.selectedSeriesTimeBegin,
          timeEnd: this.selectedSeriesTimeEnd,
        },
        events: {
          back: () => this.currentStep--,
          submit: this.continueFromAdditionalBookables,
          "item-selected": this.addSubsequentItem,
          "item-removed": this.removeSubsequentItem,
        },
      };

      const contactDetailsStep = {
        title: "Kontaktdaten",
        component: CheckoutContactDetails,
        props: {
          leadItem: this.leadItem,
          subsequentItems: this.subsequentItems,
          me: this.me,
          contactDetails: this.contactDetails,
          groupMembers: this.bookingAttempts,
          groupCustomerUploads: this.groupCustomerUploads,
        },
        events: {
          back: () => this.currentStep--,
          submit: () => this.currentStep++,
          "update:group-customer-uploads": (uploads) => {
            this.groupCustomerUploads = uploads;
          },
        },
      };

      const paymentStep = {
        title: "Zahlungsmethode",
        component: CheckoutPaymentProvider,
        props: {
          activePaymentApps: this.activePaymentApps,
        },
        events: {
          back: () => this.currentStep--,
          submit: this.setPaymentApp,
        },
      };

      const summaryStep = {
        title: "Zusammenfassung",
        component: CheckoutGroupBookingSummary,
        props: {
          bookingAttempts: this.bookingAttempts,
          contactDetails: this.contactDetails,
          activePaymentApps: this.activePaymentApps,
          selectedPaymentApp: this.selectedPaymentApp,
          isSubmitting: this.isSubmitting,
          validating: this.runningChecks > 0,
          blacklistRefusal: this.blacklistRefusal,
          coupon: this.coupon,
          couponError: this.couponError,
        },
        events: {
          back: () => this.currentStep--,
          "perform-checkout": this.performGroupCheckout,
          "redeem-coupon": this.redeemCoupon,
          "remove-coupon": this.removeCoupon,
        },
      };

      const steps = [seriesBookingStep];

      if (this.leadItem.bookable?.checkoutBookableIds?.length > 0) {
        steps.push(additionalBookablesStep);
      }

      steps.push(contactDetailsStep);

      // The price of a refused date is open: no step less until it is known.
      if (
        this.activePaymentApps.length > 1 &&
        this.bookingAttempts.some(
          (attempt) => attempt.userPriceEur > 0 || attempt.valid === false
        )
      ) {
        steps.push(paymentStep);
      }

      steps.push(summaryStep);

      return steps;
    },

    createBookableItem(item) {
      return {
        bookableId: item.bookableId,
        amount: item.amount,
        bookable: item.bookable,
        valid: item.valid ?? null,
        regularPriceEur: item.regularPriceEur ?? null,
        userPriceEur: item.userPriceEur ?? null,
        regularGrossPriceEur: item.regularGrossPriceEur ?? null,
        userGrossPriceEur: item.userGrossPriceEur ?? null,
        mandatory: item.mandatory ?? false,
      };
    },

    /**
     * The amount of an item, for every date of the series: a whole number, as
     * the price check counts, from 1 up to the item's limit.
     */
    async setItemAmount(item, entry) {
      // Rendered first, or its field would go on showing an entry that is set
      // back to the amount before.
      item.amount = entry;
      await this.$nextTick();

      const { limit } = cartOfItems([
        this.leadItem,
        ...this.subsequentItems,
      ]).find(({ id }) => id === item.bookableId);
      const amount = Math.min(parseInt(entry, 10) || 1, limit.max ?? Infinity);
      item.amount = Math.max(1, Math.trunc(amount));

      await this.validateItems(this.bookingAttempts);
    },

    async removeSubsequentItem(bookableId) {
      const index = this.subsequentItems.findIndex(
        (item) => item.bookableId === bookableId
      );
      if (index !== -1) {
        this.subsequentItems.splice(index, 1);
      }

      await this.validateItems(this.bookingAttempts);
    },

    buildBookingAttemptBookableItems() {
      return [
        this.createBookableItem(this.leadItem),
        ...this.subsequentItems.map((item) => this.createBookableItem(item)),
      ];
    },

    /**
     * Adds the mandatory add-ons and sets the amounts as the backend books
     * them, in every date alike. An item a date has keeps its price. Returns
     * the ids of the items whose mandatory add-on did not load.
     */
    async settleItems(bookingAttempts) {
      const incomplete = await settleCheckoutItems(
        this.leadItem,
        this.subsequentItems,
        this.fetchBookable
      );
      for (const attempt of bookingAttempts) {
        attempt.bookableItems = [this.leadItem, ...this.subsequentItems].map(
          (item) => {
            const existing = attempt.bookableItems.find(
              ({ bookableId }) => bookableId === item.bookableId
            );
            if (!existing) return this.createBookableItem(item);
            existing.amount = item.amount;
            existing.mandatory = item.mandatory ?? false;
            return existing;
          }
        );
      }
      return incomplete;
    },

    async fetchBookable(bookableId) {
      const { data } = await ApiBookablesService.getPublicBookable(
        bookableId,
        this.tenantId
      );
      return data;
    },

    async continueFromAdditionalBookables() {
      if (this.bookingAttempts.length > 0) {
        await this.validateItems(this.bookingAttempts);
      }

      this.currentStep++;
    },

    async addSubsequentItem(item) {
      const bookable = await this.fetchBookable(item.bookableId);
      if (this.subsequentItems.some((i) => i.bookableId === item.bookableId)) {
        return;
      }

      const bookableItem = {
        ...item,
        bookable,
        valid: null,
        regularPriceEur: null,
        userPriceEur: null,
        regularGrossPriceEur: null,
        userGrossPriceEur: null,
      };

      this.subsequentItems.push(bookableItem);
      await this.validateItems(this.bookingAttempts);
    },

    async redeemCoupon(code) {
      try {
        const response = await ApiCouponService.getCoupon(this.tenant, code);
        if (response.data.type !== "percentage") {
          this.couponError =
            "Sie können nur Rabattcodes mit einem Nachlass in Prozent verwenden.";
        } else {
          this.couponError = null;
          this.coupon = response.data;
          await this.addToast(
            ToastService.createToast("checkout.redeemCoupon.success", "success")
          );
        }
      } catch (e) {
        if (e.response.status === 404) {
          this.couponError = "Der eingegebene Rabattcode ist ungültig.";
          await this.addToast(
            ToastService.createToast(
              "checkout.redeemCoupon.error.invalid-code",
              "error"
            )
          );
        } else {
          this.couponError =
            "Beim Einlösen des Rabattcodes ist ein Fehler aufgetreten. Bitte versuchen Sie es später erneut.";
          await this.addToast(
            ToastService.createToast(
              "checkout.redeemCoupon.error.unexpected-error",
              "error"
            )
          );
        }
      } finally {
        await this.validateItems(this.bookingAttempts);
      }
    },

    async removeCoupon() {
      this.coupon = null;
      await this.validateItems(this.bookingAttempts);
    },

    stepComplete(index) {
      return this.currentStep > index + 1;
    },

    backToSingleBooking() {
      this.$router.push({
        name: "checkout",
        query: {
          id: this.leadItem.bookableId,
          tenant: this.tenantId,
        },
      });
    },

    /**
     * Back to the single checkout, which offers the sign-in (`login=1`,
     * ECCdigital/tickets#123) and keeps the time of the first booking. The
     * series itself is set up again after the sign-in.
     */
    backToSignIn() {
      const { timeBegin, timeEnd } = this.$route.query;
      this.$router.push({
        name: "checkout",
        query: {
          id: this.leadItem.bookableId,
          tenant: this.tenantId,
          login: "1",
          ...(timeBegin && timeEnd ? { start: timeBegin, end: timeEnd } : {}),
        },
      });
    },

    async generateSeriesBookings(data) {
      this.bookingAttempts = [];

      this.seriesStartDate = data.seriesStartDate;
      this.seriesEndDate = data.seriesEndDate;
      this.seriesFrequency = data.seriesFrequency;
      this.seriesInterval = data.seriesInterval;
      this.selectedWeekdays = data.selectedWeekdays;

      const monthlyOptions = {};
      if (data.seriesFrequency === "monthly") {
        monthlyOptions.monthlyOptionType = data.monthlyOptionType;

        if (data.monthlyOptionType === "day") {
          monthlyOptions.selectedDayOfMonth = data.selectedDayOfMonth;
        } else if (data.monthlyOptionType === "weekday") {
          monthlyOptions.selectedWeekdayOption = data.selectedWeekdayOption;
          monthlyOptions.selectedWeekday = data.selectedWeekday;
        }
      }

      const startDate = new Date(this.seriesStartDate);
      const endDate = new Date(this.seriesEndDate);

      const firstBookingDate = new Date(this.seriesStartDate);
      const [firstHours, firstMinutes] = this.timeBeginModel
        .split(":")
        .map(Number);
      const [endHours, endMinutes] = this.timeEndModel.split(":").map(Number);

      const firstTimeBegin = new Date(this.dateBeginModel);
      firstTimeBegin.setHours(firstHours, firstMinutes, 0, 0);

      const firstTimeEnd = new Date(this.dateEndModel);
      firstTimeEnd.setHours(endHours, endMinutes, 0, 0);

      const attempts = [];

      const firstBookingAttempt = {
        bookableItems: this.buildBookingAttemptBookableItems(),
        timeBegin: firstTimeBegin.getTime(),
        timeEnd: firstTimeEnd.getTime(),
        regularPriceEur: null,
        userPriceEur: null,
        regularGrossPriceEur: null,
        userGrossPriceEur: null,
      };

      attempts.push(firstBookingAttempt);

      const dates = [];
      let currentDate = new Date(startDate);

      if (this.seriesFrequency === "weekly") {
        const start = new Date(startDate);
        const end = new Date(endDate);

        let current = new Date(start);

        while (current <= end) {
          const dayOfWeek = current.getDay();

          const daysSinceStart = Math.floor(
            (current.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)
          );
          const weeksSinceStart = Math.floor(daysSinceStart / 7);

          const isInCorrectWeek = weeksSinceStart % this.seriesInterval === 0;
          const isSelectedWeekday = this.selectedWeekdays.includes(dayOfWeek);

          if (isInCorrectWeek && isSelectedWeekday) {
            dates.push(new Date(current));
          }

          current.setDate(current.getDate() + 1);
        }
      } else if (this.seriesFrequency === "monthly") {
        while (currentDate <= endDate) {
          if (currentDate.toDateString() !== firstBookingDate.toDateString()) {
            dates.push(new Date(currentDate));
          }
          currentDate.setMonth(currentDate.getMonth() + this.seriesInterval);

          if (monthlyOptions.monthlyOptionType === "day") {
            currentDate.setDate(1);

            const lastDayOfMonth = new Date(
              currentDate.getFullYear(),
              currentDate.getMonth() + 1,
              0
            ).getDate();

            const day = monthlyOptions.selectedDayOfMonth;
            currentDate.setDate(Math.min(day, lastDayOfMonth));
          } else if (monthlyOptions.monthlyOptionType === "weekday") {
            const year = currentDate.getFullYear();
            const month = currentDate.getMonth();
            const option = monthlyOptions.selectedWeekdayOption;
            const weekday = monthlyOptions.selectedWeekday;

            const next = this.getNthWeekdayOfMonth(
              year,
              month,
              weekday,
              option
            );
            if (next) {
              currentDate = next;
            } else {
              const lastDay = new Date(year, month + 2, 0);
              currentDate = lastDay;
            }
          }
        }
      }

      const dateOffset =
        new Date(this.dateEndModel).getDate() -
        new Date(this.dateBeginModel).getDate();

      for (const date of dates) {
        const timeBegin = new Date(date);
        timeBegin.setHours(firstHours, firstMinutes, 0, 0);

        const timeEnd = new Date(date);
        timeEnd.setDate(timeEnd.getDate() + dateOffset);
        timeEnd.setHours(endHours, endMinutes, 0, 0);

        const bookingAttempt = {
          bookableItems: this.buildBookingAttemptBookableItems(),
          timeBegin: timeBegin.getTime(),
          timeEnd: timeEnd.getTime(),
          regularPriceEur: null,
          userPriceEur: null,
          regularGrossPriceEur: null,
          userGrossPriceEur: null,
        };
        attempts.push(bookingAttempt);
      }

      const uniqueAttempts = new Map();
      for (const attempt of attempts) {
        const key = `${attempt.timeBegin}-${attempt.timeEnd}`;
        if (!uniqueAttempts.has(key)) {
          uniqueAttempts.set(key, attempt);
        }
      }

      this.progress.loading = true;
      await this.validateItems(Array.from(uniqueAttempts.values()));
      this.progress.loading = false;
      this.bookingAttempts = Array.from(uniqueAttempts.values());
    },

    getNthWeekdayOfMonth(year, month, weekday, n) {
      if (n === "last") {
        const lastDay = new Date(year, month + 1, 0);
        const offset = (lastDay.getDay() - weekday + 7) % 7;
        return new Date(year, month, lastDay.getDate() - offset);
      }
      const ordinal = { first: 1, second: 2, third: 3, fourth: 4 }[n];
      const firstOfMonth = new Date(year, month, 1);
      const firstDow = firstOfMonth.getDay();
      const delta = (weekday - firstDow + 7) % 7;
      const day = 1 + delta + (ordinal - 1) * 7;
      const lastDate = new Date(year, month + 1, 0).getDate();
      if (day > lastDate) return null;
      return new Date(year, month, day);
    },

    async fetchMe() {
      try {
        const { data } = await ApiAuthService.me(true);
        this.me = data.user;
        this.contactDetails.mail = this.me.id;
        this.contactDetails.name = this.me.firstName + " " + this.me.lastName;
        this.contactDetails.phone = this.me.phone;
        this.contactDetails.street = this.me.address;
        this.contactDetails.zipCode = this.me.zipCode;
        this.contactDetails.location = this.me.city;
        this.contactDetails.company = this.me.company;
      } catch (error) {
        this.me = null;
      }
    },

    async fetchLeadBookable() {
      try {
        const response = await ApiBookablesService.getPublicBookable(
          this.leadItem.bookableId,
          this.tenantId
        );

        if (response.data.id) {
          this.leadItem.bookable = response.data;
          if (this.leadItem.bookable.permittedRoles?.length > 0) {
            this.loginRequired = true;
          }
        }
      } catch (error) {
        this.leadItem.bookable = null;
      }
    },

    async fetchActivePaymentApps() {
      try {
        const response = await ApiTenantService.getTenantActivePaymentApps(
          this.tenantId
        );
        this.activePaymentApps = response.data;

        if (this.activePaymentApps.length === 1) {
          this.selectedPaymentApp = this.activePaymentApps[0].id;
        }
      } catch (error) {
        console.log("Error while fetching active payment apps");
      }
    },

    removeBookingAttempt(index) {
      this.bookingAttempts.splice(index, 1);
    },

    async validateAndContinue() {
      this.loading = true;

      const allValid = this.bookingAttempts.every((attempt) =>
        attempt.bookableItems.every((item) => item.valid)
      );
      this.loading = false;

      if (allValid) {
        this.currentStep++;
      }
    },

    setPaymentApp(app) {
      this.selectedPaymentApp = app;
      this.currentStep++;
    },

    async validateItems(bookingAttempts) {
      const check = ++this.checkCount;
      this.runningChecks++;
      try {
        const incomplete = await this.settleItems(bookingAttempts);
        await this.runPriceCheck(bookingAttempts, check, incomplete);
      } finally {
        this.runningChecks--;
      }
    },

    async runPriceCheck(bookingAttempts, check, incomplete) {
      this.progress.percentage = 0;
      const totalBookableItems = bookingAttempts.reduce(
        (sum, bookingAttempt) => sum + bookingAttempt.bookableItems.length,
        0
      );

      // A copy: a date removed meanwhile must not make the next one be skipped.
      for (const bookingAttempt of [...bookingAttempts]) {
        for (const item of bookingAttempt.bookableItems) {
          // A newer check already took the item over.
          if (this.latestChecks.get(item) > check) continue;
          this.latestChecks.set(item, check);
          const isLatest = () => this.latestChecks.get(item) === check;
          if (
            isTimeDependentBookable(item.bookable) &&
            (bookingAttempt.timeBegin == null || bookingAttempt.timeEnd == null)
          ) {
            item.valid = null;
            delete item.error;
          } else {
            try {
              if (incomplete.has(item.bookableId)) {
                throw new Error("A mandatory add-on did not load");
              }
              const response = await ApiCheckoutService.validateCheckoutItem(
                this.tenantId,
                item,
                bookingAttempt.timeBegin,
                bookingAttempt.timeEnd,
                this.coupon?.id
              );
              if (response.status === 200 && isLatest()) {
                item.regularPriceEur = response.data.regularPriceEur;
                item.userPriceEur = response.data.userPriceEur;
                item.regularGrossPriceEur = response.data.regularGrossPriceEur;
                item.userGrossPriceEur = response.data.userGrossPriceEur;
                item.valid = true;
                delete item.error;
              }
            } catch (error) {
              if (!isLatest()) {
                continue;
              }
              item.regularPriceEur = null;
              item.userPriceEur = null;
              item.regularGrossPriceEur = null;
              item.userGrossPriceEur = null;

              item.valid = false;
              item.error = formatCheckoutValidationError(error.response?.data);
            } finally {
              this.progress.percentage += totalBookableItems
                ? 100 / totalBookableItems
                : 0;
            }
          }
        }

        bookingAttempt.valid = bookingAttempt.bookableItems.every(
          (item) => item.valid
        );
        bookingAttempt.regularPriceEur = bookingAttempt.bookableItems.reduce(
          (sum, item) => sum + (item.regularPriceEur || 0),
          0
        );
        bookingAttempt.userPriceEur = bookingAttempt.bookableItems.reduce(
          (sum, item) => sum + (item.userPriceEur || 0),
          0
        );
        bookingAttempt.regularGrossPriceEur =
          bookingAttempt.bookableItems.reduce(
            (sum, item) => sum + (item.regularGrossPriceEur || 0),
            0
          );
        bookingAttempt.userGrossPriceEur = bookingAttempt.bookableItems.reduce(
          (sum, item) => sum + (item.userGrossPriceEur || 0),
          0
        );
        bookingAttempt.error = bookingAttempt.bookableItems.reduce(
          (acc, item) => {
            if (item.error) {
              acc.push(item.error);
            }
            return acc;
          },
          []
        );
      }
    },

    async performGroupCheckout() {
      this.isSubmitting = true;
      this.blacklistRefusal = null;
      let booked = false;

      try {
        const groupBooking = await this.performGroupCheckoutRequest();
        booked = true;
        const bookings = groupBooking.bookings || [];

        const bookingsToPay = payableBookings(bookings);

        if (bookingsToPay.length > 0) {
          const paymentResponse = await this.processGroupPayment(bookingsToPay);
          await this.handleGroupPaymentOutcome(paymentResponse, groupBooking);
        } else {
          await this.routeToStatus(groupBooking.bookingIds);
        }
      } catch (error) {
        console.error("Group checkout process failed:", error.message);
        // A 401 after the bookings were made (the payment) is no refusal of
        // the completion: sending the series again would book it twice.
        if (!booked && isLoginRefusal(error)) {
          // The group checkout has no step
          // „Anmeldung“; the single checkout of the offer starts with it.
          this.addToast(
            ToastService.createToast(LOGIN_REQUIRED_TOAST_KEY, "error")
          );
          this.backToSignIn();
          return;
        }
        const blacklistedAddress = booked
          ? null
          : addressBlacklistedRefusal(error.response?.data);
        if (blacklistedAddress !== null) {
          // An address on the blacklist: the
          // summary keeps it on the page with the address to write to.
          this.blacklistRefusal = blacklistedAddress;
          return;
        }
        // A file refused or a required one missing:
        // nothing was booked; back to the contact step with the files.
        const uploadRefusal = booked
          ? null
          : checkoutUploadRefusalOf(error.response?.data);
        if (uploadRefusal) {
          this.showCustomerUploadRefusal(uploadRefusal);
          return;
        }
        const toastKey = booked
          ? "checkout.error.unexpected"
          : getGroupCheckoutErrorToastKey(error);
        this.addToast(ToastService.createToast(toastKey, "error"));
      } finally {
        this.isSubmitting = false;
      }
    },

    async performGroupCheckoutRequest() {
      const response = await ApiCheckoutService.groupCheckout(
        this.tenantId,
        {
          contactData: {
            ...this.contactDetails,
            isBusiness: isBusinessBooking(this.contactDetails),
          },
          bookingAttempts: this.bookingAttempts,
          paymentProvider: this.selectedPaymentApp,
        },
        false,
        this.groupCustomerUploads
      );

      if (response.status !== 200) {
        throw new Error("Checkout service failed");
      }

      return response.data;
    },

    /** The refusal of a customer upload, its field named; back to the files. */
    showCustomerUploadRefusal({ code, params = {} }) {
      const field = checkoutUploadFieldsOfItems([
        this.leadItem,
        ...this.subsequentItems,
      ]).find((candidate) => candidate.id === params.fieldId);
      const reason = this.$t(checkoutUploadErrorKey(code), {
        formats: formatsLabel(params.formats ?? field?.formats ?? []),
        size: params.maxFileSizeMb ?? field?.maxFileSizeMb,
        count: params.maxFiles ?? field?.maxFiles,
        fields: (params.labels || []).join(", "),
      });
      this.addToast(
        ToastService.createToast(
          "checkout.customer-uploads.refused",
          "error",
          8000,
          { message: field ? `${field.label}: ${reason}` : reason }
        )
      );
      const contactStep = this.steps.findIndex(
        (step) => step.component === CheckoutContactDetails
      );
      if (contactStep !== -1) this.currentStep = contactStep + 1;
    },

    async processGroupPayment(bookingsToPay) {
      const bookingIds = bookingsToPay.map((booking) => booking.id);
      const response = await ApiPaymentService.payments(
        bookingIds,
        this.tenantId,
        true
      );
      if (response.status !== 200) throw new Error("Payment processing failed");
      return response;
    },

    async handleGroupPaymentOutcome(paymentResponse, groupBooking) {
      const bookings = paymentResponse.data?.bookings || [];
      const paymentData = paymentResponse.data?.paymentData || [];
      const paymentProvider =
        bookings[0]?.paymentProvider || this.selectedPaymentApp;

      if (!continuesToProvider(bookings)) {
        await this.routeToStatus(groupBooking.bookingIds);
        return;
      }

      switch (paymentProvider) {
        case "giroCockpit":
        case "pmPayment":
        case "ePayBL": {
          const paymentUrl = paymentData[0]?.url;
          if (paymentUrl) {
            window.location.href = paymentUrl;
          } else {
            await this.routeToStatus(groupBooking.bookingIds, paymentProvider);
          }
          break;
        }
        case "invoice":
          await this.routeToStatus(groupBooking.bookingIds, paymentProvider);
          break;
        default:
          await this.routeToStatus(groupBooking.bookingIds);
          break;
      }
    },

    async routeToStatus(bookingIds, paymentProvider = null) {
      await this.$router.push({
        path: "/checkout/status",
        query: {
          ids: (bookingIds || []).join(","),
          tenant: this.tenantId,
          paymentProvider: paymentProvider,
        },
      });
    },
    async changeBookingTime(data) {
      const { timeBegin, timeEnd } = data;
      this.setBookingTime(timeBegin, timeEnd);
      this.bookingAttempts = [];

      await this.$router.push({
        name: "checkout-group-booking",
        query: {
          id: this.leadItem.bookableId,
          tenant: this.tenantId,
          timeBegin: timeBegin,
          timeEnd: timeEnd,
        },
      });
    },
    setBookingTime(timestampBegin, timestampEnd) {
      const timeBegin = new Date(parseInt(timestampBegin));
      const timeEnd = new Date(parseInt(timestampEnd));

      this.dateBeginModel = timeBegin.toISOString().split("T")[0];
      this.dateEndModel = timeEnd.toISOString().split("T")[0];

      this.timeBeginModel = timeBegin.toLocaleTimeString("de-DE", {
        hour: "2-digit",
        minute: "2-digit",
      });
      this.timeEndModel = timeEnd.toLocaleTimeString("de-DE", {
        hour: "2-digit",
        minute: "2-digit",
      });
    },
  },

  async mounted() {
    this.tenantId = this.$route.query.tenant;
    this.leadItem.bookableId = this.$route.query.id;
    this.leadItem.amount = parseInt(this.$route.query.amount || 1);

    await this.fetchLeadBookable();
    await this.fetchMe();
    await this.fetchActivePaymentApps();

    if (this.$route.query.timeBegin && this.$route.query.timeEnd) {
      this.setBookingTime(
        this.$route.query.timeBegin,
        this.$route.query.timeEnd
      );
    }

    if (this.dateBeginModel) {
      this.seriesStartDate = this.dateBeginModel;
    } else {
      this.seriesStartDate = new Date().toISOString().split("T")[0];
    }

    const endDate = new Date(this.seriesStartDate);
    endDate.setMonth(endDate.getMonth() + 1);
    this.seriesEndDate = endDate.toISOString().split("T")[0];

    this.bookingAttempts = [];
    this.subsequentItems = [];
  },
};
</script>

<style scoped></style>
