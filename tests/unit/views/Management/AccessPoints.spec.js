import { beforeEach, describe, expect, it, vi } from "vitest";
import Vuex from "vuex";
import AccessPoints from "@/views/Management/AccessPoints.vue";
import ApiTenantService from "@/services/api/ApiTenantService";
import ApiAccessAppsService from "@/services/api/ApiAccessAppsService";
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

/** Salto KS as the tenant stored it, its identity on site-1. */
function storedSalto(overrides = {}) {
  return {
    type: "access",
    id: "salto-ks",
    title: "Salto KS",
    clientId: "client-1",
    clientSecret: "secret",
    username: "biletado@example.com",
    password: "password",
    siteId: "site-1",
    environment: "accept",
    active: true,
    ...overrides,
  };
}

const IQ = { otpEnabled: true, online: true, restoreRequired: false };

/** Two IQs whose activation belongs to the stored identity, one without. */
function iqsOfStoredIdentity() {
  return [
    { ...IQ, id: "1", customerReference: "Labortür", state: "activated" },
    { ...IQ, id: "2", customerReference: "Werkstatt", state: "degraded" },
    { ...IQ, id: "3", customerReference: "Lager", state: "not_activated" },
  ];
}

const addToast = vi.fn();

function store() {
  return new Vuex.Store({
    modules: {
      tenants: {
        namespaced: true,
        getters: { currentTenantId: () => "t1" },
      },
      toasts: { namespaced: true, actions: { add: addToast } },
    },
  });
}

async function settle(wrapper) {
  await flushPromises();
  await wrapper.vm.$nextTick();
  await flushPromises();
}

/** The providers page with the Salto panel open and its IQs loaded. */
async function mountPage({ salto = storedSalto(), iqs } = {}) {
  const wrapper = await mountProviders([salto], { iqs });

  const header = saltoPanel(wrapper).find(".v-expansion-panel-header");
  await header.trigger("click");
  await settle(wrapper);

  return wrapper;
}

/** The providers page of a tenant with `applications`, every panel closed. */
async function mountProviders(applications, { iqs } = {}) {
  ApiTenantService.getTenant.mockResolvedValue({
    data: { id: "t1", name: "Mandant", applications },
  });
  ApiAccessAppsService.getSaltoIqs.mockResolvedValue({
    data: iqs || iqsOfStoredIdentity(),
  });
  ApiTenantService.submitTenant.mockResolvedValue({ data: {} });

  const wrapper = mountComponent(AccessPoints, {
    store: store(),
    mocks: {
      $route: { query: { tab: "providers" } },
      $router: { replace: vi.fn() },
    },
  });
  await settle(wrapper);

  return wrapper;
}

function saltoPanel(wrapper) {
  return wrapper
    .findAll(".v-expansion-panel")
    .wrappers.find((panel) => panel.text().includes("Salto KS"));
}

function fieldWithValue(wrapper, value) {
  return saltoPanel(wrapper)
    .findAll("input")
    .wrappers.find((input) => input.element.value === value);
}

async function chooseEnvironment(wrapper, text) {
  await saltoPanel(wrapper).find(".v-select .v-input__slot").trigger("click");
  await wrapper.vm.$nextTick();
  const option = [...document.querySelectorAll(".v-list-item")].find((item) =>
    item.textContent.includes(text)
  );
  option.click();
  await settle(wrapper);
}

function saveButton(wrapper) {
  return wrapper
    .findAll("button")
    .wrappers.find((b) => b.text() === "Speichern");
}

async function save(wrapper) {
  await saveButton(wrapper).trigger("click");
  await settle(wrapper);
}

/** The confirmation lands in Vuetify's overlay container, not the page. */
function question() {
  return document.querySelector("[data-test='salto-identity-change']");
}

async function answer(text) {
  const button = [...question().querySelectorAll("button")].find((b) =>
    b.textContent.includes(text)
  );
  button.click();
  await flushPromises();
}

function savedSalto() {
  const tenant = ApiTenantService.submitTenant.mock.calls.at(-1)[0];
  return tenant.applications.find((app) => app.id === "salto-ks");
}

/**
 * An IQ activation belongs to the site, the System-User and the environment
 * it was made under; after a change it rests and holds again once the admin
 * changes back (ECCdigital/tickets#505). So the page asks before it saves
 * such a change while IQs are activated (ECCdigital/tickets#574).
 */
