// node bench/host/turns.mjs <program>[,<program>] <agents, such as 20,40> <rounds>
import {measureInTurns, tellMeasured} from '../turns.mjs';
import {measureHost} from './measure.mjs';

const [programs, agents, rounds] = process.argv.slice(2);
const cases = [];
for (const count of agents.split(',').map(Number)) {
  cases.push(await measureInTurns(count + ' agents', programs.split(','), +rounds, program => measureHost([program], count)));
}
tellMeasured(cases);
