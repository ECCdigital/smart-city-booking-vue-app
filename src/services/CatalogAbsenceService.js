import ApiCatalogService from "@/services/api/ApiCatalogService";
import ApiTenantService from "@/services/api/ApiTenantService";
import { catalogAbsenceReason } from "@/utils/instanceCatalog";

/**
 * Why a tenant's offers cannot be listed in the catalog
 * (`catalogAbsenceReason`), read from the portal mode, the public catalog
 * and the tenant. The listing switches ask it once each time they are
 * shown; the cards of a list ask it for every card, so its answer is
 * shared per tenant for a short while - one read per list, not per card.
 */

const TTL_MS = 60 * 1000;
const cache = new Map();

/** A value read, `undefined` where the read failed: unknown, not absent. */
async function settle(read) {
  try {
    return await read();
  } catch (error) {
    return undefined;
  }
}

/** The public catalog; `null` where none is stored (404). */
async function readCatalog() {
  try {
    return (await ApiCatalogService.getPublicCatalog()).data ?? undefined;
  } catch (error) {
    return error?.response?.status === 404 ? null : undefined;
  }
}

async function read(tenantId) {
  const [mode, catalog, tenant] = await Promise.all([
    settle(async () => (await ApiCatalogService.getPortalMode()).data?.mode),
    readCatalog(),
    settle(async () => (await ApiTenantService.getTenant(tenantId)).data),
  ]);
  return catalogAbsenceReason({ mode, catalog, tenant }, tenantId);
}

export default {
  /**
   * The reason, or `null` while nothing is known to stand in the way.
   *
   * @param {string|null} tenantId
   * @param {Object} [options]
   * @param {boolean} [options.fresh=false] Read anew, not from the cache
   * @returns {Promise<"inactive"|"excluded"|"participation"|null>}
   */
  reasonOf(tenantId, { fresh = false } = {}) {
    if (!tenantId) return Promise.resolve(null);
    const cached = cache.get(tenantId);
    if (!fresh && cached && Date.now() - cached.at < TTL_MS) {
      return cached.reason;
    }
    const reason = read(tenantId);
    cache.set(tenantId, { at: Date.now(), reason });
    return reason;
  },

  /** Forgets every answer, e.g. between tests. */
  clear() {
    cache.clear();
  },
};
