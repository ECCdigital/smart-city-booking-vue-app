import { describe, expect, it, vi } from "vitest";
import Vuex from "vuex";
import { mountComponent } from "@tests/unit/support/mount";
import { flushPromises } from "@tests/unit/support/api";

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
      return h("div", { class: "bookable-card-stub" }, this.item.title);
    },
  },
}));

import Resources from "@/views/Bookables/Resources/Resources.vue";
import Tickets from "@/views/Bookables/Tickets/Tickets.vue";
import ApiBookablesService from "@/services/api/ApiBookablesService";
import ApiTagsService from "@/services/api/ApiTagsService";

async function mountList(page, routeName) {
  ApiBookablesService.getBookables.mockResolvedValue({ data: [] });
  ApiBookablesService.publicBookableCountCheck.mockResolvedValue(true);
  ApiTagsService.getTags.mockResolvedValue({ data: [] });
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
  const wrapper = mountComponent(page, {
    store,
    mocks: { $router: { currentRoute: { name: routeName } } },
  });
  await flushPromises();
  return wrapper;
}

/**
 * A list shows its cards in the order its search hands on, which is the
 * order of the sort chosen in the toolbar (ECCdigital/tickets#1430): the
 * highest sort priority first. Resources and tickets used to turn that
 * order round for display, which put the highest last.
 */
describe.each([
  ["Resources", Resources, "resources"],
  ["Tickets", Tickets, "tickets"],
])("%s - order of the cards", (_name, page, routeName) => {
  it("shows the cards in the order the search hands on", async () => {
    const wrapper = await mountList(page, routeName);

    wrapper.findComponent({ name: "Search" }).vm.$emit("input", [
      { id: "a", title: "Hoch" },
      { id: "b", title: "Mittel" },
      { id: "c", title: "Niedrig" },
    ]);
    await wrapper.vm.$nextTick();

    const titles = wrapper
      .findAll(".bookable-card-stub")
      .wrappers.map((card) => card.text());
    expect(titles).toEqual(["Hoch", "Mittel", "Niedrig"]);
  });
});
