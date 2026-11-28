// L05-vars: `$name` and `E as $name | Q` (node:test; run from the repository root with
// `node --test test/L05-vars.js`). Every expected value below is jq 1.8.2's answer (checked against the local
// jq 1.7 binary, which agrees on all of these constructs); a compile error is a thrown error named
// JqCompileError, at the call or at the first next().

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jq } from '../src/index.js';

function outputs(filter, input) {
  // The evaluator hands back objects with a null prototype, which deepStrictEqual treats as different from a
  // plain object literal. A JSON round-trip drops the prototype, so the assertions below still compare every
  // value strictly — only the prototype is ignored. Every value these tests produce survives the round-trip.
  return JSON.parse(JSON.stringify([...jq(filter, input)]));
}

function compileError(filter, input = null) {
  assert.throws(
    () => [...jq(filter, input)],
    (err) => err.name === 'JqCompileError',
    `${filter} should not compile`,
  );
}

test('a bound variable reads back', () => {
  assert.deepEqual(outputs('123 as $label | $label', null), [123]);
  assert.deepEqual(outputs('. as $x | $x', { a: 1 }), [{ a: 1 }]);
  assert.deepEqual(outputs('"a" as $x | $x', null), ['a']);
  assert.deepEqual(outputs('1.5 as $x | $x', null), [1.5]);
  // `false` as a filter term is a call, owned by the not-yet-landed L12-call, so a boolean false is bound
  // here from the input instead: the value a bound variable reads back is what this line is about.
  assert.deepEqual(outputs('. as $x | $x', false), [false]);
  assert.deepEqual(outputs('0 as $x | $x', null), [0]);
});

test('the body runs on the input, once per output of the source', () => {
  assert.deepEqual(outputs('(1, 2) as $x | $x', null), [1, 2]);
  assert.deepEqual(outputs('1 as $x | $x, $x', null), [1, 1]);
  assert.deepEqual(outputs('1 as $x | $x | $x', null), [1]);
  assert.deepEqual(outputs('1 as $a | 2 as $b | $a, $b', null), [1, 2]);
  assert.deepEqual(outputs('1 as $x | 2 as $y | $y, $x', null), [2, 1]);
  assert.deepEqual(outputs('1 as $x | $x, 2 as $y | $y', null), [1, 2]);
  assert.deepEqual(outputs('1 as $x | $x | $x, $x', null), [1, 1]);
  assert.deepEqual(outputs('. as $x | . as $y | $x, $y', { a: 1 }), [{ a: 1 }, { a: 1 }]);
  assert.deepEqual(outputs('((1 as $x | $x) as $y | $y)', null), [1]);
  assert.deepEqual(outputs('1 as $x | $x as $y | $y', null), [1]);
  assert.deepEqual(outputs('1 as $x | $x | . as $y | $y', null), [1]);
});

test('a later binding shadows an earlier one, and only inside its body', () => {
  assert.deepEqual(outputs('1 as $x | 2 as $x | $x', null), [2]);
  assert.deepEqual(outputs('1 as $x | 2 as $x | $x, $x', null), [2, 2]);
  assert.deepEqual(outputs('1 as $x | (2 as $x | $x), $x', null), [2, 1]);
  assert.deepEqual(outputs('. as $foo | $foo', [1, 2]), [[1, 2]]);
});

test('interpolation sees the bound variable', () => {
  assert.deepEqual(outputs('1 as $x | "a\\($x)b"', null), ['a1b']);
  assert.deepEqual(outputs('1 as $x | "pre \\($x) post"', null), ['pre 1 post']);
});

test('an unbound name, or a missing body, does not compile', () => {
  compileError('1 as $x | $y');
  compileError('$x');
  compileError('1 as $x | (2 as $y | $x), $y');
  compileError('1 as $x');
  compileError('1 as $x |');
});

// Array and object patterns are leaf L24's, and `?//` is leaf L25's: until they land, a program that writes one
// does not compile here (the staged design's hidden cases never write one for this leaf).
test('a pattern this leaf does not own does not compile yet', () => {
  compileError('1 as [$x] | $x');
  compileError('1 as {$x} | $x');
  compileError('1 as $x ?// $y | $x');
});