describe("AccessPoints asks before the identity of Salto KS changes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("asks before saving another site, naming the IQs that rest", async () => {
    const wrapper = await mountPage();

    await fieldWithValue(wrapper, "site-1").setValue("site-2");
    await save(wrapper);

    expect(ApiTenantService.submitTenant).not.toHaveBeenCalled();
    const text = question().textContent;
    expect(text).toContain("2 IQs");
    expect(text).toContain("ruhen");
    expect(text).toContain("zurück");
    expect(text).toContain("eigene Aktivierung");
  });

  it("saves the change once the admin confirms", async () => {
    const wrapper = await mountPage();

    await fieldWithValue(wrapper, "site-1").setValue("site-2");
    await save(wrapper);
    await answer("Trotzdem speichern");
    await settle(wrapper);

    expect(ApiTenantService.submitTenant).toHaveBeenCalledTimes(1);
    expect(savedSalto().siteId).toBe("site-2");
  });

  it("saves nothing when the admin cancels, and keeps the form", async () => {
    const wrapper = await mountPage();

    await fieldWithValue(wrapper, "site-1").setValue("site-2");
    await save(wrapper);
    await answer("Abbrechen");
    await settle(wrapper);

    expect(ApiTenantService.submitTenant).not.toHaveBeenCalled();
    expect(fieldWithValue(wrapper, "site-2")).toBeTruthy();
  });

  it("asks before saving another System-User", async () => {
    const wrapper = await mountPage();

    await fieldWithValue(wrapper, "biletado@example.com").setValue(
      "biletado-neu@example.com"
    );
    await save(wrapper);

    expect(ApiTenantService.submitTenant).not.toHaveBeenCalled();
    expect(question().textContent).toContain("2 IQs");
  });

  it("asks before saving another environment", async () => {
    const wrapper = await mountPage();

    await chooseEnvironment(wrapper, "Production");
    await save(wrapper);

    expect(ApiTenantService.submitTenant).not.toHaveBeenCalled();
    expect(question().textContent).toContain("2 IQs");
  });

  it("names a single IQ in the singular", async () => {
    const wrapper = await mountPage({
      iqs: [{ ...IQ, id: "1", state: "activated" }],
    });

    await fieldWithValue(wrapper, "site-1").setValue("site-2");
    await save(wrapper);

    expect(question().textContent).toContain("1 IQ ");
  });

  it("saves without asking when no IQ is activated", async () => {
    const wrapper = await mountPage({
      iqs: [{ ...IQ, id: "1", state: "not_activated" }],
    });

    await fieldWithValue(wrapper, "site-1").setValue("site-2");
    await save(wrapper);

    expect(question()).toBeNull();
    expect(savedSalto().siteId).toBe("site-2");
  });

  // A rotation of the client keeps the activations valid.
  it("saves without asking when only the client id changes", async () => {
    const wrapper = await mountPage();

    await fieldWithValue(wrapper, "client-1").setValue("client-2");
    await save(wrapper);

    expect(question()).toBeNull();
    expect(savedSalto().clientId).toBe("client-2");
  });

  // Read as accept, as the backend does - not a change of environment.
  it("saves without asking when a stored configuration has no environment", async () => {
    const wrapper = await mountPage({
      salto: storedSalto({ environment: undefined }),
    });

    await fieldWithValue(wrapper, "client-1").setValue("client-2");
    await save(wrapper);

    expect(question()).toBeNull();
    expect(ApiTenantService.submitTenant).toHaveBeenCalledTimes(1);
  });

  it("asks against the saved identity after a save, with the IQs loaded anew", async () => {
    const wrapper = await mountPage();

    await fieldWithValue(wrapper, "site-1").setValue("site-2");
    await save(wrapper);
    // Under site-2 no IQ has an activation of its own yet.
    ApiAccessAppsService.getSaltoIqs.mockResolvedValue({
      data: [{ ...IQ, id: "1", state: "not_activated" }],
    });
    await answer("Trotzdem speichern");
    await settle(wrapper);

    await fieldWithValue(wrapper, "site-2").setValue("site-1");
    await save(wrapper);

    expect(question()).toBeNull();
    expect(ApiTenantService.submitTenant).toHaveBeenCalledTimes(2);
    expect(savedSalto().siteId).toBe("site-1");
  });
});

/**
 * Stored secrets are write only (ECCdigital/tickets#569): the backend answers
 * with its marker, and the page hands it back to keep the secret, an empty
 * value to remove it.
 */
