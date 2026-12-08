// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  accessTokenAnswering,
  HANGING_ACCESS_TOKEN,
  HANGING_PATH,
  HANGING_PDF_PREVIEW_PATH,
  MISSING_BOOKING_CODE,
  MISSING_BOOKING_PATH,
  SLOW_API_MS,
  SLOW_PATH,
  startBff,
  UNREACHABLE_API,
  VALID_ACCESS_TOKEN,
} from "@tests/unit/support/bff";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

let bff;

afterEach(async () => {
  vi.useRealTimers();
  await bff?.close();
  bff = null;
});

function get(path, { headers = {}, token, signal } = {}) {
  return fetch(`${bff.url}${path}`, {
    signal,
    headers: {
      ...headers,
      ...(token ? { Cookie: `access-token=${token}` } : {}),
    },
  });
}

function seenByApi(path) {
  return bff.backendRequests.filter((request) => request.path === path);
}

describe("request_id — one new id per request, the same at the API and in the answer", () => {
  it("ignores an id from outside and hands its own to the API through the proxy", async () => {
    bff = await startBff();

    const response = await get("/api/tenant-a/bookings", {
      headers: { "x-request-id": "fremd" },
      token: VALID_ACCESS_TOKEN,
    });

    expect(response.status).toBe(200);
    const requestId = response.headers.get("x-request-id");
    expect(requestId).toMatch(UUID);
    expect(seenByApi("/api/tenant-a/bookings")).toEqual([
      expect.objectContaining({ requestId }),
    ]);
  });

  it("hands its id to the API through the wrapper on /auth/me", async () => {
    bff = await startBff();

    const response = await get("/auth/me", { token: VALID_ACCESS_TOKEN });

    expect(response.status).toBe(200);
    const requestId = response.headers.get("x-request-id");
    expect(requestId).toMatch(UUID);
    expect(seenByApi("/auth/me")).toEqual([
      expect.objectContaining({ requestId }),
    ]);
  });

  it("gives every request an id of its own", async () => {
    bff = await startBff();

    const first = await get("/health");
    const second = await get("/health");

    expect(first.headers.get("x-request-id")).toMatch(UUID);
    expect(second.headers.get("x-request-id")).toMatch(UUID);
    expect(first.headers.get("x-request-id")).not.toBe(
      second.headers.get("x-request-id")
    );
  });
});

describe("http.request — only from status 400 on or above 2 s", () => {
  it("writes no line for a quick 200", async () => {
    bff = await startBff();

    const response = await get("/api/tenant-a/bookings", {
      token: VALID_ACCESS_TOKEN,
    });

    expect(response.status).toBe(200);
    expect(bff.lines()).toEqual([]);
  });

  it("writes the API's 404 through the proxy on info with the API's code", async () => {
    bff = await startBff();

    const response = await get(MISSING_BOOKING_PATH, {
      token: VALID_ACCESS_TOKEN,
    });

    expect(response.status).toBe(404);
    expect(bff.lines()).toEqual([
      expect.objectContaining({
        level: 30,
        log_event: "http.request",
        msg: expect.any(String),
        version: expect.any(String),
        request_id: response.headers.get("x-request-id"),
        http_method: "GET",
        http_route: "/*",
        http_status: 404,
        duration_ms: expect.any(Number),
        err_code: MISSING_BOOKING_CODE,
        tenant_id: "tenant-a",
      }),
    ]);
  });

  it("writes a 200 slower than 2 s on info", async () => {
    bff = await startBff();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "hrtime"] });

    const pending = get(SLOW_PATH, { token: VALID_ACCESS_TOKEN });
    while (seenByApi(SLOW_PATH).length === 0) {
      await new Promise((resolve) => setImmediate(resolve));
    }
    await vi.advanceTimersByTimeAsync(SLOW_API_MS);
    vi.useRealTimers();
    const response = await pending;
    await response.text();

    expect(response.status).toBe(200);
    const [line] = bff.lines();
    expect(line).toEqual(
      expect.objectContaining({
        level: 30,
        log_event: "http.request",
        http_route: "/*",
        http_status: 200,
      })
    );
    expect(line.duration_ms).toBeGreaterThan(2000);
    expect(line).not.toHaveProperty("err_code");
  });

  it("names the BFF's own route, never the path with its values", async () => {
    bff = await startBff();

    const response = await get("/auth/me");

    expect(response.status).toBe(401);
    expect(bff.lines()).toEqual([
      expect.objectContaining({
        level: 30,
        log_event: "http.request",
        http_route: "/auth/me",
        http_status: 401,
        err_code: "unauthorized",
      }),
    ]);
  });
});

