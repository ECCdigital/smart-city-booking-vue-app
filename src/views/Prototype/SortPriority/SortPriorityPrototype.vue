<template>
  <!-- PROTOTYPE (ECCdigital/tickets#1514): throwaway, never merge.
       Three variants of the Räume list with the Sortierpriorität
       (`sortPriority`, 0-100, higher first, default 50, ties newest first),
       switchable via `?variant=A|B|C` on /prototype/sortierprioritaet.
       Stub data in memory, no backend, nothing is saved. -->
  <v-app>
    <v-app-bar app flat dense color="primary" dark>
      <v-toolbar-title class="text-subtitle-1">
        Räume · Prototyp Sortierpriorität
      </v-toolbar-title>
      <v-spacer />
      <span class="text-caption mr-4"
        >Variante {{ variant }}: {{ names[variant] }}</span
      >
    </v-app-bar>

    <v-main>
      <v-container fluid class="pb-16">
        <v-alert dense text type="info" class="mb-4 text-body-2">
          Prototyp mit Beispieldaten, nichts wird gespeichert. Regeln aus der
          Klärung „Semantik des Sortierindex der Bookables“: 0 bis 100, höher
          zuerst, Standard 50, bei Gleichstand neueste zuerst.
        </v-alert>

        <v-row>
          <v-col cols="12" lg="9">
            <VariantA
              v-if="variant === 'A'"
              :rooms="rooms"
              :can-edit="canEdit"
              @patch="patch"
            />
            <VariantB
              v-else-if="variant === 'B'"
              :rooms="rooms"
              :can-edit="canEdit"
              @patch="patch"
            />
            <VariantC
              v-else
              :rooms="rooms"
              :can-edit="canEdit"
              @patch="patch"
              @patch-many="patchMany"
            />
          </v-col>

          <!-- The state: the order the HTML-Schnittstelle would deliver
               with `sort=priority`, and the last saves. -->
          <v-col cols="12" lg="3">
            <v-card outlined class="state-panel">
              <v-card-title class="text-subtitle-2">
                Zustand (wie die Schnittstelle ausgibt)
              </v-card-title>
              <v-card-text>
                <v-switch
                  v-model="canEdit"
                  dense
                  hide-details
                  label="Person darf Bookables bearbeiten"
                />
                <v-switch
                  :input-value="many"
                  dense
                  hide-details
                  label="Viele Räume (über 101)"
                  @change="toggleMany"
                />
                <v-btn x-small text class="mt-2 px-0" @click="reset">
                  Beispieldaten zurücksetzen
                </v-btn>

                <div class="state-caption mt-3">
                  Reihenfolge mit <code>sort=priority</code> ({{
                    rooms.length
                  }})
                </div>
                <ol class="state-list">
                  <li v-for="room in ordered.slice(0, 40)" :key="room.id">
                    <strong>{{ room.sortPriority }}</strong>
                    {{ room.title }}
                    <span class="state-muted">{{ shortDate(room) }}</span>
                  </li>
                  <li v-if="ordered.length > 40" class="state-muted">
                    … {{ ordered.length - 40 }} weitere
                  </li>
                </ol>

                <div class="state-caption mt-3">Gespeichert (zuletzt)</div>
                <div v-if="!log.length" class="state-muted">noch nichts</div>
                <div v-for="(entry, i) in log" :key="i" class="state-log">
                  {{ entry }}
                </div>
              </v-card-text>
            </v-card>
          </v-col>
        </v-row>
      </v-container>
    </v-main>

    <PrototypeSwitcher
      :variants="['A', 'B', 'C']"
      :names="names"
      :current="variant"
    />
  </v-app>
</template>

<script>
import PrototypeSwitcher from "@/components/prototype/PrototypeSwitcher.vue";
import VariantA from "./VariantA.vue";
import VariantB from "./VariantB.vue";
import VariantC from "./VariantC.vue";
import { byPriority, makeRooms, makeManyRooms, normalize } from "./stub";

export default {
  name: "SortPriorityPrototype",
  components: { PrototypeSwitcher, VariantA, VariantB, VariantC },
  data() {
    return {
      rooms: makeRooms(),
      many: false,
      canEdit: true,
      log: [],
      names: {
        A: "Feld im Formular",
        B: "Stufen auf der Karte",
        C: "Reihenfolge ordnen",
      },
    };
  },
  computed: {
    variant() {
      const v = this.$route.query.variant;
      return ["A", "B", "C"].includes(v) ? v : "A";
    },
    ordered() {
      return [...this.rooms].sort(byPriority);
    },
  },
  methods: {
    patch(id, value) {
      const room = this.rooms.find((r) => r.id === id);
      const before = room.sortPriority;
      room.sortPriority = normalize(value);
      this.log.unshift(`${room.title}: ${before} → ${room.sortPriority}`);
      this.log = this.log.slice(0, 12);
    },
    patchMany(changes) {
      changes.forEach(({ id, value }) => {
        const room = this.rooms.find((r) => r.id === id);
        room.sortPriority = normalize(value);
      });
      this.log.unshift(`${changes.length} Räume in einem Zug neu gespeichert`);
      this.log = this.log.slice(0, 12);
    },
    toggleMany(on) {
      this.many = on;
      this.rooms = on ? [...makeRooms(), ...makeManyRooms(110)] : makeRooms();
      this.log = [];
    },
    reset() {
      this.toggleMany(this.many);
    },
    shortDate(room) {
      return new Date(room.timeCreated).toLocaleDateString("de-DE");
    },
  },
};
</script>

<style scoped>
.state-panel {
  position: sticky;
  top: 64px;
  max-height: calc(100vh - 120px);
  overflow: auto;
}
.state-caption {
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--scb-text-caption, rgba(0, 0, 0, 0.45));
}
.state-list {
  font-size: 12px;
  padding-left: 22px;
}
.state-list strong {
  display: inline-block;
  min-width: 26px;
}
.state-muted {
  color: var(--scb-text-muted, rgba(0, 0, 0, 0.6));
  font-size: 11px;
}
.state-log {
  font-size: 12px;
  font-family: ui-monospace, monospace;
}
</style>
