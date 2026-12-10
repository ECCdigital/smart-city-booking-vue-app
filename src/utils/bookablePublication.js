/**
 * The publication of a bookable (glossary „Veröffentlichung“, ECCdigital/
 * tickets#362): „Buchbar“ (`isBookable`) and the two listing
 * switches „Auf Webseiten anzeigen“ (`isPublic`) and „Im Katalog anzeigen“
 * (`isListedInCatalog`), and what they mean together with the tenant's
 * Aufsichtsstufe and the offer's Prüfstatus. Pure: the component
 * „Veröffentlichung“ and the flow's confirmation read it, in both modes the
 * same.
 *
 * The gate is the backend's public projection: a free tenant passes, a
 * supervised one only with an approved review (in the catalog and by
 * Direktlink alike), a pending or declined one never. Behind the gate, each
 * listing switch lists the offer in its channel and `isBookable` lets it be
 * booked; with neither listing switch it is still reachable by Direktlink.
 * Either listing switch is the Veröffentlichungswunsch (`wantsPublication`).
 */

import {
  REVIEW_STATUS,
  SUPERVISION_LEVELS as LEVELS,
  knownReviewStatus,
} from "@/utils/supervision";

const EFFECT = "bookable.publication.effect";

/**
 * The Veröffentlichungswunsch: the offer asks to be listed in at least one
 * channel, on websites (`isPublic`) or in the catalog (`isListedInCatalog`).
 * The first submission, the review's effect and the rule on public media
 * read it, not either switch alone. Bookables and events alike.
 */
export function wantsPublication(offer) {
  return offer?.isPublic === true || offer?.isListedInCatalog === true;
}

/**
 * The badge an offer's card shows for its listing, as an i18n key, or
 * `null` while it is listed in both channels: one badge when both are off,
 * else the channel it is missing from. Where the tenant has no catalog
 * (`catalogLocked`: the switch „Im Katalog anzeigen“ is greyed) the catalog
 * is no channel to miss: on websites is enough, else nothing is listed.
 */
export function listingBadgeKey(offer, { catalogLocked = false } = {}) {
  const onWebsites = offer?.isPublic === true;
  if (catalogLocked) {
    return onWebsites ? null : "bookable.publication.listing.hidden";
  }
  const inCatalog = offer?.isListedInCatalog === true;
  if (onWebsites && inCatalog) return null;
  const key = inCatalog
    ? "not-on-websites"
    : onWebsites
    ? "not-in-catalog"
    : "hidden";
  return `bookable.publication.listing.${key}`;
}

/**
 * A missing or unknown level reads as free, as the flow's wording always
 * did (`publishVariant`) - the backend decides what becomes public.
 */
function levelOf(level) {
  return Object.values(LEVELS).includes(level) ? level : LEVELS.FREE;
}

/** What the switches allow once the gate is passed. */
function switchesEffect(offer) {
  const bookable = offer.isBookable === true;
  const listed = wantsPublication(offer);
  if (bookable) return listed ? "listed" : "direct-link";
  return listed ? "listed-not-bookable" : "hidden";
}

/**
 * The line under the switches: what follows from „Buchbar“, the listing
 * switches, the level and the review, as an i18n key. Always one, also for a
 * free tenant. With both switches off nothing is reachable whatever the
 * gate. Under supervision without approval it says what follows after the
 * approval only while one is coming - the review runs, or saving submits
 * the wish (`submitsOnSave`); without the wish nothing is submitted, and a
 * rejected offer keeps its status. A pending or declined tenant keeps
 * everything back.
 */
export function publicationEffectKey(offer = {}, supervisionLevel) {
  const { review } = offer;
  const effect = switchesEffect(offer);
  const level = levelOf(supervisionLevel);
  if (effect === "hidden" || level === LEVELS.FREE) {
    return `${EFFECT}.${effect}`;
  }
  if (level === LEVELS.SUPERVISED) {
    const status = knownReviewStatus(review?.status);
    if (status === REVIEW_STATUS.APPROVED) return `${EFFECT}.${effect}`;
    if (status === REVIEW_STATUS.REJECTED) return `${EFFECT}.rejected`;
    if (status === REVIEW_STATUS.PENDING || wantsPublication(offer)) {
      return `${EFFECT}.after-approval.${effect}`;
    }
    return `${EFFECT}.unsubmitted`;
  }
  return `${EFFECT}.${level}`;
}

/**
 * Whether saving submits the offer for review (glossary „Einreichung“): the
 * backend submits an offer without a Prüfstatus on its Veröffentlichungs-
 * wunsch. Said under supervision only - a free tenant reads no supervision
 * texts, and while the level is unknown nothing is certain.
 */
export function submitsOnSave(offer = {}, supervisionLevel) {
  if (!Object.values(LEVELS).includes(supervisionLevel)) return false;
  if (supervisionLevel === LEVELS.FREE) return false;
  return (
    wantsPublication(offer) && knownReviewStatus(offer.review?.status) === null
  );
}

const PUBLICATION_FIELDS = ["isBookable", "isPublic", "isListedInCatalog"];
const isOn = (bookable, field) => bookable?.[field] === true;

/** What the public meets once the gate is passed, as the confirmation says it. */
const OUTCOME_OF_EFFECT = Object.freeze({
  listed: "published",
  "direct-link": "direct-link",
  "listed-not-bookable": "listed-not-bookable",
  hidden: "draft",
});

/**
 * What the flow's confirmation says became of the publication, read from
 * the bookable as the backend answered the save (`saved`, with the review
 * it started) against the one stored before (`before`, `null` for a new
 * one):
 *
 * - `submitted`: under supervision this save submitted the offer (its
 *   review is pending now, it was not before);
 * - `kept`: an existing bookable whose switches stayed as they were;
 * - `noted`: a pending or declined tenant's Veröffentlichungswunsch;
 * - `in-review`: under supervision, the review still runs;
 * - where the gate is passed (a free tenant, an approved offer) what the
 *   switches allow: `published` (Buchbar and listed), `direct-link`,
 *   `listed-not-bookable`;
 * - else `draft`: nothing is public.
 *
 * A missing or unknown level reads as free.
 */
export function publicationOutcome(saved, before, supervisionLevel) {
  const level = levelOf(supervisionLevel);
  const status = knownReviewStatus(saved?.review?.status);
  const statusBefore = before ? knownReviewStatus(before.review?.status) : null;
  if (
    level !== LEVELS.FREE &&
    status === REVIEW_STATUS.PENDING &&
    statusBefore !== REVIEW_STATUS.PENDING
  ) {
    return "submitted";
  }
  if (
    before &&
    PUBLICATION_FIELDS.every(
      (field) => isOn(saved, field) === isOn(before, field)
    )
  ) {
    return "kept";
  }
  if (level === LEVELS.PENDING || level === LEVELS.DECLINED) {
    return wantsPublication(saved) ? "noted" : "draft";
  }
  if (level === LEVELS.SUPERVISED && status !== REVIEW_STATUS.APPROVED) {
    return status === REVIEW_STATUS.PENDING ? "in-review" : "draft";
  }
  return OUTCOME_OF_EFFECT[switchesEffect(saved || {})];
}
