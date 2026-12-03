// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import { UNREACHABLE_API, startBff } from "@tests/unit/support/bff";

let bff;

afterEach(async () => {
  await bff?.close();
  bff = null;
});

describe("POST /auth/sso/confirm and /register — the API cannot be reached", () => {
  it.each([["/auth/sso/confirm"], ["/auth/sso/register"]])(
    "%s answers 502, not 500",
    async (path) => {
      bff = await startBff({ API_BASE_URL: UNREACHABLE_API });

      const response = await fetch(`${bff.url}${path}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: "kc-pending-token=a-pending-sso-token",
        },
        body: JSON.stringify({}),
      });

      expect(response.status).toBe(502);
      expect(await response.json()).toEqual({
        success: false,
        message: "Bad gateway",
      });
    }
  );
});
