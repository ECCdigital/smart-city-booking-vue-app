import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import source from "@/js-web-interface/booking-manager-js.js?raw";

// The embed is a plain script for a <script> tag, without exports. The spec
// evaluates it as such and takes the class it declares.
const BookingManager = new Function(`${source}\nreturn BookingManager;`)();

function placeholder(attributes) {
  const element = document.createElement("div");
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, value);
  }
  document.body.appendChild(element);
  return element;
}

function stubFetch() {
  const fetch = vi.fn(async () => ({
    ok: true,
    text: async () => "<ul></ul>",
  }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

function fetchedUrl(fetch) {
  expect(fetch).toHaveBeenCalledTimes(1);
  return new URL(fetch.mock.calls[0][0]);
}

describe("BookingManager bookable list", () => {
  let bm;

  beforeEach(() => {
    bm = new BookingManager("https://api.example.com", "my-tenant");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  it("passes data-sort of .bm-bookable-list on as sort", async () => {
    const fetch = stubFetch();
    placeholder({ class: "bm-bookable-list", "data-sort": "title" });

    await bm.fetchBookableList();

    const url = fetchedUrl(fetch);
    expect(url.pathname).toBe("/html/my-tenant/bookables");
    expect(url.searchParams.get("sort")).toBe("title");
  });

  it("passes data-ids and data-sort on together", async () => {
    const fetch = stubFetch();
    placeholder({
      class: "bm-bookable-list",
      "data-ids": "a,b",
      "data-sort": "priority",
    });

    await bm.fetchBookableList();

    const url = fetchedUrl(fetch);
    expect(url.searchParams.get("ids")).toBe("a,b");
    expect(url.searchParams.get("sort")).toBe("priority");
  });

  it("leaves sort out without data-sort, so the backend's default applies", async () => {
    const fetch = stubFetch();
    const element = placeholder({
      class: "bm-bookable-list",
      "data-type": "room",
      "data-ids": "a,b",
    });

    await bm.fetchBookableList();

    expect(fetch.mock.calls[0][0]).toBe(
      "https://api.example.com/html/my-tenant/bookables?type=room&ids=a,b"
    );
    expect(fetch.mock.calls[0][0]).not.toContain("sort=");
    expect(element.innerHTML).toBe("<ul></ul>");
  });

  it("passes data-sort of #bm-bookable-list on as sort", () => {
    const fetch = stubFetch();
    placeholder({ id: "bm-bookable-list", "data-sort": "newest" });

    bm.fetchBookableList_old();

    const url = fetchedUrl(fetch);
    expect(url.pathname).toBe("/html/my-tenant/bookables");
    expect(url.searchParams.get("sort")).toBe("newest");
  });

  it("passes data-sort on whole, even with characters of a URL", async () => {
    const fetch = stubFetch();
    placeholder({ class: "bm-bookable-list", "data-sort": "title#draft&x=1" });

    await bm.fetchBookableList();

    const url = fetchedUrl(fetch);
    expect(url.searchParams.get("sort")).toBe("title#draft&x=1");
    expect(url.searchParams.get("x")).toBeNull();
  });
});
