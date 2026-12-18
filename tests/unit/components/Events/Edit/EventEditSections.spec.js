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
vi.mock("@/services/permissions/BookablePermissionService", () => ({
  default: {
    allowCreate: vi.fn(() => true),
    allowUpdate: vi.fn(() => true),
    allowDelete: vi.fn(() => true),
  },
}));

import ApiBookablesService from "@/services/api/ApiBookablesService";
import ApiEventService from "@/services/api/ApiEventService";
import eventsModule from "@/store/modules/events";
import EventEditParticipation from "@/components/Events/Edit/EventEditParticipation.vue";
import EventEditProgram from "@/components/Events/Edit/EventEditProgram.vue";
import EventEditDate from "@/components/Events/Edit/EventEditDate.vue";
import EventEditTickets from "@/components/Events/Edit/EventEditTickets.vue";
import EventEditPlace from "@/components/Events/Edit/EventEditPlace.vue";
import EventEditPeople from "@/components/Events/Edit/EventEditPeople.vue";
import { REGISTRATION, eventIssues } from "@/utils/eventEditing";

const find = (wrapper, name) => wrapper.find(`[data-test='${name}']`);

function createStore() {
  return new Vuex.Store({
    modules: {
      events: { ...eventsModule, state: eventsModule.state },
      toasts: { namespaced: true, actions: { add: () => {} } },
    },
  });
}

async function mount(component, { event, router, page, simple, issues } = {}) {
  const store = createStore();
  if (event) await store.dispatch("events/restoreFromApi", event);
  const wrapper = mountComponent(component, {
    store,
    mocks: { $router: router || { push: vi.fn() } },
    provide: {
      ...(page ? { eventEditPage: page } : {}),
      ...(simple ? { eventEditSimple: () => true } : {}),
      ...(issues ? { eventEditIssues: { list: issues } } : {}),
    },
    // The ticket dialog is tested through its rules (`eventTickets`), the
    // photo field with the media library.
    stubs: { EventTicketDialog: true, MediaReferenceField: true },
  });
  await flushPromises();
  return { wrapper, store };
}

describe("EventEditParticipation", () => {
  it("asks the portal for places and stores the registration", async () => {
    const { wrapper, store } = await mount(EventEditParticipation);

    wrapper.vm.chooseMode(REGISTRATION.PORTAL);
    await wrapper.vm.$nextTick();

    expect(store.state.events.form.attendees.needsRegistration).toBe(true);
    expect(store.state.events.registrationMode).toBe(REGISTRATION.PORTAL);
    expect(find(wrapper, "event-max-attendees").exists()).toBe(true);
    expect(find(wrapper, "event-external-url").exists()).toBe(false);
  });

  it("keeps „another website“ chosen before an address is typed", async () => {
    const { wrapper, store } = await mount(EventEditParticipation);

    wrapper.vm.chooseMode(REGISTRATION.EXTERNAL);
    await wrapper.vm.$nextTick();

    expect(store.state.events.form.attendees.needsRegistration).toBe(false);
    expect(store.state.events.registrationMode).toBe(REGISTRATION.EXTERNAL);
    expect(find(wrapper, "event-external-url").exists()).toBe(true);
  });

  it("stores the places as a number, an empty field as none", async () => {
    const { wrapper, store } = await mount(EventEditParticipation);

    wrapper.vm.setMax("12");
    expect(store.state.events.form.attendees.maxAttendees).toBe(12);
    wrapper.vm.setMax("");
    expect(store.state.events.form.attendees.maxAttendees).toBe(null);
  });
});

describe("EventEditParticipation: changed places", () => {
  const event = {
    id: "e-1",
    attendees: { needsRegistration: true, maxAttendees: 20 },
  };
  // The page as saved: 20 places.
  const page = { stored: () => 20 };

  it("notes it under the field when a ticket limits its own number", async () => {
    ApiEventService.getTickets.mockResolvedValue({
      data: [{ id: "t-1", type: "ticket", eventId: "e-1", amount: 5 }],
    });
    const { wrapper } = await mount(EventEditParticipation, { event, page });
    expect(find(wrapper, "places-changed").exists()).toBe(false);

    wrapper.vm.setMax("25");
    await wrapper.vm.$nextTick();

    expect(find(wrapper, "places-changed").text()).toContain(
      "Sie haben die Anzahl der Teilnahmeplätze geändert."
    );
  });

  it("drops the note once the places are the saved ones again", async () => {
    ApiEventService.getTickets.mockResolvedValue({
      data: [{ id: "t-1", type: "ticket", eventId: "e-1", amount: 5 }],
    });
    const { wrapper } = await mount(EventEditParticipation, { event, page });

    wrapper.vm.setMax("25");
    wrapper.vm.setMax("20");
    await wrapper.vm.$nextTick();

    expect(find(wrapper, "places-changed").exists()).toBe(false);
  });

  it("notes nothing when no ticket limits its number", async () => {
    ApiEventService.getTickets.mockResolvedValue({
      data: [{ id: "t-1", type: "ticket", eventId: "e-1", amount: null }],
    });
    const { wrapper } = await mount(EventEditParticipation, { event, page });

    wrapper.vm.setMax("25");
    await wrapper.vm.$nextTick();

    expect(find(wrapper, "places-changed").exists()).toBe(false);
  });
});

