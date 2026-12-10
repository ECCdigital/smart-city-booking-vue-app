import documentProduction from "@/mixins/documentProduction";

/**
 * The actions of a `BookingActionNotice`: one runs at a time, named by
 * `busyAction` for the notice's buttons; the call is `documentProduction`'s,
 * its error stays in the notice; once the notice is gone after a successful
 * action - the page reloaded - the status region says what happened and the
 * focus stays on the notice's place.
 *
 * The host computes `outdated` (whether the notice stands), refs the notice
 * as `notice` and hands it `busyAction`, `errors.notice` and `announcement`. It starts an
 * action with `startNoticeAction(name)` and runs its call with
 * `produceNotice(spec, doneKey)`, `doneKey` naming what is announced.
 */
export default {
  mixins: [documentProduction],
  data() {
    return {
      busy: { notice: false },
      errors: { notice: null },
      /** The running action, or the one waiting for a choice first. */
      action: null,
      /** What to announce once the notice is gone after a successful action. */
      handoff: null,
      announcement: "",
    };
  },
  computed: {
    busyAction() {
      return this.busy.notice ? this.action : null;
    },
  },
  watch: {
    outdated(outdated, before) {
      if (before && !outdated) this.handOff();
    },
  },
  methods: {
    /** Whether `action` may start: no other runs. */
    startNoticeAction(action) {
      if (this.busy.notice) return false;
      this.action = action;
      return true;
    },
    async produceNotice(spec, doneKey) {
      await this.produceDocument("notice", spec);
      if (!this.errors.notice) this.handoff = doneKey;
      this.action = null;
      if (!this.outdated) this.handOff();
    },
    handOff() {
      if (!this.handoff) return;
      const key = this.handoff;
      this.handoff = null;
      // Emptied first, so that the same message is announced again.
      this.announcement = "";
      this.$nextTick(() => {
        this.announcement = this.$t(key);
        this.$refs.notice?.focus();
      });
    },
  },
};
