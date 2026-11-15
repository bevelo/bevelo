# Conformance suites — specification

## Why
docs/LIBRARY-PARITY.md promises that "can we swap this for a library?" has an
executable answer. That answer is a conformance suite: one function per domain that
any implementation (ours, or an adapter over date-fns / TanStack Virtual / dnd-kit /
framer-motion) must pass.

## Files (only these)
For each domain, two files:
- packages/<domain>/test/conformance.ts       the suite function
- packages/<domain>/test/conformance.test.ts  runs it against ../src/index
where <domain> is motion, dnd, virtual, date.

Do NOT edit src/, package.json, any other package, capabilities.json, or the root.

## Shape
The suite file exports one function taking the implementation, so an adapter can
call the same file:

    export function runDateConformance(api: typeof import("../src/index")): void

Inside, use describe/it/expect from "vite-plus/test". The runner imports the real
package and calls it. Keep the parameter type structural where possible (name the
members the suite uses) so an adapter over another library can satisfy it.

## What each suite pins (contract, never internals)
- date: epoch-day round trip over a sample; month-end clamping; every grid row has
  7 cells; ISO week known values; range merge/overlap semantics; ISO format/parse
  round trip; documented invalid-input behaviour.
- virtual: computeRange agrees with a brute-force prefix scan on random data;
  bounds; overscan respected; size index lookups agree with a scan; anchoring keeps
  the same item when a size above it changes.
- dnd: geometry identities; every collision strategy returns an existing candidate
  or undefined; ties are deterministic; applySort yields a permutation of the same
  ids; a pointer sequence reaches "dragging" only after the activation distance.
- motion: easing endpoints are 0 and 1; a spring has a finite settling time and
  approaches the target monotonically (before any documented overshoot); animate
  emits increasing progress and completes; presence keeps present=true while
  exiting.

## Rules
- A suite must fail when a semantic guarantee breaks, and must not assert one
  implementation's internal numbers.
- 60-150 lines each; each test's comment names the contract line it pins.
- Where behaviour is legitimately open (overshoot), assert what the package
  documents, quoted.