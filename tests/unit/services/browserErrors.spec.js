import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Vue from "vue";
import VueRouter from "vue-router";
import { reportBrowserErrors } from "@/services/browserErrors";

Vue.use(VueRouter);

let stopReporting;
let previousErrorHandler;

beforeEach(() => {
  previousErrorHandler = Vue.config.errorHandler;
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.resolve({ status: 204 }))
  );
  vi.stubEnv("VUE_APP_AUTH_MODE", "bff");
  vi.stubEnv("VUE_APP_BFF_BASE_URL", "/admin/api");
  vi.stubEnv("VUE_APP_VERSION", "4.6.0");
});

afterEach(() => {
  stopReporting?.();
  stopReporting = null;
  Vue.config.errorHandler = previousErrorHandler;
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/** A stack with a frame of the Admin UI's own bundle. */
function ownStack(message, frame = "a.loadBookings") {
  return [
    `TypeError: ${message}`,
    `    at ${frame} (${window.location.origin}/admin/js/chunk-bookings.3f2a1b.js:1:121)`,
  ].join("\n");
}

function ownError(message, frame) {
  const error = new TypeError(message);
  error.stack = ownStack(message, frame);
  return error;
}

async function startOn(path) {
  const router = new VueRouter({
    mode: "abstract",
    routes: [{ path: "/bookings/:id", component: { render: (h) => h("div") } }],
  });
  await router.push(path);
  stopReporting = reportBrowserErrors({ Vue, router });
  return router;
}

function sentReports() {
  return fetch.mock.calls.map(([url, init]) => ({
    url,
    init,
    body: JSON.parse(init.body),
  }));
}

function fireWindowError(error) {
  window.dispatchEvent(
    new ErrorEvent("error", { error, message: error?.message })
  );
}

function fireUnhandledRejection(reason) {
  const event = new Event("unhandledrejection");
  event.reason = reason;
  window.dispatchEvent(event);
}

describe("reportBrowserErrors — what the Admin UI sends to its BFF", () => {
  it("reports an error of a component to <BFF base>/browser-errors", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await startOn("/bookings/7");

    const Broken = {
      render: (h) => h("div"),
      mounted() {
        throw ownError("Cannot read properties of undefined (reading 'items')");
      },
    };
    new Vue(Broken).$mount();

    expect(sentReports()).toEqual([
      {
        url: "/admin/api/browser-errors",
        init: expect.objectContaining({
          method: "POST",
          keepalive: true,
          credentials: "omit",
          headers: { "content-type": "application/json" },
        }),
        body: {
          err_name: "TypeError",
          err_message: "Cannot read properties of undefined (reading 'items')",
          err_stack: ownStack(
            "Cannot read properties of undefined (reading 'items')"
          ),
          page_route: "/bookings/:id",
          client_version: "4.6.0",
        },
      },
    ]);
  });

  it("hands the error on to the handler that was there before", async () => {
    const before = vi.fn();
    Vue.config.errorHandler = before;
    await startOn("/bookings/7");

    const error = ownError("boom");
    Vue.config.errorHandler(error, null, "mounted hook");

    expect(before).toHaveBeenCalledWith(error, null, "mounted hook");
  });

  it("reports window error and unhandledrejection", async () => {
    await startOn("/bookings/7");

    fireWindowError(ownError("thrown", "a.onClick"));
    fireUnhandledRejection(ownError("rejected", "a.save"));

    expect(sentReports().map((report) => report.body.err_message)).toEqual([
      "thrown",
      "rejected",
    ]);
  });

  it("reports every error once and at most 5 per page load", async () => {
    await startOn("/bookings/7");

    const same = ownError("again");
    fireWindowError(same);
    fireWindowError(ownError("again"));
    for (let i = 0; i < 10; i += 1) {
      fireWindowError(ownError(`error ${i}`));
    }

    expect(sentReports().map((report) => report.body.err_message)).toEqual([
      "again",
      "error 0",
      "error 1",
      "error 2",
      "error 3",
    ]);
  });

  it("keeps a report under the BFF's 8 KB", async () => {
    await startOn("/bookings/7");

    const deep = ownError("x".repeat(5000));
    deep.stack +=
      "\n    at a.deeper (https://elsewhere.example/x.js:1:1)".repeat(500);
    fireWindowError(deep);

    const [{ init }] = sentReports();
    expect(new Blob([init.body]).size).toBeLessThanOrEqual(8 * 1024);
  });

  it("reports nothing without a frame of the own bundle", async () => {
    await startOn("/bookings/7");

    const extension = new Error("from an extension");
    extension.stack =
      "Error: from an extension\n    at chrome-extension://abc/content.js:1:10";
    const foreign = new Error("from a foreign script");
    foreign.stack =
      "Error: from a foreign script\n    at https://widget.usersnap.com/js/load.js:1:10";
    fireWindowError(extension);
    fireWindowError(foreign);
    window.dispatchEvent(new ErrorEvent("error", { message: "Script error." }));
    fireUnhandledRejection("a plain string");

    expect(fetch).not.toHaveBeenCalled();
  });

  it("reports a chunk that failed to load, which has no frame of its own", async () => {
    await startOn("/bookings/7");

    const chunk = new Error(
      "Loading chunk 412 failed.\n(error: https://admin.example/js/412.8c1d.js)"
    );
    chunk.name = "ChunkLoadError";
    chunk.stack = "ChunkLoadError: Loading chunk 412 failed.";
    const css = new Error(
      "Loading CSS chunk 77 failed.\n(https://admin.example/css/77.css)"
    );
    css.stack = "Error: Loading CSS chunk 77 failed.";
    fireUnhandledRejection(chunk);
    fireUnhandledRejection(css);

    expect(sentReports().map((report) => report.body.err_message)).toEqual([
      chunk.message,
      css.message,
    ]);
  });

  it("reports no failed call of the BFF", async () => {
    await startOn("/bookings/7");

    const failedCall = ownError("Request failed with status code 500");
    failedCall.isAxiosError = true;
    fireUnhandledRejection(failedCall);

    expect(fetch).not.toHaveBeenCalled();
  });

  it("uses neither cookie nor storage", async () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const getItem = vi.spyOn(Storage.prototype, "getItem");
    await startOn("/bookings/7");

    fireWindowError(ownError("boom"));

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][1].credentials).toBe("omit");
    expect(setItem).not.toHaveBeenCalled();
    expect(getItem).not.toHaveBeenCalled();
  });

  it("sends nothing in direct mode, without a BFF", async () => {
    vi.stubEnv("VUE_APP_AUTH_MODE", "direct");
    const before = Vue.config.errorHandler;
    await startOn("/bookings/7");

    // Without a listener of the reporter, vitest would take the event as
    // uncaught; the page's own listener keeps it.
    const page = vi.fn();
    window.addEventListener("error", page);
    fireWindowError(ownError("thrown"));
    fireUnhandledRejection(ownError("rejected"));
    window.removeEventListener("error", page);

    expect(fetch).not.toHaveBeenCalled();
    expect(Vue.config.errorHandler).toBe(before);
  });
});
