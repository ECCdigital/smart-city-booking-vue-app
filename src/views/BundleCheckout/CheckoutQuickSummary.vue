<template>
  <div>
    <v-btn outlined small class="mb-5" @click="back" v-if="finalCheck">
      <v-icon left small>mdi-arrow-left</v-icon>
      Zurück
    </v-btn>

    <v-card v-if="finalCheck" outlined class="rounded-sm mb-5">
      <v-card-text>
        <h2 class="mb-7">Ihre Kontaktdaten</h2>

        <v-row no-gutters>
          <v-col class="font-weight-bold col-md-2"> Name: </v-col>
          <v-col> {{ contactDetails.name }} </v-col>
        </v-row>
        <v-row no-gutters>
          <v-col class="font-weight-bold col-md-2"> Firma: </v-col>
          <v-col> {{ contactDetails.company }} </v-col>
        </v-row>
        <v-row no-gutters>
          <v-col class="font-weight-bold col-md-2"> Buchungsart: </v-col>
          <v-col> {{ bookingKind }} </v-col>
        </v-row>
        <v-row no-gutters>
          <v-col class="font-weight-bold col-md-2"> Adresse: </v-col>
          <v-col>
            {{ contactDetails.street }}<br />
            {{ contactDetails.zipCode }}
            {{ contactDetails.location }}</v-col
          >
        </v-row>
        <v-row no-gutters>
          <v-col class="font-weight-bold col-md-2"> E-Mail-Adresse: </v-col>
          <v-col>
            {{ contactDetails.mail }}
          </v-col>
        </v-row>
        <v-row no-gutters>
          <v-col class="font-weight-bold col-md-2"> Telefon: </v-col>
          <v-col>
            {{ contactDetails.phone }}
          </v-col>
        </v-row>
        <v-row no-gutters>
          <v-col class="font-weight-bold col-md-2"> Hinweise: </v-col>
          <v-col>
            {{ contactDetails.comment }}
          </v-col>
        </v-row>
      </v-card-text>
    </v-card>

    <v-card outlined class="rounded-sm" :loading="validating">
      <v-card-text>
        <h2 class="mb-7">Ihre Buchung</h2>

        <div v-if="isTimeDependentBookable(leadItem.bookable)">
          <h3 class="mb-1 mt-5">Zeitraum</h3>
          <v-divider class="mb-3"></v-divider>
          <v-row no-gutters>
            <v-col class="font-weight-bold col-md-2"> Beginn: </v-col>
            <v-col class="text-right">
              {{ dateToLocaleString(timeBegin) }}
            </v-col>
          </v-row>
          <v-row no-gutters>
            <v-col class="font-weight-bold col-md-2"> Ende: </v-col>
            <v-col class="text-right">
              {{ dateToLocaleString(timeEnd) }}
            </v-col>
          </v-row>

          <v-row no-gutters>
            <v-col class="font-weight-bold col-md-2"> Dauer: </v-col>
            <v-col class="text-right" v-if="leadItem.bookable.isLongRange">
              {{ bookingDurationLongRange }}
            </v-col>
            <v-col
              class="text-right"
              v-else-if="!leadItem.bookable.isLongRange"
            >
              {{ bookingDuration }}
            </v-col>
          </v-row>
        </div>

        <h3 class="mb-1 mt-5">Buchungsobjekte</h3>
        <v-divider class="mb-3"></v-divider>
        <v-row no-gutters>
          <v-col class="col-6"><small>Name</small></v-col>
          <v-col class="col-4 text-center"><small>Anzahl</small></v-col>
          <v-col class="col-2 text-right"><small>Preis</small></v-col>
        </v-row>
        <v-row
          v-for="item in [leadItem, ...subsequentItems]"
          :class="item.valid === false ? 'red--text' : ''"
          :key="item.bookableId"
          class="mt-2"
          no-gutters
        >
          <v-col class="col-6">
            <v-icon v-if="item.valid === false" color="red" small
              >mdi-exclamation</v-icon
            >
            <span class="font-weight-bold">{{ item.bookable.title }}</span>
            <span v-if="item.valid === null" class="font-italic">
              (Prüfen...)
            </span>
            <small v-if="isFollowing(item)" class="d-block">
              {{ $t("checkout.amountLimit.follows", followedItems(item)) }}
            </small>
          </v-col>
          <v-col class="col-4">
            <v-text-field
              class="centered-input"
              dense
              flat
              hide-details
              :suffix="
                item.bookable.priceType === 'per-square-meter' ? 'm²' : ''
              "
              :value="item.amount"
              @change="setItemAmount(item.bookableId, $event)"
              :disabled="isFollowing(item)"
            >
              <template v-slot:prepend>
                <v-btn
                  icon
                  x-small
                  class="decrease-amount"
                  @click="decreaseItemAmount(item)"
                  :disabled="isFollowing(item) || atRequiredMinimum(item)"
                >
                  <v-icon>mdi-minus</v-icon>
                </v-btn>
              </template>

              <template v-slot:append-outer>
                <v-btn
                  icon
                  x-small
                  class="increase-amount"
                  @click="increaseItemAmount(item)"
                  :disabled="isFollowing(item) || atAmountLimit(item)"
                >
                  <v-icon>mdi-plus</v-icon>
                </v-btn>
              </template>
            </v-text-field>
          </v-col>
          <v-col class="text-right">
            <span
              class="text-decoration-line-through"
              v-if="item.regularPriceEur > item.userPriceEur"
            >
              <small>{{ formatCurrency(item.regularPriceEur) }}</small>
            </span>
            {{ formatCurrency(item.userPriceEur) }}
          </v-col>
          <v-col v-if="!item.valid" class="col-12 red--text">
            <small>
              {{ item.error }}
            </small>
          </v-col>
        </v-row>

        <v-divider class="mt-7 mb-3"></v-divider>

        <v-row no-gutters v-if="totalPriceOff > 0" class="">
          <v-col class="font-weight-bold"> Ihr Rabatt </v-col>
          <v-col class="text-right col-md-3 font-weight-bold">
            - {{ formatCurrency(totalPriceOff) }}
          </v-col>
        </v-row>
        <v-row no-gutters v-if="hasValueAddedTax">
          <v-col class="font-weight-bold"> Gesamt (netto): </v-col>
          <v-col class="text-right col-md-3 font-weight-bold">
            <span v-if="allItemsValid">{{ formatCurrency(totalPrice) }}</span>
          </v-col>
        </v-row>
        <v-row no-gutters v-if="hasValueAddedTax">
          <v-col> zzgl. MwSt: </v-col>
          <v-col class="text-right col-md-3">
            <span v-if="allItemsValid">{{
              formatCurrency(totalGrossPrice - totalPrice)
            }}</span>
          </v-col>
        </v-row>
        <v-row>
          <v-col class="font-weight-bold"> Gesamt: </v-col>
          <v-col
            class="text-right col-md-3 font-weight-bold"
            style="font-size: large"
          >
            <span v-if="allItemsValid">{{
              formatCurrency(totalGrossPrice)
            }}</span>
          </v-col>
        </v-row>
      </v-card-text>
      <v-divider class="mt-5"></v-divider>
      <v-card-text v-if="!!coupon">
        <v-row no-gutters>
          <v-col class="col font-weight-bold">
            Rabatt: {{ coupon.description }}
            <v-btn
              text
              x-small
              color="primary"
              class="ml-2"
              @click="removeCoupon"
              >Entfernen</v-btn
            >
          </v-col>
          <v-col class="col-auto">
            - {{ coupon.discount }}
            {{ coupon.type === "percentage" ? "%" : "€" }}
          </v-col>
        </v-row>
      </v-card-text>
      <v-expansion-panels flat v-if="!coupon">
        <v-expansion-panel>
          <v-expansion-panel-header>
            Rabattcode einlösen
          </v-expansion-panel-header>
          <v-expansion-panel-content>
            <v-text-field
              v-model="couponCode"
              placeholder="Rabattcode"
              @keyup.enter="redeemCoupon"
            ></v-text-field>

            <div class="d-flex">
              <v-spacer></v-spacer>
              <v-btn
                color="primary"
                elevation="0"
                @click="redeemCoupon"
                :disabled="!!this.coupon"
                >Einlösen</v-btn
              >
            </div>
          </v-expansion-panel-content>
        </v-expansion-panel>
      </v-expansion-panels>
    </v-card>

    <v-card
      class="mt-5 rounded-sm"
      outlined
      v-if="itemsWithBookingNotes.length > 0"
    >
      <v-card-text>
        <h2 class="mb-7">Buchungshinweise</h2>

        <div
          v-for="item in itemsWithBookingNotes"
          :key="item.bookableId"
          class="mb-4"
        >
          <template v-if="itemsWithBookingNotes.length > 1">
            <h3 class="mb-1">{{ item.bookable.title }}</h3>
            <v-divider class="mb-3"></v-divider>
          </template>
          <div v-html="item.bookable.bookingNotes"></div>
        </div>
      </v-card-text>
    </v-card>

    <v-card
      class="mt-5 rounded-sm"
      :color="$vuetify.theme.dark ? 'red' : 'red lighten-4'"
      outlined
      v-if="allItemsValid === false"
    >
      <v-card-text>
        <strong>Buchung nicht möglich:</strong> Leider können Sie die Buchung
        nicht abschließen, da einige Buchungsobjekte nicht verfügbar sind. Bitte
        überprüfen Sie Ihre Buchung und versuchen Sie es erneut.
      </v-card-text>
    </v-card>

    <v-card class="mt-5 rounded-sm" outlined v-if="showDiscountOption">
      <v-card-text>
        <strong>{{ discountCardTitle }}</strong>
        {{ discountCardText }}

        <v-switch
          v-model="bookWithoutDiscount"
          @change="setBookWithoutDiscount($event)"
          label="Zum vollen Preis buchen"
          class="mt-4"
        >
        </v-switch>
      </v-card-text>
    </v-card>

    <v-card class="mt-5 rounded-sm" outlined v-if="!isAutoCommit">
      <v-card-text>
        <strong>Manuelle Freigabe Ihrer Buchung:</strong> Diese Buchung enthält
        Objekte, die manuell freigegeben werden müssen. Sie können die Buchung
        jetzt abschließen und wir werden Sie per E-Mail benachrichtigen, sobald
        die Buchung freigegeben wurde.
      </v-card-text>
    </v-card>

    <checkout-address-blacklisted-alert
      v-if="blacklistRefusal !== null"
      ref="blacklistRefusal"
      class="mt-5"
      :mail-address="blacklistRefusal"
    ></checkout-address-blacklisted-alert>

    <div class="d-flex mt-5">
      <v-spacer></v-spacer>
      <v-btn
        v-if="finalCheck"
        color="primary"
        large
        @click="checkout()"
        :loading="isSubmitting"
        :disabled="!allItemsValid || validating"
        block
      >
        <span>{{ submitLabel }}</span>
      </v-btn>
    </div>
  </div>
