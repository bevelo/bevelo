import type { ReactNode } from "react";

/**
 * The written guides: the parts of the documentation that cannot be derived
 * from the registry, because they are decisions rather than facts about one
 * component. Everything a component can say about itself (description, examples,
 * keyboard table, prop schema) is generated; only the prose below is authored.
 *
 * Each guide is data, not a page, so the nav, the routes and llms.txt can all
 * read the same list and none of them can disagree about what exists.
 */
export interface Guide {
  /** URL fragment after `#guides/`. Stable: it is what llms.txt links to. */
  slug: string;
  title: string;
  /** One line for the nav and the list, no marketing. */
  summary: string;
  /** The guide itself. Plain JSX: headings, paragraphs, lists and code. */
  body: ReactNode;
}

function GettingStarted() {
  return (
    <>
      <p>
        The kit is a pnpm workspace. Install it, then depend on the kernel and on one adapter: the
        kernel owns the components, an adapter places them in a host.
      </p>
      <pre>
        <code>{`pnpm install
# a React host
pnpm add @ui-kit/core @ui-kit/react
# or a custom-element host
pnpm add @ui-kit/core @ui-kit/web`}</code>
      </pre>
      <h3>Two ways to use a component</h3>
      <p>
        The component can own its DOM, or your markup can keep the DOM and the kit can supply the
        behaviour. These are deliberately not one API: a component renders a description tree and
        patches it, while the attaching layer never creates, moves or removes a node.
      </p>
      <p>
        <strong>Own the DOM.</strong> Import the component from the adapter and pass props. The
        adapter places a container; the component creates its element inside it on mount and patches
        that element from then on.
      </p>
      <pre>
        <code>{`import { Button, Slider } from "@ui-kit/react";

<Button label="Save" onPress={(_event, details) => save(details.source)} />
<Slider defaultValue={30} step={5} onInput={(value) => console.log(value)} />`}</code>
      </pre>
      <p>
        <strong>Keep the DOM.</strong> Mark up the page you already have, then hand the root to the
        attaching layer. It writes roles, ids and state attributes, adds delegated listeners, and
        restores every attribute it wrote on <code>dispose()</code>.
      </p>
      <pre>
        <code>{`<div data-tabs>
  <div>
    <button data-tab data-value="a">Account</button>
    <button data-tab data-value="b">Billing</button>
  </div>
  <section data-tab-panel data-value="a">…</section>
  <section data-tab-panel data-value="b">…</section>
</div>

import { attach, attachedTabs } from "@ui-kit/core";

const handle = attach(attachedTabs, { root: document.querySelector("[data-tabs]")! });
handle.update({ defaultValue: "a" });
// later: handle.dispose() puts every attribute back`}</code>
      </pre>
      <p>
        Reach for the component when the kit should own the markup; reach for attaching when the
        markup already exists (a static page, server output, a framework template) and only the
        behaviour is missing. Both paths run the same keyboard and ARIA rules, because both add
        attributes rather than styles.
      </p>
      <p>
        The stylesheet is a package too: <code>@ui-kit/styles</code> ships design tokens and a base
        layer written against the attributes the components set. It is a starting point, not a
        requirement — see <a href="#guides/styling">Styling</a>.
      </p>
    </>
  );
}

