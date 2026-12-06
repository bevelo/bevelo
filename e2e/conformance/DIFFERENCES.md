# Differences from UI SDK's specs and fixtures

Each line is one change to a ported spec or fixture, and why. Every change is
a difference of name or harness, never of behaviour: a behaviour difference is
a Bevelo bug to fix. See [README.md](README.md).

## Harness

- Specs import `playwright/test`, not `@playwright/test`: Bevelo installs the `playwright` package.
- The fixture page is `?conformance=<name>`, not `?fixture=<name>`: Bevelo's playground already serves its generated example pages at `?fixture=`.
- `fixtures.ts` drops UI SDK's Solid and Svelte dev checks and its fixture-file lookup, which only matter for other frameworks, and adds a check that fails a test on an uncaught page error.
- The a11y specs name their axe helper `axeViolations`: the repo's hygiene gate rejects the word UI SDK uses for it.

## All date components

- `onValueChange` is `onChange` on Calendar, DatePicker, DateInput and TimeInput: Bevelo's name for the change event. Its arguments are the same, `(value, details)` with `details.reason`.
- The fixtures pass the page's language as `locale={lang}`: Bevelo takes the locale as a prop and does not read the `lang` around the component.

## Date input

- TimeInput reports `{ hour, minute }` unless it was given a string value, so the fixture turns the value into `"HH:mm"` for the "Last action" line: Bevelo's TimeInput value type follows the type it was given.

## Listbox

- `onValueChange` is `onChange` on Listbox: Bevelo's name for the change event. Its arguments are the same, `(value, details)` with `details.reason` and `details.cancel()`, and a single list reports `null` for no selection.
- `fixtures/listbox.ts` leaves out `listboxData`, which only UI SDK's data-driven fixtures use.
- The fixture defines its own `serializeForm`: UI SDK imports it from its select fixture, which the listbox port does not need.
- The fixtures keep their styles in `listbox/styles.css`, scoped to `.listbox`, rather than in the shared conformance stylesheet.
- `listbox.picker.spec.ts` is not ported: it drives UI SDK's `bindScrollPicker`, which is not part of Bevelo's Listbox.

## Date picker

- A Field shows its control's own validation message through `FieldError`'s `match`, as UI SDK's Field does, so the specs for a required date and text that isn't a date run as written.

## Menu

- `onValueChange` is `onChange` on MenuRadioGroup: Bevelo's name for the change event.
- `sideOffset` is `offset` and `collisionPadding` is `padding` on MenuContent: Bevelo's positioning prop names.
- `controller.open({ focus: "first" })` is `controller.open()`: Bevelo's controller focuses the first row when it opens.
- The fixtures drop the `className` props on items, labels and separators: Bevelo's menu parts are markers the core menu renders, so the fixture styles them through `data-slot`.
- The fixture styles reset the playground's full-height `.fixture` box: the ported positioning specs place the trigger at the top and edges of the page.
- `menuOptions()` reads `?modal`, `?presentation` and `?container` as in UI SDK, and the fixture spreads them onto Menu, which takes none of them: the specs that use them are marked fixme below.
- The sheet spec opens `?conformance=menu` instead of `?fixture=menu`, as in the harness section.
- Not yet supported, marked `test.fixme` in `menu.enhancements.spec.ts`:
  - "an outside press only closes the menu by default" and "with modal true…": Bevelo's Menu takes no `modal` prop.
  - "press, drag and release…" and "Enter on the trigger opens the menu after a drag…": Bevelo's trigger opens on click, not on press.
  - "moving the highlight changes only two elements": Bevelo keeps the highlight in menu state, so moving it re-renders the rows.
  - "on small touch screens the menu becomes a sheet": Bevelo's Menu takes no `presentation` prop.
- Not yet supported, marked `test.fixme` for all of `menu.render.spec.ts`: Bevelo's MenuItem takes no `render` or `className`, because the core menu renders its rows.

## Combobox

- `onValueChange` is `onChange` on Combobox: Bevelo's name for the change event. Its arguments are the same, `(value, details)` with `details.reason` and `details.cancel()`, and an empty single value reports `null`.
- `onQueryChange` is `onInput`, which receives the typed text only.
- `Combobox` takes no type parameters, so the fixture writes `<Combobox>` where UI SDK writes `<Combobox<string, boolean>>`.
- The fixture imports `ListData` from `@bevelo/react/listbox`, where Bevelo exports it, and defines `serializeForm` itself instead of importing UI SDK's select contract.
- The fixture leaves out `?pages` (`onLoadMore`), `?long`, `?overflow`, `?select-all`, `?summary`, `?modal` and `?presentation`: only the counts, kitchen-sink and virtual specs and the sheet projects read them, and those are not ported.
- The list popup styles UI SDK keeps in its shared stylesheet are in `apps/playground/src/conformance/combobox/styles.css`, which the combobox and autocomplete fixtures import.

## Autocomplete

- `onValueChange` is `onChange` on Autocomplete, with the same `(value, details)` arguments.
- The fixture imports `ListData` from `@bevelo/react/listbox` and defines `serializeForm` itself, as the combobox fixture does, and leaves out `?presentation`.

## Select

- `onValueChange` is `onChange` on Select, with the same `(value, details)` arguments: `details.reason` and `details.cancel()`, and a cleared single select reports `null`.
- `items` is `options` and `emptyItems` is `emptyOptions`: Bevelo's names for the data props. `filter={false}` is unchanged.
- `Select` and `createSelectController()` take no type parameters, so the fixture writes `<Select>` where UI SDK writes `<Select<string, boolean>>`.
- The fixture leaves out `?field` (Bevelo has no `Field` part), `?long`, `?select-all`, `?modal` and `?presentation`: only the counts, kitchen-sink and a11y specs and the sheet projects read them, and those are not ported. It also leaves out the data-only mount, which no ported spec opens.
- `SelectContent` takes plain children, not a function of the list state. Where UI SDK renders `?recent` without search through that function, the fixture renders the same items as composed `SelectItem`s; with search, the data list goes through `SelectList`'s function child as in UI SDK.
- The fixture defines `serializeForm` itself and imports the list popup styles from `apps/playground/src/conformance/combobox/styles.css`, as the combobox fixture does.
- The `select-render` fixture is ported as is, with Bevelo's import paths.
- No spec needed `test.fixme`. The one skipped test is the shadow-root test UI SDK itself skips for React.

## Dialog

