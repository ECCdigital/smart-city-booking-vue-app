import { describe, expect, it, vi, beforeEach } from "vitest";
import Vuex from "vuex";
import { mountComponent } from "@tests/unit/support/mount";
import { flushPromises } from "@tests/unit/support/api";

vi.mock("@/services/api/ApiBookablesService", () => ({
  default: {
    getBookables: vi.fn(),
    getBookable: vi.fn(),
    createOrUpdateBookable: vi.fn(),
    deleteBookable: vi.fn(),
  },
}));
vi.mock("@/services/api/ApiEventService", () => ({
  default: { getTickets: vi.fn() },
}));
// The member changes and deletes their own tickets alone (`updateOwn`,
// `deleteOwn`).
vi.mock("@/services/permissions/BookablePermissionService", () => ({
  default: {
    isOwner: vi.fn((ticket) => ticket.ownerUserId === "me"),
    allowUpdate: vi.fn((ticket) => ticket.ownerUserId === "me"),
    allowDelete: vi.fn((ticket) => ticket.ownerUserId === "me"),
  },
}));

import ApiBookablesService from "@/services/api/ApiBookablesService";
import ApiEventService from "@/services/api/ApiEventService";
import BookablePermissionService from "@/services/permissions/BookablePermissionService";
import eventsModule from "@/store/modules/events";
import EventEditTickets from "@/components/Events/Edit/EventEditTickets.vue";

const find = (wrapper, name) => wrapper.find(`[data-test='${name}']`);

const OWN = {
  id: "own",
  type: "ticket",
  eventId: "e-1",
  title: "Regulär",
  isBookable: true,
  ownerUserId: "me",
};
const FOREIGN = {
  id: "foreign",
  type: "ticket",
  eventId: "e-1",
  title: "Stehplatz",
  isBookable: true,
  ownerUserId: "someone-else",
};

async function mount() {
  const store = new Vuex.Store({
    modules: {
      events: { ...eventsModule, state: eventsModule.state },
      toasts: { namespaced: true, actions: { add: () => {} } },
    },
  });
  await store.dispatch("events/restoreFromApi", {
    id: "e-1",
    attendees: { needsRegistration: true },
  });
  const wrapper = mountComponent(EventEditTickets, {
    store,
    stubs: { EventTicketDialog: true },
  });
  await flushPromises();
  return wrapper;
}

describe("EventEditTickets: the tickets of the event", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const own = (ticket) => ticket.ownerUserId === "me";
    BookablePermissionService.allowUpdate.mockImplementation(own);
    BookablePermissionService.allowDelete.mockImplementation(own);
    ApiEventService.getTickets.mockResolvedValue({ data: [OWN, FOREIGN] });
  });

  it("loads the event's tickets from the event, not from the bookable list", async () => {
    const wrapper = await mount();

    expect(ApiEventService.getTickets).toHaveBeenCalledWith("e-1");
    expect(ApiBookablesService.getBookables).not.toHaveBeenCalled();
    expect(find(wrapper, "tickets-list").text()).toContain("Regulär");
    expect(find(wrapper, "tickets-list").text()).toContain("Stehplatz");
  });

  it("locks editing, the switch and deleting of a ticket another member owns, saying why", async () => {
    const wrapper = await mount();

    for (const action of ["edit", "toggle", "delete"]) {
      expect(
        find(wrapper, `ticket-${action}-foreign`).attributes("disabled")
      ).toBeDefined();
    }
    expect(find(wrapper, "ticket-locked-foreign").text()).toBe(
      "Gehört jemand anderem"
    );
    for (const action of ["edit", "toggle", "delete"]) {
      expect(
        find(wrapper, `ticket-${action}-foreign`).attributes("title")
      ).toBe("Gehört jemand anderem");
    }
  });

  it("leaves the own ticket open to change", async () => {
    const wrapper = await mount();

    for (const action of ["edit", "toggle", "delete"]) {
      expect(
        find(wrapper, `ticket-${action}-own`).attributes("disabled")
      ).toBeUndefined();
    }
    expect(find(wrapper, "ticket-locked-own").exists()).toBe(false);
  });

  it("locks deleting the own ticket without the right to, naming the missing right", async () => {
    // `updateOwn` without `deleteOwn`.
    BookablePermissionService.allowDelete.mockReturnValue(false);

    const wrapper = await mount();

    const del = find(wrapper, "ticket-delete-own");
    expect(del.attributes("disabled")).toBeDefined();
    expect(del.attributes("title")).toBe("Keine Berechtigung");
    expect(find(wrapper, "ticket-edit-own").attributes("disabled")).toBe(
      undefined
    );
    expect(find(wrapper, "ticket-locked-own").exists()).toBe(false);
  });

  it("leaves a foreign ticket open to change with `updateAny`, locking deleting alone", async () => {
    // `updateAny` without `deleteAny`.
    BookablePermissionService.allowUpdate.mockReturnValue(true);

    const wrapper = await mount();

    for (const action of ["edit", "toggle"]) {
      const button = find(wrapper, `ticket-${action}-foreign`);
      expect(button.attributes("disabled")).toBeUndefined();
      expect(button.attributes("title")).not.toBe("Gehört jemand anderem");
    }
    const del = find(wrapper, "ticket-delete-foreign");
    expect(del.attributes("disabled")).toBeDefined();
    expect(del.attributes("title")).toBe("Gehört jemand anderem");
    expect(find(wrapper, "ticket-locked-own").exists()).toBe(false);
  });
});
