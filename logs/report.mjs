// The answers of the commands about CI, as Markdown.
import {REPOSITORIES} from './store.mjs';
import {findSlow, median} from './series.mjs';

const KINDS = {job: 'Jobs', step: 'Steps', test: 'Tests'};
export const digits = value => value.toFixed(value >= 100 ? 0 : value >= 1 ? 1 : 2);
const time = seconds => digits(seconds) + ' s';
const day = run => run.created.slice(0, 16).replace('T', ' ');
const table = (heads, rows) => [heads, heads.map(() => '---'), ...rows].map(cells => `| ${cells.join(' | ')} |`).join('\n');
const period = runs => `${runs.length} runs from ${day(runs[0])} to ${day(runs.at(-1))} UTC`;
/** The heading of a table that can have more rows than it shows. */
const countOf = (list, limit) => list.length > limit ? `${list.length}, the first ${limit} are here` : list.length;
const groupBy = (runs, key) => Object.entries(Object.groupBy(runs, key));

/** The slowest things of each workflow. */
export function describeSlow(repository, runs, limit) {
  return groupBy(runs, run => run.workflow).map(([workflow, own]) => {
    const series = findSlow(own), whole = own.map(({seconds}) => seconds);
    const parts = Object.entries(KINDS).map(([kind, title]) => {
      const rows = series.filter(one => one.kind === kind);
      if (!rows.length) return '';
      return `\n### ${title}: ${countOf(rows, limit)}${kind === 'test' ? `, together ${time(rows.reduce((sum, {usual}) => sum + usual, 0))}` : ''}\n\n` + table(['Time', 'From', 'To', 'Runs', 'Failed', 'Name'],
        rows.slice(0, limit).map(({name, usual, times, points}) => [time(usual), time(Math.min(...times)), time(Math.max(...times)), points.length, points.filter(({passed}) => !passed).length, name])) + '\n';
    });
    return `## ${repository}: ${workflow}\n\n${period(own)}. A run takes ${time(median(whole))}, from ${time(Math.min(...whole))} to ${time(Math.max(...whole))}. The time of a line is the median of the runs where it passed.\n${parts.join('')}`;
  }).join('\n');
}

/** The changes that findChanges found. Only those that are still there, except with all. */
export function describeChanges(repository, workflow, runs, changes, {limit, all}) {
  const slower = changes.filter(({before, after, now}) => after > before && (all || now > before)), faster = changes.filter(({before, after}) => after < before);
  const row = ({kind, name, before, after, now, last, first}) => [`${after > before ? '+' : '−'}${time(Math.abs(after - before))}`, time(before), time(after), time(now), kind, name,
    `[${last.commit.slice(0, 7)}…${first.commit.slice(0, 7)}](https://github.com/${REPOSITORIES[repository]}/compare/${last.commit}...${first.commit})`, day(first)];
  const part = (title, list) => list.length ? `\n### ${title}: ${countOf(list, limit)}\n\n` + table(['Change', 'Before', 'After', 'Now', 'Kind', 'Name', 'Commits', 'Since (UTC)'], list.slice(0, limit).map(row)) + '\n' : `\n${title}: nothing.\n`;
  const withTests = runs.filter(({jobs}) => jobs.some(({tests}) => Object.keys(tests).length)).length;
  return `## ${repository}: ${workflow}\n\n${period(runs)}, ${withTests} of them with times of single tests. A change needs some runs after it.\n${part('Slower', slower)}${part('Faster', faster)}`;
}

/** Each run of one series. */
export function describeHistory(repository, workflow, series) {
  return `## ${repository}: ${workflow}, ${series.kind} ${series.name}\n\n` + table(['Started (UTC)', 'Time', 'Result', 'Commit', 'Run'], series.points.map(({run, seconds, passed}) =>
    [day(run), time(seconds), passed ? 'passed' : 'FAILED', run.commit.slice(0, 7), `https://github.com/${REPOSITORIES[repository]}/actions/runs/${run.id}`])) + '\n';
}
