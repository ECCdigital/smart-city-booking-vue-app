import { beforeEach, describe, expect, it, vi } from "vitest";
import { mountEditing } from "@tests/unit/support/bookableEditing";
import { flushPromises } from "@tests/unit/support/api";
import { chooseOption } from "@tests/unit/support/vuetify";
import Bookable from "@/entities/bookable";
import BookableEditIdentity from "@/components/Bookable/Edit/BookableEditIdentity.vue";

vi.mock("@/services/api/ApiEventService", () => ({
  default: { getEvents: vi.fn() },
}));
vi.mock("@/services/api/ApiTagsService", () => ({
  default: { getTags: vi.fn(), getFlags: vi.fn() },
}));

import ApiEventService from "@/services/api/ApiEventService";
import ApiTagsService from "@/services/api/ApiTagsService";

const stub = (name, props = {}) => ({
  name,
  props: { value: null, label: String, ...props },
  render(h) {
    return h("div", { attrs: { "data-test": `stub-${name}` } }, this.label);
  },
});

const STUBS = {
  MediaReferenceList: stub("MediaReferenceList", {
    publicOnly: Boolean,
    publicOnlyReason: String,
  }),
  LocationInput: stub("LocationInput", {
    stored: { type: [Object, String], default: undefined },
    tenantId: String,
  }),
  Tiptap: stub("Tiptap", { minHeight: [String, Number] }),
};

const bookable = (overrides = {}) =>
  new Bookable({
    tenantId: "t-own",
    type: "room",
    title: "Saal",
    ...overrides,
  }).toPlain();

/** The Grunddaten as BookableEdit hosts them, in either mode. */
const mountBasics = ({ isNew = false, expertMode, saved, ...overrides } = {}) =>
  mountEditing(BookableEditIdentity, {
    bookable: bookable(overrides),
    expertMode,
    saved: saved && bookable(saved),
    propsData: { isNew },
    stubs: STUBS,
  });

const find = (wrapper, test) => wrapper.find(`[data-test='${test}']`);

describe("BookableEditIdentity - the Grunddaten in two groups", () => {
  beforeEach(() => {
    ApiEventService.getEvents.mockReset();
    ApiEventService.getEvents.mockResolvedValue({ data: [] });
    ApiTagsService.getTags.mockReset();
    ApiTagsService.getTags.mockResolvedValue({ data: [] });
    ApiTagsService.getFlags.mockReset();
    ApiTagsService.getFlags.mockResolvedValue({ data: [] });
  });

  it("shows what Buchende see in the catalog, then what only the administration sees", () => {
    const { wrapper } = mountBasics({ type: "ticket" });

    const catalog = find(wrapper, "basics-catalog");
    const admin = find(wrapper, "basics-admin");
    expect(catalog.text()).toContain("Das sehen Buchende im Katalog");
    for (const label of [
      "Titel",
      "Beschreibung",
      "Merkmale",
      "Bilder",
      "Standort",
    ]) {
      expect(catalog.text()).toContain(label);
    }
    expect(admin.text()).toContain("Nur für die Verwaltung");
    for (const label of ["Typ", "Veranstaltung", "Interne Tags"]) {
      expect(admin.text()).toContain(label);
    }
  });

  it("shows the hint under every field without being asked", () => {
    const { wrapper } = mountBasics({ type: "ticket" });

    for (const hint of [
      "Daran erkennen Buchende das Objekt",
      "Steht auf der Objektseite im Katalog",
      "Kurze Vorteile neben der Beschreibung",
      "Das erste Bild ist das Titelbild im Katalog.",
      "Wo Buchende hin müssen.",
      "Wird beim Anlegen festgelegt.",
      "Verknüpft das Ticket mit einer Veranstaltung",
      "Zum Filtern und Gruppieren in der Verwaltung.",
    ]) {
      expect(wrapper.text()).toContain(hint);
    }
  });

  it("gives the description the same height as everywhere", () => {
    const { wrapper } = mountBasics();

    expect(wrapper.findComponent({ name: "Tiptap" }).props("minHeight")).toBe(
      180
    );
  });
});

describe("BookableEditIdentity - Titel", () => {
  const leaveTitle = async (wrapper, value) => {
    const input = find(wrapper, "flow-title").find("input");
    await input.setValue(value);
    await input.trigger("blur");
    await wrapper.vm.$nextTick();
  };

  it.each([
    ["empty", ""],
    ["only spaces", "   "],
  ])("asks for a title once an %s one is left", async (_, value) => {
    const { wrapper } = mountBasics();

    await leaveTitle(wrapper, value);

    expect(wrapper.text()).toContain("Bitte einen Titel eingeben.");
  });

  it("says nothing about a title that is there", async () => {
    const { wrapper, patches } = mountBasics();

    await leaveTitle(wrapper, "Aula");

    expect(wrapper.text()).not.toContain("Bitte einen Titel eingeben.");
    expect(patches).toEqual([{ title: "Aula" }]);
  });
});

