<template>
  <div class="mt-3">
    <p class="mb-3">{{ $t("booking.userCancellation.newLink.hint") }}</p>
    <v-btn
      small
      outlined
      color="error"
      :loading="sending"
      data-test="cancellation-new-link"
      @click="send"
    >
      {{ $t("booking.userCancellation.newLink.action") }}
    </v-btn>
    <p
      v-if="failure"
      role="alert"
      class="font-weight-bold mt-3 mb-0"
      data-test="cancellation-new-link-error"
    >
      {{ failure }}
    </p>
  </div>
</template>

<script>
import ApiBookingService from "@/services/api/ApiBookingService";
import { getApiErrorMessage } from "@/services/api/apiErrorMessage";
import { rateLimitMessage, rateLimitOf } from "@/utils/rateLimit";

/**
 * Asks for a new cancellation link where the one given does not count. The
 * backend answers alike for every booking number, so `requested` says that
 * the request got through, not that a mail goes out.
 */
export default {
  name: "CancellationNewLink",
  props: {
    tenantId: {
      type: String,
      required: true,
    },
    bookingId: {
      type: String,
      required: true,
    },
  },
  data() {
    return { sending: false, failure: "" };
  },
  methods: {
    async send() {
      if (this.sending) return;
      this.sending = true;
      this.failure = "";
      try {
        await ApiBookingService.requestCancellationLink({
          tenantId: this.tenantId,
          bookingId: this.bookingId,
        });
        this.$emit("requested");
      } catch (error) {
        this.failure = this.failureOf(error);
      } finally {
        this.sending = false;
      }
    },
    failureOf(error) {
      const limit = rateLimitOf(error);
      if (limit) {
        const { key, params } = rateLimitMessage(limit);
        return this.$t(`${key}.message`, params);
      }
      return getApiErrorMessage(
        error,
        this.$t("booking.userCancellation.newLink.failed")
      );
    },
  },
};
</script>
