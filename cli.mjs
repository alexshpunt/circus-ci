// The command of circus-ci. Run it without arguments to see what it can do.
import {parseArgs} from 'node:util';
import {describeBench} from './bench/compare.mjs';
import {describeProfile} from './bench/profile.mjs';
import {BENCHES, listResults, readResult, startBench, startProfile} from './bench/start.mjs';
import {findChanges} from './logs/changes.mjs';
import {collect} from './logs/collect.mjs';
import {describeChanges, describeHistory, describeSlow} from './logs/report.mjs';
import {readSeries, SHARED} from './logs/series.mjs';
import {loadRuns, REPOSITORIES} from './logs/store.mjs';

const HELP = `Usage: node cli.mjs <command>

  collect [--runs 100]     Reads the newest runs of CI that are not here yet. It needs a login of gh
  slow                     The slowest jobs, steps and tests
  changes [--all]          What became slower or faster, and between which commits. --all: also what is fast again
  show <words>             Each run of the jobs, steps and tests whose name holds the words
  bench host|page <commit> [<commit>]
                           Measures the agent host or the page of a commit, or compares two, on the build machine.
                           A branch is a commit too. --rounds 8 and, for the host, --agents 20,40 set how much it measures.
                           A comparison needs at least 4 rounds, and more of them find a smaller difference
  profile host|page <commit>
                           The functions that take the most time, and for the host also those that hold the memory
  results [<file>]         The results that are here already, or one of them as bench and profile show it

  --repo app|core          Only this repository
  --workflow ci            Only this workflow
  --last 20                Only the last runs of each workflow. slow takes 20, changes and show take all
  --limit 15               The lines of each table
  --branches a,b           Other branches than ${SHARED.join(', ')}. "all" takes each one

The history is in .local/runs/, the results of bench in .local/bench/. Both stay on this machine.
`;

const {values, positionals: [command, ...words]} = readArguments();

function readArguments() {
  try {
    return parseArgs({allowPositionals: true, options: {
      runs: {type: 'string', default: '100'}, repo: {type: 'string'}, workflow: {type: 'string'}, last: {type: 'string'}, limit: {type: 'string', default: '15'},
      branches: {type: 'string'}, all: {type: 'boolean'},
      agents: {type: 'string', default: '20,40'}, rounds: {type: 'string', default: '8'}
    }});
  } catch (error) {
    console.error(`${error.message}\n\n${HELP}`);
    process.exit(2);
  }
}

function wholeNumber(name) {
  if (values[name] === undefined) return undefined;
  const number = Number(values[name]);
  if (!Number.isInteger(number) || number < 1) throw new Error(`--${name} takes a whole number from 1.`);
  return number;
}

function chosenRepositories() {
  if (values.repo && !REPOSITORIES[values.repo]) throw new Error(`There is no repository ${values.repo}. Take one of ${Object.keys(REPOSITORIES).join(', ')}.`);
  return values.repo ? [values.repo] : Object.keys(REPOSITORIES);
}

/** The runs of each workflow: [{repository, workflow, runs}]. */
function chosenRuns(last) {
  const branches = values.branches?.split(',') ?? SHARED;
  return chosenRepositories().flatMap(repository => {
    const runs = loadRuns(repository).filter(run => (values.branches === 'all' || branches.includes(run.branch)) && (!values.workflow || run.workflow === values.workflow));
    if (!runs.length) console.error(`${repository}: no runs here. Read them with: node cli.mjs collect`);
    else tellAge(repository, runs.at(-1));
    return Object.entries(Object.groupBy(runs, run => run.workflow)).map(([workflow, own]) => ({repository, workflow, runs: own.slice(-(last ?? own.length))}));
  });
}

function tellAge(repository, {created}) {
  const hours = (Date.now() - Date.parse(created)) / 3_600_000;
  if (hours >= 1) console.error(`${repository}: the newest run here is ${hours.toFixed(0)} hours old. Read newer ones with: node cli.mjs collect`);
}

const commands = {
  async collect() {
    for (const repository of chosenRepositories()) {
      const {added, lost} = await collect(repository, wholeNumber('runs'));
      console.log(`${repository}: ${added} new runs${lost ? `, ${lost} without logs` : ''}`);
    }
  },
  slow() {
    for (const {repository, workflow, runs} of chosenRuns(wholeNumber('last') ?? 20)) console.log(describeSlow(repository, workflow, runs, wholeNumber('limit')));
  },
  changes() {
    for (const {repository, workflow, runs} of chosenRuns(wholeNumber('last'))) {
      console.log(describeChanges(repository, workflow, runs, findChanges(readSeries(runs)), {limit: wholeNumber('limit'), all: values.all}));
    }
  },
  show() {
    const text = words.join(' ').toLowerCase();
    if (!text) throw new Error('show needs a part of a name, such as: node cli.mjs show conversation');
    let count = 0;
    for (const {repository, workflow, runs} of chosenRuns(wholeNumber('last'))) {
      for (const series of readSeries(runs).filter(({name}) => name.toLowerCase().includes(text))) {
        if (++count <= wholeNumber('limit')) console.log(describeHistory(repository, workflow, series));
      }
    }
    if (count > wholeNumber('limit')) console.error(`${count - wholeNumber('limit')} more names hold "${text}". Write more of the name, or raise --limit.`);
    if (!count) throw new Error(`No job, step or test holds "${text}".`);
  },
  async bench() {
    const [name, ...commits] = benchWords(2);
    const {result, file} = await startBench(name, benchOptions(), commits);
    console.log(describeBench(result) + '\n\nAll rounds: ' + file);
  },
  async profile() {
    const [name, commit] = benchWords(1);
    const {result, file} = await startProfile(name, benchOptions(), commit);
    console.log(describeProfile(result, wholeNumber('limit')) + '\n\nMore functions: ' + file);
  },
  results() {
    if (!words.length) return console.log(listResults().map(({file, title, commits, profiles}) => `${file}  ${profiles ? 'slow functions, ' : ''}${title}, ${commits.join(' → ')}`).join('\n') || 'There are no results here.');
    const result = readResult(words[0]);
    console.log(result.profiles ? describeProfile(result, wholeNumber('limit')) : describeBench(result));
  }
};

/** The words after bench or profile: what to measure, and its commits. */
function benchWords(most) {
  const [name, ...commits] = words;
  if (!BENCHES[name] || !commits.length || commits.length > most) {
    throw new Error(`${command} needs ${Object.keys(BENCHES).join(' or ')} and ${most === 1 ? 'one commit' : 'one or two commits'}, such as: node cli.mjs ${command} host develop`);
  }
  return words;
}

function benchOptions() {
  if (!/^\d+(,\d+)*$/.test(values.agents)) throw new Error('--agents takes numbers, such as 20,40.');
  return {agents: values.agents, rounds: String(wholeNumber('rounds'))};
}

if (!commands[command]) {
  (command ? console.error : console.log)((command ? `There is no command ${command}.\n\n` : '') + HELP);
  process.exitCode = command ? 2 : 0;
} else {
  try {
    await commands[command]();
  } catch (error) {
    console.error((error.stderr || error.message).toString().trim());
    process.exitCode = 1;
  }
}
