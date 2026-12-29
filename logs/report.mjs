// The answers of the commands about CI, as Markdown.
import {REPOSITORIES} from './store.mjs';
import {median, readSeries} from './series.mjs';

const KINDS = {job: 'Jobs', step: 'Steps', test: 'Tests'};
export const time = seconds => seconds >= 100 ? seconds.toFixed(0) + ' s' : seconds >= 1 ? seconds.toFixed(1) + ' s' : seconds.toFixed(2) + ' s';
const day = run => run.created.slice(0, 16).replace('T', ' ');
const table = (heads, rows) => [heads, heads.map(() => '---'), ...rows].map(cells => `| ${cells.join(' | ')} |`).join('\n');
const groupBy = (runs, key) => Object.entries(Object.groupBy(runs, key));

/** The slowest things of each workflow. */
export function describeSlow(repository, runs, limit) {
  return groupBy(runs, run => run.workflow).map(([workflow, own]) => {
    const series = readSeries(own), whole = own.map(({seconds}) => seconds);
    const parts = Object.entries(KINDS).map(([kind, title]) => {
      // What failed can have waited until its limit, so its time counts only if nothing passed.
      const rows = series.filter(one => one.kind === kind).map(one => {
        const passed = one.points.filter(point => point.passed), times = (passed.length ? passed : one.points).map(({seconds}) => seconds);
        return {...one, times, usual: median(times)};
      }).sort((one, other) => other.usual - one.usual);
      if (!rows.length) return '';
      return `\n### ${title}: ${rows.length}${kind === 'test' ? `, together ${time(rows.reduce((sum, {usual}) => sum + usual, 0))}` : ''}\n\n` + table(['Time', 'From', 'To', 'Runs', 'Failed', 'Name'],
        rows.slice(0, limit).map(({name, usual, times, points}) => [time(usual), time(Math.min(...times)), time(Math.max(...times)), points.length, points.filter(({passed}) => !passed).length, name])) + '\n';
    });
    return `## ${repository}: ${workflow}\n\n${own.length} runs from ${day(own[0])} to ${day(own.at(-1))} UTC. A run takes ${time(median(whole))}, from ${time(Math.min(...whole))} to ${time(Math.max(...whole))}. The time of a line is the median of the runs where it passed.\n${parts.join('')}`;
  }).join('\n');
}

/** The changes that findChanges found. Only those that are still there, except with all. */
export function describeChanges(repository, workflow, changes, {limit, all}) {
  const slower = changes.filter(({before, after, now}) => after > before && (all || now > before)), faster = changes.filter(({before, after}) => after < before);
  const row = ({kind, name, before, after, last, first}) => [`${after > before ? '+' : '−'}${time(Math.abs(after - before))}`, time(before), time(after), kind, name,
    `[${last.commit.slice(0, 7)}…${first.commit.slice(0, 7)}](https://github.com/${REPOSITORIES[repository]}/compare/${last.commit}...${first.commit})`, day(first)];
  const part = (title, list) => list.length ? `\n### ${title}: ${list.length}\n\n` + table(['Change', 'Before', 'After', 'Kind', 'Name', 'Commits', 'Since (UTC)'], list.slice(0, limit).map(row)) + '\n' : `\n${title}: nothing.\n`;
  return `## ${repository}: ${workflow}\n${part('Slower', slower)}${part('Faster', faster)}`;
}

/** Each run of the series whose name holds the words. */
export function describeHistory(repository, series) {
  return `## ${repository}: ${series.kind} ${series.name}\n\n` + table(['Started (UTC)', 'Time', 'Result', 'Commit', 'Run'], series.points.map(({run, seconds, passed}) =>
    [day(run), time(seconds), passed ? 'passed' : 'FAILED', run.commit.slice(0, 7), `https://github.com/${REPOSITORIES[repository]}/actions/runs/${run.id}`])) + '\n';
}
