import { describe, expect, it } from "vitest";
import Vuex from "vuex";
import { mountEditing } from "@tests/unit/support/bookableEditing";
import Bookable from "@/entities/bookable";
import BookableEditTab from "@/components/Bookable/Edit/BookableEditTab.vue";
import { BOOKABLE_EDIT_TABS } from "@/components/Bookable/Edit/bookableEditTabs";

// The areas stand aside: each has its own spec. A stub shows what it got.
const area = (name) => ({
  name,
  props: ["bookable", "sectionTarget"],
  render(h) {
    return h(
      "button",
      {
        attrs: {
          "data-test": `area-${name}`,
          "data-section-target": this.sectionTarget || "",
        },
        on: { click: () => this.$emit("update:bookable", { touched: name }) },
      },
      name
    );
  },
});

const AREAS = [
  "BookableEditAccessLocks",
  "BookableEditCheckoutBookables",
  "BookableEditHierarchy",
  "BookableEditPermission",
  "BookableEditConfirmation",
  "BookableEditGroupBooking",
  "BookableEditCancellation",
  "BookableEditAttachments",
  "BookableEditCustomFields",
  "BookableEditRequiredFields",
  "BookableEditBookingNotes",
  "BookableEditUploadFields",
  "BookableEditSortPriority",
];
const stubs = Object.fromEntries(AREAS.map((name) => [name, area(name)]));

const tab = (key) => BOOKABLE_EDIT_TABS.find((entry) => entry.key === key);

// A new bookable as BookableEdit creates it, Pflichtfelder as the backend's
// schema has them: no expert option in use.
const bookable = (overrides = {}) =>
  new Bookable({
    id: "b1",
    tenantId: "t1",
    title: "Saal",
    requiredFields: ["address", "zipCode", "city"],
    ...overrides,
  }).toPlain();

const mountTab = (
  key,
  { overrides, expertMode, sectionTarget, store = new Vuex.Store({}) } = {}
) =>
  mountEditing(BookableEditTab, {
    bookable: bookable(overrides),
    expertMode,
    propsData: { tab: tab(key), sectionTarget },
    store,
    stubs,
  });

/**
 * A store whose current tenant has customer uploads on or off, under an
 * instance that has cleared them (or not).
 */
const tenantStore = (enabled, cleared = true) =>
  new Vuex.Store({
    modules: {
      instance: {
        namespaced: true,
        getters: {
          instance: () => ({ customerUploads: { enabled: cleared } }),
        },
      },
      tenants: {
        namespaced: true,
        getters: {
          currentTenant: () => ({
            id: "t1",
            customerUploads: { enabled, formats: ["pdf"] },
          }),
        },
      },
    },
  });

/** The cards of the tab: their headings, in order. */
const cardTitles = (wrapper) =>
  wrapper
    .findAll(".section-card .section-header")
    .wrappers.map((title) => title.text());

const CARD_TABS = [
  "accessLocks",
  "relatedBookables",
  "permissions",
  "attachments",
  "customFields",
  "additional",
];

