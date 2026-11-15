# @ui-kit/date-fns — an adapter behind the date contract

docs/LIBRARY-PARITY.md says: own the semantics, borrow the breadth, prove the seam with a
conformance suite. This package is the first proof: it implements what date-fns does better
(the token format/parse engine) by delegating to date-fns, behind the same shapes @ui-kit/date
uses, and it must pass the same conformance suite as the native package.

date-fns is NOT installed and there is no network. So:
1. Implement against a narrow port of what is needed from date-fns (format, parse, isValid) so
   the dependency is one import and tests can inject a stand-in. Do not copy date-fns code.
2. Declare date-fns as a peerDependency (>= 4) and import it lazily inside the functions that
   need it, so importing the package still works when it is not installed.
3. Tests inject a fake implementation to prove the wiring, and one test asserts the import is
   lazy (the injected loader is not called until a function runs).

## Files
- packages/date-fns/package.json, packages/date-fns/tsconfig.json, packages/date-fns/vite.config.ts
- packages/date-fns/src/index.ts
- packages/date-fns/test/format.test.ts

## API
createDateFormat(port: DateFnsPort) where DateFnsPort is { format(date: Date, pattern: string):
string; parse(text: string, pattern: string, reference: Date): Date; isValid(date: Date):
boolean }. It returns:
- format(date: CivilDate, pattern: string): string — converts the civil date to a Date at UTC
  midnight, delegates, and lets unknown tokens throw (documented).
- parse(text: string, pattern: string): CivilDate | undefined — parses against 1970-01-01 UTC,
  returns undefined when invalid.
- formatRange(range: { start: CivilDate; end: CivilDate }, pattern: string): string
- formatRelative(date: CivilDate, now: CivilDate, pattern?: string): string
Also export dateFnsAdapter(options?) which wires the real date-fns lazily via a dynamic import
and throws a clear error naming date-fns when it is not installed.

## Tests (>= 14)
Wiring through the injected port for all four functions; the civil-to-UTC Date is exact (assert
the Date passed in); invalid parse returns undefined without throwing; an unknown token
propagates the library error; the lazy loader is untouched until a function runs; a round trip
through a stand-in that echoes the pattern; range and relative formatting.

Write ONLY the files listed. Never edit other packages or root configs. A hanging test is your
bug. No console/process debug output. Report: files, tests, decisions, deviations.