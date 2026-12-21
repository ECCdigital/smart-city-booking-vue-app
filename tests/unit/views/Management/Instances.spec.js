import { beforeEach, describe, expect, it, vi } from "vitest";
import Vuex from "vuex";
import { mountComponent } from "@tests/unit/support/mount";
import { flushPromises, lifecycleError } from "@tests/unit/support/api";
import { deferred } from "@tests/unit/support/deferred";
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

/**
 * The stale-overwrite guard of the hero layout spec: the Hero Editor owns
 * `branding.background` and `catalog.heroLayout`, and the Portal tab's global
 * save carries neither back. The view is a route-level component with a
 * router, a store and nine tabs; the two payload builders are exercised with
 * a stand-in context rather than by mounting all of that.
 */
describe("Instances save payloads", () => {
  it("sends the instance without the background", () => {
    const context = {
      instance: {
        id: "i1",
        portalUrl: "https://portal.example.org",
        branding: {
          active: true,
          background: { version: 1, type: "variant", variant: "poly" },
          theme: { colors: { primary: "#111111", secondary: "#222222" } },
        },
      },
    };

    const payload = Instances.methods.instancePayload.call(context);

    expect(payload.branding).not.toHaveProperty("background");
    expect(payload.branding.active).toBe(true);
    expect(payload.portalUrl).toBe("https://portal.example.org");
  });

  it("sends the catalog without the hero layout", () => {
    const context = {
      catalog: {
        type: "instance",
        name: "Marktplatz",
        heroLayout: { version: 1, blocks: [] },
      },
    };

    const payload = Instances.methods.catalogPayload.call(context);

    expect(payload).not.toHaveProperty("heroLayout");
    expect(payload.name).toBe("Marktplatz");
  });

  it("no longer falls back to a catalog with the removed hero fields", () => {
    const data = Instances.data.call({});

    expect(data.catalog).not.toHaveProperty("hero");
  });
});

describe("Instances start level", () => {
  it("sends the start level with the instance", () => {
    const context = {
      instance: { id: "i1", tenantInitialSupervisionLevel: "supervised" },
    };

    const payload = Instances.methods.instancePayload.call(context);

    expect(payload.tenantInitialSupervisionLevel).toBe("supervised");
  });

  it("hands a refused start level to the open tab as its field", () => {
    const showApiErrors = vi.fn();
    const context = { $refs: { activeChild: { showApiErrors } } };

    // The backend's `BadRequestError` envelope, not a `ValidationError`.
    Instances.methods.showApiErrors.call(context, {
      response: {
        status: 400,
        data: {
          error: "BadRequestError",
          code: "invalid_supervision_level",
          statusCode: 400,
          params: {
            field: "tenantInitialSupervisionLevel",
            level: "open",
            allowed: ["free", "supervised", "pending"],
          },
        },
      },
    });

    expect(showApiErrors).toHaveBeenCalledWith([
      {
        field: "tenantInitialSupervisionLevel",
        code: "invalid_supervision_level",
      },
    ]);
  });

  it("still hands the fields of a ValidationError to the open tab", () => {
    const showApiErrors = vi.fn();
    const context = { $refs: { activeChild: { showApiErrors } } };
    const details = [{ field: "copyright", code: "too_long" }];

    Instances.methods.showApiErrors.call(context, {
      response: { status: 400, data: { error: "ValidationError", details } },
    });

    expect(showApiErrors).toHaveBeenCalledWith(details);
  });
});

