/**
 * HTTP harness for the Admin BFF (`bff/`), for specs running in the node
 * environment (`// @vitest-environment node`).
 *
 * `startBff(env)` starts a stub of the backend API and a fresh BFF app, each
 * on a free port, and returns the BFF's base URL. Specs call it with global
 * `fetch`. Nothing reaches the network: the BFF talks only to the stub, and
 * the stub's instance config points Keycloak at the stub as well.
 *
 * The BFF is CommonJS and reads its config from `process.env` when it is
 * first required, so every start stubs the env and loads `bff/src` afresh.
 * Express and cookie-parser come from `bff/node_modules` (`npm run bff:install`).
 *
 * Every line the BFF logs goes to the spec instead of stdout: `lines()` hands
 * them over as objects, and both it and `close()` hold each against the
 * field schema of the log standard (`checkLines`).
 */
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { vi } from "vitest";
import { checkLines } from "./logLines";

const bffSrc = fileURLToPath(new URL("../../../bff/src/", import.meta.url));
const bffRequire = createRequire(bffSrc);

/** The access token the stub backend accepts on `GET /auth/me`. */
export const VALID_ACCESS_TOKEN = "valid-access-token";

/**
 * An access token on which the stub backend's `GET /auth/me` answers with
 * `status`, e.g. `500` for a backend that fails.
 */
export function accessTokenAnswering(status) {
  return `answers-${status}`;
}

/**
 * The current password the stub backend's `POST /auth/resetpassword` takes
 * for the session of `VALID_ACCESS_TOKEN`.
 */
export const CURRENT_PASSWORD = "bisheriges-passwort";

/**
 * An access token on which the stub backend's `GET /auth/me` never answers,
 * for the BFF's timeout.
 */
export const HANGING_ACCESS_TOKEN = "hangs";

/** A booking the stub backend does not know: its API answers 404 with a code. */
export const MISSING_BOOKING_PATH = "/api/tenant-a/bookings/unbekannt";

/** The `code` the stub backend answers for `MISSING_BOOKING_PATH`. */
export const MISSING_BOOKING_CODE = "booking_not_found";

/** Asks for a new cancellation link; the stub backend accepts it. */
export const CANCELLATION_LINK_PATH =
  "/api/tenant-a/bookings/JQDK-AUYG/cancellation-link";

/** The same for a visitor past the limit: 429, `Retry-After` 1500. */
export const LIMITED_CANCELLATION_LINK_PATH =
  "/api/tenant-a/bookings/LIMI-TED1/cancellation-link";

/** A path the stub backend answers with 200 after `SLOW_API_MS`. */
export const SLOW_PATH = "/api/tenant-a/report";

/** How long the stub backend takes for `SLOW_PATH`. */
export const SLOW_API_MS = 2500;

/** A path through the proxy the stub backend never answers. */
export const HANGING_PATH = "/api/tenant-a/hangs";

/**
 * The PDF preview of a tenant: the stub backend never answers it, the BFF
 * waits longer for it than for anything else.
 */
export const HANGING_PDF_PREVIEW_PATH = "/api/tenants/tenant-a/pdf-preview";

/** An address where no backend listens: the API is unreachable. */
export const UNREACHABLE_API = "http://127.0.0.1:1";

/** The token of the mail's link the stub backend's `POST /auth/reset-password` takes. */
export const RESET_TOKEN = "hook-aus-der-mail";

/**
 * An account whose limit is spent: the stub backend's `POST /auth/signin` and
 * `POST /auth/forgot-password` answer it with 429 and `RETRY_AFTER`, as its
 * `POST /auth/card/signin` and `POST /auth/card/signup` do the card of
 * `RATE_LIMITED_CARD`.
 */
export const RATE_LIMITED_ID = "zu-oft@example.de";
export const RATE_LIMITED_CARD = {
  appId: "library-card",
  publicId: "zu-oft",
  secret: "1234",
};
/** The seconds to wait a spent limit names in `Retry-After`. */
export const RETRY_AFTER = "120";

