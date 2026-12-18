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

/** True when a cold open of this path should try cookie session restore. */
export function pathLikelyRequiresAuth(pathname = "") {
  if (isPublicAuthPath(pathname)) {
    return false;
  }
  // "/" home and all admin app routes expect auth when opened directly
  return true;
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
    sessionStorage.setItem(SESSION_EXPIRED_HINT_KEY, "1");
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
    sessionStorage.setItem("bffJustLoggedOut", "1");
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
