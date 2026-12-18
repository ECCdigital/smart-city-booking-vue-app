import { beforeEach, describe, expect, it, vi } from "vitest";
import { needsNoSignIn } from "@/services/auth/sessionSync";

vi.mock("@/services/api/ApiClientService", () => ({
  default: { clearTokens: vi.fn() },
}));
vi.mock("@/store/index", () => ({
  default: { dispatch: vi.fn(async () => {}) },
}));

let replace;

/** Puts the tab on the given in-app URL before the session ends. */
function locatedAt(pathname, search = "") {
  replace = vi.fn();
  Object.defineProperty(window, "location", {
    configurable: true,
    writable: true,
    value: { pathname, search, replace },
  });
}

/**
 * `endAdminSession` debounces itself for two seconds, so every test gets a
 * fresh module instance.
 */
async function endAdminSession(options) {
  vi.resetModules();
  const sessionSync = await import("@/services/auth/sessionSync");
  return sessionSync.endAdminSession(options);
}

beforeEach(() => {
  sessionStorage.clear();
});

describe("endAdminSession — where the login sends the user afterwards", () => {
  it("returns to the page the session ended on, query included", async () => {
    locatedAt("/bookings/abc", "?tenant=t");

    await endAdminSession({ redirect: true });

    expect(replace).toHaveBeenCalledWith(
      "/login?next=%2Fbookings%2Fabc%3Ftenant%3Dt"
    );
  });

  it("returns to a page without a query as it is", async () => {
    locatedAt("/bookings");

    await endAdminSession({ redirect: true });

    expect(replace).toHaveBeenCalledWith("/login?next=%2Fbookings");
  });

  it("prefers the page the caller names over the address bar", async () => {
    // Inside a navigation guard the address bar still shows the route the
    // user came from; the middleware hands over where they were going.
    locatedAt("/bookings");

    await endAdminSession({ redirect: true, next: "/bookings/abc?tenant=t" });

    expect(replace).toHaveBeenCalledWith(
      "/login?next=%2Fbookings%2Fabc%3Ftenant%3Dt"
    );
  });

  it("stays put on the login page itself", async () => {
    locatedAt("/login", "?next=%2Fbookings");

    await endAdminSession({ redirect: true });

    expect(replace).not.toHaveBeenCalled();
  });

  it("stays put on another public auth path", async () => {
    locatedAt("/auth/invitation/xyz");

    await endAdminSession({ redirect: true });

    expect(replace).not.toHaveBeenCalled();
  });

  it("does not redirect when asked not to", async () => {
    locatedAt("/bookings/abc", "?tenant=t");

    await endAdminSession({ redirect: false });

    expect(replace).not.toHaveBeenCalled();
  });
});

describe("needsNoSignIn", () => {
  it.each([
    "/booking/request-reject/stadthalle",
    "/booking/verify-reject/stadthalle",
  ])("keeps the key in the address of %s out of a sign-in", (path) => {
    expect(needsNoSignIn(path)).toBe(true);
  });

  it.each(["/", "/bookings", "/booking/status/stadthalle", "/checkout"])(
    "leaves %s to the silent sign-in",
    (path) => {
      expect(needsNoSignIn(path)).toBe(false);
    }
  );
});

describe("takeSessionExpiredHint — what the login says about the session", () => {
  /** The module as the document that the redirect loads evaluates it. */
  async function loginPage() {
    vi.resetModules();
    return import("@/services/auth/sessionSync");
  }

  it("tells the login page once that the session expired", async () => {
    locatedAt("/bookings");
    await endAdminSession({ expired: true });

    const { takeSessionExpiredHint } = await loginPage();

    expect(takeSessionExpiredHint()).toBe(true);
    expect(takeSessionExpiredHint()).toBe(false);
  });

  it("stays silent when the session ended otherwise, e.g. by signing out in another tab", async () => {
    locatedAt("/bookings");
    await endAdminSession();

    const { takeSessionExpiredHint } = await loginPage();

    expect(takeSessionExpiredHint()).toBe(false);
  });

  it("keeps the hint for the login page while the old document is still running", async () => {
    locatedAt("/bookings");
    const leaving = await loginPage();
    leaving.leaveInternalPageForLogin({ expired: true });

    expect(leaving.takeSessionExpiredHint()).toBe(false);
    expect((await loginPage()).takeSessionExpiredHint()).toBe(true);
  });

  it("leaves no hint behind on a public path, which stays open", async () => {
    locatedAt("/checkout");
    await endAdminSession({ expired: true });

    expect((await loginPage()).takeSessionExpiredHint()).toBe(false);
  });
});
