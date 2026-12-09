import { beforeEach, describe, expect, it, vi } from "vitest";
import Vuex from "vuex";
import { mountComponent } from "@tests/unit/support/mount";
import { flushPromises } from "@tests/unit/support/api";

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

import ApiEventService from "@/services/api/ApiEventService";
import eventsModule from "@/store/modules/events";
import EventEdit from "@/views/Bookables/Events/EventEdit.vue";

// A saved event the simple page could save as it is.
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

// Every card but „Termin“, which holds the date fields under test; the
// SaveBar is the real one, the spec saves with its button.
const STUBS = Object.fromEntries(
  [
    "AdminLayout",
    "UnsavedChangesDialog",
    "EditorNav",
    "EventFlow",
    "EventEditOverview",
    "EventEditBasics",
    "EventEditPlace",
    "EventEditPeople",
    "EventEditParticipation",
    "EventEditProgram",
    "EventEditMedia",
    "EventEditTickets",
    "EventEditPublication",
  ].map((name) => [name, stub(name)])
);

async function mountSaved() {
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
  const wrapper = mountComponent(EventEdit, {
    store,
    stubs: STUBS,
    mocks: {
      $route: { query: { id: "e-1" }, meta: { simpleEvent: true } },
      $router: {
        push: vi.fn().mockResolvedValue(),
        replace: vi.fn().mockResolvedValue(),
        beforeEach: () => () => {},
      },
    },
  });
  await flushPromises();
  return wrapper;
}

// The messages the date field of the begin shows.
const startMessages = (wrapper) =>
  wrapper
    .find("[data-field='start']")
    .findComponent({ name: "v-text-field" })
    .props("errorMessages");

beforeEach(() => {
  vi.clearAllMocks();
  // A refused save scrolls to the field; jsdom cannot scroll.
  Element.prototype.scrollIntoView = vi.fn();
  ApiEventService.getEvent.mockResolvedValue({
    data: JSON.parse(JSON.stringify(SAVED)),
  });
  ApiEventService.addEvent.mockResolvedValue({});
  ApiEventService.publicEventCountCheck.mockResolvedValue(true);
});

describe("EventEdit: a date field whose text names no day", () => {
  it("refuses the save and marks the field", async () => {
    const wrapper = await mountSaved();
    const start = wrapper.find("input[data-test='event-start-date']");
    expect(start.element.value).toBe("21.11.2026");

    await start.setValue("21.11.20");
    const saveButton = wrapper.find(".save-bar-btn--primary");
    expect(saveButton.attributes("disabled")).toBeUndefined();
    await saveButton.trigger("click");
    await flushPromises();

    expect(ApiEventService.addEvent).not.toHaveBeenCalled();
    expect(start.element.value).toBe("21.11.20");
    expect(startMessages(wrapper)).not.toEqual([]);
  });

  it("refuses the save while a time names no time of day", async () => {
    const wrapper = await mountSaved();
    const start = wrapper.find("input[data-test='event-start-time']");
    expect(start.element.value).toBe("18:00");

    // Something else changed, so the save bar takes the click.
    await wrapper.find("input[data-test='event-end-time']").setValue("21:00");
    await start.setValue("25:00");
    await wrapper.find(".save-bar-btn--primary").trigger("click");
    await flushPromises();

    expect(ApiEventService.addEvent).not.toHaveBeenCalled();
    expect(start.element.value).toBe("25:00");
  });
});

describe("EventEdit: a program time whose text names no time of day", () => {
  // The editing page on its tab „Programm“, with the real card.
  async function mountProgram() {
    ApiEventService.getEvent.mockResolvedValue({
      data: {
        ...JSON.parse(JSON.stringify(SAVED)),
        schedules: [
          { id: "p-1", date: "2026-11-21", time: "18:00", description: "" },
        ],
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
    const stubs = { ...STUBS };
    delete stubs.EventEditProgram;
    const wrapper = mountComponent(EventEdit, {
      store,
      stubs,
      mocks: {
        $route: { query: { id: "e-1", tab: "program" }, meta: {} },
        $router: {
          push: vi.fn().mockResolvedValue(),
          replace: vi.fn().mockResolvedValue(),
          beforeEach: () => () => {},
        },
      },
    });
    await flushPromises();
    return wrapper;
  }

  const programTime = (wrapper) =>
    wrapper
      .findComponent({ name: "EventEditProgram" })
      .findComponent({ name: "TimeField" });

  it("refuses the save and marks the field", async () => {
    const wrapper = await mountProgram();
    const time = programTime(wrapper);
    expect(time.find("input").element.value).toBe("18:00");

    await time.find("input").setValue("1");
    await wrapper.find(".save-bar-btn--primary").trigger("click");
    await flushPromises();

    expect(ApiEventService.addEvent).not.toHaveBeenCalled();
    expect(time.find("input").element.value).toBe("1");
    expect(time.findComponent({ name: "v-text-field" }).vm.hasError).toBe(true);
  });

  it("saves the event with the optional time emptied", async () => {
    const wrapper = await mountProgram();

    await programTime(wrapper).find("input").setValue("");
    await wrapper.find(".save-bar-btn--primary").trigger("click");
    await flushPromises();

    expect(ApiEventService.addEvent).toHaveBeenCalledTimes(1);
  });
});