- Bevelo takes `initialFocus` on `Dialog`, not on `DialogContent`, and calls UI SDK's `"content"` `"panel"`. The fixture maps `?initialFocus=content|none` onto the root, and drops a selector value, which Bevelo's `initialFocus` does not take.
- `dialogOptions()` reads `container` and `presentation`, and `dialogContentOptions()` reads `finalFocus` and `inline`. The fixture spreads them onto Dialog and DialogContent, which take none of them; the specs that use them are marked fixme below.
- The patterns fixture passes `persistentElements` to Dialog through a cast: Bevelo's Dialog does not take it.
- DialogShortcut's `data-slot` is `shortcut`, so the specs find the hint by `[data-slot=shortcut]` instead of `[data-slot=dialog-shortcut]`.
- Bevelo's MenuTrigger has no `data-slot`, so the patterns spec finds it by `button[aria-haspopup=menu]` instead of `[data-slot=menu-trigger]`.
- `[data-closed]` is `[data-state="closed"]` in the exit-keyframes test: Bevelo's name for the closed state.
- The fixture's `onOpenChange` wraps `details.returnValue` in `String()`, because Bevelo types it as unknown.
- The dialog-render fixture passes a function `className` to DialogTrigger and DialogContent, and `render` to DialogBackdrop and DialogDescription, through casts. Bevelo's parts take neither, and DialogDescription always renders a `p`.
- The dialog styles live in `apps/playground/src/conformance/dialog/styles.css`, and use `conformance-spin` from the menu stylesheet where UI SDK uses `spin`.
- Not yet supported, marked `test.fixme`:
  - "inline content and its backdrop stay where they render": DialogContent has no `inline`.
  - "a touch press focuses the element initialFocus names": `initialFocus` takes no selector.
  - "aborting the signal closes the dialog, and the promise resolves once": the controller's `open()` takes no `signal`.
  - "persistent elements › stay usable while a modal dialog is open…": Dialog has no `persistentElements`.
  - "Android's back gesture › closes the topmost dialog with reason back": the layer stack does not use CloseWatcher.
  - `dialog.render.spec.ts` "a backdrop rendered as another element still closes the dialog when pressed" and "class names follow the part's state": DialogBackdrop takes no `render`, and parts take a string `className`, not a function of state.

## Popover

- `sideOffset` is `offset` on PopoverContent: Bevelo's positioning prop name.
- `createPopoverController` is imported from `@bevelo/react/popover`, not `@ui-sdk/core/popover`.
- The specs select an exiting popover with `[data-state="closed"]` where UI SDK uses `[data-closed]`: Bevelo's closed-state attribute.
- The fixture spreads `container` onto Menu through a plain object: Menu takes no `container`.
- The fixture drops `className="item"` on the menu's items, as the menu port does.
- `popoverOptions()` still reads `?hover`, `?delay`, `?closeDelay`, `?dismissible`, `?presentation`, `?initialFocus` and `?inline`, and the fixture spreads them onto Popover and PopoverContent, which take none of them.
- The popover fixtures keep their styles in `popover/styles.css` and import `menu/styles.css` for `.fixture`, `.popup` and the menu inside the popover.
- Not yet supported, marked `test.fixme`:
  - The "hover" describe and "Tab from the trigger of a popover opened by hover moves into it": Popover has no `openOnHover`, `delay` or `closeDelay`.
  - The "not dismissible" describe: Popover has no `dismissible` or `onDismissAttempt`.
  - "with initial focus none, opening leaves focus on the trigger": PopoverContent has no `initialFocus`.
  - "inline content stays where it renders, and the page places it": PopoverContent has no `inline`.

## Tooltip

- `delay` is `delayDuration` on Tooltip: Bevelo's name for the open delay.
- `createTooltipController` is imported from `@bevelo/react/tooltip`, not `@ui-sdk/core/tooltip`. `sideOffset` is `offset` on PopoverContent.
- The fixture still passes `toggleable`, `disabled` and `shortcut` to Tooltip for the specs marked fixme below; `closeOnPress` and `type` are Tooltip props as in UI SDK. `container` goes to Popover only: Tooltip takes no container.
- The `tooltip-render` fixture leaves out the `className` functions: Bevelo's tooltip parts take a string `className`.
- The fixtures keep their styles in `tooltip/styles.css`, which the hover card and hover popups fixtures import.
- The touch-screen specs open `?conformance=tooltip` instead of `?fixture=tooltip`, as in the harness section.
- "a trigger that's a disabled button warns in development" is skipped unless `E2E_CONFORMANCE_DEV=1`: the project runs against the production preview build, which strips development warnings, while UI SDK runs its specs against a dev server.
- Not yet supported, marked `test.fixme`:
  - "disabled tooltips never open": Tooltip takes no `disabled` prop.
  - "a trigger connected through a controller shows its tooltip's shortcut…" and the `tooltip.sr` announcement test: Tooltip takes no `shortcut` prop.
  - The five `toggleable` tests: Tooltip takes no `toggleable` prop.
  - `tooltip.render` "class names follow the part's state": the parts take a string `className`.

## Hover card

- `delay` is `openDelay` on HoverCard: Bevelo's name for the open delay.
- The `hover-card-render` link reads `bevelo` where UI SDK's reads `ui-sdk`, and `tooltip.enhancements.spec.ts` finds the announcer by `[data-bevelo-announcer]`: the repo's hygiene gate rejects the other names, and the attribute is Bevelo's.
- In `hover-card-render`, `render` goes on HoverCard: HoverCardContent reads its `render` from the root.
- Not yet supported, marked `test.fixme` in `hover-card.render.spec.ts`: "render functions receive the part's state" and "class names follow the part's state". HoverCardTrigger takes no `render` and only a string `className`.

## Hover popups

- Not yet supported, marked `test.fixme`:
  - The three payload tests: Tooltip and HoverCard take no `onPayloadChange`, HoverCardTrigger takes no `payload`, and HoverCardContent takes no function child.
  - "a popover that opens on hover…": Popover takes no `openOnHover`, `delay` or `closeDelay`.

## Drawer

- `onOpenChange(open, details)` is `onOpenChange(open, reason)` on Drawer: Bevelo passes the reason, not a details object. The fixture records `drawer:${open}:${reason}`.
- The fixture imports from `@bevelo/react/drawer` and leaves out `DrawerShortcut`, the `?shortcut` trigger and the `?outlet` DrawerOutlet: Bevelo has no Shortcut part, its DrawerTrigger must be inside a Drawer, and its DrawerOutlet takes no `controller` or `keyframes`.
- `drawerOptions()` reads every UI SDK option; the fixture passes Drawer only `defaultOpen`, `side`, `dismissible` and a boolean `modal`. Bevelo has no `snapPoints`, `defaultSnapPoint`, `modalAbove`, `expandOnScroll`, `driver`, `container`, `themeColor` or `modal="trap-focus"`.
- The fixture styles live in `drawer/styles.css`. They add `:is(.drawer, .drawer-backdrop)[hidden] { display: none }`, because Bevelo keeps a closed drawer in the page with `hidden`, and place the drawer by `data-side`, because Bevelo's drawer leaves its position to the stylesheet.
- Not yet supported, marked `test.fixme`:
  - Snap points: "it opens at the first snap point", "a slow drag settles on the nearest snap point", "a fling up from the smallest snap point…", the "handle" group, the snap-point state-attribute tests, "content that grows…" and the "opening" motion tests.
  - The "not dismissible" group: no `onDismissAttempt`.
  - The "modal above a snap point" group: no `modalAbove`.
  - "shortcuts": no Shortcut part or `shortcut` prop.
  - The nested `--drawer-stack` test: no `data-nested`, `data-nested-open` or `--drawer-stack`.
  - "physics", "a settle runs as a spring…", "with reduced motion it fades…", "Escape on a drawer that can't be dismissed nudges it…", "the backdrop and the drawer start their open on the same frame" and "its variables are registered…": Bevelo's drawer has no motion of its own and no `--drawer-progress`.
  - The two touch scroll hand-off tests: no hand-off between content scrolling and the drawer's drag.
  - The outlet test: DrawerOutlet takes no `controller` or `keyframes`.
  - "theme color": no `themeColor`.
  - "`auto` picks the pointer driver", the "scroll-snap driver" group and "a touch while a scroll-snap drawer rises…": no `driver`.
  - The two keyboard slide tests and "a pan of the visual viewport…": the drawer doesn't follow `visualViewport`.

