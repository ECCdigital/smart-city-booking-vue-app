import { describe, expect, it } from "vitest";
import router from "@/router";
import EventCreate from "@/views/Bookables/Events/EventCreate.vue";
import EventCreateInformation from "@/views/Bookables/Events/Form/Information.vue";

// The review queue (`adminPath` of an event row), „Verwendung“ in the media
// library and „Bearbeiten“ in the event list link an event as
// `/events/edit?id=<id>`: the event's editing page.
describe("router", () => {
  it.each([
    ["the path", "/events/edit?id=e-1"],
    ["the name", { name: "event-edit", query: { id: "e-1" } }],
  ])("opens an event linked by %s on its editing page", (_, location) => {
    const { route } = router.resolve(location);

    expect(route.name).toBe("event-edit");
    expect(route.path).toBe("/events/edit");
    expect(route.query).toEqual({ id: "e-1" });
    expect(route.matched).toHaveLength(1);
  });

  // Nothing links the old creation wizard any more; its address, typed in or
  // bookmarked, creates an event on the editing page (ECCdigital/tickets#1771).
  it("leads /events/create to creating an event on its editing page", () => {
    const { route } = router.resolve("/events/create");

    expect(route.name).toBe("event-edit");
    expect(route.path).toBe("/events/edit");
    expect(route.query).toEqual({});
  });

  // Removing the wizard is a requirement of its own (ECCdigital/tickets#1771):
  // its steps still open inside it, each under its own meta.
  it("still opens a step of the old creation wizard inside the wizard", () => {
    const { route } = router.resolve("/events/create/information");

    expect(route.name).toBe("event-create-information");
    const [wizard, step] = route.matched.map(
      (record) => record.components.default
    );
    expect(route.matched).toHaveLength(2);
    expect(wizard).toBe(EventCreate);
    expect(step).toBe(EventCreateInformation);
    expect(route.meta).toEqual({
      title: "Information",
      requiresAuth: true,
      interfaceName: "events",
    });
  });

  // The two entries of „Veranstaltung erstellen“ in the event list.
  it.each([
    ["event-edit", "/events/edit", undefined],
    ["simple-event-creator", "/events/create/simple-event", true],
  ])("opens the menu entry %s at %s", (name, path, simpleEvent) => {
    const { route } = router.resolve({ name });

    expect(route.name).toBe(name);
    expect(route.path).toBe(path);
    expect(route.meta.simpleEvent).toBe(simpleEvent);
  });

  // vue-router keeps only the first route of a name and warns about the
  // second, so each name opens its own page (ECCdigital/tickets#317).
  it("gives every route a name of its own", () => {
    const names = router
      .getRoutes()
      .filter((record) => record.name)
      .map((record) => record.name);

    expect(names).toEqual([...new Set(names)]);
  });

  it.each([
    ["booking-request-reject", "/booking/request-reject/t-1"],
    ["booking-verify-reject", "/booking/verify-reject/t-1"],
  ])("resolves the route named %s to %s", (name, path) => {
    const { route } = router.resolve({ name, params: { tenantId: "t-1" } });

    expect(route.path).toBe(path);
  });

  it("opens „Nachweise einreichen“ of a signed link without a sign-in", () => {
    const { route } = router.resolve({
      name: "customer-proofs",
      query: { link: "abc.def" },
    });

    expect(route.path).toBe("/booking/proofs");
    expect(route.meta.requiresAuth).toBe(false);
  });
});
