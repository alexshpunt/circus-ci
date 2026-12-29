// Starts an agent host of its own and talks with it as a window of Circus does.
import {spawn} from 'node:child_process';
import {chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {connect as connectHttp} from 'node:http2';
import {connect} from 'node:net';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {text} from 'node:stream/consumers';
import {setTimeout as wait} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';

const here = name => fileURLToPath(new URL(name, import.meta.url));
/** An agent that starts from here must not think that it runs inside another agent. */
const FOREIGN = /^(HERDR|HC_|PI_|CLAUDE|CODEX)/;
/** The host must not load programs from the web, and it must not ask a model. */
const SETTINGS = {summaries: {enabled: false}, extensions_off: ['programs']};
const TICKS = 100, AGENT = 'pi';
/** Without the records in the own protocol of the agent, as a window asks for it. */
const JOURNAL = '/journal?native=false';

export class Host {
  #listeners = new Set();
  /** Ends each wait when the host is gone. */
  #waiting = new Set();
  #process;
  #ended;
  #http;
  #following;
  #lastSeen = 0;
  #isStopping = false;
  /** How often the host ended the live stream, because its next lines were gone. A window then has to begin again. */
  breaks = 0;

  /** command is the command line of the host without its arguments, such as ['/tmp/agent-host']. */
  constructor(command, env) {
    this.command = command;
    this.env = env;
    // Short, because the path of a socket has a limit.
    this.folder = mkdtempSync(join(tmpdir(), 'cb-'));
    for (const name of ['agents', 'bin', 'terminals', 'work']) mkdirSync(join(this.folder, name));
    writeFileSync(join(this.folder, 'agents/settings.json'), JSON.stringify(SETTINGS));
    for (const [name, file] of [['pi', 'pi.mjs'], ['core', 'core.sh']]) {
      chmodSync(here(file), 0o755);
      symlinkSync(here(file), join(this.folder, 'bin', name));
    }
  }

  /** Resolves when the host takes requests. */
  async start() {
    const [program, ...rest] = this.command, {folder} = this, socket = join(folder, 'host.sock');
    this.#isStopping = false;
    rmSync(socket, {force: true});
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !FOREIGN.test(name)));
    // The host ends when its input ends.
    this.#process = spawn(program, [...rest, 'host', socket, join(folder, 'agents'), join(folder, 'bin/core')], {
      stdio: ['pipe', 'ignore', 'inherit'],
      env: {...env, ...this.env, PATH: join(folder, 'bin') + ':' + env.PATH, BENCH_HOST: this.command.join(' '), BENCH_TERMINALS: join(folder, 'terminals')}
    });
    this.#ended = new Promise(resolve => this.#process.once('exit', resolve));
    for (let tries = 0; ; tries++) {
      try {
        this.#http = connectHttp('http://agents', {createConnection: () => connect(socket)});
        // Each request reports the failure too.
        this.#http.on('error', () => {});
        this.#lastSeen = 0;
        this.#following = this.#follow(await this.#ask('GET', JOURNAL));
        return;
      } catch (error) {
        if (tries === 1000) throw error;
        await wait(10);
      }
    }
  }

  #ask(method, path, body, headers) {
    return new Promise((resolve, reject) => {
      const request = this.#http.request({':method': method, ':path': path, 'content-type': 'application/json', ...headers});
      request.once('error', reject);
      request.once('response', async headers => headers[':status'] < 300 ? resolve(request) : reject(new Error(await text(request))));
      request.end(body && JSON.stringify(body));
    });
  }

  /** Goes on after a break with the lines that are still there, as a window does. */
  async #follow(body) {
    try {
      for (;;) {
        for await (const piece of piecesOf(body)) this.#read(piece);
        if (this.#isStopping) return;
        this.breaks++;
        body = await this.#ask('GET', JOURNAL, undefined, {'last-event-id': String(this.#lastSeen)});
      }
    } catch (error) {
      if (this.#isStopping) return;
      for (const fail of [...this.#waiting]) fail(new Error('The live stream of the host ended: ' + error.message, {cause: error}));
    }
  }

  /** Gives the whole lines of a piece to the listeners. */
  #read(lines) {
    const seen = performance.timeOrigin + performance.now();
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const event = JSON.parse(line.slice(5));
      this.#lastSeen = Math.max(this.#lastSeen, event.seq);
      for (const listen of [...this.#listeners]) listen(event, seen);
    }
  }

  /** listen gets each line of the journal and the time when it came. Returns the function that ends this. */
  on(listen) {
    this.#listeners.add(listen);
    return () => this.#listeners.delete(listen);
  }

  /** The first line from now on that passes the test. */
  next(what, test, seconds = 300) {
    return new Promise((resolve, reject) => {
      const end = () => {
        clearTimeout(timer);
        off();
        this.#waiting.delete(fail);
      };
      const fail = error => {
        end();
        reject(error);
      };
      const timer = setTimeout(() => fail(new Error(`No ${what} after ${seconds} s`)), seconds * 1000);
      const off = this.on(line => {
        if (!test(line)) return;
        end();
        resolve(line);
      });
      this.#waiting.add(fail);
    });
  }

  /** Resolves with the answer of the agent. */
  async call(method, params) {
    const id = crypto.randomUUID();
    const answer = this.next('answer to ' + method, ({direction, message}) => direction === 'from_agent' && message?.id === id && !message.method);
    const sent = this.#ask('POST', `/agents/${AGENT}/messages`, {jsonrpc: '2.0', id, method, params}).then(body => body.resume());
    const [{message: {result, error}}] = await Promise.all([answer, sent]);
    if (error) throw new Error(`${method}: ${JSON.stringify(error)}`);
    return result;
  }

  /** Opens a chat as a window does, with its whole conversation. */
  open(sessionId) {
    return this.call('session/resume', {sessionId, cwd: join(this.folder, 'work'), mcpServers: [], replayFrom: {type: 'start'}});
  }

  /** Resolves when the agent is idle again. */
  async work(sessionId, prompt) {
    const idle = this.next(sessionId + ' idle again', ({message}) => {
      const {sessionId: session, update} = message?.params ?? {};
      return session === sessionId && update?.sessionUpdate === 'state_update' && update.state === 'idle';
    });
    await Promise.all([idle, this.call('session/prompt', {sessionId, prompt: [{type: 'text', text: prompt}]})]);
  }

  /** What the last messages of a chat look like, as a window asks before it opens the chat. */
  async page(session) {
    return JSON.parse(await text(await this.#ask('POST', `/agents/${AGENT}/history`, {session})));
  }

  get pid() {
    return this.#process.pid;
  }

  /** Processor seconds, and memory in MB: now, and the most since the start. */
  usage() {
    const status = readFileSync(`/proc/${this.pid}/status`, 'utf8');
    const megabytes = name => +status.match(new RegExp(name + ':\\s+(\\d+)'))[1] / 1024;
    return {processor: processorOf(this.pid), memory: megabytes('VmRSS'), peak: megabytes('VmHWM')};
  }

  /** Processor seconds of all keepers together. */
  keepersProcessor() {
    return this.#keepers().reduce((sum, pid) => sum + processorOf(pid), 0);
  }

  #keepers() {
    return ownProcesses(line => line.includes('\0keep\0' + this.folder));
  }

  async stop() {
    this.#isStopping = true;
    this.#process.stdin.end();
    await this.#ended;
    this.#http.destroy();
    // A new start must not find the old reader, which would take the end of its stream for a break.
    await this.#following;
  }

  /** Ends everything and removes the files. */
  async remove() {
    await this.stop();
    // The agent of a keeper is in the group of the keeper.
    for (const pid of this.#keepers()) process.kill(-pid, 'SIGKILL');
    await wait(100);
    rmSync(this.folder, {recursive: true, force: true, maxRetries: 5});
  }
}

/** The whole lines of a stream, as they come: a list for each piece. */
async function* piecesOf(body) {
  let rest = '';
  try {
    for await (const piece of body.setEncoding('utf8')) {
      const lines = (rest + piece).split('\n');
      rest = lines.pop();
      yield lines;
    }
  } catch {
    // The connection ends with the host. The next request tells if it is gone.
  }
}

function processorOf(pid) {
  // The name of the program is in brackets and can have spaces.
  const fields = readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ').at(-1).split(' ');
  return (+fields[11] + +fields[12]) / TICKS;
}

function ownProcesses(test) {
  return readdirSync('/proc').filter(name => /^\d+$/.test(name)).filter(pid => {
    try {
      return test(readFileSync(`/proc/${pid}/cmdline`, 'utf8'));
    } catch {
      return false;
    }
  }).map(Number);
}
