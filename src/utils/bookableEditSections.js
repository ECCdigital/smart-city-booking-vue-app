/**
 * Section anchors and sub-nav targets for BookableEdit.
 * DOM id: be-section-{id}
 */

import {
  ifbsLockerOf,
  providerTakesOver,
} from "@/utils/bookableExternalProviders";
import {
  bookingModeOf,
  isLeadTimeMode,
  isTimeWindowMode,
} from "@/utils/bookableBookingMode";

export function bookableEditSectionElementId(sectionId) {
  return `be-section-${sectionId}`;
}

/**
 * All known sections. `labelKey` names a section in the navigation with the
 * key of the card or area it is - the same key its heading reads, so the
 * navigation and the card say the same. A section that is an expert option
 * names it in `expertOption`; one with `inNav: false` is a target of links
 * only and no entry of the navigation.
 */
const ALL_SECTIONS = [
  // The two groups of the Grunddaten (BookableEditIdentity), named as the
  // groups themselves are.
  {
    tabKey: "general",
    id: "general-catalog",
    labelKey: "bookable.identity.catalog",
    type: "scroll",
  },
  {
    tabKey: "general",
    id: "general-admin",
    labelKey: "bookable.identity.admin",
    type: "scroll",
  },
  {
    tabKey: "pricing",
    id: "pricing-price",
    labelKey: "bookable.flow.steps.price.title",
    type: "scroll",
  },
  {
    tabKey: "pricing",
    id: "pricing-amount",
    labelKey: "bookable.edit.sections.pricingAmount",
    type: "scroll",
  },
  // The settings of ParkraumService, part of Schließsysteme; the id stays
  // what links to it have known.
  {
    tabKey: "accessLocks",
    id: "pricing-external",
    labelKey: "bookable.edit.sections.accessLocksExternal",
    type: "scroll",
    expertOption: "externalPrices",
  },
  {
    tabKey: "bookingType",
    id: "bookingType-select",
    labelKey: "bookable.edit.sections.bookingTypeSelect",
    type: "scroll",
  },
  {
    tabKey: "bookingType",
    id: "bookingType-duration",
    labelKey: "bookable.edit.cards.bookingDuration",
    type: "scroll",
  },
  {
    tabKey: "bookingType",
    id: "bookingType-time-periods",
    labelKey: "bookable.availability.modes.timePeriod",
    type: "scroll",
  },
  {
    tabKey: "bookingType",
    id: "bookingType-block-periods",
    labelKey: "bookable.availability.modes.blockPeriod",
    type: "scroll",
  },
  {
    tabKey: "bookingType",
    id: "bookingType-lead-time",
    labelKey: "bookable.edit.cards.leadTime",
    type: "scroll",
    expertOption: "leadTime",
  },
  {
    tabKey: "bookingType",
    id: "bookingType-buffer",
    labelKey: "bookable.edit.cards.buffer",
    type: "scroll",
    expertOption: "buffer",
  },
  {
    tabKey: "openingHours",
    id: "openingHours-regular",
    labelKey: "bookable.edit.cards.openingHours",
    type: "scroll",
  },
  {
    tabKey: "openingHours",
    id: "openingHours-special",
    labelKey: "bookable.edit.cards.specialOpeningHours",
    type: "scroll",
    expertOption: "specialOpeningHours",
  },
  {
    tabKey: "permissions",
    id: "permissions-access",
    labelKey: "bookable.permission.who",
    type: "scroll",
  },
  {
    // Inside the card of „Wer darf buchen?“ (BookableEditPermission).
    tabKey: "permissions",
    id: "permissions-discounts",
    labelKey: "bookable.permission.discounts",
    type: "scroll",
    expertOption: "bookingDiscounts",
  },
  {
    tabKey: "permissions",
    id: "permissions-confirmation",
    labelKey: "bookable.flow.steps.approval.title",
    type: "scroll",
  },
  {
    tabKey: "permissions",
    id: "permissions-group-booking",
    labelKey: "bookable.areas.groupBooking.title",
    type: "scroll",
  },
  {
    tabKey: "permissions",
    id: "permissions-cancellation",
    labelKey: "bookable.areas.cancellation.title",
    type: "scroll",
    expertOption: "cancellation",
  },
  // „Zusätzliche Felder“: the custom fields and the upload fields, each a
  // card. The sub-tabs of the custom fields stay targets of links.
  {
    tabKey: "customFields",
    id: "customFields-own",
    labelKey: "bookable.areas.customFields.title",
    type: "scroll",
  },
  {
    tabKey: "customFields",
    id: "customFields-uploads",
    labelKey: "bookable.uploadFields.title",
    type: "scroll",
  },
  {
    tabKey: "customFields",
    id: "customFields-values",
    labelKey: "bookable.edit.sections.customFieldsValues",
    type: "subTab",
    subTab: 0,
    inNav: false,
  },
  {
    tabKey: "customFields",
    id: "customFields-definitions",
    labelKey: "bookable.edit.sections.customFieldsDefinitions",
    type: "subTab",
    subTab: 1,
    expertOption: "customFieldDefinitions",
    inNav: false,
  },
  {
    tabKey: "relatedBookables",
    id: "related-checkout",
    labelKey: "bookable.areas.checkoutBookables.title",
    type: "scroll",
    expertOption: "checkoutBookables",
  },
  {
    tabKey: "relatedBookables",
    id: "related-hierarchy",
    labelKey: "bookable.areas.hierarchy.title",
    type: "scroll",
    expertOption: "hierarchy",
  },
  {
    tabKey: "additional",
    id: "additional-required-fields",
    labelKey: "bookable.areas.requiredFields.title",
    type: "scroll",
    expertOption: "requiredFields",
  },
  {
    tabKey: "additional",
    id: "additional-notes",
    labelKey: "bookable.areas.bookingNotes.title",
    type: "scroll",
  },
  {
    tabKey: "additional",
    id: "additional-sort-priority",
    labelKey: "bookable.areas.sortPriority.title",
    type: "scroll",
    expertOption: "sortPriority",
  },
];