async function mountView(query = {}, instance = {}, publicInstance = {}) {
  ApiInstanceService.getInstance.mockResolvedValue({
    id: "i1",
    applications: [],
    ...instance,
  });
  ApiCatalogService.getCatalog.mockResolvedValue({ data: {} });
  ApiUsersService.getUsers.mockResolvedValue([]);
  ApiRolesService.getRoles.mockResolvedValue({ data: [] });
  ApiTenantService.getTenants.mockResolvedValue({ data: [] });

  ApiInstanceService.getPublicInstance.mockResolvedValue({
    customerUploadCeilings: {
      maxFileSizeMb: 10,
      maxFilesPerBooking: 20,
      maxTotalSizeMbPerBooking: 100,
    },
  });

  const replace = vi.fn();
  const addToast = vi.fn();
  const updatePublicInstance = vi.fn();
  const store = new Vuex.Store({
    modules: {
      toasts: { namespaced: true, actions: { add: addToast } },
      instance: {
        namespaced: true,
        actions: { update: updatePublicInstance },
        getters: {
          instance: () => ({
            customerUploadCeilings: {
              maxFileSizeMb: 10,
              maxFilesPerBooking: 20,
              maxTotalSizeMbPerBooking: 100,
            },
            ...publicInstance,
          }),
        },
      },
    },
  });
  const wrapper = mountComponent(Instances, {
    store,
    mocks: {
      $route: { query },
      $router: { replace, beforeEach: () => () => {} },
    },
  });
  await flushPromises();
  await wrapper.vm.$nextTick();
  return { wrapper, replace, addToast, updatePublicInstance };
}

const tabLabels = (wrapper) =>
  wrapper.findAll(".v-tab").wrappers.map((tab) => tab.text());
const activeTab = (wrapper) => wrapper.find(".v-tab--active").text();
const fieldLabels = (wrapper) =>
  wrapper.findAll(".v-text-field label").wrappers.map((label) => label.text());

describe("Instances tabs", () => {
  it("offers „Single Sign-On“ and „Karten“ instead of „Authentifizierung“", async () => {
    const { wrapper } = await mountView();

    const labels = tabLabels(wrapper);
    expect(labels).toContain("Single Sign-On");
    expect(labels).toContain("Karten");
    expect(labels).not.toContain("Authentifizierung");
  });

  it("opens „Single Sign-On“ for an old link with ?tab=auth", async () => {
    const { wrapper, replace } = await mountView({ tab: "auth" });

    expect(activeTab(wrapper)).toBe("Single Sign-On");
    expect(fieldLabels(wrapper)).toContain("Keycloak-URL");
    expect(replace).toHaveBeenLastCalledWith({ query: { tab: "sso" } });
  });
});

describe("Instances save in „Single Sign-On“", () => {
  const savedHint = (wrapper) => wrapper.find("[data-test='sso-saved']");

  async function changeRealmAndSave(wrapper) {
    const realm = wrapper
      .findAll(".v-text-field")
      .wrappers.find((f) => f.find("label").text() === "Realm");
    await realm.find("input").setValue("biletado");
    await wrapper.vm.$nextTick();
    await wrapper.find(".save-bar-btn--primary").trigger("click");
    await flushPromises();
    await wrapper.vm.$nextTick();
  }

  it("says after saving that sign-in runs on the old values for up to a minute", async () => {
    ApiInstanceService.updateInstance.mockResolvedValue({});
    ApiCatalogService.updateCatalog.mockResolvedValue({});
    const { wrapper } = await mountView({ tab: "sso" });

    expect(savedHint(wrapper).exists()).toBe(false);

    await changeRealmAndSave(wrapper);

    expect(ApiInstanceService.updateInstance).toHaveBeenCalled();
    expect(savedHint(wrapper).text()).toContain(
      "bis zu einer Minute noch mit den alten Werten"
    );
  });

  it("drops the hint when the tab is left", async () => {
    ApiInstanceService.updateInstance.mockResolvedValue({});
    ApiCatalogService.updateCatalog.mockResolvedValue({});
    const { wrapper } = await mountView({ tab: "sso" });
    await changeRealmAndSave(wrapper);

    const tab = (label) =>
      wrapper.findAll(".v-tab").wrappers.find((t) => t.text() === label);
    await tab("Karten").trigger("click");
    await wrapper.vm.$nextTick();
    await tab("Single Sign-On").trigger("click");
    await wrapper.vm.$nextTick();

    expect(activeTab(wrapper)).toBe("Single Sign-On");
    expect(savedHint(wrapper).exists()).toBe(false);
  });

  it("names the missing admin instead of the general error when the backend refuses the owners", async () => {
    ApiInstanceService.updateInstance.mockRejectedValue({
      response: {
        status: 400,
        data: {
          error: "BadRequestError",
          code: "instance_owners_required",
          statusCode: 400,
          params: { field: "ownerUserIds" },
        },
      },
    });
    const { wrapper, addToast } = await mountView({ tab: "sso" });

    await changeRealmAndSave(wrapper);

    expect(addToast).toHaveBeenLastCalledWith(expect.anything(), {
      message:
        "Die Instanz braucht mindestens einen Admin. Fügen Sie im Tab „Admin“ einen hinzu.",
      type: "error",
    });
  });

  it("says nothing of the kind when saving fails", async () => {
    ApiInstanceService.updateInstance.mockRejectedValue(new Error("down"));
    const { wrapper, addToast } = await mountView({ tab: "sso" });

    await changeRealmAndSave(wrapper);

    expect(ApiInstanceService.updateInstance).toHaveBeenCalled();
    expect(savedHint(wrapper).exists()).toBe(false);
    expect(addToast).toHaveBeenLastCalledWith(expect.anything(), {
      message: "Fehler beim Aktualisieren der Instanz",
      type: "error",
    });
  });
});

