// node bench/page/turns.mjs <checkout>[,<checkout>] <rounds>
import {measureInTurns, tellMeasured} from '../turns.mjs';
import {measurePage} from './run.mjs';

const [checkouts, rounds] = process.argv.slice(2);
tellMeasured([await measureInTurns('A chat with 600 messages', checkouts.split(','), +rounds, checkout => measurePage(checkout))]);
