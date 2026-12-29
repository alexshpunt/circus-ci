// Tells what chance alone can do. Values that have no real change, in a random order, show how large a difference can be without a cause.

/** In 95 of 100 random orders the difference is not larger than the limit. */
const TRUST = 0.95;

/** Repeatable random numbers, so the same values always give the same answer. */
function makeRandom(seed = 1) {
  return () => {
    seed = seed + 0x6d2b79f5 | 0;
    let value = Math.imul(seed ^ seed >>> 15, 1 | seed);
    value = value + Math.imul(value ^ value >>> 7, 61 | value) ^ value;
    return ((value ^ value >>> 14) >>> 0) / 2 ** 32;
  };
}

function shuffle(values, random) {
  for (let last = values.length - 1; last > 0; last--) {
    const other = Math.floor(random() * (last + 1));
    [values[last], values[other]] = [values[other], values[last]];
  }
  return values;
}

/** The size that chance passes only rarely. measure(mix) gives the size of one random order, and mix(values) returns the values in it. */
export function findLimit(orders, measure) {
  const random = makeRandom(), mix = values => shuffle([...values], random);
  const sizes = Array.from({length: orders}, () => measure(mix)).sort((one, other) => one - other);
  return sizes[Math.ceil(orders * TRUST) - 1];
}
