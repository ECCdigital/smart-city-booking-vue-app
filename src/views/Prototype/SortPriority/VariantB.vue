<template>
  <!-- PROTOTYPE (ECCdigital/tickets#1514), Variante B „Stufen auf der
       Karte“: no number in sight. Five named levels map onto 0-100; the list
       is shelved by level, each card carries its level as a chip that
       changes it in place. The edit form stays as it is. -->
  <div>
    <div class="d-flex align-center mb-4">
      <v-text-field
        v-model="query"
        prepend-inner-icon="mdi-magnify"
        placeholder="Titel suchen"
        outlined
        dense
        hide-details
        clearable
        style="max-width: 360px"
      />
      <v-spacer />
      <span class="text-caption grey--text">
        Reihenfolge wie in Einbettungen: Stufe, dann neueste zuerst
      </span>
    </div>

    <section v-for="level in shelves" :key="level.value" class="shelf">
      <header class="shelf__header">
        <v-icon small :color="level.color">{{ level.icon }}</v-icon>
        <span class="shelf__title">{{ level.label }}</span>
        <span class="shelf__count">{{ level.rooms.length }}</span>
        <span class="shelf__desc">{{ level.desc }}</span>
      </header>
      <div v-if="!level.rooms.length" class="shelf__empty">
        Noch kein Raum auf dieser Stufe.
      </div>
      <div class="shelf__cards">
        <v-card
          v-for="room in level.rooms"
          :key="room.id"
          outlined
          class="shelf-card"
        >
          <div class="shelf-card__img">
            <PlaceholderPattern variant="poly" theme="light" />
          </div>
          <div class="shelf-card__body">
            <div class="shelf-card__title">{{ room.title }}</div>
            <div class="shelf-card__meta">
              <span v-if="!room.isPublic">Nicht gelistet · </span>
              erstellt {{ date(room) }}
            </div>
            <v-menu offset-y :disabled="!canEdit">
              <template #activator="{ on, attrs }">
                <v-chip
                  small
                  outlined
                  :color="level.color"
                  class="mt-2"
                  v-bind="attrs"
                  v-on="on"
                >
                  <v-icon x-small left>{{ level.icon }}</v-icon>
                  {{ level.label }}
                  <v-icon v-if="canEdit" x-small right>mdi-menu-down</v-icon>
                  <v-icon v-else x-small right>mdi-lock-outline</v-icon>
                </v-chip>
              </template>
              <v-list dense>
                <v-subheader>Position in Listen</v-subheader>
                <v-list-item
                  v-for="option in LEVELS"
                  :key="option.value"
                  @click="$emit('patch', room.id, option.value)"
                >
                  <v-list-item-icon class="mr-3">
                    <v-icon small :color="option.color">{{
                      option.icon
                    }}</v-icon>
                  </v-list-item-icon>
                  <v-list-item-title>
                    {{ option.label }}
                    <v-icon
                      v-if="option.value === levelOf(room).value"
                      x-small
                      class="ml-1"
                    >
                      mdi-check
                    </v-icon>
                  </v-list-item-title>
                </v-list-item>
              </v-list>
            </v-menu>
            <div
              v-if="!LEVELS.some((l) => l.value === room.sortPriority)"
              class="shelf-card__raw"
            >
              genauer Wert {{ room.sortPriority }}, liegt zwischen den Stufen
            </div>
          </div>
        </v-card>
      </div>
    </section>
  </div>
</template>

<script>
import PlaceholderPattern from "@/components/commons/PlaceholderPattern.vue";
import { byPriority } from "./stub";

const LEVELS = [
  {
    value: 100,
    label: "Ganz oben",
    icon: "mdi-chevron-triple-up",
    color: "primary",
    desc: "Zuerst, etwa das Aushängeschild",
  },
  {
    value: 75,
    label: "Weiter oben",
    icon: "mdi-chevron-up",
    color: "primary",
    desc: "Vor den normalen",
  },
  {
    value: 50,
    label: "Normal",
    icon: "mdi-minus",
    color: "grey darken-1",
    desc: "Der Standard, neueste zuerst",
  },
  {
    value: 25,
    label: "Weiter unten",
    icon: "mdi-chevron-down",
    color: "grey darken-1",
    desc: "Nach den normalen",
  },
  {
    value: 0,
    label: "Ganz unten",
    icon: "mdi-chevron-triple-down",
    color: "grey darken-1",
    desc: "Zuletzt",
  },
];

export default {
  name: "VariantB",
  components: { PlaceholderPattern },
  props: {
    rooms: { type: Array, required: true },
    canEdit: { type: Boolean, default: true },
  },
  data() {
    return { query: "", LEVELS };
  },
  computed: {
    shelves() {
      const q = (this.query || "").toLowerCase();
      const visible = [...this.rooms]
        .filter((r) => r.title.toLowerCase().includes(q))
        .sort(byPriority);
      return LEVELS.map((level) => ({
        ...level,
        rooms: visible.filter((r) => this.levelOf(r).value === level.value),
      }));
    },
  },
  methods: {
    /** The nearest level; a value between two goes to the one above. */
    levelOf(room) {
      const v = room.sortPriority ?? 50;
      return LEVELS.reduce((best, level) =>
        Math.abs(level.value - v) < Math.abs(best.value - v) ? level : best
      );
    },
    date(room) {
      return new Date(room.timeCreated).toLocaleDateString("de-DE");
    },
  },
};
</script>

<style scoped>
.shelf {
  margin-bottom: 24px;
}
.shelf__header {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding-bottom: 6px;
  margin-bottom: 10px;
  border-bottom: 1px solid rgba(0, 0, 0, 0.08);
}
.shelf__title {
  font-weight: 600;
}
.shelf__count {
  font-size: 12px;
  padding: 0 6px;
  border-radius: 8px;
  background: rgba(0, 0, 0, 0.06);
}
.shelf__desc,
.shelf__empty {
  font-size: 12px;
  color: rgba(0, 0, 0, 0.5);
}
.shelf__cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 12px;
}
.shelf-card {
  display: flex;
  overflow: hidden;
}
.shelf-card__img {
  width: 72px;
  flex: none;
  overflow: hidden;
}
.shelf-card__body {
  padding: 10px 12px;
  min-width: 0;
}
.shelf-card__title {
  font-weight: 600;
  font-size: 14px;
}
.shelf-card__meta,
.shelf-card__raw {
  font-size: 12px;
  color: rgba(0, 0, 0, 0.55);
}
.shelf-card__raw {
  margin-top: 4px;
  font-style: italic;
}
</style>