</template>

<script>
import CheckoutAddressBlacklistedAlert from "@/components/Checkout/CheckoutAddressBlacklistedAlert.vue";
import { bookingKindLabel, isBusinessBooking } from "@/utils/businessBooking";
import CheckoutUtils from "@/views/MultiCheckout/CheckoutUtils";
import ApiPaymentService from "@/services/api/ApiPaymentService";
import ApiCheckoutService from "@/services/api/ApiCheckoutService";
import { isTimeDependentBookable } from "@/utils/bookableBookingMode";
import { cartOfItems, followedTitles } from "@/utils/checkoutCart";
import {
  addressBlacklistedRefusal,
  getCheckoutErrorToastKey,
  isLoginRefusal,
  LOGIN_REQUIRED_TOAST_KEY,
} from "@/utils/checkoutErrors";
import { isAwaitingPayment } from "@/utils/bookingStatus";
import { continuesToProvider } from "@/utils/checkoutNextStep";
import { checkoutSubmitLabel } from "@/utils/checkoutSubmit";
import ToastService from "@/services/ToastService";
import {
  checkoutUploadErrorKey,
  checkoutUploadFieldsOfItems,
  checkoutUploadRefusalOf,
  formatsLabel,
} from "@/utils/customerUploads";
import { mapActions } from "vuex";

