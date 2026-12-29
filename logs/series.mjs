// Puts the runs of one workflow next to each other: how long each job, step and test took in each run.
/** "browser (3)" is a part of the group "browser". Checks move between the parts when a new one comes, so only the group can be compared. */
const PART = / \(\d+\)$/;
const groupOf = job => job.replace(PART, '');

/** The shared branches show the program as it is. A pull request can hold work that never arrives. */
export const SHARED = ['develop', 'master', 'main'];

export function median(values) {
  const sorted = [...values].sort((one, other) => one - other), middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * A list of {kind, name, points: [{run, seconds, passed}]}, with the points in the order of the runs.
 * The kinds are run, job, step and test. The step of a group with parts has the time of its longest part.
 */
export function readSeries(runs) {
  const all = new Map();
  const add = (kind, name, point) => {
    const id = kind + ' ' + name;
    if (!all.has(id)) all.set(id, {kind, name, points: []});
    all.get(id).points.push(point);
  };
  for (const run of runs) {
    add('run', run.workflow, {run, seconds: run.seconds, passed: run.result === 'success'});
    for (const [group, parts] of Object.entries(Object.groupBy(run.jobs, job => groupOf(job.name)))) {
      const passed = parts.every(({result}) => result === 'success'), times = parts.map(({seconds}) => seconds);
      if (PART.test(parts[0].name)) {
        add('job', group + ', the longest part', {run, seconds: Math.max(...times), passed});
        add('job', `${group}, all parts together`, {run, seconds: times.reduce((sum, seconds) => sum + seconds), passed});
      } else add('job', group, {run, seconds: times[0], passed});
      const steps = Object.groupBy(parts.flatMap(stepsOf), ({name}) => name);
      for (const [name, own] of Object.entries(steps)) add('step', `${group} / ${name}`, {run, seconds: Math.max(...own.map(({seconds}) => seconds)), passed});
      // Each part of the browser checks builds the page and runs the live check, so these two have a time in each part.
      const tests = Object.groupBy(parts.flatMap(({tests}) => Object.entries(tests)), ([name]) => name);
      for (const [name, own] of Object.entries(tests)) {
        add('test', `${group} / ${name}`, {run, seconds: Math.max(...own.map(([, {seconds}]) => seconds)), passed: own.every(([, {passed}]) => passed)});
      }
    }
  }
  return [...all.values()];
}

/** nextest builds the tests in the step that runs them. Both have their own time here. */
function stepsOf({steps, ran}) {
  if (ran === undefined) return steps;
  const tests = steps.findIndex(({name, seconds}) => /test/i.test(name) && seconds >= ran);
  if (tests < 0) return steps;
  const {name, seconds} = steps[tests];
  return steps.toSpliced(tests, 1, {name: name + ', build before them', seconds: seconds - ran}, {name: name + ', the tests', seconds: ran});
}

/** The series with their usual time, the slowest first. What failed can have waited until its limit, so its time counts only if nothing passed. */
export function findSlow(runs) {
  return readSeries(runs).map(series => {
    const passed = series.points.filter(point => point.passed), times = (passed.length ? passed : series.points).map(({seconds}) => seconds);
    return {...series, times, usual: median(times)};
  }).sort((one, other) => other.usual - one.usual);
}
