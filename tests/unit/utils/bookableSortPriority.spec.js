import { describe, expect, it } from "vitest";
import { sortPriorityBadge } from "@/utils/bookableSortPriority";

/**
 * A card shows the sort priority only where it leaves the default 50:
 * up with the value above it, down with the value below it
 * (ECCdigital/tickets#1514, variant A).
 */
describe("sortPriorityBadge", () => {
  it.each([
    ["the default 50", 50, null],
    ["no value", undefined, null],
    ["null", null, null],
    ["51", 51, { direction: "up", value: 51 }],
    ["49", 49, { direction: "down", value: 49 }],
    ["0", 0, { direction: "down", value: 0 }],
    ["100", 100, { direction: "up", value: 100 }],
  ])("for %s", (_label, sortPriority, badge) => {
    expect(sortPriorityBadge(sortPriority)).toEqual(badge);
  });
});
