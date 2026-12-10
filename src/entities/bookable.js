import { normalizeBookingDiscounts } from "@/utils/bookingDiscounts";
import { defaultAccessPointDetails } from "@/utilities/access-points";

/** The Sortierpriorität of a new bookable, the middle of 0 to 100. */
export const DEFAULT_SORT_PRIORITY = 50;

export default class Bookable {
  constructor(overrides = {}) {
    this.id = "";
    this.tenantId = "";
    this.type = "room";
    this.title = "";
    this.description = "";
    this.isPublic = false;
    this.isListedInCatalog = false;
    // Ordered media references; position 0 is the cover image (§4.8 of the
    // media spec). `imgUrl` stays as the legacy value of unmigrated bookables.
    this.images = [];
    this.imgUrl = "";
    this.flags = [];
    this.tags = [];
    this.location = "";
    // Higher stands further ahead in lists and embeds without a fixed order.
    this.sortPriority = DEFAULT_SORT_PRIORITY;

    this.isBookable = false;
    this.amount = null;
    this.maxAmountPerBooking = null;
    this.minBookingDuration = null;
    this.maxBookingDuration = null;
    this.autoCommitBooking = false;
    this.bookingNotes = "";
    this.groupBooking = { enabled: false, permittedRoles: [] };
    this.cancellationPolicy = { userCancellable: true };

    this.isScheduleRelated = true;
    this.isTimePeriodRelated = false;
    this.timePeriods = [];
    this.isOpeningHoursRelated = false;
    this.openingHours = [];
    this.isSpecialOpeningHoursRelated = false;
    this.specialOpeningHours = [];
    this.isLongRange = false;
    this.longRangeOptions = null;
    this.isBlockPeriodRelated = false;
    this.blockPeriods = [];

    this.isLeadTimeRelated = false;
    this.preparationLeadTimeMinutes = 0;
    this.serviceHours = [];
    this.isBufferRelated = false;
    this.bufferTimeBeforeMinutes = null;
    this.bufferTimeAfterMinutes = null;

    this.priceCategories = [
      {
        priceEur: 0,
        interval: { start: null, end: null },
        fixedPrice: false,
        holidays: [],
        weekdays: [],
      },
    ];
    this.priceType = "per-item";
    this.priceCountStartedHours = false;
    this.priceValueAddedTax = 0;
    this.enableCoupons = true;

    this.permittedUsers = [];
    this.permittedRoles = [];
    this.bookingDiscounts = {
      users: [],
      roles: [],
    };

    this.relatedBookableIds = [];
    this.checkoutBookableIds = [];
    this.eventId = "";

    this.attachments = [];
    this.accessPointDetails = defaultAccessPointDetails();
    this.requiredFields = [];

    this.customFieldDefinitions = [];
    this.customFieldValues = [];
    this.customFields = [];
    this.uploadFieldDefinitions = [];

    this.externalProviders = [];

    Object.assign(this, overrides);
    normalizeBookingDiscounts(this);
  }

  toPlain() {
    return JSON.parse(JSON.stringify(this));
  }
}