describe("the simple page", () => {
  beforeEach(() => {
    ApiBookablesService.getBookables.mockResolvedValue({ data: [] });
  });

  it("asks for a place without format or venue, titled „Ort“", async () => {
    const { wrapper } = await mount(EventEditPlace, { simple: true });

    expect(wrapper.text()).toContain("Ort");
    expect(wrapper.text()).not.toContain("Ort & Format");
    expect(find(wrapper, "event-format").exists()).toBe(false);
    expect(wrapper.findAll(".v-select").length).toBe(0);
    expect(find(wrapper, "event-place-name").exists()).toBe(true);
  });

  it("keeps format and venue on the editing page", async () => {
    const { wrapper } = await mount(EventEditPlace);

    expect(find(wrapper, "event-format").exists()).toBe(true);
    expect(wrapper.findAll(".v-select").length).toBe(2);
  });

  it("asks for organizer and contact without contact person or speakers", async () => {
    const { wrapper } = await mount(EventEditPeople, { simple: true });

    expect(find(wrapper, "event-organizer").exists()).toBe(true);
    expect(find(wrapper, "event-contact-email").exists()).toBe(true);
    expect(find(wrapper, "event-add-contact").exists()).toBe(false);
    expect(find(wrapper, "event-add-speaker").exists()).toBe(false);
  });

  it("asks the portal for places, not who may register", async () => {
    const { wrapper } = await mount(EventEditParticipation, { simple: true });

    wrapper.vm.chooseMode(REGISTRATION.PORTAL);
    await wrapper.vm.$nextTick();

    expect(find(wrapper, "event-max-attendees").exists()).toBe(true);
    expect(wrapper.text()).not.toContain("Wer kann sich anmelden?");
  });
});

describe("EventEditPeople: contact person and speakers", () => {
  const event = (speakers, organizer = {}) => ({
    information: { name: "Konzert" },
    eventLocation: { emailAddress: "info@example.org" },
    eventOrganizer: {
      name: "Stadt Guben",
      addContactPerson: true,
      contactPersonName: "Erika Muster",
      speakers,
      ...organizer,
    },
  });
  const mountPeople = (form) =>
    mount(EventEditPeople, { event: form, issues: eventIssues(form) });

  const contact = (wrapper) => find(wrapper, "event-contact-person");
  const speakers = (wrapper) =>
    wrapper.findAll("[data-test='event-speaker']").wrappers;
  const labels = (person) =>
    person.findAll("label").wrappers.map((label) => label.text());
  const messages = (wrapper) =>
    wrapper
      .findAll(".v-messages.error--text .v-messages__message")
      .wrappers.map((message) => message.text());

  const MAIL_HINT =
    "Neue Ticket-Buchungen melden wir an diese Adresse. Ohne Adresse entfällt die Meldung.";

  it("requires the name of either, e-mail and phone of none", async () => {
    const { wrapper } = await mountPeople(event([{ name: "Max Muster" }]));

    for (const person of [contact(wrapper), speakers(wrapper)[0]]) {
      expect(labels(person)).toEqual(
        expect.arrayContaining(["Vor- und Nachname *", "E-Mail", "Telefon"])
      );
    }
  });

  it("tells of the mail about ticket bookings at the contact person only", async () => {
    const { wrapper } = await mountPeople(event([{ name: "Max Muster" }]));

    expect(contact(wrapper).text()).toContain(MAIL_HINT);
    expect(speakers(wrapper)[0].text()).not.toContain(MAIL_HINT);
  });

  it("says what the event page shows of them", async () => {
    const { wrapper } = await mountPeople(event([]));

    expect(wrapper.text()).toContain(
      "Geben Sie optional zusätzlich eine Kontaktperson an, an die Teilnehmende sich mit Fragen wenden können. Name, Foto, E-Mail und Telefon erscheinen auf der Veranstaltungsseite, soweit angegeben."
    );
    expect(wrapper.text()).toContain(
      "Geben Sie optional an, wer die Veranstaltung leitet oder dort spricht. Name, Foto und E-Mail erscheinen auf der Veranstaltungsseite, soweit angegeben, auf eingebetteten Seiten auch das Telefon."
    );
  });

  // jsdom applies no stylesheet, so the spec reads the class that takes the
  // buttons out of the app's capitals (`$btn-text-transform`): Vuetify's
  // `.v-application .text-none` outweighs the `.v-btn` of the capitals.
  it("writes the add buttons as their labels read, not in capitals", async () => {
    const { wrapper } = await mountPeople(
      event([], { addContactPerson: false })
    );

    const contactButton = find(wrapper, "event-add-contact");
    const speakerButton = find(wrapper, "event-add-speaker");
    expect(contactButton.text()).toBe("Kontaktperson hinzufügen");
    expect(speakerButton.text()).toBe("Referent:in hinzufügen");
    for (const button of [contactButton, speakerButton]) {
      expect(button.classes()).toContain("text-none");
    }
  });

  it("marks the contact person without a name", async () => {
    const { wrapper } = await mountPeople(event([], { contactPersonName: "" }));

    expect(messages(contact(wrapper))).toEqual([
      "Bitte den Namen der Kontaktperson eintragen.",
    ]);
  });

  it("marks a missing name at the speaker it is about", async () => {
    const { wrapper } = await mountPeople(
      event([{ name: "Max Muster" }, { name: "" }])
    );

    const [first, second] = speakers(wrapper);
    expect(messages(first)).toEqual([]);
    expect(messages(second)).toEqual([
      "Bitte den Namen der Referent:in eintragen oder den Eintrag entfernen.",
    ]);
  });

  it("marks an invalid e-mail of a speaker there, not at the general one", async () => {
    const { wrapper } = await mountPeople(
      event([{ name: "Max Muster", emailAddress: "max@" }])
    );

    expect(messages(speakers(wrapper)[0])).toEqual([
      "Bitte eine gültige E-Mail-Adresse der Referent:in eintragen.",
    ]);
    expect(messages(wrapper)).toHaveLength(1);
  });
});

