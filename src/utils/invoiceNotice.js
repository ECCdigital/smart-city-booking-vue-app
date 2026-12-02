import { invoiceKey } from "@/utils/groupBookingInvoices";

/**
 * Whether a booking's invoice no longer matches the booking: the backend
 * stamps `invoiceRelevantChangedAt` when an update changes the period or the
 * total price, and `invoiceNoticeDismissedAt` when an admin answers the
 * notice with "Keine neue Rechnung". The notice stands while the last such
 * change is newer than the newest invoice and was not dismissed - for every
 * admin and after a reload, since both stamps live on the booking.
 */

function timeOf(value) {
  if (value === null || value === undefined || value === "") return 0;
  const time = typeof value === "number" ? value : new Date(value).getTime();
  return Number.isFinite(time) ? time : 0;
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
  if (!latest) return false;
  const changedAt = timeOf(booking.invoiceRelevantChangedAt);
  if (changedAt <= timeOf(latest.timeCreated)) return false;
  return timeOf(booking.invoiceNoticeDismissedAt) < changedAt;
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
