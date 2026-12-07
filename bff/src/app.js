const express = require("express");
const cookieParser = require("cookie-parser");
const cors = require("cors");
const { corsOrigins } = require("./config");
const authRoutes = require("./routes/auth");
const ssoRoutes = require("./routes/sso");
const { createBrowserErrorsRoute } = require("./routes/browserErrors");
const { createApiProxy } = require("./proxy");
const { createCsrfGuard } = require("./csrf");
const { createRequestLog } = require("./requestLog");

function createApp() {
  const app = express();

  app.disable("x-powered-by");

  // request_id first, so every line and every call to the API carries it
  app.use(createRequestLog());

  if (corsOrigins.length > 0) {
    app.use(
      cors({
        origin: corsOrigins,
        credentials: true,
      })
    );
  }

  app.use(cookieParser());

  app.get("/health", (_req, res) => {
    res.json({ ok: true, service: "admin-bff" });
  });

  // Errors from the browser: own origin check, own JSON parser, always 204,
  // so ahead of the CSRF guard and the proxy to the API.
  app.use(createBrowserErrorsRoute());

  // Cookie CSRF: SameSite=lax + optional Origin/Referer vs PUBLIC_ORIGIN allowlist
  app.use(createCsrfGuard());

  // JSON body only for BFF-owned auth routes (proxy streams its own body)
  app.use("/auth/sso", express.json({ limit: "1mb" }), ssoRoutes);
  app.use("/auth", express.json({ limit: "1mb" }), authRoutes);

  // Everything else → backend with Bearer from cookies
  app.use(createApiProxy());

  return app;
}

module.exports = { createApp };