describe("EventEditDate: duration", () => {
  const event = (endDate, endTime) => ({
    information: {
      startDate: "2026-12-21",
      startTime: "11:00",
      endDate,
      endTime,
    },
  });
  const summary = (wrapper) => find(wrapper, "event-date-summary").text();

  it.each([
    ["2026-12-21", "19:00", "Dauer 8 Std."],
    ["2026-12-21", "12:30", "Dauer 1 Std. 30 Min."],
    ["2026-12-22", "13:00", "Dauer 1 Tag 2 Std."],
    ["2026-12-23", "11:00", "Dauer 2 Tage"],
    ["2026-12-24", "11:45", "Dauer 3 Tage 45 Min."],
  ])("ends %s at %s: %s", async (endDate, endTime, expected) => {
    const { wrapper } = await mount(EventEditDate, {
      event: event(endDate, endTime),
    });
    expect(summary(wrapper)).toContain(expected);
  });
});

describe("EventEditProgram", () => {
  const event = (schedules) => ({
    information: { startDate: "2026-11-21", endDate: "2026-11-21" },
    schedules,
  });

  it("is without program while there is no point", async () => {
    const { wrapper } = await mount(EventEditProgram, { event: event([]) });

    expect(wrapper.vm.noProgram).toBe(true);
    expect(find(wrapper, "event-add-program-point").exists()).toBe(false);
  });

  it("switching „without program“ on removes every point", async () => {
    const { wrapper, store } = await mount(EventEditProgram, {
      event: event([{ id: "1", date: "2026-11-21", time: "10:00" }]),
    });

    wrapper.vm.setNoProgram(true);
    expect(store.state.events.form.schedules).toEqual([]);
  });

  it("switching it off starts a point on the first day", async () => {
    const { wrapper, store } = await mount(EventEditProgram, {
      event: event([]),
    });

    wrapper.vm.setNoProgram(false);
    expect(store.state.events.form.schedules).toHaveLength(1);
    expect(store.state.events.form.schedules[0].date).toBe("2026-11-21");
  });

  it("keeps the text the time field shows, of a point and of a sub-point", async () => {
    const { wrapper, store } = await mount(EventEditProgram, {
      event: event([
        {
          id: "1",
          date: "2026-11-21",
          time: "10:00",
          description: "Einlass",
          schedules: [{ id: "2", time: "10:30", description: "Begrüßung" }],
        },
      ]),
    });
    const [pointTime, subTime] = wrapper.findAllComponents({
      name: "TimeField",
    }).wrappers;

    await pointTime.find("input").setValue("1");
    await subTime.find("input").setValue("1");

    const [point] = store.state.events.form.schedules;
    expect(point.time).toBe("1");
    expect(point.schedules[0].time).toBe("1");
  });
});

