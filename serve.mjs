// Shows the page. The times of CI come from a process of their own, so the page stays usable while they are counted.
import {execFile} from 'node:child_process';
import {once} from 'node:events';
import {existsSync, readdirSync, readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {RUNS} from './logs/store.mjs';
import {readResults} from './state.mjs';

const run = promisify(execFile);
const here = name => fileURLToPath(new URL(name, import.meta.url));
const FILES = {'/': ['page.html', 'text/html'], '/page.css': ['page.css', 'text/css'], '/page.mjs': ['page.mjs', 'text/javascript'], '/numbers.mjs': ['numbers.mjs', 'text/javascript']};
const node = (...args) => run(process.execPath, ['--no-warnings', ...args], {maxBuffer: 1e9}).then(({stdout}) => stdout);

const filesIn = folder => existsSync(folder) ? readdirSync(folder, {recursive: true}).sort().join() : '';
let counted, collecting;

/** The times of CI. They are counted again only after new runs came. */
function readCi() {
  const files = filesIn(RUNS);
  if (counted?.files !== files) {
    const ci = node(here('state.mjs')).then(JSON.parse), own = counted = {files, ci};
    // The next look tries again after a failure.
    ci.catch(() => { if (counted === own) counted = undefined; });
  }
  return counted.ci;
}

async function handle(request, response) {
  const path = request.url.split('?')[0], file = FILES[path];
  if (request.method === 'GET' && file) return response.writeHead(200, {'Content-Type': file[1] + '; charset=utf-8'}).end(readFileSync(here('view/' + file[0])));
  if (request.method === 'GET' && path === '/state') {
    const ci = await readCi();
    return response.writeHead(200, {'Content-Type': 'application/json'}).end(JSON.stringify({ci, results: readResults()}));
  }
  if (request.method === 'POST' && path === '/collect') {
    collecting ??= node(here('cli.mjs'), 'collect').finally(() => { collecting = undefined; });
    await collecting;
    return response.writeHead(204).end();
  }
  response.writeHead(404).end();
}

/** Listens on this computer only. port: 0 for any free one. Resolves with the port. */
export async function serve(port) {
  let hosts, origins;
  const server = createServer((request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    // A page of another site must not read the results or start a request to GitHub.
    if (!hosts.includes(request.headers.host) || (request.headers.origin && !origins.includes(request.headers.origin))) return response.writeHead(403).end();
    handle(request, response).catch(error => response.headersSent ? response.end() : response.writeHead(500, {'Content-Type': 'text/plain; charset=utf-8'}).end(error.stderr || error.message));
  });
  server.listen(port, '127.0.0.1');
  await once(server, 'listening');
  const own = server.address().port;
  hosts = [`localhost:${own}`, `127.0.0.1:${own}`];
  origins = hosts.map(host => 'http://' + host);
  return own;
}
