import { headingsOf, parseMarkdown, textOf } from "../lib/markdown";
import type { Block } from "../lib/markdown";

/**
 * The written guides: the parts of the documentation that cannot be derived
 * from the registry, because they are decisions rather than facts about one
 * component.
 *
 * Ported from the reference docs' content/docs/guides (MDX, rendered by
 * fumadocs) and from this app's previous src/guides.tsx, which held the same
 * prose as JSX. The prose is unchanged; the format is markdown now, parsed by
 * lib/markdown.ts — the same parser the Changelog page runs on CHANGELOG.md —
 * so a guide is content rather than a React tree. Every slug is the one it had
 * before, because llms.txt and every existing link are written in terms of them.
 *
 * Each guide is data, not a page, so the nav, the routes, the search index and
 * the previous/next links all read one list and cannot disagree about what
 * exists.
 */

/** One guide, as authored markdown. */
export interface Guide {
  /** URL fragment after #guides/. Stable: it is what llms.txt links to. */
  readonly slug: string;
  readonly title: string;
  /** One line for the nav and the list, no marketing. */
  readonly summary: string;
  /** The guide itself, in the markdown subset lib/markdown.ts parses. */
  readonly markdown: string;
}

const gettingStarted = `The kit is a pnpm workspace. Install it, then depend on the kernel and on one adapter: the kernel owns the components, an adapter places them in a host.

\`\`\`bash
pnpm install
# a React host
pnpm add @ui-kit/core @ui-kit/react
# or a custom-element host
pnpm add @ui-kit/core @ui-kit/web
\`\`\`

### Two ways to use a component

The component can own its DOM, or your markup can keep the DOM and the kit can supply the behaviour. These are deliberately not one API: a component renders a description tree and patches it, while the attaching layer never creates, moves or removes a node.

**Own the DOM.** Import the component from the adapter and pass props. The adapter places a container; the component creates its element inside it on mount and patches that element from then on.

\`\`\`tsx
import { Button, Slider } from "@ui-kit/react";

<Button label="Save" onPress={(_event, details) => save(details.source)} />
<Slider defaultValue={30} step={5} onInput={(value) => console.log(value)} />
\`\`\`

**Keep the DOM.** Mark up the page you already have, then hand the root to the attaching layer. It writes roles, ids and state attributes, adds delegated listeners, and restores every attribute it wrote on \`dispose()\`.

\`\`\`hmtl
<div data-tabs>
  <div>
    <button data-tab data-value="a">Account</button>
    <button data-tab data-value="b">Billing</button>
  </div>
  <section data-tab-panel data-value="a">…</section>
  <section data-tab-panel data-value="b">…</section>
</div>
\`\`\`

\`\`\`ts
import { attach, attachedTabs } from "@ui-kit/core";

const handle = attach(attachedTabs, { root: document.querySelector("[data-tabs]")! });
handle.update({ defaultValue: "a" });
// later: handle.dispose() puts every attribute back
\`\`\`

Reach for the component when the kit should own the markup; reach for attaching when the markup already exists (a static page, server output, a framework template) and only the behaviour is missing. Both paths run the same keyboard and ARIA rules, because both add attributes rather than styles.

The stylesheet is a package too: \`@ui-kit/styles\` ships design tokens and a base layer written against the attributes the components set. It is a starting point, not a requirement — see [Styling](#guides/styling).`;

