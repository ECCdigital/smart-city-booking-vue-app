const { createProxyMiddleware } = require("http-proxy-middleware");
const { apiBaseUrl } = require("./config");
const { getAccessToken } = require("./cookies");
const { currentRequest, recordApiError } = require("./logger");
const { BackendUnreachableError, logApiCallFailed } = require("./backend");

/** At most this much of an error answer is read for the API's `code`. */
const ERROR_BODY_LIMIT = 16 * 1024;

/**
 * Reads the `code` of the API's error answer as it streams past to the
 * browser, unchanged: an extra listener, the proxy still pipes every chunk.
 * Only an uncompressed JSON answer is read; any other keeps the status.
 */
function recordApiErrorOf(proxyRes, request) {
  const status = proxyRes.statusCode;
  if (status < 400) return;
  request.apiError = { status, code: null };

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
 * Generic proxy: browser → Admin BFF → Backend API with Bearer from cookie.
 * Auth routes under /auth/* are mounted first and are not proxied.
 * POSTs that need a JSON body (signup, login, …) must be BFF-owned —
 * express.json consumes the stream before this middleware runs.
 */
function createApiProxy() {
  return createProxyMiddleware({
    target: apiBaseUrl,
    changeOrigin: true,
    on: {
      proxyReq: (proxyReq, req) => {
        proxyReq.removeHeader("cookie");
        const request = currentRequest();
        if (request) {
          proxyReq.setHeader("x-request-id", request.requestId);
        }
        const accessToken = getAccessToken(req);
        if (accessToken) {
          proxyReq.setHeader("Authorization", `Bearer ${accessToken}`);
        } else {
          proxyReq.removeHeader("authorization");
        }
      },
      proxyRes: (proxyRes) => {
        const request = currentRequest();
        if (request) recordApiErrorOf(proxyRes, request);
      },
      error: (err, req, res) => {
        logApiCallFailed({
          method: req.method,
          route: "/*",
          error: new BackendUnreachableError(err),
        });
        if (!res.headersSent) {
          res.status(502).json({
            success: false,
            message: "Bad gateway",
          });
        }
      },
    },
  });
}

module.exports = { createApiProxy };
