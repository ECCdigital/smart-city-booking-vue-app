import { beforeEach, describe, expect, it, vi } from "vitest";
import Vuex from "vuex";
import { mountComponent } from "@tests/unit/support/mount";
import { flushPromises, forbiddenError } from "@tests/unit/support/api";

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

const EVENT_A = { id: "A", information: { name: "Konzert A" } };
const EVENT_B = { id: "B", information: { name: "Lesung B" } };

const stub = (name) => ({
  name,
  render(h) {
    return h("div", { attrs: { "data-test": `stub-${name}` } }, [
      this.$slots.default,
    ]);
  },
});

const STUBS = Object.fromEntries(
  [
    "AdminLayout",
    "SaveBar",
    "UnsavedChangesDialog",
    "EditorNav",
    "FlowBar",
    "EventFlow",
    "EventManagement",
    "EventEditOverview",
    "EventEditBasics",
    "EventEditPublication",
  ].map((name) => [name, stub(name)])
);

// The editor opened at `?id=B` while the store still holds event A.
async function openB(query = {}) {
  const store = new Vuex.Store({
    modules: {
      events: eventsModule,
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
  await store.dispatch("events/restoreFromApi", EVENT_A);
  const wrapper = mountComponent(EventEdit, {
    store,
    stubs: STUBS,
    mocks: {
      $route: { query: { id: "B", ...query }, meta: {} },
      $router: {
        push: vi.fn().mockResolvedValue(),
        replace: vi.fn().mockResolvedValue(),
        beforeEach: () => () => {},
      },
    },
  });
  await flushPromises();
  return { wrapper, store };
}

const find = (wrapper, name) => wrapper.find(`[data-test='${name}']`);

beforeEach(() => {
  vi.clearAllMocks();
  ApiEventService.publicEventCountCheck.mockResolvedValue(true);
});

describe("EventEdit: loading the event", () => {
  it("clears the form and says so when the event does not exist", async () => {
    ApiEventService.getEvent.mockRejectedValue({ response: { status: 404 } });

    const { wrapper, store } = await openB();

    expect(ApiEventService.getEvent).toHaveBeenCalledWith("B");
    expect(store.getters["events/form"].id).toBe(null);
    expect(store.getters["events/form"].information.name).toBe("");
    expect(find(wrapper, "event-load-failed").text()).toBe(
      "Diese Veranstaltung gibt es nicht, oder Sie haben keinen Zugriff auf sie."
    );
    expect(find(wrapper, "stub-SaveBar").exists()).toBe(false);
    expect(find(wrapper, "stub-EditorNav").exists()).toBe(false);
    expect(wrapper.text()).not.toContain("Konzert A");
  });

  it("reads a refused event as out of reach, as one that does not exist", async () => {
    ApiEventService.getEvent.mockRejectedValue(forbiddenError());

    const { wrapper, store } = await openB();

    expect(store.getters["events/form"].id).toBe(null);
    expect(find(wrapper, "event-load-failed").text()).toBe(
      "Diese Veranstaltung gibt es nicht, oder Sie haben keinen Zugriff auf sie."
    );
    expect(find(wrapper, "stub-SaveBar").exists()).toBe(false);
    expect(wrapper.text()).not.toContain("Konzert A");
  });

  it("says the event could not be loaded when the request fails otherwise", async () => {
    ApiEventService.getEvent.mockRejectedValue(new Error("Network Error"));

    const { wrapper, store } = await openB();

    expect(store.getters["events/form"].id).toBe(null);
    expect(find(wrapper, "event-load-failed").text()).toContain(
      "Die Veranstaltung konnte nicht geladen werden. Bitte versuchen Sie es später erneut."
    );
    expect(find(wrapper, "stub-SaveBar").exists()).toBe(false);
  });

  it("loads the event again from the retry of a failed load", async () => {
    ApiEventService.getEvent.mockRejectedValueOnce(new Error("Network Error"));
    ApiEventService.getEvent.mockResolvedValueOnce({ data: { ...EVENT_B } });

    const { wrapper, store } = await openB();
    await find(wrapper, "event-load-retry").trigger("click");
    await flushPromises();

    expect(ApiEventService.getEvent).toHaveBeenCalledTimes(2);
    expect(ApiEventService.getEvent).toHaveBeenLastCalledWith("B");
    expect(store.getters["events/form"].information.name).toBe("Lesung B");
    expect(find(wrapper, "event-load-failed").exists()).toBe(false);
    expect(find(wrapper, "stub-SaveBar").exists()).toBe(true);
  });

  it("offers no retry for an event out of reach", async () => {
    ApiEventService.getEvent.mockRejectedValue({ response: { status: 404 } });

    const { wrapper } = await openB();

    expect(find(wrapper, "event-load-retry").exists()).toBe(false);
  });

  it("offers neither the flow nor its save when the load fails in the flow", async () => {
    ApiEventService.getEvent.mockRejectedValue({ response: { status: 404 } });

    const { wrapper } = await openB({ mode: "flow" });

    expect(find(wrapper, "event-load-failed").exists()).toBe(true);
    expect(find(wrapper, "stub-EventFlow").exists()).toBe(false);
    expect(find(wrapper, "stub-FlowBar").exists()).toBe(false);
  });

  it("offers neither the management nor its save when the load fails there", async () => {
    ApiEventService.getEvent.mockRejectedValue({ response: { status: 404 } });

    const { wrapper } = await openB({ view: "management" });

    expect(find(wrapper, "event-load-failed").exists()).toBe(true);
    expect(find(wrapper, "stub-EventManagement").exists()).toBe(false);
    expect(find(wrapper, "stub-SaveBar").exists()).toBe(false);
  });

  it("shows event B once it loads", async () => {
    ApiEventService.getEvent.mockResolvedValue({ data: { ...EVENT_B } });

    const { wrapper, store } = await openB();

    expect(store.getters["events/form"].id).toBe("B");
    expect(store.getters["events/form"].information.name).toBe("Lesung B");
    expect(find(wrapper, "event-load-failed").exists()).toBe(false);
    expect(find(wrapper, "stub-SaveBar").exists()).toBe(true);
    expect(find(wrapper, "stub-EditorNav").exists()).toBe(true);
  });
});