function UsingFromReact() {
  return (
    <>
      <p>
        The wrapper never re-implements behaviour: it places the component's element and forwards
        props. Where the schema takes content it accepts JSX, and where the schema names a callback
        the wrapper offers the DOM event name as an alias. Import from the barrel when you use many
        components, or from the component's own subpath when you want only that wrapper and its props
        type.
      </p>
      <pre>
        <code>{`import { Button } from "@ui-kit/react";
import type { ButtonProps } from "@ui-kit/react";

// the same component, and only what the button needs
import { Button } from "@ui-kit/react/button";
import type { ButtonProps } from "@ui-kit/react/button";

const save: ButtonProps = { label: "Save", onClick: () => saveIt() };
<Button {...save} />`}</code>
      </pre>
      <h3>Event aliases</h3>
      <p>
        The schema names callbacks the way the kit thinks about them, and the wrapper offers the
        React name as an alias of the same type: <code>onClick</code> runs <code>onPress</code>,{" "}
        <code>onChange</code> runs a value callback such as <code>onValueChange</code> or{" "}
        <code>onCheckedChange</code>. Pass either, or pass both — the React name wins and the schema
        name is ignored, so one press can never call two handlers.
      </p>
      <pre>
        <code>{`<Button onPress={run} />   // the kit's name
<Button onClick={run} />   // the same handler type
<Slider onChange={setLevel} /> // onValueChange

// both: onClick runs, onPress is ignored
<Button onPress={one} onClick={two} />`}</code>
      </pre>
      <h3>JSX children, and the one thing that cannot be converted</h3>
      <p>
        Components that take content accept JSX and convert it to the description tree the renderer
        owns. Text, DOM elements, nested elements and their handlers survive; a React component does
        not. The kit's renderer builds and patches its own DOM, so a function component would have no
        node to mount into. Render it next to the kit component instead.
      </p>
      <pre>
        <code>{`<Dialog open={open}>
  <p>Delete <strong>this project</strong>?</p>
</Dialog>

// refused: "Button" is a React component
<Dialog><Button label="Delete" /></Dialog>`}</code>
      </pre>
      <h3>Compound parts, and the data-driven wrappers</h3>
      <p>
        Menu, Popover, Dialog and Tooltip each have a compound surface: a root, a trigger and the
        panel's parts. The content parts are markers the root reads once, not a second DOM tree; the
        trigger is the host's own element (for Menu, the one button the kit renders). Each of the
        four also keeps its data-driven wrapper — <code>MenuData</code>, <code>PopoverData</code>,{" "}
        <code>DialogData</code>, <code>TooltipData</code> — for the same behaviour described by props
        and data, which suits server output or a command list built from state.
      </p>
      <pre>
        <code>{`<Menu onAction={run}>
  <MenuTrigger>File</MenuTrigger>
  <MenuContent>
    <MenuItem value="save" shortcut="Ctrl+S">Save</MenuItem>
  </MenuContent>
</Menu>

<MenuData items={commands} anchor={() => trigger.current} onSelect={run} />`}</code>
      </pre>
      <h3>ButtonGroup or ToggleGroup?</h3>
      <p>
        ButtonGroup is a name and a layout: it renders a labelled <code>role=group</code>, does not
        move focus and holds no state. ToggleGroup is a control: one tab stop, arrow keys, a list of
        pressed values. Group plain actions with ButtonGroup; when the buttons are on/off, use
        ToggleGroup.
      </p>
      <h3>Controlled or uncontrolled</h3>
      <p>
        An overlay or input is uncontrolled by default: it keeps its own value and reports changes
        through its callback. Pass the value prop (<code>open</code>, <code>value</code>,{" "}
        <code>checked</code>) and that prop becomes the truth — the component reports every request
        but renders only what you pass back, so a handler that ignores the prop's write freezes it.
      </p>
    </>
  );
}

function KeyboardAndFocus() {
  return (
    <>
      <p>
        Every component follows the keyboard contract of its WAI-ARIA APG pattern. The rules shared
        by all of them are below; each component page lists its own keys, generated from the same
        registry that ships the examples.
      </p>
      <h3>Roving tabindex: one tab stop per group</h3>
      <p>
        A role that owns items (tablist, menu, listbox, tree, toolbar, grid) is a single stop in the
        page's tab order. Exactly one item has <code>tabindex="0"</code>; the others have{" "}
        <code>tabindex="-1"</code>. Arrow keys move focus and move the <code>0</code> with it, so the
        next <kbd>Tab</kbd> leaves the group entirely instead of walking through forty options.
      </p>
      <ul>
        <li>
          <kbd>Arrow</kbd> moves one item along the group's orientation; in a horizontal group{" "}
          <kbd>ArrowUp</kbd>/<kbd>ArrowDown</kbd> are left to the page.
        </li>
        <li>
          <kbd>Home</kbd>/<kbd>End</kbd> go to the first and last item; a grid also uses{" "}
          <kbd>PageUp</kbd>/<kbd>PageDown</kbd>.
        </li>
        <li>Disabled items are skipped, not focusable-but-dead.</li>
        <li>
          Selection and focus are separate: moving focus does not select unless the pattern says it
          does (tabs with automatic activation, for example).
        </li>
      </ul>
      <h3>Dismissal belongs to the top layer</h3>
      <p>
        An overlay never decides whether it is the innermost one. The platform layer keeps a stack,
        and <kbd>Escape</kbd> is answered once, by the top entry — so a dialog over a menu closes
        the dialog, not both. The listener is on the bubble phase, so a focused control inside the
        top layer can handle <kbd>Escape</kbd> first and prevent it from closing the layer.
      </p>
      <p>
        Outside presses work the same way: a dismissal is bound to the subtree that owns it, and a
        handler may decline by returning <code>false</code>, in which case the press continues to
        whatever the user aimed at. A modal layer makes the rest of the page inert and locks page
        scroll while open; releasing it restores exactly what it changed, and focus returns to the
        element that opened it.
      </p>
      <p>
        The attaching layer follows the same rules on host markup: it writes <code>aria-*</code> and{" "}
        <code>data-*</code>, adds delegated listeners, and keeps no node references across{" "}
        <code>update()</code>, so a host that appends an item is picked up on the next refresh.
      </p>
    </>
  );
}

