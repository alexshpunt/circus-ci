// Draws the state of the server: the times of CI, and the results of the benchmarks and profiles.
const $ = id => document.getElementById(id), main = document.querySelector('main');
document.documentElement.dataset.theme = new URLSearchParams(location.search).get('theme') ?? '';
/** The address keeps what the user looks at, so it is the same after a reload. */
const chosen = {view: 'ci', workflow: '', kind: 'test', ...Object.fromEntries(new URLSearchParams(location.hash.slice(1)))};
let state;

/** make('td.name', 'text', node …). */
function make(what, ...content) {
  const [tag, ...classes] = what.split('.'), node = document.createElement(tag);
  node.className = classes.join(' ');
  node.append(...content);
  return node;
}
const digits = value => value.toFixed(value >= 100 ? 0 : value >= 1 ? 1 : 2);
const seconds = value => value >= 120 ? `${Math.floor(value / 60)} min ${Math.round(value % 60)} s` : digits(value) + ' s';
const percent = share => (share * 100).toFixed(1) + ' %';
const dateOf = text => new Date(text).toLocaleString([], {month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'});
const change = (before, after) => before ? `${after < before ? '−' : '+'}${Math.abs((after / before - 1) * 100).toFixed(0)} %` : 'new';

/** columns: [[title, class]]. A class "number" stands at the right, and "wide" is hidden in a narrow window. */
function drawTable(columns, rows) {
  const line = (tag, cells) => make('tr', ...cells.map((cell, at) => make([tag, columns[at][1]].filter(Boolean).join('.'), cell)));
  return make('table', make('thead', line('th', columns.map(([title]) => title))), make('tbody', ...rows.map(cells => line('td', cells))));
}

/** Each run as a point of a line, with a dot where the change begins. */
function drawChart(times, since) {
  const SVG = 'http://www.w3.org/2000/svg', width = 120, height = 24, edge = 3;
  // A few runs that failed late must not press all others to the ground.
  const sorted = times.map(([, value]) => value).sort((one, other) => one - other), top = sorted[Math.floor((sorted.length - 1) * 0.97)];
  const placeOf = ([, value], at) => [edge + at / (times.length - 1) * (width - 2 * edge), height - edge - Math.min(1, value / top) * (height - 2 * edge)].map(place => place.toFixed(1));
  const svg = document.createElementNS(SVG, 'svg'), line = document.createElementNS(SVG, 'polyline'), dot = document.createElementNS(SVG, 'circle');
  svg.setAttribute('class', 'chart');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('aria-hidden', 'true');
  line.setAttribute('points', times.map(placeOf).join(' '));
  const at = times.findIndex(([created]) => created === since), [x, y] = placeOf(times[at], at);
  for (const [name, value] of Object.entries({cx: x, cy: y, r: 2.5})) dot.setAttribute(name, value);
  svg.append(line, dot);
  return svg;
}

function drawSection(title, ...content) {
  return make('section', typeof title === 'string' ? make('h2', title) : title, ...content);
}

function drawChanges(title, changes, empty) {
  if (!changes.length) return drawSection(title, make('p.note', empty));
  changes.sort((one, other) => Math.abs(other.after - other.before) - Math.abs(one.after - one.before));
  return drawSection(`${title}: ${changes.length}`, drawTable([['Name', 'name'], ['Before', 'number'], ['After', 'number'], ['Each run', 'wide'], ['Commits', 'number']], changes.map(({name, kind, before, after, since, commits, link, times}) => {
    const compare = make('a', commits.join('…'));
    Object.assign(compare, {href: link, target: '_blank', title: 'The change began between these commits. Open them on GitHub'});
    const label = make('span', name, make('small', `${kind}, since ${dateOf(since)}`));
    return [label, seconds(before), make('span.' + (after > before ? 'slower' : 'faster'), seconds(after)), drawChart(times, since), compare];
  })));
}

function drawSlow({slow}) {
  const kinds = Object.entries({test: 'Tests', step: 'Steps', job: 'Jobs'}).filter(([kind]) => slow[kind].length);
  const kind = slow[chosen.kind]?.length ? chosen.kind : kinds[0][0], most = slow[kind][0].usual;
  const switches = make('nav', ...kinds.map(([id, title]) => {
    const button = make('button', title);
    button.type = 'button';
    button.ariaPressed = id === kind;
    button.onclick = () => choose({kind: id}, `[data-kind=${id}]`);
    button.dataset.kind = id;
    return button;
  }));
  return drawSection(make('div.heading', make('h2', 'Slowest now'), switches), drawTable([['Name', 'name'], ['Usual', 'number'], ['From', 'number.wide'], ['To', 'number.wide']], slow[kind].map(({name, usual, low, high}) => {
    const bar = make('span.bar');
    bar.style.width = usual / most * 100 + '%';
    return [make('span', name, bar), seconds(usual), seconds(low), seconds(high)];
  })));
}

function drawCi() {
  if (!state.ci.length) return [make('p.note', 'There are no runs here yet. Press “Read new runs”.')];
  const own = findWorkflow(), slower = own.changes.filter(({before, after}) => after > before), faster = own.changes.filter(({before, after}) => after < before);
  return [
    make('p.note', `A run takes ${seconds(own.seconds)}. ${own.runs} runs of the shared branch are here.`),
    drawChanges('Became slower', slower, 'Nothing became slower than chance can explain.'), drawSlow(own),
    ...(faster.length ? [drawChanges('Became faster', faster)] : [])
  ];
}
const findWorkflow = () => state.ci.find(({repository, workflow}) => `${repository} ${workflow}` === chosen.workflow) ?? state.ci[0];

function drawCase({name, rounds, rows}) {
  const isCompared = 'after' in rows[0], columns = [['Value', 'name'], [isCompared ? 'Before' : 'Median', 'number'], ...(isCompared ? [['After', 'number'], ['Difference', 'number']] : [])];
  return drawSection(`${name}, ${rounds} ${rounds === 1 ? 'round' : 'rounds'}`, drawTable(columns, rows.map(({name, before, after, differs}) => [name, digits(before), ...(isCompared ? [digits(after),
    differs ? make('span.' + (after > before ? 'slower' : 'faster'), change(before, after)) : make('span.same', 'none')] : [])])));
}

function drawProfile({title, total, program, itself}) {
  const draw = (title, first, functions) => drawSection(title, drawTable([['Function', 'name'], [first, 'number'], ['With its calls', 'number.wide']],
    functions.slice(0, 15).map(({name, own, all}) => [name, percent(own), percent(all)])));
  return [...(program.length ? [draw(`${title}, ${total}: functions of the program with their libraries`, 'Part', program)] : []), draw(`${title}, ${total}: single functions`, 'Itself', itself)];
}

function drawProgram() {
  if (!state.results.length) return [make('p.note', 'There are no measurements yet. Ask an agent to measure the agent host or the page of a commit, or to compare two commits.')];
  return [make('section', ...state.results.map(({file, title, created, commits, cases, profiles}, at) => {
    const what = `${title}: ` + (profiles ? `slow functions of ${commits[0]}` : commits.join(' → '));
    const summary = make('summary', what + ' ', make('span', dateOf(created))), details = make('details', summary);
    details.open = chosen.open ? chosen.open === file : !at;
    details.append(make('div.result', ...(cases?.map(drawCase) ?? profiles.flatMap(drawProfile))));
    // Only what the user opens stays open. Otherwise a new result comes first and is open.
    summary.onclick = () => remember({open: details.open ? '' : file});
    return details;
  }))];
}

function remember(next) {
  Object.assign(chosen, next);
  history.replaceState(null, '', '#' + new URLSearchParams(chosen));
}
/** focus: the control that the user pressed, because the page is drawn again. */
function choose(next, focus) {
  remember(next);
  draw();
  if (focus) document.querySelector(focus)?.focus();
}

function draw() {
  for (const button of document.querySelectorAll('[data-view]')) button.ariaPressed = button.dataset.view === chosen.view;
  const isCi = chosen.view === 'ci';
  $('workflow').hidden = !isCi || !state?.ci.length;
  $('age').hidden = $('collect').hidden = !isCi;
  if (!state) return;
  if (state.ci.length) {
    const own = findWorkflow();
    $('workflow').replaceChildren(...state.ci.map(({repository, workflow}) => new Option(`${repository === 'app' ? 'App' : 'Core'}: ${workflow}`, `${repository} ${workflow}`, false, false)));
    $('workflow').value = `${own.repository} ${own.workflow}`;
    $('age').textContent = 'Newest run: ' + dateOf(own.newest);
  }
  main.replaceChildren(...(isCi ? drawCi() : drawProgram()));
}

async function ask(path, options) {
  const answer = await fetch(path, options);
  if (!answer.ok) throw new Error(await answer.text());
  return answer;
}
async function load() {
  state = await (await ask('state')).json();
  draw();
}
/** Shows a failure at the top. The numbers that are here stay. */
async function attempt(work, problem) {
  $('failure').hidden = true;
  try {
    await work();
  } catch (error) {
    $('failure').textContent = `${problem} ${error.message}`;
    $('failure').hidden = false;
  }
}

for (const button of document.querySelectorAll('[data-view]')) button.onclick = () => choose({view: button.dataset.view});
$('workflow').onchange = ({target}) => choose({workflow: target.value});
$('collect').onclick = async ({target}) => {
  target.disabled = true;
  target.textContent = 'Reading…';
  await attempt(async () => {
    await ask('collect', {method: 'POST'});
    await load();
  }, 'The new runs did not come.');
  target.disabled = false;
  target.textContent = 'Read new runs';
};
// A benchmark can end while the tab is open.
document.addEventListener('visibilitychange', () => { if (!document.hidden && state) attempt(load, 'The numbers did not come.'); });
draw();
attempt(load, 'The numbers did not come.');
