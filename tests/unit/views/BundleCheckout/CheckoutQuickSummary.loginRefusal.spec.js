import { beforeEach, describe, expect, it, vi } from "vitest";
import Vuex from "vuex";
import CheckoutQuickSummary from "@/views/BundleCheckout/CheckoutQuickSummary.vue";
import ApiCheckoutService from "@/services/api/ApiCheckoutService";
import ApiPaymentService from "@/services/api/ApiPaymentService";
import { mountComponent } from "@tests/unit/support/mount";
import {
  flushPromises,
  serverError,
  unauthorizedError,
} from "@tests/unit/support/api";

vi.mock("@/services/api/ApiCheckoutService", () => ({
  default: { checkout: vi.fn() },
}));
vi.mock("@/services/api/ApiPaymentService", () => ({
  default: { payments: vi.fn() },
}));

/**
 * ECCdigital/tickets#123: the backend refuses the completion of an offer
 * behind a login without a sign-in with 401 `checkout.login_required` - or
 * the session ended on the way and its renewal failed. The checkout says so
 * and hands over to the sign-in instead of a generic error.
 */

const leadItem = {
  bookableId: "login-room",
  amount: 1,
  valid: true,
  userPriceEur: 10,
  userGrossPriceEur: 10,
  regularPriceEur: 10,
  bookable: {
    id: "login-room",
    title: "Werkstatt",
    priceType: "per-item",
    amount: null,
    maxAmountPerBooking: null,
    checkoutBookableIds: [],
    attachments: [],
    autoCommitBooking: true,
    requiresLogin: true,
  },
};

async function mountFinalCheck() {
  const addToast = vi.fn();
  const store = new Vuex.Store({
    modules: {
      toasts: { namespaced: true, actions: { add: addToast } },
    },
  });
  const wrapper = mountComponent(CheckoutQuickSummary, {
    store,
    propsData: {
      leadItem,
      subsequentItems: [],
      finalCheck: true,
      tenant: "t1",
      contactDetails: { name: "Erika Muster", mail: "erika@example.org" },
    },
    mocks: { $router: { push: vi.fn() } },
  });
  await flushPromises();
  return { wrapper, addToast };
}

// ECCdigital/tickets#63: one label for every completion, whether the offer
// is committed at once or only requested; at 0 EUR it reads „Verbindlich
// buchen“ (ECCdigital/tickets#937).
const SUBMIT_LABEL = "Zahlungspflichtig buchen";

function submitButton(wrapper) {
  const buttons = wrapper
    .findAll("button")
    .filter((b) => b.text() === SUBMIT_LABEL);
  expect(buttons, `one button "${SUBMIT_LABEL}"`).toHaveLength(1);
  return buttons.at(0);
}

async function submit(wrapper) {
  await submitButton(wrapper).trigger("click");
  await flushPromises();
}

describe("CheckoutQuickSummary - completion refused for want of a sign-in", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("names the sign-in and hands over to it", async () => {
    ApiCheckoutService.checkout.mockRejectedValue(unauthorizedError());
    const { wrapper, addToast } = await mountFinalCheck();

    await submit(wrapper);

    expect(wrapper.emitted("login-required")).toHaveLength(1);
    expect(addToast).toHaveBeenCalledTimes(1);
    expect(addToast.mock.calls[0][1]).toMatchObject({
      title: "Anmeldung erforderlich",
      type: "error",
    });
  });

  it("keeps any other refusal a refusal without the sign-in", async () => {
    ApiCheckoutService.checkout.mockRejectedValue(serverError(409));
    const { wrapper, addToast } = await mountFinalCheck();

    await submit(wrapper);

    expect(wrapper.emitted("login-required")).toBeUndefined();
    expect(addToast).toHaveBeenCalledTimes(1);
    expect(addToast.mock.calls[0][1].title).not.toBe("Anmeldung erforderlich");
  });

  it("keeps a 401 during the payment a refusal without the sign-in, so the booking is not sent twice", async () => {
    ApiCheckoutService.checkout.mockResolvedValue({
      status: 200,
      data: { id: "bk1", tenantId: "t1", status: "payment_due" },
    });
    ApiPaymentService.payments.mockRejectedValue(unauthorizedError({}));
    const { wrapper, addToast } = await mountFinalCheck();

    await submit(wrapper);

    expect(ApiPaymentService.payments).toHaveBeenCalledTimes(1);
    // The route takes a list of ids; a bare id is refused with a 400.
    expect(ApiPaymentService.payments).toHaveBeenCalledWith(["bk1"], "t1");
    expect(wrapper.emitted("login-required")).toBeUndefined();
    expect(addToast).toHaveBeenCalledTimes(1);
    expect(addToast.mock.calls[0][1].title).not.toBe("Anmeldung erforderlich");
  });
});
