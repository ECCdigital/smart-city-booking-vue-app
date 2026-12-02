// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import { startBff } from "@tests/unit/support/bff";

let bff;

afterEach(async () => {
  await bff?.close();
  bff = null;
});

/** A POST through the proxy, as the browser on `host` sends it. */
function post(headers, host = "admin.example.de") {
  return fetch(`${bff.url}/api/tenant-a/bookings`, {
    method: "POST",
    headers: {
      "x-forwarded-proto": "https",
      "x-forwarded-host": host,
      ...headers,
    },
  });
}

describe("the CSRF guard — a cookie request only from an own origin", () => {
  it.each([
    ["the own Origin", { origin: "https://admin.example.de" }],
    ["the own Referer", { referer: "https://admin.example.de/admin/bookings" }],
    ["neither Origin nor Referer", {}],
  ])("lets a POST with %s through", async (_with, headers) => {
    bff = await startBff({ PUBLIC_ORIGIN: "https://admin.example.de" });

    const response = await post(headers);

    expect(response.status).not.toBe(419);
  });

  it.each([
    ["a foreign Origin", { origin: "https://evil.example" }],
    ["a foreign Referer", { referer: "https://evil.example/page" }],
    ["an Origin that is no URL", { origin: "null" }],
  ])("answers 419 to a POST with %s", async (_with, headers) => {
    bff = await startBff({ PUBLIC_ORIGIN: "https://admin.example.de" });

    const response = await post(headers);

    expect(response.status).toBe(419);
  });

  it("takes an origin of PUBLIC_ORIGIN as its own behind a proxy that drops the port", async () => {
    bff = await startBff({ PUBLIC_ORIGIN: "https://admin.example.de:8443" });

    const response = await post({ origin: "https://admin.example.de:8443" });

    expect(response.status).not.toBe(419);
  });
});