function tooManyRequests(res) {
  return res
    .status(429)
    .set("Retry-After", RETRY_AFTER)
    .json({
      error: "TooManyRequestsError",
      code: "too_many_requests",
      statusCode: 429,
      params: { retryAfterSeconds: Number(RETRY_AFTER) },
    });
}

/**
 * The pending SSO token of an address on the blacklist: the stub backend's
 * `POST /auth/sso/signup` refuses it.
 */
export const BLACKLISTED_SSO_TOKEN = "blacklisted-sso-token";

/**
 * The Keycloak token of an account Biletado knows: the stub backend's
 * `POST /auth/sso/signin` signs it in, every other token answers 404 (no
 * account). The stub's Keycloak hands out the code of a callback as the
 * access token, so a callback with this code signs in an account.
 */
export const SSO_ACCOUNT_TOKEN = "sso-token-of-an-account";

/**
 * The Keycloak token of a person whose e-mail belongs to an account, but the
 * identity provider did not confirm it: the stub backend's
 * `POST /auth/sso/signin` and `POST /auth/sso/signup` refuse it with 403
 * `EMAIL_NOT_VERIFIED`, as the backend does (ECCdigital/tickets#1478).
 */
export const UNVERIFIED_SSO_TOKEN = "sso-token-email-not-verified";

/** The backend's refusal of `UNVERIFIED_SSO_TOKEN`. */
const EMAIL_NOT_VERIFIED = {
  success: false,
  message: "Email address not verified by the identity provider",
  code: "EMAIL_NOT_VERIFIED",
};

/** Keycloak as the stub backend's public instance config names it. */
export const KEYCLOAK = {
  realm: "biletado",
  publicClient: "admin-web",
};

/**
 * Every variable the BFF reads, set so that neither the shell nor a local
 * `.env` leaks into a spec. An empty value counts as unset in the BFF.
 */
const NEUTRAL_ENV = {
  API_BASE_URL: "",
  VUE_APP_SERVER_BASE_URL: "",
  BFF_PUBLIC_PATH: "",
  VUE_APP_BFF_BASE_URL: "",
  ADMIN_SPA_BASE_PATH: "",
  BASE_URL: "",
  PUBLIC_ORIGIN: "",
  PUBLIC_ORIGINS: "",
  COOKIE_SECURE: "false",
  VUE_APP_IS_PRODUCTION: "",
  CORS_ORIGINS: "",
  LOG_LEVEL: "",
  SOURCE_MAP_DIR: "",
  ADMIN_UI_ROOT: "",
};

function listen(app) {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, "127.0.0.1", () => resolve(server));
    server.on("error", reject);
  });
}

function urlOf(server) {
  return `http://127.0.0.1:${server.address().port}`;
}

function close(server) {
  return new Promise((resolve) => {
    server.closeAllConnections();
    server.close(() => resolve());
  });
}

