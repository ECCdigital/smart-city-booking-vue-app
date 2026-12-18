import {
  getMissingSecrets,
  isMissingSecretOf,
} from "@/services/api/apiErrorMessage";

/**
 * The secrets a page's last save was refused for (400 `secret_required`),
 * marked at their fields: the page provides `secretError(field, app)` as the
 * fields' `error-messages`. A secret stays marked while its field holds what
 * the save sent.
 *
 * The host names where a secret's value is: `secretValue(secret, source)`
 * reads it from `source`, a copy of what the save sent, or from the page
 * itself without one.
 *
 * A refusal belongs to the load its save started from: one that answers
 * after the page loaded anew, e.g. for another tenant, marks nothing.
 */

// The load each copy of `startSecretsSave` was made from.
const loadOfSave = new WeakMap();

export default {
  provide() {
    return { secretError: this.secretError };
  },
  data() {
    return {
      // Each with the value its field had in the refused save.
      missingSecrets: [],
      // Counts the loads `forgetRefusedSecrets` was told of.
      secretsLoad: 0,
    };
  },
  computed: {
    missingSecretValues() {
      return this.missingSecrets.map((secret) => this.secretValue(secret));
    },
  },
  watch: {
    missingSecretValues() {
      // Once its field changed after the refused save, a secret leaves the
      // list until the next save: typing and emptying does not bring its
      // mark back.
      const kept = this.missingSecrets.filter(
        (secret) => this.secretValue(secret) === secret.value
      );
      if (kept.length !== this.missingSecrets.length) {
        this.missingSecrets = kept;
      }
    },
  },
  methods: {
    /**
     * Starts a save: the marks of the last one go, and the answer is a copy
     * of what this one sends, for `noteRefusedSecrets`.
     *
     * @param {Object} sending What the save sends, as `secretValue` reads it
     * @returns {Object} The copy
     */
    startSecretsSave(sending) {
      this.missingSecrets = [];
      const copy = JSON.parse(JSON.stringify(sending));
      loadOfSave.set(copy, this.secretsLoad);
      return copy;
    },
    /**
     * Forgets the marks: the page holds what was loaded anew, and the
     * refusal of a save started before marks nothing.
     */
    forgetRefusedSecrets() {
      this.missingSecrets = [];
      this.secretsLoad += 1;
    },
    /**
     * Notes the secrets `error` refuses, if it is a `secret_required`. A
     * field changed while the save ran is not marked, nor any once the page
     * loaded anew.
     *
     * @param {*} error The error of the save
     * @param {Object} sent What the save sent, the copy of
     *   `startSecretsSave`
     */
    noteRefusedSecrets(error, sent) {
      if (loadOfSave.get(sent) !== this.secretsLoad) return;
      this.missingSecrets = getMissingSecrets(error)
        .map((secret) => ({ ...secret, value: this.secretValue(secret, sent) }))
        .filter((secret) => this.secretValue(secret) === secret.value);
    },
    /**
     * The `error-messages` of a secret's field: the message of the last
     * refused save until the field changes. `app` is the application the
     * secret belongs to, none for the page's own; a copy of it edited apart
     * from the page (a dialog) loses the mark as soon as its field changes.
     */
    secretError(field, app = null) {
      const secret = this.missingSecrets.find((s) =>
        isMissingSecretOf(s, field, app)
      );
      if (!secret || (app && app[field] !== secret.value)) return [];
      return [secret.message];
    },
  },
};
