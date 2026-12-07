import { describe, expect, it } from "vitest";
import { mountComponent } from "@tests/unit/support/mount";
import Search from "@/components/commons/Search.vue";

const ROOMS = [
  { title: "Beta", timeCreated: 2 },
  { title: "Alpha", timeCreated: 3 },
  { title: "Gamma", timeCreated: 1 },
];

const SORT_OPTIONS = [
  { text: "Titel", value: "title" },
  { text: "Erstellt", value: "timeCreated" },
];

function mountSearch(propsData = {}, options = {}) {
  return mountComponent(Search, {
    propsData: {
      items: ROOMS,
      keys: ["title"],
      fields: "Titel",
      showFilters: false,
      sortable: true,
      sortOptions: SORT_OPTIONS,
      ...propsData,
    },
    ...options,
  });
}

/** The titles of the list the search last handed on, in order. */
function listed(wrapper) {
  const calls = wrapper.emitted("input");
  return calls[calls.length - 1][0].map((room) => room.title);
}

async function clickField(wrapper, label) {
  await wrapper
    .findAll("[data-test='sort-field']")
    .wrappers.find((field) => field.text().startsWith(label))
    .trigger("click");
}

/**
 * The bookable lists sort in the row beneath the search band: a field sorts
 * by it, clicked again it turns, the cross resets to the list's own order.
 * The direction stays when another field is picked, as it did with the
 * separate arrows before ECCdigital/tickets#57.
 */
describe("Search — sorting in the row beneath the band", () => {
  it("lists in the items' own order until a field is picked", () => {
    const wrapper = mountSearch();

    expect(listed(wrapper)).toEqual(["Beta", "Alpha", "Gamma"]);
  });

  it("sorts ascending by the field picked, descending once it is clicked again", async () => {
    const wrapper = mountSearch();

    await clickField(wrapper, "Titel");
    expect(listed(wrapper)).toEqual(["Alpha", "Beta", "Gamma"]);

    await clickField(wrapper, "Titel");
    expect(listed(wrapper)).toEqual(["Gamma", "Beta", "Alpha"]);
  });

  it("keeps the direction when another field is picked", async () => {
    const wrapper = mountSearch();
    await clickField(wrapper, "Titel");
    await clickField(wrapper, "Titel");

    await clickField(wrapper, "Erstellt");

    expect(listed(wrapper)).toEqual(["Alpha", "Beta", "Gamma"]);
  });

  it("goes back to the items' own order with the cross", async () => {
    const wrapper = mountSearch();
    await clickField(wrapper, "Titel");

    await wrapper.find("[data-test='sort-reset']").trigger("click");

    expect(listed(wrapper)).toEqual(["Beta", "Alpha", "Gamma"]);
  });

  it("draws no row on a list that does not sort", () => {
    const wrapper = mountSearch({ sortable: false });

    expect(wrapper.find(".scb-toolbar").exists()).toBe(false);
  });
});

/**
 * The bookable lists open sorted by Priorität, higher first
 * (ECCdigital/tickets#1430): the page preselects the field and hands the
 * items newest first, so a tie keeps that order. A bookable without a
 * value counts as the option's fallback, 50. The option is `reverse`:
 * importance rises towards the top, so ascending lists the highest first.
 */
