Read /Users/milo/work/ui-next/COMPONENT-GUIDE.md, then the components named below as
references, then src/platform.ts and src/engines/positioning.ts.
Write ONLY the listed files. Never edit shared files (src/index.ts, package.json, tsconfig,
src/{signal,machine,render,component,platform}.ts) or another package. No new deps, no network,
no console/process debug. Verify with:
  cd /Users/milo/work/ui-next/packages/core && ../../node_modules/.bin/vp test run <files> --testTimeout=8000
  pnpm --filter @ui-kit/core typecheck   (only your files must be clean)
A hanging test is your bug. Report files, test counts, decisions and deviations.
# command, autocomplete, carousel, waterfall

References: components/{listbox,virtual-list,slider}.ts, @ui-kit/{virtual,motion}.

## Files: components/{command,autocomplete,carousel,waterfall}.ts + matching tests

## command (>= 18 tests)
A command palette: props open, defaultOpen, query, placeholder, label, groups (list of { id, label,
items: { id, label, keywords?, shortcut?, disabled?, run?: () => void }[] }), onRun (fn (id)),
onOpenChange, filter (fn). Renders a panel div[role=dialog][aria-label] (portal, centered: position
fixed with translate, no positioning engine) containing input[role=combobox][aria-controls] and
div[role=listbox] with div[role=option][aria-selected] rows grouped by role=group. Focus stays in the
input; Up/Down move the active option (aria-activedescendant), Enter runs and closes, Escape closes;
typing filters by label + keywords; empty state div[role=status]. A `openShortcut` prop (e.g. "mod+k")
is NOT implemented here — document that keyboard registration belongs to a shortcuts layer.

## autocomplete (>= 14 tests)
Props: value, defaultValue, query, options (list of string), label, disabled, loading, onValueChange,
onQueryChange, filter. A combobox specialised for suggestions: input[role=combobox] plus a listbox
panel; shows a loading state (div[role=status] "Loading") when loading is true and the empty state when
nothing matches; arrows/Enter/Escape as combobox; selection fills the input with the option.

## carousel (>= 16 tests)
Props: slideCount (number), index, defaultIndex, loop, orientation (horizontal), label, autoplayMs (0),
onIndexChange, children (list of Child). Renders div[role=region][aria-roledescription=carousel]
[aria-label] with a track div (transform translateX/translateY through @ui-kit/motion animate, reduced
motion respected), div[role=group][aria-roledescription=slide][aria-label="N of M"] children, previous/
next buttons (aria-label), a dots row of buttons[aria-current], arrows on the region, and Home/End.
Autoplay uses an injected schedule prop; it must stop on focus/hover (documented) and never run when
reducedMotion is true.

## waterfall (>= 14 tests)
Props: items (list of { id, height: number }), columns (number), gap (px), label, onVisibleChange,
children. Renders a container div[role=list][aria-label] that places items into the shortest column
(pure helper `layoutWaterfall(items, columns, gap)` exported and unit-tested), with each item
div[role=listitem][data-column][style top/left/height]. Virtualise nothing in this batch; document
that it composes with @ui-kit/virtual later. onVisibleChange reports the visible id set when the
container scrolls (through an injected scheduler).