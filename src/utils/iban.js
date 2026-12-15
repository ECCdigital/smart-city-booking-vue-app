/**
 * IBAN and BIC of the bank details a customer gives for a refund, checked
 * as the backend checks them: a typo is named at the field, before it goes.
 */

const IBAN_SHAPE = /^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/;
const BIC_SHAPE = /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/;

/** An IBAN or BIC without spaces and in capitals, the form that is sent. */
export function normalizeBankCode(value) {
  return (value || "").replace(/\s+/g, "").toUpperCase();
}

/** The IBAN as it is printed: groups of four, separated by a space. */
export function formatIban(value) {
  return (normalizeBankCode(value).match(/.{1,4}/g) || []).join(" ");
}

/** ISO 13616: the shape, then the mod-97 remainder of 1. */
export function isValidIban(value) {
  const iban = normalizeBankCode(value);
  if (!IBAN_SHAPE.test(iban)) return false;
  const numeric = (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, (char) =>
    String(char.charCodeAt(0) - 55)
  );
  let remainder = 0;
  for (let i = 0; i < numeric.length; i += 7) {
    remainder = Number(String(remainder) + numeric.slice(i, i + 7)) % 97;
  }
  return remainder === 1;
}

/** ISO 9362: 8 or 11 characters. */
export function isValidBic(value) {
  return BIC_SHAPE.test(normalizeBankCode(value));
}
