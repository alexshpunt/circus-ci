import assert from 'node:assert/strict';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {strToU8, zipSync} from 'fflate';
import {findChanges} from '../logs/changes.mjs';
import {readLog} from '../logs/read-log.mjs';
import {readRun} from '../logs/read-run.mjs';
import {describeChanges, describeSlow} from '../logs/report.mjs';
import {readSeries} from '../logs/series.mjs';
import {knownRuns, loadRuns, saveRun} from '../logs/store.mjs';

const log = lines => lines.map((line, index) => `2026-01-02T03:04:${String(index).padStart(2, '0')}.1234567Z ${line}`).join('\n');

test('the log of nextest gives each test one time, also a slow and a failed one', () => {
  const {tests, ran} = readLog(log([
    '\x1b[32;1m        PASS\x1b[0m [   0.012s] ( 1/3) \x1b[35;1mcore::keep\x1b[0m \x1b[34;1ma_quick_one\x1b[0m',
    '        SLOW [> 60.000s] core::keep a_slow_one',
    '        PASS [  61.500s] ( 2/3) core::keep a_slow_one',
    '        FAIL [   2.000s] ( 3/3) core::keep a_broken_one',
    '     Summary [  63.600s] 3 tests run: 2 passed, 1 failed, 0 skipped',
    '        FAIL [   2.000s] ( 3/3) core::keep a_broken_one'
  ]));
  assert.deepEqual(tests, {
    'core::keep a_quick_one': {seconds: 0.012, passed: true}, 'core::keep a_slow_one': {seconds: 61.5, passed: true}, 'core::keep a_broken_one': {seconds: 2, passed: false}
  });
  assert.equal(ran, 63.6);
});

test('the logs of the app give the browser checks and the tests of Node', () => {
  const {tests} = readLog(log(['ok   chat-search 39.2s', 'FAIL narrow 8.0s', '✔ the keys keep their order (3200.5ms)', '✖ a broken one (10ms)', 'ℹ one letter: 21.2 ms']));
  assert.deepEqual(tests, {
    'chat-search': {seconds: 39.2, passed: true}, narrow: {seconds: 8, passed: false}, 'the keys keep their order': {seconds: 3.2005, passed: true}, 'a broken one': {seconds: 0.01, passed: false}
  });
});

test('a run gets the times of its jobs, and each log goes to its job', () => {
  const at = second => `2026-01-02T03:00:${String(second).padStart(2, '0')}Z`;
  const job = (name, from, to) => ({name, conclusion: 'success', created_at: at(0), started_at: at(from), completed_at: at(to), steps: [{name: 'Tests', conclusion: 'success', started_at: at(from), completed_at: at(to)}]});
  const run = readRun({id: 7, name: 'ci', head_branch: 'develop', event: 'push', head_sha: 'abc', conclusion: 'success', run_attempt: 1, created_at: at(0), run_started_at: at(0)},
    [job('test (windows, windows-2022, x86_64)', 5, 45), job('lint', 3, 9), {name: 'left out', conclusion: 'skipped'}],
    zipSync({'0_lint.txt': strToU8(''), '1_test (windows, windows-2022, x86_64).txt': strToU8(log(['PASS [   1.000s] (1/1) core a_test', 'Summary [  10.000s] 1 test run'])), 'lint/1_Tests.txt': strToU8('')}));
  assert.equal(run.seconds, 45);
  assert.deepEqual(run.jobs.map(({name, waited, seconds}) => ({name, waited, seconds})), [{name: 'test (windows)', waited: 5, seconds: 40}, {name: 'lint', waited: 3, seconds: 6}]);
  const steps = readSeries([run]).filter(({kind, name}) => kind === 'step' && name.startsWith('test')).map(({name, points}) => [name, points[0].seconds]);
  assert.deepEqual(steps, [['test (windows) / Tests, build before them', 30], ['test (windows) / Tests, the tests', 10]]);
});

