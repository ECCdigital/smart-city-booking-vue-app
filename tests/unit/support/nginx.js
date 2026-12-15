/**
 * Harness for the nginx of the Admin UI image, for specs running in the node
 * environment (`// @vitest-environment node`).
 *
 * `startNginx(env)` runs `build_utils/substitute_environment_variables.sh` in
 * the base image of the `Dockerfile`, so nginx itself reads the config the
 * script generates. It needs Docker: `dockerMissing` is true on a machine
 * without it, never in CI, where such a spec must not be skipped.
 */
import { execFile, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { vi } from "vitest";

const run = promisify(execFile);

const IMAGE = "nginx:alpine";
const SCRIPT = fileURLToPath(
  new URL(
    "../../../build_utils/substitute_environment_variables.sh",
    import.meta.url
  )
);

export const dockerMissing =
  !process.env.CI && spawnSync("docker", ["info"]).status !== 0;

function get(url, headers) {
  return new Promise((resolve, reject) => {
    http
      .get(url, { headers, agent: false }, (res) => {
        res.resume();
        res.on("end", resolve);
      })
      .on("error", reject);
  });
}

/**
 * Start nginx with the config generated for `env`. Call `close()` when done.
 */
export async function startNginx(env = {}) {
  // Named before it exists, so that every failure below can remove it.
  const container = `admin-ui-nginx-${randomUUID()}`;
  const runArgs = [
    "run",
    "--detach",
    `--name=${container}`,
    "--publish=127.0.0.1::80",
    `--volume=${SCRIPT}:/script.sh:ro`,
    ...Object.entries(env).map(([key, value]) => `--env=${key}=${value}`),
    "--entrypoint=sh",
    IMAGE,
    "-c",
    "mkdir /app && echo app > /app/index.html && exec sh /script.sh",
  ];
  const close = () => run("docker", ["rm", "--force", container]);

  let requests = 0;
  let url;

  /**
   * The line nginx writes to its access log for `GET path`. The request goes
   * out with a `User-Agent` of its own, which finds the line again.
   */
  async function accessLine(path, headers = {}) {
    requests += 1;
    const agent = `spec-${requests}`;
    await get(`${url}${path}`, { "User-Agent": agent, ...headers });
    return vi.waitFor(
      async () => {
        // The access log goes to stdout, the error log to stderr.
        const { stdout: log } = await run("docker", ["logs", container]);
        const line = log.split("\n").find((l) => l.includes(`"${agent}"`));
        if (!line) throw new Error(`No access line for ${path}`);
        return line;
      },
      { timeout: 5000, interval: 50 }
    );
  }

  try {
    await run("docker", runArgs);
    const { stdout: address } = await run("docker", ["port", container, "80"]);
    url = `http://${address.trim()}`;
    await vi.waitFor(() => get(url), { timeout: 10000, interval: 100 });
  } catch (error) {
    // Best effort: without a container, both commands fail as well.
    const { stderr } = await run("docker", ["logs", container]).catch(
      (logError) => ({ stderr: logError.message })
    );
    await close().catch(() => {});
    throw new Error(`nginx did not start: ${error.message}\n${stderr}`, {
      cause: error,
    });
  }

  return {
    accessLine,
    close,
    /** Run `nginx -t` on the generated config; rejects when it is broken. */
    testConfig: () => run("docker", ["exec", container, "nginx", "-t"]),
  };
}
