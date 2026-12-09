import { describe, expect, it } from "vitest";
import Vuex from "vuex";
import { mountComponent } from "@tests/unit/support/mount";
import eventsModule from "@/store/modules/events";
import EventEditOverview from "@/components/Events/Edit/EventEditOverview.vue";
import { EVENT_EDIT_TABS } from "@/components/Events/Edit/eventEditTabs";

async function mountOverview(issues) {
  const store = new Vuex.Store({
    modules: { events: { ...eventsModule, state: eventsModule.state } },
  });
  await store.dispatch("events/restoreFromApi", {
    id: "e-1",
    information: { name: "Konzert" },
    eventLocation: { name: "Stadthalle" },
    eventOrganizer: { name: "Stadt Guben" },
    attendees: { needsRegistration: false },
  });
  return mountComponent(EventEditOverview, {
    store,
    propsData: { issues, tabs: EVENT_EDIT_TABS },
  });
}

const placeBlock = (wrapper) =>
  wrapper
    .findAll(".event-overview__block")
    .wrappers.find((block) => block.text().includes("Name des Ortes"));

describe("EventEditOverview: the place", () => {
  it("marks a location that may not be saved, though the place has a name", async () => {
    const wrapper = await mountOverview([
      { field: "location", tab: "place", key: "location" },
    ]);

    expect(placeBlock(wrapper).text()).toContain("Fehlt, ist aber Pflicht");
  });

  it("leads from that mark to the location", async () => {
    const wrapper = await mountOverview([
      { field: "location", tab: "place", key: "location" },
    ]);

    await placeBlock(wrapper)
      .find("[data-test='overview-location']")
      .trigger("click");

    expect(wrapper.emitted("go")).toEqual([
      [{ tab: "place", field: "location" }],
    ]);
  });

  it("marks nothing for a place with a name and a location to save", async () => {
    const wrapper = await mountOverview([]);

    expect(placeBlock(wrapper).text()).not.toContain("Fehlt, ist aber Pflicht");
  });
});

const peopleBlock = (wrapper) =>
  wrapper
    .findAll(".event-overview__block")
    .wrappers.find((block) => block.text().includes("Veranstalter"));

async function withContactPerson(wrapper, contact) {
  for (const [field, value] of Object.entries({
    addContactPerson: true,
    ...contact,
  })) {
    await wrapper.vm.$store.dispatch("events/updateForm", {
      parent: "eventOrganizer",
      field,
      value,
    });
  }
}

describe("EventEditOverview: the contact person", () => {
  it("marks a contact person with a field missing and leads to it", async () => {
    const wrapper = await mountOverview([
      {
        field: "contactPersonPhoneNumber",
        tab: "people",
        key: "contactPersonPhoneNumber",
      },
    ]);
    await withContactPerson(wrapper, { contactPersonName: "Erika Muster" });

    expect(peopleBlock(wrapper).text()).toContain("Kontaktperson");
    expect(peopleBlock(wrapper).text()).toContain("Fehlt, ist aber Pflicht");
    await peopleBlock(wrapper)
      .find("[data-test='overview-contactPersonPhoneNumber']")
      .trigger("click");
    expect(wrapper.emitted("go")).toEqual([
      [{ tab: "people", field: "contactPersonPhoneNumber" }],
    ]);
  });

  it("marks nothing for a complete contact person", async () => {
    const wrapper = await mountOverview([]);
    await withContactPerson(wrapper, { contactPersonName: "Erika Muster" });

    expect(peopleBlock(wrapper).text()).toContain("Erika Muster");
    expect(peopleBlock(wrapper).text()).not.toContain(
      "Fehlt, ist aber Pflicht"
    );
  });
});

describe("EventEditOverview: the program", () => {
  it("marks a program time that names no time of day and leads to it", async () => {
    const wrapper = await mountOverview([
      { field: "schedules", tab: "program", key: "schedules" },
    ]);

    const row = wrapper.find("[data-test='overview-schedules']");
    expect(row.text()).toContain("Fehlt, ist aber Pflicht");
    await row.trigger("click");
    expect(wrapper.emitted("go")).toEqual([
      [{ tab: "program", field: "schedules" }],
    ]);
  });
});
