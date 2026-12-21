import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Vue from "vue";
import Vuex from "vuex";
import { mountComponent } from "@tests/unit/support/mount";
import { flushPromises, lifecycleError } from "@tests/unit/support/api";
import { deferred } from "@tests/unit/support/deferred";
import TenantOverview from "@/components/Tenant/TenantOverview.vue";
import ApiTenantService from "@/services/api/ApiTenantService";
import ApiChallengeService from "@/services/api/ApiChallengeService";
import ApiWorkflowService from "@/services/api/ApiWorkflowService";
import { STORED_SECRET } from "@/utilities/stored-secret";

vi.mock("@/services/api/ApiTenantService", () => ({
  default: {
    getTenant: vi.fn(),
    submitTenant: vi.fn(),
    getDefaultMailTempaltes: vi.fn(),
    getDomainEventTypes: vi.fn().mockResolvedValue({ types: [], patterns: [] }),
  },
}));
vi.mock("@/services/api/ApiWorkflowService", () => ({
  default: {
    getWorkflow: vi.fn().mockResolvedValue({}),
    createWorkflow: vi.fn(async (workflow) => ({ ...workflow, id: "w1" })),
    updateWorkflow: vi.fn(async (workflow) => ({ ...workflow })),
  },
}));
vi.mock("@/services/api/ApiChallengeService", () => ({
  default: {
    getChallenges: vi.fn().mockResolvedValue({ data: [] }),
    createChallenge: vi.fn().mockResolvedValue({}),
    updateChallenge: vi.fn().mockResolvedValue({}),
    deleteChallenge: vi.fn().mockResolvedValue({}),
  },
}));
vi.mock("@/services/api/ApiRolesService", () => ({
  default: { getTenantRoles: vi.fn().mockResolvedValue({ data: [] }) },
}));
vi.mock("@/services/api/ApiInstanceService", () => ({
  default: { getBookableCustomFields: vi.fn().mockResolvedValue([]) },
}));
vi.mock("@/services/api/ApiPaymentService", () => ({ default: {} }));
vi.mock("@/services/permissions/TenantPermissionService", () => ({
  default: {
    isInstanceOwner: () => false,
    isTenantOwner: () => true,
    allowUpdate: () => true,
    allowReadiness: () => false,
    allowSupervisionHistory: () => false,
  },
}));

/** The tenant as the backend answers it: its secrets as the marker. */
function storedTenant() {
  return {
    id: "t1",
    name: "Musterstadt",
    noreplyMail: "buchung@musterstadt.example",
    noreplyHost: "smtp.alt.example",
    noreplyUser: "buchung",
    noreplyPassword: STORED_SECRET,
    applications: [],
  };
}

const toasts = vi.fn();

/** The tenant chosen in the page's header. */
const chosen = Vue.observable({ tenantId: "t1" });

function store() {
  return new Vuex.Store({
    modules: {
      tenants: {
        namespaced: true,
        getters: { currentTenantId: () => chosen.tenantId },
      },
      toasts: {
        namespaced: true,
        actions: { add: (_, toast) => toasts(toast) },
      },
    },
  });
}

/** Lets the debounced hand-over of a tab (200 ms) reach the page. */
async function settle() {
  await new Promise((resolve) => setTimeout(resolve, 250));
  await flushPromises();
}

async function mountPage(tab) {
  const wrapper = mountComponent(TenantOverview, {
    store: store(),
    mocks: {
      $route: { query: { tab } },
      $router: { beforeEach: () => () => {}, replace: vi.fn() },
    },
    // The mail texts and the layout load on their own; they are not under
    // test here.
    stubs: { SnippetList: true, MailTemplateStatus: true },
  });
  await settle();
  return wrapper;
}

/** The text field labelled `label`, as the admin finds it. */
function field(wrapper, label) {
  return wrapper
    .findAll(".v-input")
    .filter((input) => {
      const caption = input.find("label");
      return caption.exists() && caption.text() === label;
    })
    .at(0);
}

/** Opens the panel titled `title`, as by a click on its header. */
async function openPanel(wrapper, title) {
  await wrapper
    .findAllComponents({ name: "AppPanel" })
    .filter((panel) => panel.props("title") === title)
    .at(0)
    .find(".v-expansion-panel-header")
    .trigger("click");
  await flushPromises();
}

/**
 * Clicks the button reading `label`, on the page or in a dialog: both are
 * attached to the document.
 */
async function clickButton(label) {
  [...document.body.querySelectorAll("button")]
    .find((button) => button.textContent.trim() === label)
    .click();
  await flushPromises();
}

async function save(wrapper) {
  await wrapper.find(".save-bar-btn--primary").trigger("click");
  await flushPromises();
}

async function openTab(wrapper, label) {
  await wrapper
    .findAll(".v-tab")
    .filter((tab) => tab.text() === label)
    .at(0)
    .trigger("click");
  await settle();
}

const unsavedChip = (wrapper) =>
  wrapper.text().includes("Ungespeicherte Änderungen");

