import assert from 'node:assert/strict';
import test from 'node:test';
import {describeProfile, rankFunctions, readChromium, readFolded, readPerf} from '../bench/profile.mjs';

const isOwn = name => /^<?agent_host::/.test(name);

test('perf: the cost of a library goes to the function of the program that calls it', () => {
  const samples = `
        7f01 [unknown] (/usr/lib/libc.so.6)
        55aa <alloc[c23e483dde3f7cfb]::vec::Vec<u8> as core[efd5e57aef94d71e]::clone::Clone>::clone (/tmp/host)
        55ab <agent_host[68c81ae915296b05]::pi::session::Session>::tree::{closure#0} (/tmp/host)
        55ac agent_host[68c81ae915296b05]::main (/tmp/host)

        7f01 [unknown] (/usr/lib/libc.so.6)
        55ab <agent_host[68c81ae915296b05]::pi::session::Session>::tree (/tmp/host)
        55ac agent_host[68c81ae915296b05]::main (/tmp/host)

        55ad agent_host[68c81ae915296b05]::journal::write (/tmp/host)
        55ac agent_host[68c81ae915296b05]::main (/tmp/host)
`.split('\n');
  const {total, itself, program} = rankFunctions(readPerf(samples), isOwn);
  assert.equal(total, 3);
  assert.deepEqual(program.map(({name, own}) => [name, Math.round(own * 3)]), [['<agent_host::pi::session::Session>::tree', 2], ['agent_host::journal::write', 1]]);
  assert.equal(itself[0].name, 'a function of libc.so.6');
});

test('stacks in one line keep names with a semicolon, and a function that calls itself counts once', () => {
  const {total, itself, program} = rankFunctions(readFolded(['agent_host::read (read.rs);<[u8; 4] as Clone>::clone (mod.rs);agent_host::read (read.rs); 30', 'agent_host::read (read.rs);malloc; 10', '']), isOwn);
  assert.equal(total, 40);
  assert.deepEqual(program, [{name: 'agent_host::read', own: 1, all: 1}]);
  assert.deepEqual(itself.map(({name}) => name), ['agent_host::read', 'malloc']);
});

test('Chromium: the time without work does not count', () => {
  const frame = functionName => ({functionName});
  const {itself} = rankFunctions(readChromium({nodes: [
    {id: 1, callFrame: frame('(root)'), children: [2, 3], hitCount: 0}, {id: 2, callFrame: frame('(idle)'), hitCount: 90},
    {id: 3, callFrame: frame('draw'), children: [4], hitCount: 1}, {id: 4, callFrame: frame('measure'), hitCount: 9}
  ]}, ({functionName}) => functionName), () => true);
  assert.deepEqual(itself, [{name: 'measure', own: 0.9, all: 0.9}, {name: 'draw', own: 0.1, all: 1}]);
  assert.match(describeProfile({title: 'Page', commits: ['a'], profiles: [{title: 'Processor', total: '1 s', itself, program: []}]}), /\| 90\.0 % \| 90\.0 % \| measure \|/);
});
