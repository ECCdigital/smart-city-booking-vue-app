// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dockerMissing, startNginx } from "@tests/unit/support/nginx";

// The edge strips /admin before the container, or hands it on.
const VARIANTS = [
  { stripPrefix: "true", base: "" },
  { stripPrefix: "false", base: "/admin" },
];

describe.skipIf(dockerMissing).each(VARIANTS)(
  "access log of nginx with STRIP_PREFIX=$stripPrefix",
  ({ stripPrefix, base }) => {
    let nginx;
    let starting;

    beforeAll(async () => {
      starting = startNginx({
        BASE_URL: "/admin",
        STRIP_PREFIX: stripPrefix,
        // Nothing listens there: the line is written all the same.
        ADMIN_BFF_UPSTREAM: "http://127.0.0.1:3001",
      });
      nginx = await starting;
    }, 120000);

    // Waits for a start that outlasts beforeAll, such as a slow image pull, so
    // its container goes too. A failed start has removed its own.
    afterAll(
      () =>
        starting.then(
          ({ close }) => close(),
          () => {}
        ),
      120000
    );

    it("names the path of a page without the SSO ticket", async () => {
      const line = await nginx.accessLine(
        `${base}/login/sso?flow=confirm&ticket=abc123`
      );

      expect(line).toContain(`"GET ${base}/login/sso HTTP/1.1" 200 `);
      expect(line).not.toContain("abc123");
    });

    it("names the path of a call to the BFF without the OIDC code", async () => {
      const line = await nginx.accessLine(
        `${base}/api/auth/sso/callback?code=xyz&state=s1`
      );

      expect(line).toContain(`"GET ${base}/api/auth/sso/callback HTTP/1.1" `);
      expect(line).not.toMatch(/code=|state=/);
    });

    it("names the referer without the token of a reset link", async () => {
      const line = await nginx.accessLine(`${base}/silent-check-sso.html`, {
        Referer: "https://example.test/admin/password/reset?token=geheim&id=x",
      });

      expect(line).toContain(' "https://example.test/admin/password/reset" ');
      expect(line).not.toContain("geheim");
    });

    it("keeps the other fields of the line", async () => {
      const line = await nginx.accessLine(`${base}/login`, {
        "X-Forwarded-For": "203.0.113.7",
      });

      // "app\n" is 4 bytes; nginx writes "-" where no referer came.
      expect(line).toMatch(
        /^[\d.]+ - - \[[^\]]+\] "GET \S+ HTTP\/1\.1" 200 4 "-" "spec-\d+" "203\.0\.113\.7"$/
      );
    });

    it("is a config nginx accepts", async () => {
      await expect(nginx.testConfig()).resolves.toBeDefined();
    });
  }
);
