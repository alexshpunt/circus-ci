// Starts a benchmark on the build machine and keeps its result.
import {execFile, spawn} from 'node:child_process';
import {existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync} from 'node:fs';
import {basename, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {REPOSITORIES} from '../logs/store.mjs';
import {FEWEST_ROUNDS, readRounds} from './compare.mjs';

const run = promisify(execFile);
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const RESULTS = join(ROOT, '.local/bench');
/** A program of the user that runs its arguments on the build machine, in a copy of the last commit of this repository. */
const RUNNER = join(ROOT, '.local/runner.sh');
const RESULT = 'MEASURED ';

/** settings and profile: the last arguments of the job. */
export const BENCHES = {
  host: {title: 'Agent host', repository: 'core', job: 'bench/host/job.sh', settings: ({agents, rounds}) => [agents, rounds], profile: ({agents}) => [agents.split(',')[0]]},
  page: {title: 'Page', repository: 'app', job: 'bench/page/job.sh', settings: ({rounds}) => [rounds], profile: () => []}
};

/** The full name of a commit or a branch on GitHub. */
async function findCommit(repository, name) {
  const {stdout} = await run('gh', ['api', `repos/${REPOSITORIES[repository]}/commits/${encodeURIComponent(name)}`, '--jq', '.sha']);
  return stdout.trim();
}

/** options: {agents, rounds} as texts. Resolves with the result and the file that has it. */
export async function startBench(name, options, commits) {
  if (commits.length > 1 && options.rounds < FEWEST_ROUNDS) throw new Error(`A comparison needs at least ${FEWEST_ROUNDS} rounds.`);
  const {cases, ...about} = await start(name, 'turns.mjs', BENCHES[name].settings(options), commits);
  return keep(name, {...about, cases: cases.map(one => ({...one, rows: readRounds(one.rounds)}))});
}

/** The same for the slow functions of one commit. */
export async function startProfile(name, options, commit) {
  const {cases: profiles, ...about} = await start(name, 'profile.mjs', BENCHES[name].profile(options), [commit]);
  return keep('profile-' + name, {...about, profiles});
}

async function start(name, script, args, commits) {
  const {title, repository, job} = BENCHES[name];
  if (!existsSync(RUNNER)) throw new Error('A benchmark runs on a build machine. Write .local/runner.sh first, as the README describes.');
  const found = await Promise.all(commits.map(commit => findCommit(repository, commit)));
  const cases = await runJob(['bash', job, script, found.join(','), ...args]);
  return {title, commits: found.map(commit => commit.slice(0, 7)), created: new Date().toISOString(), cases};
}

function keep(name, result) {
  mkdirSync(RESULTS, {recursive: true});
  const file = join(RESULTS, `${name}-${result.created.replaceAll(':', '-')}.json`);
  writeFileSync(file, JSON.stringify(result));
  return {result, file};
}

/** file: a name that listResults gives. */
export const readResult = file => JSON.parse(readFileSync(join(RESULTS, basename(file)), 'utf8'));

/** The results that are on this machine, each with the name of its file, the newest first. */
export const listResults = () => !existsSync(RESULTS) ? [] : readdirSync(RESULTS).filter(name => name.endsWith('.json')).map(file => ({file, ...readResult(file)}))
  .sort((one, other) => other.created.localeCompare(one.created));

/** The output of the job goes to the error output, so the user sees how far it is. */
function runJob(command) {
  return new Promise((resolve, reject) => {
    const job = spawn(RUNNER, command, {stdio: ['ignore', 'pipe', 'inherit']});
    let output = '';
    job.stdout.setEncoding('utf8').on('data', piece => {
      output += piece;
      process.stderr.write(piece);
    });
    job.once('error', reject);
    job.once('close', code => {
      const line = output.split('\n').find(line => line.includes(RESULT));
      if (code || !line) reject(new Error(`The benchmark failed with exit code ${code}. Its output is above.`));
      else resolve(JSON.parse(line.slice(line.indexOf(RESULT) + RESULT.length)));
    });
  });
}
