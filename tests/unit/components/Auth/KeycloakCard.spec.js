import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Vuex from "vuex";
import { mountComponent } from "@tests/unit/support/mount";
import {
  addressBlacklistedError,
  flushPromises,
} from "@tests/unit/support/api";

const api = vi.hoisted(() => ({
  getPendingSsoUser: vi.fn(async () => ({ email: "a@b.de", name: "A B" })),
  ssoLogin: vi.fn(async () => ({ user: {}, permissions: {} })),
  startSsoLogin: vi.fn(),
  ssoRegister: vi.fn(),
}));
const mode = vi.hoisted(() => ({ bff: true }));
/** keycloak-js after the identity provider has answered (direct transport). */
const keycloak = vi.hoisted(() => ({
  setConfig: vi.fn(),
  login: vi.fn(async () => {}),
  logout: vi.fn(async () => {}),
  getValidToken: vi.fn(async () => "kc-token"),
  isAuthenticated: true,
  tokenParsed: { email: "a@b.de", given_name: "A", family_name: "B" },
}));

/** The BFF has led back from the identity provider; the user has no account. */
const REGISTER_STEP = { flow: "register", ticket: "ticket-1" };

/** The admin UI is served under a base path, as in production. */
const BASE = "/admin";

vi.mock("@/services/api/ApiAuthService", () => ({ default: api }));
vi.mock("@/services/auth/authMode", () => ({ isBffAuthMode: () => mode.bff }));
vi.mock("@/services/KeycloakService", () => ({ default: keycloak }));

import KeycloakCard from "@/components/Auth/KeycloakCard.vue";

let push;
let nextUrl;
let setNextUrl;

/**
 * Mounts the card on the BFF registration step (the IdP has answered, the
 * user has no account). The router knows every path except the ones listed.
 */
function mountCard(unmatched = [], query = REGISTER_STEP) {
  const store = new Vuex.Store({
    modules: {
      instance: {
        namespaced: true,
        getters: { instance: () => ({ applications: [{ id: "keycloak" }] }) },
      },
      authStore: {
        namespaced: true,
        actions: {
          getNextUrl: () => nextUrl,
          setNextUrl: (context, value) => {
            setNextUrl(value);
            nextUrl = value;
          },
        },
      },
      toasts: { namespaced: true, actions: { add: vi.fn() } },
      user: { namespaced: true, actions: { update: vi.fn() } },
    },
  });

  return mountComponent(KeycloakCard, {
    store,
    mocks: {
      $router: {
        push,
        resolve: (path) => ({
          href: `${BASE}${path}`,
          route: { matched: unmatched.includes(path) ? [] : [{}] },
        }),
      },
      $route: { query },
    },
  });
}

/** The buttons with the label: `exists()` tells whether there is one. */
function buttonLabelled(wrapper, label) {
  return wrapper.findAll("button").filter((b) => b.text() === label);
}

async function click(wrapper, label) {
  await flushPromises();
  await buttonLabelled(wrapper, label).trigger("click");
  await flushPromises();
}

