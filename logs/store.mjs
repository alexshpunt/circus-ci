// The history of the runs: one small file for each run in .local/runs/<repository>/, which Git ignores.
import {mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

export const REPOSITORIES = {app: 'alexshpunt/circus-app', core: 'alexshpunt/circus-core'};
export const RUNS = fileURLToPath(new URL('../.local/runs/', import.meta.url));
/** GitHub deletes logs after 90 days, but the records stay. A change of the record needs a new number: then the runs are read again. */
const FORMAT = 1;

function folderOf(repository, home) {
  const folder = join(home, `${repository}-${FORMAT}`);
  mkdirSync(folder, {recursive: true});
  return folder;
}

export function knownRuns(repository, home = RUNS) {
  return new Set(readdirSync(folderOf(repository, home)).filter(name => name.endsWith('.json')).map(name => +name.slice(0, -5)));
}

export function saveRun(repository, run, home = RUNS) {
  const file = join(folderOf(repository, home), run.id + '.json');
  writeFileSync(file + '.part', JSON.stringify(run));
  renameSync(file + '.part', file);
}

/** A release has its commit in the name of the workflow. Without it all releases stand in one row. */
const withoutCommit = run => ({...run, workflow: run.workflow.replace(/ [\da-f]{40}$/, '')});

/** The oldest run is the first. */
export function loadRuns(repository, home = RUNS) {
  const folder = folderOf(repository, home);
  return [...knownRuns(repository, home)].map(id => withoutCommit(JSON.parse(readFileSync(join(folder, id + '.json'), 'utf8'))))
    .sort((one, other) => one.created.localeCompare(other.created));
}
