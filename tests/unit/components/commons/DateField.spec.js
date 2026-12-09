import { describe, expect, it } from "vitest";
import { mountComponent } from "@tests/unit/support/mount";
import DateField from "@/components/commons/DateField.vue";

const mountField = () =>
  mountComponent(DateField, { propsData: { value: "2026-11-21" } });

describe("DateField: a typed text", () => {
  it("reports a text that names no day, keeping the day it had", async () => {
    const wrapper = mountField();

    await wrapper.find("input").setValue("21.11.20");

    expect(wrapper.emitted("invalid")).toBeTruthy();
    expect(wrapper.emitted("input")).toBeUndefined();
  });

  it("takes a typed day as its value", async () => {
    const wrapper = mountField();

    await wrapper.find("input").setValue("22.11.2026");

    expect(wrapper.emitted("input")).toEqual([["2026-11-22"]]);
    expect(wrapper.emitted("invalid")).toBeUndefined();
  });

  it("takes an emptied field as no date", async () => {
    const wrapper = mountField();

    await wrapper.find("input").setValue("");

    expect(wrapper.emitted("input")).toEqual([[null]]);
    expect(wrapper.emitted("invalid")).toBeUndefined();
  });
});