async function startBackendStub({ keycloak = {} } = {}) {
  const express = bffRequire("express");
  const app = express();
  let url = "";
  // What the API saw of each request, for a spec to read off.
  const requests = [];

  app.use((req, res, next) => {
    const request = {
      method: req.method,
      path: req.path,
      requestId: req.get("x-request-id"),
      forwardedFor: req.get("x-forwarded-for"),
      closed: false,
    };
    requests.push(request);
    res.on("close", () => {
      request.closed = true;
    });
    next();
  });

  app.all([HANGING_PATH, HANGING_PDF_PREVIEW_PATH], () => {});

  app.get(MISSING_BOOKING_PATH, (_req, res) => {
    res.status(404).json({
      error: "NotFoundError",
      code: MISSING_BOOKING_CODE,
      statusCode: 404,
      params: {},
    });
  });

  app.post(CANCELLATION_LINK_PATH, (_req, res) => res.sendStatus(202));

  app.post(LIMITED_CANCELLATION_LINK_PATH, (_req, res) => {
    res
      .status(429)
      .set("Retry-After", "1500")
      .json({
        error: "TooManyRequestsError",
        code: "too_many_requests",
        statusCode: 429,
        params: { retryAfterSeconds: 1500 },
      });
  });

  app.get(SLOW_PATH, (_req, res) => {
    setTimeout(() => res.json({ rows: [] }), SLOW_API_MS);
  });

  app.get("/api/tenant-a/bookings", (_req, res) => {
    res.json([]);
  });

  app.get("/api/instances/public", (_req, res) => {
    res.json({
      applications: [
        {
          id: "keycloak",
          active: true,
          serverUrl: `${url}/keycloak`,
          ...KEYCLOAK,
          ...keycloak,
        },
      ],
    });
  });

  app.get("/auth/me", (req, res) => {
    if (req.get("authorization") === `Bearer ${HANGING_ACCESS_TOKEN}`) {
      return undefined;
    }
    const answering = /^Bearer answers-(\d{3})$/.exec(
      req.get("authorization") || ""
    );
    if (answering) {
      return res.status(Number(answering[1])).json({ message: "Stub" });
    }
    if (req.get("authorization") !== `Bearer ${VALID_ACCESS_TOKEN}`) {
      return res.status(401).json({ message: "Unauthorized" });
    }
    return res.json({ id: "owner@example.de" });
  });

  // A sign-in the stub answers with an empty 200: the BFF finds no
  // tokens in it and fails on its own.
  app.post("/auth/signin", express.json(), (req, res) => {
    if (req.body?.id === RATE_LIMITED_ID) return tooManyRequests(res);
    return res.status(200).end();
  });

  app.post(
    ["/auth/card/signin", "/auth/card/signup"],
    express.json(),
    (req, res) => {
      if (req.body?.publicId === RATE_LIMITED_CARD.publicId) {
        return tooManyRequests(res);
      }
      return res.status(401).json({ reason: "secret_mismatch" });
    }
  );

  // The password change of the signed-in account (backend 4.3.1): a
  // session and the current password, or nothing changes.
  app.post("/auth/resetpassword", express.json(), (req, res) => {
    if (req.get("authorization") !== `Bearer ${VALID_ACCESS_TOKEN}`) {
      return res.status(401).json({ message: "Access token required" });
    }
    if (req.body?.currentPassword !== CURRENT_PASSWORD) {
      return res.status(403).send("Current password is wrong");
    }
    return res.sendStatus(200);
  });

  // „Passwort vergessen“ (backend 4.3.1): public, answers every address
  // alike, and echoes what it got so a spec sees what the BFF forwarded.
  app.post("/auth/forgot-password", express.json(), (req, res) => {
    if (req.body?.id === RATE_LIMITED_ID) return tooManyRequests(res);
    return res
      .status(200)
      .json({ received: req.body, message: "If the email exists" });
  });

  // The new password from the mail's link: public, the token is the secret.
  app.post("/auth/reset-password", express.json(), (req, res) => {
    const { token, password, id } = req.body || {};
    if (!token || !password || !id) {
      return res.status(400).send("Token, password, and ID are required");
    }
    if (token !== RESET_TOKEN) {
      return res.status(410).send("Token already used or expired");
    }
    return res.status(200).send("Password reset successfully");
  });

  // The SSO signup: an address on the blacklist
  // is refused with the instance's mail address to write to.
  app.post("/auth/sso/signup", express.json(), (req, res) => {
    if (req.body?.token === BLACKLISTED_SSO_TOKEN) {
      return res.status(409).json({
        error: "checkout.address_blacklisted",
        params: { mailAddress: "betrieb@example.test" },
      });
    }
    if (req.body?.token === UNVERIFIED_SSO_TOKEN) {
      return res.status(403).json(EMAIL_NOT_VERIFIED);
    }
    return res.status(201).json({ message: "Registered" });
  });

  // The SSO sign-in: an account only for `SSO_ACCOUNT_TOKEN`, a refusal of
  // `UNVERIFIED_SSO_TOKEN`, 404 otherwise.
  app.post("/auth/sso/signin", express.json(), (req, res) => {
    if (req.body?.token === UNVERIFIED_SSO_TOKEN) {
      return res.status(403).json(EMAIL_NOT_VERIFIED);
    }
    if (req.body?.token !== SSO_ACCOUNT_TOKEN) {
      return res.status(404).json({ message: "User not found" });
    }
    return res.json({ user: { id: "owner@example.de" }, permissions: {} });
  });

  // Keycloak's token endpoint: the code of the callback is the access token.
  app.post(
    `/keycloak/realms/${KEYCLOAK.realm}/protocol/openid-connect/token`,
    express.urlencoded({ extended: false }),
    (req, res) =>
      res.json({
        access_token: req.body.code,
        refresh_token: `refresh-${req.body.code}`,
      })
  );

  app.post(
    `/keycloak/realms/${KEYCLOAK.realm}/protocol/openid-connect/logout`,
    (_req, res) => res.sendStatus(204)
  );

  const server = await listen(app);
  url = urlOf(server);
  return { server, url, requests };
}