describe("EventEditTickets", () => {
  beforeEach(() => {
    ApiEventService.getTickets.mockReset();
  });

  const event = (patch = {}) => ({
    id: "e-1",
    attendees: { needsRegistration: true },
    ...patch,
  });

  it("lists the tickets of the event", async () => {
    ApiEventService.getTickets.mockResolvedValue({
      data: [{ id: "t-1", type: "ticket", eventId: "e-1", title: "Regulär" }],
    });
    const { wrapper } = await mount(EventEditTickets, { event: event() });

    expect(wrapper.vm.tickets.map((t) => t.id)).toEqual(["t-1"]);
    expect(find(wrapper, "tickets-none-bookable").exists()).toBe(true);
  });

  const page = (dirty, saved = true) => ({
    isDirty: () => dirty,
    saveAndStay: vi.fn().mockResolvedValue(saved),
  });

  it("opens the short ticket form for a saved event", async () => {
    ApiEventService.getTickets.mockResolvedValue({ data: [] });
    const { wrapper } = await mount(EventEditTickets, {
      event: event(),
      page: page(false),
    });

    await find(wrapper, "tickets-add").trigger("click");

    expect(wrapper.vm.dialogTicket).toBe("");
    expect(wrapper.vm.askSave).toBe(false);
  });

  it("asks to save an event with unsaved changes first", async () => {
    ApiEventService.getTickets.mockResolvedValue({ data: [] });
    const saving = page(true);
    const { wrapper } = await mount(EventEditTickets, {
      event: event(),
      page: saving,
    });

    await find(wrapper, "tickets-add").trigger("click");
    expect(wrapper.vm.askSave).toBe(true);
    expect(wrapper.vm.dialogTicket).toBe(null);

    await wrapper.vm.saveAndAdd();
    expect(saving.saveAndStay).toHaveBeenCalled();
    expect(wrapper.vm.askSave).toBe(false);
    expect(wrapper.vm.dialogTicket).toBe("");
  });

  it("keeps the form closed when the save is refused", async () => {
    ApiEventService.getTickets.mockResolvedValue({ data: [] });
    const { wrapper } = await mount(EventEditTickets, {
      event: event(),
      page: page(true, false),
    });

    await find(wrapper, "tickets-add").trigger("click");
    await wrapper.vm.saveAndAdd();

    expect(wrapper.vm.dialogTicket).toBe(null);
  });

  it("edits a listed ticket in the short form", async () => {
    ApiEventService.getTickets.mockResolvedValue({
      data: [{ id: "t-1", type: "ticket", eventId: "e-1", title: "Regulär" }],
    });
    const { wrapper } = await mount(EventEditTickets, { event: event() });

    await find(wrapper, "ticket-edit-t-1").trigger("click");

    expect(wrapper.vm.dialogTicket).toBe("t-1");
  });

  it("hides a bookable ticket: it is saved as not bookable", async () => {
    const stored = {
      id: "t-1",
      type: "ticket",
      eventId: "e-1",
      title: "Regulär",
      isBookable: true,
    };
    ApiEventService.getTickets.mockResolvedValue({ data: [stored] });
    ApiBookablesService.getBookable.mockResolvedValue({ data: stored });
    ApiBookablesService.createOrUpdateBookable.mockResolvedValue({});
    const { wrapper } = await mount(EventEditTickets, { event: event() });

    await find(wrapper, "ticket-toggle-t-1").trigger("click");
    await flushPromises();

    expect(ApiBookablesService.createOrUpdateBookable).toHaveBeenCalledWith(
      expect.objectContaining({ id: "t-1", isBookable: false })
    );
  });

  it("deletes a ticket only once the question is confirmed", async () => {
    ApiEventService.getTickets.mockResolvedValue({
      data: [{ id: "t-1", type: "ticket", eventId: "e-1", title: "Regulär" }],
    });
    ApiBookablesService.deleteBookable.mockResolvedValue({});
    const { wrapper } = await mount(EventEditTickets, { event: event() });

    await find(wrapper, "ticket-delete-t-1").trigger("click");
    expect(wrapper.vm.deleteTicket.id).toBe("t-1");
    expect(ApiBookablesService.deleteBookable).not.toHaveBeenCalled();

    await wrapper.vm.confirmDelete();

    expect(ApiBookablesService.deleteBookable).toHaveBeenCalledWith("t-1");
    expect(wrapper.vm.deleteTicket).toBe(null);
  });

  it("needs no ticket without registration in the portal", async () => {
    const { wrapper } = await mount(EventEditTickets, {
      event: event({ attendees: { needsRegistration: false } }),
    });

    expect(find(wrapper, "tickets-not-needed").exists()).toBe(true);
  });

  it("asks a new event to be saved first", async () => {
    const { wrapper } = await mount(EventEditTickets, {
      event: event({ id: null }),
    });

    expect(find(wrapper, "tickets-save-first").exists()).toBe(true);
    expect(ApiEventService.getTickets).not.toHaveBeenCalled();
  });
});
