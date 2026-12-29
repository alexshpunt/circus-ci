// node bench/page/turns.mjs <rounds> <checkout> [<checkout>]
import {execFile} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {measureInTurns, tellMeasured} from '../turns.mjs';

const run = promisify(execFile);
const MEASURE = fileURLToPath(new URL('measure.cjs', import.meta.url));

const [rounds, ...checkouts] = process.argv.slice(2);
tellMeasured([await measureInTurns('A chat with 600 messages', checkouts, +rounds, async checkout => {
  const {stdout, stderr} = await run(process.execPath, [MEASURE], {cwd: checkout});
  if (stderr) console.error(stderr.trim());
  return JSON.parse(stdout);
})]);