const usingReact = `The wrapper never re-implements behaviour: it places the component's element and forwards props. Where the schema takes content it accepts JSX, and where the schema names a callback the wrapper offers the DOM event name as an alias. Import from the barrel when you use many components, or from the component's own subpath when you want only that wrapper and its props type.

\`\`\`tsx
import { Button } from "@ui-kit/react";
import type { ButtonProps } from "@ui-kit/react";

// the same component, and only what the button needs
import { Button } from "@ui-kit/react/button";
import type { ButtonProps } from "@ui-kit/react/button";

const save: ButtonProps = { label: "Save", onClick: () => saveIt() };
<Button {...save} />
\`\`\`

### Event aliases

The schema names callbacks the way the kit thinks about them, and the wrapper offers the React name as an alias of the same type: \`onClick\` runs \`onPress\`, \`onChange\` runs a value callback such as \`onValueChange\` or \`onCheckedChange\`. Pass either, or pass both — the React name wins and the schema name is ignored, so one press can never call two handlers.

\`\`\`tsx
<Button onPress={run} />   // the kit's name
<Button onClick={run} />   // the same handler type
<Slider onChange={setLevel} /> // onValueChange

// both: onClick runs, onPress is ignored
<Button onPress={one} onClick={two} />
\`\`\`

### JSX children, and the one thing that cannot be converted

Components that take content accept JSX and convert it to the description tree the renderer owns. Text, DOM elements, nested elements and their handlers survive; a React component does not. The kit's renderer builds and patches its own DOM, so a function component would have no node to mount into. Render it next to the kit component instead.

\`\`\`tsx
<Dialog open={open}>
  <p>Delete <strong>this project</strong>?</p>
</Dialog>

// refused: "Button" is a React component
<Dialog><Button label="Delete" /></Dialog>
\`\`\`

### Compound parts, and the data-driven wrappers

Menu, Popover, Dialog and Tooltip each have a compound surface: a root, a trigger and the panel's parts. The content parts are markers the root reads once, not a second DOM tree; the trigger is the host's own element (for Menu, the one button the kit renders). Each of the four also keeps its data-driven wrapper for the same behaviour described by props and data, which suits server output or a command list built from state.

\`\`\`tsx
<Menu onAction={run}>
  <MenuTrigger>File</MenuTrigger>
  <MenuContent>
    <MenuItem value="save" shortcut="Ctrl+S">Save</MenuItem>
  </MenuContent>
</Menu>

<MenuData items={commands} anchor={() => trigger.current} onSelect={run} />
\`\`\`

### ButtonGroup or ToggleGroup?

ButtonGroup is a name and a layout: it renders a labelled \`role=group\`, does not move focus and holds no state. ToggleGroup is a control: one tab stop, arrow keys, a list of pressed values. Group plain actions with ButtonGroup; when the buttons are on/off, use ToggleGroup.

### Controlled or uncontrolled

An overlay or input is uncontrolled by default: it keeps its own value and reports changes through its callback. Pass the value prop (\`open\`, \`value\`, \`checked\`) and that prop becomes the truth — the component reports every request but renders only what you pass back, so a handler that ignores the prop's write freezes it.`;

const keyboardAndFocus = `Every component follows the keyboard contract of its WAI-ARIA APG pattern. The rules shared by all of them are below; each component page lists its own keys, generated from the same registry that ships the examples.

### Roving tabindex: one tab stop per group

A role that owns items (tablist, menu, listbox, tree, toolbar, grid) is a single stop in the page's tab order. Exactly one item has \`tabindex="0"\`; the others have \`tabindex="-1"\`. Arrow keys move focus and move the \`0\` with it, so the next \`Tab\` leaves the group entirely instead of walking through forty options.

- \`Arrow\` moves one item along the group's orientation; in a horizontal group \`ArrowUp\` and \`ArrowDown\` are left to the page.
- \`Home\` and \`End\` go to the first and last item; a grid also uses \`PageUp\` and \`PageDown\`.
- Disabled items are skipped, not focusable-but-dead.
- Selection and focus are separate: moving focus does not select unless the pattern says it does (tabs with automatic activation, for example).

### Dismissal belongs to the top layer

An overlay never decides whether it is the innermost one. The platform layer keeps a stack, and \`Escape\` is answered once, by the top entry — so a dialog over a menu closes the dialog, not both. The listener is on the bubble phase, so a focused control inside the top layer can handle \`Escape\` first and prevent it from closing the layer.

Outside presses work the same way: a dismissal is bound to the subtree that owns it, and a handler may decline by returning \`false\`, in which case the press continues to whatever the user aimed at. A modal layer makes the rest of the page inert and locks page scroll while open; releasing it restores exactly what it changed, and focus returns to the element that opened it.

The attaching layer follows the same rules on host markup: it writes \`aria-*\` and \`data-*\`, adds delegated listeners, and keeps no node references across \`update()\`, so a host that appends an item is picked up on the next refresh.`;