describe("BookableEditTab - a tab of the editing page made of cards", () => {
  it("frames each area as a card under its name, under the tab's", () => {
    const { wrapper } = mountTab("relatedBookables");

    expect(wrapper.find(".base-section").text()).toContain("Abhängigkeiten");
    expect(cardTitles(wrapper)).toEqual(["Zusatzobjekte", "Hierarchie"]);
    expect(
      wrapper
        .find("#be-section-related-hierarchy")
        .find("[data-test='area-BookableEditHierarchy']")
        .exists()
    ).toBe(true);
  });

  it("names the areas the same way across the tabs", () => {
    const titles = CARD_TABS.flatMap((key) =>
      cardTitles(mountTab(key).wrapper)
    );

    expect(titles).toEqual([
      "Schließsysteme",
      "Zusatzobjekte",
      "Hierarchie",
      "Wer darf buchen?",
      "Bestätigung",
      "Serienbuchung",
      "Stornierung",
      "Anhänge",
      "Eigene Felder",
      "Pflichtfelder",
      "Buchungshinweise",
      "Sortierpriorität",
    ]);
  });

  it("frames „Wer darf buchen?“ as the first card of Berechtigungen", () => {
    const { wrapper } = mountTab("permissions");
    const card = wrapper.find("#be-section-permissions-access");

    expect(card.find(".section-header").text()).toBe("Wer darf buchen?");
    expect(
      card.find("[data-test='area-BookableEditPermission']").exists()
    ).toBe(true);
    expect(
      card.element.compareDocumentPosition(
        wrapper.find("#be-section-permissions-group-booking").element
      ) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it("frames the Bestätigung as the card after „Wer darf buchen?“", () => {
    const { wrapper } = mountTab("permissions");
    const card = wrapper.find("#be-section-permissions-confirmation");

    expect(card.find(".section-header").text()).toBe("Bestätigung");
    expect(
      card.find("[data-test='area-BookableEditConfirmation']").exists()
    ).toBe(true);
    expect(
      wrapper
        .find("#be-section-permissions-access")
        .element.compareDocumentPosition(card.element) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it("hands an area's patch on as it is", async () => {
    const { wrapper, patches } = mountTab("additional");

    await wrapper
      .find("[data-test='area-BookableEditBookingNotes']")
      .trigger("click");

    expect(patches).toEqual([{ touched: "BookableEditBookingNotes" }]);
  });

  it("hands the section to open on to Eigene Felder", () => {
    const { wrapper } = mountTab("customFields", {
      sectionTarget: "customFields-definitions",
    });

    expect(
      wrapper
        .find("[data-test='area-BookableEditCustomFields']")
        .attributes("data-section-target")
    ).toBe("customFields-definitions");
  });
});

describe("BookableEditTab - Upload-Felder", () => {
  it("shows the upload fields after Eigene Felder while the tenant has customer uploads enabled", () => {
    const { wrapper } = mountTab("customFields", { store: tenantStore(true) });

    expect(cardTitles(wrapper)).toEqual(["Eigene Felder", "Upload-Felder"]);
  });

  it("shows no upload fields without the tenant's switch", () => {
    const { wrapper } = mountTab("customFields", { store: tenantStore(false) });

    expect(cardTitles(wrapper)).toEqual(["Eigene Felder"]);
    expect(
      wrapper.find("[data-test='area-BookableEditUploadFields']").exists()
    ).toBe(false);
  });

  it("shows no upload fields while the instance has not cleared customer uploads", () => {
    const { wrapper } = mountTab("customFields", {
      store: tenantStore(true, false),
    });

    expect(cardTitles(wrapper)).toEqual(["Eigene Felder"]);
  });
});

describe("BookableEditTab - without expert mode", () => {
  const shown = (key, overrides) =>
    cardTitles(mountTab(key, { overrides, expertMode: false }).wrapper);

  it("leaves out the unused expert areas", () => {
    expect(shown("permissions")).toEqual([
      "Wer darf buchen?",
      "Bestätigung",
      "Serienbuchung",
    ]);
    expect(shown("additional")).toEqual(["Buchungshinweise"]);
  });

  it("shows the Sortierpriorität in Sonstiges only while it is not 50", () => {
    expect(shown("additional", { sortPriority: 50 })).toEqual([
      "Buchungshinweise",
    ]);
    expect(shown("additional", { sortPriority: 70 })).toEqual([
      "Buchungshinweise",
      "Sortierpriorität",
    ]);
  });

  it("shows an expert area in use on its own", () => {
    expect(shown("relatedBookables", { relatedBookableIds: ["b3"] })).toEqual([
      "Hierarchie",
    ]);
    expect(
      shown("permissions", {
        cancellationPolicy: { userCancellable: false },
      })
    ).toEqual([
      "Wer darf buchen?",
      "Bestätigung",
      "Serienbuchung",
      "Stornierung",
    ]);
  });

  it("always shows Serienbuchung, Anhänge, Eigene Felder and Buchungshinweise", () => {
    expect(
      ["permissions", "attachments", "customFields", "additional"].map((key) =>
        shown(key)
      )
    ).toEqual([
      ["Wer darf buchen?", "Bestätigung", "Serienbuchung"],
      ["Anhänge"],
      ["Eigene Felder"],
      ["Buchungshinweise"],
    ]);
  });
});
