# React parity: the reference's surface and ours

A host written against the reference kit's React surface should be able to move to
`@ui-kit/react` by changing import paths, not by relearning components. This page
is the honest ledger: which helper subpaths exist, what each one really is, what is
renamed, and what genuinely is not here yet.

Two caveats, stated up front, because a parity table without them would be
marketing:

- The parity spec names the reference's subpaths, and that list is the only fact
  about the reference in this repository - there is no copy of the reference
  package in the workspace. The "reference" column below is therefore the import
  path, never a claimed signature.
- "Ours" is a real module in this package. Every one of them is a re-export of a
  package that already owns the behaviour; none contains a second implementation.
  That is what makes the parity claim checkable: `packages/react/test/subpaths.test.ts`
  imports each one by package name, and `scripts/check-public-exports.mjs` proves
  every name a subpath exports is also reachable from the root barrel.

## The helper subpaths

| Reference subpath | Ours | Status | What a host gets |
| --- | --- | --- | --- |
| `async-options` | `@ui-kit/react/async-options` | **partial** | The option model an async list feeds: `indexOptions`, `enabledValues`, `firstEnabled`, `lastEnabled`, `moveEnabled`, `resolveActive`, and the `ListboxOption`/`IndexedOption`/`ValueChange` types. There is **no async loader and no loading hook**: fetching, cancellation and caching are host policy. `Autocomplete`'s `loading` prop is how a pending fetch is shown. |
| `color` | `@ui-kit/react/color` | 1:1 | `hexToRgb`, `rgbToHex`, `rgbToHsv`, `hsvToRgb`, `parseColor`, `formatColor`, `relativeLuminance`, `contrastRatio`, `mix`, `COLOR_FORMATS`. |
| `date` | `@ui-kit/react/date` | 1:1 | `formatDate`, `formatISODate`, `formatISODateTime`, `formatRange`, `formatRelative`, `parseDate`, plus the locale field order a date input needs: `dateOrder`, `formatDateInput`, `parseDateInput`. |
| `gesture` | `@ui-kit/react/gesture` | 1:1 | `createGestureRecognizer` and `recognize`: tap, long-press, swipe, drag and pinch from events whose timestamps the caller supplies. No clock is read. |
| `image` | `@ui-kit/react/image` | 1:1 | `aspectRatio`, `fitContain`, `scaleBy`, `clampZoom`, `maxOffset`, `clampOffset`, `computeCrop`, `dataUrlBytes`. The pure half of `ImageCropper`. |
| `number` | `@ui-kit/react/number` | 1:1 | `parseNumber`, `formatNumber`, `clampNumber`, `roundNumber`, `stepNumber`, `decimalsOf`, `percentOf`. |
| `overlays` | `@ui-kit/react/overlays` | **renamed parts** | The positioning engine (`computePosition`, `positionElement`, `PLACEMENTS`, `DEFAULT_OFFSET`, `DEFAULT_PADDING`) and the same overlay components the barrel ships: `Popover`/`PopoverTrigger`/`PopoverContent`, `Tooltip`/`TooltipTrigger`/`TooltipContent`, `HoverCard`. The parts are flat named exports, not a namespace object. |
| `preferences` | `@ui-kit/react/preferences` | **partial** | `createPreferences` (get/set/subscribe/clear over a `Storage`, schema-validated, in-memory fallback when a write fails) and `memoryStorage`. There is **no `usePreference` hook**: the store is the source of truth and a hook would be a second one. The recipe below wires it to React. |
| `shortcuts` | `@ui-kit/react/shortcuts` | 1:1 | `createShortcuts` (one document listener, scopes, layer awareness, `handle`, `keyshortcutsFor`), `formatShortcut`, `matchesShortcut`. |
| `text-match` | `@ui-kit/react/text-match` | 1:1 | The filters the four searching surfaces share: `defaultAutocompleteFilter`, `defaultOptionFilter`, `defaultCommandFilter`, `filterOptions`, `filterCommandGroups`, `filterSuggestions`, and the `AutocompleteFilter`/`CommandFilter`/`CommandMatch` types. |
| `agent` | `@ui-kit/react/agent` | 1:1 | `snapshot`, `query`, `act`, `agentTools`, `registerAgentComponent`, `unregisterAgentComponent`, `resetAgentRefs`: describe what is on screen and do the one thing a user would do next. |
| `observe` | `@ui-kit/react/observe` | **partial** | `observeRects` and `measureRects`: fresh element rects when something resizes or the page scrolls, with `ResizeObserver` read from the global at call time and skipped where absent (jsdom, SSR). It is a measurement observer, not a generic "observe any signal". |
| `history` | — | **missing** | Nothing in the kit records undo/redo history, so there is no honest module to publish. The subpath is omitted rather than stubbed. |
| `primitive` | `@ui-kit/react/primitive` | **ported separately** | The hook-based primitive layer - instance lifetime, parts, render replacement, prop and ref merging - is its own contract with its own names; see `docs/specs/react-parity.md`. It is not a re-export of anything that existed before, and its names are ours rather than the reference's where ours read better. |