const everyOption = () => true;

function isSectionVisible(
  section,
  {
    bookable,
    shown = everyOption,
    accessPoints = [],
    customerUploadsEnabled = false,
  }
) {
  if (section.expertOption && !shown(section.expertOption)) {
    return false;
  }

  const bookingMode = bookingModeOf(bookable);
  // Where a provider handles the availability, the Buchungsart shows only
  // its note and none of the sections of a mode.
  const mode = providerTakesOver(bookable, "availability", accessPoints)
    ? null
    : bookingMode;
  const visibilityById = {
    // The settings of ParkraumService belong to its assigned locker system.
    "pricing-external": () => ifbsLockerOf(bookable, accessPoints) !== null,
    "bookingType-duration": () => mode === "schedule",
    "bookingType-time-periods": () => mode === "timePeriod",
    "bookingType-block-periods": () => mode === "blockPeriod",
    "bookingType-lead-time": () => isLeadTimeMode(mode),
    "bookingType-buffer": () => mode === "schedule",
    "openingHours-regular": () => isTimeWindowMode(bookingMode),
    "openingHours-special": () => isTimeWindowMode(bookingMode),
    // The upload fields, while the tenant has customer uploads enabled.
    "customFields-uploads": () => customerUploadsEnabled === true,
  };

  const check = visibilityById[section.id];
  return check ? check() : true;
}

/**
 * @param {string} tabKey
 * @param {{ bookable: object, shown?: function(string): boolean,
 *   accessPoints?: Array<object> }} ctx
 *   `shown(option)` is the expert-mode rule as the caller asks it (e.g.
 *   `BookableEdit.expertOptionShown`); without it every option shows.
 *   `accessPoints` are the tenant's: what ParkraumService takes over and
 *   where its settings show depend on its assigned locker system.
 *   `customerUploadsEnabled`: customer uploads hold for the tenant, switched
 *   on by it and cleared by the instance.
 * @returns {Array<object>}
 */
export function getVisibleBookableEditSections(tabKey, ctx) {
  return ALL_SECTIONS.filter(
    (section) =>
      section.tabKey === tabKey && isSectionVisible(section, ctx || {})
  );
}

/**
 * Whether the section `sectionId` shows for the bookable - by its expert
 * option and its own condition, as the nav reads it. `bookableValidation`
 * checks a section only while it shows.
 */
export function isBookableEditSectionVisible(sectionId, ctx) {
  const section = getBookableEditSectionById(sectionId);
  return !!section && isSectionVisible(section, ctx || {});
}

export function getBookableEditSectionById(sectionId) {
  return ALL_SECTIONS.find((section) => section.id === sectionId) || null;
}

/** The sections of the tab that are entries of the navigation. */
export function getBookableEditNavSections(tabKey, ctx) {
  return getVisibleBookableEditSections(tabKey, ctx).filter(
    (section) => section.inNav !== false
  );
}

/**
 * Whether the nav should show nested section links for this tab.
 */
export function shouldShowBookableEditSectionNav(tabKey, ctx) {
  return getBookableEditNavSections(tabKey, ctx).length >= 2;
}

/**
 * Where an external provider is set up, as `{ tabKey, sectionId }` for
 * `BookableEdit.openSection`: the jump of the notes that a provider handles
 * the availability or the prices - the settings of ParkraumService in
 * Schließsysteme. Follows the section wherever its tab is.
 */
export const EXTERNAL_PROVIDER_SETTING = Object.freeze({
  tabKey: getBookableEditSectionById("pricing-external").tabKey,
  sectionId: "pricing-external",
});
