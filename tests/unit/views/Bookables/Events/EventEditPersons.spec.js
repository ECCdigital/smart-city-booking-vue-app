import { beforeEach, describe, expect, it, vi } from "vitest";
import Vue from "vue";
import Vuex from "vuex";
import { mountComponent } from "@tests/unit/support/mount";
import { flushPromises } from "@tests/unit/support/api";

vi.mock("@/services/api/ApiEventService", () => ({
  default: {
    getEvent: vi.fn(),
    getFlags: vi.fn(),
    addEvent: vi.fn(),
    publicEventCountCheck: vi.fn(),
  },
}));
vi.mock("@/services/api/ApiReviewService", () => ({
  default: { getReview: vi.fn() },
}));

import ApiEventService from "@/services/api/ApiEventService";
import ApiReviewService from "@/services/api/ApiReviewService";
import eventsModule from "@/store/modules/events";
import EventEdit from "@/views/Bookables/Events/EventEdit.vue";

/**
 * Contact person and speakers on the event editing page and in its guided
 * flow: what a save refuses and which field it leads to.
 */

// A saved event the page could save as it is.
const SAVED = {
  id: "e-1",
  information: {
    name: "Konzert",
    startDate: "2026-11-21",
    startTime: "18:00",
    endDate: "2026-11-21",
    endTime: "20:00",
  },
  eventLocation: { name: "Stadthalle", emailAddress: "info@example.org" },
  eventOrganizer: { name: "Stadt Guben" },
  attendees: { needsRegistration: false, priceCategories: [] },
  location: {
    address: { street: "Gasstraße", city: "Guben" },
    coordinates: { type: "Point", points: [14.7213, 51.9526] },
  },
};

const stub = (name) => ({
  name,
  render(h) {
    return h("div", this.$slots.default);
  },
});

// Every card but „Allgemein“ and „Veranstalter & Kontakt“; the SaveBar and
// the flow are the real ones, the spec saves with their buttons.
const STUBS = {
  ...Object.fromEntries(
    [
      "AdminLayout",
      "UnsavedChangesDialog",
      "EditorNav",
      "EventEditOverview",
      "EventEditDate",
      "EventEditPlace",
      "EventEditParticipation",
      "EventEditProgram",
      "EventEditMedia",
      "EventEditTickets",
      "EventEditPublication",
    ].map((name) => [name, stub(name)])
  ),
  Tiptap: true,
  MediaReferenceList: true,
  MediaReferenceField: true,
};

/** The page of a saved event with this organizer, as `query` opens it. */
async function mountPage(organizer, query = {}) {
  ApiEventService.getEvent.mockResolvedValue({
    data: {
      ...JSON.parse(JSON.stringify(SAVED)),
      eventOrganizer: { ...SAVED.eventOrganizer, ...organizer },
    },
  });
  const store = new Vuex.Store({
    modules: {
      events: { ...eventsModule, state: eventsModule.state },
      tenants: {
        namespaced: true,
        getters: {
          currentTenantId: () => "t-1",
          currentSupervisionLevel: () => null,
        },
      },
      toasts: { namespaced: true, actions: { add: () => {} } },
    },
  });
  const route = Vue.observable({ query: { id: "e-1", ...query }, meta: {} });
  const wrapper = mountComponent(EventEdit, {
    store,
    stubs: STUBS,
    mocks: {
      $route: route,
      $router: {
        push: vi.fn().mockResolvedValue(),
        replace: vi.fn(async (location) => {
          route.query = location.query;
        }),
        beforeEach: () => () => {},
      },
    },
  });
  await flushPromises();
  return wrapper;
}

const find = (wrapper, name) => wrapper.find(`[data-test='${name}']`);
const nameOfSpeaker = (wrapper, index) =>
  wrapper.findAll("[data-test='event-speaker']").at(index).find("input")
    .element;

/** Changes the organizer, so the save bar takes the click, and saves. */
async function save(wrapper) {
  await find(wrapper, "event-organizer").setValue("Stadtbibliothek");
  await wrapper.find(".save-bar-btn--primary").trigger("click");
  await flushPromises();
}

beforeEach(() => {
  vi.clearAllMocks();
  // A refused save scrolls to the field; jsdom cannot scroll.
  Element.prototype.scrollIntoView = vi.fn();
  ApiEventService.getFlags.mockResolvedValue({ data: [] });
  ApiEventService.addEvent.mockResolvedValue({});
  ApiEventService.publicEventCountCheck.mockResolvedValue(true);
  ApiReviewService.getReview.mockResolvedValue(null);
});

describe("EventEdit: contact person and speakers", () => {
  it("saves both with only a name", async () => {
    const wrapper = await mountPage(
      {
        addContactPerson: true,
        contactPersonName: "Erika Muster",
        speakers: [{ name: "Max Muster" }],
      },
      { tab: "people" }
    );

    await save(wrapper);

    expect(ApiEventService.addEvent).toHaveBeenCalledTimes(1);
  });

  it("refuses the save and leads to the name of the speaker without one", async () => {
    const wrapper = await mountPage(
      { speakers: [{ name: "Max Muster" }, { name: "" }] },
      { tab: "people" }
    );

    await save(wrapper);

    expect(ApiEventService.addEvent).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(nameOfSpeaker(wrapper, 1));
  });

  it("leads there from the last step of the guided flow", async () => {
    const wrapper = await mountPage(
      { speakers: [{ name: "Max Muster" }, { name: "" }] },
      { mode: "flow" }
    );

    await find(wrapper, "flow-dot-publication").trigger("click");
    await find(wrapper, "flow-save").trigger("click");
    await flushPromises();

    expect(ApiEventService.addEvent).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(nameOfSpeaker(wrapper, 1));
  });

  it("marks no missing name at the event for a speaker without one", async () => {
    const wrapper = await mountPage(
      { speakers: [{ name: "" }] },
      { tab: "general" }
    );

    expect(find(wrapper, "event-name").element.value).toBe("Konzert");
    expect(wrapper.find("[data-field='name']").text()).not.toContain(
      "Bitte den Namen"
    );
  });
});
