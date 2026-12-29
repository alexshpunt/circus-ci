// Starts a benchmark on the build machine and keeps its result.
import {execFile, spawn} from 'node:child_process';
import {existsSync, mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {REPOSITORIES} from '../logs/store.mjs';

const run = promisify(execFile);
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const RESULTS = join(ROOT, '.local/bench');
/** A program of the user that runs its arguments on the build machine, in a copy of the last commit of this repository. */
const RUNNER = join(ROOT, '.local/runner.sh');
const RESULT = 'MEASURED ';

/** settings: the arguments of the job before the commits. */
export const BENCHES = {
  host: {title: 'Agent host', repository: 'core', job: 'bench/host/job.sh', settings: ({agents, rounds}) => [agents, rounds]},
  page: {title: 'Page', repository: 'app', job: 'bench/page/job.sh', settings: ({rounds}) => [rounds]}
};

/** The full name of a commit or a branch on GitHub. */
async function findCommit(repository, name) {
  const {stdout} = await run('gh', ['api', `repos/${REPOSITORIES[repository]}/commits/${encodeURIComponent(name)}`, '--jq', '.sha']);
  return stdout.trim();
}

/** options: {agents, rounds} as texts. Resolves with the result and the file that has it. */
export async function startBench(name, options, commits) {
  const {title, repository, job, settings} = BENCHES[name];
  if (!existsSync(RUNNER)) throw new Error('A benchmark runs on a build machine. Write .local/runner.sh first, as the README describes.');
  const found = await Promise.all(commits.map(commit => findCommit(repository, commit)));
  const cases = await runJob(['bash', job, ...settings(options), ...found]);
  const result = {title, commits: found.map(commit => commit.slice(0, 7)), created: new Date().toISOString(), cases};
  mkdirSync(RESULTS, {recursive: true});
  const file = join(RESULTS, `${name}-${result.created.replaceAll(':', '-')}.json`);
  writeFileSync(file, JSON.stringify(result));
  return {result, file};
}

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
