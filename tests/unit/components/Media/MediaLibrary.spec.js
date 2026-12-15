import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Vuex from "vuex";
import MediaLibrary from "@/components/Media/MediaLibrary.vue";
import ApiMediaService from "@/services/api/ApiMediaService";
import { mountComponent } from "@tests/unit/support/mount";
import { flushPromises } from "@tests/unit/support/api";
import { activeDialog, dialogButton } from "@tests/unit/support/dialog";
import { filterCard, openFilterCard } from "@tests/unit/support/search";
import {
  chooseVisibility,
  openVisibility,
  pickVisibility,
  visibilityMenu,
  visibilityTrigger,
} from "@tests/unit/support/visibility";
import {
  PHONE_WIDTH,
  resetViewportWidth,
  setViewportWidth,
} from "@tests/unit/support/viewport";

vi.mock("@/services/api/ApiMediaService", () => ({
  MEDIA_SCOPE: { TENANT: "tenant", INSTANCE: "instance" },
  default: {
    getMediaList: vi.fn(),
    uploadMedia: vi.fn(),
    getMediaUsage: vi.fn(),
    deleteMedia: vi.fn(),
  },
}));

vi.mock("@/services/api/ApiBookablesService", () => ({
  default: { getBookable: vi.fn() },
}));

// `FormatService` reads the lodash global that `main.js` installs.
vi.mock("@/services/FormatService", () => ({
  default: { bytes: (value) => `${value} B`, date: (value) => String(value) },
}));

vi.mock("@/services/permissions/MediaPermissionService", () => ({
  default: {
    allowCreate: vi.fn(() => true),
    allowUpdate: vi.fn(() => true),
    allowDelete: vi.fn(() => true),
    isInstanceOwner: vi.fn(() => false),
  },
}));

function store() {
  return new Vuex.Store({
    modules: {
      tenants: {
        namespaced: true,
        state: { current: "t1" },
        getters: { currentTenantId: (state) => state.current },
        mutations: {
          SWITCH: (state, id) => {
            state.current = id;
          },
        },
      },
      toasts: { namespaced: true, actions: { add: vi.fn() } },
    },
  });
}

function medium(id, overrides = {}) {
  return {
    id,
    title: "",
    originalFileName: `${id}.jpg`,
    kind: "image",
    mimeType: "image/jpeg",
    size: 1000,
    createdAt: "2026-01-02T10:00:00.000Z",
    visibility: "public",
    tags: [],
    variants: [],
    ...overrides,
  };
}

const ITEMS = [
  medium("hafen", { title: "Hafen bei Nacht" }),
  medium("saal", { visibility: "intern", tags: ["Räume"] }),
];

async function settle(wrapper) {
  await flushPromises();
  await wrapper.vm.$nextTick();
  await wrapper.vm.$nextTick();
}

async function mountLibrary({ scope = "tenant" } = {}) {
  const wrapper = mountComponent(MediaLibrary, {
    store: store(),
    propsData: { scope },
    stubs: { MediaImage: true },
  });
  await settle(wrapper);
  return wrapper;
}

function tiles(wrapper) {
  return wrapper.findAll("[data-test='media-tile']").wrappers;
}

function lastListQuery() {
  const calls = ApiMediaService.getMediaList.mock.calls;
  return calls[calls.length - 1][1];
}

function buttonIn(element, label) {
  return Array.from(element.querySelectorAll("button")).find(
    (el) => el.textContent.trim() === label
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  ApiMediaService.getMediaList.mockResolvedValue({
    data: { items: ITEMS, total: ITEMS.length },
  });
  ApiMediaService.getMediaUsage.mockResolvedValue({ data: [] });
});