describe("Instances save the client secret of Keycloak write only", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ApiInstanceService.updateInstance.mockResolvedValue({});
    ApiCatalogService.updateCatalog.mockResolvedValue({});
  });

  const field = (wrapper, label) =>
    wrapper
      .findAll(".v-text-field")
      .wrappers.find((f) => f.find("label").text() === label)
      .find("input");

  async function save(wrapper) {
    await wrapper.find(".save-bar-btn--primary").trigger("click");
    await flushPromises();
    await wrapper.vm.$nextTick();
  }

  const unsavedChip = (wrapper) =>
    wrapper
      .findAll(".v-chip")
      .wrappers.find((chip) => chip.text() === "Ungespeicherte Änderungen");

  const savedSecret = () =>
    ApiInstanceService.updateInstance.mock.calls
      .at(-1)[0]
      .applications.find((app) => app.id === "keycloak").privateClientSecret;

  async function savedTypedSecret() {
    const { wrapper } = await mountView(
      { tab: "sso" },
      {
        applications: [
          { id: "keycloak", type: "auth", privateClientSecret: STORED_SECRET },
        ],
      }
    );
    await field(wrapper, "Client Secret").setValue("neu");
    await save(wrapper);
    return wrapper;
  }

  it("reports no unsaved changes after saving a typed secret", async () => {
    const wrapper = await savedTypedSecret();

    expect(savedSecret()).toBe("neu");
    expect(unsavedChip(wrapper).attributes("style")).toContain(
      "visibility: hidden"
    );
  });

  it("hands the marker back, not the typed secret, with the next save", async () => {
    const wrapper = await savedTypedSecret();

    await field(wrapper, "Realm").setValue("biletado");
    await save(wrapper);

    expect(ApiInstanceService.updateInstance).toHaveBeenCalledTimes(2);
    expect(savedSecret()).toBe(STORED_SECRET);
  });

  it("keeps a secret typed while the save runs, unsaved, for the next save", async () => {
    const { wrapper } = await mountView(
      { tab: "sso" },
      {
        applications: [
          { id: "keycloak", type: "auth", privateClientSecret: STORED_SECRET },
        ],
      }
    );
    const answer = deferred();
    ApiInstanceService.updateInstance.mockReturnValueOnce(answer.promise);
    await field(wrapper, "Client Secret").setValue("erst");
    await save(wrapper);
    await field(wrapper, "Client Secret").setValue("später");
    answer.resolve({});
    await flushPromises();
    await wrapper.vm.$nextTick();

    expect(savedSecret()).toBe("erst");
    expect(field(wrapper, "Client Secret").element.value).toBe("später");
    expect(unsavedChip(wrapper).attributes("style")).toContain(
      "visibility: visible"
    );

    await save(wrapper);

    expect(ApiInstanceService.updateInstance).toHaveBeenCalledTimes(2);
    expect(savedSecret()).toBe("später");
  });
});

