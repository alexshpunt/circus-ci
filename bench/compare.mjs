// Compares the measured rounds of two commits. No limit is written here: the rounds change their commits in random ways, and a real
// difference must be larger than what chance shows in 95 of 100 of them.
// Other work of the machine only makes a round slower. So the slowest quarter of the rounds of each commit does not count.
import {findLimit} from '../logs/chance.mjs';
import {digits} from '../logs/report.mjs';
import {median} from '../logs/series.mjs';

/** With fewer rounds of each commit there are so few ways to mix them that chance explains even the clearest difference. */
export const FEWEST_ROUNDS = 4;
const ORDERS = 4000;
/** The clocks and the memory pages are not finer than this share of a value. */
const FINEST = 0.01;
const DISTURBED = 1 / 4;

const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;
const spread = (values, middle) => values.reduce((sum, value) => sum + (value - middle) ** 2, 0);

const withoutSlowest = values => values.toSorted((one, other) => one - other).slice(0, values.length - Math.floor(values.length * DISTURBED));

/** The difference against the noise. Above 0 when the second values are larger. */
function sizeOf(...rounds) {
  const [one, two] = rounds.map(withoutSlowest);
  const [first, second] = [mean(one), mean(two)];
  const noise = Math.sqrt((spread(one, first) + spread(two, second)) / (one.length + two.length - 2));
  return (second - first) / (Math.max(noise, FINEST * Math.max(Math.abs(first), Math.abs(second))) || 1);
}

/** before and after: one {name: value} for each round. Returns [{name, before, after, differs}] with the medians. */
export function compareRounds(before, after) {
  const names = Object.keys(before[0]), valuesOf = (rounds, name) => rounds.map(round => round[name]);
  const limit = findLimit(ORDERS, mix => {
    const all = mix([...before, ...after]), one = all.slice(0, before.length), two = all.slice(before.length);
    return Math.max(...names.map(name => Math.abs(sizeOf(valuesOf(one, name), valuesOf(two, name)))));
  });
  return names.map(name => {
    const [one, two] = [valuesOf(before, name), valuesOf(after, name)];
    return {name, before: median(one), after: median(two), differs: Math.abs(sizeOf(one, two)) > limit};
  });
}

/** What the measured rounds say: the rows of compareRounds, or for one commit [{name, before, low, high}]. */
export function readRounds([before, after]) {
  if (after) return compareRounds(before, after);
  return Object.keys(before[0]).map(name => {
    const values = before.map(round => round[name]);
    return {name, before: median(values), low: Math.min(...values), high: Math.max(...values)};
  });
}

/** cases: [{name, rounds: [[…of before], […of after]?], rows}], with the rows of readRounds. */
export function describeBench({title, commits, cases}) {
  const isCompared = commits.length > 1;
  const lines = [`# ${title}`, '', isCompared ? `Before: ${commits[0]}. After: ${commits[1]}.` : `Commit: ${commits[0]}.`];
  for (const {name, rounds, rows} of cases) {
    lines.push('', `## ${name}, ${rounds[0].length} rounds`, '', isCompared ? '| Value | Before | After | Difference |' : '| Value | Median | Lowest | Highest |', '| --- | --- | --- | --- |');
    for (const row of rows) lines.push(`| ${[row.name, ...(isCompared ? tellDifference(row) : [row.before, row.low, row.high].map(digits))].join(' | ')} |`);
  }
  return lines.join('\n');
}

function tellDifference({before, after, differs}) {
  const change = before ? `${after < before ? '−' : '+'}${Math.abs((after / before - 1) * 100).toFixed(0)} %` : 'new';
  return [digits(before), digits(after), differs ? `**${change}**` : 'none above the noise'];
}
