import { useMemo } from "react";
import { components } from "@ui-kit/examples";
import { factoryFor } from "../lib/reference";
import type { ReferenceRow } from "../lib/reference";
import { referenceRows } from "../lib/reference";

/**
 * The Web elements page: the custom-element API of @ui-kit/web for every
 * component.
 *
 * Ported from the reference docs' lib/element-definitions.ts + lib/
 * custom-elements.ts, which ran the adapter's define calls with a recorder and
 * wrote a custom-elements manifest (tag, attributes, properties, events) from
 * what shipped. This package's adapter defines no elements of its own: it
 * exports defineElement, and a host calls it with a component factory. So the
 * page is generated from the same two facts the adapter itself derives its API
 * from — the factory's prop schema and the adapter's naming rules — instead of
 * from recorded define calls. That is why every component has a tag here: any
 * factory can be defined, and the tag is a decision the host makes.
 *
 * The two rules are read from packages/web/src/element.ts: toAttributeName maps
 * a camelCase prop to a kebab-case attribute, and isAttributeKind excludes list
 * and fn, which have no faithful string form and are property-only.
 */

/** focusableWhenDisabled -> focusable-when-disabled, as the adapter maps it. */
function attributeName(prop: string): string {
  return prop.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
}

/** The kinds a HTML attribute can carry: everything but a list and a function. */
function asAttribute(row: ReferenceRow): boolean {
  return row.kind !== "list" && row.kind !== "fn";
}

/**
 * How an attribute is read back: presence for a boolean, a parsed float for a
 * number, the string itself for text, choice and data. An unparseable number or
 * a missing attribute means the prop was not given, so the schema default
 * applies — the only mapping under which a boolean default of true is reachable
 * from markup.
 */
function readAs(row: ReferenceRow): string {
  switch (row.kind) {
    case "boolean":
      return "presence";
    case "number":
      return "parsed float";
    case "choice":
      return row.choices === undefined ? "string" : "one of " + row.choices.join(", ");
    default:
      return "string";
  }
}

/** The adapter's own contract, as rows. */
const CONTRACT: readonly { name: string; type: string; text: string }[] = [
  {
    name: "defineElement(factory, { tag })",
    type: "(props) => instance, DefineElementOptions => constructor",
    text: "Registers a component factory under a tag and returns the class. The tag must contain a hyphen; it is the host's decision, not the kit's.",
  },
  {
    name: "shadow",
    type: "boolean",
    text: "Places the component's element in a shadow root instead of the host element. Off by default, so a host stylesheet reaches the component's parts.",
  },
  {
    name: "extends",
    type: "string",
    text: "Customises a built-in element: the class extends that built-in's constructor, read from a created element rather than a hardcoded table.",
  },
  {
    name: "renderProps",
    type: "Record<string, (value) => unknown>",
    text: "Converts a callback prop whose result is content before the component sees it. A function prop's schema cannot say that, so the component declares it.",
  },
  {
    name: ".instance",
    type: "ComponentInstance",
    text: "The live component instance, available after connection. Reading it before the element connects throws, because there is no instance to read.",
  },
  {
    name: ".api",
    type: "the component's api",
    text: "The instance's imperative api: the same object the React adapter hands back through a ref.",
  },
  {
    name: "static .tag / .observedAttributes",
    type: "string / readonly string[]",
    text: "The tag the class was defined for, and the attributes it watches, derived from the prop schema so neither is a second declaration.",
  },
  {
    name: "property precedence",
    type: "—",
    text: "A property set on the element wins over the attribute of the same name, including one set before connection. Setting it to undefined removes the correction and the attribute or default applies again.",
  },
  {
    name: "light-DOM children",
    type: "—",
    text: "The host's own children are moved into the component's content slot on connect and moved back on disconnect. A component that declares children but renders no slot leaves the markup alone and warns once in development.",
  },
  {
    name: "events",
    type: "none",
    text: "The adapter dispatches no CustomEvents. A callback prop is set as a property, so a host reads the component's callbacks the way React does rather than listening for an event the kit invents.",
  },
];

