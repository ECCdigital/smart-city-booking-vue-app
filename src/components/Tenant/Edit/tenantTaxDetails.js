/**
 * The tenant's own tax details as issuer of invoices: the VAT ID („USt-ID“)
 * and the tax number („Steuernummer“), both kept on the invoice app. Not the
 * users' `vatId`, which belongs to the invoice recipient.
 */

/** Two letters of country code, then digits and letters, e.g. DE123456789. */
const VAT_ID_PATTERN = /^[A-Za-z]{2}[A-Za-z0-9]+$/;

/** Trims the edges of a value, any non-string becomes "". */
export function trimTaxDetail(value) {
  return typeof value === "string" ? value.trim() : "";
}

/** Whether a VAT ID is valid: empty is, since the field is optional. */
export function isValidVatId(value) {
  const trimmed = trimTaxDetail(value);
  return trimmed === "" || VAT_ID_PATTERN.test(trimmed);
}