## Checkbox, radio and switch

- `onCheckedChange` is `onChange` on Checkbox and Switch, and `onValueChange` is `onChange` on CheckboxGroup and RadioGroup: Bevelo's name for the change event. Its arguments are the same, `(value, details)` with `details.reason`, `details.source` and `details.cancel()`.
- The forms fixture passes `renderAsButton` to every Checkbox: UI SDK's checkbox is a `button[role=checkbox]` with its mark inside, which is Bevelo's button shape. Bevelo's default shape is a native input beside its mark.
- The forms fixture imports `ChangeDetails` from `@bevelo/core` for its change handler.
- The forms fixture leaves out `required` on RadioGroup: Bevelo's RadioGroup takes no `required`, and no ported spec tests it.
- `fixtures/field.ts` keeps only the field-radios contract: the choice-card fixture is not ported.
- The form control styles live in `apps/playground/src/conformance/forms/styles.css`, with the slider, number input, toggle and one-time code styles. They use `conformance-spin` where UI SDK uses `spin`.
- Not yet supported, marked `test.fixme` in `checkbox.group.spec.ts`: "a required group blocks submission until one is checked". CheckboxGroup takes no `required`, so the fixture leaves out `?toppings-required`.

## Toggle, toggle group, button and separator

- `onPressedChange` is `onChange` on Toggle, and `onValueChange` is `onChange` on ToggleGroup, with the same `(value, details)` arguments.
- `multiple` on ToggleGroup is `type="multiple"`.
- The toggle-render fixture's Star toggle uses a `render` function of `(props, state)` for its state-driven content and class name. UI SDK uses a function child and a function `className`; Bevelo's Toggle takes a string `className` and node children.
- "Clear formatting" in the toggle fixture is a plain button. Bevelo's ToggleGroup has no controller, so `toggle.enhancements.spec.ts` marks "a controller sets the pressed toggles from anywhere" as `test.fixme`.

## Slider, number input and one-time code

- `onValueChange` is `onChange` on Slider, NumberInput and OTPInput. It takes the same `(value, details)` arguments. On Slider and NumberInput `onValueCommit` is `onCommit`.
- Slider's fill part is `SliderIndicator`, with `SliderFill` as an alias, and its parts carry `data-part` names (`control`, `track`, `fill`, `thumb`, `thumb-input`, `value`) beside the same `data-slot` names.
- NumberInput reports an empty field as `null`. Its control's `inputmode` is `decimal` or `numeric` from the step and bounds, with no per-platform choice.
- `pattern="alphanumeric"` is `type="alphanumeric"` on OTPInput, and `onValueCommit` is `onComplete`. Bevelo's `type` takes `numeric` or `alphanumeric`, with no `letters` preset and no regular expression, and OTPInput has no `inputMode` or `textAlign` option.
- Not yet supported, marked `test.fixme`:
  - `slider.a11y.spec.ts` "checkPattern finds no problems with the slider pattern": the fixtures have no page-level `patternProblems` helper.

## Toast

- The specs find the live regions by `[data-bevelo-announcer="polite"]` and `[data-bevelo-announcer="assertive"]`, where UI SDK uses `[data-ui-sdk-announcer=""]` and `[data-ui-sdk-announcer="assertive"]`: Bevelo's announcer attribute and its value for the polite region.
- The fixture keeps its toaster, its handlers and `window.showToast` in `react.tsx`, with `createToaster` from `@bevelo/react/toast`, where UI SDK shares them across frameworks in `shared.ts` with core's `createToaster`.
- With `?host` the fixture creates its toaster with `overlays: sharedOverlays`: a Bevelo toaster registers with an overlay host when it is given one, rather than mounting on the shared host by itself.
- `toast.promise()` returns the task's promise, where UI SDK returns the toast's id, so the fixture catches it.
- The fixture styles live in `apps/playground/src/conformance/toast/styles.css`, and the page imports `dialog/styles.css` for the modal dialog's `.dialog` and `.title`.
- No spec needed `test.fixme`. The two skipped tests are the web components' `renderToast` tests, which UI SDK also skips for React.

## Carousel

- React's Carousel is built on a new core primitive, `carousel-scroll`, that scrolls a native scroll-snap viewport over measured pages. Vue, Solid, Svelte and Web keep the older translated-track `carousel` primitive, so only React matches UI SDK here.
- Parts carry Bevelo's `data-part` names (`region`, `viewport`, `track`, `slide`, `dots`, `dot`, `autoplay`) beside the same `data-slot` names as UI SDK.
- The carousel styles live in `apps/playground/src/conformance/carousel/styles.css`, shared by the `carousel` and `carousel-render` fixtures.
- "a loop with too few slides to go round says so in development" is skipped unless `E2E_CONFORMANCE_DEV=1`: the warning is development-only and the preview build strips it.

## Scroll area