describe("Search — a sorting the page preselects", () => {
  const PRIORITY_OPTIONS = [
    { text: "Priorität", value: "sortPriority", fallback: 50, reverse: true },
    { text: "Titel", value: "title" },
    { text: "Erstellt", value: "timeCreated" },
  ];

  function mountPreselected(items) {
    return mountSearch({
      items,
      sortOptions: PRIORITY_OPTIONS,
      defaultSortBy: "sortPriority",
      defaultSortDir: "asc",
    });
  }

  it("lists by priority, higher first, a tie in the order handed in", () => {
    const wrapper = mountPreselected([
      { title: "30", sortPriority: 30 },
      { title: "70", sortPriority: 70 },
      { title: "50a", sortPriority: 50 },
      { title: "50b", sortPriority: 50 },
    ]);

    expect(listed(wrapper)).toEqual(["70", "50a", "50b", "30"]);
  });

  it("counts an item without a priority as 50", () => {
    const wrapper = mountPreselected([
      { title: "49", sortPriority: 49 },
      { title: "none" },
      { title: "51", sortPriority: 51 },
    ]);

    expect(listed(wrapper)).toEqual(["51", "none", "49"]);
  });

  it("marks the preselected field with its direction", () => {
    const wrapper = mountPreselected([{ title: "A", sortPriority: 50 }]);

    const active = wrapper.find(".scb-toolbar-row__field--active");
    expect(active.text()).toBe("Priorität");
    expect(active.find(".mdi-arrow-up").exists()).toBe(true);
    expect(active.attributes("aria-label")).toBe("Priorität, aufsteigend");
  });

  it("lists the lowest priority first once the field is turned", async () => {
    const wrapper = mountPreselected([
      { title: "70", sortPriority: 70 },
      { title: "50a", sortPriority: 50 },
      { title: "30", sortPriority: 30 },
      { title: "50b", sortPriority: 50 },
    ]);

    await clickField(wrapper, "Priorität");

    expect(listed(wrapper)).toEqual(["30", "50a", "50b", "70"]);
    expect(
      wrapper.find(".scb-toolbar-row__field--active .mdi-arrow-down").exists()
    ).toBe(true);
  });

  it("sorts ascending by another field once it is picked", async () => {
    const wrapper = mountPreselected([
      { title: "Beta", sortPriority: 70 },
      { title: "Gamma", sortPriority: 30 },
      { title: "Alpha", sortPriority: 50 },
    ]);

    await clickField(wrapper, "Titel");

    expect(listed(wrapper)).toEqual(["Alpha", "Beta", "Gamma"]);
  });

  it("starts ascending by another field after the cross, too", async () => {
    const wrapper = mountPreselected([
      { title: "Beta", sortPriority: 70 },
      { title: "Gamma", sortPriority: 30 },
      { title: "Alpha", sortPriority: 50 },
    ]);
    await wrapper.find("[data-test='sort-reset']").trigger("click");

    await clickField(wrapper, "Titel");

    expect(listed(wrapper)).toEqual(["Alpha", "Beta", "Gamma"]);
  });

  it("keeps a direction the user turned when another field is picked", async () => {
    const wrapper = mountPreselected([
      { title: "Beta", sortPriority: 70, timeCreated: 2 },
      { title: "Gamma", sortPriority: 30, timeCreated: 1 },
      { title: "Alpha", sortPriority: 50, timeCreated: 3 },
    ]);
    await clickField(wrapper, "Titel");
    await clickField(wrapper, "Titel");

    await clickField(wrapper, "Erstellt");

    expect(listed(wrapper)).toEqual(["Alpha", "Beta", "Gamma"]);
  });
});

/** A further action as a page hands it to the search: the iCal export. */
const EXPORT = {
  render(h) {
    return h("button", { attrs: { "data-test": "export" } }, "Exportieren");
  },
};

describe("Search — further actions in the row", () => {
  it("puts a page's actions right of the sorting", () => {
    const wrapper = mountSearch({}, { slots: { actions: EXPORT } });

    expect(wrapper.find("[data-test='row-end']").text()).toMatch(
      /Titel\s+Erstellt\s+Exportieren$/
    );
  });

  it("draws the row for actions alone, without sorting", () => {
    const wrapper = mountSearch(
      { sortable: false },
      { slots: { actions: EXPORT } }
    );

    expect(wrapper.find("[data-test='sort']").exists()).toBe(false);
    expect(
      wrapper.find("[data-test='row-end'] [data-test='export']").exists()
    ).toBe(true);
  });
});

const PUBLIC = {
  key: "public",
  label: "Öffentlich",
  multiple: false,
  segmented: true,
  empty: "all",
  options: [
    { value: "all", label: "Alle" },
    { value: "yes", label: "Ja" },
  ],
  matches: (room, selection) => room.isPublic === (selection === "yes"),
};

const SIZE = {
  key: "size",
  label: "Größe",
  range: true,
  matches: (room, { from }) => room.timeCreated >= from,
};

/**
 * A page's field filters sit behind the funnel before the tags and apply
 * together, with the text search too.
 */
describe("Search — field filters behind the funnel", () => {
  const rooms = [
    { title: "Alpha", timeCreated: 3, isPublic: true },
    { title: "Beta", timeCreated: 2, isPublic: false },
    { title: "Alpine", timeCreated: 1, isPublic: true },
  ];

  function mountFiltered() {
    return mountSearch({
      items: rooms,
      showFilters: true,
      sortable: false,
      fieldFilters: [PUBLIC, SIZE],
    });
  }

  const filter = (wrapper, key, selection) =>
    wrapper
      .findComponent({ name: "SearchBar" })
      .vm.$emit("filter", key, selection);

  it("lists everything while each filter stands on its empty selection", () => {
    const wrapper = mountFiltered();

    expect(listed(wrapper)).toEqual(["Alpha", "Beta", "Alpine"]);
    expect(
      wrapper.findComponent({ name: "SearchBar" }).props("filters")
    ).toHaveLength(3);
  });

  it("narrows the list at once when a filter changes", async () => {
    const wrapper = mountFiltered();

    await filter(wrapper, "public", "yes");

    expect(listed(wrapper)).toEqual(["Alpha", "Alpine"]);
  });

  it("applies set filters together", async () => {
    const wrapper = mountFiltered();

    await filter(wrapper, "public", "yes");
    await filter(wrapper, "size", { from: 2, to: null });

    expect(listed(wrapper)).toEqual(["Alpha"]);
  });

  it("lists everything again once a filter is reset", async () => {
    const wrapper = mountFiltered();
    await filter(wrapper, "public", "yes");

    await filter(wrapper, "public", "all");

    expect(listed(wrapper)).toEqual(["Alpha", "Beta", "Alpine"]);
  });
});
