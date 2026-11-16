# Ids must be stable between the server and the client

Read /Users/milo/work/ui-sdk-repo freely. Network works. Sibling agents edit other files; write only yours. Dev servers: docs 5321, playground 5320, vite 5323.

Component pages log a React hydration mismatch (`#418`) because a generated id differs across the two
renders: the kit's ids come from a module-level counter allocated in mount order, so an example that
renders a ScrollArea before a Select on the server and in a different order on the client (or renders a
portal later) gets `ui-kit-scroll-area-2` vs `-3`. That breaks hydration and any CSS/test that pins an
id.

## Files (yours)
- packages/core/src/ids.ts (the contract) and packages/core/src/components/*.ts where ids are taken
- packages/core/test/ids.test.ts (extend; it already pins the host-id-wins rule)
- packages/react/src/describe.tsx or component.tsx ONLY if a server-side id seed must be threaded

## What to do
- A description must be a pure function of its inputs: the same props produce the same id, whatever
  else rendered first. Use a host id when given; otherwise derive the id from something stable (the
  component kind plus a per-document counter that is allocated **during the same traversal** on both
  sides, or an explicit `idPrefix`). If the counter must exist, make it reset per `${'`'}describe` call
  rather than per module, so ordering inside one description is deterministic and ordering across
  descriptions does not matter.
- Portals (a dialog panel rendered later) must not consume a different sequence than the inline render.
- Keep `useId`-style uniqueness within a document; the tests must be able to assert exact ids.

## Acceptance
- A test that describes the same component tree twice in different orders and asserts identical ids.
- A test rendering server-side (`markup`) then client-side and asserting no duplicate/differing ids.
- The docs site's component page no longer logs `#418`: verify with Playwright, collecting
  `console` messages (error level) on `/docs/components/select` before/after.
- `pnpm --filter @ui-kit/core test` and `@ui-kit/react test` twice, typecheck, coverage gate.