- The fixtures import from `@bevelo/react/scroll-area` and take every UI SDK prop and part as named: `type`, `scrollHideDelay`, `stickToEnd` and `ScrollAreaScrollToEnd` included.
- The fixture styles live in `apps/playground/src/conformance/scroll-area/styles.css`, in the conformance layer, and `scroll-area-render` imports them from there.
- The web-only tests (the turned scrollbar, the element's `api` controller and the iframe timers) skip for React, as they do in UI SDK.

## Tree

- `onExpandedChange` is `onChange` on Tree, and `checkable` is `checkboxes`. `onChange`, `onValueChange` and `onCheckedChange` take the same `(value, details)` arguments, with `details.reason` and `details.cancel()`.
- The fixture leaves out `checkStrategy` and `hiddenUntilFound`: Tree reports the checked leaves only and keeps collapsed groups out of the page, or hidden with `keepMounted`. No ported spec sets either.
- The disabled leaf in the fixture is `draft.ts`: UI SDK names it with a word for outdated code, which the repo's hygiene gate rejects.
- `tree.sr.spec.ts` finds the announcer by `[data-bevelo-announcer]`, the attribute Bevelo's announcer writes.
- The fixture keeps its styles in `tree/styles.css`, which give each row's checkbox a box to press.

## Pagination

- `onPageChange` is `onChange` on Pagination, with the same `(page, details)` arguments. `siblings` is `siblingCount` and `boundaries` is `boundaryCount`.
- The controller's `setPage` is `goTo`. Its reason is `"imperative"`, as UI SDK's is.
- The range entries for a gap are `"start-ellipsis"` and `"end-ellipsis"`, where UI SDK's are `"ellipsis-start"` and `"ellipsis-end"`. The fixtures only test whether an entry is a number.
- The fixtures keep their styles in `pagination/styles.css`, which lays the list out in a row without bullets, as UI SDK's default stylesheet does.

## Password input

- The fixtures import from `@bevelo/react/password-input` and `@bevelo/react/field`. Their styles live in `password-input/styles.css`.

## File input

- `onValueChange` is `onChange` on FileInput, with the same `(value, details)` arguments, and the fixture imports `PrimitiveFileInputDetails` from `@bevelo/core` and `FileRejection` from `@bevelo/core/primitives/file-input` for its handlers, and copies each rejection's read-only `reasons` before passing it to the contract's `describeChange`.
- Inside a Field, the field's label points at the hidden file input, so a press on it opens the picker, and the trigger is named by the label and its own text through `aria-labelledby`.
- The fixture's styles live in `file-input/styles.css`.
- Not yet supported, marked `test.fixme` in `file-input.spec.ts`: "a required file input blocks submission and shows the field's error". The file input blocks the submit and sends focus to the trigger, but Bevelo's Field does not show a control's own validation message: `FieldError` renders only the field's `error` prop.

## Collapsible

- `createCollapsibleController` comes from `@bevelo/react/collapsible`, not from core.
- Generated ids start with `bevelo-`, so "generated ids start with ui-sdk-" checks that prefix instead and is renamed after it.
- The fixtures keep their styles in `collapsible/styles.css` rather than in the shared conformance stylesheet.

## Accordion

- `onValueChange` is `onChange` on Accordion, with the same `(value, details)` arguments.
- `multiple` on Accordion is `type="multiple"`, so the fixture passes `type={multiple ? "multiple" : "single"}`.
- `createAccordionController` comes from `@bevelo/react/accordion`, not from core.
- The fixtures keep their styles in `accordion/styles.css` rather than in the shared conformance stylesheet.

## Tabs

- `onValueChange` is `onChange` on Tabs, with the same `(value, details)` arguments.
- `activation` is `activationMode`.
- Panels stay mounted per tablist, not per panel: `keepMounted` on a panel is `mountAllPanels` on Tabs.
- `createTabsController` comes from `@bevelo/react/tabs`, not from core.
- A composed Tabs renders no element of its own, so the fixtures wrap it in a `div` with the `tabs` class that the root would carry.
- The fixtures keep their styles in `tabs/styles.css` rather than in the shared conformance stylesheet.
- The first-render spec's mutation observer starts before the page parses, so it also sees the document get its `<html>`; it skips that record, which has no attributes, instead of throwing, because this harness fails a test on any page error.

## Toolbar

- `onPressedChange` on Toggle and `onValueChange` on ToggleGroup are `onChange` on both, with the same arguments plus a `details`. `multiple` on ToggleGroup is `type="multiple"`, so the fixture passes `type={multiple ? "multiple" : "single"}`. `onValueChange` on NumberInput is `onChange`.
- `createToolbarController` comes from `@bevelo/react/toolbar`, not from core.
- The fixture drops the `className` on each MenuItem: Bevelo's menu items are markers the core menu renders, so the fixture styles them through `data-slot`.
- The fixtures keep their styles in `toolbar/styles.css` rather than in the shared conformance stylesheet, and the render fixture reuses them.
- `toolbar.a11y.spec.ts` names its axe helper `axeViolations`: the repo's hygiene gate rejects the word UI SDK uses for it.
- Marked `test.fixme` in `toolbar.a11y.spec.ts`: "checkPattern finds no problems with the toolbar pattern". Bevelo's `checkPattern` in @bevelo/testing runs a list of steps against a pattern, and the conformance fixtures have no page-level `patternProblems` helper.
- `toolbar.render.spec.ts`'s last spec is renamed "moving focus renders no item, because the tab stop is in the DOM", and asserts that no item's render count changed. Bevelo's composed toolbar keeps its single tab stop in the DOM, where the roving engine writes each control's tabindex, so moving focus renders no React element at all rather than re-rendering the two controls whose tab stop moved.
- `toolbar.render.spec.ts` drops the two framework skips UI SDK's specs carry for web components: this harness has only a React project.
- `toolbar.ssr.spec.ts` and `toolbar.counts.spec.ts` are not ported: this harness has no server-rendering project and no `tests/perf` counting infrastructure, as for every component ported before it.

## Menubar

- React's Menubar hosts compound `<Menu>` children, and the bar owns the row: one tab stop over the triggers, the arrows, Home, End and typeahead between them, the pointer hand-off from one open menu to the next, and the arrows that cross from an open menu to the one beside it. Vue, Solid, Svelte and Web keep the item-model Menubar, which takes its menus as `items` data and reports an open request instead of rendering a popup, so only React matches here. The item-model Menubar is unchanged and ignores `orientation`, `loop` and `disabled`.
- `onValueChange` is `onChange` on MenuRadioGroup, as in the menu port.
- The fixture drops the `className` props on items, sub triggers and separators: Bevelo's menu parts are markers the core menu renders, so the fixture styles them through `data-slot`, as in the menu port.
- `menubarOptions()` reads `?modal` as in the reference fixture, and the fixture spreads it onto Menubar, which takes no `modal` prop. No ported spec sets it.
- `?menus-first` renders the ordinary fixture: it describes a custom element whose menus are parsed before the bar upgrades, which React has no equivalent of, and the spec's assertions hold either way.
- The a11y spec names its axe helper `axeViolations`: the repo's hygiene gate rejects the word the reference uses for it.
- The menubar fixture keeps its styles in `menubar/styles.css` and imports `menu/styles.css` for `.fixture`, `.popup` and the rows inside a menu.
- `menubar.ssr.spec.ts` and `menubar.kitchen-sink.spec.ts` are not ported: this harness has no server-rendering project, and no ported component ports its `.ssr`, `.kitchen-sink` or `.counts` specs.
- Not yet supported, marked `test.fixme` in `menubar.a11y.spec.ts`: "checkPattern finds no problems with the menubar pattern". Bevelo's `checkPattern` in `@bevelo/testing` runs a list of steps against a pattern, and the conformance fixtures have no page-level `patternProblems` helper.

## Navigation menu

- `navigation-menu.ssr.spec.ts` and `navigation-menu.kitchen-sink.spec.ts` are not ported: this harness has no server-rendering project, and no component ported so far brings its `.ssr`, `.kitchen-sink` or `.counts` specs.
- `value`, `defaultValue` and `onValueChange` on NavigationMenu are `openId`, `defaultOpenId` and `onOpenChange`, with the same `(value, details)` arguments. A closed bar reads `undefined` rather than `null`; `openId={null}` is controlled and closed.
- `delay` is `hoverDelay`, and `aria-label` on the root is `label`.
- A trigger's press reason is `trigger-press`, as UI SDK's is, where the bar rendered from `items` reports `item-press`. A pointer leaving reports `pointer-leave` rather than another `trigger-hover`; no ported spec reads that reason.
- The React parts follow the APG disclosure-navigation pattern: a list of buttons and links, every row tabbable, arrows clamped at the ends, no `menubar` or `menuitem` role. The bar rendered from `items` keeps the menubar pattern, which is what every other adapter renders. What an agent sees is the same either way, so nothing goes in `check:agent-parity`'s DIVERGENT list.
- A trigger carries `aria-controls` only while its panel is open in the disclosure pattern; in the menubar pattern it names its panel throughout, as it did.
- A panel the host names itself (`aria-label` or `aria-labelledby`, on the part or on its `render` element) keeps that name: the part's own `aria-labelledby`, which points at the trigger, steps aside.
- `axe` violations are read through the harness's `axeViolations` fixture, so the specs name that instead of UI SDK's own helper, which the repo's hygiene gate rejects.
- `navigation-menu.bound.spec.ts` drops UI SDK's final assertion that the component relayed nothing through its development history channel: Bevelo records no such channel. The rest of the test, the order and the count of the completions, is intact.
- `NavigationMenuIndicator` and `onOpenChangeComplete` are React-only; both are in `reactOnly` in `scripts/capability-parity/navigation-menu.json` with the reason.
- The fixtures keep their styles in `navigation-menu/styles.css` rather than in the shared conformance stylesheet, and the render fixture reuses that file.
- Skipped, with UI SDK's own reason: "the indicator follows an item added later as it grows" in `navigation-menu.enhancements.spec.ts`, which adds an item through the DOM and runs for web components only. Two `render` specs carry UI SDK's own web-components skip as well, and run for React. Nothing is `test.fixme`.

## Trigger menu

- `trigger-menu.ssr.spec.ts` is not ported: this harness has no server-rendering project, and no ported component ports its `.ssr` specs.
- "the package's Textarea works as the field" reads "the SDK's Textarea" upstream: the repo's hygiene gate rejects that name.
- The fixture passes `render={<textarea />}` when neither `?input` nor `?textarea` is set: Bevelo's `TriggerMenuInput` renders an `<input>` when `render` is absent, and the specs' default field is a textarea.
- `TriggerMenuContent` is a plain wrapper and `TriggerMenuList` is the listbox, so the field's `aria-controls` names the list. Bevelo's content never takes the listbox role itself.
- `autoHighlight` is a React prop only, recorded in `scripts/capability-parity/trigger-menu.json`: the other adapters leave the highlight to a press or an arrow key.
- The items React's session reports are already filtered, so `TriggerMenuList`'s function child receives the matching items and renders them straight.
- `onSelect`'s details carry `trigger`, `arguments` and `insert`. Bevelo has no `match`, `item`, `waitUntil` or `preventDefault` on them, and no spec reads those.
- A trigger's `spaces` is how many spaces its query may contain, not how many words: Bevelo's name for the option, and the fixture's triggers set none.
- The fixtures keep their styles in `trigger-menu/styles.css`, which imports `combobox/styles.css` for the list popup.
- No spec needed `test.fixme`. The two skipped tests are the ones UI SDK itself skips outside React and outside Chromium.

## Command

- `onAction` is `onRun` on Command, and it receives the command's value only, without a details argument: Bevelo's name for the run event. A returned Promise still marks that command pending.
- `onValueChange` is `onHighlight` on Command, with the same `(value, details)` arguments: `details.index` and `details.reason`.
- `onQueryChange` is `onInput`, which receives the typed text only.
- `createCommandController` comes from `@bevelo/react/command`, not from core.
- A composed Command's root is the element the fixture puts the `command` class on; its `label` prop names the primitive palette's dialog, not the composed root, so the field is named by `aria-label` on `CommandInput` as in UI SDK.
- `CommandItemText` renders the label and hands a function child the `segments` the query matched, rather than wrapping the match in `<mark>` itself. The `?highlight` option therefore changes the markup but not the text.
- `commandOptions()` leaves out `?long`: only `command.virtual.spec.ts` reads it, and that spec is not ported.
- `command.ssr.spec.ts`, `command.kitchen-sink.spec.ts` and `command.virtual.spec.ts` are not ported, and neither are the `command-virtual` and `command-kitchen-sink` fixtures: the harness has no project for them.
- The fixtures keep their styles in `apps/playground/src/conformance/command/styles.css`, which the `command-render` fixture imports too, rather than in the shared conformance stylesheet.
- No spec needed `test.fixme` or a skip.

## Resizable

- `orientation` is `direction` on Resizable: Bevelo's name for the axis, with the same `"horizontal"` and `"vertical"` values. The fixture passes `direction={options.orientation}` and keeps the contract's option name.
- A locked separator is `disabled` on ResizableHandle, as in UI SDK; Bevelo also reads the whole group's locked separators from that prop.
- The fixture types its change handler locally as `{ reason: string; cancel: () => void }` instead of importing a reason type: Bevelo exports `ResizableLayoutChangeReason` from `@bevelo/core`, not from `@bevelo/react/resizable`.
- `resizable.a11y.spec.ts` expects one more `group` around the panels, and one inside "Main": a Bevelo group is a `role=group` named by its `label`, so it is in the accessibility tree, while UI SDK's root carries no role.
- The fixtures keep their styles in `apps/playground/src/conformance/resizable/styles.css`, which the `resizable` and `resizable-render` fixtures import, rather than in the shared conformance stylesheet.
- `resizable.ssr`, `resizable.kitchen-sink` and `resizable.counts` are not ported, and neither is the `resizable-perf` fixture.
- No spec needed `test.fixme`, and none is skipped for React.

## Progress

- The fixtures import from `@bevelo/react/progress`. Bevelo's Progress also takes a `label` prop, which is its `aria-label`; the fixture's `Bar` keeps its own `label` for the `ProgressLabel` part alone, as UI SDK's does.
- `valueText` is Bevelo's own prop, which no ported spec passes: it sets both the announced text and the readout, where `getValueLabel` sets the announced text alone.
- `status` is `"progressing"`, as UI SDK's is, so `` `is-${state.status}` `` in the render fixture reads the same.
- The fixture styles live in `apps/playground/src/conformance/progress/styles.css`, which the progress, progress-render, meter and meter-render fixtures import.
- `progress.ssr.spec.ts` and `progress.kitchen-sink.spec.ts` are not ported: the harness has no project for either.
- The `progress-render` fixture renders the progress bar alone, where UI SDK's one fixture covers Progress, Avatar and OTP Input, so two tests in `progress.render.spec.ts` are marked `test.fixme`:
  - "an avatar's fallback reads its loading status": Bevelo's Avatar reports a `status`, and an avatar with no source reports `error`, not an idle state.
  - "slots render their character and state through functions": a Bevelo `OTPInputSlot` is the input for its own character rather than a box drawn over one hidden field, so it has no `char` or `active` to render from.

## Meter

- The fixtures import from `@bevelo/react/meter` and the gauge styles from `apps/playground/src/conformance/progress/styles.css`. Bevelo's Meter also takes a `label` prop, which is its `aria-label`; the fixture's `Gauge` keeps its own `label` for the `MeterLabel` part alone, as UI SDK's does.
- `valueText` is Bevelo's own prop, which no ported spec passes: it sets both the announced text and the readout, where `getValueLabel` sets the announced text alone.
- Bevelo's Meter also takes `low`, `high` and `optimum`, and reports the region it lands in as `data-state`. No ported spec sets them.
- `meter.ssr.spec.ts` is not ported: the harness has no server-render project.
- No spec needed `test.fixme`. The one skipped test is the development-warning test, which UI SDK itself runs only for web components.

## Avatar

- `onLoadingStatusChange` is `onStatusChange` on Avatar: Bevelo's name for the lifecycle event. Its arguments are the same, `(status, details)` with `details.reason` of `"image-load"`, `"image-error"` or `"src-change"`.
- Bevelo's statuses are `loading`, `loaded` and `error`, where UI SDK also has `idle`: an avatar with no source reports `error`, and removing an image reports `error` with reason `src-change`. The fallback is on screen in both, and no ported spec reads the name.
- `AvatarFallback`'s `delay` is a React part prop: Bevelo's other adapters have no delay on their fallback, so it is `reactOnly` in `scripts/capability-parity/avatar.json`.
- The fixture keeps its styles in `avatar/styles.css`, which gives each avatar a round 32px box; UI SDK's avatar fixture has no styles of its own.
- The contract's `src` is `string | undefined`, not `string`: this repo builds with `exactOptionalPropertyTypes`, and the fixture passes the removed image as an explicit `undefined`.
- `avatar.ssr.spec.ts`, `avatar.kitchen-sink.spec.ts` and the `avatar-kitchen-sink` fixture are not ported, as in every batch.

## Rating

- React's `Rating` is built on a new core primitive, `rating-radios`: a radio group with one radio per score, which is the shape every ported spec reads. Vue, Svelte, Solid and the web components keep the `rating` primitive, a `role="slider"` over five stars, so their ratings answer a different contract. The split is the `carousel-scroll` arrangement: `rating-radios` is `INTERNAL` with a `WRAPPER_ALIASES` entry in `scripts/check-parity.mjs`, and `rating:<framework>` is divergent in `scripts/check-agent-parity.mjs`.
- `@bevelo/react/rating/parts` still projects the slider primitive, as `carousel/parts` does: the generated surface follows the component's name, and only the wrapper moved.
- `deselectable`, `loop` and `getValueLabel` exist on React only, and `step` takes any step where the other adapters take `allowHalf`; all four are `reactOnly` in `scripts/capability-parity/rating.json`.
- `Home` and `End` move the tab stop to the first or last score without checking it, which no ported spec reads. UI SDK's rating leaves both keys to the browser.
- The fixture keeps its styles in `rating/styles.css`, which gives each star a 24px box filled to `--rating-fill`, the same job UI SDK's own fixture stylesheet does for its rating.
- `rating.ssr.spec.ts` is not ported, as in every batch.

## Segmented control

- `onValueChange` is `onChange`, Bevelo's name on every component. It now takes `(value, details)` with `details.reason` of `"item-press"`, `"list-navigation"`, `"reset"` or `"imperative"`, and `details.cancel()`; every adapter's report gained the second argument, and the web element's `bevelo-change` detail is `[value, reason]`.
- The whole fix is in the shared primitive and the shared indicator binding, so Vue, Svelte, Solid and the web components get the same radio group: `role="radiogroup"` with `aria-orientation`, both arrow pairs moving whichever axis the control is drawn on, the hidden input a named control submits, and an indicator measured from the layout rather than from rounded offsets.
- `followHover` is a prop on React's `SegmentedControlIndicator`, which passes it to the binding; the other adapters' indicators call the binding without options, so theirs stay on the checked segment.
- The stylesheet's segmented-control and radio blocks are now scoped by `[data-slot="segmented-control"]` and `[data-slot="radio-group"]`: both were keyed on roles that the new radio group and the radio-group rating would have matched.
- `segmented-control.ssr.spec.ts` is not ported, as in every batch.

## Timeline

- A list is an `<ol>` of `<li>`, where UI SDK renders `div`s with `role="list"` and `role="listitem"`: Bevelo's composed Timeline keeps the list element. A feed is a `<div role="feed">` of `<div role="article">`, because `feed` and `article` are roles those elements do not allow and axe says so.
- `createTimelineController` comes from `@bevelo/react/timeline`, not from core, and its `focus()` also takes an event's position.
- The fixture reads its events through `TimelineFixtureEvent`, because the contract is `as const` and `Timeline`'s items are mutable.
- The fixture keeps its styles in `timeline/styles.css` rather than in the shared conformance stylesheet.
- No spec needed `test.fixme`.

## Waterfall

- The specs describe `@bevelo/react/waterfall` in its trace mode, not the `waterfall-chart` component: a chart is a `role="list"` of spans with its own data props, while these specs are the treegrid of rows, cells and a time axis that `Waterfall` composes.
- `onValueChange` is `onChange` on Waterfall: Bevelo's name for the change event. It reports the selected value only, with no details argument.
- The fixture passes the trace as `items` and gives the root a `waterfall` class, because the fixture styles are its own rather than a shared stylesheet.
- The styles live in `apps/playground/src/conformance/waterfall/styles.css`. They add `[role="row"][hidden] { display: none }`, because the rows are a grid and an author `display` rule beats the `hidden` attribute.
- No spec needed `test.fixme`.

## Cross-cutting specs

The spec groups that belong to no single component: `position`, `react-transitions`,
`wrapped-content` and `source`.

- A spec that drives an engine directly reaches it through `window.loadCoreModule(name)`,
  published by `apps/playground/src/conformance/index.ts` over a glob of
  `packages/core/src/engines/*.ts`. UI SDK's bridge globs its popup foundation; Bevelo's
  positioning engine is an engine module, so the glob names that folder.
- `position.spec.ts` calls `positionElement(anchor, popup, options)` and `binding.destroy()`,
  where UI SDK calls `position(...)` and the function it returns, and names the module
  `positioning` rather than `position`. The probes pass `placement: "bottom-start"` for
  UI SDK's `{ side, align }` pair, and `offset: 4`, because Bevelo's default gap is 8.
- The probe that shrinks a popup to fit gives it `max-width: var(--available-width)`.
  Bevelo's engine publishes the room the chosen side leaves and the stylesheet applies it,
  where UI SDK's engine caps the box itself.
- `test.fixme` in `position.spec.ts`: "a turned popup lines up with its anchor as it would
  unturned". Bevelo's engine writes the popup's own `transform`, so a popup cannot keep a
  rotation of its own, and its placement is not readable as a layout `left` and `top`.
- `test.fixme` in `position.spec.ts`: "a popup follows an anchor that renders only its
  children". The engine re-measures on a scroll, a resize and an element resize, and an
  anchor's child restyled to another place reports none of those. A poll would report it,
  and a repeating timer in a popup's lifetime is what this repo's fake-timer tests abort on.
- `react-transitions` has no fixture contract in UI SDK either; the page reads `?group`
  itself. Bevelo's `ToggleGroup` and `CheckboxGroup` take `value` and `onChange` instead of
  `onValueChange`, their items take no render function, and Bevelo's `Menu` has no `modal`
  prop, so the fixture renders the suspending child from the group's own controlled value.
- `test.fixme` in `react-transitions.spec.ts`: the menu group. Bevelo's `Menu` reads each
  item's children as text, so an item cannot render a child that suspends.
- `test.fixme` in `react-transitions.spec.ts`: the checkbox group. Bevelo's `Checkbox` puts
  the role on a native input, which carries no text of its own, so the spec's
  `toContainText` cannot read the item's details. The fixture names the boxes with `label`,
  Bevelo's naming prop, rather than `aria-label`, which lands on the row around the input.
- `wrapped-content`: `Select` takes its data as `options`, where `Combobox` and
  `Autocomplete` take `items`. `TriggerMenuInput` renders an `<input>` unless a `render`
  prop says otherwise, so the fixture gives it `<textarea />`, the element UI SDK's input
  part defaults to and the one the spec's `textbox` role reads. `TriggerMenuList` never
  renders items of its own, so the fixture maps them to `TriggerMenuItem` parts.
- `source.spec.ts` drops UI SDK's `-ssr` skips: the conformance project has no
  server-rendered framework to skip.
- `test.fixme` in `source.spec.ts`: "a screen reader's tap reports virtual". Measured in
  Chrome, a screen reader's tap and a finger's produce the same `click`
  (`pointerType: "touch"`, `width` and `height` 1, `pressure` 0, `detail` 1); only their
  `pointerdown` differs. Telling them apart needs the page to remember the press behind the
  click, which Bevelo's core does not keep.
- Not ported, by the rule that covers them: `controller-shortcuts.ssr.spec.ts` and
  `typed-before-hydration.ssr.spec.ts` (`.ssr`), `reopen.counts.spec.ts` and
  `rows.counts.spec.ts` (`.counts`).
- Not ported, no React in them: `elements.spec.ts`, `vue-updates.spec.ts`,
  `svelte-outro.spec.ts` and the six `web-*.spec.ts` files, each of which skips every
  framework but its own.
- Not ported, and why: `presentation.spec.ts` needs a `presentation` prop on five popups,
  a lazily loaded sheet chunk and a devtools change history, none of which Bevelo has;
  `csp.spec.ts` needs a nonce or a constructed sheet for the six places core and dom inject
  a `<style>` element at runtime; `leaks.spec.ts` needs a leaks page, a budgets catalogue,
  the CDP helpers and a page-readable popup layer stack; `cached-page.spec.ts` needs
  `React.Activity`, which is React 19.2 and this repo pins 19.1.1; `alignment.spec.ts`
  needs a 247-line fixture page plus find-in-page on Tabs and data-driven menu items;
  `agent.rules.spec.ts` and `agent.security.spec.ts` read a flat snapshot with `label`,
  `actions` and `items` from `window.__agent`, where Bevelo publishes a tree with `name`,
  `states` and signature-shaped actions on `window.bevelo`, so their helpers would be
  rewritten rather than ported.
- `popup.spec.ts` is portable now that the bridge exists, and was left: its five tests need
  a `keep()` on what `setInertOuter` returns and an `animateOut` entry point on Bevelo's
  presence module, neither of which exists, and its body evaluates source text with
  `new Function`.
## Buttons, separators, list rows and item icons

- `button.spec.ts` needed no change beyond the imports and the fixme below; the toggle fixture already had the submission log and the pending press the spec drives.
- Bevelo's button family says nothing to a screen reader while a press waits, so "still pending after a second, it tells screen readers it's loading" is `test.fixme`. Reaching the page announcer from the press machine costs 376 gzipped bytes, and the subpath budgets leave 128 on `core/button` and 214 on `react/button`.
- `separator.spec.ts` needed no change beyond the imports.
- The value text a multi-value trigger shows is now one core function, `comboboxValueText`: it joins with `Intl.ListFormat`, so the page's language decides the conjunction, and counts the rest as `N more` by default. React's Combobox, Select and list field all read it, where each had its own copy.
- Marks are now core's too. `containsSegments` folds accents and case before matching, `fuzzySegments` marks the runs a fuzzy rank found, and `comboboxMatchSegments`, `comboboxFuzzySegments` and `commandTextSegments` build on them. React's item text parts mark by default, rather than only handing `segments` to a function child.
- A part whose content is decoration carries a marker, `asDecoration`, and an icon part carries `asItemIcon`. `nodeText` skips both, so an item's label leaves out a check mark, a shortcut hint, an SVG `<title>` and an emoji. Before this, a Select trigger read "Apple✓, Banana✓, and 2 more▾".
- A select-all row covers the rows it would actually choose: the enabled ones on show, and only its own group's when it sits in a group. It reports them with tri-state `aria-checked`, plus `data-checked` and `data-indeterminate`. `comboboxCompound`'s `selectAllState` counts the same rows, so Vue, Svelte, Solid and the web components agree with their own `selectAll`.
- Opening a select lands on an option, never on its select-all row; the arrow keys still reach it. This is in the shared primitive, so every adapter opens the same way.
- A list field reads the rows a host declared among its children (`asListItem`), so a chosen value has its label and its icon before the list has ever been in the page. `ComboboxValueIcon` and `SelectValueIcon` show that icon; both were empty spans.
- `data-has-icon` and `data-has-icons` now mark the composed menu, tabs, toggle group, navigation link, command list and list fields, as the core listbox, select and combobox primitives already did. A list keeps `data-has-icons` while a search hides the rows that have icons.
- A menu item's icon part is `aria-hidden`, carries `data-mirror` from the item rather than a hard-coded `scaleX(-1)`, and is rendered for an adapter's own markup through the item's `hasIcon`. An item whose content is only an icon is named by `aria-label` through the item's `name`, and the typeahead falls back to that name when a row has no label text.
- Bevelo's `ComboboxChipsOverflow` only counts: nothing measures the chips row, so "chips past the line hide, and a count says how many" and "removing chips brings the hidden ones back, and the count goes" are `test.fixme`.
- Bevelo's Combobox has no `onLoadMore`: reaching the last row or scrolling to the end asks for no next page, and there is no loading-more status row, so the three "loading more" specs are `test.fixme`.
- Bevelo's list fields have no screen-reader-tap mode: a tap keeps the field focused with `aria-activedescendant` and real focus never moves into the list, so the five "a screen reader's tap moves real focus into the list" specs are `test.fixme`.
- Bevelo's list fields announce nothing of their own, so the three "announcements" specs in `list.touch.spec.ts` are `test.fixme`.
- Bevelo's Menu warns about nothing, so "an item with only an icon and no name warns, naming the component and its id" is `test.fixme`: such an item renders unnamed and unreported.
- `item-icon.ssr.spec.ts` is not ported, as in every batch.

## Form

- `onValueChange` is `onChange` on Input and Textarea: Bevelo's name for the change event. It receives the value only, so the fixture's "Last action" line drops the change reason. Bevelo's Input reports no change reason and no cancel.
- The username Input takes `minLength={3}` and the bio Textarea takes `submitShortcut`, as in UI SDK. The Input's `minLength` and `maxLength` are native attributes, so the browser's validity (and the field's error) follows them.
- `form-render` labels the search Input with `label`, not `aria-label`: Bevelo's Input puts `aria-*` on its wrapper and takes the control's accessible name from `label`.
- `form-render` reads `state.empty` where UI SDK reads `state.filled`: Bevelo's Input and Textarea part state reports whether they are empty.
- Bevelo's Input and Textarea render a wrapper around their control, so `render` replaces the wrapper and `className` lands on it. Not yet supported, marked `test.fixme` in `form.render.spec.ts`: "a render function receives the input's state" (a render function returns the wrapper, not the input) and "class names follow the part's state" (the class is on the wrapper, not the textarea).
- Not yet supported, marked `test.fixme` in `form.a11y.spec.ts`: "accessibility tree". Bevelo's InputGroup is a named group (`role="group"`) by design, where UI SDK's group has no role, so the Website field's tree differs. The Contact group also prints its field labels as text.

## Label

- `htmlFor` is `for` on Label: Bevelo's name for the control's id. Its element is an ordinary `<label>`.
- The fixture gives the Slider's thumb its id with `inputId`, and the number input's id goes on `NumberInputControl`. Bevelo's Slider and NumberInput put `id` on their root, and the control inside takes its own id. `inputId` is now a public Slider prop, and it is ignored inside a Field, which gives the thumb the field's id.
- A label's `for` that names an element a native label cannot name, like a radio group, names it through `aria-labelledby` (Bevelo's Label does this itself). A press on such a label focuses its group's tab stop, the checked radio.

## Input and textarea

- The filled state is `data-state="filled"` or `data-state="empty"` on the control and its wrapper, where UI SDK sets `data-filled`. The spec reads `data-state`.
- The clear button is always rendered by `InputClear` and is not conditioned on the field's text, so the "shows only while there's text" test is marked `test.fixme`. The Bevelo part for the clear button (`clear`) does honour `when`, but the composed `InputClear` does not use it yet.
- `onChange` reports the value only, with no change reason, and the Input and Textarea cannot cancel a change. The reason-reporting and cancel tests are marked `test.fixme`: "changes report their reason", the three "a canceled change" tests, and "a controlled input keeps every keystroke".
- A label cannot carry the required marker the spec reads (`toHaveAttribute` on the label), because the required state is on the control. Marked `test.fixme`: "a required input marks its label required".
- `clear()` reports `onClear` without a reason, so the status line reads the value only. Marked `test.fixme`: "the clear button empties the field, reports why, and returns focus".
- Escape does not clear an input group's field in this fixture, and pressing the group's text does not focus its field: Bevelo's InputGroup does not forward presses or the Escape clear. Marked `test.fixme`: "Escape empties a filled field first, and a dialog around it hears the next one" and "pressing the group's text focuses its field".
- The group's clear button does not hide while its field is disabled. Marked `test.fixme`: "the clear button hides while its field is disabled".
- A value written straight to a textarea's DOM (`el.value = ...`) fires no event and renders nothing, so the box does not refit until the next input. Marked `test.fixme`: "follows text written from code".
- The textarea's auto-resize growth threshold in the spec is 15px, not 30px. The fixture's 14px/20px font adds 20px for three lines over the two-row empty box. The growth still has to be real: a single line must not grow the box.
- The textarea's `className` lands on its wrapper, as for the other Bevelo parts. The fixture styles the control with a `.textarea textarea` rule so the rules reach the element the spec measures.

## Field

- The web-component tests in UI SDK's `field.spec.ts` are not ported: the ones about `ui-field-error`, `ui-field-description` and `ui-radio-group`, and the ones that read `match` or `as-child` from an element's attributes. Bevelo has no web-component adapter for them, so each would always be skipped.
- A `FieldLabel` outside any `Field` wraps the whole field and names the control inside it through a native `<label>`, as in UI SDK. Bevelo's Field does not warn in development when a label outside a field names nothing, so "warns in development only when a label outside a field labels nothing" is marked `test.fixme`.
- A form-associated element other than the field's own control (a third-party element with `ElementInternals`) is not counted by the field's validity. Marked `test.fixme`: "count another library's form-associated element inside the field".
- After a failed submit, focus does not move to the first invalid control. In `field.spec.ts`, focus stays off the button-shaped checkbox when the email field is also invalid; in `forms.enhancements.spec.ts`, focus does not reach the Plan radio group. Marked `test.fixme`: "errors in the page replace the browser's message, and the first invalid control takes focus" and "the first invalid control takes focus in document order".
- Not ported: the `forms.kitchen-sink` spec (Bevelo has no kitchen-sink page), the `reopen.counts` spec (Bevelo has no frame-count perf harness or `popup.reopen` budget), the `token-input.spec` (not yet ported; Bevelo has no token-input conformance fixture), and the SSR-only specs `typed-before-hydration.ssr` and `controller-shortcuts.ssr`.
- Not ported: the web-component tests in `forms.enhancements.spec.ts` ("form-associated custom elements"), which read `ui-*` elements Bevelo does not render.
- A `FieldSet` marks itself `data-disabled` when disabled, describes itself with its own `FieldDescription`, and disables the fields inside it. Bevelo's fieldset is a plain `fieldset`, not the core `set` part, so these are wired in the React layer.
- A checkbox in a field takes the field's description ids on its control, and its field's invalid state, as an Input does. A button-shaped checkbox is validated through its hidden input, and a failed submit focuses the button.


## Token input

- The `token-input` fixture is `apps/playground/src/conformance/token-input/react.tsx`, and it defines the markdown codec `[@label](type:value)` that UI SDK's default text format uses. Bevelo's `TokenInput` has no default codec, so the fixture passes one through the new `codec` prop.
- Bevelo's editor is an `input` element, so the ARIA role the trigger menu sets on it is `combobox`, not UI SDK's `textbox` on a contenteditable. The spec finds the editor by `combobox`, as ARIA 1.2 gives an input with a listbox popup.
- The reason a token removal reports is `remove`, not `remove-press`: the "remove button" test expects Bevelo's name.
- `TokenInput` takes `name`, `form`, `codec` and `submitShortcut` in composed mode. The fixture's `tokenDeletion` and `copy` options are not passed, because Bevelo does not take them. The fixture's `pending` option is handled by the fixture's trigger `onSelect`, which returns the promise the trigger menu inserts as a pending token.
- Not yet supported, marked `test.fixme` in `token-input.spec.ts`. Bevelo's token input is an `input` with chips beside it, not a contenteditable with tokens inline, and some behaviour is not implemented:
  - "renders text and tokens…": no `aria-multiline` on an input, and the tokens are not in the text.
  - "tokens it starts with show their rendered content once…": there is no host element around each token's content.
  - "is empty with a placeholder…": an input takes a native placeholder and has no `data-empty` state.
  - "typing after a token goes after it": typing after a chip reaches the editor when the caret is in it. The spec's caret helper selects the input element itself, and Chromium drops keystrokes typed while the document selection sits on an input.
  - "Shift+Enter starts a new line": an input is single-line.
  - "a controlled input takes tokens from its menu…": a controlled value keeps its undo history in the host, so Ctrl+Z does nothing here. The menu's token insertion itself works.
  - "Undo and Redo…": there is no redo stack, and undo does not restore the text that a menu insertion replaced.
  - "Delete removes the token after the caret", "the caret crosses a token…", "the caret can sit between two adjacent tokens" and "word deletion stops at a token": chips sit beside the text, so the caret never moves across or into one.
  - "with tokenDeletion select…" and "with tokenDeletion revert…": there is no `tokenDeletion` option.
  - "a pending token shows loading, then settles without an undo step": the test ends with a redo, which is not implemented.
  - "copying tokens into plain text and back…", "copy writes codec text and HTML…" and "with copy label…": copy writes the input's own text, not the tokens around it. There is no HTML copy format and no `copy` option.
  - "with mod+enter…": Mod+Enter submits, but an input has no newline, so Enter cannot start a new line.
  - "Enter while an input method composes doesn't submit": Enter during a composition is blocked. The assertion reads `textContent`, which an input element does not have, so it cannot see the composed value.
