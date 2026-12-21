// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { KEYCLOAK, startBff } from "@tests/unit/support/bff";

const ENV = {
  BFF_PUBLIC_PATH: "/admin/api",
  ADMIN_SPA_BASE_PATH: "/admin",
  PUBLIC_ORIGIN: "https://booking.example.de",
};

let bff;

afterEach(async () => {
  await bff?.close();
  bff = null;
  vi.restoreAllMocks();
});

/** The silent check of a browser at `host`, for the page it had opened. */
function silentCheck(host, target = "/admin/coupons?seite=2") {
  return fetch(
    `${bff.url}/auth/sso/silent-check?redirect=${encodeURIComponent(target)}`,
    {
      redirect: "manual",
      headers: { "X-Forwarded-Proto": "https", "X-Forwarded-Host": host },
    }
  );
}

// The Admin UI starts the check by itself (ECCdigital/tickets#1466): whoever
// opens a page must never end up on a JSON answer of the BFF.
describe("GET /auth/sso/silent-check", () => {
  it("asks Keycloak without a prompt", async () => {
    bff = await startBff(ENV);

    const response = await silentCheck("booking.example.de");

    expect(response.status).toBe(302);
    const target = new URL(response.headers.get("location"));
    expect(target.pathname).toBe(
      `/keycloak/realms/${KEYCLOAK.realm}/protocol/openid-connect/auth`
    );
    expect(target.searchParams.get("prompt")).toBe("none");
    expect(target.searchParams.get("redirect_uri")).toBe(
      "https://booking.example.de/admin/api/auth/sso/callback"
    );
  });

  it("leads back to the page from an Adresse outside the allowlist", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    bff = await startBff(ENV);

    const response = await silentCheck("foreign.example.de");

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/admin/coupons?seite=2");
    expect(warn).toHaveBeenCalledWith(
      "SSO silent-check rejected:",
      expect.any(String)
    );
  });

  // Browsers read "/\\host" as "//host".
  it.each(["//evil.example", "/\\evil.example", "https://evil.example"])(
    "never leads to another host (%s)",
    async (target) => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      bff = await startBff(ENV);

      const rejected = await silentCheck("foreign.example.de", target);
      expect(rejected.headers.get("location")).toBe("/admin/");

      const asked = await silentCheck("booking.example.de", target);
      const state = new URL(asked.headers.get("location")).searchParams.get(
        "state"
      );
      const back = await fetch(
        `${bff.url}/auth/sso/callback?error=login_required&state=${state}`,
        { redirect: "manual" }
      );
      expect(back.headers.get("location")).toBe("/admin/");
    }
  );
});
