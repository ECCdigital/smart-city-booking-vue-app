import { describe, expect, it } from "vitest";
import { mountComponent } from "@tests/unit/support/mount";
import SortableList from "@/components/SortableList.vue";

const AVAILABLE = [
  { id: "C", title: "Bestuhlung", type: "resource" },
  { id: "D", title: "Beamer", type: "resource" },
];

const ORPHAN = { bookableId: "X", mandatory: true };
const CHAIRS = { bookableId: "C", mandatory: false };
const BEAMER = { bookableId: "D", mandatory: false };

function mountList(props) {
  return mountComponent(SortableList, {
    propsData: {
      availableItems: AVAILABLE,
      entryId: (entry) => entry.bookableId,
      testId: "list",
      ...props,
    },
  });
}

const rows = (wrapper) => wrapper.findAll(".v-list > .v-list-item").wrappers;
const missingRows = (wrapper) =>
  wrapper.findAll("[data-test='list-missing']").wrappers;
const lastUpdate = (wrapper) => wrapper.emitted("update:items").at(-1)[0];

/** The button of a row by its accessible name. */
const rowButton = (row, label) => row.find(`button[aria-label='${label}']`);

describe("SortableList", () => {
  it("hides an entry without its item by default", () => {
    const wrapper = mountList({ items: [ORPHAN, CHAIRS] });

    expect(rows(wrapper)).toHaveLength(1);
    expect(wrapper.text()).toContain("Bestuhlung");
    expect(wrapper.text()).not.toContain("Buchungsobjekt nicht vorhanden");
  });

  it("shows an entry without its item as a row in its place", () => {
    const wrapper = mountList({ items: [ORPHAN, CHAIRS], showMissing: true });

    expect(rows(wrapper)).toHaveLength(2);
    const [missing] = missingRows(wrapper);
    expect(missing.element).toBe(rows(wrapper)[0].element);
    expect(missing.text()).toContain("Buchungsobjekt nicht vorhanden");
    expect(missing.find(".v-chip").text()).toBe("ID: X");
    expect(rows(wrapper)[1].text()).toContain("Bestuhlung");
  });

  it("removes the missing entry like any other", async () => {
    const wrapper = mountList({ items: [ORPHAN, CHAIRS], showMissing: true });

    await rowButton(missingRows(wrapper)[0], "Entfernen").trigger("click");

    expect(lastUpdate(wrapper)).toEqual([CHAIRS]);
  });

  it("moves by the place in `items`, past a missing entry", async () => {
    const wrapper = mountList({
      items: [CHAIRS, ORPHAN, BEAMER],
      showMissing: true,
    });

    await rowButton(rows(wrapper)[0], "Nach unten verschieben").trigger(
      "click"
    );
    expect(lastUpdate(wrapper)).toEqual([ORPHAN, CHAIRS, BEAMER]);

    await rowButton(rows(wrapper)[2], "Nach oben verschieben").trigger("click");
    expect(lastUpdate(wrapper)).toEqual([CHAIRS, BEAMER, ORPHAN]);
  });

  it("offers a missing entry no up and down, only remove", () => {
    const wrapper = mountList({
      items: [CHAIRS, ORPHAN, BEAMER],
      showMissing: true,
    });

    const labels = missingRows(wrapper)[0]
      .findAll("button")
      .wrappers.map((entry) => entry.attributes("aria-label"));
    expect(labels).toEqual(["Entfernen"]);
  });

  it("names every icon button for assistive technology", () => {
    const wrapper = mountList({ items: [CHAIRS, BEAMER] });

    const labels = wrapper
      .findAll(".v-list button")
      .wrappers.map((entry) => entry.attributes("aria-label"));
    expect(labels).toEqual([
      "Nach unten verschieben",
      "Entfernen",
      "Nach oben verschieben",
      "Entfernen",
    ]);
  });

  it("hands the missing entry to the slot `missing`", () => {
    const wrapper = mountComponent(SortableList, {
      propsData: {
        items: [ORPHAN],
        availableItems: AVAILABLE,
        entryId: (entry) => entry.bookableId,
        showMissing: true,
      },
      scopedSlots: {
        missing: '<span class="hint">{{ props.entry.bookableId }}</span>',
      },
    });

    expect(wrapper.find(".hint").text()).toBe("X");
  });

  it("puts the slot `missing-note` on a line beneath the missing entry", () => {
    const wrapper = mountComponent(SortableList, {
      propsData: {
        items: [ORPHAN, CHAIRS],
        availableItems: AVAILABLE,
        entryId: (entry) => entry.bookableId,
        showMissing: true,
      },
      scopedSlots: {
        "missing-note":
          '<span class="note">{{ props.entry.bookableId }}</span>',
      },
    });

    const notes = wrapper.findAll(".note").wrappers;
    expect(notes.map((note) => note.text())).toEqual(["X"]);
    const missing = wrapper.find("[data-test='sortable-missing']").element;
    expect(missing.contains(notes[0].element)).toBe(false);
    expect(missing.nextElementSibling.contains(notes[0].element)).toBe(true);
  });
});
