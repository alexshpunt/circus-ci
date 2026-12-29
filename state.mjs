// What the page shows. As a program it prints the times of CI, because these take some seconds and the server makes them in another process.
import {existsSync, readdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {compareRounds} from './bench/compare.mjs';
import {findChanges} from './logs/changes.mjs';
import {findSlow, median, readSeries, SHARED} from './logs/series.mjs';
import {loadRuns, REPOSITORIES} from './logs/store.mjs';

export const RESULTS = fileURLToPath(new URL('.local/bench', import.meta.url));
/** How many runs tell what is slow now, and how many lines of a kind the page gets. */
const LAST = 20, LINES = 30;

function readWorkflow(repository, workflow, runs) {
  const series = readSeries(runs), now = runs.slice(-LAST), slow = findSlow(now), link = 'https://github.com/' + REPOSITORIES[repository];
  const changes = findChanges(series).filter(({before, after, now}) => after < before || now > before).map(({kind, name, before, after, last, first}) => ({
    kind, name, before, after, since: first.created, commits: [last, first].map(({commit}) => commit.slice(0, 7)), link: `${link}/compare/${last.commit}...${first.commit}`,
    times: series.find(one => one.kind === kind && one.name === name).points.map(({run, seconds}) => [run.created, seconds])
  }));
  return {
    repository, workflow, runs: runs.length, newest: runs.at(-1).created, seconds: median(now.map(({seconds}) => seconds)), changes,
    slow: Object.fromEntries(['job', 'step', 'test'].map(kind => [kind, slow.filter(one => one.kind === kind).slice(0, LINES).map(({name, usual, times}) =>
      ({name, usual, low: Math.min(...times), high: Math.max(...times)}))]))
  };
}

/** The benchmarks and profiles, the newest first. */
export const readResults = () => !existsSync(RESULTS) ? [] : readdirSync(RESULTS).filter(name => name.endsWith('.json')).map(file => {
  const {cases, ...result} = JSON.parse(readFileSync(join(RESULTS, file), 'utf8'));
  return {file, ...result, cases: cases?.map(({name, rounds: [before, after]}) => ({name, rounds: before.length, rows: after ? compareRounds(before, after) :
    Object.keys(before[0]).map(value => ({name: value, before: median(before.map(round => round[value]))}))}))};
}).sort((one, other) => other.created.localeCompare(one.created));

/** The workflows of both repositories, those with the most runs first. */
export const readCi = () => Object.keys(REPOSITORIES).flatMap(repository => {
  const runs = loadRuns(repository).filter(({branch}) => SHARED.includes(branch));
  return Object.entries(Object.groupBy(runs, run => run.workflow)).map(([workflow, own]) => readWorkflow(repository, workflow, own));
}).sort((one, other) => other.runs - one.runs);

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.stdout.write(JSON.stringify(readCi()));
