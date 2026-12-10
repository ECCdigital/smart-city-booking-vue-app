import { beforeEach, describe, expect, it, vi } from "vitest";
import Vuex from "vuex";
import TenantOverview from "@/components/Tenant/TenantOverview.vue";
import ApiTenantService from "@/services/api/ApiTenantService";
import { mountComponent } from "@tests/unit/support/mount";
import { flushPromises } from "@tests/unit/support/api";
import { STORED_SECRET } from "@/utilities/stored-secret";

vi.mock("@/services/api/ApiTenantService", () => ({
  default: {
    getTenant: vi.fn(),
    submitTenant: vi.fn(),
    getDefaultMailTempaltes: vi.fn(),
  },
}));
vi.mock("@/services/api/ApiWorkflowService", () => ({
  default: { getWorkflow: vi.fn(async () => null) },
}));
vi.mock("@/services/api/ApiChallengeService", () => ({
  default: { getChallenges: vi.fn(async () => ({ data: [] })) },
}));
vi.mock("@/services/api/ApiRolesService", () => ({
  default: { getTenantRoles: vi.fn(async () => ({ data: [] })) },
}));
vi.mock("@/services/api/ApiInstanceService", () => ({
  default: { getBookableCustomFields: vi.fn(async () => []) },
}));
vi.mock("@/services/permissions/TenantPermissionService", () => ({
  default: {
    allowUpdate: () => true,
    allowReadiness: () => false,
    allowSupervisionHistory: () => false,
    isInstanceOwner: () => false,
    isTenantOwner: () => true,
  },
}));

function store() {
  return new Vuex.Store({
    modules: {
      tenants: {
        namespaced: true,
        getters: { currentTenantId: () => "t1" },
      },
      toasts: { namespaced: true, actions: { add: () => {} } },
    },
  });
}

/** Longer than the 200 ms the tabs wait before they hand on a change. */
const tabsHandedOn = () => new Promise((resolve) => setTimeout(resolve, 250));

async function settle(wrapper) {
  await flushPromises();
  await wrapper.vm.$nextTick();
  await flushPromises();
}

async function mountPage(tab) {
  ApiTenantService.getTenant.mockResolvedValue({
    data: {
      id: "t1",
      name: "Mandant",
      useInstanceMail: false,
      noreplyMail: "noreply@example.com",
      noreplyPassword: STORED_SECRET,
      applications: [],
    },
  });
  ApiTenantService.getDefaultMailTempaltes.mockResolvedValue({});
  ApiTenantService.submitTenant.mockResolvedValue({ data: {} });

  const wrapper = mountComponent(TenantOverview, {
    store: store(),
    mocks: {
      $route: { query: { tab } },
      $router: { replace: vi.fn(), beforeEach: () => () => {} },
    },
  });
  await settle(wrapper);
  return wrapper;
}

function inputLabelled(wrapper, label) {
  return wrapper
    .findAll(".v-input")
    .wrappers.find((field) => field.find("label").text() === label)
    .find("input");
}

async function openPanel(wrapper, title) {
  const panel = wrapper
    .findAll(".v-expansion-panel")
    .wrappers.find((p) =>
      p.find(".v-expansion-panel-header").text().startsWith(title)
    );
  await panel.find(".v-expansion-panel-header").trigger("click");
  await settle(wrapper);
}

async function save(wrapper) {
  await wrapper.find(".save-bar-btn--primary").trigger("click");
  await settle(wrapper);
}

async function openTab(wrapper, label) {
  const tab = wrapper
    .findAll(".v-tab")
    .wrappers.find((t) => t.text() === label);
  await tab.trigger("click");
  await settle(wrapper);
}

const unsavedChip = (wrapper) =>
  wrapper.text().includes("Ungespeicherte Änderungen");

describe("TenantOverview", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("after saving a typed SMTP password", () => {
    async function savedPassword() {
      const wrapper = await mountPage("email");
      await openPanel(wrapper, "SMTP");
      await inputLabelled(wrapper, "Passwort").setValue("neu");
      await tabsHandedOn();
      await save(wrapper);
      await tabsHandedOn();
      await settle(wrapper);
      return wrapper;
    }

    it("sends the typed password once", async () => {
      await savedPassword();

      expect(ApiTenantService.submitTenant).toHaveBeenCalledTimes(1);
      expect(
        ApiTenantService.submitTenant.mock.calls[0][0].noreplyPassword
      ).toBe("neu");
    });

    it("reports no unsaved changes", async () => {
      const wrapper = await savedPassword();

      expect(unsavedChip(wrapper)).toBe(false);
    });

    it("sends the marker, not the password, with the next save", async () => {
      const wrapper = await savedPassword();

      await openTab(wrapper, "Allgemein");
      await inputLabelled(wrapper, "Name").setValue("Neuer Name");
      await tabsHandedOn();
      await save(wrapper);

      const next = ApiTenantService.submitTenant.mock.calls.at(-1)[0];
      expect(ApiTenantService.submitTenant).toHaveBeenCalledTimes(2);
      expect(next.name).toBe("Neuer Name");
      expect(next.noreplyPassword).toBe(STORED_SECRET);
    });
  });
});
