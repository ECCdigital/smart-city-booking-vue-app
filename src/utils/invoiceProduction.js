import ApiBookingService from "@/services/api/ApiBookingService";
import ApiGroupBookingService from "@/services/api/ApiGroupBookingService";
import {
  getBookingErrorMessage,
  getGroupBookingErrorMessage,
} from "@/utils/errorMessages";

/**
 * The invoice calls as `documentProduction`'s `produceDocument` takes them:
 * the invoice of one booking or the aggregated invoice of a series, with or
 * without the mail. Shared by the "Rechnung" menus and the notice that the
 * invoice no longer matches the booking.
 */
export function singleInvoiceSpec(bookingId, sendEmail) {
  return {
    call: () =>
      ApiBookingService.generateInvoice(bookingId, sendEmail === true),
    successKey: "invoice.create.success",
    errorKey: "invoice.create.error",
    errorMessage: getBookingErrorMessage,
  };
}

export function groupInvoiceSpec(groupBookingId, sendEmail) {
  return {
    call: () =>
      ApiGroupBookingService.generateGroupInvoice(
        undefined,
        groupBookingId,
        sendEmail === true
      ),
    successKey: "group-booking.invoice.success",
    errorKey: "group-booking.invoice.error",
    errorMessage: getGroupBookingErrorMessage,
  };
}
