<template>
  <!-- PROTOTYPE (ECCdigital/tickets#1514): throwaway, never merge. The
       floating bar that flips between the variants of a UI prototype via
       `?variant=`; arrow keys cycle too. Hidden in production builds. -->
  <div v-if="shown" class="prototype-switcher">
    <button type="button" aria-label="Vorige Variante" @click="step(-1)">
      ‹
    </button>
    <span class="prototype-switcher__label">
      {{ current
      }}<template v-if="names[current]"> ({{ names[current] }})</template>
    </span>
    <button type="button" aria-label="Nächste Variante" @click="step(1)">
      ›
    </button>
  </div>
</template>

<script>
export default {
  name: "PrototypeSwitcher",
  props: {
    variants: { type: Array, required: true },
    names: { type: Object, default: () => ({}) },
    current: { type: String, required: true },
  },
  computed: {
    shown() {
      return process.env.NODE_ENV !== "production";
    },
  },
  mounted() {
    window.addEventListener("keydown", this.onKey);
  },
  beforeDestroy() {
    window.removeEventListener("keydown", this.onKey);
  },
  methods: {
    step(delta) {
      const i = this.variants.indexOf(this.current);
      const next =
        this.variants[
          (i + delta + this.variants.length) % this.variants.length
        ];
      this.$router.replace({ query: { ...this.$route.query, variant: next } });
    },
    onKey(event) {
      const el = document.activeElement;
      if (
        el &&
        (["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) ||
          el.isContentEditable)
      )
        return;
      if (event.key === "ArrowLeft") this.step(-1);
      if (event.key === "ArrowRight") this.step(1);
    },
  },
};
</script>

<style scoped>
.prototype-switcher {
  position: fixed;
  bottom: 20px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 9999;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 6px 10px;
  border-radius: 999px;
  background: #111;
  color: #ffeb3b;
  font: 600 14px/1.2 system-ui, sans-serif;
  box-shadow: 0 6px 24px rgba(0, 0, 0, 0.35);
}
.prototype-switcher button {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  color: inherit;
  font-size: 22px;
  line-height: 1;
}
.prototype-switcher button:hover {
  background: rgba(255, 255, 255, 0.12);
}
</style>