describe("tenant_id — on a line through the proxy whose path names a tenant", () => {
  it.each([
    ["/api/tenant-a/bookables/7", "tenant-a"],
    ["/api/tenants/tenant-a/users", "tenant-a"],
    ["/api/v2/tenant-a/geo/search", "tenant-a"],
    ["/api/instances/reports", undefined],
    ["/api/tenants/count/check", undefined],
    ["/api/tenants", undefined],
    ["/api/users/7", undefined],
    ["/api/v2/dashboard/summary", undefined],
  ])("%s carries tenant_id %s", async (path, tenantId) => {
    bff = await startBff();

    const response = await get(path, { token: VALID_ACCESS_TOKEN });

    expect(response.status).toBe(404);
    const [line] = bff.lines();
    expect(line).toEqual(
      expect.objectContaining({ log_event: "http.request", http_route: "/*" })
    );
    expect(line.tenant_id).toBe(tenantId);
  });

  it("names the tenant on the api.call of a timeout, too", async () => {
    bff = await startBff();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

    const pending = get(HANGING_PATH, { token: VALID_ACCESS_TOKEN });
    await untilApiSees(HANGING_PATH);
    await vi.advanceTimersByTimeAsync(30_000);
    vi.useRealTimers();
    await pending;

    expect(bff.lines().map((line) => line.tenant_id)).toEqual([
      "tenant-a",
      "tenant-a",
    ]);
  });
});

describe("an error of the API — on info with its code, never on error", () => {
  it("keeps the API's 500 handed on by /auth/me on info", async () => {
    bff = await startBff();

    const response = await get("/auth/me", {
      token: accessTokenAnswering(500),
    });

    expect(response.status).toBe(500);
    const lines = bff.lines();
    expect(lines).toEqual([
      expect.objectContaining({
        level: 30,
        log_event: "http.request",
        http_status: 500,
        err_code: "http_500",
      }),
    ]);
  });
});

describe("api.call — on error only when the API is unreachable or too slow", () => {
  it.each([
    ["the wrapper", "/auth/me", "/auth/me"],
    ["the proxy", "/api/tenant-a/bookings", "/*"],
  ])(
    "answers 502 with backend_unreachable through %s",
    async (_via, path, route) => {
      bff = await startBff({ API_BASE_URL: UNREACHABLE_API });

      const response = await get(path, { token: VALID_ACCESS_TOKEN });

      expect(response.status).toBe(502);
      // A fixed message: the API's address stays out of the browser.
      expect(await response.json()).toEqual({
        success: false,
        message: "Bad gateway",
      });
      const requestId = response.headers.get("x-request-id");
      const lines = bff.lines();
      expect(lines).toEqual([
        expect.objectContaining({
          level: 50,
          log_event: "api.call",
          result: "failed",
          err_code: "backend_unreachable",
          request_id: requestId,
        }),
        expect.objectContaining({
          level: 30,
          log_event: "http.request",
          http_route: route,
          http_status: 502,
          err_code: "backend_unreachable",
          request_id: requestId,
        }),
      ]);
    }
  );
});

