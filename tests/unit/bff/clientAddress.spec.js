// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import {
  SSO_ACCOUNT_TOKEN,
  startBff,
  VALID_ACCESS_TOKEN,
} from "@tests/unit/support/bff";

/** The visitor, as the edge proxy saw the connection. */
const VISITOR = "203.0.113.7";

/**
 * `X-Forwarded-For` as it reaches the BFF behind the edge proxy and nginx:
 * an address the browser made up, the one the edge saw, the edge's own.
 */
const FORGED_CHAIN = `198.51.100.10, ${VISITOR}, 172.18.0.2`;

let bff;

afterEach(async () => {
  await bff?.close();
  bff = null;
});

function call(method, path, { cookie, body } = {}) {
  return fetch(`${bff.url}${path}`, {
    method,
    redirect: "manual",
    headers: {
      "X-Forwarded-For": FORGED_CHAIN,
      ...(cookie ? { Cookie: cookie } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}

/** The calls the API got, each as `METHOD path` with the address it carries. */
function seenByApi() {
  return bff.backendRequests
    .filter(({ path }) => !path.startsWith("/keycloak/"))
    .map(({ method, path, forwardedFor }) => [
      `${method} ${path}`,
      forwardedFor,
    ]);
}

/**
 * The backend counts its limits per IP against this address
 * (ECCdigital/tickets#1512), so it has to be the visitor's on every call.
 */
describe("X-Forwarded-For to the API — the visitor, not an address the browser made up", () => {
  const session = `access-token=${VALID_ACCESS_TOKEN}`;
  const card = { appId: "library-card", publicId: "4711", secret: "1234" };

  it.each([
    [
      "POST",
      "/auth/login",
      { body: { id: "erika@example.de", password: "geheim" } },
      ["POST /auth/signin"],
    ],
    ["POST", "/auth/signup", { body: {} }, ["POST /auth/signup"]],
    [
      "POST",
      "/auth/resend-verification",
      { body: {} },
      ["POST /auth/resend-verification"],
    ],
    ["POST", "/auth/card/signin", { body: card }, ["POST /auth/card/signin"]],
    ["POST", "/auth/card/signup", { body: card }, ["POST /auth/card/signup"]],
    [
      "POST",
      "/auth/forgot-password",
      { body: { id: "erika@example.de" } },
      ["POST /auth/forgot-password"],
    ],
    [
      "POST",
      "/auth/reset-password",
      { body: {} },
      ["POST /auth/reset-password"],
    ],
    [
      "POST",
      "/auth/resetpassword",
      { body: {}, cookie: session },
      ["POST /auth/resetpassword"],
    ],
    [
      "POST",
      "/auth/refresh",
      { cookie: "refresh-token=spent" },
      ["POST /auth/refresh"],
    ],
    [
      "GET",
      "/auth/me",
      { cookie: "access-token=expired; refresh-token=spent" },
      ["GET /auth/me", "POST /auth/refresh"],
    ],
    ["GET", "/auth/sso/addresses", { cookie: session }, ["GET /auth/me"]],
    ["GET", "/auth/sso/login?redirect=/", {}, ["GET /api/instances/public"]],
    [
      "GET",
      `/auth/sso/callback?code=${SSO_ACCOUNT_TOKEN}&state=a-state`,
      {
        cookie:
          "kc-state=a-state; kc-code-verifier=a-verifier; kc-redirect-uri=http%3A%2F%2Flocalhost%2Fcallback",
      },
      ["GET /api/instances/public", "POST /auth/sso/signin"],
    ],
    [
      "POST",
      "/auth/logout",
      { cookie: "auth-type=keycloak; refresh-token=a-refresh-token" },
      ["GET /api/instances/public"],
    ],
    [
      "POST",
      "/auth/sso/register",
      { body: {}, cookie: `kc-pending-token=${SSO_ACCOUNT_TOKEN}` },
      ["POST /auth/sso/signup", "POST /auth/sso/signin"],
    ],
  ])("%s %s", async (method, path, request, calls) => {
    bff = await startBff();

    await call(method, path, request);

    expect(seenByApi()).toEqual(calls.map((name) => [name, VISITOR]));
  });

  it.each([
    ["GET", "/api/tenant-a/bookings"],
    ["POST", "/api/tenant-a/bookings"],
    ["GET", "/api/instances/public"],
  ])("%s %s through the proxy", async (method, path) => {
    bff = await startBff();

    await call(method, path, { cookie: session });

    expect(seenByApi()).toEqual([[`${method} ${path}`, VISITOR]]);
  });
});