function Styling() {
  return (
    <>
      <p>
        The attributes are the API. A component puts its state in <code>aria-*</code> and{" "}
        <code>data-*</code> attributes and never in class names, so a stylesheet — yours or{" "}
        <code>@ui-kit/styles</code> — can select on exactly the state the behaviour is in.
      </p>
      <pre>
        <code>{`[data-state="pending"] { opacity: 0.7; cursor: progress; }
[role="tab"][aria-selected="true"] { font-weight: 600; }
input[aria-invalid="true"] { border-color: var(--danger); }
[role="region"][data-state="open"] { display: block; }`}</code>
      </pre>
      <p>The attributes worth knowing, in the order a stylesheet usually needs them:</p>
      <ul>
        <li>
          <code>data-state</code> — the interaction state the machine is in (<code>open</code>/
          <code>closed</code>, <code>pending</code>, <code>active</code>/<code>inactive</code>,{" "}
          <code>empty</code>/<code>filled</code>…). <code>data-disabled</code>,{" "}
          <code>data-orientation</code>, <code>data-invalid</code>, <code>data-required</code> and{" "}
          <code>data-readonly</code> follow the same idea. The boolean ones are present-and-empty
          when true, so select <code>[data-disabled]</code>, not <code>[data-disabled="true"]</code>.
        </li>
        <li>
          <code>aria-expanded</code>, <code>aria-selected</code>, <code>aria-checked</code>,{" "}
          <code>aria-pressed</code>, <code>aria-invalid</code>, <code>aria-busy</code> — the ARIA
          contract doubles as the styling hook, so what a screen reader hears and what you style can
          never disagree.
        </li>
        <li>
          <code>data-part</code> on the structural sub-elements (<code>input</code>,{" "}
          <code>list</code>, <code>item</code>, <code>panel</code>…), so a rule can name a part without
          depending on the tag a component happened to choose; <code>data-value</code> carries the
          item's value where one exists.
        </li>
      </ul>
      <h3>Tokens</h3>
      <p>
        <code>@ui-kit/styles</code> exports <code>tokens.css</code> (colour, spacing, radius, type,
        motion as CSS custom properties), <code>base.css</code> (the look of every component, written
        against the attributes above) and <code>index.css</code> (both). Import the two separately
        when you want the tokens without our base layer, which is the common case for a host with its
        own design language.
      </p>
      <h3>Theming</h3>
      <p>
        The tokens have light and dark values. <code>prefers-color-scheme</code> picks one by
        default; <code>data-theme="light"</code> or <code>data-theme="dark"</code> on{" "}
        <code>&lt;html&gt;</code> pins one. That is what this site's header toggle writes, and its
        own CSS variables instead of the package's — a docs page has to work without installing the
        stylesheet it is describing.
      </p>
      <p>
        Reduced motion is a media query, not a prop: transitions and keyframes are dropped under{" "}
        <code>prefers-reduced-motion: reduce</code>. Colour is never the only signal for state —
        every state that is visible also has an attribute a test can read.
      </p>
    </>
  );
}

function ServerRendering() {
  return (
    <>
      <p>
        Be exact about what the kit promises, because the two halves of the story are different.
        Components create their DOM on mount: <code>defineComponent</code> returns an instance whose
        element exists once the adapter mounts it. There is no server-side renderer that turns a
        component into HTML, and this release does not claim one.
      </p>
      <p>
        What is serialisable is the <em>description</em>: a view returns a plain{" "}
        <code>{"{ tag, attrs, children }"}</code> tree with no functions except event handlers. A host
        that wants server markup can write that tree out as HTML itself and mount the component into
        the same element on the client — the component builds its own DOM there rather than adopting
        the string, so this is replacement, not hydration. Nothing in the tree is a live node or a
        class instance.
      </p>
      <h3>What the docs site does</h3>
      <p>
        This documentation mounts every example live: a component page runs each example's real
        code, so the first paint of an example is the component and it is interactive immediately.
        There is no static/live switch, because there is nothing to switch to.
      </p>
      <p>
        The build still prerenders every example — <code>examples/scripts/prerender.mjs</code> mounts
        each one in jsdom and serialises the markup into{" "}
        <code>apps/docs/src/prerendered.json</code> — but that file is a fallback, not a mode: if an
        example throws while mounting, its error boundary shows the snapshot for that id instead of
        an empty stage. The snapshot is also what a reader without JavaScript would see{" "}
        <em>if</em> this app were server-rendered; it is not, so a no-JS reader of the docs gets the
        app's empty shell, and the snapshot is a build artefact rather than a second renderer.
      </p>
      <p>That snapshot has limits worth stating:</p>
      <ul>
        <li>
          It is not hydration. The snapshot and the live mount are separate renders: the live branch
          builds a fresh instance rather than adopting the markup, and the snapshot never gains
          behaviour, even when it is shown as the fallback.
        </li>
        <li>
          Only the initial state is captured. Anything that needs measurement, a real layout or an
          event — a virtual list's window, a popover's position, an open dialog — is in its
          pre-interaction state in the snapshot.
        </li>
        <li>
          An example that throws when run in jsdom is skipped, listed by the prerender script, and
          falls back to rendering live in the browser.
        </li>
        <li>
          Generated ids are stable only while the id source is: pass the <code>id</code> prop when a
          server render and a client mount must agree on ids.
        </li>
      </ul>
      <p>
        So: the kit is client-mounted by design, a description tree is serialisable, and prerendering
        is a documentation build step rather than a public SSR API. Treat the second as true and the
        third as a demo of the first.
      </p>
    </>
  );
}

