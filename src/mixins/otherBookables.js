import ApiBookablesService from "@/services/api/ApiBookablesService";
import { isForbiddenError } from "@/services/api/apiErrorMessage";

/**
 * The tenant's other bookables, to pick from in Zusatzobjekte and Hierarchie.
 * Loaded once on mount. A denial empties the picker and is named beside it
 * (`bookablesForbidden`) - these are areas of a form, not dialogs, so nothing
 * pops up. `bookablesLoaded` holds only once the list came in in full - not
 * while it loads, not after a denial or a failure - so an entry missing from
 * it is really gone.
 */
export default {
  data() {
    return {
      bookables: [],
      bookablesForbidden: false,
      bookablesLoaded: false,
    };
  },
  computed: {
    /** What can be picked: every bookable but the one edited. */
    bookablesWithoutSelf() {
      return this.bookables.filter((other) => other.id !== this.bookable.id);
    },
  },
  methods: {
    async fetchBookables() {
      this.bookablesForbidden = false;
      this.bookablesLoaded = false;
      try {
        const result = await ApiBookablesService.getBookables();
        this.bookables = result?.data || [];
        this.bookablesLoaded = true;
      } catch (error) {
        this.bookables = [];
        this.bookablesForbidden = isForbiddenError(error);
        if (!this.bookablesForbidden) console.error(error);
      }
    },
  },
  mounted() {
    this.fetchBookables();
  },
};
