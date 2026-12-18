import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import axios from "axios";
import { flushPromises } from "@tests/unit/support/api";

/**
 * The start of the Admin UI after a browser restart (ECCdigital/tickets#334):
 * the local storage still holds the tenant and the user, the session storage
 * is empty. Every start runs the real `main.js` with router, store and auth
 * transport; only the network, keycloak-js and the pages are doubles.
 */

const keycloak = vi.hoisted(() => ({ signedIn: false }));

vi.mock("keycloak-js", () => ({
  default: class {
    async init() {
      this.authenticated = keycloak.signedIn;
      this.token = keycloak.signedIn ? "kc-token" : undefined;
      this.refreshToken = keycloak.signedIn ? "kc-refresh" : undefined;
      return keycloak.signedIn;
    }
    async updateToken() {
      return false;
    }
  },
}));
// Its ESM build writes to the module namespace, which only webpack allows.
vi.mock("vue-axios", () => ({ default: { install() {} } }));
vi.mock("@/views/Coupons.vue", () => ({
  default: {
    name: "Coupons",
    render(h) {
      return h("div", { attrs: { "data-test": "tenant-page" } });
    },
  },
}));

const TENANT_PAGE = "/coupons?seite=2";
const EXPIRED = "Sitzung abgelaufen";

const originalLocation = window.location;
const originalAdapter = axios.defaults.adapter;

/**
 * What the server knows: whether the session lives and the memberships; and
 * the path that a gateway answers with 502, if any.
 */
let server;
let redirects;
let tenantPageSeen;
let observer;

function signInPayload() {
  return {
    user: { id: "mitglied@example.org" },
    permissions: {
      allowCreateTenant: false,
      tenants: server.memberOf.map((tenantId) => ({
        tenantId,
        isOwner: true,
        adminInterfaces: ["coupons"],
      })),
    },
  };
}

const unauthorized = { status: 401, data: {} };

function answer({ url }) {
  const bff = process.env.VUE_APP_AUTH_MODE === "bff";
  if (server.unreachable && url.endsWith(server.unreachable)) {
    return { status: 502, data: {} };
  }
  if (url.endsWith("api/instances/public")) {
    return {
      status: 200,
      data: { applications: [{ id: "keycloak", active: true }] },
    };
  }
  if (url.endsWith("auth/me")) {
    if (!server.sessionAlive) return unauthorized;
    return {
      status: 200,
      data: bff ? { success: true, data: signInPayload() } : signInPayload(),
    };
  }
  if (url.endsWith("auth/sso/verify")) {
    return { status: 200, data: { success: true, ...signInPayload() } };
  }
  if (url.endsWith("auth/refresh")) return unauthorized;
  if (url.endsWith("auth/login") || url.endsWith("auth/signin")) {
    server.sessionAlive = true;
    return {
      status: 200,
      data: bff
        ? { success: true, data: signInPayload() }
        : { accessToken: "new", refreshToken: "new", ...signInPayload() },
    };
  }
  if (url.endsWith("card-methods")) return { status: 200, data: {} };
  return { status: 200, data: [] };
}

async function network(config) {
  const response = { headers: {}, config, ...answer(config) };
  if (response.status < 400) return response;
  const error = new Error(`Request failed with ${response.status}`);
  throw Object.assign(error, { config, response });
}

/** Loads the app in a fresh document at the address, as the browser does. */
async function load(address) {
  const { pathname, search } = new URL(address, originalLocation.origin);
  window.history.replaceState(null, "", address);
  Object.defineProperty(window, "location", {
    configurable: true,
    writable: true,
    value: {
      ...Object.fromEntries(
        ["origin", "protocol", "host", "hostname", "port"].map((key) => [
          key,
          originalLocation[key],
        ])
      ),
      href: `${originalLocation.origin}${address}`,
      hash: "",
      pathname,
      search,
      replace: (url) => redirects.push(url),
    },
  });
  document.body.innerHTML = '<div data-app><div id="app"></div></div>';
  vi.resetModules();
  // Vite cannot resolve the router's lazy views in subfolders, webpack can.
  const { default: router } = await import("@/router");
  const login = router.getRoutes().find(({ name }) => name === "login");
  login.components.default = (await import("@/views/Auth/Login.vue")).default;
  await import("@/main");
  await vi.waitFor(() =>
    expect(document.querySelector(".v-application")).not.toBeNull()
  );
  await settle();
}

