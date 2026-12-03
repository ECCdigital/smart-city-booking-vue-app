// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import { startBff } from "@tests/unit/support/bff";

// `kc_idp_hint` of the instance (ECCdigital/tickets#1480): only the BFF's
// silent check sends it to Keycloak, the login by click never does.

const PATHS = {
  BFF_PUBLIC_PATH: "/admin/api",
  ADMIN_SPA_BASE_PATH: "/admin",
};

let bff;

afterEach(async () => {
  await bff?.close();
  bff = null;
});

/** The query of the address at Keycloak the route sends the browser to. */
async function keycloakQueryOf(route) {
  const response = await fetch(`${bff.url}/auth/sso/${route}`, {
    redirect: "manual",
  });
  expect(response.status).toBe(302);
  const location = new URL(response.headers.get("location"));
  expect(location.pathname).toBe(
    "/keycloak/realms/biletado/protocol/openid-connect/auth"
  );
  return location.searchParams;
}

describe("GET /auth/sso/silent-check", () => {
  it("sends the instance's kc_idp_hint with prompt=none", async () => {
    bff = await startBff(PATHS, { keycloak: { kcIdpHint: "Guben" } });

    const query = await keycloakQueryOf("silent-check");

    expect(query.get("prompt")).toBe("none");
    expect(query.get("kc_idp_hint")).toBe("Guben");
  });

  it.each([
    ["without the field", {}],
    ["with an empty field", { kcIdpHint: "" }],
  ])("sends no kc_idp_hint for an instance %s", async (_label, keycloak) => {
    bff = await startBff(PATHS, { keycloak });

    const query = await keycloakQueryOf("silent-check");

    expect(query.get("prompt")).toBe("none");
    expect(query.has("kc_idp_hint")).toBe(false);
  });
});

describe("GET /auth/sso/login", () => {
  it("never sends kc_idp_hint, even when the instance has one", async () => {
    bff = await startBff(PATHS, { keycloak: { kcIdpHint: "Guben" } });

    const query = await keycloakQueryOf("login");

    expect(query.has("kc_idp_hint")).toBe(false);
    expect(query.has("prompt")).toBe(false);
  });
});