describe("BookableEditIdentity - Typ and Veranstaltung", () => {
  beforeEach(() => {
    ApiEventService.getEvents.mockReset();
    ApiEventService.getEvents.mockResolvedValue({
      data: [{ id: "e1", information: { name: "Sommerfest" } }],
    });
    ApiTagsService.getTags.mockResolvedValue({ data: [] });
  });

  const typeField = (wrapper) =>
    wrapper
      .findAllComponents({ name: "v-select" })
      .wrappers.find((select) => select.props("label") === "Typ");

  it("lets the type be chosen while the bookable is created", async () => {
    const { wrapper, patches } = mountBasics({ isNew: true });

    expect(typeField(wrapper).props("readonly")).toBe(false);
    expect(wrapper.text()).not.toContain("Wird beim Anlegen festgelegt.");
    await chooseOption(wrapper, "Typ", "Ticket");

    expect(patches).toEqual([{ type: "ticket" }]);
  });

  it("only shows the type of a bookable that exists, and why", () => {
    const { wrapper } = mountBasics({ type: "ticket" });

    expect(typeField(wrapper).props("readonly")).toBe(true);
    expect(typeField(wrapper).text()).toContain("Ticket");
    expect(typeField(wrapper).text()).toContain(
      "Wird beim Anlegen festgelegt."
    );
  });

  it("offers the events of the bookable's tenant", async () => {
    const { wrapper } = mountBasics({ type: "ticket" });
    await flushPromises();

    expect(ApiEventService.getEvents).toHaveBeenCalledWith("t-own");
    await chooseOption(wrapper, "Veranstaltung", "Sommerfest");
    expect(find(wrapper, "flow-event").exists()).toBe(true);
  });

  it("asks for no events while the bookable is no ticket", async () => {
    const { wrapper } = mountBasics({ type: "room" });
    await flushPromises();

    expect(ApiEventService.getEvents).not.toHaveBeenCalled();
    expect(find(wrapper, "flow-event").exists()).toBe(false);
  });

  it("loads the events again each time the type becomes Ticket", async () => {
    const { wrapper } = mountBasics({ isNew: true, type: "ticket" });
    await flushPromises();

    await chooseOption(wrapper, "Typ", "Raum");
    await chooseOption(wrapper, "Typ", "Ticket");

    expect(ApiEventService.getEvents).toHaveBeenCalledTimes(2);
    expect(ApiEventService.getEvents).toHaveBeenLastCalledWith("t-own");
  });

  it("links the chosen event", async () => {
    const { wrapper, patches } = mountBasics({ type: "ticket" });
    await flushPromises();

    await chooseOption(wrapper, "Veranstaltung", "Sommerfest");
    expect(patches).toEqual([{ eventId: "e1" }]);
  });

  it.each([
    [
      true,
      true,
      "Die Veranstaltung wird auf Webseiten und im Katalog angezeigt.",
    ],
    [
      true,
      false,
      "Die Veranstaltung wird nur auf Webseiten angezeigt, nicht im Katalog.",
    ],
    [
      false,
      true,
      "Die Veranstaltung wird nur im Katalog angezeigt, nicht auf Webseiten.",
    ],
    [
      false,
      false,
      "Die Veranstaltung wird weder auf Webseiten noch im Katalog angezeigt.",
    ],
  ])(
    "says where the chosen event is listed (Webseiten %s, Katalog %s)",
    async (isPublic, isListedInCatalog, text) => {
      ApiEventService.getEvents.mockResolvedValue({
        data: [
          {
            id: "e1",
            information: { name: "Sommerfest" },
            isPublic,
            isListedInCatalog,
          },
        ],
      });
      const { wrapper } = mountBasics({ type: "ticket", eventId: "e1" });
      await flushPromises();

      const hint = find(wrapper, "flow-event-listing");
      expect(hint.text()).toContain("Wo ist die Veranstaltung sichtbar?");
      expect(find(wrapper, "flow-event-listing-text").text()).toBe(text);
      // Inside a live region, so a screen reader reads it on a new choice.
      expect(hint.element.parentElement.getAttribute("aria-live")).toBe(
        "polite"
      );
    }
  );

  it("shows the ticket's own switches beside it, as icons with a text", async () => {
    ApiEventService.getEvents.mockResolvedValue({
      data: [{ id: "e1", information: { name: "Sommerfest" }, isPublic: true }],
    });
    const { wrapper } = mountBasics({
      type: "ticket",
      eventId: "e1",
      isPublic: false,
      isListedInCatalog: true,
    });
    await flushPromises();

    expect(find(wrapper, "flow-ticket-listing").text()).toContain(
      "Sichtbarkeit dieses Tickets:"
    );
    const channel = (field) => find(wrapper, `flow-ticket-listing-${field}`);
    const icon = (field) => channel(field).find(".v-icon");
    expect(icon("isPublic").classes()).toContain("mdi-checkbox-blank-outline");
    expect(icon("isListedInCatalog").classes()).toContain(
      "mdi-checkbox-marked-outline"
    );
    // The icon is decoration; the hidden text says the state.
    expect(channel("isPublic").find(".v-icon").attributes("aria-hidden")).toBe(
      "true"
    );
    expect(channel("isPublic").find(".d-sr-only").text()).toBe(
      "nicht angezeigt"
    );
    expect(channel("isListedInCatalog").find(".d-sr-only").text()).toBe(
      "angezeigt"
    );
    // Nothing to click: shown only, set in „Veröffentlichung“.
    expect(find(wrapper, "flow-ticket-listing").find("input").exists()).toBe(
      false
    );
  });

  it("says nothing while no event is chosen", async () => {
    const { wrapper } = mountBasics({ type: "ticket" });
    await flushPromises();

    expect(find(wrapper, "flow-event-listing").exists()).toBe(false);
  });
});

