/**
 * Cross-tab / cross-app (same origin) session sync with Storefront.
 * HttpOnly cookie changes are invisible to JS — we broadcast logout and
 * re-validate on focus when the Admin session looks active.
 *
 * Uses BroadcastChannel + localStorage `storage` events (other tabs only).
 * Keys must match Storefront `app/utils/sharedAuthSync.ts`.
 */

import { checkedNavigationTarget } from "./checkedNavigation";

export const SHARED_AUTH_CHANNEL = "scb-shared-auth";
export const MSG_SESSION_ENDED = "session-ended";
export const STORAGE_SESSION_ENDED_KEY = "scb-shared-auth-ended";

/**
 * Set for the login page that the redirect loads; gone once it was read.
 * Of the Admin UI alone, the Storefront does not know it.
 */
const SESSION_EXPIRED_HINT_KEY = "sessionExpiredHint";

/** Set when a session ended; read and removed by the login page. */
const JUST_LOGGED_OUT_KEY = "bffJustLoggedOut";

/** Set once the BFF's silent check is spent for this tab. */
const SILENT_SSO_CHECKED_KEY = "bffSilentSsoChecked";

let channel = null;
let endingSession = false;
let leavingForLogin = false;

function getChannel() {
  if (
    typeof window === "undefined" ||
    typeof BroadcastChannel === "undefined"
  ) {
    return null;
  }
  if (!channel) {
    channel = new BroadcastChannel(SHARED_AUTH_CHANNEL);
  }
  return channel;
}

/** Strip router publicPath / BASE_URL so public-route checks match app paths. */
export function stripBasePath(pathname = "") {
  const path = pathname || "";
  const base = (process.env.BASE_URL || "/").replace(/\/$/, "");
  if (base && base !== "/" && path.startsWith(base)) {
    const stripped = path.slice(base.length);
    if (!stripped) return "/";
    return stripped.startsWith("/") ? stripped : `/${stripped}`;
  }
  return path;
}

/**
 * Unauthenticated entry paths — must not force a login redirect when cookies
 * are absent (cold /auth/me 401 during bootstrap).
 */
const PUBLIC_AUTH_PATH_PATTERNS = [
  /^\/login(?:\/|$)/,
  /^\/register(?:\/|$)/,
  /^\/welcome(?:\/|$)/,
  /^\/checkout(?:\/|$)/,
  /^\/password(?:\/|$)/,
  /^\/email\/verify(?:\/|$)/,
  /^\/auth\/invitation(?:\/|$)/,
  /^\/auth\/card(?:\/|$)/,
  /^\/booking\//,
  /^\/payment\/redirection(?:\/|$)/,
  /^\/sso\//,
];

export function isPublicAuthPath(pathname = window.location.pathname) {
  const path = stripBasePath(pathname);
  return PUBLIC_AUTH_PATH_PATTERNS.some((re) => re.test(path));
}

export function isAdminLoginPath(pathname = window.location.pathname) {
  return /\/login(?:\/|$)/.test(stripBasePath(pathname) || "");
}

/**
 * Pages of a cancellation link: the key in their address opens them without a
 * sign-in. It stays out of a silent one, which would hand the address on.
 */
export function needsNoSignIn(pathname = window.location.pathname) {
  return /^\/booking\/(?:request|verify)-reject(?:\/|$)/.test(
    stripBasePath(pathname)
  );
}

/**
 * Notes something for the next document of this tab.
 * @returns {boolean} `false` when the storage is full: nothing that ends a
 *   session may stop at that
 */
function noteInTab(key) {
  try {
    sessionStorage.setItem(key, "1");
    return true;
  } catch (error) {
    console.error(`Failed to note "${key}" in the session storage:`, error);
    return false;
  }
}

/**
 * Notes that the session ended in this tab: the login skips its look for a
 * shared session once, and no silent check signs the person in again.
 */
export function noteSessionEnd() {
  noteInTab(JUST_LOGGED_OUT_KEY);
  spendSilentSsoCheck();
}

/**
 * Spends the silent check of this tab: it runs once, so a person without a
 * session in Keycloak does not loop, and not after a sign-out, which it
 * would undo.
 * @returns {boolean} `false` when it could not be noted. No check may start
 *   then: it would run again on every return.
 */
export function spendSilentSsoCheck() {
  return noteInTab(SILENT_SSO_CHECKED_KEY);
}

export function isSilentSsoCheckSpent() {
  return sessionStorage.getItem(SILENT_SSO_CHECKED_KEY) === "1";
}

