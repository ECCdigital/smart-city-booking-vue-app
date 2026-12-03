// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { UNVERIFIED_SSO_TOKEN, startBff } from "@tests/unit/support/bff";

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

const edge = {
  "X-Forwarded-Proto": "http",
  "X-Forwarded-Host": "localhost:8080",
};

/**
 * A login up to Keycloak's answer: `start` (`login` by hand or
 * `silent-check`) hands out the state, Keycloak leads back with `code`.
 */
async function callback(start, code) {
  const login = await fetch(
    `${bff.url}/auth/sso/${start}?redirect=${encodeURIComponent(TARGET)}`,
    { headers: edge, redirect: "manual" }
  );
  const state = new URL(login.headers.get("location")).searchParams.get(
    "state"
  );
  return fetch(
    `${bff.url}/auth/sso/callback?code=${encodeURIComponent(
      code
    )}&state=${encodeURIComponent(state)}`,
    { headers: edge, redirect: "manual" }
  );
}

/** The names of the cookies a response sets with a value. */
function cookiesSet(response) {
  return response.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .filter((pair) => pair.slice(pair.indexOf("=") + 1) !== "")
    .map((pair) => pair.slice(0, pair.indexOf("=")));
}

describe("GET /auth/sso/callback — e-mail not confirmed", () => {
  it("leads the login by hand to the login with the notice, without a session", async () => {
    const response = await callback("login", UNVERIFIED_SSO_TOKEN);

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(
      "/admin/login?error=email_not_verified"
    );
    expect(cookiesSet(response)).not.toContain("access-token");
    expect(cookiesSet(response)).not.toContain("kc-pending-token");
  });

  it("leaves the silent check signed out, back at the target", async () => {
    const response = await callback("silent-check", UNVERIFIED_SSO_TOKEN);

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(TARGET);
    expect(cookiesSet(response)).not.toContain("access-token");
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
    expect(cookiesSet(response)).not.toContain("access-token");
    expect(bff.backendRequests.map((r) => r.path)).not.toContain(
      "/auth/sso/signin"
    );
  });
});
