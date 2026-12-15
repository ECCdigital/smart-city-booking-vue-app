// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import {
  RATE_LIMITED_CARD,
  RATE_LIMITED_ID,
  startBff,
} from "@tests/unit/support/bff";

let bff;

afterEach(async () => {
  await bff?.close();
  bff = null;
});

function post(path, body) {
  return fetch(`${bff.url}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("a spent limit of the backend — 429 with its Retry-After", () => {
  it.each([
    ["/auth/login", { id: RATE_LIMITED_ID, password: "geheim" }],
    ["/auth/card/signin", RATE_LIMITED_CARD],
    ["/auth/card/signup", RATE_LIMITED_CARD],
    ["/auth/forgot-password", { id: RATE_LIMITED_ID }],
  ])("POST %s hands both on", async (path, body) => {
    bff = await startBff();

    const response = await post(path, body);

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("120");
  });

  it("names no Retry-After on any other refusal", async () => {
    bff = await startBff();

    const response = await post("/auth/card/signin", {
      ...RATE_LIMITED_CARD,
      publicId: "4711",
    });

    expect(response.status).toBe(401);
    expect(response.headers.get("retry-after")).toBeNull();
  });
});
