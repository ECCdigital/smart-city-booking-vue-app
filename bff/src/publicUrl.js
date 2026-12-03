const { bffPublicPath, spaBasePath, publicOrigins } = require("./config");

/**
 * Derive browser origin from forwarded headers / Host.
 * Always takes the first value of comma-separated X-Forwarded-* lists.
 */
function deriveOrigin(req) {
  const proto = (req.headers["x-forwarded-proto"] || req.protocol || "http")
    .toString()
    .split(",")[0]
    .trim();
  const host = (
    req.headers["x-forwarded-host"] ||
    req.headers["x-forwarded-server"] ||
    req.get("host") ||
    "localhost"
  )
    .toString()
    .split(",")[0]
    .trim();
  return `${proto}://${host}`;
}

function originOf(url) {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

/**
 * Whether the browser sending `req` is on the BFF's own origin, by its
 * Origin, else its Referer: one of PUBLIC_ORIGIN where it is set (a proxy
 * may drop the port from the forwarded host), else the origin the request
 * came to. False without either header.
 */
function isOwnOrigin(req) {
  const header = req.get("origin") || req.get("referer");
  const origin = header ? originOf(header) : null;
  if (!origin) return false;
  if (publicOrigins.length > 0) return publicOrigins.includes(origin);
  const own = getRequestOrigin(req);
  return Boolean(own) && origin === originOf(own);
}

/**
 * Map a derived request origin onto the PUBLIC_ORIGIN allowlist.
 * Exact match preferred; if only the scheme differs (common behind TLS
 * termination where the app sees http), match hostname+port and return the
 * allowlisted origin (correct public scheme).
 */
function resolveAllowlistedOrigin(derived) {
  if (!publicOrigins.length) {
    return derived;
  }

  let derivedUrl;
  try {
    derivedUrl = new URL(derived);
  } catch {
    return null;
  }

  const exact = derivedUrl.origin;
  if (publicOrigins.includes(exact)) {
    return exact;
  }

  for (const allowed of publicOrigins) {
    try {
      const allowedUrl = new URL(allowed);
      if (
        allowedUrl.hostname === derivedUrl.hostname &&
        allowedUrl.port === derivedUrl.port
      ) {
        return allowedUrl.origin;
      }
    } catch {
      // skip invalid allowlist entries (already filtered at startup)
    }
  }

  return null;
}

/**
 * Request origin for redirects / CSRF. Returns null when an allowlist is
 * configured and the derived host is not on it (never falls back to the
 * first allowlist entry).
 */
function getRequestOrigin(req) {
  return resolveAllowlistedOrigin(deriveOrigin(req));
}

/**
 * Same as getRequestOrigin, but throws statusCode 400 when the host is not
 * allowlisted (SSO start, logout redirect, absolute BFF URLs).
 */
function requireRequestOrigin(req) {
  const origin = getRequestOrigin(req);
  if (origin) {
    return origin;
  }
  const derived = deriveOrigin(req);
  const err = new Error(
    `Request origin ${derived} is not in the PUBLIC_ORIGIN allowlist. ` +
      "Check proxy headers (X-Forwarded-Host / X-Forwarded-Proto) and config."
  );
  err.statusCode = 400;
  throw err;
}

/** External BFF base under an Adresse (origin), e.g. http://localhost:8080/api */
function getBffPublicBase(origin) {
  const prefix = bffPublicPath.replace(/\/$/, "");
  return `${origin}${prefix}`;
}

/** Rücksprungadresse after sign-in: the BFF's OIDC callback. */
function getSsoCallbackUri(origin) {
  return `${getBffPublicBase(origin)}/auth/sso/callback`;
}

/** BFF SSO sign-in; „Benutzer wechseln“ returns here with a query. */
function getSsoLoginUri(origin) {
  return `${getBffPublicBase(origin)}/auth/sso/login`;
}

/** Rücksprungadresse after sign-out: the Admin UI sign-in page, no query. */
function getPostLogoutRedirectUri(origin) {
  return `${origin}${spaPath("/login")}`;
}

/**
 * The Rücksprungadressen the BFF hands to Keycloak under one Adresse. The
 * switch-user one carries a query, so Keycloak lists it with a trailing `*`.
 */
function getRedirectUris(origin) {
  return {
    origin,
    redirectUris: [getSsoCallbackUri(origin)],
    postLogoutRedirectUris: [
      getPostLogoutRedirectUri(origin),
      `${getSsoLoginUri(origin)}*`,
    ],
  };
}

/** Admin SPA path prefix, e.g. "" or "/admin" */
function spaPath(pathname = "/") {
  const base = spaBasePath.replace(/\/$/, "");
  const path = pathname.startsWith("/") ? pathname : `/${pathname}`;
  if (!base) return path;
  if (path === "/") return `${base}/`;
  return `${base}${path}`;
}

/**
 * An in-app path as the SPA's router names it, without the SPA base (e.g.
 * `/admin/bookings?x=1` → `/bookings?x=1`); `null` for a path outside the
 * base.
 */
function routerPath(path) {
  const base = spaBasePath.replace(/\/$/, "");
  if (!base) return path;
  const rest = path.slice(base.length);
  if (!path.startsWith(base) || (rest && !/^[/?#]/.test(rest))) return null;
  return rest.startsWith("/") ? rest : `/${rest}`;
}

module.exports = {
  deriveOrigin,
  isOwnOrigin,
  resolveAllowlistedOrigin,
  getRequestOrigin,
  requireRequestOrigin,
  getBffPublicBase,
  getSsoCallbackUri,
  getSsoLoginUri,
  getPostLogoutRedirectUri,
  getRedirectUris,
  spaPath,
  routerPath,
};
