const fs = require("fs");
const path = require("path");
const { SourceMapConsumer } = require("source-map-js");

/** Only the top frames are looked up in a map; the rest stay as they came. */
const MAX_RESOLVED_FRAMES = 10;

/** `err_stack` of a browser error carries at most 4 KB. */
const MAX_STACK_BYTES = 4096;

/**
 * A frame of the Admin UI's own bundle: `<origin>[/<base>]/js/<file>.js:<line>:<column>`,
 * in Chrome as `at fn (url:l:c)`, in Firefox and Safari as `fn@url:l:c`.
 */
const BUNDLE_FRAME =
  /^(?:at\s+)?(?:(.*?)\s*[@(]\s*)?(?:https?:\/\/[^\s/]+)?(?:\/[^\s:]*)?\/js\/([\w.-]+\.js):(\d+):(\d+)\)?$/;

/** Any frame, own or foreign: it ends in `:<line>:<column>`. */
const ANY_FRAME = /:\d+:\d+\)?$/;

/**
 * What `build_utils/substitute_environment_variables.sh` replaces in the
 * served bundle at the container's start: the source maps know the built
 * columns, the browser reports the served ones.
 */
const PLACEHOLDER =
  /__BASE_URL_PLACEHOLDER__\/?|\b[A-Z][A-Z0-9_]*_PLACEHOLDER\b/g;

/** How much of the built text after a placeholder finds it again in the served line. */
const ANCHOR_CHARS = 32;

/**
 * Breakpoints `{ served, built }` of one line: from `served` on, a served
 * column is `built - served` columns off. `null` when the lines do not
 * belong together.
 */
function alignLine(built, served) {
  const points = [{ served: 0, built: 0 }];
  let builtAt = 0;
  let servedAt = 0;
  const placeholders = [...built.matchAll(PLACEHOLDER)];
  for (let i = 0; i < placeholders.length; i += 1) {
    const match = placeholders[i];
    const literal = built.slice(builtAt, match.index);
    if (served.slice(servedAt, servedAt + literal.length) !== literal)
      return null;
    servedAt += literal.length;
    // The replaced value sits at the placeholder's own start.
    points.push({ served: servedAt, built: match.index });
    const after = match.index + match[0].length;
    const next = placeholders[i + 1]?.index ?? built.length;
    const anchor = built.slice(after, Math.min(next, after + ANCHOR_CHARS));
    let end;
    if (anchor) {
      end = served.indexOf(anchor, servedAt);
    } else if (next === built.length) {
      end = served.length;
    } else {
      return null;
    }
    if (end < 0) return null;
    servedAt = end;
    builtAt = after;
    points.push({ served: servedAt, built: builtAt });
  }
  if (served.slice(servedAt) !== built.slice(builtAt)) return null;
  return points;
}

/** `webpack://<package>/./src/x.vue` → `src/x.vue`. */
function shortSource(source) {
  return source.replace(/^webpack:\/\/[^/]*\//, "").replace(/^\.\//, "");
}

/** Cuts `text` to at most `bytes` bytes of UTF-8, never inside a character. */
function cutToBytes(text, bytes) {
  if (Buffer.byteLength(text) <= bytes) return text;
  let cut = Buffer.from(text).subarray(0, bytes).toString();
  // A character cut in half decodes to U+FFFD at the end.
  return cut.replace(/�$/, "");
}

/**
 * Translates the minified stack of a browser error through the `hidden`
 * source maps in `mapDir` (`js/<file>.js.map`, as the build writes them).
 * Each map is read once and kept.
 */
function createStackTranslator(mapDir, uiRoot) {
  // Only maps that exist are kept: a name nobody built is looked up again.
  const consumers = new Map();
  // Per bundle, its built and served lines, read once.
  const bundles = new Map();
  // Per file and line, the breakpoints from served to built columns. Only
  // lines the bundle has get an entry, so the cache stays bounded.
  const alignments = new Map();

  function readLines(file) {
    try {
      return fs.readFileSync(file, "utf8").split("\n");
    } catch {
      return null;
    }
  }

  function bundleLines(file) {
    if (!bundles.has(file)) {
      bundles.set(file, {
        built: readLines(path.join(mapDir, "js", file)),
        served: uiRoot ? readLines(path.join(uiRoot, "js", file)) : null,
      });
    }
    return bundles.get(file);
  }

  /**
   * The built column (0-based) of a served one. Without the built bundle
   * beside the map, or without the served one, nothing was replaced. A line
   * the bundle does not have has no column.
   */
  function builtColumn(file, line, column) {
    const { built, served } = bundleLines(file);
    if (!built || !served) return column;
    if (line < 1 || line > built.length || line > served.length) return null;
    const key = `${file}:${line}`;
    if (!alignments.has(key)) {
      alignments.set(key, alignLine(built[line - 1], served[line - 1]));
    }
    const points = alignments.get(key);
    if (!points) return null;
    let point = points[0];
    for (const candidate of points) {
      if (candidate.served > column) break;
      point = candidate;
    }
    return point.built + (column - point.served);
  }

  function consumerFor(file) {
    if (consumers.has(file)) return consumers.get(file);
    const mapPath = path.join(mapDir, "js", `${file}.map`);
    let raw;
    try {
      raw = fs.readFileSync(mapPath, "utf8");
    } catch {
      return null;
    }
    try {
      const consumer = new SourceMapConsumer(JSON.parse(raw));
      consumers.set(file, consumer);
      return consumer;
    } catch {
      return null;
    }
  }

  function translateFrame(frame) {
    const match = BUNDLE_FRAME.exec(frame);
    if (!match) return null;
    const [, fn, file, line, column] = match;
    const consumer = consumerFor(file);
    if (!consumer) return null;
    const built = builtColumn(file, Number(line), Number(column) - 1);
    if (built === null) return null;
    const original = consumer.originalPositionFor({
      line: Number(line),
      column: built,
    });
    if (!original.source) return null;
    const name = original.name || fn || "<anonymous>";
    return `at ${name} (${shortSource(original.source)}:${original.line}:${
      original.column + 1
    })`;
  }

  /**
   * `{ errStack, stackResolved }`: the stack on one line, at most 4 KB, its
   * top 10 frames translated where a map knows them. `stackResolved` is true
   * once one frame was translated.
   */
  return function translate(stack) {
    const lines = String(stack)
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    let frames = 0;
    let stackResolved = false;
    const out = lines.map((line) => {
      if (!ANY_FRAME.test(line)) return line;
      frames += 1;
      if (frames > MAX_RESOLVED_FRAMES) return line;
      const translated = translateFrame(line);
      if (!translated) return line;
      stackResolved = true;
      return translated;
    });
    return {
      errStack: cutToBytes(out.join(" | "), MAX_STACK_BYTES),
      stackResolved,
    };
  };
}

module.exports = { createStackTranslator };
