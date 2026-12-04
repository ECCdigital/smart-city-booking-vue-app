/**
 * The applications a tenant page writes back. A page edits some of the
 * tenant's applications; every other one goes back as it was stored, so a
 * save never drops an application the page does not show (a webhook stored
 * through the API, a type a later backend adds).
 */

/** The application type of a tenant's webhook (backend `WebhookApplication`). */
export const WEBHOOK_TYPE = "webhook";

/**
 * @param {Array} stored The tenant's `applications` as loaded
 * @param {Object} apps The applications the page edits, by id
 * @param {Array} webhooks The tenant's webhooks as edited
 * @returns {Array} The applications to save
 */
export function applicationsForSave(stored, apps, webhooks) {
  const edited = new Set(Object.keys(apps || {}));
  const untouched = (stored || []).filter(
    (app) => app.type !== WEBHOOK_TYPE && !edited.has(app.id)
  );
  return [...untouched, ...Object.values(apps || {}), ...(webhooks || [])];
}

/**
 * @param {Array} applications The tenant's `applications`
 * @returns {Array} Its webhooks, copied
 */
export function webhooksOf(applications) {
  return (applications || [])
    .filter((app) => app.type === WEBHOOK_TYPE)
    .map((app) => ({ ...app, events: [...(app.events || [])] }));
}