export default {
  name: "CheckoutQuickSummary",

  components: { CheckoutAddressBlacklistedAlert },

  props: {
    // A price check is running: the items still hold the last result
    // (ECCdigital/tickets#1303).
    validating: {
      type: Boolean,
      default: false,
    },
    checkoutId: {
      type: String,
    },
    trace: {
      type: Boolean,
    },
    finalCheck: {
      type: Boolean,
      default: false,
    },
    leadItem: {
      type: Object,
      required: true,
    },
    subsequentItems: {
      type: Array,
    },
    timeBegin: {
      type: Number,
    },
    timeEnd: {
      type: Number,
    },
    contactDetails: {
      type: Object,
    },
    tenant: {
      type: String,
    },
    coupon: {
      type: Object,
    },
    me: {
      type: Object,
    },
    selectedPaymentApp: {
      type: String,
    },
    bookingDiscountPercent: {
      type: Number,
      default: 0,
    },
    initialBookWithoutDiscount: {
      type: Boolean,
      default: false,
    },
    /**
     * The files of the upload fields "in the checkout" by field id;
     * they go with the booking.
     */
    customerUploadFiles: {
      type: Object,
      default: () => ({}),
    },
  },

  data() {
    return {
      isSubmitting: false,
      // The instance's mail address of a refusal of the address on the
      // blacklist, null while there is none.
      blacklistRefusal: null,
      couponCode: null,
      bookWithoutDiscount: this.initialBookWithoutDiscount,
    };
  },

  watch: {
    initialBookWithoutDiscount(value) {
      this.bookWithoutDiscount = value;
    },
  },

  methods: {
    ...mapActions({
      addToast: "toasts/add",
    }),
    isTimeDependentBookable,
    setBookWithoutDiscount(value) {
      this.bookWithoutDiscount = value;
      this.$emit("update:initialBookWithoutDiscount", value);
      this.$emit("set-book-without-discount", value);
    },

    dateToLocaleString: function (value) {
      return CheckoutUtils.dateToLocaleString(value);
    },
    formatCurrency: function (value) {
      if (isNaN(value)) {
        return "-,--";
      }

      return CheckoutUtils.formatCurrency(value);
    },
    setItemAmount(bookableId, amount) {
      const item = [this.leadItem, ...this.subsequentItems].find(
        (item) => item.bookableId === bookableId
      );
      if (item) {
        item.amount = amount;
      }

      this.$emit("validate-items");
    },

    positionOf(item) {
      return this.cart.find(({ id }) => id === item.bookableId);
    },

    // A synchronous mandatory add-on: its amount is that of other items.
    isFollowing(item) {
      return this.positionOf(item)?.follows.length > 0;
    },

    followedItems(item) {
      return { items: followedTitles(this.items, this.positionOf(item)) };
    },

    atAmountLimit(item) {
      const max = this.positionOf(item)?.limit.max ?? null;
      return max !== null && Number(item.amount) >= max;
    },

    minAmountOf(item) {
      return this.positionOf(item)?.minAmount ?? 1;
    },

    // Neither the lead item nor a mandatory add-on is to take out.
    atRequiredMinimum(item) {
      const stays =
        item === this.leadItem || !!this.positionOf(item)?.isRequired;
      return stays && !(item.amount > this.minAmountOf(item));
    },

    increaseItemAmount(item) {
      if (this.atAmountLimit(item)) return;
      const max = this.positionOf(item)?.limit.max ?? Infinity;
      item.amount = Math.min(Number(item.amount) + 1, max);

      this.$emit("validate-items");
    },
    decreaseItemAmount(item) {
      if (item.amount > this.minAmountOf(item)) {
        item.amount--;
      } else {
        const index = this.subsequentItems.indexOf(item);
        if (index > -1) {
          this.subsequentItems.splice(index, 1);
        }
      }

      this.$emit("validate-items");
    },
    submit() {
      this.$emit("submit");
    },

    back() {
      this.$emit("back");
    },

    compileBooking() {
      const bookableItems = [this.leadItem, ...this.subsequentItems].map(
        (item) => {
          return {
            bookableId: item.bookableId,
            amount: item.amount,
          };
        }
      );

      return {
        timeBegin: this.timeBegin,
        timeEnd: this.timeEnd,
        bookableItems: bookableItems,
        couponCode: this.coupon?.id,
        name: this.contactDetails.name,
        company: this.contactDetails.company,
        isBusiness: isBusinessBooking(this.contactDetails),
        street: this.contactDetails.street,
        zipCode: this.contactDetails.zipCode,
        location: this.contactDetails.location,
        mail: this.contactDetails.mail,
        phone: this.contactDetails.phone,
        comment: this.contactDetails.comment,
        paymentProvider: this.selectedPaymentApp,
        attachmentStatus: [this.leadItem, ...this.subsequentItems].flatMap(
          (item) =>
            item.bookable.attachments.map((attachment) => {
              return {
                id: attachment.id,
                bookableId: item.bookableId,
                accepted: attachment.accepted,
              };
            })
        ),
        bookWithoutDiscount: this.bookWithoutDiscount,
      };
    },

    async checkout() {
      this.isSubmitting = true;
      this.blacklistRefusal = null;
      let booked = false;

      try {
        const checkoutResponse = await this.performCheckout();
        booked = true;
        if (isAwaitingPayment(checkoutResponse.data)) {
          const paymentResponse = await this.processPayment(
            checkoutResponse.data
          );
          await this.handlePaymentOutcome(paymentResponse);
        } else {
          await this.routeToStatus(checkoutResponse.data);
        }
      } catch (error) {
        // A 401 after the booking was made (the payment) is no refusal of the
        // completion: sending the booking again would book it twice.
        if (!booked && isLoginRefusal(error)) {
          // ECCdigital/tickets#123: the checkout offers the sign-in again.
          this.addToast(
            ToastService.createToast(LOGIN_REQUIRED_TOAST_KEY, "error")
          );
          this.$emit("login-required");
          return;
        }
        const refusal = addressBlacklistedRefusal(error.response?.data);
        if (refusal !== null) {
          this.showBlacklistRefusal(refusal);
          return;
        }
        // A file refused or a required one missing:
        // nothing was booked; back to the contact step with the files.
        const uploadRefusal = !booked
          ? checkoutUploadRefusalOf(error.response?.data)
          : null;
        if (uploadRefusal) {
          this.showCustomerUploadRefusal(uploadRefusal);
          return;
        }
        const toastKey = getCheckoutErrorToastKey(error.response?.data);
        this.addToast(ToastService.createToast(toastKey, "error"));
        console.error("Checkout process failed:", error.message);
      } finally {
        this.isSubmitting = false;
      }
    },

    /** The refusal of a customer upload, its field named. */
    showCustomerUploadRefusal({ code, params = {} }) {
      const field = checkoutUploadFieldsOfItems([
        this.leadItem,
        ...(this.subsequentItems || []),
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
      this.$emit("customer-upload-refused");
    },

    /** Keeps the refusal on the page, in view, instead of a toast. */
    async showBlacklistRefusal(mailAddress) {
      this.blacklistRefusal = mailAddress;
      await this.$nextTick();
      this.$refs.blacklistRefusal?.$el?.scrollIntoView?.({
        behavior: "smooth",
        block: "center",
      });
    },

    async performCheckout() {
      let payload = this.compileBooking();
      payload.checkoutId = this.checkoutId;

      const response = await ApiCheckoutService.checkout(
        this.tenant,
        payload,
        false,
        this.customerUploadFiles
      );
      if (response.status !== 200) throw new Error("Checkout service failed");
      return response;
    },

    async processPayment(booking) {
      // `POST /payments` takes a list of booking ids, a single one too.
      const response = await ApiPaymentService.payments(
        [booking.id],
        booking.tenantId
      );
      if (response.status !== 200) throw new Error("Payment processing failed");
      return response;
    },

    async handlePaymentOutcome(paymentResponse) {
      const finalBooking = paymentResponse.data.bookings[0];

      if (!continuesToProvider([finalBooking])) {
        await this.routeToStatus(finalBooking);
        return;
      }

      switch (finalBooking.paymentProvider) {
        case "giroCockpit": {
          const paymentUrl = paymentResponse.data?.paymentData[0]?.url;
          if (paymentUrl) {
            window.location.href = paymentUrl;
          }
          break;
        }
        case "pmPayment": {
          const paymentUrl = paymentResponse.data?.paymentData[0]?.url;
          if (paymentUrl) {
            window.location.href = paymentUrl;
          }
          break;
        }
        case "ePayBL": {
          const paymentUrl = paymentResponse.data?.paymentData[0]?.url;
          if (paymentUrl) {
            window.location.href = paymentUrl;
          }
          break;
        }
        case "invoice":
          await this.routeToStatus(finalBooking, finalBooking.paymentProvider);
          break;
        default:
          await this.routeToStatus(finalBooking);
          break;
      }
    },

    async routeToStatus(booking, paymentProvider = null) {
      await this.$router.push({
        path: "/checkout/status",
        query: {
          id: booking.id,
          tenant: booking.tenantId,
          paymentProvider: paymentProvider,
        },
      });
    },

    redeemCoupon() {
      this.$emit("redeem-coupon", this.couponCode);
      this.couponCode = null;
    },

    removeCoupon() {
      this.$emit("remove-coupon");
    },
  },

  computed: {
    /** „Privat“ or „Geschäftlich“, as the checkbox of the contact step says. */
    bookingKind() {
      return bookingKindLabel(this.contactDetails);
    },
    items() {
      return [this.leadItem, ...(this.subsequentItems || [])];
    },
    cart() {
      return cartOfItems(this.items);
    },
    showDiscountOption() {
      return this.bookingDiscountPercent > 0;
    },
    discountCardTitle() {
      if (this.bookingDiscountPercent >= 100) {
        return "Kostenfreie Buchung:";
      }

      return "Preisnachlass:";
    },
    discountCardText() {
      if (this.bookingDiscountPercent >= 100) {
        return " Sie sind berechtigt, diese Buchung kostenfrei abzuschließen. Wenn Sie dennoch eine kostenpflichtige Buchung wünschen, können Sie den Schalter unten aktivieren.";
      }

      return ` Sie erhalten einen Preisnachlass von ${this.bookingDiscountPercent} % auf diese Buchung. Wenn Sie dennoch zum vollen Preis buchen möchten, aktivieren Sie den Schalter unten.`;
    },
    totalPrice() {
      let price = 0;
      for (const item of [this.leadItem, ...this.subsequentItems]) {
        price += item.userPriceEur;
      }

      return price;
    },

    // „Verbindlich buchen“ only at a certain 0 EUR (ECCdigital/tickets#937, #1303).
    submitLabel() {
      return checkoutSubmitLabel([this.leadItem, ...this.subsequentItems], {
        validating: this.validating,
      });
    },

    totalGrossPrice() {
      let price = 0;
      for (const item of [this.leadItem, ...this.subsequentItems]) {
        price += item.userGrossPriceEur;
      }

      return price;
    },

    totalPriceOff() {
      let off = 0;
      for (const item of [this.leadItem, ...this.subsequentItems]) {
        if (item.regularPriceEur > item.userPriceEur) {
          off += item.regularPriceEur - item.userPriceEur;
        }
      }
      return off;
    },

    totalGrossPriceOff() {
      let off = 0;
      for (const item of [this.leadItem, ...this.subsequentItems]) {
        if (item.regularGrossPriceEur > item.userGrossPriceEur) {
          off += item.regularGrossPriceEur - item.userGrossPriceEur;
        }
      }

      return off;
    },

    hasValueAddedTax() {
      for (const item of [this.leadItem, ...this.subsequentItems]) {
        if (
          item.bookable.priceValueAddedTax &&
          item.bookable.priceValueAddedTax > 0
        ) {
          return true;
        }
      }

      return false;
    },

    itemsWithBookingNotes() {
      return [this.leadItem, ...this.subsequentItems].filter(
        (item) => !!item.bookable.bookingNotes
      );
    },

    allItemsValid() {
      return (
        this.leadItem.valid &&
        this.subsequentItems.every(
          (item) => item.valid === true || item.valid === null
        )
      );
    },

    isAutoCommit() {
      return (
        this.leadItem.bookable.autoCommitBooking &&
        this.subsequentItems.every((item) => item.bookable.autoCommitBooking)
      );
    },

    bookingDuration() {
      return CheckoutUtils.bookingDuration(this.timeBegin, this.timeEnd);
    },

    bookingDurationLongRange() {
      return CheckoutUtils.bookingDurationLongRange(
        this.timeBegin,
        this.timeEnd
      );
    },
  },
};
</script>

<style>
.centered-input .v-text-field__slot input {
  text-align: center;
}
</style>
