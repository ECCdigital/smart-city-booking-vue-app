// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  behindEdge,
  CANCELLATION_LINK_PATH,
  LIMITED_CANCELLATION_LINK_PATH,
  startBff,
} from "@tests/unit/support/bff";

const ORIGIN = "http://localhost:8080";
const VISITOR = "203.0.113.7";

let bff;

beforeEach(async () => {
  bff = await startBff();
});

afterEach(() => bff.close());

/** The page's request, as nginx hands it to the BFF. */
function requestLink(path) {
  return fetch(`${bff.url}${path}`, {
    method: "POST",
    headers: {
      ...behindEdge(ORIGIN),
      Origin: ORIGIN,
      "X-Forwarded-For": VISITOR,
    },
  });
}

describe("a new cancellation link through the BFF", () => {
  it("names the visitor's address to the API, which counts by it", async () => {
    const response = await requestLink(CANCELLATION_LINK_PATH);

    expect(response.status).toBe(202);
    expect(bff.backendRequests).toEqual([
      expect.objectContaining({
        method: "POST",
        path: CANCELLATION_LINK_PATH,
        forwardedFor: VISITOR,
      }),
    ]);
  });

  it("hands a 429 on with its wait", async () => {
    const response = await requestLink(LIMITED_CANCELLATION_LINK_PATH);

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("1500");
    expect((await response.json()).params).toEqual({ retryAfterSeconds: 1500 });
  });
});
