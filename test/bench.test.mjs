import assert from 'node:assert/strict';
import test from 'node:test';
import {compareRounds, describeBench, FEWEST_ROUNDS, readRounds} from '../bench/compare.mjs';

function makeRounds(seed, change = {}, count = 5) {
  const random = () => (seed = seed * 48271 % 2147483647) / 2147483647;
  return Array.from({length: count}, () => Object.fromEntries(Array.from({length: 15}, (_, number) => {
    const name = 'value ' + number;
    return [name, (number + 1) * (0.95 + random() * 0.1) * (change[name] ?? 1)];
  })));
}
const differing = (before, after) => compareRounds(before, after).filter(({differs}) => differs).map(({name}) => name);
const describe = (commits, rounds) => describeBench({title: 'Host', commits, cases: [{name: '20 agents', rounds, rows: readRounds(rounds)}]});

test('the same build against itself shows a difference in few of many comparisons', () => {
  const wrong = Array.from({length: 40}, (_, at) => differing(makeRounds(at * 2 + 1), makeRounds(at * 2 + 2))).filter(names => names.length);
  assert.ok(wrong.length <= 5, `${wrong.length} of 40`);
});

test('a planted slowdown shows, and only this one', () => {
  assert.deepEqual(differing(makeRounds(1), makeRounds(2, {'value 7': 1.5})), ['value 7']);
  assert.match(describe(['a', 'b'], [makeRounds(1), makeRounds(2, {'value 7': 1.5})]),
    /value 7 \| 8\.\d \| 1[12]\.\d \| \*\*\+\d+ %/);
});

test('the fewest rounds are enough for a clear difference, and many rounds do not take long', () => {
  for (const count of [FEWEST_ROUNDS, 30]) assert.deepEqual(differing(makeRounds(1, {}, count), makeRounds(2, {'value 7': 1.5}, count)), ['value 7']);
});

test('one round that the machine slowed down does not hide a slowdown', () => {
  const slowed = makeRounds(2, {'value 7': 1.5});
  slowed[4] = Object.fromEntries(Object.entries(slowed[4]).map(([name, value]) => [name, value * 1.7]));
  assert.deepEqual(differing(makeRounds(1), slowed), ['value 7']);
});

test('one commit alone gives the median and the range', () => {
  const text = describe(['a'], [[{delay: 1}, {delay: 3}, {delay: 2}]]);
  assert.match(text, /\| delay \| 2\.0 \| 1\.0 \| 3\.0 \|/);
});
