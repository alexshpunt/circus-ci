// node bench/host/turns.mjs <agents, such as 20,40> <rounds> <program> [<program>]
import {measureInTurns, tellMeasured} from '../turns.mjs';
import {measureHost} from './measure.mjs';

const [agents, rounds, ...programs] = process.argv.slice(2);
const cases = [];
for (const count of agents.split(',').map(Number)) cases.push(await measureInTurns(count + ' agents', programs, +rounds, program => measureHost([program], count)));
tellMeasured(cases);
