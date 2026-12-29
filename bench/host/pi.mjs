#!/usr/bin/env node
// Stands for Pi in its RPC mode, without a model. A session whose name starts with "long" has a history of the size of a real long chat.
// The prompt "work 5" gives five rounds of streamed text and a command with output, and "compact" a compaction.
// Each part of the text begins with the time when it was printed, such as @1767020000000.25@.
import {createInterface} from 'node:readline';
import {setTimeout as wait} from 'node:timers/promises';

/** A chat that goes on for weeks gets this long. bytes: the mean of an entry. */
const LONG = {entries: 30_000, bytes: 6_000};
const PART_EVERY = 50, PARTS = 40, OUTPUTS = 10, OUTPUT_BYTES = 16_000;

/** One of four entries has the output of a command. It is so long that the mean is right, because the other three have about 1,200 characters together. */
const OLD_OUTPUT = 'x'.repeat(LONG.bytes * 4 - 1200);

const flag = name => process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined;
const sessionId = flag('--session-id') ?? flag('--session');
const print = record => process.stdout.write(JSON.stringify(record) + '\n');
const now = () => (performance.timeOrigin + performance.now()).toFixed(2);

const model = {provider: 'fake', id: 'small', name: 'Small'};
const usage = {input: 5, output: 3, cacheRead: 2, cacheWrite: 0, reasoning: 1, totalTokens: 10};
const answers = {
  get_state: {sessionId, model, thinkingLevel: 'low', steeringMode: 'all', followUpMode: 'all', autoCompactionEnabled: true},
  get_available_models: {models: [model]},
  get_available_thinking_levels: {levels: ['off', 'low']},
  get_commands: {commands: []},
  get_session_stats: {tokens: {input: 5, output: 3, cacheRead: 2, cacheWrite: 0, total: 10}, cost: 0.1, contextUsage: {tokens: 10, contextWindow: 100}}
};

const entries = [];
let clock = 1;
function keep(entry) {
  entries.push({id: 'e' + entries.length, parentId: entries.at(-1)?.id ?? null, timestamp: new Date().toISOString(), ...entry});
}
function show(message) {
  print({type: 'message_start', message});
  keep({type: 'message', message});
}
const words = text => [{type: 'text', text}];
const assistant = (content, stopReason) => ({role: 'assistant', content, timestamp: clock++, provider: 'fake', model: 'small', usage, stopReason});

if (sessionId.startsWith('long')) {
  for (let at = 0; at < LONG.entries / 4; at++) {
    const call = {type: 'toolCall', id: 'old' + at, name: 'bash', arguments: {command: 'ls'}};
    keep({type: 'message', message: {role: 'user', content: words('Do step ' + at), timestamp: clock++}});
    keep({type: 'message', message: assistant([call], 'toolUse')});
    keep({type: 'message', message: {role: 'toolResult', toolCallId: call.id, toolName: 'bash', content: words(OLD_OUTPUT), isError: false, timestamp: clock++}});
    keep({type: 'message', message: assistant(words('Step ' + at + ' is done'), 'stop')});
  }
}

async function work(rounds) {
  print({type: 'agent_start'});
  show({role: 'user', content: words('work ' + rounds), timestamp: clock++});
  for (let round = 0; round < rounds; round++) {
    const call = {type: 'toolCall', id: 'call' + clock, name: 'bash', arguments: {command: 'make'}};
    const message = assistant([{type: 'text', text: ''}, call], 'toolUse');
    show(message);
    for (let part = 0; part < PARTS; part++) {
      await wait(PART_EVERY);
      const delta = `@${now()}@ some words of an answer that streams\n`;
      message.content[0].text += delta;
      print({type: 'message_update', assistantMessageEvent: {type: 'text_delta', contentIndex: 0, delta}});
    }
    print({type: 'message_end', message});
    const {id: toolCallId, name: toolName, arguments: args} = call;
    print({type: 'tool_execution_start', toolCallId, toolName, args});
    for (let part = 1; part <= OUTPUTS; part++) {
      await wait(PART_EVERY);
      print({type: 'tool_execution_update', toolCallId, toolName, args, partialResult: {content: words(('line ' + part + '\n').repeat(OUTPUT_BYTES / 8))}});
    }
    const result = {role: 'toolResult', toolCallId, toolName, content: words('line\n'.repeat(OUTPUT_BYTES / 5)), isError: false, timestamp: clock++};
    print({type: 'tool_execution_end', toolCallId, toolName, result, isError: false, durationMs: 500});
    show(result);
    print({type: 'message_end', message: result});
  }
  const message = assistant(words('Done'), 'stop');
  show(message);
  print({type: 'message_end', message});
  print({type: 'agent_settled', aborted: false});
}

function compact() {
  print({type: 'agent_start'});
  show({role: 'user', content: words('compact'), timestamp: clock++});
  print({type: 'compaction_start', reason: 'threshold'});
  print({type: 'compaction_end', reason: 'threshold', result: {summary: 'Went'}, aborted: false, willRetry: false});
  keep({type: 'compaction', summary: 'Went'});
  print({type: 'agent_settled', aborted: false});
}

createInterface({input: process.stdin}).on('line', line => {
  const {id, type, since, message} = JSON.parse(line);
  const respond = data => print({type: 'response', id, command: type, success: true, data});
  if (type === 'get_entries') return respond({entries: entries.slice(entries.findIndex(entry => entry.id === since) + 1), leafId: entries.at(-1)?.id ?? null});
  if (type !== 'prompt') return respond(answers[type]);
  respond({disposition: 'started'});
  if (message.startsWith('work ')) work(+message.slice(5));
  else compact();
});
