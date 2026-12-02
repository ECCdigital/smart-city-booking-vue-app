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
function createStackTranslator(mapDir) {
  // Only maps that exist are kept: a name nobody built is looked up again.
  const consumers = new Map();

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
    const original = consumer.originalPositionFor({
      line: Number(line),
      column: Number(column) - 1,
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

module.exports = { createStackTranslator, MAX_RESOLVED_FRAMES };
