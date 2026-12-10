import { beforeEach, describe, expect, it, vi } from "vitest";
import Vuex from "vuex";
import { mountComponent } from "@tests/unit/support/mount";
import { flushPromises } from "@tests/unit/support/api";
import { toggleSwitch } from "@tests/unit/support/vuetify";

vi.mock("@/services/CatalogAbsenceService", () => ({
  default: { reasonOf: vi.fn().mockResolvedValue(null) },
}));

import eventsModule from "@/store/modules/events";
import EventEditPublication from "@/components/Events/Edit/EventEditPublication.vue";

const WEBSEITEN = "Auf Webseiten anzeigen";
const KATALOG = "Im Katalog anzeigen";

async function mount({ form = {}, allowPublic = true } = {}) {
  const store = new Vuex.Store({
    modules: {
      events: { ...eventsModule, state: eventsModule.state },
    },
  });
  Object.entries(form).forEach(([field, value]) =>
    store.dispatch("events/updateForm", { field, value })
  );
  const wrapper = mountComponent(EventEditPublication, {
    store,
    propsData: { allowPublic, tenantId: "t1" },
    stubs: { OfferReviewPanel: true },
  });
  await flushPromises();
  return { wrapper, store };
}

beforeEach(() => {
  vi.clearAllMocks();
});

// The event editor has both listing switches, as the bookable editor
// (ECCdigital/tickets#1418).
describe("EventEditPublication", () => {
  it("sets each listing switch on the form", async () => {
    const { wrapper, store } = await mount();

    await toggleSwitch(wrapper, KATALOG);

    expect(store.state.events.form.isListedInCatalog).toBe(true);
    expect(store.state.events.form.isPublic).toBe(false);

    await toggleSwitch(wrapper, WEBSEITEN);

    expect(store.state.events.form.isPublic).toBe(true);
  });

  it("counts the catalog alone as the wish to be published", async () => {
    const { wrapper } = await mount({ form: { isListedInCatalog: true } });

    expect(wrapper.text()).toContain(
      "Die Veranstaltung wird öffentlich angezeigt."
    );
    expect(
      wrapper.findComponent({ name: "OfferReviewPanel" }).props("isPublic")
    ).toBe(true);
  });

  it("locks both switches at the limit while the event wants no publication", async () => {
    const { wrapper } = await mount({ allowPublic: false });

    expect(
      wrapper.findComponent({ name: "OfferListingSwitches" }).props("disabled")
    ).toBe(true);
  });

  it("leaves the switches to an event that already wants publication at the limit", async () => {
    const { wrapper } = await mount({
      allowPublic: false,
      form: { isListedInCatalog: true },
    });

    expect(
      wrapper.findComponent({ name: "OfferListingSwitches" }).props("disabled")
    ).toBe(false);
  });
});