describe("AccessPoints saves the secrets of Salto KS write only", () => {
  const STORED = { clientSecret: STORED_SECRET, password: STORED_SECRET };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  function secretInput(wrapper) {
    return saltoPanel(wrapper).findAll("input[type='password']").at(0);
  }

  it("hands the marker back for a secret the admin did not touch", async () => {
    const wrapper = await mountPage({ salto: storedSalto(STORED) });

    await fieldWithValue(wrapper, "client-1").setValue("client-2");
    await save(wrapper);

    expect(savedSalto().clientSecret).toBe(STORED_SECRET);
    expect(savedSalto().password).toBe(STORED_SECRET);
  });

  it("removes a secret through the cross, and no longer says it is stored", async () => {
    const wrapper = await mountPage({ salto: storedSalto(STORED) });
    const hint = "Es ist bereits ein Secret hinterlegt.";
    expect(saltoPanel(wrapper).text()).toContain(hint);

    await saltoPanel(wrapper)
      .find('[data-test="secret-remove"]')
      .trigger("click");
    await save(wrapper);

    expect(savedSalto()).toHaveProperty("clientSecret", "");
    expect(savedSalto().password).toBe(STORED_SECRET);
    expect(saltoPanel(wrapper).text()).not.toContain(hint);
  });

  it("shows a secret typed before the save no more after it", async () => {
    const wrapper = await mountPage({ salto: storedSalto(STORED) });

    await secretInput(wrapper).setValue("neu-123");
    await saltoPanel(wrapper)
      .find('[data-test="secret-visibility"]')
      .trigger("click");
    await save(wrapper);

    expect(savedSalto().clientSecret).toBe("neu-123");
    expect(secretInput(wrapper).element.value).toBe("");
    expect(
      saltoPanel(wrapper).find('[data-test="secret-visibility"]').exists()
    ).toBe(false);
  });

  it("reports no unsaved changes after saving a typed secret", async () => {
    const wrapper = await mountPage({ salto: storedSalto(STORED) });

    await secretInput(wrapper).setValue("neu-123");
    await save(wrapper);

    expect(saveButton(wrapper).attributes("disabled")).toBe("disabled");
  });

  it("hands the marker back, not the typed secret, with the next save", async () => {
    const wrapper = await mountPage({ salto: storedSalto(STORED) });

    await secretInput(wrapper).setValue("neu-123");
    await save(wrapper);
    await fieldWithValue(wrapper, "client-1").setValue("client-2");
    await save(wrapper);

    expect(ApiTenantService.submitTenant).toHaveBeenCalledTimes(2);
    expect(savedSalto().clientId).toBe("client-2");
    expect(savedSalto().clientSecret).toBe(STORED_SECRET);
  });

  it("keeps a secret typed while the save runs, unsaved, for the next save", async () => {
    const wrapper = await mountPage({ salto: storedSalto(STORED) });
    const answer = deferred();
    await secretInput(wrapper).setValue("erst");
    ApiTenantService.submitTenant.mockReturnValueOnce(answer.promise);
    await save(wrapper);
    await secretInput(wrapper).setValue("später");
    answer.resolve({ data: {} });
    await settle(wrapper);

    expect(savedSalto().clientSecret).toBe("erst");
    expect(secretInput(wrapper).element.value).toBe("später");
    expect(saveButton(wrapper).attributes("disabled")).toBeUndefined();

    await save(wrapper);

    expect(ApiTenantService.submitTenant).toHaveBeenCalledTimes(2);
    expect(savedSalto().clientSecret).toBe("später");
  });
});

/** Pareva as the tenant stored it, its password write only. */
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

/**
 * A stored secret belongs to its server and account: with another one the
 * backend refuses the marker, 400 `secret_required` naming the secret
 * (ECCdigital/tickets#1772).
 */
describe("AccessPoints, a save refused for a stored secret", () => {
  const REFUSED =
    "Pareva: Die Server-URL ist neu. Geben Sie das Passwort erneut ein.";

  beforeEach(() => {
    vi.clearAllMocks();
  });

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

  async function mountPareva() {
    const wrapper = await mountProviders([storedPareva()]);
    await paneOf(wrapper, "Pareva")
      .find(".v-expansion-panel-header")
      .trigger("click");
    await settle(wrapper);
    return wrapper;
  }

  async function saveNewServer() {
    const wrapper = await mountPareva();
    ApiTenantService.submitTenant.mockRejectedValue(
      lifecycleError(400, "secret_required", {
        missing: [
          {
            type: "access",
            id: "pareva",
            field: "password",
            reason: "server_url_changed",
          },
        ],
      })
    );
    await field(wrapper, "Pareva", "Server-URL")
      .find("input")
      .setValue("https://pareva-neu.example.de");
    await save(wrapper);
    return wrapper;
  }

  const lastToast = () => addToast.mock.calls.at(-1)[1];

  it("says which secret to enter again and why", async () => {
    await saveNewServer();

    expect(lastToast()).toEqual(
      expect.objectContaining({ message: REFUSED, type: "error" })
    );
  });

  it("marks the field of that secret", async () => {
    const wrapper = await saveNewServer();

    const password = field(wrapper, "Pareva", "Passwort");
    expect(password.classes()).toContain("error--text");
    expect(password.text()).toContain(REFUSED);
  });

  it("drops the mark once a new secret is typed into the field", async () => {
    const wrapper = await saveNewServer();

    await field(wrapper, "Pareva", "Passwort")
      .find("input")
      .setValue("neu-geheim");
    await settle(wrapper);

    expect(field(wrapper, "Pareva", "Passwort").classes()).not.toContain(
      "error--text"
    );
  });

  it("saves a change the secret does not belong to", async () => {
    const wrapper = await mountPareva();

    await field(wrapper, "Pareva", "Locker-ID")
      .find("input")
      .setValue("locker-2");
    await save(wrapper);

    const pareva = ApiTenantService.submitTenant.mock.calls
      .at(-1)[0]
      .applications.find((app) => app.id === "pareva");
    expect(pareva.lockerId).toBe("locker-2");
    expect(pareva.password).toBe(STORED_SECRET);
    expect(lastToast()).toEqual(
      expect.objectContaining({
        message: "Änderungen wurden erfolgreich gespeichert.",
        type: "success",
      })
    );
    expect(field(wrapper, "Pareva", "Passwort").classes()).not.toContain(
      "error--text"
    );
  });
});