describe("TenantOverview, a save refused for a stored secret", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ApiTenantService.getTenant.mockResolvedValue({ data: storedTenant() });
    ApiTenantService.getDefaultMailTempaltes.mockResolvedValue({});
    ApiTenantService.submitTenant.mockRejectedValue(
      lifecycleError(400, "secret_required", {
        missing: [{ field: "noreplyPassword", reason: "noreply_host_changed" }],
      })
    );
  });

  async function saveNewSmtpServer() {
    const wrapper = await mountPage("email");
    await openPanel(wrapper, "SMTP");
    await field(wrapper, "SMTP-Server")
      .find("input")
      .setValue("smtp.neu.example");
    await settle();
    await save(wrapper);
    return wrapper;
  }

  it("says which secret to enter again and why", async () => {
    await saveNewSmtpServer();

    expect(toasts).toHaveBeenCalledWith({
      message: "Der SMTP-Server ist neu. Geben Sie das Passwort erneut ein.",
      type: "error",
    });
  });

  it("marks the field of that secret", async () => {
    const wrapper = await saveNewSmtpServer();

    const password = field(wrapper, "Passwort");
    expect(password.classes()).toContain("error--text");
    expect(password.text()).toContain(
      "Der SMTP-Server ist neu. Geben Sie das Passwort erneut ein."
    );
  });

  it("drops the mark once a new secret is typed into the field", async () => {
    const wrapper = await saveNewSmtpServer();

    await field(wrapper, "Passwort").find("input").setValue("neu-geheim");
    await settle();

    const password = field(wrapper, "Passwort");
    expect(password.classes()).not.toContain("error--text");
    expect(password.text()).not.toContain("Geben Sie das Passwort");
  });

  it("keeps the mark away once something was typed and emptied again", async () => {
    const wrapper = await saveNewSmtpServer();

    await field(wrapper, "Passwort").find("input").setValue("x");
    await settle();
    await field(wrapper, "Passwort").find("input").setValue("");
    await settle();

    const password = field(wrapper, "Passwort");
    expect(password.classes()).not.toContain("error--text");
    expect(password.text()).not.toContain("Geben Sie das Passwort");
  });

  it("marks the field again when the next save is refused", async () => {
    const wrapper = await saveNewSmtpServer();

    await field(wrapper, "Passwort").find("input").setValue("x");
    await settle();
    await field(wrapper, "Passwort").find("input").setValue("");
    await settle();
    await save(wrapper);

    expect(field(wrapper, "Passwort").classes()).toContain("error--text");
  });

  it("marks no field typed into while the save ran", async () => {
    const refusal = deferred();
    ApiTenantService.submitTenant.mockReturnValueOnce(refusal.promise);
    const wrapper = await mountPage("email");
    await openPanel(wrapper, "SMTP");
    await field(wrapper, "SMTP-Server")
      .find("input")
      .setValue("smtp.neu.example");
    await settle();
    await save(wrapper);
    await field(wrapper, "Passwort").find("input").setValue("neu-geheim");
    await settle();
    refusal.reject(
      lifecycleError(400, "secret_required", {
        missing: [{ field: "noreplyPassword", reason: "noreply_host_changed" }],
      })
    );
    await settle();

    const password = field(wrapper, "Passwort");
    expect(password.classes()).not.toContain("error--text");
    expect(password.text()).not.toContain("Geben Sie das Passwort");
    expect(toasts).toHaveBeenCalledWith({
      message: "Der SMTP-Server ist neu. Geben Sie das Passwort erneut ein.",
      type: "error",
    });
  });

  it("drops the mark once the changes are discarded", async () => {
    const wrapper = await saveNewSmtpServer();

    await clickButton("Änderungen zurücksetzen");
    await clickButton("Änderungen verwerfen");
    await settle();
    await openPanel(wrapper, "SMTP");

    const password = field(wrapper, "Passwort");
    expect(password.classes()).not.toContain("error--text");
    expect(password.text()).not.toContain("Geben Sie das Passwort");
  });
});

describe("TenantOverview, a save refused for an application's secret", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ApiTenantService.getTenant.mockResolvedValue({
      data: {
        ...storedTenant(),
        applications: [
          {
            type: "payment",
            id: "ePayBL",
            title: "ePayBL",
            baseUrl: "https://epaybl.example/api",
            merchantId: "4711",
            certPassphrase: STORED_SECRET,
            active: true,
          },
        ],
      },
    });
    ApiTenantService.submitTenant.mockRejectedValue(
      lifecycleError(400, "secret_required", {
        missing: [
          {
            type: "payment",
            id: "ePayBL",
            field: "certPassphrase",
            reason: "merchant_id_changed",
          },
        ],
      })
    );
  });

  it("marks the field of that secret on the provider's panel", async () => {
    const wrapper = await mountPage("payments");
    await openPanel(wrapper, "ePayBL");
    await field(wrapper, "Mandantennummer").find("input").setValue("4712");
    await settle();
    await save(wrapper);

    const passphrase = field(wrapper, "Zertifikat-Passwort");
    expect(passphrase.classes()).toContain("error--text");
    expect(passphrase.text()).toContain(
      "ePayBL: Die Mandantennummer ist neu. Geben Sie das Zertifikat-Passwort erneut ein."
    );
  });
});

describe("TenantOverview, after saving a typed SMTP password", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ApiTenantService.getTenant.mockResolvedValue({ data: storedTenant() });
    ApiTenantService.getDefaultMailTempaltes.mockResolvedValue({});
    ApiTenantService.submitTenant.mockResolvedValue({ data: {} });
  });

  async function savedPassword() {
    const wrapper = await mountPage("email");
    await openPanel(wrapper, "SMTP");
    await field(wrapper, "Passwort").find("input").setValue("neu");
    await settle();
    await save(wrapper);
    await settle();
    return wrapper;
  }

  it("sends the typed password once", async () => {
    await savedPassword();

    expect(ApiTenantService.submitTenant).toHaveBeenCalledTimes(1);
    expect(ApiTenantService.submitTenant.mock.calls[0][0].noreplyPassword).toBe(
      "neu"
    );
  });

  it("reports no unsaved changes", async () => {
    const wrapper = await savedPassword();

    expect(unsavedChip(wrapper)).toBe(false);
  });

  it("sends the marker, not the password, with the next save", async () => {
    const wrapper = await savedPassword();

    await openTab(wrapper, "Allgemein");
    await field(wrapper, "Name").find("input").setValue("Neuer Name");
    await settle();
    await save(wrapper);

    const next = ApiTenantService.submitTenant.mock.calls.at(-1)[0];
    expect(ApiTenantService.submitTenant).toHaveBeenCalledTimes(2);
    expect(next.name).toBe("Neuer Name");
    expect(next.noreplyPassword).toBe(STORED_SECRET);
  });
});

