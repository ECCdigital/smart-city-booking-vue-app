import { describe, expect, it, vi } from "vitest";
import Vuex from "vuex";
import { mountComponent } from "@tests/unit/support/mount";
import { flushPromises, forbiddenError } from "@tests/unit/support/api";

const { userState } = vi.hoisted(() => ({
  userState: {
    data: { user: { id: "u1" }, permissions: { instanceOwner: true } },
  },
}));

vi.mock("@/store/modules/user", () => ({ default: { state: userState } }));
vi.mock("@/store", () => ({
  default: { getters: { "tenants/currentTenantId": "tenant-1" } },
}));
vi.mock("@/services/api/ApiBookablesService", () => ({
  default: {
    getBookables: vi.fn(),
    publicBookableCountCheck: vi.fn(),
  },
}));
vi.mock("@/services/api/ApiTagsService", () => ({
  default: { getTags: vi.fn() },
}));
vi.mock("@/layouts/Admin.vue", () => ({
  default: {
    name: "AdminLayout",
    render(h) {
      return h("div", this.$slots.default);
    },
  },
}));
vi.mock("@/components/commons/Search.vue", () => ({
  default: {
    name: "Search",
    props: [
      "items",
      "value",
      "keys",
      "sortOptions",
      "defaultSortBy",
      "defaultSortDir",
    ],
    render(h) {
      return h("div", { class: "search-stub" });
    },
  },
}));
vi.mock("@/components/Bookable/BookableCard.vue", () => ({
  default: {
    name: "BookableCard",
    props: ["item", "editRoute", "fromRoute"],
    render(h) {
      return h("div", { class: "bookable-card-stub" });
    },
  },
}));

import Rooms from "@/views/Bookables/Rooms/Rooms.vue";
import ApiBookablesService from "@/services/api/ApiBookablesService";
import ApiTagsService from "@/services/api/ApiTagsService";

const FORBIDDEN_NOTICE = "Sie haben keinen Zugriff auf Buchungsobjekte.";

async function mountRooms() {
  const store = new Vuex.Store({
    modules: {
      tenants: {
        namespaced: true,
        getters: { currentTenantId: () => "tenant-1" },
      },
      loading: {
        namespaced: true,
        getters: { isLoading: () => false },
        actions: { start: vi.fn(), stop: vi.fn() },
      },
      toasts: { namespaced: true, actions: { add: vi.fn() } },
    },
  });
  const wrapper = mountComponent(Rooms, {
    store,
    mocks: { $router: { currentRoute: { name: "rooms" } } },
  });
  await flushPromises();
  await wrapper.vm.$nextTick();
  return wrapper;
}

/**
 * Stands for the four bookable list screens (rooms, resources, locations,
 * tickets), which share this fetch-and-swallow shape. A 403 used to land in
 * `console.log` and leave an empty grid behind, which says "there are no
 * rooms" where the truth is "you may not see them".
 */
describe("Rooms", () => {
  it("names the denial instead of showing an empty grid", async () => {
    ApiBookablesService.getBookables.mockRejectedValue(forbiddenError());
    ApiBookablesService.publicBookableCountCheck.mockResolvedValue(true);
    ApiTagsService.getTags.mockResolvedValue({ data: [] });

    const wrapper = await mountRooms();
    expect(wrapper.text()).toContain(FORBIDDEN_NOTICE);
  });

  it("says nothing when the list is empty but permitted", async () => {
    ApiBookablesService.getBookables.mockResolvedValue({ data: [] });
    ApiBookablesService.publicBookableCountCheck.mockResolvedValue(true);
    ApiTagsService.getTags.mockResolvedValue({ data: [] });

    const wrapper = await mountRooms();
    expect(wrapper.text()).not.toContain(FORBIDDEN_NOTICE);
  });

  it("clears the notice once a later fetch succeeds", async () => {
    ApiBookablesService.getBookables.mockRejectedValue(forbiddenError());
    ApiBookablesService.publicBookableCountCheck.mockResolvedValue(true);
    ApiTagsService.getTags.mockResolvedValue({ data: [] });

    const wrapper = await mountRooms();
    expect(wrapper.text()).toContain(FORBIDDEN_NOTICE);

    ApiBookablesService.getBookables.mockResolvedValue({
      data: [{ id: "r1", type: "room", title: "Room" }],
    });
    wrapper.vm.fetchRooms();
    await flushPromises();
    await wrapper.vm.$nextTick();

    expect(wrapper.text()).not.toContain(FORBIDDEN_NOTICE);
  });
});

/**
 * The list opens as an embedding without `ids` orders it
 * (ECCdigital/tickets#1430): Priorität preselected, highest first, and the
 * items handed to the search newest first, so a tie keeps that order.
 */
describe("Rooms - sorted by priority", () => {
  const search = (wrapper) => wrapper.findComponent({ name: "Search" });

  async function mountWith(rooms) {
    ApiBookablesService.getBookables.mockResolvedValue({ data: rooms });
    ApiBookablesService.publicBookableCountCheck.mockResolvedValue(true);
    ApiTagsService.getTags.mockResolvedValue({ data: [] });
    return mountRooms();
  }

  it("preselects Priorität ascending, highest first, beside the other fields", async () => {
    const wrapper = await mountWith([]);

    expect(search(wrapper).props("defaultSortBy")).toBe("sortPriority");
    expect(search(wrapper).props("defaultSortDir")).toBe("asc");
    expect(
      search(wrapper)
        .props("sortOptions")
        .map((o) => o.text)
    ).toEqual([
      "Priorität",
      "Titel",
      "Erstellt",
      "Auf Webseiten",
      "Im Katalog",
      "Buchbar",
    ]);
    // Only Priorität reads its direction the other way round.
    expect(
      search(wrapper)
        .props("sortOptions")
        .filter((o) => o.reverse)
        .map((o) => o.text)
    ).toEqual(["Priorität"]);
  });

  it("hands the rooms to the search newest first", async () => {
    const wrapper = await mountWith([
      { id: "old", type: "room", timeCreated: 1000 },
      { id: "new", type: "room", timeCreated: 3000 },
      { id: "event", type: "event-location", timeCreated: 4000 },
      { id: "mid", type: "room", timeCreated: 2000 },
    ]);

    expect(
      search(wrapper)
        .props("items")
        .map((room) => room.id)
    ).toEqual(["new", "mid", "old"]);
  });

  // An array built in the template is a new one on every render and set off
  // the search's deep watcher each time - an endless loop in the prototype.
  it("keeps keys and sort options the same arrays across renders", async () => {
    const wrapper = await mountWith([]);
    const keys = search(wrapper).props("keys");
    const sortOptions = search(wrapper).props("sortOptions");

    wrapper.vm.api.tags = ["Neu"];
    await wrapper.vm.$nextTick();

    expect(search(wrapper).props("keys")).toBe(keys);
    expect(search(wrapper).props("sortOptions")).toBe(sortOptions);
  });
});
