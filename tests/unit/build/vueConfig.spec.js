// @vitest-environment node
import { createRequire } from "node:module";
import { afterEach, describe, expect, it, vi } from "vitest";

const rootRequire = createRequire(new URL("../../../", import.meta.url));

function loadVueConfig() {
  delete rootRequire.cache[rootRequire.resolve("./vue.config.js")];
  vi.spyOn(console, "log").mockImplementation(() => {});
  return rootRequire("./vue.config.js");
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("vue.config.js — source maps for the BFF, not for the web", () => {
  it("builds hidden source maps in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    const webpackConfig = {};

    loadVueConfig().configureWebpack(webpackConfig);

    expect(webpackConfig.devtool).toBe("hidden-source-map");
  });

  it("leaves the dev server's source maps alone", () => {
    vi.stubEnv("NODE_ENV", "development");
    const webpackConfig = { devtool: "eval-cheap-module-source-map" };

    loadVueConfig().configureWebpack(webpackConfig);

    expect(webpackConfig.devtool).toBe("eval-cheap-module-source-map");
  });

  it("bakes the Admin UI's version into the bundle as VUE_APP_VERSION", () => {
    vi.stubEnv("VUE_APP_VERSION", "");

    loadVueConfig();

    expect(process.env.VUE_APP_VERSION).toBe(
      rootRequire("./package.json").version
    );
  });
});
