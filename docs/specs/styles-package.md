# @ui-kit/styles — tokens and a base layer

The components put their state in attributes and their look is a stylesheet's job. Right now that
stylesheet lives in examples/src/styles.css and every host would rewrite it. The reference kit
ships tokens.css and base.css; this is the same thing, as a package a host installs.

## Files
- packages/styles/package.json (exports "./tokens.css", "./base.css", "./index.css"), no build step
- packages/styles/src/tokens.css
- packages/styles/src/base.css
- packages/styles/src/index.css (@import the two)
- packages/styles/README.md (what each file does and how to theme it)

Do not edit the apps or examples in this batch: the lead adopts the package there (the two files
are consumed by a later edit, and their content should stay valid for the app's existing CSS).

## tokens.css
` :root ` defines the design tokens as CSS custom properties, in three groups: colour (surface,
surface-raised, border, border-strong, text, text-muted, accent, accent-text, danger, success,
warning — each with a light value and a dark value), geometry (space-1..space-8, radius-sm/md/lg/full,
border-width, shadow-1/2, z-layer/dropdown/overlay), and type (font-sans/mono, size-xs..2xl,
line-tight/base/loose, weight-normal/medium/semibold). Dark mode: `prefers-color-scheme: dark` and
`[data-theme="dark"]` both switch the colour group, `[data-theme="light"]` forces light; colour
values use `light-dark()` where the browser supports it? No — plain custom properties per theme are
the portable choice; document it.

## base.css
The look of every component the kit ships, written against its attributes (role, aria-*, data-*),
grouped by component in the same order as packages/core/src/components, with a comment per group
saying which attribute drives which rule. Cover at minimum: button, input, textarea, checkbox,
radio, switch, field/label, tabs, accordion/collapsible, toggle-group, toolbar/menubar, menu,
listbox/select/combobox/command, dialog/alert-dialog/drawer/popover/tooltip/hover-card/toast,
table/tree-grid, tree, slider, progress/meter, avatar, separator, pagination, segmented-control,
rating, timeline, calendar/date-input/date-picker/time-input, number-input/otp-input/password-input/
file-input/token-input/color-picker/image-cropper, carousel, virtual-list, scroll-area, resizable,
waterfall, sortable, navigation-menu, trigger-menu.

## Rules
- Tokens only: no hard-coded colours or sizes in base.css.
- `:focus-visible` outlines, `[aria-invalid="true"]`, `[aria-disabled="true"]`, `[data-state]` states
  all styled; reduced motion honoured with a media query.
- The file must parse: run `npx lightningcss --minify --bundle packages/styles/src/index.css -o /tmp/out.css`
  (lightningcss is already in node_modules) and report the exit code; no unknown properties.

Write ONLY the files listed. Never edit another package's files, root configs, core src/index.ts,
or capabilities.json. No new dependencies. A hanging test is your bug. No console/process output.
Report: files, tests, decisions, deviations, and the exact export names the lead must add to the barrel.