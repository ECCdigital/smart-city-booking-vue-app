import { invoiceKey } from "@/utils/groupBookingInvoices";
import { isAwaitingPayment, isFree, isPaid } from "@/utils/bookingStatus";
import { roundEur } from "@/utils/priceBreakdown";

/**
 * What an admin's change to a booking means for its billing:
 *
 * - The invoice notice: the backend stamps `invoiceRelevantChangedAt` when
 *   an update changes the period or the total price, and
 *   `invoiceNoticeDismissedAt` when an admin answers "Keine neue Rechnung".
 *   It stands while the last such change is newer than the newest invoice
 *   and was not dismissed.
 * - The payment-link notice: `priceChangedAt` when an update changes the
 *   total price, `paymentLinkSentAt` when the link goes to the booker and
 *   `paymentLinkNoticeDismissedAt` for "Nicht versenden". It stands while
 *   the booking awaits payment over a link and the price changed after both.
 * - The question before saving a new price for a booking already paid.
 *
 * The stamps live on the booking, so a notice stands for every admin and
 * after a reload.
 */

function timeOf(value) {
  if (value === null || value === undefined || value === "") return 0;
  const time = typeof value === "number" ? value : new Date(value).getTime();
  return Number.isFinite(time) ? time : 0;
}

/** `changedAt` lies after every one of `since` (a missing one counts as never). */
function changedSince(changedAt, ...since) {
  return timeOf(changedAt) > Math.max(0, ...since.map(timeOf));
}

function invoicesOf(booking) {
  return (booking?.attachments || []).filter(
    (attachment) => attachment?.type === "invoice"
  );
}

/** The newest invoice of a booking, `null` without one. */
export function latestInvoiceOf(booking) {
  return invoicesOf(booking).reduce(
    (latest, invoice) =>
      !latest || timeOf(invoice.timeCreated) > timeOf(latest.timeCreated)
        ? invoice
        : latest,
    null
  );
}

/** A booking paid by invoice whose newest invoice is older than its last change of period or price, not dismissed. */
export function isInvoiceOutdated(booking) {
  if (booking?.paymentProvider !== "invoice") return false;
  const latest = latestInvoiceOf(booking);
  return (
    !!latest &&
    changedSince(
      booking.invoiceRelevantChangedAt,
      latest.timeCreated,
      booking.invoiceNoticeDismissedAt
    )
  );
}

/** The member's newest invoice is the series' aggregated one: another member carries the same file. */
function hasAggregatedInvoice(booking, members) {
  const key = invoiceKey(latestInvoiceOf(booking));
  return members.some(
    (other) =>
      other !== booking &&
      invoicesOf(other).some((invoice) => invoiceKey(invoice) === key)
  );
}

/** The series' aggregated invoice is outdated where one of its members' is. */
export function isGroupInvoiceOutdated(members = []) {
  const bookings = members.filter(Boolean);
  return bookings.some(
    (booking) =>
      isInvoiceOutdated(booking) && hasAggregatedInvoice(booking, bookings)
  );
}

/** The booking is paid over a payment link: it awaits payment with a provider other than the invoice. */
export function usesPaymentLink(booking) {
  return (
    isAwaitingPayment(booking) &&
    !!booking.paymentProvider &&
    booking.paymentProvider !== "invoice"
  );
}

/** A booking paid over a link whose price changed after the link last went out, not dismissed. */
export function isPaymentLinkOutdated(booking) {
  return (
    usesPaymentLink(booking) &&
    changedSince(
      booking.priceChangedAt,
      booking.paymentLinkSentAt,
      booking.paymentLinkNoticeDismissedAt
    )
  );
}

/** Whether every member of a series awaits payment over the link: its aggregated link can go out. */
export function seriesUsesPaymentLink(members = []) {
  const bookings = members.filter(Boolean);
  return bookings.length > 0 && bookings.every(usesPaymentLink);
}

/** The series is paid over its aggregated link while every member is, and one member's link is outdated. */
export function isGroupPaymentLinkOutdated(members = []) {
  return (
    seriesUsesPaymentLink(members) &&
    members.filter(Boolean).some(isPaymentLinkOutdated)
  );
}

/**
 * The change of price a save would make to a booking already paid, as
 * `{ fromEur, toEur }`; `null` when it is not paid, was free or the edit
 * keeps the form's total to the cent.
 *
 * The edit form sums net prices, while the booking keeps the gross price
 * the backend computed (VAT, coupon). So whether the price changes is told
 * by the form's net total before (`netBeforeEur`) and after the edit
 * (`netAfterEur`), and the new gross price is the paid one scaled by their
 * ratio - exact for one VAT rate and a coupon in percent.
 */
export function paidPriceChange(booking, netBeforeEur, netAfterEur) {
  if (!isPaid(booking) || isFree(booking)) return null;
  const before = roundEur(netBeforeEur);
  const after = roundEur(netAfterEur);
  if (before === after) return null;
  const fromEur = Number(booking.priceEur) || 0;
  return {
    fromEur,
    toEur: roundEur(before > 0 ? (fromEur * after) / before : after),
  };
}
