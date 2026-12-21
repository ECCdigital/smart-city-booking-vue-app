/**
 * Fails the build when a variable of the instance got lost in it.
 *
 * The image is built with a placeholder per variable (`.env.production`), and
 * the container puts the instance's value in its place when it starts
 * (`substitute_environment_variables.sh`). The minifier sees the placeholder:
 * `process.env.VUE_APP_X === "true"` becomes a fixed `false`, and the variable
 * no longer does anything. Every placeholder the source reads must therefore
 * be in the built code.
 *
 * Usage: node build_utils/check_placeholders.js [root of the repo]
 */
const fs = require("fs");
const path = require("path");

function filesIn(dir, extensions) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return filesIn(file, extensions);
    return extensions.includes(path.extname(entry.name)) ? [file] : [];
  });
}

function read(files) {
  return files.map((file) => fs.readFileSync(file, "utf8")).join("\n");
}

/** The variables the source reads and the build lost. */
function lostVariables(root, env = process.env) {
  const placeholders = [
    ...fs
      .readFileSync(path.join(root, ".env.production"), "utf8")
      .matchAll(/^(VUE_APP_\w+)=(\w+_PLACEHOLDER)\s*$/gm),
  ];
  const source = read(filesIn(path.join(root, "src"), [".js", ".vue"]));
  const built = read(filesIn(path.join(root, "dist"), [".js"]));

  return placeholders
    .filter(([, name]) => new RegExp(`process\\.env\\.${name}\\b`).test(source))
    .filter(([, name]) => env[name] === undefined) // built with a value
    .filter(([, , placeholder]) => !built.includes(placeholder))
    .map(([, name]) => name);
}

module.exports = { lostVariables };

if (require.main === module) {
  const lost = lostVariables(
    path.resolve(process.argv[2] || path.join(__dirname, ".."))
  );
  if (lost.length > 0) {
    console.error(
      `The build lost ${lost.join(", ")}: the source reads it, but its ` +
        "placeholder is not in dist. Read it as `isSilentSsoEnabled` in src/main.js does."
    );
    process.exit(1);
  }
}
