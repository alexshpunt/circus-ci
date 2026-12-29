// Tells which functions take the most, from the stacks of a profiler. A stack is {frames: [outermost, …, innermost], cost}.
import {writeFileSync} from 'node:fs';

/** The output of: perf script -F ip,sym,dso. Each sample costs 1. A library of the system does not tell all its names, so the library stands for them. */
export function* readPerf(lines) {
  let frames = [];
  for (const line of lines) {
    const [, name, library] = line.match(/^\s*[\da-f]+ (.+) \((.*)\)\s*$/) ?? [];
    if (name) frames.push(name === '[unknown]' ? `a function of ${library.split('/').at(-1)}` : shortName(name));
    else if (frames.length) {
      yield {frames: frames.reverse(), cost: 1};
      frames = [];
    }
  }
  if (frames.length) yield {frames: frames.reverse(), cost: 1};
}

/** One line for each stack: outer;inner; 12, as heaptrack writes it. The type of an array has "; " in its name. */
export function* readFolded(lines) {
  for (const line of lines) {
    const [, stack, cost] = line.match(/^(.+?);? (\d+)$/) ?? [];
    if (stack && +cost) yield {frames: stack.split(/;(?! )/).map(shortName), cost: +cost};
  }
}

/** The stacks of a processor profile of Chromium. nameOf(callFrame) gives the name of a function. */
export function* readChromium({nodes}, nameOf) {
  const parents = new Map(nodes.flatMap(({id, children = []}) => children.map(child => [child, id]))), byId = new Map(nodes.map(node => [node.id, node]));
  const names = new Map(nodes.map(({id, callFrame}) => [id, nameOf(callFrame)]));
  for (const {id, hitCount, callFrame} of nodes) {
    if (!hitCount || callFrame.functionName === '(idle)') continue;
    const frames = [];
    for (let at = id; byId.get(at)?.callFrame.functionName !== '(root)' && at; at = parents.get(at)) frames.push(names.get(at));
    yield {frames: frames.reverse(), cost: hitCount};
  }
}

/** A closure counts as its function. The hash of a library and the file of a function say nothing to a reader. */
const shortName = name => name.replace(/ \([^()]+\.rs\)$/, '').replace(/::h[\da-f]{16}$/, '').replace(/(?<=\w)\[[\da-f]{12,16}\]/g, '').replace(/(::\{\{closure\}\}|::\{closure#\d+\})+/g, '');

/**
 * total: the cost of all stacks. itself: the functions by what they cost without the functions that they call.
 * program: the functions of the program by their cost with the libraries that they call. Each has {name, own, all} as shares of the total.
 */
export function rankFunctions(stacks, isOwn, limit = 40) {
  const itself = new Map(), program = new Map(), all = new Map();
  let total = 0;
  const add = (to, name, cost) => to.set(name, (to.get(name) ?? 0) + cost);
  for (const {frames, cost} of stacks) {
    total += cost;
    add(itself, frames.at(-1), cost);
    for (const name of new Set(frames)) add(all, name, cost);
    const own = frames.findLast(isOwn);
    if (own) add(program, own, cost);
  }
  const top = costs => [...costs].sort((one, other) => other[1] - one[1]).slice(0, limit).map(([name, cost]) => ({name, own: cost / total, all: all.get(name) / total}));
  return {total, itself: top(itself), program: top(program)};
}

const percent = share => (share * 100).toFixed(1) + ' %';

/** profiles: [{title, total: 'text', itself, program}] */
export function describeProfile({title, commits: [commit], profiles}, limit) {
  const lines = [`# ${title}, commit ${commit}`];
  const table = (heading, first, functions) => {
    if (!functions.length) return;
    lines.push('', heading, '', `| ${first} | With all that it calls | Function |`, '| --- | --- | --- |');
    for (const {name, own, all} of functions.slice(0, limit)) lines.push(`| ${percent(own)} | ${percent(all)} | ${name.replaceAll('|', '\\|')} |`);
  };
  for (const {title, total, itself, program} of profiles) {
    lines.push('', `## ${title}: ${total}`);
    table('Functions of the program. The libraries that a function calls count as a part of it.', 'Part', program);
    table('Single functions.', 'Itself', itself);
  }
  return lines.join('\n');
}
