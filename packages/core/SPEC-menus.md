Read /Users/milo/work/ui-next/COMPONENT-GUIDE.md, then the components named below as
references, then src/platform.ts and src/engines/positioning.ts.
Write ONLY the listed files. Never edit shared files (src/index.ts, package.json, tsconfig,
src/{signal,machine,render,component,platform}.ts) or another package. No new deps, no network,
no console/process debug. Verify with:
  cd /Users/milo/work/ui-next/packages/core && ../../node_modules/.bin/vp test run <files> --testTimeout=8000
  pnpm --filter @ui-kit/core typecheck   (only your files must be clean)
A hanging test is your bug. Report files, test counts, decisions and deviations.
# menu, trigger-menu, navigation-menu

References: components/{popover,menubar,toolbar}.ts, engines/positioning.ts, platform.ts.

## Files: components/{menu,trigger-menu,navigation-menu}.ts + matching tests

## menu (>= 22 tests)
Props: open, defaultOpen, anchor (fn () => Element | undefined), items (list of { id, label,
kind (item|separator|group|submenu|checkbox|radio), disabled?, shortcut?, checked?, icon?, children? }),
placement, label, onSelect (fn (id)), onOpenChange, closeOnSelect (true). Renders a panel
div[role=menu][aria-label][data-state] (portal, positioned through positionEngine) with
div[role=menuitem|menuitemcheckbox|menuitemradio][aria-checked][aria-disabled][tabindex roving],
div[role=separator], div[role=group][aria-label] and nested submenu triggers
[aria-haspopup=menu][aria-expanded]. Keyboard: Up/Down/Home/End, Right opens a submenu, Left closes it,
Enter/Space activate, Escape closes the current level (through platform bindDismissals), typeahead by
first letter. Checkbox/radio items toggle and report aria-checked; disabled items are skipped but
visible. On select: call onSelect and close when closeOnSelect. Submenus are separate panels
positioned with placement right-start, opened by hover intent (injected schedule prop) and by keys.

## trigger-menu (>= 12 tests)
A convenience wrapper: props triggerLabel, items, placement, label, onSelect, open, defaultOpen,
onOpenChange. Renders a button[aria-haspopup=menu][aria-expanded] and hosts a menu instance
(import { menu } from "./menu" and mount its instance into a host div through a ref, then update it —
same technique date-picker uses for calendar). Click/Enter/Space toggles; Escape closes and returns
focus to the trigger.

## navigation-menu (>= 12 tests)
Props: items (list of { id, label, content?: Child[] }), orientation (horizontal, default), label,
openId, onOpenChange. Renders nav > ul[role=menubar] with li > button[aria-expanded][aria-controls]
and, for the open entry, a panel div[role=region][id] (portal, positioned bottom-start) with the
content. Roving focus on the bar; Right/Left move, Down opens, Escape closes; hover opens with an
injected delay. Document that it is a menu bar with page-level panels, not a mobile drawer.