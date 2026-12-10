import i18n from "@/language/index";
import FormatService from "@/services/FormatService";
import { BOOKING_STATUS, isPaid } from "@/utils/bookingStatus";

/**
 * The withdrawal request (glossary „Widerrufsanfrage“):
 * a private customer's withdrawal sent through the storefront's form. The
 * backend keeps it as a hook `WITHDRAWAL_REQUEST` at the booking - at every
 * member of a series - until the administration accepts or rejects it. The
 * booking keeps its state meanwhile. The hook's bank details reach the
 * Admin UI only masked, the IBAN as `****3000`.
 */

const WITHDRAWAL_REQUEST_HOOK = "WITHDRAWAL_REQUEST";

const REFUND_METHOD = Object.freeze({
  ORIGINAL: "ORIGINAL_PAYMENT",
  BANK: "BANK_TRANSFER",
});

/** The filter value of „Widerruf offen“ in the list. */
export const WITHDRAWAL_FILTER_OPEN = "open";

/** The icon of a withdrawal request: marker, filter and card. */
export const WITHDRAWAL_REQUEST_ICON = "mdi-undo-variant";

const LIVE_STATUSES = [
  BOOKING_STATUS.REQUESTED,
  BOOKING_STATUS.PAYMENT_DUE,
  BOOKING_STATUS.CONFIRMED,
];

/**
 * The open withdrawal request of a booking: when it came in, the refund
 * chosen and the masked IBAN. `null` without one, and on a booking that is
 * no longer live - its hook would be history, not an open request.
 *
 * `paid` is the booking's state now: a payment marked after the request
 * leaves the request without a refund although money came in. `id` is the
 * hook's: the acceptance names the request the staff saw by it.
 *
 * @returns {{ id: string|null, timeCreated: number|null, refundMethod: string|null, ibanMasked: string, message: string, paid: boolean }|null}
 */
export function openWithdrawalRequestOf(booking) {
  if (!booking || !LIVE_STATUSES.includes(booking.status)) return null;
  const hook = (booking.hooks || []).find(
    (entry) => entry?.type === WITHDRAWAL_REQUEST_HOOK
  );
  if (!hook) return null;
  const payload = hook.payload || {};
  const timeCreated = Number(hook.timeCreated);
  return {
    id: typeof hook.id === "string" ? hook.id : null,
    timeCreated: Number.isFinite(timeCreated) ? timeCreated : null,
    refundMethod: Object.values(REFUND_METHOD).includes(payload.refundMethod)
      ? payload.refundMethod
      : null,
    ibanMasked:
      typeof payload.bankDetails?.iban === "string"
        ? payload.bankDetails.iban
        : "",
    // The customer's optional message to the tenant.
    message: typeof payload.message === "string" ? payload.message.trim() : "",
    paid: isPaid(booking),
  };
}

/**
 * The open requests of a series: the first member's, paid where any member
 * is, with `count` the dates that have one - each date may be withdrawn on
 * its own, so not necessarily all - and `ids` their hooks, which the
 * acceptance names.
 */
export function groupWithdrawalRequestOf(members = []) {
  const open = (members || []).filter((member) =>
    openWithdrawalRequestOf(member)
  );
  if (open.length === 0) return null;
  return {
    ...openWithdrawalRequestOf(open[0]),
    paid: members.some(isPaid),
    count: open.length,
    ids: open.map((member) => openWithdrawalRequestOf(member).id),
  };
}

/** The list's filter „Widerruf offen“: the bookings with an open request. */
export function filterBookingsByWithdrawalRequest(bookings) {
  return bookings.filter((booking) => openWithdrawalRequestOf(booking));
}

/** The chip beside the state in the list, as `refundStateMarker()`; `null` for none. */
export function withdrawalRequestMarker(booking) {
  if (!openWithdrawalRequestOf(booking)) return null;
  return {
    label: i18n.t("booking.withdrawalRequest.marker"),
    color: "orange darken-2",
    textColor: "white",
    icon: WITHDRAWAL_REQUEST_ICON,
  };
}

/** The box's headline, „Widerruf eingegangen am …“. */
export function withdrawalRequestTitle(request) {
  return request?.timeCreated
    ? i18n.t("booking.withdrawalRequest.title", {
        date: FormatService.dateTime(request.timeCreated),
      })
    : i18n.t("booking.withdrawalRequest.titleNoDate");
}

/** The refund the customer chose, as the box words it. */
export function withdrawalRefundText(request) {
  switch (request?.refundMethod) {
    case REFUND_METHOD.ORIGINAL:
      return i18n.t("booking.withdrawalRequest.refund.original");
    case REFUND_METHOD.BANK:
      return request.ibanMasked
        ? i18n.t("booking.withdrawalRequest.refund.bank", {
            iban: request.ibanMasked,
          })
        : i18n.t("booking.withdrawalRequest.refund.bankNoIban");
    default:
      // Sent unpaid; a payment marked since needs a refund all the same.
      return request?.paid
        ? i18n.t("booking.withdrawalRequest.refund.paidLater")
        : i18n.t("booking.withdrawalRequest.refund.none");
  }
}
