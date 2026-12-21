import { beforeEach, describe, expect, it, vi } from "vitest";
import { mountComponent } from "@tests/unit/support/mount";
import { flushPromises } from "@tests/unit/support/api";
import { deferred } from "@tests/unit/support/deferred";

vi.mock("@/services/api/ApiTenantService", () => ({
  default: { getDomainEventTypes: vi.fn() },
}));

import ApiTenantService from "@/services/api/ApiTenantService";
import TenantEditWebhooks from "@/components/Tenant/Edit/TenantEditWebhooks.vue";

const CATALOGUE = {
  types: [
    { type: "booking.requested", related: ["groupBookingId", "bookableIds"] },
    { type: "booking.committed", related: ["groupBookingId", "bookableIds"] },
    { type: "payment.received", related: [] },
  ],
  patterns: ["*", "booking.*", "payment.*"],
};

const stored = {
  type: "webhook",
  id: "portal",
  title: "Portal",
  active: true,
  url: "https://portal.example.org/hooks",
  secret: "__stored_secret__",
  events: ["booking.*"],
};

async function mountTab(webhooks = [stored]) {
  const tenant = { id: "t-1", applications: [{ ...stored }] };
  const wrapper = mountComponent(TenantEditWebhooks, {
    propsData: { tenant, webhooks },
  });
  await flushPromises();
  return wrapper;
}

const lastEmitted = (wrapper) => wrapper.emitted("update:webhooks").at(-1)[0];

beforeEach(() => {
  vi.clearAllMocks();
  ApiTenantService.getDomainEventTypes.mockResolvedValue(CATALOGUE);
});

describe("TenantEditWebhooks", () => {
  it("offers the events of the backend's catalogue, a new type included", async () => {
    const wrapper = await mountTab();

    expect(ApiTenantService.getDomainEventTypes).toHaveBeenCalledWith("t-1");
    const items = wrapper.vm.eventItems;
    expect(items.map((i) => i.value)).toEqual([
      "*",
      "booking.*",
      "payment.*",
      "booking.requested",
      "booking.committed",
      "payment.received",
    ]);
    expect(items[0].text).toBe("Alle Ereignisse");
    expect(items[1].text).toBe("Alle Ereignisse: Buchung");
    expect(items[3].text).toBe("Buchung angefragt (booking.requested)");
    // a type the admin UI has no words for is shown as the backend names it
    expect(items[5].text).toBe("payment.received");
  });

  it("keeps a stored choice visible when the catalogue cannot be read", async () => {
    ApiTenantService.getDomainEventTypes.mockRejectedValue(new Error("404"));
    const wrapper = await mountTab();

    expect(
      wrapper.find('[data-test="webhook-catalogue-unavailable"]').exists()
    ).toBe(true);
    expect(wrapper.vm.eventItems.map((i) => i.value)).toEqual(["booking.*"]);
  });

  it("shows the catalogue of the tenant it shows now, whatever answers last", async () => {
    const answers = { "t-1": deferred(), "t-2": deferred(), "t-3": deferred() };
    ApiTenantService.getDomainEventTypes.mockImplementation(
      (id) => answers[id].promise
    );
    const wrapper = await mountTab();
    await wrapper.setProps({ tenant: { id: "t-2", applications: [] } });
    await wrapper.setProps({ tenant: { id: "t-3", applications: [] } });

    answers["t-3"].resolve(CATALOGUE);
    await flushPromises();
    answers["t-1"].resolve({ types: [], patterns: ["old.*"] });
    answers["t-2"].reject(new Error("404"));
    await flushPromises();

    expect(wrapper.vm.catalogue).toEqual(CATALOGUE);
    expect(
      wrapper.find('[data-test="webhook-catalogue-unavailable"]').exists()
    ).toBe(false);
  });

  it("offers no event of the tenant shown before while the next one loads", async () => {
    const wrapper = await mountTab();
    expect(wrapper.vm.eventItems).toHaveLength(6);

    ApiTenantService.getDomainEventTypes.mockReturnValue(deferred().promise);
    await wrapper.setProps({
      tenant: { id: "t-2", applications: [] },
      webhooks: [],
    });

    expect(wrapper.vm.eventItems).toEqual([]);
  });

  it("takes the newest answer for a tenant shown a second time", async () => {
    const answers = [deferred(), deferred(), deferred()];
    answers.forEach(({ promise }) =>
      ApiTenantService.getDomainEventTypes.mockReturnValueOnce(promise)
    );
    const wrapper = await mountTab();
    await wrapper.setProps({ tenant: { id: "t-2", applications: [] } });
    await wrapper.setProps({ tenant: { id: "t-1", applications: [] } });

    answers[2].resolve(CATALOGUE);
    await flushPromises();
    answers[0].reject(new Error("503"));
    await flushPromises();

    expect(wrapper.vm.catalogue).toEqual(CATALOGUE);
    expect(wrapper.vm.catalogueUnavailable).toBe(false);
  });

  it("hands on a change with the webhook's id alone, not the whole list", async () => {
    const wrapper = await mountTab();

    await wrapper.find('[data-test="webhook-title"]').setValue("Portal Nord");

    expect(wrapper.emitted("update:webhook")).toEqual([
      [{ id: "portal", patch: { title: "Portal Nord" } }],
    ]);
    expect(wrapper.emitted("update:webhooks")).toBeUndefined();
  });

  it("adds an empty, active webhook with an id of its own", async () => {
    const wrapper = await mountTab([]);
    expect(wrapper.find('[data-test="webhook-empty"]').exists()).toBe(true);

    await wrapper.find('[data-test="webhook-add"]').trigger("click");

    const [added] = lastEmitted(wrapper);
    expect(added).toMatchObject({
      type: "webhook",
      active: true,
      url: "",
      secret: "",
      events: [],
    });
    expect(added.id).toMatch(/^webhook-[0-9a-f]{8}$/);
  });

  it("removes a webhook", async () => {
    const wrapper = await mountTab();

    await wrapper.find('[data-test="webhook-remove"]').trigger("click");

    expect(lastEmitted(wrapper)).toEqual([]);
  });

  it("finds a webhook with a stored secret valid, though its input is empty", async () => {
    const wrapper = await mountTab();

    expect(await wrapper.vm.validate()).toBe(true);
  });

  it("checks address, secret and events like the backend", async () => {
    const wrapper = await mountTab();
    const urlRules = wrapper.vm.urlRules();
    const check = (rules, v) => rules.map((r) => r(v)).find((r) => r !== true);

    expect(check(urlRules, "http://portal.example.org")).toMatch(/https/);
    expect(check(urlRules, "https://portal.example.org")).toBeUndefined();

    const secret = (value, webhook = stored) =>
      check(wrapper.vm.secretRules({ ...webhook, secret: value }));
    expect(secret("__stored_secret__")).toBeUndefined();
    expect(secret("")).toMatch(/Pflichtfeld/);
    expect(secret("too-short")).toMatch(/16 bis 256/);
    expect(secret("a-secret-of-enough-length")).toBeUndefined();

    // the stored secret is bound to the address it was given for
    const moved = { ...stored, url: "https://new.example.org" };
    expect(secret("__stored_secret__", moved)).toMatch(/neu eingeben/);

    expect(check(wrapper.vm.eventRules(), [])).toMatch(/Mindestens/);
  });
});
