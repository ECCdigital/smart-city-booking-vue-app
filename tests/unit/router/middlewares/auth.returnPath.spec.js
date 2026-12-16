import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import axios from "axios";
import _ from "lodash";
import { flushPromises } from "@tests/unit/support/api";
import { deferred } from "@tests/unit/support/deferred";

/**
 * Where the login leads back to when the session turns out expired during a
 * navigation (ECCdigital/tickets#296). The guard runs with the real auth
 * transports; only the network and keycloak-js are doubles.
 */

vi.mock("@/services/KeycloakService", () => ({
  // keycloak-js failing to renew: `getValidToken` answers without a token
  default: { getValidToken: vi.fn(async () => null) },
}));

// The app shell puts lodash on `window`; the store reads it from there.
window._ = _;

const TARGET = {
  name: "coupons",
  fullPath: "/coupons?seite=2",
  meta: { requiresAuth: true },
};
const LOGIN_TO_TARGET = "/login?next=%2Fcoupons%3Fseite%3D2";
const LOGIN_TO_CURRENT_PAGE = "/login?next=%2Fbookings";

/** `auth/me` of a live session, in the envelope of the BFF and without it. */
const SIGN_IN = { user: { id: "mitglied" }, permissions: { tenants: [] } };
const SESSION = { success: true, data: SIGN_IN, ...SIGN_IN };

const MODES = {
  BFF: () => {
    vi.stubEnv("VUE_APP_AUTH_MODE", "bff");
    sessionStorage.setItem("bffAuthSession", "1");
  },
  "direct, local login": () => {
    localStorage.setItem("authType", "local");
    localStorage.setItem("accessToken", "expired");
    localStorage.setItem("refreshToken", "expired");
  },
  "direct, Keycloak": () => {
    localStorage.setItem("authType", "keycloak");
  },
};

const originalLocation = window.location;
const originalAdapter = axios.defaults.adapter;

let redirects;
/** Answers a request by its url; everything else is a 401. */
let answers;

/** Puts the tab on the given in-app path and records where it is sent. */
function locatedAt(pathname) {
  redirects = [];
  Object.defineProperty(window, "location", {
    configurable: true,
    writable: true,
    value: { pathname, search: "", replace: (url) => redirects.push(url) },
  });
}

async function network(config) {
  const answer = answers[config.url];
  if (answer) return { status: 200, headers: {}, config, data: await answer };
  const error = new Error("Request failed with status code 401");
  throw Object.assign(error, { config, response: { status: 401, data: {} } });
}

/** The guard and the API client of a freshly loaded app. */
async function loadApp() {
  vi.resetModules();
  const { requiresAuth } = await import("@/router/middlewares/auth");
  const { default: ApiClient } = await import(
    "@/services/api/ApiClientService"
  );
  return { requiresAuth, ApiClient };
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  answers = {};
  axios.defaults.adapter = network;
  locatedAt("/bookings");
});

afterEach(() => {
  vi.unstubAllEnvs();
  axios.defaults.adapter = originalAdapter;
  Object.defineProperty(window, "location", {
    configurable: true,
    writable: true,
    value: originalLocation,
  });
});

describe.each(Object.entries(MODES))(
  "requiresAuth — return path of an expired session (%s)",
  (_, signedIn) => {
    beforeEach(() => signedIn());

    it("leads back to the page the user was going to, query included", async () => {
      const { requiresAuth } = await loadApp();

      await requiresAuth({ to: TARGET, next: vi.fn() });

      expect(redirects).toEqual([LOGIN_TO_TARGET]);
    });

    it("does so when a request of the page being left finds out first", async () => {
      const { requiresAuth, ApiClient } = await loadApp();
      answers["auth/me"] = deferred().promise;

      requiresAuth({ to: TARGET, next: vi.fn() });
      await expect(ApiClient.get("api/t/bookings")).rejects.toThrow();

      expect(redirects).toEqual([LOGIN_TO_TARGET]);
    });

    it("leads back to the page of the latest navigation", async () => {
      const { requiresAuth, ApiClient } = await loadApp();
      const firstCheck = deferred();
      answers["auth/me"] = firstCheck.promise;
      const first = requiresAuth({
        to: { ...TARGET, fullPath: "/rooms" },
        next: vi.fn(),
      });
      await flushPromises();
      answers["auth/me"] = deferred().promise;
      requiresAuth({ to: TARGET, next: vi.fn() });
      firstCheck.resolve(SESSION);
      await first;

      await expect(ApiClient.get("api/t/bookings")).rejects.toThrow();

      expect(redirects).toEqual([LOGIN_TO_TARGET]);
    });

    it("leads back to the current page once the navigation is checked", async () => {
      const { requiresAuth, ApiClient } = await loadApp();
      answers["auth/me"] = SESSION;
      const next = vi.fn();
      await requiresAuth({ to: TARGET, next });
      expect(next).toHaveBeenCalledWith();

      await expect(ApiClient.get("api/t/bookings")).rejects.toThrow();

      expect(redirects).toEqual([LOGIN_TO_CURRENT_PAGE]);
    });

    it("reloads no public page such as the checkout", async () => {
      locatedAt("/checkout");
      const { requiresAuth } = await loadApp();

      await requiresAuth({ to: TARGET, next: vi.fn() });

      expect(redirects).toEqual([]);
    });
  }
);
