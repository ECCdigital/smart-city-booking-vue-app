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
import BookingConfirmStatusChangeDialog from "@/components/Booking/BookingConfirmStatusChangeDialog.vue";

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

/** `skipConfirmation`: the user chose not to be asked for every status change. */
function mountBoard({ skipConfirmation = false } = {}) {
  const store = new Vuex.Store({
    modules: {
      userPreferences: {
        namespaced: true,
        getters: {
          shouldSkipStatusConfirmation: () => () => skipConfirmation,
        },
        actions: {
          loadSkipStatusConfirmations: vi.fn(),
          setSkipStatusConfirmation: vi.fn(),
        },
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

/**
 * A write about a task whose answer fails may or may not have reached the
 * server: the board asks for workflow and backlog again, and only when that
 * fails too lays out the last state it knows (ECCdigital/tickets#1769).
 */
describe("BookingKanban after a failed write", () => {
  const BACKLOG_BOOKING = {
    id: "bk-3",
    name: "Ida Brandt",
    status: "requested",
  };
  const ALL_BOOKINGS = [...BOOKINGS, BACKLOG_BOOKING];

  beforeEach(() => {
    errors = [];
    previousErrorHandler = Vue.config.errorHandler;
    Vue.config.errorHandler = (error) => errors.push(error);
    vi.clearAllMocks();
    // ApiWorkflowService answers a failed call with undefined.
    ApiWorkflowService.updateTask.mockResolvedValue(undefined);
    ApiWorkflowService.archiveTask.mockResolvedValue(undefined);
  });

  afterEach(() => {
    Vue.config.errorHandler = previousErrorHandler;
  });

  /** A board with bk-1 in „Eingang“, bk-2 in „Erledigt“ and bk-3 in the backlog. */
  async function mountBoardWithBacklog() {
    ApiWorkflowService.getWorkflowStates.mockResolvedValueOnce(
      structuredClone(WORKFLOW)
    );
    ApiWorkflowService.getBacklog.mockResolvedValueOnce([
      { id: "bk-3", added: null },
    ]);
    const wrapper = mountBoard();
    await flushPromises();
    await wrapper.setProps({ bookings: ALL_BOOKINGS, showBacklog: true });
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

  /** The workflow as the server has it once bk-3 went to „Erledigt“. */
  function withBacklogCardDone() {
    const workflow = structuredClone(WORKFLOW);
    workflow.states[1].tasks.push({ id: "bk-3", added: 3 });
    return workflow;
  }

  it("lays out what the server has when the answer of a move is lost", async () => {
    const wrapper = await mountBoardWithBacklog();
    // The server took the move; only its answer got lost.
    ApiWorkflowService.getWorkflowStates.mockResolvedValueOnce(
      withBacklogCardDone()
    );
    ApiWorkflowService.getBacklog.mockResolvedValueOnce([]);

    await dragCard(wrapper, "backlog", "done");

    expect(errors).toEqual([]);
    expect(ApiWorkflowService.getWorkflowStates).toHaveBeenCalledTimes(2);
    expect(columns(wrapper)).toEqual([
      { title: "Backlog", cards: [] },
      { title: "Eingang", cards: ["Petra Sommer"] },
      { title: "Erledigt", cards: ["Jonas Wendt", "Ida Brandt"] },
    ]);
  });

  it("puts a backlog card back when the move and loading the board again fail", async () => {
    const wrapper = await mountBoardWithBacklog();
    ApiWorkflowService.getWorkflowStates.mockResolvedValueOnce(undefined);
    ApiWorkflowService.getBacklog.mockResolvedValueOnce(undefined);

    await dragCard(wrapper, "backlog", "done");

    expect(errors).toEqual([]);
    expect(ApiWorkflowService.updateTask).toHaveBeenCalledTimes(1);
    expect(columns(wrapper)).toEqual([
      { title: "Backlog", cards: ["Ida Brandt"] },
      { title: "Eingang", cards: ["Petra Sommer"] },
      { title: "Erledigt", cards: ["Jonas Wendt"] },
    ]);
  });

  it("keeps the last backlog without the moved card when only its refresh fails", async () => {
    const wrapper = await mountBoardWithBacklog();
    ApiWorkflowService.updateTask.mockResolvedValueOnce(withBacklogCardDone());
    ApiWorkflowService.getBacklog.mockResolvedValueOnce(undefined);

    await dragCard(wrapper, "backlog", "done");

    expect(errors).toEqual([]);
    expect(columns(wrapper)).toEqual([
      { title: "Backlog", cards: [] },
      { title: "Eingang", cards: ["Petra Sommer"] },
      { title: "Erledigt", cards: ["Jonas Wendt", "Ida Brandt"] },
    ]);

    // The next bookings from the view lay the board out the same way.
    await wrapper.setProps({ bookings: [...ALL_BOOKINGS] });
    await flushPromises();
    expect(columns(wrapper)[0]).toEqual({ title: "Backlog", cards: [] });
  });

  it("lays out what the server has when the answer of archiving is lost", async () => {
    const wrapper = await mountBoardWithBacklog();
    const archived = structuredClone(WORKFLOW);
    archived.states[0].tasks = [];
    ApiWorkflowService.getWorkflowStates.mockResolvedValueOnce(archived);
    ApiWorkflowService.getBacklog.mockResolvedValueOnce([
      { id: "bk-3", added: null },
    ]);

    wrapper
      .findAllComponents(KanbanColumn)
      .wrappers.find((column) => column.props("statusId") === "open")
      .vm.$emit("archive-task", "bk-1");
    await flushPromises();

    expect(errors).toEqual([]);
    expect(columns(wrapper)).toEqual([
      { title: "Backlog", cards: ["Ida Brandt"] },
      { title: "Eingang", cards: [] },
      { title: "Erledigt", cards: ["Jonas Wendt"] },
    ]);
  });
  describe("a status change after a lost answer", () => {
    /** „Eingang“ and „Erledigt“ as before, and „Bezahlt“, which sets the booking paid. */
    const WITH_STATUS_COLUMN = {
      states: [
        ...structuredClone(WORKFLOW.states),
        {
          id: "paid",
          name: "Bezahlt",
          tasks: [],
          actions: [{ type: "bookingStatus", bookingStatus: "paid" }],
        },
      ],
    };

    async function mountStatusBoard(options) {
      ApiWorkflowService.getWorkflowStates.mockResolvedValueOnce(
        structuredClone(WITH_STATUS_COLUMN)
      );
      ApiWorkflowService.getBacklog.mockResolvedValueOnce([]);
      const wrapper = mountBoard(options);
      await flushPromises();
      await wrapper.setProps({ bookings: BOOKINGS });
      await flushPromises();
      return wrapper;
    }

    /** A move whose answer is lost, and loading the board again fails too. */
    async function loseAMove(wrapper) {
      ApiWorkflowService.getWorkflowStates.mockResolvedValueOnce(undefined);
      ApiWorkflowService.getBacklog.mockResolvedValueOnce(undefined);
      await dragCard(wrapper, "open", "done");
      ApiWorkflowService.updateTask.mockClear();
    }

    function dialog(wrapper) {
      return wrapper.findComponent(BookingConfirmStatusChangeDialog);
    }

    it("moves into the column without asking where the user chose not to be asked", async () => {
      const wrapper = await mountStatusBoard({ skipConfirmation: true });

      await dragCard(wrapper, "open", "paid");

      expect(dialog(wrapper).exists()).toBe(false);
      expect(ApiWorkflowService.updateTask).toHaveBeenCalledWith(
        expect.objectContaining({ taskId: "bk-1", destination: "paid" })
      );
    });

    it("asks even where the user chose not to be asked, as the card's column is unknown", async () => {
      const wrapper = await mountStatusBoard({ skipConfirmation: true });
      await loseAMove(wrapper);

      await dragCard(wrapper, "open", "paid");

      expect(errors).toEqual([]);
      expect(dialog(wrapper).exists()).toBe(true);
      expect(ApiWorkflowService.updateTask).not.toHaveBeenCalled();
    });

    it("cancelling puts the card back and writes nothing", async () => {
      const wrapper = await mountStatusBoard();
      await loseAMove(wrapper);
      await dragCard(wrapper, "open", "paid");

      dialog(wrapper).vm.$emit("reject");
      await flushPromises();

      expect(errors).toEqual([]);
      expect(dialog(wrapper).exists()).toBe(false);
      expect(ApiWorkflowService.updateTask).not.toHaveBeenCalled();
      expect(columns(wrapper)).toEqual([
        { title: "Eingang", cards: ["Petra Sommer"] },
        { title: "Erledigt", cards: ["Jonas Wendt"] },
        { title: "Bezahlt", cards: [] },
      ]);
    });

    it("confirming still moves the card", async () => {
      const wrapper = await mountStatusBoard();
      await loseAMove(wrapper);
      await dragCard(wrapper, "open", "paid");

      dialog(wrapper).vm.$emit("confirm");
      await flushPromises();

      expect(ApiWorkflowService.updateTask).toHaveBeenCalledTimes(1);
      expect(ApiWorkflowService.updateTask).toHaveBeenCalledWith(
        expect.objectContaining({ taskId: "bk-1", destination: "paid" })
      );
    });

    it("cancelling with the card's column known moves it back there, as before", async () => {
      const wrapper = await mountStatusBoard();
      await dragCard(wrapper, "open", "paid");

      dialog(wrapper).vm.$emit("reject");
      await flushPromises();

      expect(ApiWorkflowService.updateTask).toHaveBeenCalledTimes(1);
      expect(ApiWorkflowService.updateTask).toHaveBeenCalledWith(
        expect.objectContaining({ taskId: "bk-1", destination: "open" })
      );
    });

    it("skips the question again once the server has answered", async () => {
      const wrapper = await mountStatusBoard({ skipConfirmation: true });
      await loseAMove(wrapper);
      // The next move gets its answer: the card went to „Erledigt“.
      const moved = structuredClone(WITH_STATUS_COLUMN);
      moved.states[1].tasks.push(moved.states[0].tasks.shift());
      ApiWorkflowService.updateTask.mockResolvedValueOnce(moved);
      ApiWorkflowService.getBacklog.mockResolvedValueOnce([]);
      await dragCard(wrapper, "open", "done");

      await dragCard(wrapper, "done", "paid");

      expect(dialog(wrapper).exists()).toBe(false);
      expect(ApiWorkflowService.updateTask).toHaveBeenLastCalledWith(
        expect.objectContaining({ destination: "paid" })
      );
    });
  });
});
