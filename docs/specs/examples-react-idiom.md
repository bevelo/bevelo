# Examples that show the React API, and a guide that documents it

The React adapter now has typed props, DOM event aliases, compound menus and overlays, and
ButtonGroup. The examples and the docs guide still show only the data-driven API, so a reader
cannot tell any of that exists.

## Files
- examples/src/components/button.tsx — add a variant using `onClick` (keep the others)
- examples/src/components/menu.tsx — switch the variants to the compound API (MenuTrigger,
  MenuContent, MenuGroup, MenuGroupLabel, MenuItem, MenuSeparator, MenuSub, MenuSubTrigger,
  MenuSubContent), including a group + shortcut variant, a checkbox/radio variant and a submenu
  variant; keep at most one data-driven (`MenuData`) variant
- examples/src/components/popover.tsx — add a compound variant (Popover/PopoverTrigger/PopoverContent)
- examples/src/components/dialog.tsx — add a compound variant with DialogTitle, DialogDescription,
  DialogActions and DialogClose
- examples/src/components/tooltip.tsx — add a compound variant (Tooltip/TooltipTrigger/TooltipContent)
- examples/src/components/button-group.tsx — new (4 variants: horizontal, vertical, spaced, a
  formatting-bar style with icons)
- apps/docs/src/guides.tsx — add a sixth guide, "Using it from React"

## The guide (~50 lines, short code blocks)
It covers: the barrel import and the per-component subpath (`@ui-kit/react/button`) plus the
`ButtonProps` type; the event aliases (`onClick` runs `onPress`, `onChange` runs the value
callback, both names type-check, the React name wins when both are given); JSX children and the one
thing that cannot be converted (an arbitrary function component inside a kit component, and why:
the component owns its DOM); compound Menu/Popover/Dialog/Tooltip and the equivalents the
data-driven wrappers keep (`MenuData`, `DialogData`, `PopoverData`, `TooltipData`); ButtonGroup vs
ToggleGroup; controlled vs uncontrolled in one paragraph.

## Rules
- examples/EXAMPLES-GUIDE.md still applies: one ComponentDoc per file, 3-5 variants, callbacks wired
  to visible state, only `row`/`stack`/`muted` classes.
- Do not edit core, the adapter, or the apps' source; `apps/docs/src/guides.tsx` is the only app file.
- Afterwards run, in this order: `node examples/scripts/registry.mjs`, `pnpm --filter
  @ui-kit/examples prerender`, `node apps/docs/scripts/check-llms.mjs`.

Verify: cd /Users/milo/work/ui-next && pnpm --filter @ui-kit/examples typecheck && pnpm --filter
@ui-kit/docs typecheck && pnpm prerender && pnpm check:llms && pnpm build

Report: files, variants added, what the guide covers, anything you could not show honestly.