describe("TenantOverview, after saving a typed ePayBL secret", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ApiTenantService.getTenant.mockResolvedValue({
      data: {
        ...storedTenant(),
        applications: [
          {
            type: "payment",
            id: "ePayBL",
            title: "ePayBL",
            baseUrl: "https://epaybl.example/api",
            merchantId: "4711",
            certPassphrase: STORED_SECRET,
            active: true,
          },
        ],
      },
    });
    ApiTenantService.submitTenant.mockResolvedValue({ data: {} });
  });

  it("sends no tenant when only the workflow changes next", async () => {
    const wrapper = await mountPage("payments");
    await openPanel(wrapper, "ePayBL");
    await field(wrapper, "Zertifikat-Passwort").find("input").setValue("neu");
    await settle();
    await save(wrapper);
    await settle();

    expect(ApiTenantService.submitTenant).toHaveBeenCalledTimes(1);

    await openTab(wrapper, "Workflow");
    await field(wrapper, "Workflow aktivieren").find("input").trigger("click");
    await settle();
    await save(wrapper);

    expect(ApiWorkflowService.createWorkflow).toHaveBeenCalledTimes(1);
    expect(ApiTenantService.submitTenant).toHaveBeenCalledTimes(1);
  });
});

describe("TenantOverview, an SMTP password typed while the save runs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ApiTenantService.getTenant.mockResolvedValue({ data: storedTenant() });
    ApiTenantService.getDefaultMailTempaltes.mockResolvedValue({});
  });

  /**
   * Saves the password „erst“ and types „später“ before the backend
   * answers: only „erst“ is stored then.
   */
  async function typedWhileSaving() {
    const answer = deferred();
    ApiTenantService.submitTenant
      .mockReturnValueOnce(answer.promise)
      .mockResolvedValue({ data: {} });
    const wrapper = await mountPage("email");
    await openPanel(wrapper, "SMTP");
    await field(wrapper, "Passwort").find("input").setValue("erst");
    await settle();
    await save(wrapper);
    await field(wrapper, "Passwort").find("input").setValue("später");
    await settle();
    answer.resolve({ data: {} });
    await settle();
    return wrapper;
  }

  it("keeps the password typed later in its field, as unsaved", async () => {
    const wrapper = await typedWhileSaving();

    expect(ApiTenantService.submitTenant.mock.calls[0][0].noreplyPassword).toBe(
      "erst"
    );
    expect(field(wrapper, "Passwort").find("input").element.value).toBe(
      "später"
    );
    expect(unsavedChip(wrapper)).toBe(true);
  });

  it("sends a password typed right before the save with it", async () => {
    ApiTenantService.submitTenant.mockResolvedValue({ data: {} });
    const wrapper = await mountPage("email");
    await field(wrapper, "Anzeigename").find("input").setValue("Musterstadt");
    await settle();
    await openPanel(wrapper, "SMTP");
    await field(wrapper, "Passwort").find("input").setValue("sofort");
    await save(wrapper);
    await settle();

    expect(ApiTenantService.submitTenant.mock.calls[0][0].noreplyPassword).toBe(
      "sofort"
    );
    expect(wrapper.vm.tenant.noreplyPassword).toBe(STORED_SECRET);
    expect(unsavedChip(wrapper)).toBe(false);
  });

  it("sends the password typed later with the next save", async () => {
    const wrapper = await typedWhileSaving();

    await save(wrapper);

    expect(ApiTenantService.submitTenant).toHaveBeenCalledTimes(2);
    expect(ApiTenantService.submitTenant.mock.calls[1][0].noreplyPassword).toBe(
      "später"
    );
  });
});

describe("TenantOverview, a typed SMTP password saved from another tab", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ApiTenantService.getTenant.mockResolvedValue({
      data: { ...storedTenant(), pdfBookingLayout: "detailed" },
    });
    ApiTenantService.getDefaultMailTempaltes.mockResolvedValue({});
    ApiTenantService.submitTenant.mockResolvedValue({ data: {} });
  });

  /** Picks the layout of the receipts titled `title` on „Zahlungen“. */
  async function chooseLayout(wrapper, title) {
    await wrapper
      .findAll(".pdf-layout-picker__card")
      .filter((card) => card.find(".subtitle-2").text() === title)
      .at(0)
      .trigger("click");
    await settle();
  }

  /**
   * The tab „E-Mail“ stays alive but hidden while „Zahlungen“ is open. Its
   * password field hands on the marker after the save: that must not bring
   * back what the tab last saw of the rest of the tenant.
   */
  it("keeps the layout changed on „Zahlungen“ after the save", async () => {
    const wrapper = await mountPage("email");
    await openPanel(wrapper, "SMTP");
    await field(wrapper, "Passwort").find("input").setValue("neu");
    await settle();
    await openTab(wrapper, "Zahlungen");
    await chooseLayout(wrapper, "Kompakt");
    await save(wrapper);
    await settle();

    expect(ApiTenantService.submitTenant.mock.calls[0][0]).toMatchObject({
      noreplyPassword: "neu",
      pdfBookingLayout: "compact",
    });
    expect(unsavedChip(wrapper)).toBe(false);

    await openTab(wrapper, "Allgemein");
    await field(wrapper, "Name").find("input").setValue("Neuer Name");
    await settle();
    await save(wrapper);

    expect(ApiTenantService.submitTenant).toHaveBeenCalledTimes(2);
    expect(ApiTenantService.submitTenant.mock.calls[1][0]).toMatchObject({
      name: "Neuer Name",
      noreplyPassword: STORED_SECRET,
      pdfBookingLayout: "compact",
    });
  });
});

