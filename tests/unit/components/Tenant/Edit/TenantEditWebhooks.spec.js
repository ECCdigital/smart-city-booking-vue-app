import { beforeEach, describe, expect, it, vi } from "vitest";
import { mountComponent } from "@tests/unit/support/mount";
import { flushPromises } from "@tests/unit/support/api";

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