describe("Instances save the API token of a card authentication write only", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ApiInstanceService.updateInstance.mockResolvedValue({});
    ApiCatalogService.updateCatalog.mockResolvedValue({});
  });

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

  async function takeOver(wrapper) {
    dialogButton("Übernehmen").click();
    await settle(wrapper);
  }

  async function save(wrapper) {
    await wrapper.find(".save-bar-btn--primary").trigger("click");
    await settle(wrapper);
  }

  const savedToken = () =>
    ApiInstanceService.updateInstance.mock.calls
      .at(-1)[0]
      .applications.find((app) => app.id === "card-1").apiToken;

  const unsavedChip = (wrapper) =>
    wrapper
      .findAll(".v-chip")
      .wrappers.find((chip) => chip.text() === "Ungespeicherte Änderungen");

  async function mountCards(apiToken = "") {
    const { wrapper } = await mountView(
      { tab: "cards" },
      { applications: [cardAuth(apiToken)] }
    );
    return wrapper;
  }

  async function typeToken(wrapper, token) {
    await openService(wrapper);
    const input = tokenInput();
    input.value = token;
    input.dispatchEvent(new Event("input"));
    await settle(wrapper);
    await takeOver(wrapper);
  }

  /** Changes the realm in „Single Sign-On“, not the card authentication. */
  async function changeSomethingElse(wrapper) {
    await wrapper
      .findAll(".v-tab")
      .wrappers.find((tab) => tab.text() === "Single Sign-On")
      .trigger("click");
    await settle(wrapper);
    await wrapper
      .findAll(".v-text-field")
      .wrappers.find((f) => f.find("label").text() === "Realm")
      .find("input")
      .setValue("biletado");
    await settle(wrapper);
  }

  it("hands the marker back, not the typed token, with the next save", async () => {
    const wrapper = await mountCards();
    await typeToken(wrapper, "neu");
    await save(wrapper);

    expect(savedToken()).toBe("neu");

    await changeSomethingElse(wrapper);
    await save(wrapper);

    expect(ApiInstanceService.updateInstance).toHaveBeenCalledTimes(2);
    expect(savedToken()).toBe(STORED_SECRET);
  });

  it("keeps a token removed through the cross empty after the save", async () => {
    const wrapper = await mountCards(STORED_SECRET);
    await openService(wrapper);
    inDialog("[data-test='secret-remove']").click();
    await settle(wrapper);
    await takeOver(wrapper);
    await save(wrapper);

    expect(savedToken()).toBe("");

    await changeSomethingElse(wrapper);
    await save(wrapper);

    expect(ApiInstanceService.updateInstance).toHaveBeenCalledTimes(2);
    expect(savedToken()).toBe("");
  });

  it("reports no unsaved changes after saving a typed token", async () => {
    const wrapper = await mountCards();
    await typeToken(wrapper, "neu");

    expect(unsavedChip(wrapper).attributes("style")).toContain(
      "visibility: visible"
    );

    await save(wrapper);

    expect(unsavedChip(wrapper).attributes("style")).toContain(
      "visibility: hidden"
    );
  });

  it("shows a stored token, not the typed one, when the dialog opens again", async () => {
    const wrapper = await mountCards();
    await typeToken(wrapper, "neu");
    await save(wrapper);

    await openService(wrapper);

    expect(tokenInput().value).toBe("");
    expect(tokenInput().placeholder).toBe("••••••••");
    expect(inDialog("[data-test='secret-remove']")).not.toBeNull();
  });

  it("keeps a token changed while the save runs, unsaved, for the next save", async () => {
    const catalogWritten = deferred();
    ApiCatalogService.updateCatalog.mockReturnValueOnce(catalogWritten.promise);
    const wrapper = await mountCards();
    await typeToken(wrapper, "erst");
    await save(wrapper);
    await typeToken(wrapper, "später");
    catalogWritten.resolve({});
    await settle(wrapper);

    expect(savedToken()).toBe("erst");
    expect(unsavedChip(wrapper).attributes("style")).toContain(
      "visibility: visible"
    );

    await save(wrapper);

    expect(ApiInstanceService.updateInstance).toHaveBeenCalledTimes(2);
    expect(savedToken()).toBe("später");
  });

  it("keeps a token emptied while the save runs empty, unsaved", async () => {
    const catalogWritten = deferred();
    ApiCatalogService.updateCatalog.mockReturnValueOnce(catalogWritten.promise);
    const wrapper = await mountCards();
    await typeToken(wrapper, "erst");
    await save(wrapper);
    await typeToken(wrapper, "");
    catalogWritten.resolve({});
    await settle(wrapper);

    expect(unsavedChip(wrapper).attributes("style")).toContain(
      "visibility: visible"
    );

    await save(wrapper);

    expect(savedToken()).toBe("");
  });

  it("sends the typed token again after a failed save", async () => {
    ApiInstanceService.updateInstance.mockRejectedValueOnce(new Error("down"));
    const wrapper = await mountCards();
    await typeToken(wrapper, "neu");
    await save(wrapper);

    expect(savedToken()).toBe("neu");

    await save(wrapper);

    expect(ApiInstanceService.updateInstance).toHaveBeenCalledTimes(2);
    expect(savedToken()).toBe("neu");
  });

  /**
   * A stored token belongs to its service: with another Service-URL the
   * backend refuses the marker, 400 `secret_required` naming the token
   * (ECCdigital/tickets#1772).
   */
  describe("a save refused for the stored token", () => {
    const REFUSED =
      "Karten-Authentifizierung: Die Service-URL ist neu. Geben Sie den API-Token erneut ein.";

    const tokenField = () => tokenInput().closest(".v-text-field");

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
      const { wrapper, addToast } = await mountView(
        { tab: "cards" },
        { applications: [cardAuth(STORED_SECRET)] }
      );
      await openService(wrapper);
      const url = inDialog(
        "input[placeholder='https://cards-api.example.com']"
      );
      url.value = "https://karten-neu.example.de";
      url.dispatchEvent(new Event("input"));
      await settle(wrapper);
      await takeOver(wrapper);
      await save(wrapper);
      return { wrapper, addToast };
    }

    it("says which secret to enter again and why", async () => {
      const { addToast } = await saveNewServiceUrl();

      expect(addToast).toHaveBeenLastCalledWith(expect.anything(), {
        message: REFUSED,
        type: "error",
      });
    });

    it("marks the token in the dialog", async () => {
      const { wrapper } = await saveNewServiceUrl();

      await openService(wrapper);

      expect(tokenField().classList).toContain("error--text");
      expect(tokenField().textContent).toContain(REFUSED);
    });

    it("drops the mark once a new token is typed", async () => {
      const { wrapper } = await saveNewServiceUrl();

      await openService(wrapper);
      const input = tokenInput();
      input.value = "neu";
      input.dispatchEvent(new Event("input"));
      await settle(wrapper);

      expect(tokenField().classList).not.toContain("error--text");
    });
  });
});

