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

    expect(placeBlock(wrapper).text()).toContain("Fehlt oder ist ungültig");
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

    expect(placeBlock(wrapper).text()).not.toContain("Fehlt oder ist ungültig");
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
  it("marks a contact person with an invalid e-mail and leads to it", async () => {
    const wrapper = await mountOverview([
      {
        field: "contactPersonEmailAddress",
        tab: "people",
        key: "contactPersonEmailAddress",
      },
    ]);
    await withContactPerson(wrapper, {
      contactPersonName: "Erika Muster",
      contactPersonEmailAddress: "erika@",
    });

    expect(peopleBlock(wrapper).text()).toContain("Kontaktperson");
    expect(peopleBlock(wrapper).text()).toContain("Fehlt oder ist ungültig");
    await peopleBlock(wrapper)
      .find("[data-test='overview-contactPersonEmailAddress']")
      .trigger("click");
    expect(wrapper.emitted("go")).toEqual([
      [{ tab: "people", field: "contactPersonEmailAddress" }],
    ]);
  });

  it("marks nothing for a complete contact person", async () => {
    const wrapper = await mountOverview([]);
    await withContactPerson(wrapper, { contactPersonName: "Erika Muster" });

    expect(peopleBlock(wrapper).text()).toContain("Erika Muster");
    expect(peopleBlock(wrapper).text()).not.toContain(
      "Fehlt oder ist ungültig"
    );
  });
});

describe("EventEditOverview: the speakers", () => {
  const withSpeakers = (wrapper, speakers) =>
    wrapper.vm.$store.dispatch("events/updateForm", {
      parent: "eventOrganizer",
      field: "speakers",
      value: speakers,
    });

  it("marks a speaker without a name and leads to the field", async () => {
    const wrapper = await mountOverview([
      { field: "speaker-1-name", tab: "people", key: "speakerName" },
    ]);
    await withSpeakers(wrapper, [{ name: "Max Muster" }, { name: "" }]);

    const row = peopleBlock(wrapper).find(
      "[data-test='overview-speaker-1-name']"
    );
    expect(row.text()).toContain("Referent:innen");
    expect(row.text()).toContain("Fehlt oder ist ungültig");
    await row.trigger("click");
    expect(wrapper.emitted("go")).toEqual([
      [{ tab: "people", field: "speaker-1-name" }],
    ]);
  });

  it("has no row for speakers to save", async () => {
    const wrapper = await mountOverview([]);
    await withSpeakers(wrapper, [{ name: "Max Muster" }]);

    expect(peopleBlock(wrapper).text()).not.toContain("Referent:innen");
  });
});

describe("EventEditOverview: the program", () => {
  it("marks a program time that names no time of day and leads to it", async () => {
    const wrapper = await mountOverview([
      { field: "schedules", tab: "program", key: "schedules" },
    ]);

    const row = wrapper.find("[data-test='overview-schedules']");
    expect(row.text()).toContain("Fehlt oder ist ungültig");
    await row.trigger("click");
    expect(wrapper.emitted("go")).toEqual([
      [{ tab: "program", field: "schedules" }],
    ]);
  });
});