const styling = `The attributes are the API. A component puts its state in \`aria-*\` and \`data-*\` attributes and never in class names, so a stylesheet — yours or \`@ui-kit/styles\` — can select on exactly the state the behaviour is in.

\`\`\`css
[data-state="pending"] { opacity: 0.7; cursor: progress; }
[role="tab"][aria-selected="true"] { font-weight: 600; }
input[aria-invalid="true"] { border-color: var(--danger); }
[role="region"][data-state="open"] { display: block; }
\`\`\`

The attributes worth knowing, in the order a stylesheet usually needs them:

- \`data-state\` — the interaction state the machine is in (\`open\` and \`closed\`, \`pending\`, \`active\` and \`inactive\`, \`empty\` and \`filled\`). \`data-disabled\`, \`data-orientation\`, \`data-invalid\`, \`data-required\` and \`data-readonly\` follow the same idea. The boolean ones are present-and-empty when true, so select \`[data-disabled]\`, not \`[data-disabled="true"]\`.
- \`aria-expanded\`, \`aria-selected\`, \`aria-checked\`, \`aria-pressed\`, \`aria-invalid\`, \`aria-busy\` — the ARIA contract doubles as the styling hook, so what a screen reader hears and what you style can never disagree.
- \`data-part\` on the structural sub-elements (\`input\`, \`list\`, \`item\`, \`panel\`), so a rule can name a part without depending on the tag a component happened to choose; \`data-value\` carries the item's value where one exists.

### Tokens

\`@ui-kit/styles\` exports \`tokens.css\` (colour, spacing, radius, type, motion as CSS custom properties), \`base.css\` (the look of every component, written against the attributes above) and \`index.css\` (both). Import the two separately when you want the tokens without our base layer, which is the common case for a host with its own design language.

### Theming

The tokens have light and dark values. \`prefers-color-scheme\` picks one by default; \`data-theme="light"\` or \`data-theme="dark"\` on the html element pins one. That is what this site's header toggle writes, and its own CSS variables instead of the package's — a docs page has to work without installing the stylesheet it is describing.

Reduced motion is a media query, not a prop: transitions and keyframes are dropped under \`prefers-reduced-motion: reduce\`. Colour is never the only signal for state — every state that is visible also has an attribute a test can read.`;

const serverRendering = `Be exact about what the kit promises, because the two halves of the story are different. Components create their DOM on mount: \`defineComponent\` returns an instance whose element exists once the adapter mounts it. There is no server-side renderer that turns a component into HTML, and this release does not claim one.

What is serialisable is the **description**: a view returns a plain \`{ tag, attrs, children }\` tree with no functions except event handlers. A host that wants server markup can write that tree out as HTML itself and mount the component into the same element on the client — the component builds its own DOM there rather than adopting the string, so this is replacement, not hydration. Nothing in the tree is a live node or a class instance.

### What the docs site does

This documentation mounts every example live: a component page runs each example's real code, so the first paint of an example is the component and it is interactive immediately. There is no static/live switch, because there is nothing to switch to.

The build still prerenders every example — \`examples/scripts/prerender.mjs\` mounts each one in jsdom and serialises the markup into \`apps/docs/src/prerendered.json\` — but that file is a fallback, not a mode: if an example throws while mounting, its error boundary shows the snapshot for that id instead of an empty stage. The snapshot is also what a reader without JavaScript would see if this app were server-rendered; it is not, so a no-JS reader of the docs gets the app's empty shell, and the snapshot is a build artefact rather than a second renderer.

That snapshot has limits worth stating:

- It is not hydration. The snapshot and the live mount are separate renders: the live branch builds a fresh instance rather than adopting the markup, and the snapshot never gains behaviour, even when it is shown as the fallback.
- Only the initial state is captured. Anything that needs measurement, a real layout or an event — a virtual list's window, a popover's position, an open dialog — is in its pre-interaction state in the snapshot.
- An example that throws when run in jsdom is skipped, listed by the prerender script, and falls back to rendering live in the browser.
- Generated ids are stable only while the id source is: pass the \`id\` prop when a server render and a client mount must agree on ids.

So: the kit is client-mounted by design, a description tree is serialisable, and prerendering is a documentation build step rather than a public SSR API. Treat the second as true and the third as a demo of the first.`;

