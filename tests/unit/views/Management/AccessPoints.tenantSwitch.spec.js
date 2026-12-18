import { beforeEach, describe, expect, it, vi } from "vitest";
import Vuex from "vuex";
import AccessPoints from "@/views/Management/AccessPoints.vue";
import ApiTenantService from "@/services/api/ApiTenantService";
import { mountComponent } from "@tests/unit/support/mount";
import { flushPromises, lifecycleError } from "@tests/unit/support/api";
import { deferred } from "@tests/unit/support/deferred";
import { STORED_SECRET } from "@/utilities/stored-secret";

vi.mock("@/services/api/ApiTenantService", () => ({
  default: { getTenant: vi.fn(), submitTenant: vi.fn() },
}));
vi.mock("@/services/api/ApiAccessAppsService", () => ({
  default: { testConnection: vi.fn(), getSaltoIqs: vi.fn() },
}));
vi.mock("@/services/permissions/AccessPointPermissionService", () => ({
  default: { allowWrite: () => false },
}));
vi.mock("@/services/permissions/TenantPermissionService", () => ({
  default: { allowUpdate: () => true },
}));
vi.mock("@/services/permissions/BookingPermissionService", () => ({
  default: { allowAuditExport: () => false },
}));
vi.mock("@/layouts/Admin.vue", () => ({
  default: {
    name: "AdminLayout",
    render(h) {
      return h("div", this.$slots.default);
    },
  },
}));

/** Pareva as a tenant stored it, its password write only. */
function storedPareva() {
  return {
    type: "access",
    id: "pareva",
    title: "Pareva",
    serverUrl: "https://pareva.example.de",
    lockerId: "locker-1",
    user: "biletado",
    password: STORED_SECRET,
    active: true,
  };
}

function store() {
  return new Vuex.Store({
    modules: {
      tenants: {
        namespaced: true,
        state: { currentTenantId: "t1" },
        getters: { currentTenantId: (state) => state.currentTenantId },
        mutations: {
          select(state, id) {
            state.currentTenantId = id;
          },
        },
      },
      toasts: { namespaced: true, actions: { add: vi.fn() } },
    },
  });
}

async function settle(wrapper) {
  await flushPromises();
  await wrapper.vm.$nextTick();
  await flushPromises();
}

function paneOf(wrapper, title) {
  return wrapper
    .findAll(".v-expansion-panel")
    .wrappers.find((panel) => panel.text().includes(title));
}

function field(wrapper, title, label) {
  return paneOf(wrapper, title)
    .findAll(".v-text-field")
    .wrappers.find((f) => f.find("label").text() === label);
}

const refused = () =>
  lifecycleError(400, "secret_required", {
    missing: [
      {
        type: "access",
        id: "pareva",
        field: "password",
        reason: "server_url_changed",
      },
    ],
  });

/**
 * Two tenants may both store Pareva, each with the marker of its password.
 * The refusal of a save the page sent for one tenant names no tenant, so it
 * belongs to the load it was sent from (ECCdigital/tickets#1772).
 */
describe("AccessPoints, a refused save of the tenant left", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  async function mountPareva(store) {
    ApiTenantService.getTenant.mockImplementation(async (id) => ({
      data: { id, name: `Mandant ${id}`, applications: [storedPareva()] },
    }));
    const wrapper = mountComponent(AccessPoints, {
      store,
      mocks: {
        $route: { query: { tab: "providers" } },
        $router: { replace: vi.fn() },
      },
    });
    await settle(wrapper);
    await paneOf(wrapper, "Pareva")
      .find(".v-expansion-panel-header")
      .trigger("click");
    await settle(wrapper);
    return wrapper;
  }

  /** Saves a new server URL of the first tenant; the answer waits. */
  async function startSavingNewServer(wrapper) {
    const answer = deferred();
    ApiTenantService.submitTenant.mockReturnValue(answer.promise);
    await field(wrapper, "Pareva", "Server-URL")
      .find("input")
      .setValue("https://pareva-neu.example.de");
    await wrapper
      .findAll("button")
      .wrappers.find((b) => b.text() === "Speichern")
      .trigger("click");
    await settle(wrapper);
    return answer;
  }

  it("marks nothing at the tenant selected since", async () => {
    const tenants = store();
    const wrapper = await mountPareva(tenants);
    const answer = await startSavingNewServer(wrapper);

    tenants.commit("tenants/select", "t2");
    await settle(wrapper);
    answer.reject(refused());
    await settle(wrapper);

    expect(ApiTenantService.getTenant).toHaveBeenLastCalledWith("t2");
    expect(field(wrapper, "Pareva", "Passwort").classes()).not.toContain(
      "error--text"
    );
  });

  it("still marks the field when the tenant stays", async () => {
    const wrapper = await mountPareva(store());
    const answer = await startSavingNewServer(wrapper);

    answer.reject(refused());
    await settle(wrapper);

    expect(field(wrapper, "Pareva", "Passwort").classes()).toContain(
      "error--text"
    );
  });
});