function Accessibility() {
  return (
    <>
      <p>
        Accessibility is asserted, not assumed. Each component follows a WAI-ARIA Authoring
        Practices pattern where one exists; the component page names the pattern and lists the
        keyboard interactions as a table, both taken from the registry entry that ships with the
        examples. A component cannot ship examples without stating how it is operated.
      </p>
      <h3>What the tests check</h3>
      <ul>
        <li>
          Roles, states and properties are asserted as attributes — the same values a screen reader
          reads and a test can compare, so a missing <code>aria-expanded</code> fails CI.
        </li>
        <li>
          Keyboard behaviour is tested through real events: arrows, <kbd>Home</kbd>/<kbd>End</kbd>,{" "}
          <kbd>Escape</kbd>, <kbd>Tab</kbd> boundaries, and that a disabled item is skipped.
        </li>
        <li>
          Focus ownership is tested: an overlay remembers the element that opened it, returns focus
          on close, and a modal makes the rest of the page inert and restores it exactly.
        </li>
        <li>
          Live announcements go through the platform layer's polite and assertive regions; a
          component does not create its own.
        </li>
      </ul>
      <h3>What the audit found</h3>
      <p>
        Writing an example for every component was the most effective audit the kit has had:{" "}
        <code>docs/COMPONENT-BUGS.md</code> records every finding, from a slider whose arrow keys
        ignored <code>dir</code> to a menubar whose <kbd>Escape</kbd> only worked while focus was in
        the bar, with what was fixed and what is now an explicit contract. Read it before assuming a
        behaviour is an accident.
      </p>
      <p>
        Two honest limits. There is no automated axe run in the suite: the assertions are the ARIA
        contract written by hand, component by component, which catches a wrong attribute but not a
        contrast ratio. And the kit cannot make a host's own markup accessible — if you write your
        own DOM, either mark it up for the attaching layer's contract or let the component own it.
      </p>
    </>
  );
}

/** The guides, in reading order. The sidebar and llms.txt both read this list. */
export const guides: readonly Guide[] = [
  {
    slug: "getting-started",
    title: "Getting started",
    summary: "Install the packages, and choose between a component that owns its DOM and an attaching layer over yours.",
    body: <GettingStarted />,
  },
  {
    slug: "using-react",
    title: "Using it from React",
    summary: "The barrel or a subpath, event aliases, JSX content, compound overlays, and which grouping component to use.",
    body: <UsingFromReact />,
  },
  {
    slug: "keyboard-and-focus",
    title: "Keyboard and focus model",
    summary: "One tab stop per group, roving tabindex, and why Escape is answered by the top layer only.",
    body: <KeyboardAndFocus />,
  },
  {
    slug: "styling",
    title: "Styling",
    summary: "The attributes are the API; tokens and a base layer come from @ui-kit/styles, theming from data-theme.",
    body: <Styling />,
  },
  {
    slug: "server-rendering",
    title: "Server rendering and prerendering",
    summary: "Components mount in the browser, description trees serialise, and the docs prerender examples as a build step.",
    body: <ServerRendering />,
  },
  {
    slug: "accessibility",
    title: "Accessibility",
    summary: "The APG patterns behind the components, what the tests assert, and what the audit documented.",
    body: <Accessibility />,
  },
];

/** One guide by its slug. */
export function guideBySlug(slug: string): Guide | undefined {
  return guides.find((guide) => guide.slug === slug);
}
