const express = require("express");
const {
  getKeycloakConfig,
  getKeycloakEndpoints,
  exchangeCodeForTokens,
  revokeKeycloakSession,
  checkUserExists,
} = require("../keycloak");
const { backendFetch, sendCaughtError } = require("../backend");
const { logAuthStep } = require("../logger");
const {
  generateCodeVerifier,
  generateCodeChallenge,
  generateState,
} = require("../pkce");
const { savePkceSession, takePkceSession } = require("../pkceStore");
const {
  createPendingTicket,
  savePendingSession,
  getPendingSession,
  takePendingSession,
} = require("../pendingStore");
const {
  setPkceCookies,
  clearPkceCookies,
  getPkceCookies,
  setPendingSsoCookies,
  clearPendingSsoCookies,
  getPendingSsoCookies,
  setKeycloakSessionCookies,
  clearAuthCookies,
  getRefreshToken,
} = require("../cookies");
const { publicOrigins } = require("../config");
const {
  getRequestOrigin,
  requireRequestOrigin,
  getSsoCallbackUri,
  getRedirectUris,
  spaPath,
  routerPath,
} = require("../publicUrl");
const { requireSession } = require("../session");

const router = express.Router();

/** The backend's code for an e-mail the identity provider did not confirm. */
const EMAIL_NOT_VERIFIED = "EMAIL_NOT_VERIFIED";

/**
 * Same-origin relative path only (blocks open redirects / protocol-relative
 * URLs; browsers read a backslash after the first slash as a slash).
 */
function safeRedirect(value, fallback = spaPath("/")) {
  const v = String(value || "");
  return /^\/(?![/\\])/.test(v) ? v : fallback;
}

function decodeJwtPayload(token) {
  try {
    const payload = token.split(".")[1];
    const json = Buffer.from(payload, "base64url").toString("utf8");
    return JSON.parse(json);
  } catch {
    return null;
  }
}

function resolvePending(req) {
  const ticket =
    req.query.ticket || req.body?.ticket || req.headers["x-sso-ticket"];
  const fromStore = getPendingSession(ticket);
  if (fromStore?.accessToken) {
    return { ...fromStore, ticket: String(ticket), fromStore: true };
  }

  const fromCookies = getPendingSsoCookies(req);
  if (fromCookies.accessToken) {
    return {
      ...fromCookies,
      ticket: ticket ? String(ticket) : null,
      fromStore: false,
    };
  }

  return null;
}

function consumePending(req) {
  const ticket =
    req.query.ticket || req.body?.ticket || req.headers["x-sso-ticket"];
  const fromStore = takePendingSession(ticket);
  if (fromStore?.accessToken) {
    return { ...fromStore, ticket: String(ticket) };
  }

  const fromCookies = getPendingSsoCookies(req);
  if (fromCookies.accessToken) {
    return { ...fromCookies, ticket: ticket ? String(ticket) : null };
  }

  return null;
}

function resolvePkceSession(req, state) {
  const fromStore = takePkceSession(state);
  if (fromStore) {
    return {
      codeVerifier: fromStore.codeVerifier,
      redirect: fromStore.redirect,
      redirectUri: fromStore.redirectUri || null,
      state: String(state),
      silent: fromStore.silent,
    };
  }

  // Fallback for proxies that still deliver cookies
  const fromCookies = getPkceCookies(req);
  if (fromCookies.state && String(state) === String(fromCookies.state)) {
    return {
      codeVerifier: fromCookies.codeVerifier,
      redirect: fromCookies.redirect,
      redirectUri: fromCookies.redirectUri || null,
      state: fromCookies.state,
      silent: String(fromCookies.state).startsWith("silent_"),
    };
  }

  return null;
}

router.get("/login", async (req, res) => {
  try {
    const config = await getKeycloakConfig();
    const endpoints = getKeycloakEndpoints(config.serverUrl, config.realm);
    const redirect = safeRedirect(req.query.redirect, spaPath("/"));
    const codeVerifier = generateCodeVerifier();
    const codeChallenge = generateCodeChallenge(codeVerifier);
    const state = generateState();
    const redirectUri = getSsoCallbackUri(requireRequestOrigin(req));

    savePkceSession(state, {
      codeVerifier,
      redirect,
      silent: false,
      redirectUri,
    });
    setPkceCookies(res, { codeVerifier, state, redirect, redirectUri });

    const authUrl = new URL(endpoints.authorization);
    authUrl.searchParams.set("client_id", config.publicClient);
    authUrl.searchParams.set("response_type", "code");
    authUrl.searchParams.set("scope", "openid email profile");
    authUrl.searchParams.set("redirect_uri", redirectUri);
    authUrl.searchParams.set("state", state);
    authUrl.searchParams.set("code_challenge", codeChallenge);
    authUrl.searchParams.set("code_challenge_method", "S256");
    // Never the instance's `kc_idp_hint`: the login by click shows the
    // sign-in page of the own realm (see /silent-check).

    return res.redirect(authUrl.toString());
  } catch (error) {
    if (error.statusCode === 400) {
      return res.status(400).json({ success: false, message: error.message });
    }
    logAuthStep("sso.login", "failed", { error });
    return res.redirect(spaPath("/login?error=sso_unavailable"));
  }
});