describe("TenantOverview, a secret entered again after a refused save", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ApiTenantService.getTenant.mockResolvedValue({ data: storedTenant() });
    ApiTenantService.getDefaultMailTempaltes.mockResolvedValue({});
    ApiTenantService.submitTenant
      .mockRejectedValueOnce(
        lifecycleError(400, "secret_required", {
          missing: [
            { field: "noreplyPassword", reason: "noreply_host_changed" },
          ],
        })
      )
      .mockResolvedValue({ data: {} });
  });

  /**
   * The field was marked while it held the marker. Once saved, it holds the
   * marker again: the mark must not come back with it.
   */
  it("holds the marker, without the mark and without unsaved changes", async () => {
    const wrapper = await mountPage("email");
    await openPanel(wrapper, "SMTP");
    await field(wrapper, "SMTP-Server")
      .find("input")
      .setValue("smtp.neu.example");
    await settle();
    await save(wrapper);
    expect(field(wrapper, "Passwort").classes()).toContain("error--text");

    await field(wrapper, "Passwort").find("input").setValue("neu-geheim");
    await settle();
    await save(wrapper);
    await settle();

    expect(ApiTenantService.submitTenant).toHaveBeenCalledTimes(2);
    expect(ApiTenantService.submitTenant.mock.calls[1][0]).toMatchObject({
      noreplyHost: "smtp.neu.example",
      noreplyPassword: "neu-geheim",
    });
    expect(wrapper.vm.tenant.noreplyPassword).toBe(STORED_SECRET);
    const password = field(wrapper, "Passwort");
    expect(password.classes()).not.toContain("error--text");
    expect(password.text()).not.toContain("Geben Sie das Passwort");
    expect(wrapper.vm.hasUnsavedChanges).toBe(false);
    expect(unsavedChip(wrapper)).toBe(false);
  });
});