describe("MediaLibrary on a phone", () => {
  beforeEach(() => setViewportWidth(PHONE_WIDTH));
  afterEach(() => resetViewportWidth());

  it("shows the media as a grid with name and size instead of the dropzone", async () => {
    const wrapper = await mountLibrary();

    expect(tiles(wrapper)).toHaveLength(2);
    expect(tiles(wrapper)[0].text()).toContain("Hafen bei Nacht");
    expect(tiles(wrapper)[0].text()).toContain("1000 B");
    expect(tiles(wrapper)[1].text()).toContain("saal.jpg");
    expect(wrapper.find(".media-library__dropzone").exists()).toBe(false);
  });

  it("opens a medium large and edits it on the full screen", async () => {
    const wrapper = await mountLibrary();

    await tiles(wrapper)[0].trigger("click");
    await settle(wrapper);
    expect(activeDialog().textContent).toContain("Hafen bei Nacht");
    expect(activeDialog().textContent).not.toContain("Metadaten");

    buttonIn(activeDialog(), "Bearbeiten").click();
    await settle(wrapper);

    expect(activeDialog().classList).toContain("v-dialog--fullscreen");
    expect(activeDialog().textContent).toContain("Metadaten");
  });

  it("filters by type, visibility and tag behind the funnel", async () => {
    const wrapper = await mountLibrary();

    await openFilterCard(wrapper);
    buttonIn(filterCard(), "Bilder").click();
    await settle(wrapper);
    expect(lastListQuery()).toMatchObject({ kind: "image", page: 1 });

    buttonIn(filterCard(), "intern").click();
    await settle(wrapper);
    expect(lastListQuery()).toMatchObject({ visibility: "intern" });

    buttonIn(filterCard(), "Räume").click();
    await settle(wrapper);
    expect(lastListQuery()).toMatchObject({ tag: "Räume" });

    buttonIn(filterCard(), "Alle").click();
    await settle(wrapper);
    expect(lastListQuery().kind).toBeUndefined();
  });

  it("uploads what the sheet picks, with the visibility chosen there", async () => {
    ApiMediaService.uploadMedia.mockResolvedValue({ data: medium("neu") });
    const wrapper = await mountLibrary();
    const file = new File(["x"], "foto.jpg");

    await wrapper.find("[data-test='media-upload']").trigger("click");
    await settle(wrapper);
    await pickVisibility(
      document.querySelector(".media-upload-sheet"),
      "intern"
    );
    const gallery = wrapper.find("input[accept='image/*'][multiple]");
    Object.defineProperty(gallery.element, "files", { value: [file] });
    await gallery.trigger("change");
    await settle(wrapper);

    expect(ApiMediaService.uploadMedia).toHaveBeenCalledWith(
      "tenant",
      { file, visibility: "intern" },
      expect.any(Function)
    );
  });

  it("closes the large view once its medium is deleted", async () => {
    ApiMediaService.deleteMedia.mockResolvedValue({});
    const wrapper = await mountLibrary();

    await tiles(wrapper)[0].trigger("click");
    await settle(wrapper);
    buttonIn(activeDialog(), "Löschen").click();
    await settle(wrapper);
    dialogButton("Endgültig löschen").click();
    await settle(wrapper);

    expect(ApiMediaService.deleteMedia).toHaveBeenCalledWith("tenant", "hafen");
    expect(activeDialog()).toBeNull();
  });
});

describe("MediaLibrary on a wide screen", () => {
  it("keeps the dropzone, the list and the panel beside it", async () => {
    const wrapper = await mountLibrary();

    expect(wrapper.find(".media-library__dropzone").exists()).toBe(true);
    expect(wrapper.find(".media-library__detail").exists()).toBe(true);
    expect(tiles(wrapper)).toHaveLength(0);
  });
});

