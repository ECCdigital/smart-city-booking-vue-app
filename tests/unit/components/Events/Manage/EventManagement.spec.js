import { describe, expect, it, vi, beforeEach } from "vitest";
import Vue from "vue";
import Vuex from "vuex";
import _ from "lodash";
import { mountComponent } from "@tests/unit/support/mount";
import { flushPromises } from "@tests/unit/support/api";
import { deferred } from "@tests/unit/support/deferred";

vi.mock("@/services/api/ApiBookablesService", () => ({
  default: { getBookables: vi.fn() },
}));
vi.mock("@/services/api/ApiEventService", () => ({
  default: { getEventBookings: vi.fn(), getTickets: vi.fn() },
}));
vi.mock("@/services/permissions/BookingPermissionService", () => ({
  default: { allowRead: vi.fn(() => true) },
}));

import ApiBookablesService from "@/services/api/ApiBookablesService";
import ApiEventService from "@/services/api/ApiEventService";
import BookingPermissionService from "@/services/permissions/BookingPermissionService";
import EventManagement from "@/components/Events/Manage/EventManagement.vue";

const find = (wrapper, name) => wrapper.find(`[data-test='${name}']`);

function createStore(maxAttendees = 20, needsRegistration = true) {
  return new Vuex.Store({
    modules: {
      events: {
        namespaced: true,
        getters: {
          form: () => ({ attendees: { maxAttendees, needsRegistration } }),
        },
      },
      tenants: {
        namespaced: true,
        getters: { currentTenantId: () => "tenant" },
      },
      toasts: { namespaced: true, actions: { add: () => {} } },
    },
  });
}

async function mount() {
  const router = { push: vi.fn() };
  const wrapper = mountComponent(EventManagement, {
    store: createStore(),
    propsData: { eventId: "event-1" },
    mocks: { $router: router },
    stubs: { BookingExportButton: true },
  });
  await flushPromises();
  return { wrapper, router };
}