## The component surface

The generated wrappers are one file per component (see `packages/react/src/index.ts`).
A host importing a component keeps its import path shape, and meets four naming
decisions:

| What a host writes | Ours |
| --- | --- |
| `import { Button } from "@ui-kit/react"` | same, the root barrel |
| `import { Button } from "@ui-kit/react/button"` | same, one component and its props type |
| a namespaced overlay (`Popover.Root`, `Popover.Trigger`, `Popover.Content`) | flat named parts: `Popover`, `PopoverTrigger`, `PopoverContent` (and the same for `Tooltip`, `Dialog`, `Menu`) |
| a data-driven wrapper | kept, but renamed out of the compound name's way: `MenuData`, `DialogData`, `PopoverData`, `TooltipData` |

Two more renames exist so a host's JSX reads the way React expects: `CheckboxGroup`
for the core's `checkboxGroup`, and `RadioGroup` as an alias of `Radio`. Core calls
its switch component `switchControl` because `switch` is a reserved word; the React
wrapper is `Switch`.

## Migration recipe: import → component → props → render

**1. Import.** The barrel when a host uses many components; the subpath when it
wants one wrapper and its props type, and nothing else.

```tsx
import { Button } from "@ui-kit/react";
import type { ButtonProps } from "@ui-kit/react";

// the same component, and only what the button needs
import { Button } from "@ui-kit/react/button";
import type { ButtonProps } from "@ui-kit/react/button";
```

**2. Component.** Replace the reference wrapper with the generated one of the same
name. Overlay families become flat parts:

```tsx
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogClose,
} from "@ui-kit/react";

<Dialog open={open} onOpenChange={(next, reason) => setOpen(next)}>
  <DialogTrigger>Delete project</DialogTrigger>
  <DialogContent>
    <DialogTitle>Delete this project?</DialogTitle>
    <DialogDescription>Everyone loses access immediately.</DialogDescription>
    <DialogClose>Cancel</DialogClose>
  </DialogContent>
</Dialog>;
```

**3. Props.** The schema's props are the props; a React host may use the DOM event
name instead of the kit's name, and both are typed as the same handler. The handler
receives what the schema passes - a button press gets `(event, details)`, so
`details.source` is `"mouse" | "keyboard" | "programmatic"`. Controlled props are
the `open`/`checked`/`value` pair: a present value is the truth, an absent one
leaves the state to the component.

```tsx
<Button
  label="Save"
  onClick={(event, details) => {
    if (details.source === "keyboard") track("save-via-keyboard");
    save();
  }}
/>
```

Content is JSX where the schema takes content, and the adapter decides how it
lands: a component with a content slot gets the React children portalled into it
(so `<Button><Icon name="check" /></Button>` renders a real React-owned icon), a
description-list component gets them converted into the description tree.

**4. Render.** The component owns its DOM. State reaches CSS through `data-*` and
`aria-*` attributes and the `@ui-kit/styles` tokens, which is also why the same
component renders the same in the web adapter. A wrapper that opts into `channels`
also accepts `className`, `style` and `data-*` from the host and writes them onto
that same element.