describe("MediaLibrary visibility of an upload", () => {
  beforeEach(() => {
    ApiMediaService.uploadMedia.mockResolvedValue({ data: medium("neu") });
  });

  function dropzone(wrapper) {
    return wrapper.find(".media-library__dropzone").element;
  }

  async function drop(wrapper, ...names) {
    const files = names.map((name) => new File(["x"], name));
    await wrapper
      .find(".media-library__dropzone")
      .trigger("drop", { dataTransfer: { files } });
    await settle(wrapper);
  }

  function uploadedAs() {
    return ApiMediaService.uploadMedia.mock.calls.map(([, upload]) => [
      upload.file.name,
      upload.visibility,
    ]);
  }

  it("shows a gear alone and uploads publicly", async () => {
    const wrapper = await mountLibrary();

    const trigger = visibilityTrigger(dropzone(wrapper));
    expect(trigger.querySelector(".mdi-cog-outline")).not.toBeNull();
    expect(dropzone(wrapper).textContent).not.toContain("Sichtbarkeit");
    expect(dropzone(wrapper).textContent).not.toContain("öffentlich");
    expect(visibilityMenu()).toBeNull();

    await drop(wrapper, "plakat.jpg");
    expect(uploadedAs()).toEqual([["plakat.jpg", "public"]]);
  });

  it("opens the choice, not the file chooser", async () => {
    const wrapper = await mountLibrary();
    const chooser = vi.spyOn(
      wrapper.find(".media-library__dropzone input[type='file']").element,
      "click"
    );

    const menu = await openVisibility(dropzone(wrapper));

    expect(menu.textContent).toContain("öffentlich");
    expect(menu.textContent).toContain("intern");
    expect(chooser).not.toHaveBeenCalled();

    await chooseVisibility("intern");
    expect(chooser).not.toHaveBeenCalled();
  });

  const tooltip = () =>
    document.querySelector(".v-tooltip__content.menuable__content__active");

  it("names the visibility and its value to screen readers", async () => {
    const wrapper = await mountLibrary();
    const label = () =>
      visibilityTrigger(dropzone(wrapper)).getAttribute("aria-label");

    expect(label()).toBe("Sichtbarkeit: öffentlich");
    await pickVisibility(dropzone(wrapper), "intern");
    expect(label()).toBe("Sichtbarkeit: intern");
  });

  it("names the visibility and its value in the tooltip", async () => {
    const wrapper = await mountLibrary();

    visibilityTrigger(dropzone(wrapper)).dispatchEvent(
      new MouseEvent("mouseenter")
    );

    await vi.waitFor(() =>
      expect(tooltip()?.textContent).toContain("Sichtbarkeit: öffentlich")
    );
  });

  it.each([
    ["the focus leaves", (trigger) => trigger.blur()],
    [
      "Escape is pressed",
      (trigger) =>
        trigger.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", keyCode: 27 })
        ),
    ],
  ])("shows the tooltip on focus until %s", async (_, dismiss) => {
    const wrapper = await mountLibrary();
    const trigger = visibilityTrigger(dropzone(wrapper));

    trigger.focus();
    await vi.waitFor(() =>
      expect(tooltip()?.textContent).toContain("Sichtbarkeit: öffentlich")
    );

    dismiss(trigger);
    await vi.waitFor(() => expect(tooltip()).toBeNull());
  });

  it("moves the focus to the value in force and back to the gear", async () => {
    const wrapper = await mountLibrary();

    const menu = await openVisibility(dropzone(wrapper));
    const checked = menu.querySelector("[aria-checked='true']");
    expect(checked.textContent).toContain("öffentlich");
    await vi.waitFor(() => expect(document.activeElement).toBe(checked));

    await chooseVisibility("intern");
    expect(document.activeElement).toBe(visibilityTrigger(dropzone(wrapper)));
    expect(tooltip()).toBeNull();
  });

  it.each([
    ["Tab from the last value", "intern", false],
    ["Shift+Tab from the first value", "öffentlich", true],
  ])("closes the choice on %s", async (_, label, shiftKey) => {
    const wrapper = await mountLibrary();
    const menu = await openVisibility(dropzone(wrapper));
    const option = Array.from(menu.querySelectorAll("button")).find((el) =>
      el.textContent.trim().startsWith(label)
    );
    option.focus();

    option.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Tab",
        keyCode: 9,
        shiftKey,
        bubbles: true,
      })
    );

    // The browser then moves on from the trigger, not from the end of the page.
    expect(document.activeElement).toBe(visibilityTrigger(dropzone(wrapper)));
    await vi.waitFor(() => expect(visibilityMenu()).toBeNull());
  });

  it("stays open on Tab from one value to the other", async () => {
    const wrapper = await mountLibrary();
    const menu = await openVisibility(dropzone(wrapper));
    const [first] = menu.querySelectorAll("button");
    first.focus();

    first.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Tab", keyCode: 9, bubbles: true })
    );
    await settle(wrapper);

    expect(visibilityMenu()).not.toBeNull();
    expect(document.activeElement).toBe(first);
  });

  it("shows a lock with „intern“ in place of the gear, and opens from it", async () => {
    const wrapper = await mountLibrary();

    await pickVisibility(dropzone(wrapper), "intern");

    const trigger = visibilityTrigger(dropzone(wrapper));
    expect(trigger.querySelector(".mdi-lock-outline")).not.toBeNull();
    expect(trigger.querySelector(".mdi-cog-outline")).toBeNull();
    expect(trigger.textContent.trim()).toBe("intern");

    await pickVisibility(dropzone(wrapper), "öffentlich");
    const gear = visibilityTrigger(dropzone(wrapper));
    expect(gear.querySelector(".mdi-cog-outline")).not.toBeNull();
    expect(gear.textContent.trim()).toBe("");
  });

  it("keeps „intern“ for every upload until the library is left", async () => {
    const wrapper = await mountLibrary();

    await pickVisibility(dropzone(wrapper), "intern");
    await drop(wrapper, "a.pdf", "b.pdf");
    await drop(wrapper, "c.pdf");
    wrapper.destroy();
    await drop(await mountLibrary(), "d.pdf");

    expect(uploadedAs()).toEqual([
      ["a.pdf", "intern"],
      ["b.pdf", "intern"],
      ["c.pdf", "intern"],
      ["d.pdf", "public"],
    ]);
  });

  it("goes back to „öffentlich“ when the tenant changes", async () => {
    const wrapper = await mountLibrary();
    await pickVisibility(dropzone(wrapper), "intern");

    wrapper.vm.$store.commit("tenants/SWITCH", "t2");
    await settle(wrapper);
    await drop(wrapper, "a.pdf");

    expect(uploadedAs()).toEqual([["a.pdf", "public"]]);
  });

  it.each([
    ["tenant", "Nur für Mitglieder des Mandanten"],
    ["instance", "Nur für Angemeldete"],
  ])("explains both values in the library of the %s", async (scope, intern) => {
    const wrapper = await mountLibrary({ scope });

    const menu = await openVisibility(dropzone(wrapper));

    expect(menu.textContent).toContain(
      "Ohne Anmeldung abrufbar, etwa in Storefront und Mails."
    );
    expect(menu.textContent).toContain(
      `${intern}, nicht wählbar für öffentliche Angebote.`
    );
  });
});

