import { describe, expect, it } from "vitest";
import Vue from "vue";
import { mountComponent } from "@tests/unit/support/mount";
import SecretField, { SECRET_MASK } from "@/components/commons/SecretField.vue";
import { STORED_SECRET } from "@/utilities/stored-secret";

function mountField(propsData = {}, attrs = {}, provide = undefined) {
  return mountComponent(SecretField, {
    propsData,
    attrs: { label: "Passwort", ...attrs },
    provide,
  });
}

const input = (wrapper) => wrapper.find("input");
const removeButton = (wrapper) => wrapper.find('[data-test="secret-remove"]');
const visibilityButton = (wrapper) =>
  wrapper.find('[data-test="secret-visibility"]');

/** The values the field has handed on so far, oldest first. */
const handedOn = (wrapper) =>
  (wrapper.emitted("input") || []).map(([value]) => value);

describe("SecretField", () => {
  it("never puts a stored secret into the page", () => {
    const wrapper = mountField({ value: "geheim-123" });

    expect(input(wrapper).element.value).toBe("");
    expect(wrapper.html()).not.toContain("geheim-123");
  });

  it("shows the same dots for every stored secret, whatever its length", () => {
    const short = mountField({ value: "a" });
    const long = mountField({ value: "x".repeat(64) });

    expect(input(short).attributes("placeholder")).toBe(SECRET_MASK);
    expect(input(long).attributes("placeholder")).toBe(SECRET_MASK);
  });

  it("offers no switch to show the secret", () => {
    const wrapper = mountField({ value: "geheim-123" });

    expect(input(wrapper).attributes("type")).toBe("password");
    expect(wrapper.html()).not.toContain("mdi-eye");
  });

  it("shows the error the page hands it, e.g. a secret a save asks for again", () => {
    const message =
      "Der SMTP-Server ist neu. Geben Sie das Passwort erneut ein.";
    const wrapper = mountField(
      { value: "geheim-123" },
      { "error-messages": [message] }
    );

    expect(wrapper.find(".v-input").classes()).toContain("error--text");
    expect(wrapper.find(".v-messages").text()).toBe(message);
  });

  it("lets the admin show a value while typing it", async () => {
    const wrapper = mountField({ value: "alt" });
    await input(wrapper).setValue("neu");

    expect(removeButton(wrapper).exists()).toBe(false);
    await visibilityButton(wrapper).trigger("click");

    expect(input(wrapper).attributes("type")).toBe("text");
    expect(input(wrapper).element.value).toBe("neu");
  });

  it("hides again and drops the eye once the typed value is emptied", async () => {
    const wrapper = mountField({ value: "alt" });
    await input(wrapper).setValue("neu");
    await visibilityButton(wrapper).trigger("click");

    await input(wrapper).setValue("");

    expect(input(wrapper).attributes("type")).toBe("password");
    expect(visibilityButton(wrapper).exists()).toBe(false);
    expect(removeButton(wrapper).exists()).toBe(true);
  });

  it("keeps the page's own placeholder while nothing is stored", async () => {
    const wrapper = mountField({ value: "" }, { placeholder: "Bearer-Token" });
    await input(wrapper).trigger("focus");

    expect(input(wrapper).attributes("placeholder")).toBe("Bearer-Token");
    expect(removeButton(wrapper).exists()).toBe(false);
  });

  it("hands on what the admin types as the new secret", async () => {
    const wrapper = mountField({ value: "alt" });

    await input(wrapper).setValue("neu");

    expect(handedOn(wrapper)).toEqual(["neu"]);
  });

  it("keeps the stored secret when the admin empties the input again", async () => {
    const wrapper = mountField({ value: "alt" });

    await input(wrapper).setValue("n");
    await input(wrapper).setValue("");

    expect(handedOn(wrapper)).toEqual(["n", "alt"]);
    expect(input(wrapper).attributes("placeholder")).toBe(SECRET_MASK);
  });

  it("removes the stored secret through the cross", async () => {
    const wrapper = mountField({ value: "alt" });

    await removeButton(wrapper).trigger("click");

    expect(handedOn(wrapper)).toEqual([""]);
    expect(input(wrapper).attributes("placeholder")).toBeUndefined();
    expect(removeButton(wrapper).exists()).toBe(false);
  });

  it("offers no cross while disabled", () => {
    const wrapper = mountField({ value: "alt", disabled: true });

    expect(removeButton(wrapper).exists()).toBe(false);
  });

  it("starts over when the page hands in another stored secret", async () => {
    const wrapper = mountField({ value: "alt" });
    await input(wrapper).setValue("getippt");

    await wrapper.setProps({ value: "anderes" });

    expect(input(wrapper).element.value).toBe("");
    expect(input(wrapper).attributes("placeholder")).toBe(SECRET_MASK);
  });

  /**
   * A page counts its saves in `secretsSaved`. What the field handed on is
   * stored from then on: the page keeps the field, so without the count a
   * secret typed before the save could still be shown after it.
   */
  describe("after the page saved", () => {
    async function savedAfterTyping(typed) {
      const secretsSaved = Vue.observable({ count: 0 });
      const wrapper = mountField(
        { value: STORED_SECRET },
        {},
        { secretsSaved }
      );
      await input(wrapper).setValue(typed);
      await visibilityButton(wrapper).trigger("click");
      await wrapper.setProps({ value: typed });

      secretsSaved.count += 1;
      await wrapper.vm.$nextTick();
      return wrapper;
    }

    it("shows the secret typed before the save no more, not even through the eye", async () => {
      const wrapper = await savedAfterTyping("neu");

      expect(input(wrapper).element.value).toBe("");
      expect(input(wrapper).attributes("type")).toBe("password");
      expect(input(wrapper).attributes("placeholder")).toBe(SECRET_MASK);
      expect(visibilityButton(wrapper).exists()).toBe(false);
      expect(wrapper.html()).not.toContain("neu");
    });

    it("hands on the marker instead of the secret typed before the save", async () => {
      const wrapper = await savedAfterTyping("neu");

      expect(handedOn(wrapper).at(-1)).toBe(STORED_SECRET);
    });

    it("keeps the saved secret when the admin types and empties the input", async () => {
      const wrapper = await savedAfterTyping("neu");

      await input(wrapper).setValue("x");
      await input(wrapper).setValue("");

      expect(handedOn(wrapper).at(-1)).toBe(STORED_SECRET);
    });

    it("stays empty when the secret was removed through the cross", async () => {
      const secretsSaved = Vue.observable({ count: 0 });
      const wrapper = mountField(
        { value: STORED_SECRET },
        {},
        { secretsSaved }
      );
      await removeButton(wrapper).trigger("click");
      await wrapper.setProps({ value: "" });

      secretsSaved.count += 1;
      await wrapper.vm.$nextTick();

      expect(handedOn(wrapper)).toEqual([""]);
      expect(input(wrapper).attributes("placeholder")).toBeUndefined();
      expect(removeButton(wrapper).exists()).toBe(false);
    });
  });
});
