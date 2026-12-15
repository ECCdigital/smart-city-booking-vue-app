const { AsyncLocalStorage } = require("node:async_hooks");
const pino = require("pino");

/**
 * The BFF's logger, after the log standard (ECCdigital/tickets#1419): one
 * flat JSON line per entry on stdout, field names in snake_case, `version`
 * on every line and `request_id` on every line of a request. Only pino
 * writes; the BFF has no `console.*`.
 *
 * Every line names its `log_event` (`<area>.<action>`) and a short `msg`
 * without personal data. The BFF logs no person.
 */

const ERR_MESSAGE_MAX = 500;

/**
 * The Admin UI's version: its `package.json`, beside the BFF in the image
 * (`admin-ui-package.json`, see the root Dockerfile) or two levels up in the
 * repo.
 */
function readVersion() {
  for (const file of ["../admin-ui-package.json", "../../package.json"]) {
    try {
      return require(file).version;
    } catch {
      continue;
    }
  }
  return "unknown";
}

const version = readVersion();

function oneLine(value) {
  return String(value)
    .split(/\r?\n/)
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" | ");
}

/**
 * The one serializer for `err`: flat `err_message` (at most 500 characters)
 * and `err_stack` on one line. Callers pass `err` only where a stack belongs
 * in the line (an own error from 500 on).
 */
function errFields(err) {
  if (!err) return {};
  return {
    ...errMessage(err),
    ...(err.stack ? { err_stack: oneLine(err.stack) } : {}),
  };
}

/** `err_message` alone, for a line below 500 that carries no stack. */
function errMessage(err) {
  if (!err) return {};
  return {
    err_message: oneLine(err.message || String(err)).slice(0, ERR_MESSAGE_MAX),
  };
}

/**
 * `info` in production. `LOG_LEVEL=debug` only for a while during an
 * incident, on one instance; the drain drops debug lines anyway.
 */
function level() {
  const wanted = String(process.env.LOG_LEVEL || "")
    .trim()
    .toLowerCase();
  return Object.prototype.hasOwnProperty.call(pino.levels.values, wanted)
    ? wanted
    : "info";
}

function build(destination) {
  return pino(
    {
      level: level(),
      base: { version },
      messageKey: "msg",
      // A net only: lines never carry these on purpose.
      redact: {
        paths: [
          "authorization",
          "cookie",
          "password",
          "token",
          "access_token",
          "refresh_token",
          "*.authorization",
          "*.cookie",
          "*.password",
          "*.token",
        ],
        censor: "[redacted]",
      },
      formatters: {
        log(object) {
          if (!object.err) return object;
          const { err, ...rest } = object;
          return { ...rest, ...errFields(err) };
        },
      },
    },
    destination
  );
}

let root = build(pino.destination({ dest: 1, sync: true }));

/** Points every later line at `destination`, e.g. a spec's capture. */
function useDestination(destination) {
  root = build(destination);
}

const requestContext = new AsyncLocalStorage();

/**
 * Runs `fn(state)` (the rest of the middleware chain) for a request with its
 * own `request_id` from the visitor at `clientAddress`. `log()`,
 * `currentRequest()` and the calls to the API read the state from there.
 */
function runInRequest({ requestId, clientAddress }, fn) {
  const state = {
    requestId,
    // For the API's limits per IP only, never on a line.
    clientAddress,
    log: root.child({ request_id: requestId }),
    // The API's own error answer (`status`, `code`), handed on as `err_code`.
    apiError: null,
    // The `err_code` of an `api.call` already logged on error.
    apiCallFailed: null,
    // An own error of the BFF, for the request line.
    ownError: null,
  };
  return requestContext.run(state, () => fn(state));
}

/** The answer of the API was an error: its `code` becomes the `err_code`. */
function recordApiError(status, data, request = currentRequest()) {
  if (!request || status < 400) return;
  const code =
    data && typeof data === "object" && typeof data.code === "string"
      ? data.code
      : null;
  request.apiError = { status, code };
}

/** The request concerns this tenant: every later line names it. */
function recordTenant(tenantId) {
  const request = currentRequest();
  if (request && tenantId) {
    request.log = request.log.child({ tenant_id: tenantId });
  }
}

/**
 * The API could not be reached or did not answer in time: the request line
 * stays on info with this `err_code`, the `api.call` is the error line.
 */
function recordApiCallFailed(code) {
  const request = currentRequest();
  if (request) request.apiCallFailed = code;
}

/** An own error of the BFF, for the request line (`internal_error` from 500). */
function recordOwnError(error) {
  const request = currentRequest();
  if (request) request.ownError = error;
}

function currentRequest() {
  return requestContext.getStore();
}

function log() {
  return currentRequest()?.log || root;
}

/**
 * A failed step of sign-in, refresh or sign-out, for diagnosis only (debug;
 * `auth.sso` is the storefront's). A step answered with 500 is on the
 * request line instead. `reason` is a code, Keycloak's or the BFF's; never a
 * person or a token.
 */
function logAuthStep(logEvent, result, { reason, error } = {}) {
  const area = logEvent.startsWith("sso.") ? "SSO" : "Auth";
  log().debug(
    {
      log_event: logEvent,
      result,
      ...(reason ? { reason: String(reason).replace(/[^\w.-]/g, "") } : {}),
      ...errMessage(error),
    },
    `${area} step ${result}`
  );
}

module.exports = {
  log,
  logAuthStep,
  currentRequest,
  errMessage,
  recordApiCallFailed,
  recordApiError,
  recordOwnError,
  recordTenant,
  runInRequest,
  useDestination,
};