**5. Container, or the element itself.** By default a wrapper renders
`<div><button>…</button></div>`: React owns the container, the component patches
the element inside it. A wrapper declared with `element: "direct"` renders the
component's own root instead, so there is one node. The option exists because a
container is not free in three places:

- **Inline content.** `<p>` cannot contain a `div`, so a kit component inside a
  paragraph is invalid HTML and fails hydration. `Kbd` is the first component to
  take the option for this reason.
- **Selector reach.** A stylesheet selecting the component's root has to pass
  through the container.
- **Layout participation.** A flex or grid child is the container, not the
  component, so `gap` and `grid-area` reason about the wrong box.

Two combinations are refused at the call rather than approximated, and both are
runtime checks in `DirectComponent`, not comments:

- **A portalled root** — a dialog's panel is moved under the platform's layer root,
  which React does not own.
- **A content slot** — React cannot render a node that already exists, so the direct
  path renders a second element with the same tag. A slot would then have two nodes
  and the host's React children would land in the one React is not rendering.

The second refusal is the reason the option is not the default, and it is worth
stating plainly what the direct path actually does: `instance.element` stays the
instance's own node (that is where the machine, the slot refs and `mount()` live),
and React commits a different element with the same tag and attributes. The two
agree because every render reads the description the previous patch produced, and
the store subscription re-renders when a patch changes it. A ref receives the
instance, as it does on every other wrapper; its `element` is the instance's node,
not the committed one.

`element: "direct"` is a per-wrapper decision, never a per-render prop: the two
paths own different nodes, so switching mode on a mounted component remounts it.

### Worked example: a preference without a hook

`preferences` is a store, so the React side is four lines rather than a hook in
the package:

```tsx
import { useSyncExternalStore } from "react";
import { createPreferences } from "@ui-kit/react/preferences";

const density = createPreferences({
  key: "ui-kit.density",
  default: "comfortable" as "comfortable" | "compact",
  schema: (value) => (value === "comfortable" || value === "compact" ? value : undefined),
});

function useDensity() {
  return useSyncExternalStore(
    (notify) => density.subscribe(() => notify()),
    () => density.get(),
    () => density.get(), // the server has no storage: the default is the snapshot
  );
}
```

### Worked example: a shortcut that is already on the page

```tsx
import { useEffect } from "react";
import { createShortcuts } from "@ui-kit/react/shortcuts";

const shortcuts = createShortcuts();

function CommandK({ open }: { open: () => void }) {
  useEffect(() => shortcuts.register("mod+k", () => open()), [open]);
  return null;
}
```

### Worked example: an agent that drives the page

```tsx
import { act, query, snapshot } from "@ui-kit/react/agent";

const view = snapshot(document.body); // the ref tree, roles and names
const [save] = query({ text: "Save", limit: 1 });
if (save?.ref !== undefined) {
  const result = act({ ref: save.ref, kind: "click" });
  result.ok; // false comes with a reason: "disabled", "unknown-ref", ...
}
```

## What is missing, and why

- **history**: no module in the kit records a past/future stack, so no subpath is
  published. A host that wants undo owns the stack; the components report every
  change through their callbacks, which is what an undo stack is built from.
- **an async options hook**: the option model is here, the fetch is not. The kit
  does not own a request lifecycle, and inventing `useAsyncOptions` would put
  cancellation, caching and auth inside the adapter.
- **a preferences hook**: see the recipe above. The store is the source of truth;
  a hook would need a second one for the initial value.
- **a generic `observe`**: the kit's observer measures element rects. There is no
  signal-observation API to re-export, and no React binding of one.

## How this page is verified

```
pnpm --filter @ui-kit/react test        # test/subpaths.test.ts: resolution, exports, behaviour
pnpm --filter @ui-kit/react typecheck   # the subpath types, and the barrel against them
pnpm check:exports                      # every name a subpath exports appears in the root barrel
pnpm --filter @ui-kit/docs-tanstack build  # this page renders, and the route is prerendered
```

## Parts, and taking one over

A component's inner elements are named by `data-part` (the names the data-attributes page lists), so a
host can own one without owning the whole component:

