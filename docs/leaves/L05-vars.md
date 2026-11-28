# L05-vars: variables

`$name` and `E as $name | Q`, and the compile error of an unbound name.

## Syntax

- A `$name` term reads the variable. It must be bound by an enclosing `as`, a `$`
  parameter, or a pattern; anything else is a compile error (`JqCompileError`), raised
  before any output. The message is never compared.
- `E as Patterns | Q` runs `Q` once for each output of `E`, with the patterns bound to
  that output, on the input the whole `as` expression saw (not on the output of `E`).
  The body is the whole query after the `|`. A later binding of the same name shadows
  an earlier one, only inside its own body.

## Patterns

`parseBinder(p)` reads the patterns after `as`: one pattern, or several joined by
`?//`. A `$name` pattern is read here, as `{kind: 'VarPattern', name}`; the `[`, `{`
and `?//` forms go through the registry's `pattern` table, so leaves L24
(destructuring) and L25 (`?//` alternatives) register them and `as`, `reduce` and
`foreach` all bind alike through `bindPatterns` (core/patterns.js). A pattern parse
function is handed its first token already consumed, as a prefix parse function is.

## AST

- `{kind: 'Var', name}` — the name, without the `$`.
- `{kind: 'Bind', source, patterns, body}` — `patterns` is the list `parseBinder`
  returned.

## Evaluation

- `Var` yields the bound value (one output). An unbound name at run time cannot happen
  for a program that compiled, and throws a plain `Error` if it ever does.
- `Bind` evaluates its source, and for each output binds the patterns and evaluates
  its body on the original input, in jq's order.

## Staged limits

Until L24 and L25 land, a program that writes an array pattern, an object pattern or
`?//` does not compile: those forms are registered as stubs, and the binder turns a
stub's not-implemented error into a compile error (`JqCompileError`). That is the
staged design, not a gap in this leaf — those forms are their leaves' hidden cases.
