<template>
  <!-- PROTOTYPE (ECCdigital/tickets#1514), Variante A „Feld im Formular“:
       the list as today (Search + card grid), sorted by Priorität by
       default; a small badge on cards off the default 50; the value is
       maintained as a field in the edit form, tab „Allgemein“, group „Nur
       für die Verwaltung“ (opened here as a dialog). -->
  <div>
    <Search
      ref="search"
      :items="sortedRooms"
      v-model="results"
      fields="Titel oder ID"
      :keys="searchKeys"
      :sortable="true"
      :sort-options="sortOptions"
    />

    <v-row class="mt-2">
      <v-col
        v-for="room in results"
        :key="room.id"
        cols="12"
        sm="6"
        md="4"
        xl="3"
        class="d-flex"
      >
        <v-card outlined class="flex proto-card" @click="open(room)">
          <div class="proto-card__header">
            <PlaceholderPattern variant="poly" theme="light" />
            <v-chip
              v-if="room.sortPriority !== 50"
              small
              class="proto-card__badge elevation-2"
              :color="room.sortPriority > 50 ? 'primary' : 'grey darken-1'"
              dark
            >
              <v-icon x-small left>
                {{
                  room.sortPriority > 50
                    ? "mdi-arrow-up-bold"
                    : "mdi-arrow-down-bold"
                }}
              </v-icon>
              {{ room.sortPriority }}
            </v-chip>
          </div>
          <v-card-title class="text-subtitle-1">{{ room.title }}</v-card-title>
          <v-card-subtitle class="pb-3">
            <span v-if="!room.isPublic">Nicht gelistet · </span>
            <span v-if="!room.isBookable">Nicht buchbar · </span>
            erstellt {{ date(room) }}
          </v-card-subtitle>
        </v-card>
      </v-col>
    </v-row>

    <v-dialog v-model="dialog" max-width="640">
      <v-card v-if="editing">
        <v-card-title>
          {{ editing.title }}
          <v-spacer />
          <span class="text-caption grey--text">Bearbeiten · Allgemein</span>
        </v-card-title>
        <v-card-text>
          <p class="proto-caption">
            <v-icon small>mdi-eye-off-outline</v-icon>
            Nur für die Verwaltung
          </p>
          <v-select
            value="room"
            :items="[{ value: 'room', text: 'Raum' }]"
            label="Typ"
            readonly
            outlined
            dense
            hint="Der Typ steht nach dem Anlegen fest."
            persistent-hint
            class="mb-5"
          />

          <div class="proto-label">Sortierpriorität</div>
          <div class="d-flex align-center">
            <v-slider
              v-model="draft"
              min="0"
              max="100"
              step="1"
              hide-details
              :disabled="!canEdit"
              class="mr-4"
            >
              <template #prepend>
                <span class="text-caption">unten</span>
              </template>
              <template #append>
                <span class="text-caption">oben</span>
              </template>
            </v-slider>
            <v-text-field
              v-model.number="draft"
              type="number"
              min="0"
              max="100"
              outlined
              dense
              hide-details
              :disabled="!canEdit"
              style="max-width: 96px"
            />
            <v-btn
              text
              small
              class="ml-2"
              :disabled="!canEdit || draft === 50"
              @click="draft = 50"
            >
              Standard
            </v-btn>
          </div>
          <div class="proto-hint">
            0 bis 100, höher steht weiter vorn: in den Listen hier und in
            Einbettungen ohne feste Reihenfolge. Standard ist 50. Bei gleichem
            Wert steht das neueste zuerst.
          </div>
          <v-alert dense text type="info" class="mt-3 mb-0 text-body-2">
            Damit an Platz <strong>{{ placeWith(draft) }}</strong> von
            {{ rooms.length }} (bisher {{ placeWith(editing.sortPriority) }}).
          </v-alert>
          <v-alert
            v-if="!canEdit"
            dense
            text
            type="warning"
            class="mt-3 mb-0 text-body-2"
          >
            Nur wer das Bookable bearbeiten darf, ändert die Priorität.
          </v-alert>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn text @click="dialog = false">Abbrechen</v-btn>
          <v-btn color="primary" depressed :disabled="!canEdit" @click="save">
            Speichern
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<script>
import Search from "@/components/commons/Search.vue";
import PlaceholderPattern from "@/components/commons/PlaceholderPattern.vue";
import { byPriority, normalize } from "./stub";

export default {
  name: "VariantA",
  components: { Search, PlaceholderPattern },
  props: {
    rooms: { type: Array, required: true },
    canEdit: { type: Boolean, default: true },
  },
  data() {
    return {
      results: [],
      dialog: false,
      editing: null,
      draft: 50,
      // Stable arrays: inline ones would retrigger Search's deep watchers.
      searchKeys: ["title", "id"],
      sortOptions: [
        { text: "Priorität", value: "sortPriority" },
        { text: "Titel", value: "title" },
        { text: "Erstellt", value: "timeCreated" },
        { text: "Öffentlich", value: "isPublic" },
        { text: "Buchbar", value: "isBookable" },
      ],
    };
  },
  computed: {
    // A new array on every change, so Search sorts again.
    sortedRooms() {
      return [...this.rooms].sort(byPriority);
    },
  },
  mounted() {
    // The default sorting of the list: Priorität, higher first.
    this.$refs.search.sortBy = "sortPriority";
    this.$refs.search.sortDir = "desc";
  },
  methods: {
    open(room) {
      this.editing = room;
      this.draft = room.sortPriority;
      this.dialog = true;
    },
    save() {
      this.$emit("patch", this.editing.id, this.draft);
      this.dialog = false;
    },
    placeWith(value) {
      const probe = { ...this.editing, sortPriority: normalize(value) };
      const others = this.rooms.filter((r) => r.id !== this.editing.id);
      return [...others, probe].sort(byPriority).indexOf(probe) + 1;
    },
    date(room) {
      return new Date(room.timeCreated).toLocaleDateString("de-DE");
    },
  },
};
</script>

<style scoped>
.proto-card__header {
  position: relative;
  height: 110px;
  overflow: hidden;
}
.proto-card__badge {
  position: absolute;
  top: 10px;
  left: 10px;
}
.proto-caption {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: rgba(0, 0, 0, 0.6);
}
.proto-label {
  margin-bottom: 4px;
  font-size: 13px;
  font-weight: 600;
}
.proto-hint {
  margin-top: 4px;
  padding: 0 12px;
  font-size: 12px;
  color: rgba(0, 0, 0, 0.6);
}
</style>
