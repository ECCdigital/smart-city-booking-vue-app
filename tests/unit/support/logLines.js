/**
 * The line check of the log standard (ECCdigital/tickets#1419): holds one
 * captured log line, parsed into an object, against the field schema of the
 * spec. A copy per repo, no shared package; the spec's field schema is the
 * source.
 *
 * It asks for `level` and `log_event`, field names in snake_case, flat
 * values without a line break, and forbids mail addresses outside `mail_to`,
 * fields for IP and user agent, tokens and passwords.
 */

const SNAKE_CASE = /^[a-z][a-z0-9]*(_[a-z0-9]+)*$/;
const LOG_EVENT = /^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/;
const MAIL_ADDRESS = /[^\s@"'<>]+@[^\s@"'<>]+\.[a-z]{2,}/i;
const BEARER = /\bBearer\s+\S+/i;
const LEVELS = [10, 20, 30, 40, 50, 60];

const FORBIDDEN_FIELDS = new Set([
  "ip",
  "client_ip",
  "remote_addr",
  "remote_address",
  "x_forwarded_for",
  "user_agent",
  "ua",
  "authorization",
  "cookie",
  "token",
  "access_token",
  "refresh_token",
  "id_token",
  "password",
  "secret",
  "email",
  "mail",
]);

/** The problems of `line`, empty when it keeps the schema. */
export function lineProblems(line) {
  const problems = [];
  if (line === null || typeof line !== "object" || Array.isArray(line)) {
    return ["is not a JSON object"];
  }
  if (!LEVELS.includes(line.level)) {
    problems.push(`level ${JSON.stringify(line.level)} is not a pino level`);
  }
  if (typeof line.log_event !== "string" || !LOG_EVENT.test(line.log_event)) {
    problems.push(
      `log_event ${JSON.stringify(line.log_event)} is not <area>.<action>`
    );
  }
  for (const [key, value] of Object.entries(line)) {
    if (!SNAKE_CASE.test(key)) {
      problems.push(`field ${key} is not snake_case`);
    }
    if (FORBIDDEN_FIELDS.has(key)) {
      problems.push(`field ${key} is not allowed in a log line`);
    }
    if (value !== null && typeof value === "object") {
      problems.push(`field ${key} is not flat`);
      continue;
    }
    if (typeof value !== "string") continue;
    if (/[\r\n]/.test(value)) {
      problems.push(`field ${key} has a line break`);
    }
    if (key !== "mail_to" && MAIL_ADDRESS.test(value)) {
      problems.push(`field ${key} carries a mail address`);
    }
    if (BEARER.test(value)) {
      problems.push(`field ${key} carries a bearer token`);
    }
  }
  return problems;
}

/** Throws when one of `lines` breaks the schema, naming the line. */
export function checkLines(lines) {
  for (const line of lines) {
    const problems = lineProblems(line);
    if (problems.length > 0) {
      throw new Error(
        `Log line breaks the field schema (${problems.join(
          "; "
        )}): ${JSON.stringify(line)}`
      );
    }
  }
  return lines;
}