/** A destination for pino that keeps each line, parsed, in `lines`. */
function lineCapture() {
  const lines = [];
  return {
    lines,
    write(chunk) {
      for (const text of String(chunk).split("\n")) {
        if (text.trim()) lines.push(JSON.parse(text));
      }
    },
  };
}

/**
 * `bff/src` afresh, its logger writing to `destination`: set before the app
 * is required, so lines logged while it loads land there too.
 */
function loadBff(destination) {
  for (const key of Object.keys(bffRequire.cache)) {
    if (key.startsWith(bffSrc)) {
      delete bffRequire.cache[key];
    }
  }
  bffRequire("./logger.js").useDestination(destination);
  return bffRequire("./app.js");
}

/**
 * Start the stub backend and a fresh BFF configured with `env` (merged over
 * neutral defaults; `API_BASE_URL` points at the stub). Call `close()` when
 * done; it also restores the env and checks the lines logged.
 *
 * `lines()` are the BFF's log lines so far, `backendRequests` what the stub
 * API saw of each request (`method`, `path`, `requestId`, `forwardedFor`,
 * and `closed` once its connection is gone).
 *
 * `keycloak` adds to or overrides the fields of the Keycloak application in
 * the stub's public instance, e.g. `{ kcIdpHint: "staff" }`.
 */
export async function startBff(env = {}, { keycloak } = {}) {
  const backend = await startBackendStub({ keycloak });
  const merged = { ...NEUTRAL_ENV, API_BASE_URL: backend.url, ...env };
  for (const [key, value] of Object.entries(merged)) {
    vi.stubEnv(key, value);
  }

  const capture = lineCapture();
  const { createApp } = loadBff(capture);
  const server = await listen(createApp());

  return {
    url: urlOf(server),
    backendRequests: backend.requests,
    lines: () => checkLines([...capture.lines]),
    async close() {
      await Promise.all([close(server), close(backend.server)]);
      vi.unstubAllEnvs();
      checkLines(capture.lines);
    },
  };
}

/** Headers the edge proxy adds for a browser at `origin`. */
export function behindEdge(origin = "http://localhost:8080") {
  const { protocol, host } = new URL(origin);
  return {
    "X-Forwarded-Proto": protocol.replace(":", ""),
    "X-Forwarded-Host": host,
  };
}

/**
 * A login through `bff` up to Keycloak's answer, behind the edge of
 * `http://localhost:8080`: `start` (`login` by hand or `silent-check`) for
 * `target` hands out the state, Keycloak leads back to the callback with
 * `code`. Answers the callback's response, not followed.
 */
export async function ssoCallback(bff, { start = "login", target, code }) {
  const login = await fetch(
    `${bff.url}/auth/sso/${start}?redirect=${encodeURIComponent(target)}`,
    { headers: behindEdge(), redirect: "manual" }
  );
  const state = new URL(login.headers.get("location")).searchParams.get(
    "state"
  );
  return fetch(
    `${bff.url}/auth/sso/callback?code=${encodeURIComponent(
      code
    )}&state=${encodeURIComponent(state)}`,
    { headers: behindEdge(), redirect: "manual" }
  );
}

/**
 * The cookies a response sets with a value, by name; a cookie it clears is
 * left out.
 */
export function cookiesSet(response) {
  return Object.fromEntries(
    response.headers
      .getSetCookie()
      .map((line) => {
        const [pair] = line.split(";");
        const at = pair.indexOf("=");
        return [pair.slice(0, at), decodeURIComponent(pair.slice(at + 1))];
      })
      .filter(([, value]) => value !== "")
  );
}