describe("Instances save in „Admin“", () => {
  it("keeps the save back without an admin and toasts the missing admin beside the banner", async () => {
    ApiInstanceService.updateInstance.mockClear();
    const { wrapper, addToast } = await mountView(
      { tab: "owners" },
      { ownerUserIds: ["admin"] }
    );

    await wrapper.find("[data-test='remove-owner']").trigger("click");
    await wrapper.vm.$nextTick();
    await wrapper.find(".save-bar-btn--primary").trigger("click");
    await flushPromises();
    await wrapper.vm.$nextTick();

    expect(ApiInstanceService.updateInstance).not.toHaveBeenCalled();
    expect(wrapper.find("[data-test='owners-missing']").exists()).toBe(true);
    expect(addToast).toHaveBeenLastCalledWith(expect.anything(), {
      message: "Instanz muss mindestens einen Admin haben",
      type: "error",
    });
  });
});

describe("Instances: Nachweise von Buchenden in „Buchungsobjekte“", () => {
  const find = (wrapper, test) => wrapper.find(`[data-test='${test}']`);

  async function save(wrapper) {
    await wrapper.find(".save-bar-btn--primary").trigger("click");
    await flushPromises();
    await wrapper.vm.$nextTick();
  }

  it("names whether the server scans proofs for viruses", async () => {
    const scanned = await mountView({ tab: "bookables" });
    expect(
      find(scanned.wrapper, "instance-customer-uploads-virus-scan").text()
    ).toContain("Jede Datei wird vor dem Speichern auf Viren geprüft.");

    const off = await mountView(
      { tab: "bookables" },
      {},
      { customerUploadVirusScan: "off" }
    );
    const text = find(
      off.wrapper,
      "instance-customer-uploads-virus-scan"
    ).text();
    expect(text).toContain(
      "Der Virenscan ist auf diesem Server ausgeschaltet."
    );
    expect(text).toContain("„Nicht auf Viren geprüft“");
  });

  it("explains how proofs are deleted, and where the deadline starts", async () => {
    const { wrapper } = await mountView({ tab: "bookables" });
    const text = find(wrapper, "instance-customer-uploads-deletion").text();

    expect(text).toContain("So werden Nachweise gelöscht");
    expect(text).toContain("Normale Nachweise bleiben auch nach der Prüfung");
    expect(text).toContain("höchstens 30 Tage");
    expect(
      find(wrapper, "instance-customer-uploads-deletion").findAll("li")
    ).toHaveLength(3);
    expect(text).toContain("bei Tickets mit dem Ende der Veranstaltung");
    expect(text).toContain("bei Buchungen ohne Buchungszeit mit dem Upload");
  });

  it("clears customer uploads for the tenants and saves the switch", async () => {
    ApiInstanceService.updateInstance.mockResolvedValue({});
    ApiCatalogService.updateCatalog.mockResolvedValue({});
    const { wrapper, updatePublicInstance } = await mountView({
      tab: "bookables",
    });

    expect(
      find(wrapper, "instance-customer-uploads-maxFileSizeMb").exists()
    ).toBe(false);
    await find(wrapper, "instance-customer-uploads-enabled")
      .find("input")
      .trigger("click");
    await wrapper.vm.$nextTick();
    expect(
      find(wrapper, "instance-customer-uploads-maxFileSizeMb").exists()
    ).toBe(true);

    await save(wrapper);

    expect(ApiInstanceService.updateInstance).toHaveBeenCalledWith(
      expect.objectContaining({
        customerUploads: {
          enabled: true,
          maxFileSizeMb: null,
          maxFilesPerBooking: null,
          maxTotalSizeMbPerBooking: null,
        },
      })
    );
    // The rest of the Admin UI sees the clearance at once.
    expect(ApiInstanceService.getPublicInstance).toHaveBeenCalled();
    expect(updatePublicInstance).toHaveBeenCalled();
  });

  it("reloads the public instance once the instance is saved, even where the catalog fails", async () => {
    ApiInstanceService.updateInstance.mockResolvedValue({});
    ApiCatalogService.updateCatalog.mockRejectedValue(new Error("down"));
    const { wrapper, updatePublicInstance } = await mountView({
      tab: "bookables",
    });
    ApiInstanceService.getPublicInstance.mockClear();
    await find(wrapper, "instance-customer-uploads-enabled")
      .find("input")
      .trigger("click");
    await wrapper.vm.$nextTick();

    await save(wrapper);

    expect(ApiInstanceService.updateInstance).toHaveBeenCalled();
    expect(ApiInstanceService.getPublicInstance).toHaveBeenCalled();
    expect(updatePublicInstance).toHaveBeenCalled();
  });

  it("saves a limit below the ceiling as a number", async () => {
    ApiInstanceService.updateInstance.mockResolvedValue({});
    ApiCatalogService.updateCatalog.mockResolvedValue({});
    const { wrapper } = await mountView(
      { tab: "bookables" },
      { customerUploads: { enabled: true } }
    );

    await find(wrapper, "instance-customer-uploads-maxFilesPerBooking")
      .find("input")
      .setValue("5");
    await save(wrapper);

    expect(
      ApiInstanceService.updateInstance.mock.calls.at(-1)[0].customerUploads
    ).toMatchObject({ enabled: true, maxFilesPerBooking: 5 });
  });

  it("refuses a limit above the ceiling of the server before saving", async () => {
    ApiInstanceService.updateInstance.mockReset();
    ApiInstanceService.updateInstance.mockResolvedValue({});
    const { wrapper } = await mountView(
      { tab: "bookables" },
      { customerUploads: { enabled: true } }
    );

    await find(wrapper, "instance-customer-uploads-maxFileSizeMb")
      .find("input")
      .setValue("11");
    await save(wrapper);

    expect(ApiInstanceService.updateInstance).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain(
      "Geben Sie eine ganze Zahl von 1 bis 10 an oder lassen Sie das Feld leer."
    );
  });
});
