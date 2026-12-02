const express = require("express");
const { adminUiRoot, publicOrigins, sourceMapDir } = require("../config");
const { errMessage, log } = require("../logger");
const { getRequestOrigin } = require("../publicUrl");
const { createStackTranslator } = require("../stackTrace");

/**
 * `POST <BFF base>/browser-errors`: errors from the Admin UI's browser, as
 * one `browser.error` line each (log standard, ECCdigital/tickets#1419).
 *
 * The answer is always 204, whatever happens: a report from a foreign
 * origin, over 8 KB, off the schema or over the budget of its address writes
 * no line, and the browser learns nothing from it. The line carries no
 * person, no IP and no user agent.
 *
 * The wire format matches the Storefront's `/api/browser-errors`: a JSON
 * object with `err_message` (required), `err_name`, `err_stack`,
 * `page_route` and `client_version`. Every other field is dropped.
 */

const MAX_BODY = "8kb";

/** Reports per address and minute, a budget of its own. */
const REPORTS_PER_MINUTE = 10;
const MINUTE_MS = 60 * 1000;

const STRING_FIELDS = {
  err_name: { max: 100 },
  err_message: { max: 2000, required: true },
  err_stack: { max: 8192 },
  page_route: { max: 200, pattern: /^\/[^\s?#]*$/ },
  client_version: { max: 50, pattern: /^[\w.+-]+$/ },
};

/** The known fields of `body`, or `null` when it is off the schema. */
function readReport(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const report = {};
  for (const [field, rule] of Object.entries(STRING_FIELDS)) {
    const value = body[field];
    if (value === undefined || value === null) {
      if (rule.required) return null;
      continue;
    }
    if (typeof value !== "string" || value.length > rule.max) return null;
    if (rule.required && !value.trim()) return null;
    if (rule.pattern && !rule.pattern.test(value)) return null;
    report[field] = value;
  }
  return report;
}

/**
 * Only a browser on the BFF's own origin may report: one of PUBLIC_ORIGIN
 * where it is set (a proxy may drop the port from the forwarded host), else
 * the origin the request came to.
 */
function fromOwnOrigin(req) {
  const origin = req.get("origin");
  if (!origin) return false;
  if (publicOrigins.length > 0) {
    try {
      return publicOrigins.includes(new URL(origin).origin);
    } catch {
      return false;
    }
  }
  const own = getRequestOrigin(req);
  if (!own) return false;
  try {
    return new URL(origin).origin === new URL(own).origin;
  } catch {
    return false;
  }
}

const PRIVATE_ADDRESS =
  /^(?:127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|::1$|f[cd][0-9a-f]{2}:|fe80:)/i;

function bareAddress(address) {
  return String(address || "")
    .trim()
    .replace(/^::ffff:/i, "");
}

/**
 * The address a report counts against. The BFF sits behind nginx (and the
 * edge proxy), so the socket is a proxy: walking `X-Forwarded-For` from the
 * right, the first public address is the one the edge saw. Entries further
 * left come from the browser and are never trusted over it. Used for the
 * budget only, never logged.
 */
function clientAddress(req) {
  const hops = [
    bareAddress(req.socket.remoteAddress),
    ...String(req.get("x-forwarded-for") || "")
      .split(",")
      .map(bareAddress)
      .filter(Boolean)
      .reverse(),
  ];
  return hops.find((hop) => !PRIVATE_ADDRESS.test(hop)) || hops[0];
}

/** A fixed window per address; spent windows are swept on the way. */
function createBudget(limit, windowMs) {
  const windows = new Map();
  return function spend(key, now = Date.now()) {
    if (windows.size > 10000) {
      for (const [k, w] of windows) {
        if (now - w.start >= windowMs) windows.delete(k);
      }
    }
    const current = windows.get(key);
    if (!current || now - current.start >= windowMs) {
      windows.set(key, { start: now, count: 1 });
      return true;
    }
    current.count += 1;
    return current.count <= limit;
  };
}

/** Family and major version from the user agent, e.g. `Chrome 131`. */
function browserOf(userAgent) {
  const ua = String(userAgent || "");
  const families = [
    ["Edge", /\bEdg(?:e|A|iOS)?\/(\d+)/],
    ["Opera", /\bOPR\/(\d+)/],
    ["Samsung Internet", /\bSamsungBrowser\/(\d+)/],
    ["Firefox", /\b(?:Firefox|FxiOS)\/(\d+)/],
    ["Chrome", /\b(?:Chrome|CriOS)\/(\d+)/],
    ["Safari", /\bVersion\/(\d+)[\d.]*(?: Mobile\/\S+)? Safari\//],
  ];
  for (const [family, pattern] of families) {
    const match = pattern.exec(ua);
    if (match) return `${family} ${match[1]}`;
  }
  return "other";
}

/** A chunk the browser could not load after a deploy: warn, not error. */
function isChunkLoadFailure(report) {
  return (
    report.err_name === "ChunkLoadError" ||
    /^Loading (?:CSS )?chunk \S+ failed/i.test(report.err_message)
  );
}

function writeLine(report, req, translate) {
  const chunk = isChunkLoadFailure(report);
  const stack = report.err_stack ? translate(report.err_stack) : null;
  log()[chunk ? "warn" : "error"](
    {
      log_event: "browser.error",
      err_code: chunk ? "chunk_load_failed" : "browser_error",
      ...errMessage({ message: report.err_message }),
      ...(stack ? { err_stack: stack.errStack } : {}),
      stack_resolved: Boolean(stack?.stackResolved),
      ...(report.page_route ? { page_route: report.page_route } : {}),
      ...(report.client_version
        ? { client_version: report.client_version }
        : {}),
      browser: browserOf(req.get("user-agent")),
    },
    chunk ? "Chunk failed to load in the browser" : "Error in the browser"
  );
}

function createBrowserErrorsRoute() {
  const router = express.Router();
  const spend = createBudget(REPORTS_PER_MINUTE, MINUTE_MS);
  const translate = createStackTranslator(sourceMapDir, adminUiRoot);

  router.post(
    "/browser-errors",
    express.json({ limit: MAX_BODY }),
    (req, res) => {
      res.status(204).end();
      if (!fromOwnOrigin(req)) return;
      const report = readReport(req.body);
      if (!report) return;
      if (!spend(clientAddress(req))) return;
      writeLine(report, req, translate);
    },
    // A body over 8 KB or not JSON: still 204, no line.
    // eslint-disable-next-line no-unused-vars
    (_err, _req, res, _next) => {
      res.status(204).end();
    }
  );

  return router;
}

module.exports = { createBrowserErrorsRoute };
