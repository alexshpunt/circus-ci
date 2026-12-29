// Measures one build of the agent host: node bench/host/measure.mjs <agents> <command of the host …>
import {pathToFileURL} from 'node:url';
import {Host} from './client.mjs';

const ROUNDS = 5;
const TIME = /@([\d.]+)@/;
const LONG = 'long-chat';

const at = (sorted, share) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))];

/** What a window waits for while the work runs: the time from the print of an agent until the window has the words. */
async function watchDelays(host, work) {
  const delays = [];
  const off = host.on(({message}, seen) => {
    const update = message?.params?.update;
    if (update?.sessionUpdate !== 'agent_message_chunk') return;
    const printed = update.content.text.match(TIME);
    if (printed) delays.push(seen - printed[1]);
  });
  await work();
  off();
  if (!delays.length) throw new Error('No words of the agents came');
  return delays.sort((one, other) => one - other);
}

async function secondsOf(work) {
  const start = performance.now();
  await work();
  return (performance.now() - start) / 1000;
}

/** Returns {name: value}. The names end with their unit. A profiler gives env to the host and hears of each start of it. */
export async function measureHost(command, agents, {env, started} = {}) {
  const host = new Host(command, env), sessions = Array.from({length: agents}, (_, number) => 'chat-' + number), result = {};
  const together = work => Promise.all(sessions.map(work));
  try {
    result['start of the host, s'] = await secondsOf(() => host.start());
    started?.(host);
    result['open the chats, s'] = await secondsOf(() => together(session => host.open(session)));

    let before = host.usage().processor, keepers = host.keepersProcessor();
    const delays = await watchDelays(host, () => together(session => host.work(session, 'work ' + ROUNDS)));
    result['delay of words, median, ms'] = at(delays, 0.5);
    result['delay of words, 99 of 100, ms'] = at(delays, 0.99);
    result['processor of the host for the work, s'] = host.usage().processor - before;
    result['processor of the keepers for the work, s'] = host.keepersProcessor() - keepers;
    result['memory after the work, MB'] = host.usage().memory;

    before = host.usage().processor;
    result['open a very long chat, s'] = await secondsOf(() => host.open(LONG));
    result['processor to open a very long chat, s'] = host.usage().processor - before;
    const during = await watchDelays(host, () => Promise.all([...sessions.map(session => host.work(session, 'work 2')), host.work(LONG, 'compact')]));
    result['longest delay while a very long chat compacts, ms'] = during.at(-1);
    result['breaks of the live stream'] = host.breaks;
    const {memory, peak} = host.usage();
    result['memory after a very long chat, MB'] = memory;
    result['most memory, MB'] = peak;
    result['last page of a very long chat, ms'] = 1000 * await secondsOf(() => host.page(LONG));

    await host.stop();
    result['all chats again after a restart, s'] = await secondsOf(async () => {
      await host.start();
      started?.(host);
      await Promise.all([...sessions, LONG].map(session => host.open(session)));
    });
    result['most memory after a restart, MB'] = host.usage().peak;
    return result;
  } finally {
    await host.remove();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [agents, ...command] = process.argv.slice(2);
  console.log(JSON.stringify(await measureHost(command, +agents), null, 2));
}
