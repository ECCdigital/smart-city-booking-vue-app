import { beforeEach, describe, expect, it, vi } from "vitest";
import Vuex from "vuex";
import { mountComponent } from "@tests/unit/support/mount";
import { flushPromises } from "@tests/unit/support/api";
import { deferred } from "@tests/unit/support/deferred";

vi.mock("@/services/api/ApiEventService", () => ({
  default: {
    getEvent: vi.fn(),
    getEvents: vi.fn(),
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
// The member may create tickets („Ticket hinzufügen“).
vi.mock("@/services/permissions/BookablePermissionService", () => ({
  default: { allowCreate: () => true },
}));

import ApiEventService from "@/services/api/ApiEventService";
import ApiReviewService from "@/services/api/ApiReviewService";
import ApiBookablesService from "@/services/api/ApiBookablesService";
import eventsModule from "@/store/modules/events";
import EventEdit from "@/views/Bookables/Events/EventEdit.vue";
import { REGISTRATION } from "@/utils/eventEditing";

/**
 * Creating an event on the editing page, simple and guided: what the save
 * asks of the backend (the automatic ticket, `withTickets`) and where the
 * page goes after it.
 */

// What a new event needs to be saved, without the registration.
const FILLED = {
  information: {
    name: "Konzert",
    startDate: "2026-11-01",
    startTime: "18:00",
    endDate: "2026-11-01",
    endTime: "20:00",
  },
  eventLocation: { name: "Stadthalle", emailAddress: "info@example.org" },
  eventOrganizer: { name: "Stadt Guben" },
};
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

const stub = (name) => ({
  name,
  render(h) {
    return h("div", { attrs: { "data-test": `stub-${name}` } }, [
      this.$slots.default,
    ]);
  },
});

// The SaveBar and the flow are the real ones: the spec saves with their
// buttons.
const STUBBED = [
  "AdminLayout",
  "UnsavedChangesDialog",
  "EditorNav",
  "EventEditOverview",
  "EventEditBasics",
  "EventEditDate",
  "EventEditPlace",
  "EventEditPeople",
  "EventEditParticipation",
  "EventEditProgram",
  "EventEditMedia",
  "EventEditTickets",
  "EventEditPublication",
];

// The ticket dialog, as far as the page needs it: whether it is open.
const TicketDialog = {
  name: "EventTicketDialog",
  props: ["open", "eventId"],
  render(h) {
    return h("div", {
      attrs: {
        "data-test": "ticket-dialog",
        "data-open": String(this.open),
        "data-event": this.eventId,
      },
    });
  },
};

/**
 * The page creating a new event: the simple one or the guided flow; with
 * `event`, the editing page of that stored event. With `tickets`, the card
 * „Tickets“ is the real one.
 */
async function mountPage({
  simple = true,
  tickets = false,
  event = null,
} = {}) {
  if (event) ApiEventService.getEvent.mockResolvedValue({ data: event });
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
  await store.dispatch("events/clearForm");
  const route = {
    query: event ? { id: event.id } : {},
    meta: simple ? { simpleEvent: true } : {},
  };
  const router = {
    push: vi.fn().mockResolvedValue(),
    replace: vi.fn(async ({ query }) => {
      route.query = query;
    }),
    beforeEach: () => () => {},
  };
  const stubs = Object.fromEntries(
    STUBBED.filter((name) => !(tickets && name === "EventEditTickets")).map(
      (name) => [name, stub(name)]
    )
  );
  const wrapper = mountComponent(EventEdit, {
    store,
    stubs: { ...stubs, EventTicketDialog: TicketDialog },
    mocks: { $route: route, $router: router },
  });
  await flushPromises();
  return { wrapper, store, router };
}

/** Fills what a save needs, with the registration `mode`. */
async function fill(store, mode) {
  for (const [parent, fields] of Object.entries(FILLED)) {
    for (const [field, value] of Object.entries(fields)) {
      await store.dispatch("events/updateForm", { parent, field, value });
    }
  }
  await store.dispatch("events/updateForm", {
    field: "location",
    value: LOCATION,
  });
  if (mode === REGISTRATION.PORTAL) {
    await store.dispatch("events/updateForm", {
      parent: "attendees",
      field: "needsRegistration",
      value: true,
    });
    await store.dispatch("events/updateForm", {
      parent: "attendees",
      field: "maxAttendees",
      value: 20,
    });
  }
  if (mode === REGISTRATION.EXTERNAL) {
    await store.dispatch("events/updateForm", {
      field: "externalBookingUrl",
      value: "https://example.org/anmeldung",
    });
  }
  await store.dispatch("events/setRegistrationMode", mode);
}

const find = (wrapper, name) => wrapper.find(`[data-test='${name}']`);
const inDocument = (name) => document.querySelector(`[data-test='${name}']`);

/**
 * Walks the guided flow forward until `name` shows; at once on a page
 * without the flow.
 */
async function walkTo(wrapper, name) {
  while (!find(wrapper, name).exists() && find(wrapper, "flow-next").exists()) {
    await find(wrapper, "flow-next").trigger("click");
  }
  return find(wrapper, name);
}

/** „Speichern“: the SaveBar's, or the flow's on its last step. */
async function save(wrapper) {
  if (find(wrapper, "event-flow").exists()) {
    await (await walkTo(wrapper, "flow-save")).trigger("click");
  } else {
    await wrapper.find(".save-bar-btn--primary").trigger("click");
  }
  await flushPromises();
}

/**
 * „Ticket hinzufügen“ on the card „Tickets“ and „Speichern“ in its question:
 * the save that stays on the page.
 */
async function saveForTicket(wrapper) {
  await (await walkTo(wrapper, "tickets-add")).trigger("click");
  inDocument("tickets-save-dialog-save").click();
  await flushPromises();
}

beforeEach(() => {
  vi.clearAllMocks();
  ApiEventService.addEvent.mockResolvedValue({});
  ApiEventService.getEvents.mockResolvedValue({ data: [] });
  ApiEventService.publicEventCountCheck.mockResolvedValue(true);
  ApiBookablesService.getBookables.mockResolvedValue({ data: [] });
});

describe("EventEdit: creating an event", () => {
  describe.each([
    ["the simple page", true],
    ["the guided flow", false],
  ])("on %s", (_, simple) => {
    it("creates an event with registration in the portal with its ticket", async () => {
      const { wrapper, store, router } = await mountPage({ simple });
      await fill(store, REGISTRATION.PORTAL);

      await save(wrapper);

      expect(ApiEventService.addEvent).toHaveBeenCalledTimes(1);
      expect(ApiEventService.addEvent).toHaveBeenCalledWith(true);
      expect(router.push).toHaveBeenCalledWith({ name: "events" });
    });

    it.each([REGISTRATION.NONE, REGISTRATION.EXTERNAL])(
      "creates an event with the registration „%s“ without a ticket",
      async (mode) => {
        const { wrapper, store } = await mountPage({ simple });
        await fill(store, mode);

        await save(wrapper);

        expect(ApiEventService.addEvent).toHaveBeenCalledTimes(1);
        expect(ApiEventService.addEvent).toHaveBeenCalledWith(false);
      }
    );
  });

  describe.each([
    ["the simple page", true],
    ["the guided flow", false],
  ])("on %s, saved for a ticket of its own", (_, simple) => {
    it("creates an event with registration in the portal without a ticket", async () => {
      const { wrapper, store } = await mountPage({ simple, tickets: true });
      await fill(store, REGISTRATION.PORTAL);

      await saveForTicket(wrapper);

      expect(ApiEventService.addEvent).toHaveBeenCalledTimes(1);
      expect(ApiEventService.addEvent).toHaveBeenCalledWith(false);
    });
  });

  it("opens the ticket dialog after „Ticket hinzufügen“ saved the event", async () => {
    ApiEventService.addEvent.mockResolvedValue({
      data: { id: "e-9", information: { name: "Konzert" } },
    });
    const { wrapper, store } = await mountPage({ tickets: true });
    await fill(store, REGISTRATION.PORTAL);

    await saveForTicket(wrapper);

    expect(ApiEventService.addEvent).toHaveBeenCalledWith(false);
    const dialog = find(wrapper, "ticket-dialog");
    expect(dialog.attributes("data-open")).toBe("true");
    expect(dialog.attributes("data-event")).toBe("e-9");
  });

  describe.each([
    ["the simple page", true],
    ["the guided flow", false],
  ])("on %s, the id of the event saved to stay", (_, simple) => {
    it("is the one the backend answers, without reading the events", async () => {
      ApiEventService.addEvent.mockResolvedValue({
        data: { id: "e-9", information: { name: "Konzert" } },
      });
      const { wrapper, store, router } = await mountPage({
        simple,
        tickets: true,
      });
      await fill(store, REGISTRATION.PORTAL);

      await saveForTicket(wrapper);

      expect(store.state.events.form.id).toBe("e-9");
      expect(router.replace).toHaveBeenLastCalledWith({
        query: expect.objectContaining({ id: "e-9" }),
      });
      expect(router.push).not.toHaveBeenCalled();
      expect(ApiEventService.getEvents).not.toHaveBeenCalled();
      expect(find(wrapper, "ticket-dialog").attributes("data-open")).toBe(
        "true"
      );
    });

    it("is the right one beside another event of the same name", async () => {
      ApiEventService.getEvents.mockResolvedValue({
        data: [
          { id: "e-1", information: { name: "Konzert" } },
          { id: "e-2", information: { name: "Konzert" } },
        ],
      });
      ApiEventService.addEvent.mockResolvedValue({
        data: { id: "e-2", information: { name: "Konzert" } },
      });
      const { wrapper, store, router } = await mountPage({
        simple,
        tickets: true,
      });
      await fill(store, REGISTRATION.PORTAL);

      await saveForTicket(wrapper);

      expect(store.state.events.form.id).toBe("e-2");
      expect(router.replace).toHaveBeenLastCalledWith({
        query: expect.objectContaining({ id: "e-2" }),
      });
    });
  });

  it("leaves the event loaded after the page alone when „Ticket hinzufügen“ saved it late", async () => {
    const created = deferred();
    ApiEventService.addEvent.mockReturnValue(created.promise);
    const { wrapper, store, router } = await mountPage({ tickets: true });
    await fill(store, REGISTRATION.PORTAL);
    await saveForTicket(wrapper);

    // The page is left while the save waits; the next one loads event B.
    wrapper.destroy();
    await store.dispatch("events/restoreFromApi", {
      id: "e-B",
      information: { name: "Lesung" },
    });
    created.resolve({ data: { id: "e-9" } });
    await flushPromises();

    expect(store.state.events.form.id).toBe("e-B");
    expect(ApiReviewService.getReview).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalledWith({
      query: expect.objectContaining({ id: "e-9" }),
    });
  });

  it("names the free ticket on the card „Tickets“ of a new event in the portal", async () => {
    const { wrapper, store } = await mountPage({ tickets: true });
    await fill(store, REGISTRATION.PORTAL);

    expect(find(wrapper, "tickets-save-first").text()).toContain(
      "Beim Speichern entsteht ein kostenfreies Ticket."
    );
  });

  it.each([
    ["with registration in the portal", true],
    ["switched to registration in the portal", false],
  ])("saves a stored event %s without a ticket", async (_, storedInPortal) => {
    const { wrapper, store } = await mountPage({
      simple: false,
      event: {
        id: "e-1",
        information: { ...FILLED.information },
        eventLocation: { ...FILLED.eventLocation },
        eventOrganizer: { ...FILLED.eventOrganizer },
        location: LOCATION,
        attendees: { needsRegistration: storedInPortal, maxAttendees: 20 },
      },
    });
    await fill(store, REGISTRATION.PORTAL);
    // Something to save, so the SaveBar takes the click.
    await store.dispatch("events/updateForm", {
      parent: "information",
      field: "name",
      value: "Konzert am Abend",
    });

    await save(wrapper);

    expect(ApiEventService.addEvent).toHaveBeenCalledTimes(1);
    expect(ApiEventService.addEvent).toHaveBeenCalledWith(false);
  });
});