```tsx
import { usePrimitive, usePart } from "@ui-kit/react/primitive"
import { slider as sliderFactory } from "@ui-kit/core"

function Thumb() {
  const handle = usePrimitive(sliderFactory, { defaultValue: 30, label: "Volume" })
  return usePart("thumb", handle)   // the marked element, with the kit's own attributes
}
```

Three rules make this predictable:

- `usePart(name, handle, props?, render?)` resolves the name off the live element, so a part carries
  **its own** attributes and listeners, not the root's. A name that does not exist fails loudly.
- With no host `children`, a part renders the component's own content (host children win, then the
  part's own, then nothing), so `<ConfirmButton>Save</ConfirmButton>` no longer has to pass
  `children: "Save"` a second time.
- `render` replaces an element wherever an element is the host's: every generated wrapper, plus the
  compound `MenuTrigger`, `PopoverTrigger`, `TooltipTrigger` and `ButtonGroup`. A panel is core-owned
  DOM and says so in its type instead of pretending.

Every component that names its parts, and the names it uses (alphabetically within the cell).
The table is generated, not written: `apps/docs-tanstack/scripts/parts.mjs` reads the `data-part` markers
out of `packages/core/src/components/*.ts`, and the docs build runs it before the site compiles, so a
component that starts naming a part appears here on the next build. Refresh it by hand with
`pnpm --filter @ui-kit/docs-tanstack parts`, or report a stale table without writing it with
`pnpm --filter @ui-kit/docs-tanstack parts:check`. The data attributes page renders the same table, from the
same parse, as its Parts section, so the guide and the page cannot disagree.

