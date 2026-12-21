import { describe, expect, it } from "vitest";
import { STORED_SECRET, withStoredSecrets } from "@/utilities/stored-secret";

describe("withStoredSecrets", () => {
  it("takes over the markers of the page and nothing else it changed", () => {
    const sent = {
      name: "alt",
      password: "typed",
      removed: "",
      apps: [
        { id: "a", secret: "typed", active: true },
        { id: "b", secret: STORED_SECRET },
        { id: "gone", secret: "typed" },
      ],
    };
    const page = {
      name: "neu",
      password: STORED_SECRET,
      removed: STORED_SECRET,
      apps: [
        { id: "b", secret: "typed later" },
        { id: "a", secret: STORED_SECRET, active: false },
      ],
    };

    expect(withStoredSecrets(sent, page)).toEqual({
      name: "alt",
      password: STORED_SECRET,
      removed: "",
      apps: [
        { id: "a", secret: STORED_SECRET, active: true },
        { id: "b", secret: STORED_SECRET },
        { id: "gone", secret: "typed" },
      ],
    });
  });

  it("copies empty values as they are", () => {
    const sent = { none: null, off: false, zero: 0, list: [] };
    expect(withStoredSecrets(sent, undefined)).toEqual(sent);
  });
});
