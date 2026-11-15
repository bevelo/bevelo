# @ui-kit/web — the custom element adapter

Context: packages/react is an adapter over a component instance ({ element, api, update,
dispose }). This package is the second adapter, and its job is to prove that contract: a
component must not need to know which host runs it.

## Files
- packages/web/package.json, packages/web/tsconfig.json, packages/web/vite.config.ts
  (copy the shape of packages/react, jsdom test environment, peer dependency on nothing)
- packages/web/src/element.ts   the element factory
- packages/web/src/index.ts     public surface
- packages/web/test/element.test.ts  (>= 16 tests)

Files: only these. Do not edit other packages, the root, or the workspace file.

## Design
`export function defineElement<Schema, Api>(factory: ComponentFactory, options: {
  tag: string; shadow?: boolean; extends?: string })` registers a custom element and returns the
class.

- Attributes map to props through the factory's `props` schema: `boolean` -> presence,
  `number` -> parsed float (invalid -> the default), `text`/`choice`/`data` -> the string,
  `list`/`fn` -> NOT attributes (the element exposes them as properties only).
  Attribute names are the kebab-case form of the prop (`focusableWhenDisabled` ->
  `focusable-when-disabled`).
- `connectedCallback` creates the instance (once) and appends `instance.element` into the
  element (or its shadow root when `shadow` is true).
- `attributeChangedCallback` and property setters call `instance.update` with the merged
  props; a property set before connection is kept and applied on connect.
- `disconnectedCallback` disposes the instance and clears the children it created.
- The instance is exposed as a readonly `instance` property and its api as `api`, so
  `element.api.press()` works.
- An `observedAttributes` list derived from the schema; a `static get tag()`; and
  `upgradeAll(tag)` is NOT provided (custom elements upgrade themselves).
- Children in the light DOM are host markup: the adapter moves them into the instance's DOM
  only if the factory declares no `children` prop; otherwise it warns once in development
  (the kit's components own their DOM, so light-DOM content cannot be adopted yet — say so
  in the module header).

## Tests (>= 16)
Defining a tag and creating it renders the component's element; attribute -> prop mapping for
boolean/number/text/choice; kebab-case names; invalid number falls back to the default;
property setter wins over attribute; property set before connect is applied; updating an
attribute re-renders the DOM; `element.api` reaches the instance api; disconnected disposes
(no further updates, listeners removed); shadow mode puts the element in the shadow root;
`observedAttributes` matches the schema; two elements are independent.