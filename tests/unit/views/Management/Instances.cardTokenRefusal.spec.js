import { beforeEach, describe, expect, it, vi } from "vitest";
import Vuex from "vuex";
import { mountComponent } from "@tests/unit/support/mount";
import { flushPromises, lifecycleError } from "@tests/unit/support/api";
import Instances from "@/views/Management/Instances.vue";
import ApiInstanceService from "@/services/api/ApiInstanceService";
import ApiCatalogService from "@/services/api/ApiCatalogService";
import ApiRolesService from "@/services/api/ApiRolesService";
import ApiUsersService from "@/services/api/ApiUsersService";
import ApiTenantService from "@/services/api/ApiTenantService";
import { STORED_SECRET } from "@/utilities/stored-secret";

vi.mock("@/layouts/Admin.vue", () => ({
  default: {
    name: "AdminLayout",
    render(h) {
      return h("div", this.$slots.default);
    },
  },
}));
vi.mock("@/services/api/ApiInstanceService", () => ({
  default: {
    getInstance: vi.fn(),
    updateInstance: vi.fn(),
    getPublicInstance: vi.fn(),
  },
}));
vi.mock("@/services/api/ApiCatalogService", () => ({
  default: { getCatalog: vi.fn(), updateCatalog: vi.fn() },
}));
vi.mock("@/services/api/ApiRolesService", () => ({
  default: { getRoles: vi.fn() },
}));
vi.mock("@/services/api/ApiUsersService", () => ({
  default: { getUsers: vi.fn() },
}));
vi.mock("@/services/api/ApiTenantService", () => ({
  default: { getTenants: vi.fn() },
}));

const REFUSED =
  "Karten-Authentifizierung: Die Service-URL ist neu. Geben Sie den API-Token erneut ein.";

function cardAuth(apiToken) {
  return {
    id: "card-1",
    type: "card-auth",
    label: "Ehrenamtskarte",
    enabled: true,
    serviceUrl: "https://karten.example.de",
    apiToken,
    cardType: "ehrenamt",
    publicIdField: { label: "Kartennummer" },
    secretField: { label: "PIN" },
  };
}

async function mountCards() {
  ApiInstanceService.getInstance.mockResolvedValue({
    id: "i1",
    applications: [cardAuth(STORED_SECRET)],
  });
  ApiCatalogService.getCatalog.mockResolvedValue({ data: {} });
  ApiUsersService.getUsers.mockResolvedValue([]);
  ApiRolesService.getRoles.mockResolvedValue({ data: [] });
  ApiTenantService.getTenants.mockResolvedValue({ data: [] });
  ApiInstanceService.getPublicInstance.mockResolvedValue({});
  const store = new Vuex.Store({
    modules: {
      toasts: { namespaced: true, actions: { add: vi.fn() } },
      instance: {
        namespaced: true,
        actions: { update: vi.fn() },
        getters: { instance: () => ({}) },
      },
    },
  });
  const wrapper = mountComponent(Instances, {
    store,
    mocks: {
      $route: { query: { tab: "cards" } },
      $router: { replace: vi.fn(), beforeEach: () => () => {} },
    },
  });
  await settle(wrapper);
  return wrapper;
}

/** The edit dialog detaches into the `data-app` container. */
const inDialog = (selector) =>
  document.querySelector(`.v-dialog--active ${selector}`);
const dialogButton = (text) =>
  [...document.querySelectorAll(".v-dialog--active button")].find(
    (button) => button.textContent.trim() === text
  );
const dialogTab = (text) =>
  [...document.querySelectorAll(".v-dialog--active .v-tab")].find(
    (tab) => tab.textContent.trim() === text
  );
/** The only secret in the dialog, its placeholder the mask once stored. */
const tokenInput = () => inDialog("input[autocomplete='new-password']");
const tokenField = () => tokenInput().closest(".v-text-field");

async function settle(wrapper) {
  await flushPromises();
  await wrapper.vm.$nextTick();
}

/** Opens the dialog of the card authentication on its tab „Service“. */
async function openService(wrapper) {
  await wrapper.find(".mdi-pencil").trigger("click");
  await settle(wrapper);
  dialogTab("Service").click();
  await settle(wrapper);
}

async function typeInto(wrapper, input, value) {
  input.value = value;
  input.dispatchEvent(new Event("input"));
  await settle(wrapper);
}

/** A save of a new Service-URL, refused for the stored token. */
async function saveNewServiceUrl() {
  ApiInstanceService.updateInstance.mockRejectedValue(
    lifecycleError(400, "secret_required", {
      missing: [
        {
          type: "card-auth",
          id: "card-1",
          field: "apiToken",
          reason: "service_url_changed",
        },
      ],
    })
  );
  const wrapper = await mountCards();
  await openService(wrapper);
  await typeInto(
    wrapper,
    inDialog("input[placeholder='https://cards-api.example.com']"),
    "https://karten-neu.example.de"
  );
  dialogButton("Übernehmen").click();
  await settle(wrapper);
  await wrapper.find(".save-bar-btn--primary").trigger("click");
  await settle(wrapper);
  return wrapper;
}

/**
 * The dialog edits a copy of the card authentication, so the page cannot see
 * its token change: the dialog keeps the refusal's mark away itself once its
 * token changed (ECCdigital/tickets#1772).
 */
describe("Instances, the refused token in the dialog of a card authentication", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("stays without the mark when the typed token is emptied again", async () => {
    const wrapper = await saveNewServiceUrl();
    await openService(wrapper);
    expect(tokenField().classList).toContain("error--text");

    await typeInto(wrapper, tokenInput(), "neu");
    await typeInto(wrapper, tokenInput(), "");

    expect(tokenField().classList).not.toContain("error--text");
    expect(tokenField().textContent).not.toContain(REFUSED);
  });

  it("marks the token again once the dialog was cancelled", async () => {
    const wrapper = await saveNewServiceUrl();
    await openService(wrapper);
    await typeInto(wrapper, tokenInput(), "neu");

    dialogButton("Abbrechen").click();
    await settle(wrapper);
    await openService(wrapper);

    expect(tokenField().classList).toContain("error--text");
    expect(tokenField().textContent).toContain(REFUSED);
  });
});
