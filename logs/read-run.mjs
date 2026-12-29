// Turns the answer of GitHub about a run and its logs into one small record.
import {strFromU8, unzipSync} from 'fflate';
import {readLog} from './read-log.mjs';

const seconds = (from, to) => (Date.parse(to) - Date.parse(from)) / 1000;
/** A file of the archive has the name of its job, but without some signs, such as a slash. */
const plain = name => name.replace(/[^\p{L}\p{N}]/gu, '');
/** "test (windows, windows-2022, x86_64-pc-windows-msvc)" is "test (windows)". The part of the browser checks stays. */
const shortJob = name => name.replace(/\(([^,()]+),[^()]*\)/, '($1)');
const shortStep = name => name.replace(/@[0-9a-f]{40}/, '');

/** run and jobs are the answers of the API, archive is the ZIP of all logs. */
export function readRun(run, jobs, archive) {
  const logs = new Map(Object.entries(unzipSync(archive, {filter: ({name}) => !name.includes('/')}))
    .map(([name, bytes]) => [plain(name.replace(/^-?\d+_/, '').replace(/\.txt$/, '')), strFromU8(bytes)]));
  const done = jobs.filter(job => job.conclusion !== 'skipped' && job.started_at && job.completed_at);
  return {
    id: run.id, workflow: run.name, branch: run.head_branch, event: run.event, commit: run.head_sha, result: run.conclusion, attempt: run.run_attempt,
    created: run.created_at,
    seconds: Math.max(0, ...done.map(job => seconds(run.run_started_at, job.completed_at))),
    jobs: done.map(job => ({
      name: shortJob(job.name), result: job.conclusion,
      waited: Math.max(0, seconds(job.created_at, job.started_at)), seconds: seconds(job.started_at, job.completed_at),
      steps: job.steps.filter(step => step.started_at && step.completed_at && step.conclusion !== 'skipped')
        .map(step => ({name: shortStep(step.name), seconds: seconds(step.started_at, step.completed_at)})),
      ...readLog(logs.get(plain(job.name)) ?? '')
    }))
  };
}
