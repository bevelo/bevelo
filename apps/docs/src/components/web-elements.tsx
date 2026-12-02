import { Link } from "fumadocs-core/framework";
import { referenceRows } from "@/lib/props";
import type { ReferenceRow } from "@/lib/props";
import { registryComponents } from "@/lib/registry";

/**
 * The Web elements page: the custom-element contract of @bevelo/web, and every
 * component's tag, attributes and property-only props.
 *
 * Ported from apps/docs/src/pages/WebElements.tsx (the Vite docs app). The adapter
 * defines no elements of its own: it exports defineElement, and a host calls it
 * with a component factory. So the page is generated from the two facts the
 * adapter itself derives its API from - the factory's prop schema and the
 * adapter's naming rules - rather than from recorded define calls, and every
 * component has a tag because any factory can be defined and the tag is the
 * host's decision.
 *
 * The two rules are read from packages/web/src/element.ts: toAttributeName maps a
 * camelCase prop to a kebab-case attribute, and isAttributeKind excludes list and
 * fn, which have no faithful string form and are property-only.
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
 * number, the string itself for text, choice and data. An unparseable number or a
 * missing attribute means the prop was not given, so the schema default applies -
 * the only mapping under which a boolean default of true is reachable from markup.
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
    type: "DefineElementOptions => UIElementConstructor",
    text: "Defines and registers a component factory under a tag, and returns the class. The tag must contain a hyphen; it is the host's decision, not the kit's. Calling it twice for one tag throws — the registry refuses the second definition.",
  },
  {
    name: "bindings",
    type: "Record<string, Coercion>",
    text: "Per-prop attribute coercion. Omit it and the schema derives one: boolean, number, text, choice and data kinds get attributes; list and fn stay property-only. A preset can bind what the default leaves out — bevelo-accordion reads value as a list attribute.",
  },
  {
    name: "events",
    type: "Record<string, string>",
    text: "Which callback props also dispatch a bevelo-* CustomEvent, and under what name: onClick reports as bevelo-click. The assigned property still runs first; the event is a report, not a request — it does not bubble and cannot be cancelled, but it is composed.",
  },
  {
    name: "hydrate",
    type: "boolean",
    text: "Adopt server-rendered markup on connect instead of mounting cold. Inert with shadow: true; the host's own hydrate attribute opts in per element instead.",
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
    name: "attribute and property",
    type: "-",
    text: "Two views of one value: a property setter reflects onto the attribute, so markup, CSS and script cannot disagree. A value with no faithful string form — a callback, an object — is kept as a property-only override that wins until it is set back to undefined.",
  },
  {
    name: "bevelo-* events",
    type: "-",
    text: "A callback the definition maps in events dispatches a bevelo-* CustomEvent after the property runs: bevelo-click, bevelo-open-change. detail is null for no arguments, the value for one, an array for several. Unmapped callbacks stay property-only.",
  },
  {
    name: "light-DOM children",
    type: "-",
    text: "The host's own children are moved into the component's content slot on connect and moved back on disconnect — the same nodes, so listeners and styles survive. data-part children join the part tree first. A component that declares children but renders no slot leaves the markup alone and warns once in development.",
  },
];

const MARKUP = String.raw`<script type="module">
  import { defineElement } from "@bevelo/web";
  import { button } from "@bevelo/core/button";

  defineElement(button, { tag: "bevelo-button" });
</script>

<bevelo-button label="Save" type="submit"></bevelo-button>

<script type="module">
  const save = document.querySelector("bevelo-button");
  save.onClick = (event, details) => console.log(details.source);
  save.label = "Save";             // a property outranks the attribute
  save.removeAttribute("label");   // the property still wins until it is unset
  save.label = undefined;          // the attribute (or the default) applies again
</script>`;

export function WebElementsTable({ framework = "web-components" }: { framework?: string }) {
  const rows = registryComponents.map((doc) => {
    const props = referenceRows(doc.name);
    return {
      name: doc.name,
      title: doc.title,
      tag: "bevelo-" + doc.name,
      attributes: props.filter(asAttribute),
      properties: props,
    };
  });
  const attributeCount = rows.reduce((total, row) => total + row.attributes.length, 0);
  const propertyOnly = rows.reduce(
    (total, row) => total + row.properties.filter((prop) => !asAttribute(prop)).length,
    0,
  );

  return (
    <>
      <dl className="docs-stats">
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
      </dl>

      <section className="docs-reference-section">
        <h2>The adapter&apos;s contract</h2>
        <p className="docs-muted">
          Read from the adapter, not invented for the page: the option names, the members and the
          precedence rule are all in <code>defineElement</code>.
        </p>
        <div className="docs-table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Member</th>
                <th scope="col">Type</th>
                <th scope="col">What it does</th>
              </tr>
            </thead>
            <tbody>
              {CONTRACT.map((row) => (
                <tr key={row.name}>
                  <td>
                    <code>{row.name}</code>
                  </td>
                  <td>
                    <code className="docs-muted">{row.type}</code>
                  </td>
                  <td>{row.text}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="docs-reference-section">
        <h2>Tags, attributes and properties</h2>
        <p className="docs-muted">
          One row per component. Attributes are the props the schema-default bindings give an
          attribute, named in kebab case; a preset's own bindings table can bind more (bevelo-accordion
          takes value as a list attribute). Every prop is also a property on the element, which is
          the only channel for an unmapped callback — mapped ones also report as bevelo-* events.
        </p>
        <div className="docs-table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Component</th>
                <th scope="col">Tag</th>
                <th scope="col">Attributes</th>
                <th scope="col">Property-only</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.name}>
                  <td>
                    <Link href={"/docs/" + framework + "/components/" + row.name}>{row.title}</Link>
                  </td>
                  <td>
                    <code>&lt;{row.tag}&gt;</code>
                  </td>
                  <td>
                    <span className="docs-chips">
                      {row.attributes.map((prop) => (
                        <span className="docs-chip" key={prop.name}>
                          <code>{attributeName(prop.name)}</code>{" "}
                          <span className="docs-muted">{readAs(prop)}</span>
                        </span>
                      ))}
                    </span>
                  </td>
                  <td>
                    <span className="docs-chips">
                      {row.properties
                        .filter((prop) => !asAttribute(prop))
                        .map((prop) => (
                          <span className="docs-chip" key={prop.name}>
                            <code>{prop.name}</code> <span className="docs-muted">{prop.kind}</span>
                          </span>
                        ))}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="docs-reference-section">
        <h2>One element, in markup</h2>
        <pre className="docs-framework-code">
          <code>{MARKUP}</code>
        </pre>
        <p className="docs-muted">
          The attributes are the declarative channel and the properties are the imperative one. Both
          feed the same <code>update</code> call, so the component cannot tell which a host used.
        </p>
      </section>
    </>
  );
}
