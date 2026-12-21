import Vue from "vue";

/**
 * Stored secrets are write only: the backend answers with this marker where a
 * secret is stored, never the secret itself. Handed back, the marker keeps
 * the stored secret, an empty value removes it, any other value replaces it.
 * The marker keeps it only while the server and account it belongs to stay
 * the same; otherwise the backend answers `secret_required`.
 */
export const STORED_SECRET = "__stored_secret__";

/**
 * Whether a form value stands for the secret the backend has stored.
 *
 * @param {*} value
 * @returns {boolean}
 */
export function isStoredSecret(value) {
  return value === STORED_SECRET;
}

/**
 * What a page that saves provides as `secretsSaved` to its secret fields
 * (`SecretField`): it counts the saves begun (`sending`), the saves done
 * (`count`) and the snapshots taken after them (`snapshots`).
 *
 * @returns {{ sending: number, count: number, snapshots: number }}
 */
export function secretsSavedState() {
  return { sending: 0, count: 0, snapshots: 0 };
}

/**
 * Tells the secret fields of a page that a save begins: each notes what it
 * handed on, the value the save sends. Settles once they did, so call it
 * before building the request.
 *
 * @param {{ sending: number }} secretsSaved
 * @returns {Promise<void>}
 */
export function startSavingSecrets(secretsSaved) {
  secretsSaved.sending += 1;
  return Vue.nextTick();
}

/**
 * Tells the secret fields of a page that it saved (`count` goes up) and
 * waits until they handed on the marker for what is now stored, then runs
 * `snapshot`, so the page's snapshot holds the marker. A field typed into
 * while the save ran hands on the marker too, until `snapshot` ran, and then
 * its later input again: that input stays, and stays unsaved.
 *
 * @param {{ count: number, snapshots: number }} secretsSaved
 * @param {() => void} [snapshot] takes the page's snapshot
 * @returns {Promise<void>}
 */
export async function handOnStoredSecrets(secretsSaved, snapshot = () => {}) {
  secretsSaved.count += 1;
  await Vue.nextTick();
  snapshot();
  // The fields see the marker come back from the page first.
  await Vue.nextTick();
  secretsSaved.snapshots += 1;
  await Vue.nextTick();
}

/**
 * What a save sent, as it is stored: with the marker where the page holds it
 * by now (`handOnStoredSecrets`). Anything else the page changed since is not
 * taken over.
 *
 * @param {*} sent The values sent, plain data
 * @param {*} page The same values as the page holds them now
 * @returns {*} A copy of `sent`
 */
export function withStoredSecrets(sent, page) {
  if (Array.isArray(sent)) {
    const now = Array.isArray(page) ? page : [];
    return sent.map((entry, index) =>
      withStoredSecrets(
        entry,
        entry?.id ? now.find((other) => other?.id === entry.id) : now[index]
      )
    );
  }
  if (sent && typeof sent === "object") {
    return Object.fromEntries(
      Object.entries(sent).map(([key, value]) => [
        key,
        withStoredSecrets(value, page?.[key]),
      ])
    );
  }
  return sent && isStoredSecret(page) ? page : sent;
}