<!-- parts:begin -->
<!-- Generated from the data-part markers in packages/core/src/primitives/*.ts by
     apps/docs-tanstack/scripts/parts.mjs. Do not edit this table by hand: the build rewrites it.
     Refresh it with pnpm --filter @ui-kit/docs-tanstack parts. -->

| Component | Parts |
| --- | --- |
| `accordion` | `accordion`, `item`, `panel`, `trigger` |
| `alert` | `close`, `description`, `icon`, `title` |
| `aspect-ratio` | `frame` |
| `autocomplete` | `clear`, `empty`, `icon`, `input`, `label`, `loading`, `option`, `popup`, `root`, `trigger` |
| `avatar` | `avatar`, `image`, `initials` |
| `badge` | `dot` |
| `breadcrumb` | `ellipsis`, `item`, `link`, `page`, `separator`, `text` |
| `button` | `button`, `content` |
| `calendar` | `day`, `grid`, `heading`, `month`, `year` |
| `card` | `action`, `content`, `description`, `footer`, `title` |
| `carousel` | `autoplay`, `dot`, `dots`, `next`, `previous`, `progress`, `region`, `slide`, `tile`, `track`, `viewport` |
| `checkbox` | `indicator` |
| `checkbox-group` | `checkbox`, `group`, `indicator` |
| `collapsible` | `collapsible`, `panel`, `trigger` |
| `color-picker` | `alpha-slider`, `alpha-slider-thumb`, `area`, `area-canvas`, `area-thumb`, `channel-input`, `eye-dropper`, `input`, `slider`, `slider-thumb`, `swatch`, `swatch-item`, `swatches` |
| `combobox` | `clear`, `create`, `icon`, `indicator`, `label`, `status`, `trigger` |
| `command` | `empty`, `group-label`, `input`, `item-icon`, `list`, `option`, `option-label`, `option-shortcut`, `panel`, `status` |
| `context-menu` | `anchor` |
| `date-input` | `input` |
| `date-picker` | `clear`, `hint`, `preset` |
| `dialog` | `actions`, `cancel`, `confirm`, `description`, `title` |
| `direction` | `direction` |
| `drawer` | `close`, `handle` |
| `empty-state` | `action`, `description`, `empty`, `icon`, `title` |
| `error-state` | `error`, `retry` |
| `field` | `description`, `error`, `group`, `legend`, `set` |
| `file-input` | `input`, `input-dropzone`, `input-input`, `input-item`, `input-item-remove`, `input-list`, `input-trigger` |
| `icon-button` | `content`, `wrapper` |
| `image` | `fallback`, `frame`, `image` |
| `image-cropper` | `grid`, `handle`, `preview` |
| `input` | `input-wrapper` |
| `input-group` | `addon-end`, `addon-start`, `button`, `control` |
| `item` | `content`, `description`, `leading`, `meta`, `swipe-actions`, `swipe-content`, `swipe-row`, `title`, `trailing` |
| `kbd` | `key` |
| `listbox` | `icon`, `indicator` |
| `loader` | `label`, `status` |
| `mention-menu` | `empty`, `group`, `group-label`, `hint`, `icon`, `input`, `item`, `label`, `list`, `panel`, `root`, `separator`, `status` |
| `menu` | `arrow`, `icon`, `indicator`, `item`, `label` |
| `menubar` | `menu-trigger`, `menubar` |
| `meter` | `bar`, `label`, `track` |
| `native-select` | `icon` |
| `navigation-menu` | `indicator`, `item`, `viewport` |
| `number-input` | `group`, `input` |
| `otp-input` | `group`, `input`, `separator` |
| `password-input` | `caps-lock`, `strength` |
| `progress` | `bar`, `label`, `track`, `value` |
| `radio` | `group`, `indicator`, `input`, `label`, `radio` |
| `rating` | `input`, `rating`, `star` |
| `resizable` | `handle`, `panel`, `resizable` |
| `scroll-area` | `content`, `corner` |
| `segmented-control` | `control`, `control-item` |
| `select` | `all`, `button`, `icon`, `indicator`, `input`, `label`, `listbox`, `option`, `status` |
| `separator` | `separator` |
| `sheet` | `body`, `close`, `handle` |
| `sidebar` | `nav`, `sidebar` |
| `skeleton` | `line`, `skeleton` |
| `slider` | `fill`, `input`, `thumb`, `track` |
| `sortable` | `announcer`, `handle`, `instructions` |
| `sortable-board` | `announcer`, `empty`, `handle`, `instructions` |
| `spinner` | `ring` |
| `steps` | `description`, `indicator`, `label`, `labels`, `step` |
| `switch` | `thumb` |
| `table` | `body`, `caption`, `head` |
| `tabs` | `icon`, `indicator`, `list`, `panel`, `tab` |
| `textarea` | `textarea-wrapper` |
| `time-input` | `input`, `input-segment` |
| `timeline` | `connector`, `description`, `icon`, `item`, `status`, `time`, `timeline`, `title` |
| `toast` | `action`, `actions`, `close`, `description`, `footer`, `icon`, `progress`, `progress-fill`, `timer-ring`, `timer-ring-fill`, `title` |
| `toggle` | `icon`, `toggle` |
| `toggle-group` | `group`, `icon`, `toggle` |
| `token-input` | `input`, `input-editor`, `input-token`, `input-token-remove` |
| `toolbar` | `button`, `group`, `input`, `link`, `separator` |
| `tree` | `indicator`, `label` |
| `tree-grid` | `body`, `caption`, `head` |
| `virtual-list` | `spacer` |
| `waterfall` | `container`, `item`, `spacer` |
| `waterfall-chart` | `axis`, `bar`, `cell`, `column-header`, `empty`, `header-row`, `indicator`, `label`, `mark`, `row`, `row-header`, `tick`, `waterfall-chart` |
<!-- parts:end -->

Overlay panels are the deliberate gap in that table. Where the panel is the component's own root -
dialog, alert dialog, drawer, popover, tooltip, hover card - the root carries no marker, because a part
names an element *inside* a component rather than the component itself, and panel is already base.css's
name for the command palette's own dialog root. The part that does exist there is named: alert-dialog's
row of answers, and the description dialog and drawer render.

Three of those are families rather than single elements, and the shape is the contract:

```
slider   root[role=slider] > track > fill + thumb (a sibling of track)
progress root[role=progressbar] > track > bar (+ value, when showValue is on)
meter    root[role=meter] > track > bar
```

A slider's `thumb` is the element a host most often wants to own, and taking it does not take the
slider's behaviour with it: the root keeps `role="slider"`, `aria-valuenow`, `tabindex`, `data-state`
and the drag listeners, while the thumb the host renders carries the offset the component computed -
so dragging still moves the value, and the value still moves the thumb and the fill. Progress and
meter work the same way for `bar`. The geometry is not an inline style: the fill, bar and thumb each
repeat `data-percent`, and `base.css` turns that one number into the width or the offset with `attr()`,
so a host that replaces the element keeps the positioning without recomputing anything.

### What taking a part over does not do

The escape hatch has a cost, and it is worth knowing before choosing it:

- The instance's element is not inserted, so the component's own inner DOM is not on screen. The host
  owns the composition: it places the parts in the order it wants, because this layer never renders
  the component's tree around them.
- A part's content is the component's content for that element only; the rest of the markup is not
  reproduced. Host React content still reaches the component through its slot, not through here.
- A duplicate part name resolves to the first match in document order, and a part that lives in a
  portal (an overlay's panel) is found through the component's description, so it carries the
  description's attributes and listeners rather than whatever is attached to that node.
- A listener React has no event prop for is attached through the root's ref only, and a part has no
  ref of its own, so such a listener is dropped for a non-root part.
- Prop changes reach the part's props one commit late (the instance patches its own DOM in a layout
  effect and the observer re-renders before paint), so a test asserting the host element right after a
  synchronous rerender flushes a microtask first.

### Which wrappers can take `element: "direct"`

Measured, not guessed. `node scripts/report-direct-candidates.mjs` classifies every
component by reading its source, and `packages/react/test/direct-candidates.probe.tsx`
then mounts each candidate through the option and checks it rendered the component's
own root rather than a container.

Static classification (85 components):

| state | count | why |
|---|---|---|
| ready | 56 | no content slot, no portalled root |
| blocked by a content slot | 12 | `alert`, `aspect-ratio`, `badge`, `button`, `card`, `date-picker`, `direction`, `empty-state`, `error-state`, `input-group`, `item`, `sidebar` |
| blocked by a portalled root | 11 | `alert-dialog`, `combobox`, `context-menu`, `drawer`, `hover-card`, `mention-menu`, `navigation-menu`, `select`, `sheet`, `toast`, `trigger-menu` |
| blocked by both | 6 | `color-picker`, `command`, `dialog`, `menu`, `popover`, `tooltip` |

The scan follows two delegations a file-local read would miss: a component that calls
`setupDialog` inherits the dialog family's portalled panel (that is why `sheet`,
`drawer` and `alert-dialog` are in the portalled list despite the word `portal` not
appearing in their own files), and one that returns `menu(...)` inherits menu's
portalled root (`context-menu`, `trigger-menu`).

Runtime result: **54 of the 56 candidates render their own root**. The one exception
is `attached-tabs`, which is an attaching behaviour rather than a component factory and
so has no root to render; `sortable` is the other non-`ok` line only because it has no
`data-slot` on its root, and the probe's comparison against the container path showed
it renders that same root either way. Every component the static scan calls ready can
use the option today.

Seven wrappers take it — `Kbd`, `Spinner`, `Skeleton`, `Separator`, `Progress`,
`Meter`, `Timeline` — and each states why. All seven are placed inline or in a
compact row, where a container would add a block-level node, and none has an
interaction, a `mount` or any state of its own.

That last clause is a third blocker, found by trying rather than by reading. Two
candidates passed the slot and portal checks and broke on the switch:

- `Rating` renders buttons and dispatches presses through its own element. React
  commits a different element on the direct path, so the click handler the
  instance attached never fires — `rating onChange reports the clicked value`
  caught it.
- `Label` carries a `click` handler that stops a disabled label from activating
  its control. No test covered that branch, so it failed silently; the handler is
  in the description, and the instruction that would fire it lives on the detached
  element.

Both were reverted. `IconButton` was reverted too: it publishes a content slot
through the hosted button, which the probe's static read did not see.

A fourth blocker came from the last round of candidates. `mount(element)` attaches
to the instance's own element — an image listener, a scroll listener, a
virtualiser's binding — so on the direct path it would sit on a node nobody sees.
That is why `avatar`, `image`, `virtual-list` and `waterfall` stay on the container
despite passing every other check. `field` failed for the same reason in a
different shape: its children are converted and handed to the instance, and the
committed element was rendered before that update landed, so a control passed as
JSX arrived empty.

The rules now in `scripts/report-direct-candidates.mjs`, each learned from a
switch that broke: no content slot, no portalled root, no machine or element
listener, no `mount`. What survives all four is the presentational set — nine
components, seven of which take the option today.

The twelve components blocked by a slot are therefore *not* direct candidates no
matter how inline they are: `alert`, `aspect-ratio`, `badge`, `button`, `card`,
`date-picker`, `direction`, `empty-state`, `error-state`, `input-group`, `item`,
`sidebar`. A host that needs one of those inside a paragraph passes `render`.

### When `element: "direct"` is not enough: the inline surface

`element: "direct"` is refused for a component with a content slot, and no core
change would lift that: React cannot render a node that already exists, so the
direct path commits a second element, and a slot would then have two nodes — one
the portal fills, one the host sees. The conflict is ownership, not creation.

The answer for the components that need it is a second *surface*, not a second
option. `Badge` and `InlineBadge` are that pair:

| | `Badge` | `InlineBadge` |
|---|---|---|
| nodes | `<div><span data-slot="badge">…</span></div>` | `<span data-slot="badge">…</span>` |
| host JSX children | yes — portalled into the content slot | no |
| description children | yes | yes |
| valid inside `<p>` | no (a `<p>` cannot contain a `div`) | yes |

Both are the same `badge` definition — same machine, same api, same props. The
difference is who creates the element. `InlineBadge` is four lines:

```tsx
const handle = usePrimitive(badge, props as never);
return usePart("root", handle, hostChannelProps(props));
```

This is the ui-sdk shape (its `usePrimitive` + `usePart`), and it is what the
composed families (`avatar`, `slider`, `tabs`) already do for their parts. The
infrastructure was there; what was missing was a component that needed it.

Two rules the implementation has to keep, both learned here:

- **Only the host's channels reach `usePart`.** It merges what it is given onto
  the element as attributes, so passing the whole props object writes schema props
  into the DOM — React warned `Received true for a non-boolean attribute 'dot'`
  before `hostChannelProps` filtered it.
- **A slot is still not available.** `InlineBadge` takes text and description
  children; a React icon needs `Badge`. Documenting the pair is the point: a host
  picks by what it puts inside, not by what it looks like.

`card`, `alert`, `item` and `input-group` are the same shape and could follow the
same pattern. They have not been converted: each needs its own decision about
which children become descriptions and which stay JSX, and a component that is
already usable on the container path is not a defect.

### Composition: every component that exposes parts

ui-sdk's advantage over this kit was never the primitive model — `usePrimitive` and
`usePart` were here from the start, and `createParts` too. It was *coverage*: every
one of its 51 components had a hand-written React surface, so every part could be
placed by a host. Here only seven did.

That is now 29 components, and 23 of them are generated:

```sh
pnpm parts          # rewrite the surfaces
pnpm check:parts    # fail when one is stale (it is in verify)
```

`scripts/generate-parts.mjs` reads each component's `data-part` attributes and emits
`<name>-parts.tsx`: a `<Name>Root` that publishes the instance through `presentIn`,
and one component per part. The parts are a fact about the component, so generating
them removes the chance of mistyping a name the core already spells — and a part
named `caps-lock` is quoted, because it is a valid attribute value and not a valid
identifier.

What a host gets, for any of the 29:

```tsx
<CarouselRoot items={items}>
  <CarouselViewport>
    <CarouselTrack>{/* … */}</CarouselTrack>
  </CarouselViewport>
  <CarouselPrevious /><CarouselNext />