/** Until the API has the request, so the BFF's timer runs. */
async function untilApiSees(path) {
  while (seenByApi(path).length === 0) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

/** `fetch` of `path`, with `answered` telling whether it came back yet. */
function pendingRequest(path, init = {}) {
  const request = { answered: false };
  request.response = fetch(`${bff.url}${path}`, {
    ...init,
    headers: { Cookie: `access-token=${VALID_ACCESS_TOKEN}` },
  }).then((response) => {
    request.answered = true;
    return response;
  });
  return request;
}

describe("the timeout to the API — 30 s", () => {
  it.each([
    ["the wrapper", "/auth/me", HANGING_ACCESS_TOKEN, "/auth/me"],
    ["the proxy", HANGING_PATH, VALID_ACCESS_TOKEN, "/*"],
  ])(
    "answers 504 with backend_timeout after 30 s through %s, not before",
    async (_via, path, token, route) => {
      bff = await startBff();
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

      let answered = false;
      const pending = get(path, { token }).then((response) => {
        answered = true;
        return response;
      });
      await untilApiSees(path);

      await vi.advanceTimersByTimeAsync(29_999);
      expect(answered).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      vi.useRealTimers();
      const response = await pending;

      expect(response.status).toBe(504);
      expect(await response.clone().json()).toEqual({
        success: false,
        message: "Gateway timeout",
      });
      expect(bff.lines()).toEqual([
        expect.objectContaining({
          level: 50,
          log_event: "api.call",
          result: "failed",
          err_code: "backend_timeout",
          http_route: route,
        }),
        expect.objectContaining({
          level: 30,
          log_event: "http.request",
          http_route: route,
          http_status: 504,
          err_code: "backend_timeout",
        }),
      ]);
    }
  );

  it("waits 90 s for the PDF preview of a tenant", async () => {
    bff = await startBff();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

    const preview = pendingRequest(HANGING_PDF_PREVIEW_PATH, {
      method: "POST",
    });
    await untilApiSees(HANGING_PDF_PREVIEW_PATH);

    await vi.advanceTimersByTimeAsync(89_999);
    expect(preview.answered).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    vi.useRealTimers();
    const response = await preview.response;

    expect(response.status).toBe(504);
    expect(bff.lines()).toEqual([
      expect.objectContaining({
        level: 50,
        log_event: "api.call",
        err_code: "backend_timeout",
      }),
      expect.objectContaining({
        log_event: "http.request",
        http_status: 504,
      }),
    ]);
  });
});

describe("a request the browser aborts — not an error of the API", () => {
  async function until(condition) {
    for (let i = 0; i < 1000 && !condition(); i += 1) {
      await new Promise((resolve) => setImmediate(resolve));
    }
  }

  it("gives up on the API as well and writes no api.call", async () => {
    bff = await startBff();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const browser = new AbortController();

    const pending = get(HANGING_PATH, {
      token: VALID_ACCESS_TOKEN,
      signal: browser.signal,
    }).catch((error) => error.name);
    await untilApiSees(HANGING_PATH);
    browser.abort();
    expect(await pending).toBe("AbortError");

    await until(() => seenByApi(HANGING_PATH)[0].closed);
    expect(seenByApi(HANGING_PATH)[0].closed).toBe(true);
    await vi.advanceTimersByTimeAsync(30_000);

    expect(bff.lines()).toEqual([]);
  });
});

describe("an own error of the BFF — one line on error with its stack", () => {
  it("writes the 500 of a failed sign-in as internal_error", async () => {
    bff = await startBff();

    const response = await fetch(`${bff.url}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: "erika@example.de", password: "geheim" }),
    });

    expect(response.status).toBe(500);
    expect(bff.lines()).toEqual([
      expect.objectContaining({
        level: 50,
        log_event: "http.request",
        http_route: "/auth/login",
        http_status: 500,
        err_code: "internal_error",
        err_message: expect.any(String),
        err_stack: expect.stringContaining("auth.js"),
      }),
    ]);
  });
});

describe("debug — only while LOG_LEVEL asks for it", () => {
  function cancelledAtKeycloak() {
    return fetch(
      `${bff.url}/auth/sso/callback?error=access_denied&state=abgebrochen`,
      { redirect: "manual" }
    );
  }

  it("writes nothing for a sign-in cancelled at Keycloak on info", async () => {
    bff = await startBff();

    const response = await cancelledAtKeycloak();

    expect(response.status).toBe(302);
    expect(bff.lines()).toEqual([]);
  });

  it("names Keycloak's code on debug", async () => {
    bff = await startBff({ LOG_LEVEL: "debug" });

    const response = await cancelledAtKeycloak();

    expect(response.status).toBe(302);
    expect(bff.lines()).toEqual([
      expect.objectContaining({
        level: 20,
        log_event: "sso.callback",
        result: "rejected",
        reason: "access_denied",
      }),
    ]);
  });
});
