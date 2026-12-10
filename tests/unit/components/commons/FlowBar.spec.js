import { describe, expect, it } from "vitest";
import { mountComponent } from "@tests/unit/support/mount";
import FlowBar from "@/components/commons/FlowBar.vue";

const mountBar = (propsData = {}) =>
  mountComponent(FlowBar, {
    propsData: {
      typeLabel: "Veranstaltung",
      newLabel: "Neue Veranstaltung",
      name: "Konzert",
      id: "e-1",
      ...propsData,
    },
  });

describe("FlowBar: the ID to copy", () => {
  it("is a button, so the keyboard reaches it", () => {
    const id = mountBar().find("[data-test='flow-bar-id']");

    expect(id.element.tagName).toBe("BUTTON");
    expect(id.attributes("type")).toBe("button");
  });

  it("reports a click as `copy-id`", async () => {
    const wrapper = mountBar();

    await wrapper.find("[data-test='flow-bar-id']").trigger("click");

    expect(wrapper.emitted("copy-id")).toHaveLength(1);
  });

  it("is missing without an ID", () => {
    expect(
      mountBar({ id: null }).find("[data-test='flow-bar-id']").exists()
    ).toBe(false);
  });
});
