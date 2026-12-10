import { getApiHttpBaseUrl, isBffAuthMode } from "@/services/auth/authMode";

/**
 * Errors in the browser go to the Admin BFF as `POST <BFF base>/browser-errors`,
 * which writes them as `browser.error` (log standard, ECCdigital/tickets#1419).
 *
 * Reported are `Vue.config.errorHandler` and the window's `error` and
 * `unhandledrejection`, each error once and at most 5 per page load. Not
 * reported are failed calls of the BFF and errors without a frame of the own
 * bundle (extensions, foreign scripts, `Script error.`); a chunk that failed
 * to load has none and is reported all the same. The report carries no
 * cookie and the reporter keeps nothing in storage. Without a BFF (direct
 * mode) nothing is sent.
 */

const MAX_REPORTS_PER_PAGE = 5;

/** The BFF takes at most 8 KB; the log keeps 500 characters of the message. */
const MAX_BODY_BYTES = 8 * 1024 - 256;
const MAX_MESSAGE_CHARS = 500;

function byteSize(text) {
  return new Blob([text]).size;
}

/** The report as JSON, its stack cut until it fits the BFF's limit. */
function encode(report) {
  let stack = report.err_stack.slice(0, MAX_BODY_BYTES);
  let json = JSON.stringify({ ...report, err_stack: stack });
  while (byteSize(json) > MAX_BODY_BYTES && stack.length > 0) {
    stack = stack.slice(0, Math.floor(stack.length * 0.8));
    json = JSON.stringify({ ...report, err_stack: stack });
  }
  return json;
}

/** A frame of the own bundle: `<this origin>/…/js/<file>.js:<line>:<column>`. */
function ownFramePattern() {
  const origin = window.location.origin.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`${origin}/(?:[^\\s()]*/)?js/[\\w.-]+\\.js:\\d+:\\d+`);
}

/**
 * A chunk webpack could not load, mostly after a deploy replaced the build.
 * The same rule as the BFF's, which writes it on warn.
 */
function isChunkLoadFailure(error) {
  return (
    error.name === "ChunkLoadError" ||
    /^Loading (?:CSS )?chunk \S+ failed/i.test(String(error.message || ""))
  );
}

function pageRoute(router) {
  const matched = router?.currentRoute?.matched || [];
  return matched.length ? matched[matched.length - 1].path || "/" : undefined;
}

export function reportBrowserErrors({ Vue, router }) {
  if (!isBffAuthMode()) return () => {};

  const endpoint = `${getApiHttpBaseUrl()}/browser-errors`;
  const ownFrame = ownFramePattern();
  const seen = new Set();
  let sent = 0;

  function report(error) {
    if (!error || typeof error !== "object") return;
    if (error.isAxiosError) return;
    const stack = typeof error.stack === "string" ? error.stack : "";
    const frame = stack.match(ownFrame)?.[0];
    if (!frame && !isChunkLoadFailure(error)) return;

    const message = String(error.message || error.name || "Error");
    const key = `${error.name}|${message}|${frame ?? ""}`;
    if (seen.has(key) || sent >= MAX_REPORTS_PER_PAGE) return;
    seen.add(key);
    sent += 1;

    const body = encode({
      err_name: error.name ? String(error.name).slice(0, 100) : undefined,
      err_message: message.slice(0, MAX_MESSAGE_CHARS),
      err_stack: stack,
      page_route: pageRoute(router),
      client_version: process.env.VUE_APP_VERSION || undefined,
    });
    // Plain fetch, not ApiClientService: no cookie, keepalive to survive a
    // page that is leaving, and no refresh on 401 that could loop back here.
    try {
      fetch(endpoint, {
        method: "POST",
        keepalive: true,
        credentials: "omit",
        headers: { "content-type": "application/json" },
        body,
      }).catch(() => {});
    } catch {
      // Reporting never adds an error of its own.
    }
  }

  const previous = Vue.config.errorHandler;
  Vue.config.errorHandler = (error, vm, info) => {
    report(error);
    if (previous) {
      previous(error, vm, info);
    } else {
      // What Vue does without a handler of its own.
      console.error(error);
    }
  };
  const onError = (event) => report(event.error);
  const onRejection = (event) => report(event.reason);
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);

  return function stop() {
    Vue.config.errorHandler = previous;
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onRejection);
  };
}
