import { useMemo, useState } from "react";
import {
  ATTRIBUTES,
  COMPONENT_ATTRIBUTES,
  FAMILIES,
  attributesIn,
  componentsWith,
} from "../lib/data-attributes";
import type { FamilyId } from "../lib/data-attributes";
import { jumpTo } from "./Tokens";

/**
 * The Data attributes page: the data-* and aria-* contract per component,
 * grouped by what the attribute is for.
 *
 * A stylesheet selects on these attributes, so they are the API a host's CSS is
 * written against — and the page is built from one authored table
 * (lib/data-attributes.ts) whose names were extracted from the component
 * sources. Each row can be opened to the components that emit it, which is the
 * question a reader actually has: "can I style this on a dialog, or only on a
 * menu?"
 */
export function DataAttributesPage() {
  const [open, setOpen] = useState<string | undefined>(undefined);
  const families = useMemo(
    () =>
      FAMILIES.map((family) => ({
        family,
        rows: attributesIn(family.id).map(({ name, meaning }) => ({
          name,
          meaning,
          components: componentsWith(name),
        })),
      })),
    [],
  );
  const componentCount = Object.keys(COMPONENT_ATTRIBUTES).length;
  const attributeCount = Object.keys(ATTRIBUTES).length;

  return (
    <article>
      <header className="hero">
        <p className="eyebrow">Reference</p>
        <h1>
          Data attributes
          <span className="tag">aria-* · data-*</span>
        </h1>
        <p className="lead">
          The attributes are the API. A component puts its state in <code>data-*</code> and{" "}
          <code>aria-*</code> attributes and never in class names, so a stylesheet can select on
          exactly the state the behaviour is in, and a test can assert the same thing a screen reader
          reads. Every name below was read out of a component's source.
        </p>
        <dl className="meta">
          <div>
            <dt>Attributes</dt>
            <dd>{attributeCount}</dd>
          </div>
          <div>
            <dt>Components</dt>
            <dd>{componentCount}</dd>
          </div>
          <div>
            <dt>Families</dt>
            <dd>{FAMILIES.length}</dd>
          </div>
          <div>
            <dt>Source</dt>
            <dd>
              <code>packages/core/src/components</code>
            </dd>
          </div>
        </dl>
      </header>

      <nav className="toc" aria-label="Attribute families">
        <p className="section-label">Families</p>
        <ul>
          {families.map(({ family, rows }) => (
            <li key={family.id}>
              <button type="button" onClick={() => jumpTo("family-" + family.id)}>
                {family.title} <span className="count">{rows.length}</span>
              </button>
            </li>
          ))}
        </ul>
        <p className="section-label">Lists</p>
        <ul>
          <li>
            <button type="button" onClick={() => jumpTo("by-component")}>
              By component <span className="count">{componentCount}</span>
            </button>
          </li>
        </ul>
      </nav>

      {families.map(({ family, rows }) => (
        <section className="block" id={"family-" + family.id} key={family.id}>
          <h3>{family.title}</h3>
          <p className="hint">{family.text}</p>
          <table>
            <thead>
              <tr>
                <th>Attribute</th>
                <th>Values</th>
                <th>What it says</th>
                <th>Emitted by</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const isOpen = open === row.name;
                return (
                  <tr key={row.name}>
                    <td>
                      <code>{row.name}</code>
                    </td>
                    <td>
                      {row.meaning.values === undefined ? (
                        <span className="hint">present or absent</span>
                      ) : (
                        <ul className="chips">
                          {row.meaning.values.map((value) => (
                            <li key={value}>
                              <code>{value}</code>
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                    <td>{row.meaning.text}</td>
                    <td>
                      <button
                        type="button"
                        className="disclosure"
                        aria-expanded={isOpen}
                        onClick={() => setOpen(isOpen ? undefined : row.name)}
                      >
                        {row.components.length === 1
                          ? row.components[0]
                          : row.components.length + " components"}
                      </button>
                      {isOpen ? (
                        <ul className="chips">
                          {row.components.map((component) => (
                            <li key={component}>
                              <a href={"#" + component}>
                                <code>{component}</code>
                              </a>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ))}

      <section className="block" id="by-component">
        <h3>By component</h3>
        <p className="hint">
          The same data the other way round: every component and the attributes it emits. A component
          that is missing an attribute here does not emit it — this is extracted from the sources, not
          assumed from a family.
        </p>
        <table>
          <thead>
            <tr>
              <th>Component</th>
              <th>Attributes</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(COMPONENT_ATTRIBUTES).map(([component, names]) => (
              <tr key={component}>
                <td>
                  <a href={"#" + component}>{component}</a>
                </td>
                <td>
                  <ul className="chips">
                    {names.map((name) => (
                      <li key={name}>
                        <code>{name}</code>
                      </li>
                    ))}
                  </ul>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </article>
  );
}

/** The family an attribute belongs to, for a caller that has only its name. */
export function familyOfAttribute(name: string): FamilyId | undefined {
  return ATTRIBUTES[name]?.family;
}