router.get("/silent-check", async (req, res) => {
  const redirect = safeRedirect(req.query.redirect, spaPath("/"));
  try {
    const config = await getKeycloakConfig();
    const endpoints = getKeycloakEndpoints(config.serverUrl, config.realm);
    const codeVerifier = generateCodeVerifier();
    const codeChallenge = generateCodeChallenge(codeVerifier);
    const state = generateState("silent_");
    const redirectUri = getSsoCallbackUri(requireRequestOrigin(req));

    savePkceSession(state, {
      codeVerifier,
      redirect,
      silent: true,
      redirectUri,
    });
    setPkceCookies(res, { codeVerifier, state, redirect, redirectUri });

    const authUrl = new URL(endpoints.authorization);
    authUrl.searchParams.set("client_id", config.publicClient);
    authUrl.searchParams.set("response_type", "code");
    authUrl.searchParams.set("scope", "openid email profile");
    authUrl.searchParams.set("redirect_uri", redirectUri);
    authUrl.searchParams.set("state", state);
    authUrl.searchParams.set("code_challenge", codeChallenge);
    authUrl.searchParams.set("code_challenge_method", "S256");
    authUrl.searchParams.set("prompt", "none");
    // Only the silent check sends the instance's hint: a session in the
    // identity provider's realm then signs in without a click. The login by
    // click never sends it, so it shows the sign-in page of the own realm.
    if (config.kcIdpHint) {
      authUrl.searchParams.set("kc_idp_hint", config.kcIdpHint);
    }

    return res.redirect(authUrl.toString());
  } catch (error) {
    if (error.statusCode === 400) {
      logAuthStep("sso.silent_check", "rejected", {
        reason: "origin_not_allowed",
      });
    }
    // Nobody asked for this check: it leads back whatever fails.
    return res.redirect(redirect);
  }
});

router.get("/callback", async (req, res) => {
  const { code, state, error } = req.query;
  const pkce = resolvePkceSession(req, state);
  clearPkceCookies(res);

  const isSilentCheck =
    !!pkce?.silent || String(state || "").startsWith("silent_");
  const redirectPath = safeRedirect(pkce?.redirect, spaPath("/"));

  if (error) {
    if (
      isSilentCheck &&
      (error === "login_required" || error === "interaction_required")
    ) {
      return res.redirect(redirectPath);
    }
    logAuthStep("sso.callback", "rejected", { reason: error });
    return res.redirect(spaPath("/login?error=sso_failed"));
  }

  if (!state || !pkce) {
    logAuthStep("sso.callback", "rejected", { reason: "invalid_state" });
    if (isSilentCheck) return res.redirect(redirectPath);
    return res.redirect(spaPath("/login?error=invalid_state"));
  }

  if (!code || !pkce.codeVerifier || !pkce.redirectUri) {
    if (isSilentCheck) return res.redirect(redirectPath);
    return res.redirect(spaPath("/login?error=missing_params"));
  }

  try {
    const config = await getKeycloakConfig();
    const endpoints = getKeycloakEndpoints(config.serverUrl, config.realm);
    // Must be bit-identical to authorize-time redirect_uri (from PKCE state)
    const redirectUri = pkce.redirectUri;

    const tokenResponse = await exchangeCodeForTokens({
      endpoints,
      clientId: config.publicClient,
      code: String(code),
      redirectUri,
      codeVerifier: pkce.codeVerifier,
    });

    const kcAccessToken = tokenResponse.access_token;
    const kcRefreshToken = tokenResponse.refresh_token;
    const userExists = await checkUserExists(kcAccessToken);

    // An account signs in at once, by hand as in the silent check; the
    // shared cookie `access-token` signs the Storefront in as well.
    if (userExists) {
      setKeycloakSessionCookies(res, {
        accessToken: kcAccessToken,
        refreshToken: kcRefreshToken,
      });
      return res.redirect(redirectPath);
    }

    if (isSilentCheck) return res.redirect(redirectPath);

    // No account: the registration with consent takes the token from here.
    const ticket = createPendingTicket();
    savePendingSession(ticket, {
      accessToken: kcAccessToken,
      refreshToken: kcRefreshToken,
      redirect: redirectPath,
    });
    // Cookies as best-effort fallback (often dropped on 302 via vue proxy)
    setPendingSsoCookies(res, {
      accessToken: kcAccessToken,
      refreshToken: kcRefreshToken,
      redirect: redirectPath,
    });

    return res.redirect(
      spaPath(`/login/sso?flow=register&ticket=${encodeURIComponent(ticket)}`)
    );
  } catch (err) {
    // An account has the token's e-mail, which the identity provider did
    // not confirm: the login asks to confirm it first (tickets#1479).
    const unverified = err.code === EMAIL_NOT_VERIFIED;
    if (unverified) {
      logAuthStep("sso.callback", "rejected", { reason: "email_not_verified" });
    } else {
      logAuthStep("sso.callback", "failed", { error: err });
    }
    if (isSilentCheck) return res.redirect(redirectPath);
    // The login keeps the return target in `next`, so a retry leads back.
    const query = new URLSearchParams({
      error: unverified ? "email_not_verified" : "sso_failed",
    });
    const next = routerPath(redirectPath);
    if (next && next !== "/") query.set("next", next);
    return res.redirect(spaPath(`/login?${query}`));
  }
});