describe("TenantOverview, the webhooks of a tenant", () => {
  const webhook = (id) => ({
    type: "webhook",
    id,
    title: id,
    active: true,
    url: `https://${id}.example/hooks`,
    secret: STORED_SECRET,
    events: ["booking.*"],
  });
  const unknown = { type: "later", id: "later-app", title: "Später" };

  /** The password input of the webhook at `index`. */
  const secretInput = (wrapper, index) =>
    wrapper
      .findAll('[data-test="webhook"]')
      .at(index)
      .find('input[type="password"]');
  const sentApps = (call) =>
    ApiTenantService.submitTenant.mock.calls[call][0].applications;
  const sentSecrets = (call) =>
    sentApps(call)
      .filter((app) => app.type === "webhook")
      .map((app) => app.secret);

  beforeEach(() => {
    vi.clearAllMocks();
    ApiTenantService.getTenant.mockResolvedValue({
      data: {
        ...storedTenant(),
        applications: [unknown, webhook("one"), webhook("two")],
      },
    });
    // What the call got, not what the page makes of it afterwards.
    ApiTenantService.submitTenant.mockImplementation(async (tenant) => {
      const calls = ApiTenantService.submitTenant.mock.calls;
      calls[calls.length - 1] = [JSON.parse(JSON.stringify(tenant))];
      return { data: {} };
    });
  });

  it("keeps them and an application it does not know on a save of another tab", async () => {
    const wrapper = await mountPage("payments");
    wrapper.vm.onUpdateTenant({ name: "Neustadt" });
    await settle();
    await save(wrapper);

    expect(sentApps(0)).toEqual(
      expect.arrayContaining([unknown, webhook("one"), webhook("two")])
    );
  });

  it("holds the marker for every secret typed before the save", async () => {
    const wrapper = await mountPage("webhooks");
    await secretInput(wrapper, 0).setValue("first-secret-of-length");
    await secretInput(wrapper, 1).setValue("second-secret-of-length");
    await settle();
    await save(wrapper);
    await settle();

    expect(sentSecrets(0)).toEqual([
      "first-secret-of-length",
      "second-secret-of-length",
    ]);
    expect(wrapper.vm.webhooks.map((w) => w.secret)).toEqual([
      STORED_SECRET,
      STORED_SECRET,
    ]);
    expect(unsavedChip(wrapper)).toBe(false);

    wrapper.vm.onUpdateTenant({ name: "Neustadt" });
    await settle();
    await save(wrapper);
    expect(sentSecrets(1)).toEqual([STORED_SECRET, STORED_SECRET]);
  });

  it("holds the marker for them too when another tab is open at the save", async () => {
    const wrapper = await mountPage("webhooks");
    await secretInput(wrapper, 0).setValue("first-secret-of-length");
    await secretInput(wrapper, 1).setValue("second-secret-of-length");
    await settle();
    await openTab(wrapper, "Workflow");
    await save(wrapper);
    await settle();

    expect(sentSecrets(0)).toEqual([
      "first-secret-of-length",
      "second-secret-of-length",
    ]);
    expect(wrapper.vm.webhooks.map((w) => w.secret)).toEqual([
      STORED_SECRET,
      STORED_SECRET,
    ]);
    expect(wrapper.vm.hasUnsavedChanges).toBe(false);
  });

  describe("after a save that stored the tenant and then failed", () => {
    const sentActive = () =>
      ApiTenantService.submitTenant.mock.calls.map(
        (_, call) => sentApps(call).find((app) => app.id === "one").active
      );
    const switchTo = async (wrapper, active) => {
      wrapper.vm.onUpdateWebhook({ id: "one", patch: { active } });
      await settle();
    };

    /** A tenant this page saved before: it names every application. */
    async function activationStoredWorkflowNot() {
      ApiTenantService.getTenant.mockResolvedValue({
        data: {
          ...storedTenant(),
          applications: [{ ...webhook("one"), active: false }],
        },
      });
      const first = await mountPage("webhooks");
      first.vm.onUpdateTenant({ name: "Neustadt" });
      await settle();
      await save(first);
      const [saved] = ApiTenantService.submitTenant.mock.calls[0];
      first.destroy();
      ApiTenantService.submitTenant.mockClear();
      ApiTenantService.getTenant.mockResolvedValue({ data: saved });

      // The service logs a failed request and answers nothing.
      ApiWorkflowService.createWorkflow.mockResolvedValueOnce(undefined);
      toasts.mockClear();
      const wrapper = await mountPage("webhooks");
      wrapper.vm.onUpdateWorkflow({ active: true });
      await switchTo(wrapper, true);
      await save(wrapper);
      await settle();
      expect(sentActive()).toEqual([true]);
      expect(wrapper.vm.hasUnsavedChanges).toBe(true);
      expect(wrapper.vm.workflow.active).toBe(true);
      expect(toasts.mock.calls.map(([toast]) => toast.type)).toEqual(["error"]);
      return wrapper;
    }

    it("sends a webhook switched off again", async () => {
      const wrapper = await activationStoredWorkflowNot();
      await switchTo(wrapper, false);
      await save(wrapper);
      await settle();

      expect(sentActive()).toEqual([true, false]);
      expect(wrapper.vm.hasUnsavedChanges).toBe(false);
    });

    it("sends only what is still missing", async () => {
      const wrapper = await activationStoredWorkflowNot();
      await save(wrapper);
      await settle();

      expect(sentActive()).toEqual([true]);
      expect(ApiWorkflowService.createWorkflow).toHaveBeenCalledTimes(2);
      expect(ApiWorkflowService.createWorkflow.mock.calls[1][0].active).toBe(
        true
      );
      expect(wrapper.vm.hasUnsavedChanges).toBe(false);
    });

    it("keeps a stored workflow whose change was not saved", async () => {
      ApiWorkflowService.getWorkflow.mockResolvedValueOnce({
        id: "w1",
        active: false,
        states: [],
      });
      ApiWorkflowService.updateWorkflow.mockResolvedValueOnce(undefined);
      const wrapper = await mountPage("webhooks");
      wrapper.vm.onUpdateWorkflow({ active: true });
      await settle();
      await save(wrapper);
      await settle();

      expect(wrapper.vm.workflow).toMatchObject({ id: "w1", active: true });
      expect(wrapper.vm.hasUnsavedChanges).toBe(true);

      await save(wrapper);
      await settle();
      expect(ApiWorkflowService.updateWorkflow).toHaveBeenCalledTimes(2);
      expect(wrapper.vm.hasUnsavedChanges).toBe(false);
    });

    it("saves the challenges once although the workflow was not saved", async () => {
      ApiChallengeService.getChallenges.mockResolvedValueOnce({
        data: [
          { id: "kept", active: true },
          { id: "dropped", active: true },
        ],
      });
      ApiWorkflowService.createWorkflow.mockResolvedValueOnce(undefined);
      toasts.mockClear();
      const wrapper = await mountPage("webhooks");
      wrapper.vm.onUpdateWorkflow({ active: true });
      wrapper.vm.onUpdateChallenges([
        { id: "kept", active: false },
        { id: "added", active: true },
      ]);
      await settle();
      await save(wrapper);
      await settle();

      const challengeCalls = () => [
        ApiChallengeService.createChallenge.mock.calls,
        ApiChallengeService.updateChallenge.mock.calls,
        ApiChallengeService.deleteChallenge.mock.calls,
      ];
      const once = [
        [["t1", { id: "added", active: true }]],
        [["t1", { id: "kept", active: false }]],
        [["t1", "dropped"]],
      ];
      expect(challengeCalls()).toEqual(once);
      expect(toasts.mock.calls.map(([toast]) => toast.type)).toEqual(["error"]);
      expect(wrapper.vm.hasUnsavedChanges).toBe(true);

      await save(wrapper);
      await settle();
      expect(challengeCalls()).toEqual(once);
      expect(wrapper.vm.hasUnsavedChanges).toBe(false);
    });

    it("creates only the challenges still missing after one was refused", async () => {
      ApiChallengeService.createChallenge
        .mockResolvedValueOnce({ data: { id: "c1" } })
        .mockRejectedValueOnce(new Error("500"))
        .mockResolvedValueOnce({ data: { id: "c2" } });
      const wrapper = await mountPage("webhooks");
      wrapper.vm.onUpdateChallenges([{ label: "eins" }, { label: "zwei" }]);
      await settle();
      await save(wrapper);
      await settle();
      expect(wrapper.vm.hasUnsavedChanges).toBe(true);

      await save(wrapper);
      await settle();
      const created = ApiChallengeService.createChallenge.mock.calls;
      expect(created.map(([, challenge]) => challenge.label)).toEqual([
        "eins",
        "zwei",
        "zwei",
      ]);
      expect(ApiChallengeService.updateChallenge).not.toHaveBeenCalled();
      expect(ApiChallengeService.deleteChallenge).not.toHaveBeenCalled();
      expect(wrapper.vm.verificationChallenges).toEqual([
        { label: "eins", id: "c1" },
        { label: "zwei", id: "c2" },
      ]);
      expect(wrapper.vm.hasUnsavedChanges).toBe(false);
    });
  });

  it("changes and removes a challenge created before under its id", async () => {
    ApiChallengeService.createChallenge
      .mockResolvedValueOnce({ data: { id: "c1" } })
      .mockResolvedValueOnce({ data: { id: "c2" } });
    const wrapper = await mountPage("webhooks");
    wrapper.vm.onUpdateChallenges([{ label: "eins" }, { label: "zwei" }]);
    await settle();
    await save(wrapper);
    await settle();
    expect(wrapper.vm.hasUnsavedChanges).toBe(false);

    const [first] = wrapper.vm.verificationChallenges;
    wrapper.vm.onUpdateChallenges([{ ...first, label: "neu" }]);
    await settle();
    await save(wrapper);
    await settle();
    expect(ApiChallengeService.createChallenge).toHaveBeenCalledTimes(2);
    expect(ApiChallengeService.updateChallenge.mock.calls).toEqual([
      ["t1", { label: "neu", id: "c1" }],
    ]);
    expect(ApiChallengeService.deleteChallenge.mock.calls).toEqual([
      ["t1", "c2"],
    ]);
  });

  it("keeps what is typed on another tab while the save runs as unsaved", async () => {
    const pending = deferred();
    ApiChallengeService.createChallenge.mockReturnValueOnce(pending.promise);
    const wrapper = await mountPage("webhooks");
    await secretInput(wrapper, 0).setValue("first-secret-of-length");
    wrapper.vm.onUpdateChallenges([{ label: "eins" }]);
    await settle();
    await save(wrapper);
    expect(ApiChallengeService.createChallenge).toHaveBeenCalledTimes(1);
    wrapper.vm.onUpdateTenant({ name: "Neustadt" });
    pending.resolve({ data: { id: "c1" } });
    await settle();
    expect(wrapper.vm.hasUnsavedChanges).toBe(true);

    await save(wrapper);
    await settle();
    const calls = ApiTenantService.submitTenant.mock.calls;
    expect(calls.map(([tenant]) => tenant.name)).toEqual([
      "Musterstadt",
      "Neustadt",
    ]);
    // The secret of the first save does not go out once more.
    expect(sentSecrets(1)).toEqual([STORED_SECRET, STORED_SECRET]);
    expect(wrapper.vm.hasUnsavedChanges).toBe(false);
  });

  describe("another tenant chosen while the save runs", () => {
    afterEach(() => {
      chosen.tenantId = "t1";
    });

    async function switchedWhileSaving() {
      const pending = deferred();
      ApiTenantService.submitTenant.mockReturnValueOnce(pending.promise);
      const wrapper = await mountPage("webhooks");
      toasts.mockClear();
      wrapper.vm.onUpdateWebhook({ id: "one", patch: { active: false } });
      wrapper.vm.onUpdateWorkflow({ active: true });
      wrapper.vm.onUpdateChallenges([{ label: "eins" }]);
      await settle();
      await save(wrapper);

      ApiTenantService.getTenant.mockResolvedValue({
        data: { ...storedTenant(), id: "t2", name: "Neustadt" },
      });
      ApiChallengeService.getChallenges.mockResolvedValueOnce({
        data: [{ id: "of-t2", label: "zwei" }],
      });
      chosen.tenantId = "t2";
      await settle();
      return { wrapper, pending };
    }

    function expectPageOfT2(wrapper) {
      expect(wrapper.vm.tenant.name).toBe("Neustadt");
      expect(wrapper.vm.workflow.active).toBe(false);
      expect(wrapper.vm.verificationChallenges).toEqual([
        { id: "of-t2", label: "zwei" },
      ]);
      expect(wrapper.vm.hasUnsavedChanges).toBe(false);
      expect(wrapper.vm.inProgress).toBe(false);
    }

    it("ends the save for its own tenant and leaves the page alone", async () => {
      const { wrapper, pending } = await switchedWhileSaving();
      pending.resolve({ data: {} });
      await settle();

      const [[, tenantOfWorkflow]] =
        ApiWorkflowService.createWorkflow.mock.calls;
      const [[tenantOfChallenge]] =
        ApiChallengeService.createChallenge.mock.calls;
      expect([tenantOfWorkflow, tenantOfChallenge]).toEqual(["t1", "t1"]);
      expectPageOfT2(wrapper);
      const [[toast]] = toasts.mock.calls;
      expect(toast.type).toBe("success");
      expect(toast.message).toContain("Musterstadt");
    });

    it("loads its own tenant, chosen again, once the save is through", async () => {
      const { wrapper, pending } = await switchedWhileSaving();
      ApiTenantService.getTenant.mockClear();
      ApiTenantService.getTenant.mockResolvedValue({
        data: {
          ...storedTenant(),
          applications: [{ ...webhook("one"), active: false }],
        },
      });
      chosen.tenantId = "t1";
      await settle();
      expect(ApiTenantService.getTenant).not.toHaveBeenCalled();

      pending.resolve({ data: {} });
      await settle();
      expect(ApiTenantService.getTenant.mock.calls).toEqual([["t1"]]);
      expect(wrapper.vm.tenant.id).toBe("t1");
      expect(wrapper.vm.webhooks[0].active).toBe(false);
      expect(wrapper.vm.isLoading).toBe(false);
      expect(wrapper.vm.hasUnsavedChanges).toBe(false);
    });

    it("loads only the tenant chosen last while the save runs", async () => {
      const { wrapper, pending } = await switchedWhileSaving();
      chosen.tenantId = "t1";
      await settle();
      ApiChallengeService.getChallenges.mockResolvedValueOnce({
        data: [{ id: "of-t2", label: "zwei" }],
      });
      chosen.tenantId = "t2";
      await settle();
      ApiTenantService.getTenant.mockClear();
      pending.resolve({ data: {} });
      await settle();

      expect(ApiTenantService.getTenant).not.toHaveBeenCalled();
      expectPageOfT2(wrapper);
    });

    it("names the tenant whose save failed", async () => {
      const { wrapper, pending } = await switchedWhileSaving();
      pending.reject(new Error("503"));
      await settle();

      expectPageOfT2(wrapper);
      const [[toast]] = toasts.mock.calls;
      expect(toast.type).toBe("error");
      expect(toast.message).toContain("Musterstadt");
    });
  });

  it("takes no change while a save runs, and takes them again afterwards", async () => {
    const pending = deferred();
    ApiTenantService.submitTenant.mockReturnValue(pending.promise);
    const wrapper = await mountPage("webhooks");
    const controls = () => [
      wrapper.find('[data-test="webhook-add"]'),
      ...wrapper.findAll('[data-test="webhook"] button').wrappers,
      ...wrapper.findAll('[data-test="webhook"] input:not([type="hidden"])')
        .wrappers,
    ];
    const open = () =>
      controls().filter((control) => !control.element.disabled).length;
    expect(open()).toBeGreaterThan(10);

    wrapper.vm.onUpdateTenant({ name: "Neustadt" });
    await settle();
    const saving = save(wrapper);
    await flushPromises();
    expect(ApiTenantService.submitTenant).toHaveBeenCalledTimes(1);
    expect(open()).toBe(0);

    pending.resolve({ data: {} });
    await saving;
    await settle();
    expect(open()).toBeGreaterThan(10);
  });

  it("takes no change of the workflow while a save runs", async () => {
    const pending = deferred();
    ApiWorkflowService.getWorkflow.mockResolvedValueOnce({
      id: "w1",
      active: true,
      states: [
        { id: "s1", name: "Eingegangen", tasks: [], actions: [] },
        { id: "s2", name: "Geprüft", tasks: [], actions: [] },
      ],
      eventStateMapping: {},
    });
    ApiWorkflowService.updateWorkflow.mockReturnValueOnce(pending.promise);
    const wrapper = await mountPage("workflow");
    const tab = wrapper.findComponent({ name: "TenantEditWorkflow" });
    const open = () =>
      tab
        .findAll('button.v-btn, input:not([type="hidden"])')
        .wrappers.filter((control) => !control.element.disabled).length;
    // The switch, „hinzufügen“, four events, and of each status one arrow,
    // „Bearbeiten“ and „Löschen“.
    expect(open()).toBe(12);

    wrapper.vm.onUpdateWorkflow({ active: false });
    await settle();
    const saving = save(wrapper);
    await flushPromises();
    expect(ApiWorkflowService.updateWorkflow).toHaveBeenCalledTimes(1);
    expect(open()).toBe(0);

    pending.resolve({ ...wrapper.vm.workflow });
    await saving;
    await settle();
    expect(open()).toBe(12);
  });

  it("sends a challenge switched right before the save and takes no change meanwhile", async () => {
    const pending = deferred();
    ApiChallengeService.getChallenges.mockResolvedValueOnce({
      data: [{ id: "c1", key: "manualApproval", label: "eins", enabled: true }],
    });
    ApiChallengeService.updateChallenge.mockReturnValueOnce(pending.promise);
    const wrapper = await mountPage("verification");
    const tab = wrapper.findComponent({
      name: "TenantEditVerificationChallenges",
    });
    await tab.find(".v-expansion-panel-header").trigger("click");
    await settle();
    const open = () =>
      tab
        .findAll('button.v-btn, input:not([type="hidden"])')
        .wrappers.filter((control) => !control.element.disabled).length;
    // „hinzufügen“, „Bearbeiten“, „Löschen“ and the switch.
    expect(open()).toBe(4);

    wrapper.vm.onUpdateTenant({ name: "Neustadt" });
    await settle();
    await tab.find('input[role="switch"]').trigger("click");
    await save(wrapper);
    expect(ApiChallengeService.updateChallenge.mock.calls[0][1].enabled).toBe(
      false
    );
    expect(open()).toBe(0);

    pending.resolve({});
    await settle();
    expect(open()).toBe(4);
    expect(wrapper.vm.hasUnsavedChanges).toBe(false);
  });

  it("sends a challenge switched right before another tab is opened and saved", async () => {
    ApiChallengeService.getChallenges.mockResolvedValueOnce({
      data: [{ id: "c1", key: "manualApproval", label: "eins", enabled: true }],
    });
    const wrapper = await mountPage("verification");
    const tab = wrapper.findComponent({
      name: "TenantEditVerificationChallenges",
    });
    await tab.find(".v-expansion-panel-header").trigger("click");
    wrapper.vm.onUpdateTenant({ name: "Neustadt" });
    await settle();
    await tab.find('input[role="switch"]').trigger("click");
    await wrapper
      .findAll(".v-tab")
      .filter((other) => other.text() === "Webhooks")
      .at(0)
      .trigger("click");
    await flushPromises();
    expect(wrapper.vm.verificationChallenges[0].enabled).toBe(true);
    await save(wrapper);
    await settle();

    expect(ApiChallengeService.updateChallenge.mock.calls[0][1].enabled).toBe(
      false
    );
    expect(wrapper.vm.hasUnsavedChanges).toBe(false);
  });

  describe("another tenant chosen while one loads", () => {
    afterEach(() => {
      chosen.tenantId = "t1";
    });

    const tenant2 = { ...storedTenant(), id: "t2", name: "Neustadt" };

    /** The answers per tenant, each given when the test says so. */
    function answersPerTenant(service, method) {
      const answers = { t1: deferred(), t2: deferred() };
      service[method].mockImplementation((id) => answers[id].promise);
      return answers;
    }

    function expectPageOfT2(wrapper) {
      expect(wrapper.vm.tenant.name).toBe("Neustadt");
      expect(wrapper.vm.workflow.id).toBe("of-t2");
      expect(wrapper.vm.verificationChallenges).toEqual([{ id: "of-t2" }]);
      expect(wrapper.vm.isLoading).toBe(false);
      expect(wrapper.vm.hasUnsavedChanges).toBe(false);
    }

    beforeEach(() => {
      ApiWorkflowService.getWorkflow.mockImplementation(async (id) => ({
        id: `of-${id}`,
      }));
      ApiChallengeService.getChallenges.mockImplementation(async (id) => ({
        data: [{ id: `of-${id}` }],
      }));
    });
    afterEach(() => {
      ApiWorkflowService.getWorkflow.mockReset().mockResolvedValue({});
      ApiChallengeService.getChallenges
        .mockReset()
        .mockResolvedValue({ data: [] });
    });

    it("drops the answer for the tenant chosen before", async () => {
      const tenants = answersPerTenant(ApiTenantService, "getTenant");
      const wrapper = await mountPage("webhooks");
      chosen.tenantId = "t2";
      await settle();
      tenants.t2.resolve({ data: tenant2 });
      await settle();
      expectPageOfT2(wrapper);

      tenants.t1.resolve({ data: storedTenant() });
      await settle();
      expectPageOfT2(wrapper);
    });

    it("drops the workflow and the challenges of the tenant chosen before", async () => {
      ApiTenantService.getTenant.mockImplementation(async (id) => ({
        data: id === "t2" ? tenant2 : storedTenant(),
      }));
      const workflows = answersPerTenant(ApiWorkflowService, "getWorkflow");
      const challenges = answersPerTenant(ApiChallengeService, "getChallenges");
      const wrapper = await mountPage("webhooks");
      chosen.tenantId = "t2";
      await settle();
      workflows.t2.resolve({ id: "of-t2" });
      challenges.t2.resolve({ data: [{ id: "of-t2" }] });
      await settle();
      expectPageOfT2(wrapper);

      workflows.t1.resolve({ id: "of-t1" });
      challenges.t1.resolve({ data: [{ id: "of-t1" }] });
      await settle();
      expectPageOfT2(wrapper);
    });

    it("goes on loading when the tenant chosen before is answered first", async () => {
      const tenants = answersPerTenant(ApiTenantService, "getTenant");
      const wrapper = await mountPage("webhooks");
      chosen.tenantId = "t2";
      await settle();
      tenants.t1.resolve({ data: storedTenant() });
      await settle();
      expect(wrapper.vm.isLoading).toBe(true);
      expect(wrapper.vm.tenant.name).toBeUndefined();

      tenants.t2.resolve({ data: tenant2 });
      await settle();
      expectPageOfT2(wrapper);
    });

    it("keeps the tenant chosen when the load before it fails late", async () => {
      const tenants = answersPerTenant(ApiTenantService, "getTenant");
      const wrapper = await mountPage("webhooks");
      chosen.tenantId = "t2";
      await settle();
      tenants.t2.resolve({ data: tenant2 });
      await settle();
      tenants.t1.reject(new Error("503"));
      await settle();

      expectPageOfT2(wrapper);
      expect(wrapper.find('[data-test="tenant-load-failed"]').exists()).toBe(
        false
      );
    });

    it("shows and saves nothing of the previous tenant when the load fails, until it is loaded again", async () => {
      const saveButton = (wrapper) =>
        wrapper.find(".save-bar-btn--primary").element.disabled;
      const wrapper = await mountPage("webhooks");
      expect(wrapper.vm.webhooks.length).toBeGreaterThan(0);
      ApiTenantService.getTenant.mockRejectedValueOnce(new Error("503"));
      chosen.tenantId = "t2";
      await settle();

      expect(wrapper.vm.tenant).toEqual({});
      expect(wrapper.vm.webhooks).toEqual([]);
      expect(wrapper.vm.verificationChallenges).toEqual([]);
      expect(wrapper.vm.isLoading).toBe(false);
      expect(wrapper.vm.hasUnsavedChanges).toBe(false);
      expect(
        wrapper.findComponent({ name: "TenantEditWebhooks" }).exists()
      ).toBe(false);
      expect(saveButton(wrapper)).toBe(true);

      ApiTenantService.getTenant.mockResolvedValueOnce({ data: tenant2 });
      await wrapper
        .find('[data-test="tenant-load-failed"] button')
        .trigger("click");
      await settle();
      expectPageOfT2(wrapper);
      expect(
        wrapper.findComponent({ name: "TenantEditWebhooks" }).exists()
      ).toBe(true);
      wrapper.vm.onUpdateTenant({ name: "Neustadt am See" });
      await settle();
      expect(saveButton(wrapper)).toBe(false);
    });
  });

  describe("a tenant loaded again", () => {
    const failed = (wrapper) =>
      wrapper.find('[data-test="tenant-load-failed"]').exists();

    it.each([
      ["workflow", () => ApiWorkflowService.getWorkflow],
      ["challenges", () => ApiChallengeService.getChallenges],
    ])(
      "says so and saves nothing while its %s cannot be read",
      async (_, read) => {
        const wrapper = await mountPage("webhooks");
        read().mockRejectedValueOnce(new Error("503"));
        await wrapper.vm.fetchTenant();
        await settle();
        expect(failed(wrapper)).toBe(true);
        expect(wrapper.vm.tenant).toEqual({});
        expect(wrapper.find(".save-bar-btn--primary").element.disabled).toBe(
          true
        );

        await wrapper
          .find('[data-test="tenant-load-failed"] button')
          .trigger("click");
        await settle();
        expect(failed(wrapper)).toBe(false);
        expect(wrapper.vm.tenant.id).toBe("t1");
      }
    );

    it("loads without a workflow and without challenges", async () => {
      ApiWorkflowService.getWorkflow.mockResolvedValueOnce("");
      ApiChallengeService.getChallenges.mockResolvedValueOnce({ data: [] });
      const wrapper = await mountPage("webhooks");
      expect(failed(wrapper)).toBe(false);
      expect(wrapper.vm.workflow).toMatchObject({ tenantId: "t1", states: [] });
      expect(wrapper.vm.verificationChallenges).toEqual([]);
    });
  });

  it("offers no save while the tenant loads", async () => {
    const pending = deferred();
    ApiTenantService.getTenant.mockReturnValueOnce(pending.promise);
    const wrapper = await mountPage("webhooks");
    const saveButton = () =>
      wrapper.find(".save-bar-btn--primary").element.disabled;
    expect(saveButton()).toBe(true);
    pending.resolve({ data: storedTenant() });
    await settle();
    wrapper.vm.onUpdateTenant({ name: "Neustadt" });
    await settle();
    expect(saveButton()).toBe(false);
  });

  it("marks the secret a refused save asks for again until it is typed", async () => {
    ApiTenantService.submitTenant.mockRejectedValue(
      lifecycleError(400, "secret_required", {
        missing: [
          {
            type: "webhook",
            id: "two",
            field: "secret",
            reason: "url_changed",
          },
        ],
      })
    );
    const wrapper = await mountPage("webhooks");
    wrapper.vm.onUpdateTenant({ name: "Neustadt" });
    await settle();
    await save(wrapper);

    const marked = () =>
      wrapper
        .findAll('[data-test="webhook"]')
        .wrappers.map((card) => card.text().includes(message));
    const message = wrapper.vm.missingSecrets[0].message;
    expect(marked()).toEqual([false, true]);

    await secretInput(wrapper, 1).setValue("second-secret-of-length");
    await settle();
    expect(marked()).toEqual([false, false]);
  });
});
