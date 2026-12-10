import { beforeEach, describe, expect, it, vi } from "vitest";
import Vuex from "vuex";
import { mountComponent } from "@tests/unit/support/mount";
import { flushPromises } from "@tests/unit/support/api";

vi.mock("@/services/api/ApiEventService", () => ({
  default: { getFlags: vi.fn() },
}));

import ApiEventService from "@/services/api/ApiEventService";
import eventsModule from "@/store/modules/events";
import EventEditBasics from "@/components/Events/Edit/EventEditBasics.vue";

async function mount({ simple = false } = {}) {
  const store = new Vuex.Store({
    modules: {
      events: { ...eventsModule, state: eventsModule.state },
    },
  });
  const wrapper = mountComponent(EventEditBasics, {
    store,
    provide: simple ? { eventEditSimple: () => true } : {},
    stubs: { Tiptap: true, MediaReferenceList: true },
  });
  await flushPromises();
  return { wrapper, store };
}

const flagsField = (wrapper) =>
  wrapper
    .findAllComponents({ name: "ChipCombobox" })
    .wrappers.find((field) => field.attributes("data-test") === "event-flags");

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("EventEditBasics - Merkmale", () => {
  it.each([
    ["the full editor", false],
    ["the simple page", true],
  ])(
    "suggests the Merkmale of the tenant's events on %s",
    async (_, simple) => {
      ApiEventService.getFlags.mockResolvedValue({ data: ["A", "B"] });

      const { wrapper } = await mount({ simple });

      expect(flagsField(wrapper).props("items")).toEqual(["A", "B"]);
    }
  );

  it("takes a Merkmal typed when the Merkmale cannot be loaded", async () => {
    const failure = new Error("offline");
    ApiEventService.getFlags.mockRejectedValue(failure);

    const { wrapper, store } = await mount();
    const field = flagsField(wrapper);
    expect(field.props("items")).toEqual([]);
    expect(console.error).toHaveBeenCalledWith(failure);

    const input = field.find("input");
    await input.setValue("Barrierefrei");
    await input.trigger("keydown", { key: "Enter", keyCode: 13 });

    expect(store.state.events.form.information.flags).toEqual(["Barrierefrei"]);
  });
});