router.get("/pending-user", (req, res) => {
  const pending = resolvePending(req);
  if (!pending?.accessToken) {
    return res.status(400).json({
      success: false,
      message: "No pending SSO session",
    });
  }

  const decoded = decodeJwtPayload(pending.accessToken);
  return res.json({
    success: true,
    data: {
      email: decoded?.email || "",
      firstName: decoded?.given_name || "",
      lastName: decoded?.family_name || "",
      name:
        [decoded?.given_name, decoded?.family_name].filter(Boolean).join(" ") ||
        decoded?.preferred_username ||
        "",
      username: decoded?.preferred_username || "",
    },
  });
});

router.post("/register", async (req, res) => {
  const pending = consumePending(req);
  if (!pending?.accessToken) {
    return res.status(400).json({
      success: false,
      message: "No pending SSO token. Please start the SSO flow again.",
    });
  }

  const legalAcceptance = req.body?.legalAcceptance;

  try {
    const signup = await backendFetch("/auth/sso/signup", {
      method: "POST",
      body: {
        token: pending.accessToken,
        ...(legalAcceptance ? { legalAcceptance } : {}),
      },
    });

    if (!signup.ok && signup.status !== 201) {
      // The reason and its params go along, e.g. the refusal of an address
      // on the blacklist with the instance's mail address.
      return res.status(signup.status || 500).json({
        success: false,
        message: signup.data?.message || "SSO registration failed",
        ...(signup.data?.error ? { error: signup.data.error } : {}),
        ...(signup.data?.params ? { params: signup.data.params } : {}),
        // E.g. `EMAIL_NOT_VERIFIED`: the login then asks to confirm the
        // e-mail first, and no account is created.
        ...(signup.data?.code ? { code: signup.data.code } : {}),
      });
    }

    const login = await backendFetch("/auth/sso/signin", {
      method: "POST",
      body: { token: pending.accessToken },
    });

    clearPendingSsoCookies(res);

    if (!login.ok) {
      return res.status(login.status || 500).json({
        success: false,
        message: login.data?.message || "SSO login after register failed",
      });
    }

    setKeycloakSessionCookies(res, {
      accessToken: pending.accessToken,
      refreshToken: pending.refreshToken,
    });

    return res.status(201).json({
      success: true,
      data: {
        user: login.data.user,
        permissions: login.data.permissions,
      },
    });
  } catch (error) {
    return sendCaughtError(res, error, "SSO registration failed");
  }
});

router.post("/logout", async (req, res) => {
  const refreshToken = getRefreshToken(req);
  if (refreshToken) {
    try {
      const config = await getKeycloakConfig();
      const endpoints = getKeycloakEndpoints(config.serverUrl, config.realm);
      await revokeKeycloakSession({
        endpoints,
        clientId: config.publicClient,
        refreshToken,
      });
    } catch (err) {
      logAuthStep("sso.logout", "failed", { error: err });
    }
  }

  clearAuthCookies(res);
  return res.json({ success: true });
});

/**
 * The Rücksprungadressen the BFF hands to Keycloak, per Adresse of the
 * allowlist; with an empty allowlist only the request's own Adresse.
 */
router.get("/addresses", requireSession, (req, res) => {
  const allowlistActive = publicOrigins.length > 0;
  const origins = allowlistActive ? publicOrigins : [getRequestOrigin(req)];
  return res.json({
    allowlist: allowlistActive ? "active" : "empty",
    addresses: origins.map(getRedirectUris),
  });
});

module.exports = router;
