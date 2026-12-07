import { describe, expect, it } from "vitest";
import { lastPatch, mountEditing } from "@tests/unit/support/bookableEditing";
import Bookable from "@/entities/bookable";
import BookableEditSortPriority from "@/components/Bookable/Edit/BookableEditSortPriority.vue";

/**
 * The Sortierpriorität, a card of the tab „Sonstiges“ and a row of the
 * guided flow's „Weitere Einstellungen“ (ECCdigital/tickets#1521). Whether it
 * shows is the frame's, by the expert option `sortPriority`
 * (BookableEditTab.spec.js).
 */
const mountField = (overrides = {}) =>
  mountEditing(BookableEditSortPriority, {
    bookable: new Bookable({
      tenantId: "t1",
      title: "Saal",
      ...overrides,
    }).toPlain(),
  });

const find = (wrapper, test) => wrapper.find(`[data-test='${test}']`);

describe("BookableEditSortPriority (Sortierpriorität)", () => {
  // „End“ and „Home“ put a slider at its ends, „Page Up“ moves it by 10:
  // jsdom lays out no track for the mouse, the keyboard works.
  const KEY_PAGE_UP = 33;
  const slide = async (wrapper, keyCode, times = 1) => {
    for (let i = 0; i < times; i++) {
      await find(wrapper, "sort-priority")
        .find(".v-slider__thumb-container")
        .trigger("keydown", { keyCode });
    }
    await wrapper.vm.$nextTick();
  };
  const numberInput = (wrapper) =>
    find(wrapper, "sort-priority-input").find("input");

  it("runs the slider from „unten“ to „oben“ and the number from 0 to 100", () => {
    const { wrapper } = mountField({ sortPriority: 70 });

    const field = find(wrapper, "sort-priority");
    expect(field.text()).toContain("unten");
    expect(field.text()).toContain("oben");
    expect(numberInput(wrapper).element.value).toBe("70");
    expect(numberInput(wrapper).attributes()).toMatchObject({
      min: "0",
      max: "100",
    });
  });

  it("explains the values beneath the field", () => {
    const { wrapper } = mountField({ sortPriority: 70 });

    expect(find(wrapper, "sort-priority").text()).toContain(
      "0 bis 100, höher steht weiter vorn: in den Listen hier und in " +
        "Einbettungen ohne feste Reihenfolge. Standard ist 50. Bei gleichem " +
        "Wert steht das neueste zuerst."
    );
  });

  it("hands on only the Sortierpriorität when the slider moves", async () => {
    const { wrapper, patches, bookable, stored } = mountField({
      sortPriority: 50,
    });

    await slide(wrapper, KEY_PAGE_UP, 3);

    expect(patches.length).toBeGreaterThan(0);
    for (const patch of patches) {
      expect(Object.keys(patch)).toEqual(["sortPriority"]);
    }
    expect(lastPatch(patches)).toEqual({ sortPriority: 80 });
    expect(numberInput(wrapper).element.value).toBe("80");
    expect(bookable).toEqual(stored);
  });

  it("hands on a typed number", async () => {
    const { wrapper, patches } = mountField({ sortPriority: 50 });

    await numberInput(wrapper).setValue("75");

    expect(lastPatch(patches)).toEqual({ sortPriority: 75 });
  });

  it("keeps a typed number within 0 to 100", async () => {
    const { wrapper, patches } = mountField({ sortPriority: 50 });

    await numberInput(wrapper).setValue("150");
    expect(lastPatch(patches)).toEqual({ sortPriority: 100 });

    await numberInput(wrapper).setValue("-5");
    expect(lastPatch(patches)).toEqual({ sortPriority: 0 });
  });

  it("hands on nothing while the number is emptied", async () => {
    const { wrapper, patches } = mountField({ sortPriority: 70 });

    await numberInput(wrapper).setValue("");

    expect(patches).toEqual([]);
  });

  it("goes back to 50 with „Standard“", async () => {
    const { wrapper, patches } = mountField({ sortPriority: 80 });

    const reset = find(wrapper, "sort-priority-default");
    expect(reset.text()).toBe("Standard");
    await reset.trigger("click");

    expect(patches).toEqual([{ sortPriority: 50 }]);
    expect(numberInput(wrapper).element.value).toBe("50");
  });

  it("shows no message of its own and no place in the list", async () => {
    const { wrapper } = mountField({ sortPriority: 50 });

    await numberInput(wrapper).setValue("150");

    const field = find(wrapper, "sort-priority");
    expect(field.find(".v-messages__message").exists()).toBe(false);
    expect(field.text()).not.toContain("Platz");
  });

  it("names the slider for a screen reader as the number field", () => {
    const { wrapper } = mountField({ sortPriority: 70 });

    const slider = find(wrapper, "sort-priority").find("[role='slider']");
    expect(slider.attributes("aria-label")).toBe("Sortierpriorität");
  });

  it("shows the kept value again when the number leaves the field outside 0 to 100", async () => {
    const { wrapper, patches } = mountField({ sortPriority: 100 });

    await numberInput(wrapper).setValue("150");
    await numberInput(wrapper).trigger("blur");

    expect(patches).toEqual([]);
    expect(numberInput(wrapper).element.value).toBe("100");
  });
});
