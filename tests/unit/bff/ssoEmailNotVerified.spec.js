// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  UNVERIFIED_SSO_TOKEN,
  cookiesSet,
  ssoCallback,
  startBff,
} from "@tests/unit/support/bff";

/**
 * ECCdigital/tickets#1479: the backend binds an account by its e-mail only
 * when the identity provider confirmed it, else it refuses with 403
 * `EMAIL_NOT_VERIFIED`. The BFF then leads to the login, which asks to
 * confirm the e-mail first; the silent check stays signed out.
 */

const TARGET = "/admin/bookings/abc?tenant=t";

let bff;

beforeEach(async () => {
  bff = await startBff({
    BFF_PUBLIC_PATH: "/admin/api",
    ADMIN_SPA_BASE_PATH: "/admin",
  });
});

afterEach(async () => {
  await bff?.close();
  bff = null;
});

describe("GET /auth/sso/callback — e-mail not confirmed", () => {
  it("leads the login by hand to the login with the notice, without a session", async () => {
    const response = await ssoCallback(bff, {
      target: TARGET,
      code: UNVERIFIED_SSO_TOKEN,
    });

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(
      "/admin/login?error=email_not_verified&next=%2Fbookings%2Fabc%3Ftenant%3Dt"
    );
    expect(cookiesSet(response)).not.toHaveProperty("access-token");
    expect(cookiesSet(response)).not.toHaveProperty("kc-pending-token");
  });

  it("names no return target for the start page", async () => {
    const response = await ssoCallback(bff, {
      target: "/admin/",
      code: UNVERIFIED_SSO_TOKEN,
    });

    expect(response.headers.get("location")).toBe(
      "/admin/login?error=email_not_verified"
    );
  });

  it("leaves the silent check signed out, back at the target", async () => {
    const response = await ssoCallback(bff, {
      start: "silent-check",
      target: TARGET,
      code: UNVERIFIED_SSO_TOKEN,
    });

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(TARGET);
    expect(cookiesSet(response)).not.toHaveProperty("access-token");
  });
});

describe("POST /auth/sso/register — e-mail not confirmed", () => {
  it("hands the backend's code on, creating no session", async () => {
    const response = await fetch(`${bff.url}/auth/sso/register`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `kc-pending-token=${UNVERIFIED_SSO_TOKEN}`,
      },
      body: JSON.stringify({}),
    });

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({
      success: false,
      code: "EMAIL_NOT_VERIFIED",
    });
    expect(cookiesSet(response)).not.toHaveProperty("access-token");
    expect(bff.backendRequests.map((r) => r.path)).not.toContain(
      "/auth/sso/signin"
    );
  });
});
