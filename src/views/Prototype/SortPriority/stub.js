// PROTOTYPE (ECCdigital/tickets#1514): throwaway stub data, never merge.

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date("2026-12-07T10:00:00Z").getTime();

const BASE = [
  ["Großer Saal im Bürgerhaus", 90, 400, true, true],
  ["Seminarraum 1", 50, 380, true, true],
  ["Seminarraum 2", 50, 379, true, true],
  ["Turnhalle Nord", 80, 350, true, true],
  ["Turnhalle Süd", 50, 300, true, false],
  ["Werkstatt Makerspace", 50, 260, true, true],
  ["Lesesaal Stadtbibliothek", 50, 200, true, true],
  ["Kleiner Saal im Bürgerhaus", 70, 180, true, true],
  ["Probenraum Musikschule", 50, 150, false, true],
  ["Konferenzraum Rathaus", 50, 120, true, true],
  ["Atelier Kulturzentrum", 50, 90, true, true],
  ["Lagerraum Bauhof (intern)", 0, 60, false, true],
  ["Vereinsraum Feuerwehr", 50, 40, true, true],
  ["Dachterrasse Stadtwerke", 50, 20, true, true],
  ["Coworking-Fläche", 50, 5, true, true],
  ["Alter Ratssaal", 20, 700, true, true],
];

export function makeRooms() {
  return BASE.map(
    ([title, sortPriority, ageDays, isPublic, isBookable], i) => ({
      id: `room-${i + 1}`,
      title,
      sortPriority,
      timeCreated: new Date(NOW - ageDays * DAY).toISOString(),
      isPublic,
      isBookable,
    })
  );
}

export function makeManyRooms(n) {
  return Array.from({ length: n }, (_, i) => ({
    id: `many-${i + 1}`,
    title: `Raum ${String(i + 1).padStart(3, "0")}`,
    sortPriority: 50,
    timeCreated: new Date(NOW - (800 + i) * DAY).toISOString(),
    isPublic: true,
    isBookable: true,
  }));
}

/** Higher first; ties newest first (`timeCreated`). */
export function byPriority(a, b) {
  const pa = a.sortPriority ?? 50;
  const pb = b.sortPriority ?? 50;
  if (pa !== pb) return pb - pa;
  return new Date(b.timeCreated) - new Date(a.timeCreated);
}

/** Lenient on save: round, then clamp to 0-100. */
export function normalize(value) {
  const n = Math.round(Number(value));
  if (Number.isNaN(n)) return 50;
  return Math.min(100, Math.max(0, n));
}
