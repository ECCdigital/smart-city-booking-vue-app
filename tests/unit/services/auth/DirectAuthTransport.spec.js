import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import DirectAuthTransport from "@/services/auth/DirectAuthTransport";
import keycloakService from "@/services/KeycloakService";

vi.mock("@/services/KeycloakService", () => ({
  default: { getValidToken: vi.fn() },
}));

const originalLocation = window.location;
let navigations;

/** Puts the tab on the given in-app URL and records where it is sent. */
function locatedAt(pathname, search = "") {
  navigations = [];
  const location = {
    pathname,
    search,
    replace: (url) => navigations.push(url),
  };
  Object.defineProperty(location, "href", {
    get: () => `${pathname}${search}`,
    set: (url) => {
      navigations.push(url);
    },
  });
  Object.defineProperty(window, "location", {
    configurable: true,
    writable: true,
    value: location,
  });
}

function unauthorized(url) {
  const error = new Error("Request failed with status code 401");
  error.config = { url, headers: {} };
  error.response = { status: 401, data: {} };
  return error;
}

/** Signed in with local tokens whose renewal fails. */
function localSessionWithDeadRefresh() {
  const transport = new DirectAuthTransport();
  transport.bindClient(vi.fn());
  transport.setTokens("expired-access", "expired-refresh");
  vi.spyOn(transport, "refresh").mockRejectedValue(new Error("refresh 401"));
  return transport;
}

/** Signed in through keycloak-js whose renewal fails. */
function keycloakSessionWithDeadRefresh() {
  const transport = new DirectAuthTransport();
  transport.bindClient(vi.fn());
  transport.setKeycloakAuth();
  // keycloak-js failing to renew: `getValidToken` answers without a token
  keycloakService.getValidToken.mockResolvedValue(null);
  return transport;
}

/** What the login page says that the redirect loads, in a fresh document. */
async function loginTellsExpiredSession() {
  vi.resetModules();
  const loginPage = await import("@/services/auth/sessionSync");
  return loginPage.takeSessionExpiredHint();
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  Object.defineProperty(window, "location", {
    configurable: true,
    writable: true,
    value: originalLocation,
  });
});

/**
 * Direct mode ends a session whose renewal failed as BFF mode does
 * (ECCdigital/tickets#110): a public path such as the checkout only drops the
 * session and carries on anonymously, an internal page goes to the login with
 * itself as `next`, so the person lands back there after signing in.
 */
describe.each([
  ["local tokens", localSessionWithDeadRefresh],
  ["Keycloak", keycloakSessionWithDeadRefresh],
])(
  "DirectAuthTransport.onResponseError after a failed renewal (%s)",
  (_, signedIn) => {
    it("sends an internal page to the login with itself as next", async () => {
      locatedAt("/bookings/abc", "?tenant=t");
      const transport = signedIn();

      await expect(
        transport.onResponseError(unauthorized("api/t/bookings"))
      ).rejects.toThrow();

      expect(navigations).toEqual([
        "/login?next=%2Fbookings%2Fabc%3Ftenant%3Dt",
      ]);
      expect(transport.getAuthType()).toBeNull();
      expect(localStorage.getItem("authType")).toBeNull();
    });

    it("stays on the public checkout and drops the session", async () => {
      locatedAt("/checkout", "?id=room-1&tenant=t");
      const transport = signedIn();

      await expect(
        transport.onResponseError(unauthorized("auth/me"))
      ).rejects.toThrow();

      expect(navigations).toEqual([]);
      expect(transport.isAuthenticated()).toBe(false);
      expect(localStorage.getItem("accessToken")).toBeNull();
      expect(localStorage.getItem("refreshToken")).toBeNull();
      expect(localStorage.getItem("authType")).toBeNull();
    });
  }
);

describe("DirectAuthTransport.onResponseError with requests waiting on a failed renewal", () => {
  it("rejects every request that waited for the renewal", async () => {
    // On a public path the page stays, so a waiting request must settle
    // instead of hanging for good.
    locatedAt("/checkout", "?id=room-1&tenant=t");
    const transport = new DirectAuthTransport();
    const client = vi.fn();
    transport.bindClient(client);
    transport.setTokens("expired-access", "expired-refresh");
    let failRefresh;
    vi.spyOn(transport, "refresh").mockReturnValue(
      new Promise((_, reject) => {
        failRefresh = () => reject(new Error("refresh 401"));
      })
    );

    const first = transport.onResponseError(unauthorized("auth/me"));
    const waiting = transport.onResponseError(
      unauthorized("api/t/bookables/public/room-1")
    );
    failRefresh();

    await expect(first).rejects.toThrow();
    await expect(waiting).rejects.toThrow();
    expect(client).not.toHaveBeenCalled();
    expect(navigations).toEqual([]);
  });
});

describe("DirectAuthTransport — what the login says after a renewal answered with 401", () => {
  function expiredLocalSession() {
    const transport = localSessionWithDeadRefresh();
    transport.refresh.mockRejectedValue(unauthorized("auth/refresh"));
    const fail = (url) => transport.onResponseError(unauthorized(url));
    transport.bindClient({ get: fail, post: fail });
    return transport;
  }

  it("names the expired session when a page asked for data", async () => {
    locatedAt("/bookings");

    await expect(expiredLocalSession().me()).rejects.toThrow();

    expect(await loginTellsExpiredSession()).toBe(true);
  });

  it("stays silent when the person was signing out", async () => {
    locatedAt("/bookings");
    const transport = expiredLocalSession();

    await transport.logout();

    expect(transport.isAuthenticated()).toBe(false);
    expect(await loginTellsExpiredSession()).toBe(false);
  });
});
