import { beforeEach, describe, expect, it, vi } from "vitest";
import Vue from "vue";
import Vuex from "vuex";
import { mountComponent } from "@tests/unit/support/mount";
import { flushPromises, serverError } from "@tests/unit/support/api";
import { deferred } from "@tests/unit/support/deferred";

vi.mock("@/services/api/ApiEventService", () => ({
  default: {
    getEvent: vi.fn(),
    getEvents: vi.fn(),
    getTickets: vi.fn(),
    addEvent: vi.fn(),
    publicEventCountCheck: vi.fn(),
  },
}));
vi.mock("@/services/api/ApiReviewService", () => ({
  default: { getReview: vi.fn() },
}));
vi.mock("@/services/api/ApiBookablesService", () => ({
  default: { getBookables: vi.fn() },
}));
vi.mock("@/services/permissions/BookablePermissionService", () => ({
  default: { allowCreate: () => true },
}));

import ApiEventService from "@/services/api/ApiEventService";
import ApiReviewService from "@/services/api/ApiReviewService";
import eventsModule from "@/store/modules/events";
import EventEdit from "@/views/Bookables/Events/EventEdit.vue";
import { EVENT_FORMATS } from "@/utils/eventParticipationLink";

/**
 * Saving and loading on the event editing page: what a save sends and
 * what the page counts as saved, and that a load or a save never takes
 * over the form of another one.
 */

const LOCATION = {
  address: {
    street: "Gasstraße",
    house_number: "4",
    postcode: "03172",
    city: "Guben",
    country_code: "DE",
  },
  display_address: "Gasstraße 4, 03172 Guben",
  meta: { source: "manual", additional: null },
  coordinates: { type: "Point", points: [14.7213, 51.9526] },
};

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
  location: LOCATION,
};

const stub = (name) => ({
  name,
  render(h) {
    return h("div", { attrs: { "data-test": `stub-${name}` } }, [
      this.$slots.default,
    ]);
  },
});

// The SaveBar is the real one: the spec saves with its button.
const CARDS = [
  "EventEditBasics",
  "EventEditDate",
  "EventEditPlace",
  "EventEditPeople",
  "EventEditParticipation",
  "EventEditProgram",
  "EventEditMedia",
  "EventEditTickets",
];

