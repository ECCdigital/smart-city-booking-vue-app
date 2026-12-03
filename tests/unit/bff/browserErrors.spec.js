// @vitest-environment node
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { startBff } from "@tests/unit/support/bff";

const bffRequire = createRequire(
  new URL("../../../bff/package.json", import.meta.url)
);
const { SourceMapGenerator } = bffRequire("source-map-js");

const BUNDLE_FILE = "chunk-bookings.3f2a1b.js";

const CHROME_UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.85 Safari/537.36";

let bff;
let mapDir;

afterEach(async () => {
  await bff?.close();
  bff = null;
  if (mapDir) rmSync(mapDir, { recursive: true, force: true });
  mapDir = null;
});

/**
 * A directory as the image holds it: `js/<bundle>.js.map` for the one bundle
 * file, mapping its line 1, column 120 (0-based) to
 * `src/views/BookingList.vue` line 42, column 8, function `loadBookings`.
 */
function sourceMapDir() {
  const dir = mkdtempSync(join(tmpdir(), "admin-maps-"));
  mkdirSync(join(dir, "js"));
  const map = new SourceMapGenerator({ file: BUNDLE_FILE });
  map.addMapping({
    generated: { line: 1, column: 120 },
    original: { line: 42, column: 8 },
    source: "webpack://smart-city-booking-vue-app/./src/views/BookingList.vue",
    name: "loadBookings",
  });
  writeFileSync(join(dir, "js", `${BUNDLE_FILE}.map`), map.toString());
  return dir;
}

async function startWithMaps(env = {}) {
  mapDir = sourceMapDir();
  bff = await startBff({ SOURCE_MAP_DIR: mapDir, ...env });
  return bff;
}

