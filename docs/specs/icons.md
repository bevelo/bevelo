# @ui-kit/icons — iconography that is data, not a dependency

Every example that needs a picture currently uses a unicode glyph, and the components that take an
`icon` prop have nothing to put in it. The reference kit ships an icon surface; ours should be a
package of plain descriptions so it works in both adapters and costs nothing.

## Files
- packages/icons/package.json, tsconfig.json, vite.config.ts (copy packages/testing's shape)
- packages/icons/src/index.ts — the public surface
- packages/icons/src/paths.ts — the icon data (name -> path data, viewBox 24)
- packages/icons/test/icons.test.ts (>= 12 tests)
- packages/icons/README.md

## API
- `icons: readonly IconName[]` and `type IconName` — a curated set of at least 40 names: check,
  chevron-down/up/left/right, chevrons-left/right, close, plus, minus, search, menu, more-horizontal,
  more-vertical, arrow-left/right/up/down, arrow-up-right, star, star-filled, heart, info, warning,
  error, success, calendar, clock, trash, edit, copy, download, upload, external-link, eye,
  eye-off, lock, unlock, user, users, settings, filter, sort-asc, sort-desc, grip-vertical, play,
  pause, folder, file, refresh, spinner, sun, moon, monitor.
- `icon(name: IconName, options?: { size?: number; label?: string; strokeWidth?: number }): Child` —
  returns a `Child` (an `svg` description with `viewBox="0 0 24 24"`, `width`/`height` from size
  (default 16), `fill="none"`, `stroke="currentColor"`, `stroke-width` (default 1.75),
  `stroke-linecap="round"`, `stroke-linejoin="round"`, `aria-hidden="true"` unless `label` is
  given (then `role="img"` + `aria-label`), and the path(s) as children.
- `iconNames(): readonly IconName[]`, `hasIcon(name: string): name is IconName`.

Rules: no dependency, no JSX (this is data, so any adapter can use it), and the path data must be
valid SVG path syntax — the test parses each `d` with a small tokeniser (commands M m L l H h V v C
c S s Q q T t A a Z z, numbers) and fails on an unknown command or an odd argument count.

## Tests
Every icon has a name, a non-empty path, a valid command sequence and a sane argument count;
`icon()` produces the attributes (size, stroke width, aria-hidden vs label); `icon('nope')` is a
type error (compile-time) and `hasIcon` guards at runtime; the set has no duplicates; `iconNames()`
matches the data keys.

Write ONLY the files listed. Never edit other packages. Report: files, the icon list, tests.