const accessibility = `Accessibility is asserted, not assumed. Each component follows a WAI-ARIA Authoring Practices pattern where one exists; the component page names the pattern and lists the keyboard interactions as a table, both taken from the registry entry that ships with the examples. A component cannot ship examples without stating how it is operated.

### What the tests check

- Roles, states and properties are asserted as attributes — the same values a screen reader reads and a test can compare, so a missing \`aria-expanded\` fails CI.
- Keyboard behaviour is tested through real events: arrows, \`Home\` and \`End\`, \`Escape\`, \`Tab\` boundaries, and that a disabled item is skipped.
- Focus ownership is tested: an overlay remembers the element that opened it, returns focus on close, and a modal makes the rest of the page inert and restores it exactly.
- Live announcements go through the platform layer's polite and assertive regions; a component does not create its own.

### What the audit found

Writing an example for every component was the most effective audit the kit has had: \`docs/COMPONENT-BUGS.md\` records every finding, from a slider whose arrow keys ignored \`dir\` to a menubar whose \`Escape\` only worked while focus was in the bar, with what was fixed and what is now an explicit contract. Read it before assuming a behaviour is an accident.

Two honest limits. There is no automated axe run in the suite: the assertions are the ARIA contract written by hand, component by component, which catches a wrong attribute but not a contrast ratio. And the kit cannot make a host's own markup accessible — if you write your own DOM, either mark it up for the attaching layer's contract or let the component own it.`;

/** The guides, in reading order. The sidebar, the search index and llms.txt all read this list. */
export const guides: readonly Guide[] = [
  { slug: "getting-started", title: "Getting started", summary: "Install the packages, and choose between a component that owns its DOM and an attaching layer over yours.", markdown: gettingStarted },
  { slug: "using-react", title: "Using it from React", summary: "The barrel or a subpath, event aliases, JSX content, compound overlays, and which grouping component to use.", markdown: usingReact },
  { slug: "keyboard-and-focus", title: "Keyboard and focus model", summary: "One tab stop per group, roving tabindex, and why Escape is answered by the top layer only.", markdown: keyboardAndFocus },
  { slug: "styling", title: "Styling", summary: "The attributes are the API; tokens and a base layer come from @ui-kit/styles, theming from data-theme.", markdown: styling },
  { slug: "server-rendering", title: "Server rendering and prerendering", summary: "Components mount in the browser, description trees serialise, and the docs prerender examples as a build step.", markdown: serverRendering },
  { slug: "accessibility", title: "Accessibility", summary: "The APG patterns behind the components, what the tests assert, and what the audit documented.", markdown: accessibility },
];

const parsed = new Map<string, readonly Block[]>();

/**
 * A guide's blocks. Parsed once and kept: the guides are module-level constants,
 * so the same document is opened many times and nothing in it changes.
 */
export function guideBlocks(guide: Guide): readonly Block[] {
  const found = parsed.get(guide.slug);
  if (found !== undefined) {
    return found;
  }
  const blocks = parseMarkdown(guide.markdown);
  parsed.set(guide.slug, blocks);
  return blocks;
}

/** A guide's headings, for the table of contents. */
export function guideHeadings(guide: Guide): ReturnType<typeof headingsOf> {
  return headingsOf(guideBlocks(guide));
}

/** A guide's prose as plain lines, for the search index. */
export function guideText(guide: Guide): string[] {
  return textOf(guideBlocks(guide));
}

/** One guide by its slug. */
export function guideBySlug(slug: string): Guide | undefined {
  return guides.find((guide) => guide.slug === slug);
}