/** A report as the Admin UI sends it from its own origin. */
function report(body, { origin = bff.url, headers = {} } = {}) {
  return fetch(`${bff.url}/browser-errors`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin,
      "user-agent": CHROME_UA,
      ...headers,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function bundleStack(origin) {
  return [
    "TypeError: Cannot read properties of undefined (reading 'items')",
    `    at a.loadBookings (${origin}/admin/js/${BUNDLE_FILE}:1:121)`,
  ].join("\n");
}

function browserErrorLines() {
  return bff.lines().filter((line) => line.log_event === "browser.error");
}

describe("browser.error — a report from the Admin UI", () => {
  it("writes one line on error with the stack translated through the map", async () => {
    await startWithMaps();

    const response = await report({
      err_name: "TypeError",
      err_message: "Cannot read properties of undefined (reading 'items')",
      err_stack: bundleStack(bff.url),
      page_route: "/bookings/:id",
      client_version: "4.6.0",
    });

    expect(response.status).toBe(204);
    expect(browserErrorLines()).toEqual([
      expect.objectContaining({
        level: 50,
        log_event: "browser.error",
        err_code: "browser_error",
        err_message: "Cannot read properties of undefined (reading 'items')",
        err_stack:
          "TypeError: Cannot read properties of undefined (reading 'items') | at loadBookings (src/views/BookingList.vue:42:9)",
        stack_resolved: true,
        page_route: "/bookings/:id",
        client_version: "4.6.0",
        browser: "Chrome 131",
        request_id: response.headers.get("x-request-id"),
      }),
    ]);
  });

  it("keeps the raw stack with stack_resolved false when no map knows the file", async () => {
    bff = await startBff({ SOURCE_MAP_DIR: "/nowhere" });

    await report({
      err_message: "Cannot read properties of undefined (reading 'items')",
      err_stack: bundleStack(bff.url),
      page_route: "/bookings/:id",
      client_version: "4.6.0",
    });

    expect(browserErrorLines()).toEqual([
      expect.objectContaining({
        level: 50,
        err_code: "browser_error",
        err_stack: `TypeError: Cannot read properties of undefined (reading 'items') | at a.loadBookings (${bff.url}/admin/js/${BUNDLE_FILE}:1:121)`,
        stack_resolved: false,
      }),
    ]);
  });

  it("writes a chunk that failed to load on warn as chunk_load_failed", async () => {
    await startWithMaps();

    await report({
      err_name: "ChunkLoadError",
      err_message: "Loading chunk 731 failed.",
      err_stack: `ChunkLoadError: Loading chunk 731 failed.\n    at a.f.j (${bff.url}/admin/js/${BUNDLE_FILE}:1:121)`,
      page_route: "/bookings",
      client_version: "4.6.0",
    });

    expect(browserErrorLines()).toEqual([
      expect.objectContaining({
        level: 40,
        err_code: "chunk_load_failed",
        err_message: "Loading chunk 731 failed.",
      }),
    ]);
  });

  it("carries neither IP nor user agent nor any field the schema does not know", async () => {
    await startWithMaps();

    await report(
      {
        err_message: "boom",
        err_stack: bundleStack(bff.url),
        page_route: "/bookings",
        client_version: "4.6.0",
        user: "owner@example.de",
        extra: "dropped",
      },
      { headers: { "x-forwarded-for": "203.0.113.7" } }
    );

    const [line] = browserErrorLines();
    expect(Object.keys(line).sort()).toEqual(
      [
        "browser",
        "client_version",
        "err_code",
        "err_message",
        "err_stack",
        "level",
        "log_event",
        "msg",
        "page_route",
        "request_id",
        "stack_resolved",
        "time",
        "version",
      ].sort()
    );
    expect(JSON.stringify(line)).not.toContain("203.0.113.7");
    expect(JSON.stringify(line)).not.toContain("Mozilla");
  });
});

describe("browser.error — a bundle whose placeholders the container replaced", () => {
  const APP_FILE = "app.a232ce34.js";
  const BUILT =
    'var n="VUE_APP_NAME_PLACEHOLDER",u="__BASE_URL_PLACEHOLDER__/";function boom(){throw new Error("x")}';
  const SERVED =
    'var n="Buchungsplattform Kiel",u="/admin/";function boom(){throw new Error("x")}';

  /**
   * The image as the Dockerfile lays it out: map and built bundle beside the
   * BFF, the bundle nginx serves under the UI's root, its placeholders
   * replaced at the container's start.
   */
  function replacedBundle() {
    const dir = mkdtempSync(join(tmpdir(), "admin-image-"));
    const maps = join(dir, "sourcemaps");
    const root = join(dir, "app");
    mkdirSync(join(maps, "js"), { recursive: true });
    mkdirSync(join(root, "js"), { recursive: true });
    const map = new SourceMapGenerator({ file: APP_FILE });
    map.addMapping({
      generated: { line: 1, column: BUILT.indexOf("throw") },
      original: { line: 10, column: 2 },
      source: "webpack://smart-city-booking-vue-app/./src/main.js",
      name: "boom",
    });
    writeFileSync(join(maps, "js", `${APP_FILE}.map`), map.toString());
    writeFileSync(join(maps, "js", APP_FILE), BUILT);
    writeFileSync(join(root, "js", APP_FILE), SERVED);
    return { dir, maps, root };
  }

  it("translates a frame behind a replaced placeholder at its built column", async () => {
    const image = replacedBundle();
    mapDir = image.dir;
    bff = await startBff({
      SOURCE_MAP_DIR: image.maps,
      ADMIN_UI_ROOT: image.root,
    });
    const column = SERVED.indexOf("throw") + 1;

    await report({
      err_message: "x",
      err_stack: `Error: x\n    at boom (${bff.url}/admin/js/${APP_FILE}:1:${column})`,
    });

    expect(browserErrorLines()).toEqual([
      expect.objectContaining({
        err_stack: "Error: x | at boom (src/main.js:10:3)",
        stack_resolved: true,
      }),
    ]);
  });
});

describe("the stack translator — bundle lines read once", () => {
  it("reads each bundle once, also for frames on lines the bundle does not have", () => {
    const fs = bffRequire("fs");
    const { createStackTranslator } = bffRequire("./src/stackTrace.js");
    const dir = mkdtempSync(join(tmpdir(), "admin-image-"));
    mapDir = dir;
    const maps = join(dir, "sourcemaps");
    const root = join(dir, "app");
    mkdirSync(join(maps, "js"), { recursive: true });
    mkdirSync(join(root, "js"), { recursive: true });
    const file = "app.0f1e2d.js";
    const map = new SourceMapGenerator({ file });
    map.addMapping({
      generated: { line: 1, column: 4 },
      original: { line: 3, column: 0 },
      source: "webpack://smart-city-booking-vue-app/./src/main.js",
    });
    writeFileSync(join(maps, "js", `${file}.map`), map.toString());
    writeFileSync(join(maps, "js", file), "var boom=1;");
    writeFileSync(join(root, "js", file), "var boom=1;");
    const translate = createStackTranslator(maps, root);
    const reads = vi.spyOn(fs, "readFileSync");

    const frames = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
      .map((line) => `    at f (https://admin.example/js/${file}:${line}:5)`)
      .join("\n");
    translate(`Error: x\n${frames}`);
    translate(`Error: x\n${frames}`);

    const bundleReads = reads.mock.calls.filter(
      ([path]) => String(path).endsWith(`js/${file}`)
    );
    reads.mockRestore();
    expect(bundleReads).toHaveLength(2); // the built and the served bundle
  });
});

describe("browser-errors — always 204, no line off the rules", () => {
  it("writes no line for a report from a foreign origin", async () => {
    await startWithMaps();

    const response = await report(
      { err_message: "boom", err_stack: bundleStack(bff.url) },
      { origin: "https://evil.example" }
    );

    expect(response.status).toBe(204);
    expect(browserErrorLines()).toEqual([]);
  });

  it("takes an origin of PUBLIC_ORIGIN as its own behind a proxy that drops the port", async () => {
    mapDir = sourceMapDir();
    bff = await startBff({
      SOURCE_MAP_DIR: mapDir,
      PUBLIC_ORIGIN: "https://admin.example.de:8443",
    });

    await report(
      { err_message: "boom" },
      {
        origin: "https://admin.example.de:8443",
        headers: { "x-forwarded-host": "admin.example.de" },
      }
    );

    expect(browserErrorLines()).toHaveLength(1);
  });

  it("writes no line for a report without an origin", async () => {
    await startWithMaps();

    const response = await fetch(`${bff.url}/browser-errors`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ err_message: "boom" }),
    });

    expect(response.status).toBe(204);
    expect(browserErrorLines()).toEqual([]);
  });

  it("writes no line for a body of 9 KB", async () => {
    await startWithMaps();

    const response = await report({
      err_message: "boom",
      err_stack: "x".repeat(9 * 1024),
    });

    expect(response.status).toBe(204);
    expect(browserErrorLines()).toEqual([]);
  });

  it("writes no line for a report off the schema", async () => {
    await startWithMaps();

    const responses = await Promise.all([
      report({ err_stack: bundleStack(bff.url) }),
      report({ err_message: 42 }),
      report({ err_message: "boom", page_route: "/bookings?id=7" }),
      report("not json"),
    ]);

    expect(responses.map((response) => response.status)).toEqual([
      204, 204, 204, 204,
    ]);
    expect(browserErrorLines()).toEqual([]);
  });

  it("writes 10 lines for 11 reports of one address in a minute", async () => {
    await startWithMaps();

    const statuses = [];
    for (let i = 0; i < 11; i += 1) {
      const response = await report({ err_message: `boom ${i}` });
      statuses.push(response.status);
    }

    expect(statuses).toEqual(Array(11).fill(204));
    expect(browserErrorLines()).toHaveLength(10);
  });

  it("gives every address behind the proxy a budget of its own", async () => {
    await startWithMaps();

    for (let i = 0; i < 10; i += 1) {
      await report(
        { err_message: `boom ${i}` },
        { headers: { "x-forwarded-for": "203.0.113.7" } }
      );
    }
    await report(
      { err_message: "other address" },
      { headers: { "x-forwarded-for": "198.51.100.9" } }
    );
    // A forged address left of the edge's own entry spends the same budget.
    await report(
      { err_message: "forged" },
      { headers: { "x-forwarded-for": "198.51.100.10, 203.0.113.7" } }
    );

    expect(browserErrorLines().map((line) => line.err_message)).toEqual([
      ...Array.from({ length: 10 }, (_, i) => `boom ${i}`),
      "other address",
    ]);
  });

  it("is mounted ahead of the CSRF guard and the proxy to the API", async () => {
    mapDir = sourceMapDir();
    bff = await startBff({
      SOURCE_MAP_DIR: mapDir,
      PUBLIC_ORIGIN: "https://admin.example.de",
    });

    const response = await report(
      { err_message: "boom" },
      { origin: "https://evil.example" }
    );

    expect(response.status).toBe(204);
    expect(bff.backendRequests).toEqual([]);
  });
});
