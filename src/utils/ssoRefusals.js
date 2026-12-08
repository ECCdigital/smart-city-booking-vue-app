/**
 * The backend's fixed `code` when an account has the token's e-mail, which
 * the identity provider did not confirm (ECCdigital/tickets#1479).
 */
export const EMAIL_NOT_VERIFIED = "EMAIL_NOT_VERIFIED";

/**
 * The `error` of the login page that asks to confirm the e-mail first. The
 * card leads there with it, and so does the BFF's callback (`bff/src/routes/sso.js`).
 */
export const LOGIN_ERROR_EMAIL_NOT_VERIFIED = "email_not_verified";
