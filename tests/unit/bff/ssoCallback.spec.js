// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SSO_ACCOUNT_TOKEN, startBff } from "@tests/unit/support/bff";

const ORIGIN = "http://localhost:8080";

/** The page that asked for the login, with the router base. */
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
 * The login by hand up to Keycloak's answer: `/auth/sso/login` hands out the
 * state, Keycloak leads back to the callback with `code`.
 */
async function callbackByHand(code) {
  const login = await fetch(
    `${bff.url}/auth/sso/login?redirect=${encodeURIComponent(TARGET)}`,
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

/** The cookies a response sets, by name, with their values. */
function cookiesSet(response) {
  return Object.fromEntries(
    response.headers.getSetCookie().map((line) => {
      const [pair] = line.split(";");
      const at = pair.indexOf("=");
      return [pair.slice(0, at), decodeURIComponent(pair.slice(at + 1))];
    })
  );
}

describe("GET /auth/sso/callback — the login by hand", () => {
  it("signs an account in at once and leads to the target", async () => {
    const response = await callbackByHand(SSO_ACCOUNT_TOKEN);

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(TARGET);
    const cookies = cookiesSet(response);
    expect(cookies["access-token"]).toBe(SSO_ACCOUNT_TOKEN);
    expect(cookies["refresh-token"]).toBe(`refresh-${SSO_ACCOUNT_TOKEN}`);
    expect(cookies["auth-type"]).toBe("keycloak");
  });

  it("keeps nothing pending for a confirmation of an account", async () => {
    const response = await callbackByHand(SSO_ACCOUNT_TOKEN);

    expect(response.headers.get("location")).not.toContain("ticket=");
    expect(cookiesSet(response)).not.toHaveProperty("kc-pending-token");
  });

  it("leads to the registration without an account, the token pending", async () => {
    const response = await callbackByHand("token-without-account");

    expect(response.status).toBe(302);
    const location = new URL(response.headers.get("location"), ORIGIN);
    expect(location.pathname).toBe("/admin/login/sso");
    expect(location.searchParams.get("flow")).toBe("register");
    expect(cookiesSet(response)).not.toHaveProperty("access-token");

    const pending = await fetch(
      `${bff.url}/auth/sso/pending-user?ticket=${encodeURIComponent(
        location.searchParams.get("ticket")
      )}`
    );
    expect(pending.status).toBe(200);
  });
});
