// Compares the measured rounds of two commits. No limit is written here: the rounds change their commits in all possible ways, and a
// real difference must be larger than what chance shows in 95 of 100 of them.
// Other work of the machine only makes a round slower. So the slowest quarter of the rounds of each commit does not count.
import {median} from '../logs/series.mjs';

const TRUST = 0.95;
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

/** All ways to choose so many places out of count. */
function* choose(count, wanted, from = 0) {
  if (!wanted) return yield [];
  for (let at = from; at <= count - wanted; at++) for (const rest of choose(count, wanted - 1, at + 1)) yield [at, ...rest];
}

/** before and after: one {name: value} for each round. Returns [{name, before, after, differs}] with the medians. */
export function compareRounds(before, after) {
  const names = Object.keys(before[0]), all = [...before, ...after], largest = [];
  for (const places of choose(all.length, before.length)) {
    const chosen = new Set(places);
    largest.push(Math.max(...names.map(name => {
      const parts = [[], []];
      all.forEach((round, at) => parts[chosen.has(at) ? 0 : 1].push(round[name]));
      return Math.abs(sizeOf(...parts));
    })));
  }
  const limit = largest.sort((one, other) => one - other)[Math.ceil(largest.length * TRUST) - 1];
  return names.map(name => {
    const [one, two] = [before, after].map(rounds => rounds.map(round => round[name]));
    return {name, before: median(one), after: median(two), differs: Math.abs(sizeOf(one, two)) >= limit};
  });
}

const show = value => value >= 100 ? value.toFixed(0) : value >= 1 ? value.toFixed(1) : value.toFixed(2);

/** measured: {commits: [before, after?], cases: [{name, rounds: [[…of before], […of after]?]}]} */
export function describeBench({title, commits, cases}) {
  const lines = [`# ${title}`, '', commits.length > 1 ? `Before: ${commits[0]}. After: ${commits[1]}.` : `Commit: ${commits[0]}.`];
  for (const {name, rounds: [before, after]} of cases) {
    lines.push('', `## ${name}, ${before.length} rounds`, '');
    if (!after) {
      lines.push('| Value | Median | Lowest | Highest |', '| --- | --- | --- | --- |');
      for (const value of Object.keys(before[0])) {
        const all = before.map(round => round[value]);
        lines.push(`| ${value} | ${show(median(all))} | ${show(Math.min(...all))} | ${show(Math.max(...all))} |`);
      }
      continue;
    }
    lines.push('| Value | Before | After | Difference |', '| --- | --- | --- | --- |');
    for (const {name: value, before: one, after: two, differs} of compareRounds(before, after)) {
      const change = one ? `${two < one ? '−' : '+'}${Math.abs((two / one - 1) * 100).toFixed(0)} %` : 'new';
      lines.push(`| ${value} | ${show(one)} | ${show(two)} | ${differs ? `**${change}**` : 'none above the noise'} |`);
    }
  }
  return lines.join('\n');
}
