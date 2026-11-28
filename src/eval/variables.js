// L05-vars: variables, `$name` and `E as $name | Q`, and the compile error of an unbound name. Its row is in
// DESIGN.md "Leaves". The `as` binder reads its patterns through parseBinder: a `$name` pattern here, the `[`,
// `{` and `?//` forms through the registry's pattern table (leaves L24 and L25 register those; until they land a
// program that writes one does not compile).

import { evaluate } from '../core/eval.js';
import { JqError, NOT_IMPLEMENTED } from '../core/errors.js';
import { bindPatterns } from '../core/patterns.js';
import { defineNode, defineSyntax, syntaxOf } from '../core/registry.js';
import { tokenKey } from '../core/syntax.js';

/** What a compile-time scope binds a `$name` to: only its presence is ever checked. */
const BOUND = true;

// Running a pattern parse function a later leaf owns: its stub throws that leaf's not-implemented JqError, and
// a program that writes the pattern does not compile yet, so that is a compile error here, not a runtime one.
// Any other error from the parse function is that function's own, and passes through untouched.
function parseRegistered(parse, p, ...args) {
  try {
    return parse(p, ...args);
  } catch (err) {
    if (err instanceof JqError && typeof err.value === 'string' && err.value.startsWith(NOT_IMPLEMENTED)) {
      p.fail('this pattern is not defined yet');
    }
    throw err;
  }
}

// One pattern from the tokens at `p`, a `$name` read here, any other form through the registry's pattern table.
// A pattern parse function is handed its first token already consumed, as a prefix parse function is.
function parsePattern(p) {
  const token = p.peek();
  if (token.type === 'binding') {
    p.next();
    return { kind: 'VarPattern', name: token.value };
  }
  const parse = syntaxOf('pattern', tokenKey(token));
  if (parse === undefined) p.fail('expected a pattern after as');
  p.next();
  return parseRegistered(parse, p, token);
}

/**
 * parseBinder(p): the patterns after `as`, a list of one pattern, or of the `?//` alternatives (DESIGN.md
 * "Patterns"). The `?//` form is read through the registry's pattern table, under its own key.
 */
export function parseBinder(p) {
  const first = parsePattern(p);
  if (!p.at('?//')) return [first];
  const alternatives = syntaxOf('pattern', '?//');
  if (alternatives === undefined) p.fail('?// patterns are not defined yet');
  return parseRegistered(alternatives, p, first);
}

// The `$name`s a pattern binds, in order, for the compile-time scope of the body that follows it: a `$name`
// itself, and, for the array and object forms later leaves register, the names inside them.
function patternVars(pattern) {
  if (pattern.kind === 'VarPattern') return [pattern.name];
  if (pattern.kind === 'ArrayPattern') return pattern.elements.flatMap(patternVars);
  if (pattern.kind === 'ObjectPattern') {
    return pattern.entries.flatMap((entry) => [
      ...(entry.bind === null ? [] : [entry.bind]),
      ...(entry.pattern === null ? [] : patternVars(entry.pattern)),
    ]);
  }
  return [];
}

// The compile-time scope of a body after these patterns: the scope found, with each name they bind added.
function patternScope(scope, patterns) {
  let out = scope;
  for (const pattern of patterns) {
    for (const name of patternVars(pattern)) out = out.withVar(name, BOUND);
  }
  return out;
}

// `E as Patterns | Q`: the patterns bind for the whole query after the `|`, and nothing before it.
function parseAs(p, left, _token) {
  const patterns = parseBinder(p);
  p.expect('|');
  const body = p.withScope(patternScope(p.scope, patterns), () => p.parseQuery());
  return { kind: 'Bind', source: left, patterns, body };
}

// A `$name` term: it must be bound by an enclosing `as`, a `$` parameter or a pattern, else the program does not
// compile (DESIGN.md "The parser", "Names are resolved while parsing").
function parseBinding(p, token) {
  if (!p.scope.hasVar(token.value)) p.fail(`$${token.value} is not defined`);
  return { kind: 'Var', name: token.value };
}

function* evaluateBind(node, input, env) {
  for (const value of evaluate(node.source, input, env)) {
    yield* bindPatterns(node.patterns, value, env, function* (bound) {
      yield* evaluate(node.body, input, bound);
    });
  }
}

function evaluateVar(node, _input, env) {
  if (!env.hasVar(node.name)) throw new Error(`spec-jq: variable $${node.name} is unbound at run time`);
  return [env.getVar(node.name)];
}

defineSyntax('prefix', 'binding', parseBinding);
defineSyntax('infix', 'as', parseAs);
defineNode('Var', evaluateVar);
defineNode('Bind', evaluateBind);