describe("BookableEditIdentity - Merkmale and Interne Tags", () => {
  beforeEach(() => {
    ApiEventService.getEvents.mockResolvedValue({ data: [] });
    ApiTagsService.getTags.mockReset();
    ApiTagsService.getTags.mockResolvedValue({ data: ["Innenstadt", "Saal"] });
    ApiTagsService.getFlags.mockReset();
    ApiTagsService.getFlags.mockResolvedValue({ data: ["WLAN", "Beamer"] });
  });

  const take = async (wrapper, test, text) => {
    const input = find(wrapper, test).find("input");
    await input.setValue(text);
    await input.trigger("keydown", { key: "Enter", keyCode: 13 });
    await wrapper.vm.$nextTick();
  };

  it("takes a Merkmal as it is typed, without changing the bookable handed in", async () => {
    const {
      wrapper,
      patches,
      bookable: handedIn,
      stored,
    } = mountBasics({
      flags: ["WLAN"],
    });

    await take(wrapper, "flow-flags", "Beamer");

    expect(patches).toEqual([{ flags: ["WLAN", "Beamer"] }]);
    expect(handedIn).toEqual(stored);
  });

  it("takes an Interner Tag the same way", async () => {
    const { wrapper, patches } = mountBasics({ tags: ["Saal"] });

    await take(wrapper, "flow-tags", "Nord");

    expect(patches).toEqual([{ tags: ["Saal", "Nord"] }]);
  });

  it("drops a chip with its cross", async () => {
    const { wrapper, patches } = mountBasics({ flags: ["WLAN", "Beamer"] });

    await find(wrapper, "flow-flags")
      .findAll(".v-chip__close")
      .at(0)
      .trigger("click");

    expect(patches).toEqual([{ flags: ["Beamer"] }]);
  });

  it("suggests the tags of the bookable's tenant", async () => {
    const { wrapper } = mountBasics({ tags: [] });
    await flushPromises();

    expect(ApiTagsService.getTags).toHaveBeenCalledWith("t-own");
    const tags = wrapper
      .findAllComponents({ name: "v-combobox" })
      .wrappers.find((field) => field.props("label") === "Interne Tags");
    expect(tags.props("items")).toEqual(["Innenstadt", "Saal"]);
  });

  it("suggests the Merkmale of the tenant's bookables", async () => {
    const { wrapper } = mountBasics({ expertMode: false });
    await flushPromises();

    expect(ApiTagsService.getFlags).toHaveBeenCalledWith("t-own");
    const flags = wrapper
      .findAllComponents({ name: "v-combobox" })
      .wrappers.find((field) => field.props("label") === "Merkmale");
    expect(flags.props("items")).toEqual(["WLAN", "Beamer"]);
  });

  it.each([
    ["leaves out unused Interne Tags without expert mode", { tags: [] }, false],
    ["shows Interne Tags in use without expert mode", { tags: ["Saal"] }, true],
    [
      "keeps Interne Tags the stored bookable uses",
      { tags: [], saved: { tags: ["Saal"] } },
      true,
    ],
  ])("%s", async (_, overrides, shown) => {
    const { wrapper } = mountBasics({ expertMode: false, ...overrides });
    await flushPromises();

    expect(find(wrapper, "flow-tags").exists()).toBe(shown);
    expect(ApiTagsService.getTags).toHaveBeenCalledTimes(shown ? 1 : 0);
  });
});

