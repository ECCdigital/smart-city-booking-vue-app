const { randomUUID } = require("node:crypto");
const { runInRequest } = require("./logger");

/** A request slower than this writes its line even when it succeeds. */
const SLOW_REQUEST_MS = 2000;

/**
 * `err_code` of a 4xx the BFF answers by itself, after the default codes of
 * the REST API's error classes.
 */
const CODE_BY_STATUS = {
  400: "bad_request",
  401: "unauthorized",
  403: "forbidden",
  404: "not_found",
  405: "method_not_allowed",
  409: "conflict",
  419: "csrf_failed",
  429: "too_many_requests",
};

function codeForStatus(status) {
  return CODE_BY_STATUS[status] || `http_${status}`;
}

/**
 * The route template, never the path with its values: an own route of the
 * BFF by its pattern, everything the proxy hands on as `/*`.
 */
function routeOf(req) {
  return req.route ? `${req.baseUrl}${req.route.path}` : "/*";
}

/**
 * Level and error fields of the request line. Whoever caused the error
 * writes error: an error of the API (its answer, or the `api.call` already
 * logged when it is unreachable) stays on info with its code; only an own
 * error of the BFF from 500 on is error, with its stack. An unreachable API
 * comes first, so one problem is one error line.
 */
function errorOf(status, state) {
  if (status < 400) return { level: "info", fields: {} };
  if (state.apiCallFailed) {
    return { level: "info", fields: { err_code: state.apiCallFailed } };
  }
  if (state.ownError) {
    return status >= 500
      ? {
          level: "error",
          fields: { err_code: "internal_error", err: state.ownError },
        }
      : { level: "info", fields: { err_code: codeForStatus(status) } };
  }
  if (state.apiError) {
    const { code, status: apiStatus } = state.apiError;
    return {
      level: "info",
      fields: { err_code: code || codeForStatus(apiStatus) },
    };
  }
  return status >= 500
    ? { level: "error", fields: { err_code: "internal_error" } }
    : { level: "info", fields: { err_code: codeForStatus(status) } };
}

function writeRequestLine(req, res, state, startedAt) {
  const status = res.statusCode;
  const durationMs = Math.round(
    Number(process.hrtime.bigint() - startedAt) / 1e6
  );
  if (status < 400 && durationMs <= SLOW_REQUEST_MS) return;

  const { level, fields } = errorOf(status, state);
  state.log[level](
    {
      log_event: "http.request",
      http_method: req.method,
      http_route: routeOf(req),
      http_status: status,
      duration_ms: durationMs,
      ...fields,
    },
    status >= 400 ? "Request failed" : "Slow request"
  );
}

/**
 * First in the chain: a new UUID per request as `request_id`. An
 * `x-request-id` from outside is dropped, never trusted; the id goes back in
 * the answer's `x-request-id` and on to the API (wrapper and proxy).
 *
 * The request line `http.request` follows once the answer is sent, only from
 * status 400 on or above 2 s.
 */
function createRequestLog() {
  return function requestLog(req, res, next) {
    const startedAt = process.hrtime.bigint();
    const requestId = randomUUID();
    delete req.headers["x-request-id"];
    res.setHeader("x-request-id", requestId);
    runInRequest(requestId, (state) => {
      res.on("finish", () => writeRequestLine(req, res, state, startedAt));
      next();
    });
  };
}

module.exports = { createRequestLog, SLOW_REQUEST_MS };
