# The compatibility suite: reference-style code, same result

Network works; install with `pnpm add` inside your package (never --offline). Sibling agents edit other files; write only yours.

Prove that a host written the reference way gets the same result on ui-kit. Write the suite against
the contract in docs/specs/react-parity.md and the schema event names in docs/specs/schema-events.md
(both are being implemented in parallel; if an API is not there yet, code against the contract and
message the owning agent rather than inventing your own shape).

## Files
- packages/react/test/compat.test.tsx (new): the reference idioms, each asserting real DOM/behaviour
  1. `<Button label="Save" onClick={(event, details) => ...} />` - details.source is reported.
  2. `<Button render={(part, state) => <a {...part} href="/x">Save</a>} />` - renders an `<a>`, fires
     the same press, keeps ARIA.
  3. A custom component built from `usePrimitive` + `usePart` (+ `mergeProps`) that renders a
     `<button>` and reports state - behaves like the generated wrapper (same DOM contract).
  4. Controlled props: `<Switch checked={...} onCheckedChange={...} />` and the dialog/menu
     `open`/`onOpenChange` pair, including Escape.
  5. `mergeProps` precedence (className joins, style merges, handler wraps).
  6. A compound menu with parts (`<Menu><MenuTrigger/><MenuContent><MenuItem/></MenuContent></Menu>`)
     opening by keyboard and reporting selection.
  7. One cross-adapter check: the same example file rendered through the React adapter and the web
     adapter produces the same accessible tree (reuse @ui-kit/testing's a11y reader).
- examples/src/compat/ (new): the same snippets as copyable example modules (React) so the docs and
  a reader can import them

## Rules
- Do not modify packages/react or packages/core; if something is broken, message the owner
  (react-primitive owns packages/react/src, schema-events owns packages/core).
- Tests must be deterministic (injected clock where a timer is involved) and pass with
  `--testTimeout=8000`.

Verify: `pnpm --filter @ui-kit/react test` twice; report the idioms that are still awkward and what
the kit should change to make them natural.