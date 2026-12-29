// Finds the runs since which something takes longer.
//
// No number in this file says how much slower is too slow. The noise of the runs says it: the same runs in a random order
// have no real change, so the largest jump that a random order shows is what chance can do. Only a larger jump counts.
import {findLimit} from './chance.mjs';
import {median} from './series.mjs';

/** A change needs this many runs on each side. One slow machine must not look like a change. */
const SIDE = 3;
/** How many runs on each side of a place are compared. */
const REACHES = [8, 20, Infinity];
/** How many runs tell what is usual now. */
const NEWEST = 8;
const ORDERS = 200;
/** After the second look the limit hardly moves. */
const ROUNDS = 3;
/** Logs have times down to 0.001 s, and a test of some milliseconds jumps by its whole length. Below this time a jump counts less and less. */
const FLOOR = 0.1;
/** GitHub gives the times of jobs and steps in whole seconds. A step of 0 or 1 s jumps by its whole length, and without this it would lift the limit of all series. */
const CLOCK = 1;
/** How many runs the usual noise of all series is worth, next to the noise of the one series. It keeps a short quiet row from showing a tiny jump. */
const PRIOR = 4;

function spread(values) {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  return Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (values.length - 1));
}

/**
 * The place where the values before and after differ most, against their noise: {at, size}. size is below 0 when they fall.
 * usual: the usual noise, which counts next to that of the values.
 * It compares all runs before a place with all after it, and also only the nearest ones: a test can become slow and later fast again.
 */
function findJump(values, usual) {
  const count = values.length, sums = [0], squares = [0];
  for (const value of values) {
    sums.push(sums.at(-1) + value);
    squares.push(squares.at(-1) + value * value);
  }
  let best = {at: 0, size: 0};
  for (let at = SIDE; at <= count - SIDE; at++) {
    for (const reach of REACHES) {
      const from = Math.max(0, at - reach), to = Math.min(count, at + reach), left = at - from, right = to - at;
      const before = (sums[at] - sums[from]) / left, after = (sums[to] - sums[at]) / right;
      const rest = Math.max(0, squares[to] - squares[from] - left * before * before - right * after * after);
      const noise = Math.sqrt((rest + PRIOR * usual * usual) / (left + right - 2 + PRIOR));
      const size = (after - before) / (noise * Math.sqrt(1 / left + 1 / right));
      if (Math.abs(size) > Math.abs(best.size)) best = {at, size};
    }
  }
  return best;
}

/** The largest jump that chance shows in any of the series. */
function findJumpLimit(rows, usual) {
  return findLimit(ORDERS, mix => Math.max(...rows.map((values, index) => Math.abs(findJump(mix(values), usual[index]).size))));
}

/**
 * How fast the machine of each job was: a test that took 1.2 of its usual time beside others that did too was on a slow machine.
 * A test that waits for a clock takes the same time everywhere, so the correction is only for the series that it makes quieter.
 */
function correct(tests) {
  const byRun = new Map();
  for (const {name, points} of tests) {
    const group = name.split(' / ')[0], usual = median(points.map(({seconds}) => seconds));
    if (usual < FLOOR) continue;
    for (const {run, seconds} of points) {
      const key = run.id + group;
      if (!byRun.has(key)) byRun.set(key, []);
      byRun.get(key).push(seconds / usual);
    }
  }
  const speed = new Map([...byRun].map(([key, ratios]) => [key, median(ratios)]));
  return ({name, points}) => points.map(({run, seconds}) => seconds / (speed.get(run.id + name.split(' / ')[0]) ?? 1));
}

const toLog = values => values.map(seconds => Math.log(seconds + FLOOR));

/** All jumps in one series: the largest one, and then the same again on both sides of it. */
function findJumps(values, usual, limit, from = 0) {
  if (values.length < 2 * SIDE) return [];
  const {at, size} = findJump(values, usual);
  if (Math.abs(size) <= limit) return [];
  return [...findJumps(values.slice(0, at), usual, limit, from), from + at, ...findJumps(values.slice(at), usual, limit, from + at)];
}

/** What is left of a series when its jumps are taken out of it. */
function flatten(values, jumps) {
  const edges = [0, ...jumps, values.length];
  return edges.slice(1).flatMap((end, part) => {
    const own = values.slice(edges[part], end), middle = median(own);
    return own.map(value => value - middle);
  });
}

/**
 * The jumps of each row. A real jump is no noise, but it makes the random orders wild. So the limit comes again from the rows without the jumps found.
 * finest: for each row the smallest difference that its clock can show. Its noise counts as not smaller than that.
 */
function findAllJumps(rows, finest) {
  let jumps = rows.map(() => []);
  for (let round = 0; round < ROUNDS; round++) {
    const flat = rows.map((row, index) => flatten(row, jumps[index])), middle = median(flat.map(spread)), usual = finest.map(step => Math.max(middle, step));
    const limit = findJumpLimit(flat, usual);
    jumps = rows.map((row, index) => findJumps(row, usual[index], limit));
  }
  return jumps;
}

/** A slowdown whose time is back where it was. */
export const isGone = ({before, after, now}) => after > before && now <= before;

/**
 * The changes of all series, those that cost the most time first: {kind, name, before, after, now, last, first}.
 * last is the last run with the time before, first the first run with the time after. The change came with a commit between them. now is the usual time of the newest runs.
 */
export function findChanges(series) {
  const enough = series.map(one => ({...one, points: one.points.filter(({passed}) => passed)})).filter(({points}) => points.length >= 2 * SIDE);
  if (!enough.length) return [];
  const corrected = correct(enough.filter(({kind}) => kind === 'test'));
  const rows = enough.map(one => {
    const plain = toLog(one.points.map(({seconds}) => seconds));
    if (one.kind !== 'test') return plain;
    const even = toLog(corrected(one));
    return spread(even) < spread(plain) ? even : plain;
  });
  const finest = enough.map(({kind, points}) => kind === 'test' ? 0 : CLOCK / (median(points.map(({seconds}) => seconds)) + FLOOR));
  const found = findAllJumps(rows, finest);
  return enough.flatMap(({kind, name, points}, index) => {
    const jumps = found[index], edges = [0, ...jumps, points.length];
    const levels = edges.slice(1).map((end, part) => median(points.slice(edges[part], end).map(({seconds}) => seconds)));
    // A change that is too small or too new to show can still be in the last runs.
    const now = median(points.slice(Math.max(edges.at(-2), points.length - NEWEST)).map(({seconds}) => seconds));
    return jumps.map((at, part) => ({kind, name, before: levels[part], after: levels[part + 1], last: points[at - 1].run, first: points[at].run, now}));
  }).sort((one, other) => Math.abs(other.after - other.before) - Math.abs(one.after - one.before));
}
