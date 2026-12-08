/** An amount in euro rounded to the cent. */
export function roundEur(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

/**
 * Net price, VAT and gross price of a booking's positions, worked out as
 * the backend's checkout does: each position's net price rounded to the
 * cent, its gross price that times (1 + rate), rounded again. `positions`
 * are `{ netEur, vatRate }`, the rate in percent as the bookable keeps it
 * (`priceValueAddedTax`). The VAT comes per rate, the highest first; a
 * coupon is not in it.
 *
 * @returns {{ netEur: number, vat: { rate: number, eur: number }[], grossEur: number }}
 */
export function priceBreakdown(positions = []) {
  const vatByRate = new Map();
  let netEur = 0;
  let grossEur = 0;
  for (const position of positions) {
    const rate = Number(position.vatRate) > 0 ? Number(position.vatRate) : 0;
    const net = roundEur(position.netEur);
    const gross = roundEur(net * (1 + rate / 100));
    netEur += net;
    grossEur += gross;
    if (rate > 0) {
      vatByRate.set(rate, (vatByRate.get(rate) || 0) + gross - net);
    }
  }
  return {
    netEur: roundEur(netEur),
    vat: [...vatByRate]
      .sort(([a], [b]) => b - a)
      .map(([rate, eur]) => ({ rate, eur: roundEur(eur) })),
    grossEur: roundEur(grossEur),
  };
}
