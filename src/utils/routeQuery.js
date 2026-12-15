/** A query parameter's value, the first where the address repeats it. */
export function oneOf(value) {
  return Array.isArray(value) ? value[0] : value;
}
