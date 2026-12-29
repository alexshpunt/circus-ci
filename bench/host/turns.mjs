// Measures the builds in turns, so that a slow minute of the machine hits all of them: node bench/host/turns.mjs <agents> <rounds> <program> …
import {measureHost} from './measure.mjs';

const [agents, rounds, ...programs] = process.argv.slice(2);
const cases = [];
for (const count of agents.split(',').map(Number)) {
  const values = programs.map(() => []);
  for (let round = 0; round < +rounds; round++) {
    const order = programs.map((_, index) => index);
    // The first one of a round must not always be the same.
    if (round % 2) order.reverse();
    for (const index of order) {
      const start = Date.now();
      values[index].push(await measureHost([programs[index]], count));
      console.log(`${count} agents, round ${round + 1}, build ${index + 1}: ${((Date.now() - start) / 1000).toFixed(0)} s`);
    }
  }
  cases.push({name: count + ' agents', rounds: values});
}
console.log('MEASURED ' + JSON.stringify(cases));