beforeEach(() => {
  vi.stubEnv("BASE_URL", `${BASE}/`);
  push = vi.fn();
  nextUrl = null;
  setNextUrl = vi.fn();
  mode.bff = true;
  api.startSsoLogin.mockClear();
  api.ssoLogin.mockClear();
  keycloak.login.mockClear();
  keycloak.logout.mockClear();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("KeycloakCard — the return target on the way to the identity provider", () => {
  it("hands the page that asked for the login to the BFF", async () => {
    nextUrl = "/onboarding";
    mountCard([], {});
    await flushPromises();

    expect(api.startSsoLogin).toHaveBeenCalledWith("/admin/onboarding");
  });

  it("hands the BFF no off-site target", async () => {
    nextUrl = "https://evil.example/";
    mountCard([], {});
    await flushPromises();

    expect(api.startSsoLogin).toHaveBeenCalledTimes(1);
    expect(api.startSsoLogin).not.toHaveBeenCalledWith("https://evil.example/");
  });

  it("hands the BFF no path the router does not know", async () => {
    nextUrl = "/nowhere";
    mountCard(["/nowhere"], {});
    await flushPromises();

    expect(api.startSsoLogin).toHaveBeenCalledTimes(1);
    expect(api.startSsoLogin).not.toHaveBeenCalledWith("/nowhere");
  });
});

describe("KeycloakCard — no confirmation of an account over the BFF", () => {
  it("shows the registration with consent without an account", async () => {
    const wrapper = mountCard();
    await flushPromises();

    expect(wrapper.text()).toContain("Willkommen, A B.");
    expect(buttonLabelled(wrapper, "Registrieren").exists()).toBe(true);
    expect(buttonLabelled(wrapper, "Anmelden").exists()).toBe(false);
    expect(buttonLabelled(wrapper, "Benutzer wechseln").exists()).toBe(false);
  });

  it("starts the login anew on a confirmation step from before", async () => {
    const wrapper = mountCard([], { flow: "confirm", ticket: "ticket-1" });
    await flushPromises();

    expect(api.startSsoLogin).toHaveBeenCalledTimes(1);
    expect(api.ssoLogin).not.toHaveBeenCalled();
    expect(buttonLabelled(wrapper, "Anmelden").exists()).toBe(false);
    expect(buttonLabelled(wrapper, "Benutzer wechseln").exists()).toBe(false);
  });
});

/** keycloak-js has answered; the card signs the account in by itself. */
async function signedInDirectly(unmatched = []) {
  mode.bff = false;
  const wrapper = mountCard(unmatched, {});
  await flushPromises();
  return wrapper;
}

describe("KeycloakCard — an account on the direct transport", () => {
  it("signs in without a confirmation", async () => {
    const wrapper = await signedInDirectly();

    expect(api.ssoLogin).toHaveBeenCalledWith("kc-token");
    expect(buttonLabelled(wrapper, "Anmelden").exists()).toBe(false);
    expect(buttonLabelled(wrapper, "Benutzer wechseln").exists()).toBe(false);
  });

  it("offers the registration with consent without an account", async () => {
    const notFound = new Error("Request failed with status code 404");
    notFound.response = { status: 404 };
    api.ssoLogin.mockRejectedValueOnce(notFound);

    const wrapper = await signedInDirectly();

    expect(buttonLabelled(wrapper, "Registrieren").exists()).toBe(true);
    expect(push).not.toHaveBeenCalled();
  });
});

describe("KeycloakCard — where sign-in leads on the direct transport", () => {
  it("returns to the page that asked for the login, query included", async () => {
    nextUrl = "/bookings/abc?tenant=t";

    await signedInDirectly();

    expect(push).toHaveBeenCalledWith("/bookings/abc?tenant=t");
    expect(setNextUrl).toHaveBeenLastCalledWith(null);
  });

  it("opens the dashboard when nothing asked for the login", async () => {
    await signedInDirectly();

    expect(push).toHaveBeenCalledWith({ name: "dashboard" });
  });

  it("refuses an off-site target and opens the dashboard instead", async () => {
    nextUrl = "https://evil.example/";

    await signedInDirectly();

    expect(push).toHaveBeenCalledWith({ name: "dashboard" });
    expect(push).not.toHaveBeenCalledWith("https://evil.example/");
    expect(setNextUrl).toHaveBeenLastCalledWith(null);
  });

  it("refuses a path the router does not know", async () => {
    nextUrl = "/nowhere";

    await signedInDirectly(["/nowhere"]);

    expect(push).toHaveBeenCalledWith({ name: "dashboard" });
    expect(push).not.toHaveBeenCalledWith("/nowhere");
  });
});

describe("KeycloakCard — the Rücksprungadressen on the direct transport", () => {
  /** The card is opened again with whatever the address bar carries. */
  function openedAt(href) {
    vi.stubGlobal("location", { origin: "https://booking.example.de", href });
  }

  it("signs in to the SSO sign-in page, never to the current address", async () => {
    mode.bff = false;
    openedAt("https://booking.example.de/admin/login/sso?code=c&state=s");
    mountCard([], {});
    await flushPromises();

    expect(keycloak.login).toHaveBeenCalledWith(
      "https://booking.example.de/admin/login/sso"
    );
  });
});

describe("KeycloakCard — where the back button leads", () => {
  it("returns to the page that asked for the login", async () => {
    nextUrl = "/bookings/abc?tenant=t";
    const wrapper = mountCard();

    await click(wrapper, "Zurück");

    expect(push).toHaveBeenCalledWith("/bookings/abc?tenant=t");
    expect(setNextUrl).toHaveBeenLastCalledWith(null);
  });

  it("goes back to the login when nothing asked for it", async () => {
    const wrapper = mountCard();

    await click(wrapper, "Zurück");

    expect(push).toHaveBeenCalledWith({ name: "login" });
  });

  it("refuses an off-site target and goes back to the login instead", async () => {
    nextUrl = "//evil.example/";
    const wrapper = mountCard();

    await click(wrapper, "Zurück");

    expect(push).toHaveBeenCalledWith({ name: "login" });
    expect(push).not.toHaveBeenCalledWith("//evil.example/");
    expect(setNextUrl).toHaveBeenLastCalledWith(null);
  });
});

/**
 * An address on the blacklist: `sso/signup`
 * answers `409` with the checkout's refusal and the instance's mail address.
 * The card keeps the message instead of „Registrierung fehlgeschlagen“, and
 * offers no second signup.
 */
describe("KeycloakCard — an address on the blacklist", () => {
  async function signUp(query) {
    const wrapper = mountCard([], query);
    await click(wrapper, "Registrieren");
    return wrapper;
  }

  beforeEach(() => {
    api.ssoRegister.mockReset();
  });

  it("keeps the message with the instance's mail address over the BFF", async () => {
    api.ssoRegister.mockRejectedValue(
      addressBlacklistedError("betrieb@example.test")
    );

    const wrapper = await signUp(REGISTER_STEP);

    const notice = wrapper.find("[data-test='address-blacklisted']");
    expect(notice.text()).toContain("Registrierung nicht möglich");
    expect(notice.text()).toContain(
      "Mit dieser E-Mail-Adresse ist keine Registrierung möglich."
    );
    expect(notice.find("a").attributes("href")).toBe(
      "mailto:betrieb@example.test"
    );
    expect(wrapper.text()).not.toContain("Registrierung fehlgeschlagen");
    expect(
      wrapper.findAll("button").filter((b) => b.text() === "Registrieren")
        .length
    ).toBe(0);
  });

  it("names the operator of the offer on the direct transport", async () => {
    mode.bff = false;
    const notFound = new Error("Request failed with status code 404");
    notFound.response = { status: 404 };
    api.ssoLogin.mockRejectedValueOnce(notFound);
    api.ssoRegister.mockRejectedValue(addressBlacklistedError(""));
    const wrapper = await signedInDirectly();

    await click(wrapper, "Registrieren");

    const notice = wrapper.find("[data-test='address-blacklisted']");
    expect(notice.text()).toContain("an den Betreiber dieses Angebots");
    expect(notice.find("a").exists()).toBe(false);
    expect(wrapper.text()).not.toContain("Registrierung fehlgeschlagen");
  });
});

/**
 * ECCdigital/tickets#1479: an account has the e-mail, which the identity
 * provider did not confirm. The backend refuses the signup with 403
 * `EMAIL_NOT_VERIFIED` and creates no account; the card leads to the login,
 * which asks to confirm the e-mail first.
 */
describe("KeycloakCard — an e-mail the identity provider did not confirm", () => {
  function emailNotVerified() {
    const error = new Error("Request failed with status code 403");
    error.response = {
      status: 403,
      data: { success: false, code: "EMAIL_NOT_VERIFIED" },
    };
    return error;
  }

  const TO_THE_NOTICE = {
    name: "login",
    query: { error: "email_not_verified" },
  };

  beforeEach(() => {
    api.ssoRegister.mockReset();
  });

  it("leads the registration over the BFF to the login with the notice", async () => {
    api.ssoRegister.mockRejectedValue(emailNotVerified());
    const wrapper = mountCard();

    await click(wrapper, "Registrieren");

    expect(push).toHaveBeenCalledWith(TO_THE_NOTICE);
    expect(wrapper.text()).not.toContain("Registrierung fehlgeschlagen");
  });

  it("leads the sign-in on the direct transport to the login with the notice", async () => {
    api.ssoLogin.mockRejectedValueOnce(emailNotVerified());

    const wrapper = await signedInDirectly();

    expect(push).toHaveBeenCalledWith(TO_THE_NOTICE);
    expect(buttonLabelled(wrapper, "Registrieren").exists()).toBe(false);
  });

  it("keeps the return target on the way to the login", async () => {
    nextUrl = "/bookings/abc?tenant=t";
    api.ssoLogin.mockRejectedValueOnce(emailNotVerified());

    await signedInDirectly();

    expect(push).toHaveBeenCalledWith({
      name: "login",
      query: { error: "email_not_verified", next: "/bookings/abc?tenant=t" },
    });
  });
});
