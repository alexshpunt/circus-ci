// Shows which functions of the agent host take the processor, and which ones hold the memory at its peak.
// node bench/host/profile.mjs <program> <agents>. It needs perf, heaptrack and c++filt.
import {execFileSync, spawn} from 'node:child_process';
import {once} from 'node:events';
import {existsSync, mkdtempSync, realpathSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {createInterface} from 'node:readline';
import {rankFunctions, readFolded, readPerf} from '../profile.mjs';
import {tellMeasured} from '../turns.mjs';
import {measureHost} from './measure.mjs';

const SAMPLES = 997;
/** A function of the program, and not one of a library with a type of the program in its name. */
const isOwn = name => /^<?(&?(mut )?)agent_host::/.test(name);

const [program, agents] = process.argv.slice(2);
const folder = mkdtempSync(join(tmpdir(), 'profile-'));
const linesOf = stream => createInterface({input: stream, crlfDelay: Infinity});

/** The compiler packs the names of the functions, and c++filt unpacks them. */
async function collect(command, args, read) {
  const process = spawn('bash', ['-o', 'pipefail', '-c', '"$0" "$@" | c++filt', command, ...args], {stdio: ['ignore', 'pipe', 'ignore']}), ended = once(process, 'exit'), stacks = [];
  let rest = [];
  for await (const line of linesOf(process.stdout)) rest.push(line);
  for (const stack of read(rest)) stacks.push(stack);
  const [code] = await ended;
  if (code) throw new Error(`${command} ended with ${code}`);
  return stacks;
}

async function profileTime() {
  const runs = [];
  await measureHost([program], +agents, {started(host) {
    const file = join(folder, `perf-${runs.length}`);
    const recorder = spawn('perf', ['record', '-q', '-e', 'cpu-clock:u', '-F', SAMPLES, '-g', '-p', host.pid, '-o', file], {stdio: 'inherit'});
    runs.push({pid: host.pid, file, ended: once(recorder, 'exit')});
  }});
  const stacks = [];
  for (const {pid, file, ended} of runs) {
    await ended;
    // The recording has the keepers too, because the host starts them.
    for (const stack of await collect('perf', ['script', '-i', file, '--pid', pid, '--no-inline', '-F', 'ip,sym,dso'], readPerf)) stacks.push(stack);
  }
  const ranked = rankFunctions(stacks, isOwn);
  return {title: 'Processor', ...ranked, total: (ranked.total / SAMPLES).toFixed(1) + ' s'};
}

/** The parts of heaptrack that its own script finds in the same way. */
function findHeaptrack() {
  const root = join(dirname(realpathSync(execFileSync('which', ['heaptrack'], {encoding: 'utf8'}).trim())), '..');
  const place = ['lib/heaptrack', 'lib/x86_64-linux-gnu/heaptrack', 'lib64/heaptrack'].map(path => join(root, path)).find(existsSync);
  return {library: join(place, 'libheaptrack_preload.so'), interpreter: join(place, 'libexec/heaptrack_interpret')};
}

async function profileMemory() {
  const {library, interpreter} = findHeaptrack(), pids = [];
  await measureHost([program], +agents, {
    env: {LD_PRELOAD: library, DUMP_HEAPTRACK_OUTPUT: join(folder, 'heap-$$')},
    started: host => pids.push(host.pid)
  });
  const [raw, whole, folded] = ['heap-' + pids[0], 'heap.txt', 'stacks.txt'].map(name => join(folder, name));
  execFileSync('bash', ['-c', '"$0" < "$1" > "$2"', interpreter, raw, whole], {stdio: ['ignore', 'ignore', 'inherit']});
  execFileSync('heaptrack_print', ['-f', whole, '-F', folded, '--flamegraph-cost-type', 'peak'], {stdio: 'ignore', maxBuffer: 1e9});
  const ranked = rankFunctions(await collect('cat', [folded], readFolded), isOwn);
  return {title: 'Memory at its peak', ...ranked, total: (ranked.total / 1e6).toFixed(0) + ' MB'};
}

try {
  tellMeasured([await profileTime(), await profileMemory()]);
} finally {
  rmSync(folder, {recursive: true, force: true});
}
