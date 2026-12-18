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
    updateTask: vi.fn(),
    archiveTask: vi.fn(),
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
import KanbanColumn from "@/components/Booking/KanbanColumn.vue";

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
    cards: column
      .findAll(".kanban-card")
      .wrappers.map((card) => card.find(".text-subtitle-2").text()),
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
    vi.clearAllMocks();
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

  describe("a failed answer of the workflow (ECCdigital/tickets#1769)", () => {
    async function mountLoadedBoard() {
      ApiWorkflowService.getWorkflowStates.mockResolvedValue(
        structuredClone(WORKFLOW)
      );
      // ApiWorkflowService answers a failed call with undefined.
      ApiWorkflowService.updateTask.mockResolvedValue(undefined);
      ApiWorkflowService.archiveTask.mockResolvedValue(undefined);
      const wrapper = mountBoard();
      await flushPromises();
      await wrapper.setProps({ bookings: BOOKINGS });
      await flushPromises();
      return wrapper;
    }

    /** Drags the first card of one column to the end of another, as vuedraggable does. */
    async function dragCard(wrapper, from, to) {
      const [source, target] = [from, to].map((id) =>
        wrapper
          .findAllComponents(KanbanColumn)
          .wrappers.find((column) => column.props("statusId") === id)
      );
      const [card] = source.props("tasks").splice(0, 1);
      target.props("tasks").push(card);
      target.vm.$emit(
        "change-task",
        {
          added: { element: card, newIndex: target.props("tasks").length - 1 },
        },
        to
      );
      await flushPromises();
    }

    it("puts a moved card back and keeps the workflow when moving fails", async () => {
      const wrapper = await mountLoadedBoard();

      await dragCard(wrapper, "open", "done");

      expect(errors).toEqual([]);
      expect(wrapper.vm.workflow).toEqual(WORKFLOW);
      expect(columns(wrapper)).toEqual([
        { title: "Eingang", cards: ["Petra Sommer"] },
        { title: "Erledigt", cards: ["Jonas Wendt"] },
      ]);
    });

    it("takes the next move without an error after a failed one", async () => {
      const wrapper = await mountLoadedBoard();
      await dragCard(wrapper, "open", "done");

      const moved = structuredClone(WORKFLOW);
      moved.states[1].tasks.push(moved.states[0].tasks.shift());
      ApiWorkflowService.updateTask.mockResolvedValue(moved);
      await dragCard(wrapper, "open", "done");

      expect(errors).toEqual([]);
      expect(columns(wrapper)).toEqual([
        { title: "Eingang", cards: [] },
        { title: "Erledigt", cards: ["Jonas Wendt", "Petra Sommer"] },
      ]);
    });

    it("keeps the workflow when archiving fails", async () => {
      const wrapper = await mountLoadedBoard();

      wrapper
        .findAllComponents(KanbanColumn)
        .at(0)
        .vm.$emit("archive-task", "bk-1");
      await flushPromises();

      expect(errors).toEqual([]);
      expect(wrapper.vm.workflow).toEqual(WORKFLOW);
      expect(columns(wrapper)).toEqual([
        { title: "Eingang", cards: ["Petra Sommer"] },
        { title: "Erledigt", cards: ["Jonas Wendt"] },
      ]);
    });

    it("moves nothing without an error while the workflow could not be loaded", async () => {
      ApiWorkflowService.getWorkflowStates.mockResolvedValue(undefined);
      ApiWorkflowService.getBacklog.mockResolvedValue([
        { id: "bk-1", added: 1 },
      ]);
      const wrapper = mountBoard();
      await flushPromises();
      await wrapper.setProps({ bookings: BOOKINGS, showBacklog: true });
      await flushPromises();

      const backlog = wrapper.findComponent(KanbanColumn);
      const [card] = backlog.props("tasks");
      backlog.vm.$emit(
        "change-task",
        { added: { element: card, newIndex: 0 } },
        "backlog"
      );
      await flushPromises();

      expect(errors).toEqual([]);
      expect(ApiWorkflowService.updateTask).not.toHaveBeenCalled();
    });

    it("reorders nothing while the workflow could not be loaded", async () => {
      ApiWorkflowService.getWorkflowStates.mockResolvedValue(undefined);
      ApiWorkflowService.getBacklog.mockResolvedValue([
        { id: "bk-1", added: 1 },
        { id: "bk-2", added: 2 },
      ]);
      const wrapper = mountBoard();
      await flushPromises();
      await wrapper.setProps({ bookings: BOOKINGS, showBacklog: true });
      await flushPromises();

      const backlog = wrapper.findComponent(KanbanColumn);
      const [card] = backlog.props("tasks");
      backlog.vm.$emit(
        "change-task",
        { moved: { element: card, oldIndex: 0, newIndex: 1 } },
        "backlog"
      );
      await flushPromises();

      expect(errors).toEqual([]);
      expect(ApiWorkflowService.updateTask).not.toHaveBeenCalled();
    });
  });
});
