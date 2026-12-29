// Reads new runs from GitHub with the login of gh. One run needs two requests.
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readRun} from './read-run.mjs';
import {knownRuns, REPOSITORIES, saveRun} from './store.mjs';

const run = promisify(execFile);
/** All agents share the limit of GitHub, so only a few requests go out at the same time. */
const AT_ONCE = 3;

async function ask(path) {
  const {stdout} = await run('gh', ['api', path], {encoding: 'buffer', maxBuffer: 1e9});
  return stdout;
}
const askJson = async path => JSON.parse(await ask(path));

/** The newest runs that ended with a result. A cancelled run says nothing about time. */
async function findRuns(repository, count) {
  const found = [];
  for (let page = 1; found.length < count; page++) {
    const {workflow_runs: runs} = await askJson(`repos/${REPOSITORIES[repository]}/actions/runs?status=completed&per_page=100&page=${page}`);
    found.push(...runs.filter(({conclusion}) => conclusion === 'success' || conclusion === 'failure'));
    if (runs.length < 100) break;
  }
  return found.slice(0, count);
}

/** Saves the runs that are not here yet, and resolves with {added, lost}. lost: runs whose logs GitHub does not have any more. */
export async function collect(repository, count) {
  const known = knownRuns(repository), wanted = (await findRuns(repository, count)).filter(({id}) => !known.has(id));
  const result = {added: 0, lost: 0};
  await Promise.all(Array.from({length: AT_ONCE}, async () => {
    for (let next; (next = wanted.shift());) {
      const path = `repos/${REPOSITORIES[repository]}/actions/runs/${next.id}`;
      const [{jobs}, archive] = await Promise.all([askJson(path + '/jobs?per_page=100'), ask(path + '/logs').catch(error => {
        if (/HTTP (404|410)/.test(error.stderr)) return undefined;
        throw error;
      })]);
      if (!archive) result.lost++;
      else {
        saveRun(repository, readRun(next, jobs, archive));
        result.added++;
      }
    }
  }));
  return result;
}