function createStore() {
  return new Vuex.Store({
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
}

/**
 * The page at `query`, on the simple page with `simple`; the cards named in
 * `real` are the real ones. `replace` answers the router's replace.
 */
async function mountPage({
  query = { id: "e-1" },
  simple = false,
  real = [],
  store = createStore(),
  replace = async () => {},
} = {}) {
  const route = Vue.observable({
    query,
    meta: simple ? { simpleEvent: true } : {},
  });
  const router = {
    push: vi.fn().mockResolvedValue(),
    replace: vi.fn(async (location) => {
      await replace();
      route.query = location.query;
    }),
    beforeEach: () => () => {},
  };
  const stubs = Object.fromEntries(
    [
      "AdminLayout",
      "UnsavedChangesDialog",
      "EditorNav",
      "EventFlow",
      "EventManagement",
      "EventEditOverview",
      "EventEditPublication",
      ...CARDS.filter((name) => !real.includes(name)),
    ].map((name) => [name, stub(name)])
  );
  const wrapper = mountComponent(EventEdit, {
    store,
    stubs: { ...stubs, EventTicketDialog: true },
    mocks: { $route: route, $router: router },
  });
  await flushPromises();
  return { wrapper, store, router, route };
}

const find = (wrapper, name) => wrapper.find(`[data-test='${name}']`);
const saveButton = (wrapper) => wrapper.find(".save-bar-btn--primary");
const setField = (store, parent, field, value) =>
  store.dispatch("events/updateForm", { parent, field, value });

beforeEach(() => {
  vi.clearAllMocks();
  Element.prototype.scrollIntoView = vi.fn();
  ApiEventService.getEvent.mockImplementation(async () => ({
    data: JSON.parse(JSON.stringify(SAVED)),
  }));
  ApiEventService.getTickets.mockResolvedValue({ data: [] });
  ApiEventService.addEvent.mockResolvedValue({});
  ApiEventService.publicEventCountCheck.mockResolvedValue(true);
  ApiReviewService.getReview.mockResolvedValue(null);
});

describe("EventEdit: what a save counts as saved", () => {
  it("keeps a change made while the save was under way unsaved", async () => {
    const { wrapper, store } = await mountPage();
    const review = deferred();
    ApiReviewService.getReview.mockReturnValue(review.promise);
    await setField(store, "information", "name", "Konzert am Abend");

    await saveButton(wrapper).trigger("click");
    await flushPromises();
    await setField(store, "information", "name", "Konzert in der Nacht");
    review.resolve(null);
    await flushPromises();

    expect(ApiEventService.addEvent).toHaveBeenCalledTimes(1);
    expect(saveButton(wrapper).attributes("disabled")).toBeUndefined();
  });

  it("counts the event as saved once nothing changed meanwhile", async () => {
    const { wrapper, store } = await mountPage();
    await setField(store, "information", "name", "Konzert am Abend");

    await saveButton(wrapper).trigger("click");
    await flushPromises();

    expect(saveButton(wrapper).attributes("disabled")).toBeDefined();
  });
});

describe("EventEdit: a new event saved twice at once", () => {
  it("is created once", async () => {
    const created = deferred();
    ApiEventService.addEvent.mockReturnValue(created.promise);
    const { wrapper, store } = await mountPage({
      query: {},
      simple: true,
      real: ["EventEditTickets"],
    });
    for (const [parent, value] of Object.entries(SAVED)) {
      if (parent === "id") continue;
      if (parent === "location") {
        await setField(store, null, "location", value);
        continue;
      }
      for (const [field, entry] of Object.entries(value)) {
        await setField(store, parent, field, entry);
      }
    }
    await setField(store, "attendees", "needsRegistration", true);
    await setField(store, "attendees", "maxAttendees", 20);
    await store.dispatch("events/setRegistrationMode", "portal");

    // „Speichern“, then „Ticket hinzufügen“ before the first save is done.
    await saveButton(wrapper).trigger("click");
    await find(wrapper, "tickets-add").trigger("click");
    document.querySelector("[data-test='tickets-save-dialog-save']").click();
    await flushPromises();
    created.resolve({});
    await flushPromises();

    expect(ApiEventService.addEvent).toHaveBeenCalledTimes(1);
  });
});

describe("EventEdit: an online event with a location that may not be saved", () => {
  it("sends the stored location instead", async () => {
    const { wrapper, store } = await mountPage();
    await setField(store, null, "format", EVENT_FORMATS.ONLINE);
    await setField(store, "eventLocation", "url", "https://example.org/live");
    // An address without a point, left from the format before.
    await setField(store, null, "location", {
      ...LOCATION,
      address: { ...LOCATION.address, street: "Bahnhofstraße" },
      coordinates: { type: "Point", points: [null, null] },
    });
    let sent;
    ApiEventService.addEvent.mockImplementation(async () => {
      sent = JSON.parse(JSON.stringify(store.state.events.form.location));
      return {};
    });

    await saveButton(wrapper).trigger("click");
    await flushPromises();

    expect(ApiEventService.addEvent).toHaveBeenCalledTimes(1);
    expect(sent).toEqual(LOCATION);
    expect(store.getters["events/locationRefusal"]).toBe(null);
  });
});

describe("EventEdit: loads that come too late", () => {
  it("leave the form of the event opened since", async () => {
    const store = createStore();
    const late = deferred();
    ApiEventService.getEvent.mockReturnValueOnce(late.promise);
    const first = await mountPage({ query: { id: "A" }, store });
    first.wrapper.destroy();

    ApiEventService.getEvent.mockResolvedValueOnce({
      data: { ...JSON.parse(JSON.stringify(SAVED)), id: "B" },
    });
    await mountPage({ query: { id: "B" }, store });
    late.resolve({ data: { ...JSON.parse(JSON.stringify(SAVED)), id: "A" } });
    await flushPromises();

    expect(store.state.events.form.id).toBe("B");
  });

  it("leave it also when they fail", async () => {
    const store = createStore();
    const late = deferred();
    ApiEventService.getEvent.mockReturnValueOnce(late.promise);
    const first = await mountPage({ query: { id: "A" }, store });
    first.wrapper.destroy();

    ApiEventService.getEvent.mockResolvedValueOnce({
      data: { ...JSON.parse(JSON.stringify(SAVED)), id: "B" },
    });
    const { wrapper } = await mountPage({ query: { id: "B" }, store });
    late.reject(serverError());
    await flushPromises();

    expect(store.state.events.form.id).toBe("B");
    expect(find(wrapper, "event-load-failed").exists()).toBe(false);
  });

  it("leave the event the page moved on to", async () => {
    const late = deferred();
    ApiEventService.getEvent.mockReturnValueOnce(late.promise);
    const { store, route } = await mountPage({ query: { id: "A" } });

    ApiEventService.getEvent.mockResolvedValueOnce({
      data: { ...JSON.parse(JSON.stringify(SAVED)), id: "B" },
    });
    route.query = { id: "B" };
    await flushPromises();
    late.resolve({ data: { ...JSON.parse(JSON.stringify(SAVED)), id: "A" } });
    await flushPromises();

    expect(store.state.events.form.id).toBe("B");
  });
});

describe("EventEdit: a refused save on another tab", () => {
  it("reveals the field once its tab is open", async () => {
    const routed = deferred();
    const { wrapper, store } = await mountPage({
      query: { id: "e-1", tab: "general" },
      real: ["EventEditDate"],
      replace: () => routed.promise,
    });
    await setField(store, "information", "endTime", null);

    await saveButton(wrapper).trigger("click");
    await flushPromises();
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();

    routed.resolve();
    await flushPromises();

    const revealed = Element.prototype.scrollIntoView.mock.contexts;
    expect(revealed.map((el) => el.dataset.field)).toContain("end");
  });
});