/** 40 runs of 300 tests, noisier than the real runners: a machine is up to 1.3 times slower, a test varies by 5 %, and one time of 50 takes twice as long. */
function makeRuns(change = () => 1) {
  let seed = 11;
  const random = () => (seed = seed * 48271 % 2147483647) / 2147483647;
  return Array.from({length: 40}, (_, at) => {
    const machine = 1 + random() * 0.3;
    const tests = Object.fromEntries(Array.from({length: 300}, (_, number) => {
      const waits = number % 10 === 0, usual = 0.05 * (number + 1);
      return ['test ' + number, {passed: true, seconds: usual * (waits ? 1 : machine) * (0.95 + random() * 0.1) * (random() < 0.02 ? 2 : 1) * change(number, at)}];
    }));
    return {id: at, commit: 'c' + at, workflow: 'ci', branch: 'develop', result: 'success', created: new Date(Date.UTC(2026, 0, 1, at)).toISOString(), seconds: 100 * machine,
      jobs: [{name: 'unit', result: 'success', waited: 1, seconds: 90 * machine, steps: [], tests}]};
  });
}

test('noise alone is no change', () => {
  assert.deepEqual(findChanges(readSeries(makeRuns())), []);
});

test('a planted slowdown shows with the commits around it, and nothing else does', () => {
  const runs = makeRuns((number, at) => number === 40 && at >= 25 ? 1.5 : number === 50 && at >= 36 ? 4 : 1), changes = findChanges(readSeries(runs));
  assert.deepEqual(changes.map(({name, last, first}) => [name, last.commit, first.commit]), [['unit / test 50', 'c35', 'c36'], ['unit / test 40', 'c24', 'c25']]);
  assert.match(describeChanges('app', 'ci', runs, changes, {limit: 1}), /40 runs from 2026-01-01 .* 40 of them[\s\S]*Slower: 2, the first 1[\s\S]*test 50[\s\S]*Faster: nothing/);
});

test('steps that take 0 or 1 s by chance do not hide a slowdown', () => {
  let seed = 5;
  const random = () => (seed = seed * 48271 % 2147483647) / 2147483647;
  const steps = () => Array.from({length: 40}, (_, number) => ({name: 'step ' + number, seconds: random() < 0.25 ? 1 : 0}));
  const runs = makeRuns((number, at) => number === 40 && at >= 25 ? 1.5 : 1).map(run => ({...run, jobs: run.jobs.map(job => ({...job, steps: steps()}))}));
  assert.deepEqual(findChanges(readSeries(runs)).map(({name}) => name), ['unit / test 40']);
});

test('a test that is fast again shows only on request', () => {
  const runs = makeRuns((number, at) => number === 40 && at >= 6 && at < 30 ? 3 : 1), changes = findChanges(readSeries(runs));
  assert.equal(changes.length, 2);
  assert.match(describeChanges('app', 'ci', runs, changes, {limit: 5}), /Slower: nothing/);
  assert.match(describeChanges('app', 'ci', runs, changes, {limit: 5, all: true}), /Slower: 1/);
});

test('the parts of a group are one job, and a failed test does not change the usual time', () => {
  const runs = makeRuns().slice(0, 3).map((run, at) => ({...run, jobs: [0, 1].map(part => ({name: `browser (${part})`, result: 'success', waited: 0, seconds: 10 + part, steps: [], tests: part ? {} : {chat: {seconds: at ? 5 : 60, passed: at > 0}}}))}));
  const text = describeSlow('app', 'ci', runs, 5);
  assert.match(text, /\| 11\.0 s \|.*browser, the longest part/);
  assert.match(text, /\| 21\.0 s \|.*browser, all parts together/);
  assert.match(text, /\| 5\.0 s \| 5\.0 s \| 5\.0 s \| 3 \| 1 \| browser \/ chat/);
});

test('the store gives the runs back in their order', t => {
  const home = mkdtempSync(join(tmpdir(), 'circus-ci-'));
  t.after(() => rmSync(home, {recursive: true}));
  const [first, second] = makeRuns();
  saveRun('app', second, home);
  saveRun('app', first, home);
  assert.deepEqual(knownRuns('app', home), new Set([0, 1]));
  assert.deepEqual(loadRuns('app', home), [first, second]);
});
