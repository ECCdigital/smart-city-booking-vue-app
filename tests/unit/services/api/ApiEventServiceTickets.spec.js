import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/store", () => ({
  default: { getters: { "tenants/currentTenantId": "t1" } },
}));

const ApiEventService = (await import("@/services/api/ApiEventService"))
  .default;

/** The tickets of an event come from the event (`event.tickets`). */
describe("ApiEventService.getTickets", () => {
  beforeEach(() => {
    global.ApiClient = { get: vi.fn().mockResolvedValue({ data: [] }) };
  });

  afterEach(() => {
    delete global.ApiClient;
  });

  it("asks the event's tickets of the current tenant", async () => {
    await ApiEventService.getTickets("e1");

    expect(global.ApiClient.get).toHaveBeenCalledWith(
      "api/t1/events/e1/tickets"
    );
  });

  it("asks them of the tenant named", async () => {
    await ApiEventService.getTickets("e1", "t2");

    expect(global.ApiClient.get).toHaveBeenCalledWith(
      "api/t2/events/e1/tickets"
    );
  });
});
