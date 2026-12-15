<template>
  <v-container class="cancellation-link-page d-flex justify-center">
    <v-card class="cancellation-link-page__card pa-6">
      <v-img :src="appLogo" max-width="150" class="mb-4 mx-auto" />
      <h1 class="text-h5 font-weight-bold mb-4">{{ title }}</h1>

      <div v-if="loading" class="d-flex flex-column align-center py-6">
        <v-progress-circular indeterminate color="primary" />
        <p class="mt-4 mb-0">{{ loadingText }}</p>
      </div>
      <slot v-else />
    </v-card>
  </v-container>
</template>

<script>
/**
 * The frame of the pages a cancellation link opens: one card with the logo
 * and the title. The content goes into the slot, as `#default`: it is not
 * rendered while the page loads, so it may count on what is loaded.
 */
export default {
  name: "CancellationLinkPage",
  props: {
    title: {
      type: String,
      required: true,
    },
    loading: {
      type: Boolean,
      required: true,
    },
    loadingText: {
      type: String,
      required: true,
    },
  },
  computed: {
    appLogo() {
      return process.env.BASE_URL + "/app-logo.png";
    },
  },
};
</script>

<style scoped>
.cancellation-link-page {
  min-height: 100vh;
  align-items: center;
}

.cancellation-link-page__card {
  width: 100%;
  border-radius: var(--scb-radius-popover) !important;
  max-width: 560px;
}
</style>
