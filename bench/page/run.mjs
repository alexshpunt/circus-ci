import {execFile} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';

const run = promisify(execFile);
const MEASURE = fileURLToPath(new URL('measure.cjs', import.meta.url));

/** Measures the page of a checkout: {name: value}. measure.cjs runs in the checkout, because it uses the stand-in of its checks. */
export async function measurePage(checkout, env = {}) {
  const {stdout, stderr} = await run(process.execPath, [MEASURE], {cwd: checkout, env: {...process.env, ...env}});
  if (stderr) console.error(stderr.trim());
  return JSON.parse(stdout);
}
