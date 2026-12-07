<template>
  <!-- PROTOTYPE (ECCdigital/tickets#1514), Variante C „Reihenfolge
       ordnen“: a view „Reihenfolge“ next to the cards, a dense list one
       moves by drag & drop. A drop writes numbers 0-100: one value between
       the neighbours if there is room, otherwise the whole list is
       renumbered. Shows what that costs with ties and over 101 rooms. -->
  <div>
    <ToolbarRow :views="views" :view.sync="view" />

    <template v-if="view === 'order'">
      <v-alert
        v-if="lastDrop"
        dense
        text
        :type="lastDrop.kept ? 'success' : 'warning'"
        class="mt-3 text-body-2"
      >
        {{ lastDrop.text }}
      </v-alert>
      <v-alert
        v-if="!canEdit"
        dense
        text
        type="warning"
        class="mt-3 text-body-2"
      >
        Ohne Recht zum Bearbeiten ist die Reihenfolge nur zu sehen.
      </v-alert>

      <div class="order-list mt-3">
        <div class="order-row order-row--head">
          <span />
          <span>Platz</span>
          <span>Raum</span>
          <span>Erstellt</span>
          <span class="text-right">Priorität</span>
        </div>
        <draggable
          v-model="local"
          handle=".order-row__handle"
          :disabled="!canEdit"
          ghost-class="order-row--ghost"
          @end="onEnd"
        >
          <div
            v-for="(room, i) in local"
            :key="room.id"
            class="order-row"
            :class="{ 'order-row--moved': lastDrop && room.id === lastDrop.id }"
          >
            <v-icon
              small
              class="order-row__handle"
              :class="{ 'order-row__handle--off': !canEdit }"
            >
              mdi-drag-vertical
            </v-icon>
            <span class="order-row__place">{{ i + 1 }}</span>
            <span class="order-row__title">
              {{ room.title }}
              <v-chip v-if="!room.isPublic" x-small class="ml-1">
                Nicht gelistet
              </v-chip>
            </span>
            <span class="order-row__muted">{{ date(room) }}</span>
            <span class="order-row__value">
              {{ room.sortPriority }}
              <span
                v-if="tiedWithNeighbour(i)"
                class="order-row__tie"
                title="Gleicher Wert wie ein Nachbar: hier entscheidet „neueste zuerst“"
                >=</span
              >
            </span>
          </div>
        </draggable>
      </div>
    </template>

    <v-row v-else class="mt-2">
      <v-col
        v-for="(room, i) in ordered"
        :key="room.id"
        cols="12"
        sm="6"
        md="4"
        xl="3"
      >
        <v-card outlined>
          <div class="card-img">
            <PlaceholderPattern variant="poly" theme="light" />
            <span class="card-place">{{ i + 1 }}</span>
          </div>
          <v-card-title class="text-subtitle-1">{{ room.title }}</v-card-title>
        </v-card>
      </v-col>
    </v-row>
  </div>
</template>

<script>
import draggable from "vuedraggable";
import ToolbarRow from "@/components/commons/ToolbarRow.vue";
import PlaceholderPattern from "@/components/commons/PlaceholderPattern.vue";
import { byPriority } from "./stub";

export default {
  name: "VariantC",
  components: { draggable, ToolbarRow, PlaceholderPattern },
  props: {
    rooms: { type: Array, required: true },
    canEdit: { type: Boolean, default: true },
  },
  data() {
    return {
      view: "order",
      views: [
        { value: "cards", label: "Karten", icon: "mdi-view-grid-outline" },
        { value: "order", label: "Reihenfolge", icon: "mdi-sort" },
      ],
      local: [],
      lastDrop: null,
    };
  },
  computed: {
    ordered() {
      return [...this.rooms].sort(byPriority);
    },
  },
  watch: {
    ordered: {
      immediate: true,
      handler(list) {
        this.local = [...list];
      },
    },
  },
  methods: {
    onEnd({ oldIndex, newIndex }) {
      if (oldIndex === newIndex) return;
      const moved = this.local[newIndex];
      const wanted = newIndex;
      const value = this.fittingValue(moved, wanted);
      if (value !== null) {
        this.$emit("patch", moved.id, value);
        this.report(moved, wanted, 1);
        return;
      }
      // No single value fits: renumber the whole list in the dragged order,
      // spread evenly from 100 down to 0.
      const n = this.local.length;
      const changes = this.local
        .map((room, i) => ({
          id: room.id,
          value: n === 1 ? 50 : Math.round(100 - (i * 100) / (n - 1)),
          before: room.sortPriority,
        }))
        .filter((c) => c.value !== c.before);
      this.$emit("patch-many", changes);
      this.report(moved, wanted, changes.length);
    },
    /**
     * A value 0-100 that puts `room` at place `index` among the others,
     * nearest to the middle of its neighbours; null if there is none.
     */
    fittingValue(room, index) {
      const others = this.ordered.filter((r) => r.id !== room.id);
      const above = others[index - 1];
      const below = others[index];
      const target =
        ((above ? above.sortPriority : 100) +
          (below ? below.sortPriority : 0)) /
        2;
      const candidates = Array.from({ length: 101 }, (_, v) => v).sort(
        (a, b) => Math.abs(a - target) - Math.abs(b - target)
      );
      for (const v of candidates) {
        const probe = { ...room, sortPriority: v };
        if ([...others, probe].sort(byPriority).indexOf(probe) === index)
          return v;
      }
      return null;
    },
    report(moved, wanted, changed) {
      this.$nextTick(() => {
        const place = this.ordered.findIndex((r) => r.id === moved.id);
        const kept = place === wanted;
        const what =
          changed === 1
            ? `„${moved.title}“ bekommt ${this.ordered[place].sortPriority}, sonst ändert sich nichts.`
            : `Kein Wert passte zwischen die Nachbarn: ${changed} Räume wurden neu nummeriert.`;
        this.lastDrop = {
          id: moved.id,
          kept,
          text: kept
            ? `${what} Steht jetzt an Platz ${place + 1}.`
            : `${what} Die Position hält trotzdem nicht: „${
                moved.title
              }“ steht an Platz ${place + 1} statt ${
                wanted + 1
              }, weil sich über 101 Räume Werte teilen und dann „neueste zuerst“ entscheidet.`,
        };
      });
    },
    tiedWithNeighbour(i) {
      const v = this.local[i].sortPriority;
      return (
        this.local[i - 1]?.sortPriority === v ||
        this.local[i + 1]?.sortPriority === v
      );
    },
    date(room) {
      return new Date(room.timeCreated).toLocaleDateString("de-DE");
    },
  },
};
</script>

<style scoped>
.order-list {
  border: 1px solid rgba(0, 0, 0, 0.12);
  border-radius: 8px;
  overflow: hidden;
}
.order-row {
  display: grid;
  grid-template-columns: 28px 48px 1fr 110px 90px;
  align-items: center;
  gap: 8px;
  padding: 6px 12px;
  font-size: 13px;
  border-top: 1px solid rgba(0, 0, 0, 0.06);
  background: #fff;
}
.order-row--head {
  border-top: none;
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: rgba(0, 0, 0, 0.45);
  background: rgba(0, 0, 0, 0.03);
}
.order-row--ghost {
  opacity: 0.4;
}
.order-row--moved {
  background: rgba(25, 118, 210, 0.08);
}
.order-row__handle {
  cursor: grab;
}
.order-row__handle--off {
  cursor: not-allowed;
  opacity: 0.3;
}
.order-row__place {
  color: rgba(0, 0, 0, 0.45);
}
.order-row__title {
  font-weight: 500;
}
.order-row__muted {
  color: rgba(0, 0, 0, 0.55);
}
.order-row__value {
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.order-row__tie {
  margin-left: 4px;
  color: #e65100;
  font-weight: 700;
}
.card-img {
  position: relative;
  height: 90px;
  overflow: hidden;
}
.card-place {
  position: absolute;
  top: 8px;
  left: 8px;
  padding: 0 8px;
  border-radius: 10px;
  background: rgba(0, 0, 0, 0.6);
  color: #fff;
  font-size: 12px;
}
</style>