export function broadcastSessionEnded() {
  try {
    getChannel()?.postMessage({ type: MSG_SESSION_ENDED });
  } catch {
    // ignore
  }
  try {
    localStorage.setItem(STORAGE_SESSION_ENDED_KEY, String(Date.now()));
  } catch {
    // ignore
  }
}

/**
 * `?next=` for the login redirect so the user lands back where they were
 * going: the target the caller names, else that of the navigation being
 * checked (`checkSessionFor`), else the current location, with the router
 * publicPath stripped because `Login.vue` pushes the value onto the router,
 * which speaks app paths. The app root carries nothing: login falls back to
 * the dashboard anyway.
 * @param {string} [next] app path incl. query
 */
function loginReturnQuery(next) {
  const target =
    next ||
    checkedNavigationTarget() ||
    `${stripBasePath(window.location.pathname)}${window.location.search || ""}`;
  if (!target || target === "/") return "";
  return `?next=${encodeURIComponent(target)}`;
}

/**
 * Whether the failed request says that the session is over. A gateway or
 * network error leaves that open.
 */
export function isSessionExpiredError(error) {
  return error?.response?.status === 401;
}

/**
 * Leave an internal page for the login, which returns to `next` afterwards.
 * A public path such as the checkout stays where it is, anonymously. Both
 * transports end a dead session through here.
 * @param {{ next?: string, expired?: boolean }} [options] `next`: app path
 *   incl. query; by default the target of the navigation being checked, else
 *   the current path; `expired`: the login says that the session expired. A
 *   toast added here would go down with this document.
 */
export function leaveInternalPageForLogin({ next, expired = false } = {}) {
  if (isPublicAuthPath()) return;
  leavingForLogin = true;
  if (expired) {
    noteInTab(SESSION_EXPIRED_HINT_KEY);
  }
  const base = (process.env.BASE_URL || "/").replace(/\/$/, "");
  window.location.replace(`${base}/login${loginReturnQuery(next)}`);
}

/**
 * Whether the login page has to say that the session expired; true only once.
 * The document being left may still mount the login through the router and
 * must not take the hint from the one that replaces it.
 */
export function takeSessionExpiredHint() {
  if (leavingForLogin) return false;
  const expired = sessionStorage.getItem(SESSION_EXPIRED_HINT_KEY) === "1";
  sessionStorage.removeItem(SESSION_EXPIRED_HINT_KEY);
  return expired;
}

/**
 * Clear client auth state and hard-redirect to login when needed.
 * Redirect is synchronous so bootstrap cannot keep mounting the SPA.
 * @param {{ redirect?: boolean, next?: string, expired?: boolean }} [options]
 *   `next` and `expired` as for `leaveInternalPageForLogin`
 */
export async function endAdminSession({
  redirect = true,
  next,
  expired = false,
} = {}) {
  if (endingSession) return;
  endingSession = true;

  try {
    noteSessionEnd();
    sessionStorage.removeItem("bffAuthSession");
    try {
      localStorage.removeItem("user");
    } catch {
      // ignore
    }

    // Redirect first — do not wait on dynamic imports / store cleanup
    if (redirect && typeof window !== "undefined") {
      leaveInternalPageForLogin({ next, expired });
    }

    broadcastSessionEnded();

    try {
      const ApiClientService = (await import("@/services/api/ApiClientService"))
        .default;
      ApiClientService.clearTokens();
    } catch {
      // ignore
    }

    try {
      const store = (await import("@/store/index")).default;
      await store.dispatch("user/delete");
    } catch {
      // ignore
    }
  } finally {
    setTimeout(() => {
      endingSession = false;
    }, 2000);
  }
}

/**
 * Start listening for session-ended from other tabs / Storefront.
 * @param {() => void | Promise<void>} onEnded
 * @returns {() => void} cleanup
 */
export function subscribeSessionEnded(onEnded) {
  const cleanups = [];

  const ch = getChannel();
  if (ch) {
    const onMessage = (event) => {
      if (event?.data?.type === MSG_SESSION_ENDED) {
        onEnded();
      }
    };
    ch.addEventListener("message", onMessage);
    cleanups.push(() => ch.removeEventListener("message", onMessage));
  }

  if (typeof window !== "undefined") {
    const onStorage = (event) => {
      if (event.key === STORAGE_SESSION_ENDED_KEY && event.newValue) {
        onEnded();
      }
    };
    window.addEventListener("storage", onStorage);
    cleanups.push(() => window.removeEventListener("storage", onStorage));
  }

  return () => cleanups.forEach((fn) => fn());
}