export function WebElementsPage() {
  const rows = useMemo(
    () =>
      components.map((doc) => {
        const props = referenceRows(doc.name);
        return {
          name: doc.name,
          title: doc.title,
          tag: "ui-" + doc.name,
          attributes: props.filter(asAttribute),
          properties: props,
        };
      }),
    [],
  );
  const attributeCount = rows.reduce((total, row) => total + row.attributes.length, 0);
  const propertyOnly = rows.reduce(
    (total, row) => total + row.properties.filter((prop) => !asAttribute(prop)).length,
    0,
  );

  return (
    <article>
      <header className="hero">
        <p className="eyebrow">Reference</p>
        <h1>
          Web elements
          <span className="tag">&lt;ui-*&gt;</span>
        </h1>
        <p className="lead">
          The custom-element adapter maps a component's prop schema onto attributes, properties and
          hyphenated tags, so a host can use the kit from plain HTML. The adapter holds no component
          policy of its own: everything a tag does came from the component definition it was defined
          with.
        </p>
        <dl className="meta">
          <div>
            <dt>Components</dt>
            <dd>{rows.length}</dd>
          </div>
          <div>
            <dt>Attributes</dt>
            <dd>{attributeCount}</dd>
          </div>
          <div>
            <dt>Property-only</dt>
            <dd>{propertyOnly}</dd>
          </div>
          <div>
            <dt>Source</dt>
            <dd>
              <code>packages/web/src/element.ts</code>
            </dd>
          </div>
        </dl>
      </header>

      <section className="block">
        <h3>The adapter's contract</h3>
        <p className="hint">
          Read from the adapter, not invented for the page: the option names, the members and the
          precedence rule are all in <code>defineElement</code>.
        </p>
        <table>
          <thead>
            <tr>
              <th>Member</th>
              <th>Type</th>
              <th>What it does</th>
            </tr>
          </thead>
          <tbody>
            {CONTRACT.map((row) => (
              <tr key={row.name}>
                <td>
                  <code>{row.name}</code>
                </td>
                <td>
                  <code className="muted">{row.type}</code>
                </td>
                <td>{row.text}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="block">
        <h3>Tags, attributes and properties</h3>
        <p className="hint">
          One row per component. Attributes are the props an attribute can express, named in kebab
          case; every prop is also a property on the element, which is the only channel for a list or
          a callback. No tag dispatches a custom event.
        </p>
        <table>
          <thead>
            <tr>
              <th>Component</th>
              <th>Tag</th>
              <th>Attributes</th>
              <th>Property-only</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.name}>
                <td>
                  <a href={"#" + row.name}>{row.title}</a>
                </td>
                <td>
                  <code>&lt;{row.tag}&gt;</code>
                </td>
                <td>
                  <ul className="chips">
                    {row.attributes.map((prop) => (
                      <li key={prop.name}>
                        <code>{attributeName(prop.name)}</code>
                        <span className="chip-note">{readAs(prop)}</span>
                      </li>
                    ))}
                  </ul>
                </td>
                <td>
                  <ul className="chips">
                    {row.properties
                      .filter((prop) => !asAttribute(prop))
                      .map((prop) => (
                        <li key={prop.name}>
                          <code>{prop.name}</code>
                          <span className="chip-note">{prop.kind}</span>
                        </li>
                      ))}
                  </ul>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="block">
        <h3>One element, in markup</h3>
        <pre>
          <code>{MARKUP}</code>
        </pre>
        <p className="hint">
          The attributes are the declarative channel and the properties are the imperative one. Both
          feed the same <code>update</code> call, so the component cannot tell which a host used.
        </p>
      </section>
    </article>
  );
}

const MARKUP = String.raw`<script type="module">
  import { defineElement } from "@ui-kit/web";
  import { button } from "@ui-kit/core/button";

  defineElement(button, { tag: "ui-button" });
</script>

<ui-button label="Save" type="submit"></ui-button>

<script type="module">
  const save = document.querySelector("ui-button");
  save.onPress = (event, details) => console.log(details.source);
  save.label = "Save";             // a property outranks the attribute
  save.removeAttribute("label");   // the property still wins until it is unset
  save.label = undefined;          // the attribute (or the default) applies again
</script>`;