</CarouselRoot>
```

Two names a part cannot take, both learned from a compile error rather than a
design decision:

- **`root`** — the composition root already renders that element; a part with that
  name exports `XRoot` twice.
- **the component's own name** — `skeleton` has a part called `skeleton`, which
  would produce `SkeletonSkeleton`, the component's own element and already
  reachable as the whole component.

The six hand-written surfaces stay hand-written: `avatar`, `slider`, `tabs`,
`field`, `color-picker` and `badge` compose in ways a part list cannot express
(authoring `items` from the parts, bridging an instance element, the inline surface
of `InlineBadge`). `createParts` is what the generated files use, and it is the same
primitive ui-sdk exposes — the difference is that here the part's tag comes from the
component's description instead of being hard-coded per part.

### What the four "blockers" actually were

The rules in `report-direct-candidates.mjs` were derived from switches that broke,
and three of them turned out to be wrong once the composition surface was built
properly. This is the corrected picture, measured by mounting each case.

| what looked like a blocker | what it actually was |
|---|---|
| a machine or element listener | **not a blocker.** `rating` composes fine: its stars render the component's own listeners, and clicking one reports `aria-valuenow=2`. The earlier failure was the composition root rendering nothing. |
| a `mount()` | **not a blocker for composition.** `image`, `waterfall`, `scroll-area` and `image-cropper` all render their root through the parts. What `mount` costs is the *direct* path (React would commit a node nobody mounted) — a different question. |
| a portalled root | **half true.** `dialog` portals its *root*, so a composition root must not render it or the dialog appears twice. `select` portals only its *panel*: its root is an ordinary button and must be rendered. Detect the root, not the word. |

The one real consequence: a composition root has to render the element the component
describes, or the parts have nothing to hang from and the host loses the root's own
attributes (`role=listbox`, `role=toolbar`) and listeners. `<Name>Root` therefore
renders `usePart("root", …)` and puts the host's children inside it — except for a
ported root, where it renders only its children.

Two names a part cannot take, both found by a compile error rather than chosen:
`root` (the composition root exports `XRoot` already) and a part named after its own
component, which now exports as `<Name>Surface` instead of the tautological
`SkeletonSkeleton`.

### The inline surface, for components that must stay inline

Four wrappers exist twice, because a content slot and a single node cannot be the
same component — React cannot render a node that already exists, so a slot would
have two:

| whole component | inline surface | what the inline one gives up |
|---|---|---|
| `Button` | `InlineButton` | host JSX children (text and descriptions still work) |
| `Badge` | `InlineBadge` | host JSX children |

Both keep the component's behaviour: `InlineButton` fires `onClick`, honours
`disabled` and sets `aria-disabled`, and is valid inside a `<p>`.


### Coverage, final

| surface | count | what it is |
|---|---|---|
| components | 85 | every `defineComponent` in core |
| composition surfaces | **69 generated + 6 hand-written** | `<Name>Root` plus one component per `data-part` |
| inline surfaces | 2 | `InlineButton`, `InlineBadge` — one node, no host JSX |
| `element: "direct"` | 8 | `Kbd`, `Spinner`, `Skeleton`, `Separator`, `Progress`, `Meter`, `Timeline`, `AspectRatio` |

The eleven components with no composition surface have nothing to split: `button`,
`icon-button`, `label`, `popover`, `tooltip`, `hover-card` and `trigger-menu` are
single elements or wrappers around another component, and `attached-tabs`,
`sortable-engine` are not component factories. `popover`, `tooltip` and
`hover-card` additionally have contract tests asserting they have no parts,
because their panel is their root.

Three kinds of name a generated part cannot take, each found by a compile error:

- `root` — the composition root already exports `XRoot`.
- the component's own name — `skeleton`'s part called `skeleton` would be
  `SkeletonSkeleton`; it exports as `SkeletonSurface`.
- a name the package already publishes — radio's `group` part wanted `RadioGroup`,
  which is the alias for the whole component, so it became `RadioGroupPart`;
  `DialogTitle`, `DialogDescription` and `MenuItem` are already exported by the
  hand-written compound families, so the generated barrel skips them.

`scripts/generate-parts.mjs` derives all of this from the component sources, and
`pnpm check:parts` (in `verify`) fails when a surface is stale.