describe("BookableEditIdentity - Sortierpriorität", () => {
  beforeEach(() => {
    ApiEventService.getEvents.mockResolvedValue({ data: [] });
    ApiTagsService.getTags.mockResolvedValue({ data: [] });
    ApiTagsService.getFlags.mockResolvedValue({ data: [] });
  });

  // It is a card of the tab „Sonstiges“ (BookableEditSortPriority.spec.js).
  it("leaves the Sortierpriorität to the tab „Sonstiges“", () => {
    const { wrapper } = mountBasics({ sortPriority: 70, expertMode: true });

    expect(find(wrapper, "sort-priority").exists()).toBe(false);
  });
});

describe("BookableEditIdentity - Bilder", () => {
  beforeEach(() => {
    ApiEventService.getEvents.mockResolvedValue({ data: [] });
    ApiTagsService.getTags.mockResolvedValue({ data: [] });
  });

  const LEGACY = "https://example.org/cover.jpg";

  it("names the old cover and takes it over as the first image in one patch", async () => {
    const {
      wrapper,
      patches,
      bookable: handedIn,
      stored,
    } = mountBasics({
      images: [],
      imgUrl: LEGACY,
    });

    expect(find(wrapper, "legacy-cover").text()).toContain(LEGACY);
    await find(wrapper, "legacy-cover-adopt").trigger("click");

    expect(patches).toEqual([
      {
        images: [{ source: "external", mediaId: null, url: LEGACY }],
        imgUrl: "",
      },
    ]);
    expect(handedIn).toEqual(stored);
    expect(find(wrapper, "legacy-cover").exists()).toBe(false);
  });

  it("says nothing of an old cover once images are there", () => {
    const { wrapper } = mountBasics({
      images: [{ source: "external", mediaId: null, url: "x" }],
      imgUrl: LEGACY,
    });

    expect(find(wrapper, "legacy-cover").exists()).toBe(false);
  });

  it("tells a public bookable why it cannot choose internal media", () => {
    const { wrapper } = mountBasics({ isPublic: true });

    const list = wrapper.findComponent({ name: "MediaReferenceList" });
    expect(list.props("publicOnly")).toBe(true);
    expect(list.props("publicOnlyReason")).toBe(
      "Dieses Buchungsobjekt ist öffentlich sichtbar, interne Medien können hier nicht gespeichert werden."
    );
  });
});

describe("BookableEditIdentity - location", () => {
  beforeEach(() => {
    ApiEventService.getEvents.mockResolvedValue({ data: [] });
    ApiTagsService.getTags.mockResolvedValue({ data: [] });
  });

  const OLD_TEXT = "Sportplatz Kaltenborner Straße, Guben";
  const locationInput = (wrapper) =>
    wrapper.findComponent({ name: "LocationInput" });

  it("edits the location with the location input, of the bookable's tenant", () => {
    const { wrapper } = mountBasics({ location: OLD_TEXT });

    expect(locationInput(wrapper).props("value")).toBe(OLD_TEXT);
    expect(locationInput(wrapper).props("tenantId")).toBe("t-own");
    expect(wrapper.text()).not.toContain("Adresse");
  });

  it("patches the location as the input hands it out", () => {
    const { wrapper, patches } = mountBasics();
    const location = {
      address: { city: "Guben", country_code: "DE" },
      display_address: "Guben",
      coordinates: { type: "Point", points: [14.71, 51.95] },
      meta: { source: "manual", additional: null },
    };

    locationInput(wrapper).vm.$emit("input", location);

    expect(patches).toEqual([{ location }]);
  });

  it("measures the location against the stored bookable's", () => {
    const { wrapper } = mountBasics({
      id: "b1",
      expertMode: true,
      location: "edited",
      saved: { id: "b1", location: OLD_TEXT },
    });

    expect(locationInput(wrapper).props("stored")).toBe(OLD_TEXT);
  });

  it("measures a new bookable's location against none", () => {
    const { wrapper } = mountBasics({ isNew: true, expertMode: true });

    expect(locationInput(wrapper).props("stored")).toBeNull();
  });
});
