const { apiBaseUrl } = require("./config");
const {
  currentRequest,
  log,
  recordApiCallFailed,
  recordApiError,
  recordOwnError,
} = require("./logger");

/** How long the BFF waits for the API (log standard, ECCdigital/tickets#1419). */
const API_TIMEOUT_MS = 30_000;

/** The API cannot be reached: the BFF answers `502`. */
class BackendUnreachableError extends Error {
  constructor(cause) {
    super(`Backend API unreachable at ${apiBaseUrl}`);
    this.name = "BackendUnreachableError";
    this.cause = cause;
    this.status = 502;
    this.code = "backend_unreachable";
    // What the browser gets; the message names the API's address.
    this.publicMessage = "Bad gateway";
  }
}

/** The API did not answer in time: the BFF answers `504`. */
class BackendTimeoutError extends BackendUnreachableError {
  constructor(timeoutMs) {
    super(new Error(`Request timed out after ${timeoutMs}ms`));
    this.name = "BackendTimeoutError";
    this.status = 504;
    this.code = "backend_timeout";
    this.publicMessage = "Gateway timeout";
  }
}

/**
 * fetch with AbortController timeout. An abort becomes BackendTimeoutError
 * (a BackendUnreachableError, too).
 */
async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
    });
  } catch (error) {
    if (error?.name === "AbortError") {
      throw new BackendTimeoutError(timeoutMs);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The one line for an API the BFF cannot reach or that answers too late:
 * `api.call` `failed` on error. The request line then stays on info with the
 * same `err_code`, so the problem is one error line.
 */
function logApiCallFailed({ method, route, error }) {
  recordApiCallFailed(error.code);
  log().error(
    {
      log_event: "api.call",
      result: "failed",
      err_code: error.code,
      err_message: error.cause?.message || error.message,
      http_method: method,
      http_route: route,
    },
    error instanceof BackendTimeoutError
      ? "API did not answer in time"
      : "API unreachable"
  );
}

/**
 * What every call to the API carries of the request served, through the
 * wrapper and the proxy alike: its `x-request-id`, and the visitor's address
 * as `X-Forwarded-For`, against which the API counts its limits per IP once
 * `TRUSTED_PROXIES` there names the BFF (ECCdigital/tickets#1512). None
 * outside a request.
 */
function requestHeaders() {
  const request = currentRequest();
  if (!request) return {};
  return {
    "x-request-id": request.requestId,
    "x-forwarded-for": request.clientAddress,
  };
}

/**
 * The wrapper for every call of the BFF to the API: the headers of the
 * request served (`requestHeaders`), a timeout of 30 s. An unreachable API
 * throws BackendUnreachableError, a timeout BackendTimeoutError, each logged
 * once as `api.call`. An error answer of the API comes back as it is, its
 * `code` noted for the request line.
 */
async function backendFetch(path, options = {}) {
  const route = `/${String(path).replace(/^\//, "").split("?")[0]}`;
  const url = `${apiBaseUrl}${path.startsWith("/") ? path : `/${path}`}`;
  const method = options.method || "GET";
  const headers = {
    Accept: "application/json",
    ...(options.headers || {}),
    ...requestHeaders(),
  };

  let body = options.body;
  if (body !== undefined && typeof body !== "string") {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetchWithTimeout(
      url,
      { method, headers, body },
      API_TIMEOUT_MS
    );
  } catch (error) {
    const failure =
      error instanceof BackendUnreachableError
        ? error
        : new BackendUnreachableError(error);
    logApiCallFailed({ method, route, error: failure });
    throw failure;
  }

  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  recordApiError(response.status, data);
  return { response, data, status: response.status, ok: response.ok };
}

/**
 * Answers an error caught around `backendFetch`: `502` when the backend is
 * unreachable, `504` when it timed out (both logged as `api.call`), `500`
 * for anything else, an own error logged on the request line.
 */
function sendCaughtError(res, error, fallbackMessage) {
  if (error instanceof BackendUnreachableError) {
    return res.status(error.status).json({
      success: false,
      message: error.publicMessage,
    });
  }
  recordOwnError(error);
  return res.status(500).json({ success: false, message: fallbackMessage });
}

module.exports = {
  API_TIMEOUT_MS,
  backendFetch,
  BackendTimeoutError,
  BackendUnreachableError,
  fetchWithTimeout,
  logApiCallFailed,
  requestHeaders,
  sendCaughtError,
};
