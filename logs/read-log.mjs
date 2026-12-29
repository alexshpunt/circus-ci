// Reads the times of the tests out of the log of one job. It knows the three programs that run tests in CI.
const TIME = /^\d{4}-\d\d-\d\dT[\d:.]+Z /;
const COLORS = /\x1b\[[0-9;]*m/g;
/** checks/run.mjs of circus-app: "ok   conversation 119.5s" */
const CHECK = /^(ok  |FAIL) ([a-z0-9-]+) ([\d.]+)s$/;
/** node --test: "✔ the keys keep their order (3.2ms)" */
const NODE = /^\s*([✔✖]) (.+) \(([\d.]+)ms\)(?: # .*)?$/;
/** cargo nextest: "PASS [   0.012s] ( 12/449) herdr-core::keep a_test". SLOW is a test that still runs, so it is not here. */
const NEXTEST = /^\s*(PASS|LEAK|FAIL|ABORT|TIMEOUT|SIG[A-Z]+) \[\s*([\d.]+)s\] (?:\(\s*\d+\/\d+\) )?(.+)$/;
const NEXTEST_END = /^\s*Summary \[\s*([\d.]+)s\]/;

/** Resolves with {tests: {name: {seconds, passed}}, ran}. ran: how long nextest ran the tests, without the build before it. */
export function readLog(text) {
  const tests = {};
  let ran;
  for (const raw of text.split('\n')) {
    const line = raw.replace(TIME, '').replace(COLORS, '').trimEnd();
    let match;
    if ((match = line.match(CHECK))) tests[match[2]] = {seconds: +match[3], passed: match[1] === 'ok  '};
    else if ((match = line.match(NEXTEST))) {
      // The end of the log lists each failed test again.
      tests[match[3]] ??= {seconds: +match[2], passed: match[1] === 'PASS' || match[1] === 'LEAK'};
    } else if ((match = line.match(NEXTEST_END))) ran = +match[1];
    else if ((match = line.match(NODE))) addNodeTest(tests, match);
  }
  return {tests, ran};
}

/** Two files can have a test with the same name. The log does not name the file, so both count as one. */
function addNodeTest(tests, [, sign, name, ms]) {
  const known = tests[name];
  tests[name] = {seconds: (known?.seconds ?? 0) + ms / 1000, passed: sign === '✔' && known?.passed !== false};
}
