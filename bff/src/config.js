const fs = require("fs");
const path = require("path");
const { log } = require("./logger");

/** A setting the BFF cannot start with: one fatal line, then exit. */
function failStart(msg) {
  log().fatal(
    { log_event: "bff.start", result: "failed", err_code: "config_invalid" },
    msg
  );
  process.exit(1);
}

/**
 * Load KEY=VALUE lines into process.env when the key is unset.
 * Later files win over earlier ones for still-unset keys only;
 * real process env (Docker / shell) always wins.
 */
function loadEnvFile(envPath) {
  if (!fs.existsSync(envPath)) return;

  const text = fs.readFileSync(envPath, "utf8");
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

function parseBool(value, fallback) {
  if (value === undefined || value === null || value === "") {
    return fallback;
  }
  return String(value).toLowerCase() === "true";
}

function firstEnv(...keys) {
  for (const key of keys) {
    const value = process.env[key];
    if (value !== undefined && value !== null && String(value).trim() !== "") {
      return String(value).trim();
    }
  }
  return "";
}

function stripTrailingSlash(value) {
  return String(value || "").replace(/\/$/, "");
}

// Repo root .env (UI) first, then bff/.env overrides — same keys work for both.
loadEnvFile(path.join(__dirname, "..", "..", ".env"));
loadEnvFile(path.join(__dirname, "..", ".env"));

const isProduction = process.env.NODE_ENV === "production";
const DEFAULT_API_BASE_URL = "http://localhost:8081";

// Prefer BFF-specific names; fall back to Admin UI env names.
let apiBaseUrl = stripTrailingSlash(
  firstEnv("API_BASE_URL", "VUE_APP_SERVER_BASE_URL")
);
if (!apiBaseUrl) {
  if (isProduction) {
    failStart(
      "API_BASE_URL or VUE_APP_SERVER_BASE_URL is required in production"
    );
  }
  apiBaseUrl = DEFAULT_API_BASE_URL;
  log().warn(
    { log_event: "bff.config", result: "skipped" },
    `API_BASE_URL / VUE_APP_SERVER_BASE_URL not set, using ${DEFAULT_API_BASE_URL}`
  );
}

const cookieSecure =
  process.env.COOKIE_SECURE !== undefined && process.env.COOKIE_SECURE !== ""
    ? parseBool(process.env.COOKIE_SECURE, false)
    : parseBool(process.env.VUE_APP_IS_PRODUCTION, isProduction);

const corsOrigins = (process.env.CORS_ORIGINS || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

// Browser-facing BFF path (must match VUE_APP_BFF_BASE_URL in the SPA)
const bffPublicPath = stripTrailingSlash(
  firstEnv("BFF_PUBLIC_PATH", "VUE_APP_BFF_BASE_URL")
);

// Admin SPA base path for post-SSO redirects ("" or "/admin")
const spaBasePath = stripTrailingSlash(
  firstEnv("ADMIN_SPA_BASE_PATH", "BASE_URL")
);

/**
 * Parse PUBLIC_ORIGIN / PUBLIC_ORIGINS into a canonical allowlist.
 * Both env vars are merged (no override). Empty / unset → no allowlist (dev).
 * Set but zero valid entries → fail-closed startup error.
 */
function parsePublicOrigins() {
  const rawParts = [];
  for (const key of ["PUBLIC_ORIGIN", "PUBLIC_ORIGINS"]) {
    const value = process.env[key];
    if (value === undefined || value === null || String(value).trim() === "") {
      continue;
    }
    for (const part of String(value).split(",")) {
      const trimmed = part.trim();
      if (trimmed) rawParts.push(trimmed);
    }
  }

  if (rawParts.length === 0) {
    return [];
  }

  const seen = new Set();
  const origins = [];
  for (const entry of rawParts) {
    try {
      const origin = new URL(entry).origin;
      if (!seen.has(origin)) {
        seen.add(origin);
        origins.push(origin);
      }
    } catch {
      log().warn(
        { log_event: "bff.config", result: "skipped" },
        "PUBLIC_ORIGIN: skipping an invalid entry"
      );
    }
  }

  if (origins.length === 0) {
    failStart(
      "PUBLIC_ORIGIN / PUBLIC_ORIGINS is set but no valid origins could be parsed"
    );
  }

  return origins;
}

// The Admin UI's `hidden` source maps (`js/<file>.js.map`), beside the BFF in
// the image (see the root Dockerfile); none in a dev checkout.
const sourceMapDir =
  firstEnv("SOURCE_MAP_DIR") || path.join(__dirname, "..", "sourcemaps");

// nginx's root with the served bundle, its placeholders replaced at start.
const adminUiRoot = firstEnv("ADMIN_UI_ROOT") || "/app";

// Browser-facing origins for OIDC redirect_uri + CSRF (comma-separated allowlist)
const publicOrigins = parsePublicOrigins();

module.exports = {
  apiBaseUrl,
  port: Number(process.env.PORT) || 3001,
  cookieSecure,
  corsOrigins,
  bffPublicPath,
  spaBasePath,
  publicOrigins,
  sourceMapDir,
  adminUiRoot,
};
