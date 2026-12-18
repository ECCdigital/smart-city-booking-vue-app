import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Vue from "vue";
import Vuex from "vuex";
import { mountComponent } from "@tests/unit/support/mount";
import { flushPromises } from "@tests/unit/support/api";
import { deferred } from "@tests/unit/support/deferred";

vi.mock("@/services/api/ApiWorkflowService", () => ({
  default: {
    getWorkflowStates: vi.fn(),
    getBacklog: vi.fn(),
  },
}));
vi.mock("@/services/permissions/BookingPermissionService", () => ({
  default: {
    allowRead: vi.fn(() => true),
    allowUpdate: vi.fn(() => false),
    allowDelete: vi.fn(() => false),
    allowTransition: vi.fn(() => false),
  },
}));

import ApiWorkflowService from "@/services/api/ApiWorkflowService";
import BookingKanban from "@/components/Booking/BookingKanban.vue";

const BOOKINGS = [
  { id: "bk-1", name: "Petra Sommer", status: "requested" },
  { id: "bk-2", name: "Jonas Wendt", status: "requested" },
];

const WORKFLOW = {
  states: [
    {
      id: "open",
      name: "Eingang",
      tasks: [{ id: "bk-1", added: 1 }],
    },
    {
      id: "done",
      name: "Erledigt",
      tasks: [{ id: "bk-2", added: 2 }],
    },
  ],
};

let errors;
let previousErrorHandler;

function mountBoard() {
  const store = new Vuex.Store({
    modules: {
      userPreferences: {
        namespaced: true,
        getters: { shouldSkipStatusConfirmation: () => () => false },
        actions: { loadSkipStatusConfirmations: vi.fn() },
      },
    },
  });
  // The view hands the bookings over once they are loaded.
  return mountComponent(BookingKanban, {
    store,
    propsData: { bookings: [] },
  });
}

/** The column titles and the bookings in each, as the board shows them. */
function columns(wrapper) {
  return wrapper.findAll(".kanban-column").wrappers.map((column) => ({
    title: column.find(".kanban-column-header span").text(),
    cards: column.findAll(".kanban-card").wrappers.map((card) =>
      card.find(".text-subtitle-2").text()
    ),
  }));
}

/**
 * The workflow board: the bookings come from the view, the workflow from its
 * own call to the API, and either may answer first.
 */
describe("BookingKanban", () => {
  beforeEach(() => {
    errors = [];
    previousErrorHandler = Vue.config.errorHandler;
    Vue.config.errorHandler = (error) => errors.push(error);
    ApiWorkflowService.getBacklog.mockResolvedValue([]);
  });

  afterEach(() => {
    Vue.config.errorHandler = previousErrorHandler;
  });

  it("renders without an error when the bookings arrive before the workflow", async () => {
    const workflow = deferred();
    ApiWorkflowService.getWorkflowStates.mockReturnValue(workflow.promise);
    const wrapper = mountBoard();

    await wrapper.setProps({ bookings: BOOKINGS });
    await flushPromises();

    expect(errors).toEqual([]);
    expect(columns(wrapper)).toEqual([]);
  });

  it("shows columns and cards once the workflow arrives after the bookings", async () => {
    const workflow = deferred();
    ApiWorkflowService.getWorkflowStates.mockReturnValue(workflow.promise);
    const wrapper = mountBoard();
    await wrapper.setProps({ bookings: BOOKINGS });
    await flushPromises();

    workflow.resolve(WORKFLOW);
    await flushPromises();

    expect(errors).toEqual([]);
    expect(columns(wrapper)).toEqual([
      { title: "Eingang", cards: ["Petra Sommer"] },
      { title: "Erledigt", cards: ["Jonas Wendt"] },
    ]);
  });

  it("renders without an error when loading the workflow fails", async () => {
    // ApiWorkflowService answers a failed call with undefined.
    ApiWorkflowService.getWorkflowStates.mockResolvedValue(undefined);
    const wrapper = mountBoard();
    await flushPromises();

    await wrapper.setProps({ bookings: BOOKINGS });
    await flushPromises();

    expect(errors).toEqual([]);
    expect(columns(wrapper)).toEqual([]);
  });

  it("renders without an error when loading the backlog fails", async () => {
    ApiWorkflowService.getWorkflowStates.mockResolvedValue(WORKFLOW);
    ApiWorkflowService.getBacklog.mockResolvedValue(undefined);
    const wrapper = mountBoard();
    await flushPromises();

    await wrapper.setProps({ bookings: BOOKINGS, showBacklog: true });
    await flushPromises();

    expect(errors).toEqual([]);
    expect(columns(wrapper)).toEqual([
      { title: "Backlog", cards: [] },
      { title: "Eingang", cards: ["Petra Sommer"] },
      { title: "Erledigt", cards: ["Jonas Wendt"] },
    ]);
  });
});
