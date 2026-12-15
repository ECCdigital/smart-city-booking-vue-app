const { AsyncResource } = require("node:async_hooks");
const { createProxyMiddleware } = require("http-proxy-middleware");
const { apiBaseUrl } = require("./config");
const { getAccessToken } = require("./cookies");
const { currentRequest, recordApiError, recordTenant } = require("./logger");
const {
  API_TIMEOUT_MS,
  BackendTimeoutError,
  BackendUnreachableError,
  logApiCallFailed,
  requestHeaders,
} = require("./backend");

/** At most this much of an error answer is read for the API's `code`. */
const ERROR_BODY_LIMIT = 16 * 1024;

/**
 * Reads the `code` of the API's error answer as it streams past to the
 * browser, unchanged: an extra listener, the proxy still pipes every chunk.
 * Only an uncompressed JSON answer is read; any other keeps the status.
 */
function readApiErrorAnswer(proxyRes, request) {
  const status = proxyRes.statusCode;
  if (status < 400) return;
  recordApiError(status, null, request);

  const type = String(proxyRes.headers["content-type"] || "");
  const encoding = String(proxyRes.headers["content-encoding"] || "identity");
  if (!type.includes("json") || encoding !== "identity") return;

  const chunks = [];
  let size = 0;
  proxyRes.on("data", (chunk) => {
    if (size >= ERROR_BODY_LIMIT) return;
    chunks.push(chunk);
    size += chunk.length;
  });
  proxyRes.on("end", () => {
    try {
      const data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      recordApiError(status, data, request);
    } catch {
      // not JSON after all: the status stands
    }
  });
}

/**
 * The API's own paths under `/api` and `/api/v2`; any other first segment
 * is a tenant (`/api/:tenant/…`, `/api/v2/:tenant/…`), as is the one after
 * `/api/tenants/` but `count` and `public`.
 */
const API_ROOTS = new Set([
  "access",
  "bookings",
  "catalog",
  "files",
  "holidays",
  "instances",
  "invitations",
  "memberships",
  "rules",
  "tenants",
  "users",
  "v2",
  "webhooks",
]);
const API_V2_ROOTS = new Set(["dashboard", "favorites", "instance"]);
const TENANTS_ROOTS = new Set(["count", "public"]);
const TENANT_ID = /^[\w.-]{1,100}$/;

/** The tenant an API path names, or `null`. */
function tenantOfPath(path) {
  const [api, first, second, third] = path.split("/").slice(1);
  if (api !== "api") return null;
  let tenantId = null;
  if (first === "tenants") {
    tenantId = TENANTS_ROOTS.has(second) ? null : second;
  } else if (first === "v2") {
    tenantId = third && !API_V2_ROOTS.has(second) ? second : null;
  } else if (second && !API_ROOTS.has(first)) {
    tenantId = first;
  }
  return tenantId && TENANT_ID.test(tenantId) ? tenantId : null;
}

/** The PDF preview renders on the API and may take longer than 30 s. */
const PDF_PREVIEW = /^\/api\/tenants\/[^/]+\/pdf-preview$/;
const PDF_PREVIEW_TIMEOUT_MS = 90_000;

function timeoutFor(req) {
  return PDF_PREVIEW.test(req.path) ? PDF_PREVIEW_TIMEOUT_MS : API_TIMEOUT_MS;
}

/**
 * Like the wrapper, the API has 30 s until its answer starts, else the
 * call ends as `backend_timeout` (504). A browser that leaves first ends the
 * call to the API, too: no answer is due, and no error of the API is logged.
 */
function limitCall(proxyReq, req, res) {
  const timeoutMs = timeoutFor(req);
  // Bound, so the `api.call` it leads to belongs to this request.
  const timer = setTimeout(
    AsyncResource.bind(() =>
      proxyReq.destroy(new BackendTimeoutError(timeoutMs))
    ),
    timeoutMs
  );
  proxyReq.on("response", () => clearTimeout(timer));
  proxyReq.on("close", () => clearTimeout(timer));
  res.on("close", () => {
    if (!res.writableFinished) proxyReq.destroy();
  });
}

function browserLeft(req, res) {
  return res.destroyed || req.socket.destroyed;
}

/**
 * Generic proxy: browser → Admin BFF → Backend API with Bearer from cookie.
 * Auth routes under /auth/* are mounted first and are not proxied.
 * POSTs that need a JSON body (signup, login, …) must be BFF-owned —
 * express.json consumes the stream before this middleware runs.
 */
function createApiProxy() {
  const proxy = createProxyMiddleware({
    target: apiBaseUrl,
    changeOrigin: true,
    on: {
      proxyReq: (proxyReq, req, res) => {
        proxyReq.removeHeader("cookie");
        for (const [name, value] of Object.entries(requestHeaders())) {
          proxyReq.setHeader(name, value);
        }
        const accessToken = getAccessToken(req);
        if (accessToken) {
          proxyReq.setHeader("Authorization", `Bearer ${accessToken}`);
        } else {
          proxyReq.removeHeader("authorization");
        }
        limitCall(proxyReq, req, res);
      },
      proxyRes: (proxyRes) => {
        const request = currentRequest();
        if (request) readApiErrorAnswer(proxyRes, request);
      },
      error: (err, req, res) => {
        if (browserLeft(req, res)) return;
        const error =
          err instanceof BackendUnreachableError
            ? err
            : new BackendUnreachableError(err);
        logApiCallFailed({ method: req.method, route: "/*", error });
        if (!res.headersSent) {
          res.status(error.status).json({
            success: false,
            message: error.publicMessage,
          });
        }
      },
    },
  });
  return function apiProxy(req, res, next) {
    recordTenant(tenantOfPath(req.path));
    return proxy(req, res, next);
  };
}

module.exports = { createApiProxy };
