/**
 * The instance catalog as the Portal tab saves it.
 *
 * The Hero Editor owns `catalog.heroLayout` and saves it through its own
 * route; the tab's global save must never carry it back, or a tab save after
 * an editor save would overwrite the stored layout with the stale copy the tab
 * loaded earlier (hero layout spec, "Stale-overwrite guard").
 */

/**
 * The catalog as it goes to the API, without the Hero Layout.
 *
 * @param {Object|null} catalog - The catalog held by the editor.
 * @returns {Object|null} The catalog as it goes out.
 */
export function catalogForSave(catalog) {
  if (!catalog) {
    return catalog;
  }

  const payload = { ...catalog };
  delete payload.heroLayout;

  return payload;
}

/**
 * Whether a tenant is played out in the catalog. The catalog names only the
 * excluded ones; a tenant it does not name is in it, and so is every tenant
 * while no catalog is stored.
 *
 * @param {Object|null} catalog
 * @param {string} tenantId
 * @returns {boolean}
 */
export function isTenantInCatalog(catalog, tenantId) {
  const excluded = Array.isArray(catalog?.excludedTenantIds)
    ? catalog.excludedTenantIds
    : [];
  return !excluded.includes(tenantId);
}

/**
 * The catalog with one tenant put into or taken out of it - a new object,
 * the one handed in untouched. Putting a tenant in that already is, or taking
 * one out that already is out, changes nothing.
 *
 * @param {Object|null} catalog
 * @param {string} tenantId
 * @param {boolean} inCatalog
 * @returns {Object}
 */
export function withTenantInCatalog(catalog, tenantId, inCatalog) {
  const excluded = Array.isArray(catalog?.excludedTenantIds)
    ? catalog.excludedTenantIds.filter((id) => id !== tenantId)
    : [];
  return {
    ...(catalog || {}),
    excludedTenantIds: inCatalog ? excluded : [...excluded, tenantId],
  };
}

/**
 * Why a tenant's offers cannot be listed in the catalog, as one reason,
 * or `null` while nothing is known to stand in the way:
 *
 * - `inactive`: the portal plays out no offers (`mode` other than
 *   `offers`), or no instance catalog is stored (`catalog` is `null`);
 * - `excluded`: the catalog names the tenant among its exclusions;
 * - `participation`: the tenant's catalog participation is off.
 *
 * Each input left `undefined` is unknown and stands in nobody's way - the
 * switch „Im Katalog anzeigen“ stays usable then, and the backend decides.
 *
 * @param {Object} facts
 * @param {string} [facts.mode] - The portal mode of `GET /api/catalog/mode`.
 * @param {Object|null} [facts.catalog] - The public instance catalog.
 * @param {Object} [facts.tenant] - The tenant, with `catalogParticipation`
 *   where the reader may see it.
 * @param {string} tenantId
 * @returns {"inactive"|"excluded"|"participation"|null}
 */
export function catalogAbsenceReason({ mode, catalog, tenant } = {}, tenantId) {
  if ((mode !== undefined && mode !== "offers") || catalog === null) {
    return "inactive";
  }
  if (catalog && !isTenantInCatalog(catalog, tenantId)) return "excluded";
  const participation = tenant?.catalogParticipation;
  if (participation && participation.visible !== true) return "participation";
  return null;
}
