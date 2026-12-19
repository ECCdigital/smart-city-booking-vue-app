import { describe, expect, it } from "vitest";
import {
  applicationsForSave,
  webhooksOf,
} from "@/utilities/tenant-applications";

const webhook = {
  type: "webhook",
  id: "portal",
  url: "https://portal.example.org/hooks",
  secret: "__stored_secret__",
  events: ["booking.*"],
  active: true,
};

describe("tenant applications", () => {
  it("keeps an application the page does not edit", () => {
    const stored = [
      { type: "payment", id: "invoice", active: false },
      { type: "future", id: "other" },
    ];
    const apps = { invoice: { type: "payment", id: "invoice", active: true } };

    expect(applicationsForSave(stored, apps, [])).toEqual([
      { type: "future", id: "other" },
      { type: "payment", id: "invoice", active: true },
    ]);
  });

  it("writes the webhooks as edited, a removed one is gone", () => {
    const stored = [webhook, { ...webhook, id: "old" }];
    const edited = [{ ...webhook, active: false }];

    expect(applicationsForSave(stored, {}, edited)).toEqual(edited);
  });

  it("reads the webhooks of a tenant as copies", () => {
    const stored = [{ type: "payment", id: "invoice" }, webhook];
    const read = webhooksOf(stored);

    expect(read).toEqual([webhook]);
    read[0].events.push("*");
    expect(webhook.events).toEqual(["booking.*"]);
  });
});