async function settle() {
  for (let i = 0; i < 10; i += 1) await flushPromises();
}

/** Opens the address and follows every hard redirect with a fresh load. */
async function start(address) {
  await load(address);
  const follow = redirects.splice(0)[0];
  if (follow) await start(follow);
}

/** Signs in through the form of the login page. */
async function signInAgain() {
  const type = (selector, value) => {
    const input = document.querySelector(selector);
    input.value = value;
    input.dispatchEvent(new Event("input"));
  };
  type("input[type=email]", "mitglied@example.org");
  type("input[type=password]", "secret");
  await settle();
  document.querySelector("form").dispatchEvent(new Event("submit"));
  await settle();
}

const onTenantPage = () => !!document.querySelector("[data-test=tenant-page]");
const currentTenant = () => localStorage.getItem("currentTenantId");
const pageText = () => document.body.textContent;
const onLogin = () => !!document.querySelector("input[type=password]");
const currentAddress = () =>
  originalLocation.pathname + originalLocation.search;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  redirects = [];
  server = { sessionAlive: false, memberOf: ["first", "coaching"] };
  keycloak.signedIn = false;
  axios.defaults.adapter = network;
  // Apps of earlier loads stay in memory: none may hear another's session end,
  // nor end the current one when its poll of the session comes round.
  vi.stubGlobal("BroadcastChannel", undefined);
  vi.stubGlobal("setInterval", () => 0);

  localStorage.setItem("currentTenantId", "coaching");
  localStorage.setItem("user", JSON.stringify(signInPayload()));

  tenantPageSeen = false;
  observer = new MutationObserver(() => {
    tenantPageSeen ||= !!document.querySelector("[data-test=tenant-page]");
  });
  observer.observe(document, { subtree: true, childList: true });
});

afterEach(() => {
  observer.disconnect();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  axios.defaults.adapter = originalAdapter;
  Object.defineProperty(window, "location", {
    configurable: true,
    writable: true,
    value: originalLocation,
  });
});

const MODES = {
  BFF: () => vi.stubEnv("VUE_APP_AUTH_MODE", "bff"),
  // „Continue where you left off“ brings the session storage back as well.
  "BFF, tab restored by the browser": () => {
    vi.stubEnv("VUE_APP_AUTH_MODE", "bff");
    sessionStorage.setItem("bffAuthSession", "1");
  },
  "direct, local login": () => {
    localStorage.setItem("authType", "local");
    localStorage.setItem("accessToken", "old");
    localStorage.setItem("refreshToken", "old");
  },
  "direct, Keycloak": () => {
    localStorage.setItem("authType", "keycloak");
    localStorage.setItem(
      "kcTokens",
      JSON.stringify({ token: "old", refreshToken: "old", idToken: "old" })
    );
  },
};