describe("EventManagement", () => {
  beforeEach(() => {
    BookingPermissionService.allowRead.mockReturnValue(true);
    ApiEventService.getTickets.mockResolvedValue({
      data: [
        { id: "t1", type: "ticket", eventId: "event-1", title: "Regulär" },
      ],
    });
    ApiEventService.getEventBookings.mockResolvedValue({
      data: [
        {
          id: "b1",
          status: "confirmed",
          name: "Ada Lovelace",
          mail: "ada@example.org",
          timeCreated: 2000,
          bookableItems: [{ bookableId: "t1", amount: 3 }],
        },
        {
          id: "b2",
          status: "cancelled",
          name: "Grace Hopper",
          timeCreated: 1000,
          bookableItems: [{ bookableId: "t1", amount: 1 }],
        },
      ],
    });
  });

  it("shows the occupancy against the Teilnahmeplätze", async () => {
    const { wrapper } = await mount();

    expect(ApiEventService.getEventBookings).toHaveBeenCalledWith("event-1");
    expect(find(wrapper, "manage-headline").text()).toBe(
      "3 von 20 Plätzen belegt"
    );
    expect(find(wrapper, "manage-tickets").text()).toContain("Regulär");
  });

  it("loads the event's tickets from the event, not from the bookable list", async () => {
    await mount();

    expect(ApiEventService.getTickets).toHaveBeenCalledWith("event-1");
    expect(ApiBookablesService.getBookables).not.toHaveBeenCalled();
  });

  it("lists and counts a booking on a ticket another member owns", async () => {
    ApiEventService.getTickets.mockResolvedValue({
      data: [
        {
          id: "t3",
          type: "ticket",
          eventId: "event-1",
          title: "Stehplatz",
          ownerUserId: "someone-else",
        },
      ],
    });
    ApiEventService.getEventBookings.mockResolvedValue({
      data: [
        {
          id: "b3",
          status: "confirmed",
          name: "Katherine Johnson",
          timeCreated: 3000,
          bookableItems: [{ bookableId: "t3", amount: 2 }],
        },
      ],
    });
    const { wrapper } = await mount();

    const table = find(wrapper, "manage-participants").text();
    expect(table).toContain("Katherine Johnson");
    expect(table).toContain("Stehplatz");
    expect(find(wrapper, "manage-headline").text()).toBe(
      "2 von 20 Plätzen belegt"
    );
  });

  it("keeps a booking whose ticket is gone, named as booked or as deleted", async () => {
    ApiEventService.getEventBookings.mockResolvedValue({
      data: [
        {
          id: "b4",
          status: "confirmed",
          name: "Dorothy Vaughan",
          timeCreated: 4000,
          bookableItems: [
            {
              bookableId: "gone",
              amount: 1,
              _bookableUsed: {
                id: "gone",
                type: "ticket",
                eventId: "event-1",
                title: "Frühbucher",
              },
            },
          ],
        },
        {
          id: "b5",
          status: "confirmed",
          name: "Mary Jackson",
          timeCreated: 5000,
          bookableItems: [{ bookableId: "gone-too", amount: 1 }],
        },
      ],
    });
    const { wrapper } = await mount();

    const table = find(wrapper, "manage-participants").text();
    expect(table).toContain("Dorothy Vaughan");
    expect(table).toContain("Frühbucher");
    expect(table).toContain("Mary Jackson");
    expect(table).toContain("Ticket gelöscht");
  });

  it("lists every booking, whatever its state, until a state is picked", async () => {
    const { wrapper } = await mount();
    const table = () => find(wrapper, "manage-participants").text();

    expect(table()).toContain("Ada Lovelace");
    expect(table()).toContain("Grace Hopper");

    wrapper
      .findComponent({ name: "SearchBar" })
      .vm.$emit("filter", "status", ["confirmed"]);
    await wrapper.vm.$nextTick();
    expect(table()).toContain("Ada Lovelace");
    expect(table()).not.toContain("Grace Hopper");
  });

  it("offers the states holding tickets behind the funnel", async () => {
    const { wrapper } = await mount();

    const bar = wrapper.findComponent({ name: "SearchBar" });
    const [section] = bar.props("filters");
    expect(section.key).toBe("status");
    expect(section.options.map((option) => option.value)).toEqual([
      "requested",
      "payment_due",
      "confirmed",
    ]);
  });

  it("lists everyone again once the search is cleared", async () => {
    const { wrapper } = await mount();
    const table = () => find(wrapper, "manage-participants").text();

    wrapper.findComponent({ name: "SearchBar" }).vm.$emit("input", "nobody");
    await wrapper.vm.$nextTick();
    expect(table()).not.toContain("Ada Lovelace");
    expect(table()).toContain("Keine Buchung passt zu Suche und Filter.");

    wrapper.findComponent({ name: "SearchBar" }).vm.$emit("input", "");
    await wrapper.vm.$nextTick();
    expect(table()).toContain("Ada Lovelace");
  });

  it("opens the booking page of a participant", async () => {
    const { wrapper, router } = await mount();

    await find(wrapper, "manage-participants")
      .find("tbody tr")
      .trigger("click");

    expect(router.push).toHaveBeenCalledWith({
      name: "booking-details",
      params: { bookingId: "b1" },
      query: { tenant: "tenant" },
    });
  });

  it("jumps to the booking with the button at the row's end", async () => {
    const { wrapper, router } = await mount();

    await find(wrapper, "manage-open-b1").trigger("click");

    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith({
      name: "booking-details",
      params: { bookingId: "b1" },
      query: { tenant: "tenant" },
    });
  });

  it("leads to the tickets while the event has none", async () => {
    ApiEventService.getTickets.mockResolvedValue({ data: [] });
    const { wrapper } = await mount();

    await find(wrapper, "manage-to-tickets").trigger("click");

    expect(wrapper.emitted("go")).toEqual([[{ tab: "tickets" }]]);
  });

  it("lists the bookings it may not open, without the way to them", async () => {
    BookingPermissionService.allowRead.mockReturnValue(false);
    const { wrapper, router } = await mount();
    const table = find(wrapper, "manage-participants");

    expect(table.text()).toContain("Ada Lovelace");
    expect(find(wrapper, "manage-open-b1").exists()).toBe(false);
    await table.find("tbody tr").trigger("click");
    expect(router.push).not.toHaveBeenCalled();
  });

  it("offers to load again after a failure", async () => {
    ApiEventService.getEventBookings.mockRejectedValue(new Error("down"));
    const { wrapper } = await mount();

    expect(find(wrapper, "manage-load-failed").exists()).toBe(true);
  });
});

describe("EventManagement: the stored event", () => {
  const booking = (id, name) => ({
    id,
    status: "confirmed",
    name,
    timeCreated: 1000,
    bookableItems: [{ bookableId: "t1", amount: 10 }],
  });

  beforeEach(() => {
    ApiEventService.getTickets.mockResolvedValue({
      data: [
        { id: "t1", type: "ticket", eventId: "event-1", title: "Regulär" },
      ],
    });
    ApiEventService.getEventBookings.mockResolvedValue({
      data: [booking("b1", "Ada Lovelace")],
    });
  });

  it("counts against the saved Teilnahmeplätze, not an unsaved change", async () => {
    // Teilnahmeplätze changed from 20 to 100, not saved yet.
    const wrapper = mountComponent(EventManagement, {
      store: createStore(100),
      propsData: { eventId: "event-1" },
      mocks: { $router: { push: vi.fn() } },
      stubs: { BookingExportButton: true },
      provide: {
        eventEditPage: {
          stored: (path) =>
            ({
              "attendees.maxAttendees": 20,
              "attendees.needsRegistration": true,
            }[path]),
        },
      },
    });
    await flushPromises();

    expect(find(wrapper, "manage-headline").text()).toBe(
      "10 von 20 Plätzen belegt"
    );
  });

  it("keeps the bookings of the event shown when another one's answer comes last", async () => {
    const first = deferred();
    const second = deferred();
    ApiEventService.getEventBookings.mockImplementation((id) =>
      id === "event-1" ? first.promise : second.promise
    );
    const { wrapper } = await mount();

    await wrapper.setProps({ eventId: "event-2" });
    second.resolve({ data: [booking("b2", "Grace Hopper")] });
    await flushPromises();
    first.resolve({ data: [booking("b1", "Ada Lovelace")] });
    await flushPromises();

    expect(wrapper.text()).toContain("Grace Hopper");
    expect(wrapper.text()).not.toContain("Ada Lovelace");
  });
});

