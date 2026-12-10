import ApiEventService from "@/services/api/ApiEventService";

/**
 * The Merkmale the tenant's events already carry, as suggestions for the
 * event forms: the real ones only. A failed load suggests none and is
 * logged; a new Merkmal can still be typed.
 */
export async function loadEventFlags() {
  try {
    const response = await ApiEventService.getFlags();
    return (response?.data || []).filter(Boolean);
  } catch (error) {
    console.error(error);
    return [];
  }
}