describe.each(Object.entries(MODES))(
  "start after a browser restart (%s)",
  // Every start evaluates the whole app anew.
  { timeout: 60000 },
  (_, signedInBefore) => {
    beforeEach(() => signedInBefore());

    it("shows the login with the expired-session hint, never the tenant", async () => {
      await start(TENANT_PAGE);

      expect(onLogin()).toBe(true);
      expect(currentAddress()).toBe(
        `/login?next=${encodeURIComponent(TENANT_PAGE)}`
      );
      expect(pageText()).toContain(EXPIRED);
      expect(tenantPageSeen).toBe(false);
    });

    it("shows the hint on the way from the root to the login, too", async () => {
      await start("/");

      expect(onLogin()).toBe(true);
      expect(currentAddress()).toBe("/login");
      expect(pageText()).toContain(EXPIRED);
    });

    it("shows the hint on the public entry to a person who was signed in", async () => {
      await start("/onboarding");

      expect(onLogin()).toBe(true);
      expect(currentAddress()).toBe("/login?next=%2Fonboarding");
      expect(pageText()).toContain(EXPIRED);
    });

    it("returns to the last page in the last tenant after the login", async () => {
      await start(TENANT_PAGE);
      await signInAgain();

      expect(onTenantPage()).toBe(true);
      expect(currentAddress()).toBe(TENANT_PAGE);
      expect(currentTenant()).toBe("coaching");
    });

    it("returns in the first tenant when the membership of the last one is gone", async () => {
      await start(TENANT_PAGE);
      server.memberOf = ["first"];
      await signInAgain();

      expect(onTenantPage()).toBe(true);
      expect(currentAddress()).toBe(TENANT_PAGE);
      expect(currentTenant()).toBe("first");
    });

    it("opens the tenant without a login while the session is valid", async () => {
      server.sessionAlive = true;
      keycloak.signedIn = true;

      await start(TENANT_PAGE);

      expect(onTenantPage()).toBe(true);
      expect(currentAddress()).toBe(TENANT_PAGE);
      expect(currentTenant()).toBe("coaching");
      expect(pageText()).not.toContain(EXPIRED);
    });
  }
);

describe.each(["bff", "direct"])(
  "start without ever having signed in (%s)",
  { timeout: 60000 },
  (mode) => {
    beforeEach(() => {
      vi.stubEnv("VUE_APP_AUTH_MODE", mode);
      localStorage.clear();
    });

    it.each([
      ["the root", "/", "/login"],
      ["the public entry", "/onboarding", "/login?next=%2Fonboarding"],
    ])(
      "leads from %s to the login without an expired-session hint",
      async (_, entry, login) => {
        await start(entry);

        expect(onLogin()).toBe(true);
        expect(currentAddress()).toBe(login);
        expect(pageText()).not.toContain(EXPIRED);
      }
    );
  }
);

/**
 * A gateway error says nothing about the session (ECCdigital/tickets#334). The
 * way to the login stays, but the login must not call the session expired.
 */
describe(
  "start while the session cannot be checked",
  { timeout: 60000 },
  () => {
    let logged;

    beforeEach(() => {
      logged = vi.spyOn(console, "error").mockImplementation(() => {});
    });

    const loggedStatus = () =>
      logged.mock.calls.flat().map((value) => value?.response?.status);

    it.each(["/", TENANT_PAGE])(
      "does not call the session expired after a 502 of /auth/me (BFF, %s)",
      async (entry) => {
        MODES.BFF();
        server.sessionAlive = true;
        server.unreachable = "auth/me";

        await start(entry);

        expect(onLogin()).toBe(true);
        expect(pageText()).not.toContain(EXPIRED);
        expect(loggedStatus()).toContain(502);
      }
    );

    it.each(["/", TENANT_PAGE])(
      "does not call the session expired after a 502 of the renewal (direct, %s)",
      async (entry) => {
        MODES["direct, local login"]();
        server.unreachable = "auth/refresh";

        await start(entry);

        expect(onLogin()).toBe(true);
        expect(pageText()).not.toContain(EXPIRED);
      }
    );

    it("does not call the session expired on the public entry after a 502 (direct)", async () => {
      MODES["direct, local login"]();
      server.unreachable = "auth/me";

      await start("/onboarding");

      expect(onLogin()).toBe(true);
      expect(pageText()).not.toContain(EXPIRED);
    });

    it("logs a 502 of /auth/me at the root (direct)", async () => {
      MODES["direct, local login"]();
      server.unreachable = "auth/me";

      await start("/");

      expect(onLogin()).toBe(true);
      expect(pageText()).not.toContain(EXPIRED);
      expect(loggedStatus()).toContain(502);
    });
  }
);
