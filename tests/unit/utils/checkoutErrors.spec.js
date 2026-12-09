import { describe, expect, it } from "vitest";
import {
  formatCheckoutValidationError,
  getCheckoutErrorToastKey,
} from "@/utils/checkoutErrors";
import ToastService from "@/services/ToastService";

const REASON = "checkout.max_amount_per_booking_exceeded";

/**
 * A refused Höchstmenge je Buchung reaches the legacy checkout as the
 * backend's German sentence (`validateItem` answers `{ error: message }`),
 * elsewhere as its reason code. Either way the customer reads German.
 */
describe("checkoutErrors - the Höchstmenge je Buchung", () => {
  it("shows the backend's sentence of the legacy validateItem", () => {
    const message =
      "Von Beamer können höchstens 3 Stück je Buchung gebucht werden.";

    expect(
      formatCheckoutValidationError({ error: message, checkoutId: "c1" })
    ).toBe(message);
  });

  it("names the reason code in German", () => {
    const expected =
      "Die gewählte Anzahl übersteigt die Höchstmenge je Buchung für dieses Objekt.";

    expect(formatCheckoutValidationError({ reason: REASON })).toBe(expected);
    expect(formatCheckoutValidationError({ error: REASON })).toBe(expected);
  });

  it("toasts the reason code with its own title and message", () => {
    expect(getCheckoutErrorToastKey({ reason: REASON })).toBe(REASON);
  });
});

const NOT_FOUND_REASON = "checkout.bookable_not_found";
const NO_LONGER_AVAILABLE =
  "Dieses Angebot ist nicht mehr verfügbar und kann nicht gebucht werden.";

/**
 * ECCdigital/tickets#262: an offer that is no longer reachable - withdrawn,
 * never existed or hidden by the tenant supervision - is refused with
 * `checkout.bookable_not_found`, deliberately without a cause. `validateItem`
 * answers `{ error: reason, checkoutId }`, the checkout the bare reason. Both
 * used to end in the generic text for unexpected errors.
 */
describe("checkoutErrors - an offer that is no longer available", () => {
  it("says so for the refusal of validateItem", () => {
    expect(
      formatCheckoutValidationError({
        error: NOT_FOUND_REASON,
        checkoutId: "c1",
      })
    ).toBe(NO_LONGER_AVAILABLE);
  });

  it("says so in the toast of the refused checkout", () => {
    const toast = ToastService.createToast(
      getCheckoutErrorToastKey(NOT_FOUND_REASON),
      "error"
    );

    expect(toast.title).toBe("Angebot nicht mehr verfügbar");
    expect(toast.message).toBe(NO_LONGER_AVAILABLE);
  });
});

/**
 * A begin in the past (ECCdigital/tickets#188): the legacy checkout answers
 * `400` with the reason as its body, `validateItem` as `{ error: reason }`.
 */
describe("checkoutErrors - a begin in the past", () => {
  const PAST = "checkout.time_in_past";
  const expected =
    "Der gewählte Beginn liegt in der Vergangenheit. Bitte wählen Sie einen Zeitpunkt ab jetzt.";

  it("names the reason of validateItem in German", () => {
    expect(
      formatCheckoutValidationError({ error: PAST, checkoutId: "c1" })
    ).toBe(expected);
  });

  it("toasts the reason of the checkout with its own title and message", () => {
    expect(getCheckoutErrorToastKey(PAST)).toBe(PAST);
  });
});

/**
 * An address on the blacklist: the legacy checkout
 * answers `409` with the reason as its body, without the instance's mail
 * address, so the toast names the operator of the offer.
 */
describe("checkoutErrors - an address on the blacklist", () => {
  const BLACKLISTED = "checkout.address_blacklisted";

  it("toasts the reason with its own title and message", () => {
    expect(getCheckoutErrorToastKey(BLACKLISTED)).toBe(BLACKLISTED);
    expect(ToastService.createToast(BLACKLISTED, "error")).toMatchObject({
      title: "Buchung nicht möglich",
      message:
        "Mit dieser E-Mail-Adresse ist keine Buchung möglich. Bei Fragen wenden Sie sich per Mail an den Betreiber dieses Angebots.",
    });
  });
});

/**
 * Paying by invoice without the permission: the legacy checkout answers
 * `409` with the bare code as its body, the v2 checkout with the prefixed
 * reason (ECCdigital/tickets#1451). Both used to end in the generic text.
 */
describe("checkoutErrors - paying by invoice without the permission", () => {
  const INVOICE = "checkout.invoice_payment_not_permitted";

  it("toasts the code of either checkout with its own title and message", () => {
    expect(getCheckoutErrorToastKey("invoice_payment_not_permitted")).toBe(
      INVOICE
    );
    expect(getCheckoutErrorToastKey({ reason: INVOICE })).toBe(INVOICE);
    expect(ToastService.createToast(INVOICE, "error")).toMatchObject({
      title: "Zahlung auf Rechnung nicht möglich",
      message:
        "Zahlung auf Rechnung ist für Ihr Konto nicht freigeschaltet. Bitte wählen Sie eine andere Zahlungsart.",
    });
  });
});
