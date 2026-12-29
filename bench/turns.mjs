// Measures the builds in turns, so that a slow minute of the machine hits all of them.

/** measure(build) gives {name: value}. Resolves with the rounds of each build: [[…of the first], […of the second]]. */
export async function measureInTurns(name, builds, rounds, measure) {
  const values = builds.map(() => []);
  for (let round = 0; round < rounds; round++) {
    const order = builds.map((_, index) => index);
    // The first one of a round must not always be the same.
    if (round % 2) order.reverse();
    for (const index of order) {
      const start = Date.now();
      values[index].push(await measure(builds[index]));
      console.log(`${name}, round ${round + 1}, build ${index + 1}: ${((Date.now() - start) / 1000).toFixed(0)} s`);
    }
  }
  return {name, rounds: values};
}

/** start.mjs reads the result from this line. */
export const tellMeasured = cases => console.log('MEASURED ' + JSON.stringify(cases));
