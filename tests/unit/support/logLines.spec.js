// @vitest-environment node
import { describe, expect, it } from "vitest";
import { checkLines, lineProblems } from "./logLines";

const GOOD = {
  level: 30,
  log_event: "http.request",
  msg: "Request failed",
  version: "4.6.0",
  request_id: "1b4e28ba-2fa1-41d2-883f-0016d3cca427",
  http_status: 404,
  err_code: "booking_not_found",
};

describe("the line check of the log standard", () => {
  it("lets a line of the field schema pass", () => {
    expect(lineProblems(GOOD)).toEqual([]);
    expect(checkLines([GOOD])).toEqual([GOOD]);
  });

  it.each([
    ["without level", { ...GOOD, level: undefined }],
    ["without log_event", { ...GOOD, log_event: undefined }],
    ["with a log_event outside <area>.<action>", { ...GOOD, log_event: "x" }],
    ["with a field in camelCase", { ...GOOD, httpStatus: 404 }],
    ["with a nested field", { ...GOOD, err: { message: "x" } }],
    ["with a line break", { ...GOOD, err_message: "eins\nzwei" }],
    [
      "with a mail address",
      { ...GOOD, msg: "Kein Konto für erika@example.de" },
    ],
    ["with an IP field", { ...GOOD, ip: "10.0.0.1" }],
    ["with a user agent", { ...GOOD, user_agent: "Mozilla/5.0" }],
    ["with a token", { ...GOOD, access_token: "abc" }],
    ["with a password", { ...GOOD, password: "geheim" }],
    ["with a bearer token in a value", { ...GOOD, msg: "Bearer abc.def" }],
  ])("refuses a line %s", (_case, line) => {
    expect(lineProblems(line)).not.toEqual([]);
    expect(() => checkLines([line])).toThrow(/field schema/);
  });

  it("allows the recipient of a mail in mail_to", () => {
    expect(
      lineProblems({ ...GOOD, log_event: "mail.send", mail_to: "a@b.de" })
    ).toEqual([]);
  });
});
