// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const { lostVariables } = createRequire(import.meta.url)(
  "../../../build_utils/check_placeholders.js"
);

const ENV_PRODUCTION = [
  "# a comment",
  "VUE_APP_SWITCH=VUE_APP_SWITCH_PLACEHOLDER",
  "VUE_APP_NAME=VUE_APP_NAME_PLACEHOLDER",
  "VUE_APP_FIXED=pdf,doc",
].join("\n");

let root;

/** A repo with this source and this built code. */
function repo(source, built) {
  mkdirSync(join(root, "src/views"), { recursive: true });
  mkdirSync(join(root, "dist/js"), { recursive: true });
  writeFileSync(join(root, ".env.production"), ENV_PRODUCTION);
  writeFileSync(join(root, "src/views/View.vue"), source);
  writeFileSync(join(root, "dist/js/app.js"), built);
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "placeholders-"));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("check of the placeholders after the build", () => {
  it("names a variable that the minifier folded away", () => {
    repo('process.env.VUE_APP_SWITCH === "true"', "const on=!1");

    expect(lostVariables(root, {})).toEqual(["VUE_APP_SWITCH"]);
  });

  it("passes when the placeholder is still there to be replaced", () => {
    repo(
      'String(process.env.VUE_APP_SWITCH).trim() === "true"',
      'const on="true"===String("VUE_APP_SWITCH_PLACEHOLDER").trim()'
    );

    expect(lostVariables(root, {})).toEqual([]);
  });

  it("leaves out what the source does not read and what has no placeholder", () => {
    repo("process.env.VUE_APP_FIXED", 'const a="pdf,doc"');

    expect(lostVariables(root, {})).toEqual([]);
  });

  it("leaves out a variable that the build got a value for", () => {
    repo('process.env.VUE_APP_SWITCH === "true"', "const on=!0");

    expect(lostVariables(root, { VUE_APP_SWITCH: "true" })).toEqual([]);
  });
});
