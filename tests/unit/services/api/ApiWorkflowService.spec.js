import { beforeEach, describe, expect, it, vi } from "vitest";
import ApiWorkflowService from "@/services/api/ApiWorkflowService";

vi.mock("@/store", () => ({
  default: { getters: { "tenants/currentTenantId": "t1" } },
}));

describe("ApiWorkflowService.getWorkflow", () => {
  beforeEach(() => {
    vi.stubGlobal("ApiClient", { get: vi.fn() });
  });

  it("answers empty for a tenant without a workflow", async () => {
    ApiClient.get.mockResolvedValue({ data: "" });
    expect(await ApiWorkflowService.getWorkflow("t2")).toBe("");
    expect(ApiClient.get).toHaveBeenCalledWith("api/t2/workflow");
  });

  it("throws where the workflow could not be read", async () => {
    ApiClient.get.mockRejectedValue(new Error("503"));
    await expect(ApiWorkflowService.getWorkflow()).rejects.toThrow("503");
  });
});