describe("EventManagement: without registration", () => {
  const ui = { mocks: { $router: { push: vi.fn() } } };

  beforeEach(() => {
    ApiEventService.getTickets.mockClear();
    ApiEventService.getEventBookings.mockClear();
    ApiEventService.getTickets.mockResolvedValue({
      data: [
        { id: "t1", type: "ticket", eventId: "event-1", title: "Regulär" },
      ],
    });
    ApiEventService.getEventBookings.mockResolvedValue({ data: [] });
  });

  /** The page, its saved event first without registration. */
  function mountWithPage(saved) {
    const page = Vue.observable({ saved });
    const wrapper = mountComponent(EventManagement, {
      store: createStore(),
      propsData: { eventId: "event-1" },
      stubs: { BookingExportButton: true },
      provide: {
        eventEditPage: { stored: (path) => _.get(page.saved, path) },
      },
      ...ui,
    });
    return { wrapper, page };
  }

  it("shows the note instead of occupancy and participants", async () => {
    const wrapper = mountComponent(EventManagement, {
      store: createStore(20, false),
      propsData: { eventId: "event-1" },
      stubs: { BookingExportButton: true },
      ...ui,
    });
    await flushPromises();

    expect(find(wrapper, "manage-without-registration").text()).toContain(
      "Die Teilnahme an dieser Veranstaltung ist ohne Anmeldung möglich. Deshalb stehen keine Tickets zur Verfügung, und es gibt keine Informationen über die Teilnehmenden."
    );
    expect(find(wrapper, "manage-tickets").exists()).toBe(false);
    expect(find(wrapper, "manage-participants").exists()).toBe(false);
    expect(wrapper.text()).not.toContain("Belegung");
    expect(ApiEventService.getTickets).not.toHaveBeenCalled();
    expect(ApiEventService.getEventBookings).not.toHaveBeenCalled();
  });

  it("leads to the tab „Teilnahme“", async () => {
    const wrapper = mountComponent(EventManagement, {
      store: createStore(20, false),
      propsData: { eventId: "event-1" },
      stubs: { BookingExportButton: true },
      ...ui,
    });
    await flushPromises();

    await find(wrapper, "manage-to-participation").trigger("click");

    expect(wrapper.emitted("go")).toEqual([[{ tab: "participation" }]]);
  });

  it("keeps occupancy and participants for registration on another website", async () => {
    const { wrapper } = mountWithPage({
      externalBookingUrl: "https://example.org/anmelden",
      attendees: { needsRegistration: false },
    });
    await flushPromises();

    expect(find(wrapper, "manage-without-registration").exists()).toBe(false);
    expect(find(wrapper, "manage-tickets").exists()).toBe(true);
  });

  it("follows the saved event, not an unsaved change", async () => {
    // Saved with registration; the form says none, not saved yet.
    const wrapper = mountComponent(EventManagement, {
      store: createStore(20, false),
      propsData: { eventId: "event-1" },
      stubs: { BookingExportButton: true },
      provide: {
        eventEditPage: {
          stored: (path) =>
            path === "attendees.needsRegistration" ? true : undefined,
        },
      },
      ...ui,
    });
    await flushPromises();

    expect(find(wrapper, "manage-without-registration").exists()).toBe(false);
    expect(find(wrapper, "manage-participants").exists()).toBe(true);
  });

  it("shows occupancy and participants once saved with registration", async () => {
    const { wrapper, page } = mountWithPage({
      attendees: { needsRegistration: false },
    });
    await flushPromises();
    expect(find(wrapper, "manage-without-registration").exists()).toBe(true);

    page.saved = { attendees: { needsRegistration: true } };
    await flushPromises();

    expect(ApiEventService.getTickets).toHaveBeenCalledWith("event-1");
    expect(find(wrapper, "manage-without-registration").exists()).toBe(false);
    expect(find(wrapper, "manage-tickets").text()).toContain("Regulär");
  });

  it("shows the note once saved without registration", async () => {
    const { wrapper, page } = mountWithPage({
      attendees: { needsRegistration: true },
    });
    await flushPromises();
    expect(find(wrapper, "manage-tickets").exists()).toBe(true);

    page.saved = { attendees: { needsRegistration: false } };
    await flushPromises();

    expect(find(wrapper, "manage-without-registration").exists()).toBe(true);
    expect(find(wrapper, "manage-tickets").exists()).toBe(false);
  });
});