describe("MediaLibrary with fonts", () => {
  it("filters by fonts in the facets and behind the funnel", async () => {
    setViewportWidth(1280);
    const wide = await mountLibrary();

    const facet = wide
      .findAll(".media-facets__item")
      .wrappers.find((item) => item.text() === "Schriften");
    await facet.trigger("click");
    await settle(wide);
    expect(lastListQuery()).toMatchObject({ kind: "font", page: 1 });

    setViewportWidth(PHONE_WIDTH);
    const phone = await mountLibrary();
    await openFilterCard(phone);
    buttonIn(filterCard(), "Schriften").click();
    await settle(phone);
    expect(lastListQuery()).toMatchObject({ kind: "font" });
  });

  it("says which TTF of an upload is to come as woff2", async () => {
    setViewportWidth(1280);
    ApiMediaService.uploadMedia.mockRejectedValue({
      response: { status: 400, data: { code: "unsupported_file_type" } },
    });
    const wrapper = await mountLibrary();

    const input = wrapper.find(".media-library__dropzone input[type='file']");
    Object.defineProperty(input.element, "files", {
      value: [new File(["x"], "Hausschrift.ttf")],
    });
    await input.trigger("change");
    await settle(wrapper);

    expect(wrapper.text()).toContain(
      "ist eine TTF-Datei. Schriften bitte als woff2 hochladen."
    );
  });
});
