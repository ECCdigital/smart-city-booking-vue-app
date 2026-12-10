import { beforeEach, describe, expect, it, vi } from "vitest";
import Vuex from "vuex";
import { mountComponent } from "@tests/unit/support/mount";
import { flushPromises, serverError } from "@tests/unit/support/api";
import { deferred } from "@tests/unit/support/deferred";

vi.mock("@/services/api/ApiBookablesService", () => ({
  default: {
    getBookable: vi.fn(),
    getBookableTemplate: vi.fn(),
    createOrUpdateBookable: vi.fn(),
  },
}));

import ApiBookablesService from "@/services/api/ApiBookablesService";
import EventTicketDialog from "@/components/Events/Edit/EventTicketDialog.vue";

const ticket = (id, title) => ({
  id,
  type: "ticket",
  eventId: "e-1",
  title,
  priceType: "per-item",
  priceCategories: [{ priceEur: 5 }],
});

// The dialog draws into the app's overlay container, outside the wrapper.
const inDocument = (name) => document.querySelector(`[data-test='${name}']`);

async function mountDialog(propsData = {}) {
  const store = new Vuex.Store({
    modules: {
      tenants: {
        namespaced: true,
        getters: { currentTenantId: () => "t-1" },
      },
    },
  });
  const wrapper = mountComponent(EventTicketDialog, {
    store,
    propsData: {
      open: true,
      ticketId: null,
      eventId: "e-1",
      eventName: "Konzert",
      maxAttendees: 20,
      ...propsData,
    },
  });
  await flushPromises();
  return wrapper;
}

/** Closes the dialog and opens it again for `ticketId`. */
async function reopen(wrapper, ticketId) {
  await wrapper.setProps({ open: false });
  await wrapper.setProps({ ticketId, open: true });
}

async function typeAmount(value) {
  const input = inDocument("ticket-amount");
  input.value = value;
  input.dispatchEvent(new Event("input"));
  await flushPromises();
}

async function clickSave() {
  inDocument("ticket-save").click();
  await flushPromises();
}

beforeEach(() => {
  vi.clearAllMocks();
  ApiBookablesService.createOrUpdateBookable.mockResolvedValue({});
  ApiBookablesService.getBookableTemplate.mockResolvedValue({ data: {} });
});

describe("EventTicketDialog: loading a ticket", () => {
  it("keeps the ticket of the latest opening when an earlier answer comes last", async () => {
    const first = deferred();
    const second = deferred();
    ApiBookablesService.getBookable.mockImplementation((id) =>
      id === "A" ? first.promise : second.promise
    );
    const wrapper = await mountDialog({ ticketId: "A" });

    await reopen(wrapper, "B");
    second.resolve({ data: ticket("B", "Ermäßigt") });
    await flushPromises();
    first.resolve({ data: ticket("A", "Regulär") });
    await flushPromises();

    expect(inDocument("ticket-title").value).toBe("Ermäßigt");
    await clickSave();
    expect(ApiBookablesService.createOrUpdateBookable).toHaveBeenCalledWith(
      expect.objectContaining({ id: "B", title: "Ermäßigt" })
    );
  });

  it("offers no save after the ticket failed to load, not even the one before", async () => {
    ApiBookablesService.getBookable.mockResolvedValueOnce({
      data: ticket("A", "Regulär"),
    });
    const wrapper = await mountDialog({ ticketId: "A" });

    ApiBookablesService.getBookable.mockRejectedValueOnce(serverError());
    await reopen(wrapper, "B");
    await flushPromises();

    expect(inDocument("ticket-failed")).not.toBeNull();
    expect(inDocument("ticket-save").disabled).toBe(true);
    await clickSave();
    expect(ApiBookablesService.createOrUpdateBookable).not.toHaveBeenCalled();
  });
});

describe("EventTicketDialog: the number of tickets", () => {
  it.each(["1.5", "0"])("refuses %s", async (amount) => {
    await mountDialog();

    await typeAmount(amount);
    await clickSave();

    expect(ApiBookablesService.createOrUpdateBookable).not.toHaveBeenCalled();
  });

  it.each([
    ["4", 4],
    ["", null],
  ])("takes %j", async (amount, expected) => {
    await mountDialog();

    await typeAmount(amount);
    await clickSave();

    expect(ApiBookablesService.createOrUpdateBookable).toHaveBeenCalledWith(
      expect.objectContaining({ amount: expected })
    );
  });
});

describe("EventTicketDialog: saving", () => {
  it("creates a new ticket once when Enter is pressed twice while the save is pending", async () => {
    const pending = deferred();
    ApiBookablesService.createOrUpdateBookable.mockReturnValue(pending.promise);
    await mountDialog();
    const form = inDocument("ticket-title").closest("form");

    form.dispatchEvent(new Event("submit"));
    await flushPromises();
    form.dispatchEvent(new Event("submit"));
    await flushPromises();

    expect(ApiBookablesService.createOrUpdateBookable).toHaveBeenCalledTimes(1);
    expect(inDocument("ticket-save").disabled).toBe(true);
    pending.resolve({});
    await flushPromises();
  });
});
