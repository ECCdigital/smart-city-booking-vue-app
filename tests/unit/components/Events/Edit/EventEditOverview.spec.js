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
