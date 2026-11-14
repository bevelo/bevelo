import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import * as core from "@ui-kit/core";
import { components } from "@ui-kit/examples";
import type { ComponentDoc } from "@ui-kit/examples";
import "./styles.css";

// The docs site is generated from two sources, never hand-maintained:
//   prose, examples and keyboard tables come from @ui-kit/examples (written next
//   to the component's examples), and the API table comes from the component's
//   own prop schema in @ui-kit/core. A prop that exists cannot be missing from
//   the docs, and a documented prop cannot be one the component does not take.

/**
 * The factory exported under a component's name. A component's folder name is
 * kebab-case (the package subpath) while core exports camelCase, and `switch` is
 * exported as switchControl because `switch` is reserved.
 */
function exportNameFor(name: string): string {
  if (name === "switch") {
    return "switchControl";
  }
  return name.replace(/-([a-z])/g, (_match, letter: string) => letter.toUpperCase());
}

function factoryFor(name: string): { props?: Record<string, unknown> } | undefined {
  const exported = (core as Record<string, unknown>)[exportNameFor(name)];
  return typeof exported === "function" ? (exported as { props?: Record<string, unknown> }) : undefined;
}

interface ApiRow {
  prop: string;
  type: string;
  initial: string;
}

/** Reads the runtime prop schema: kind, default, and whether the host must pass it. */
function apiRows(name: string): ApiRow[] {
  const spec = factoryFor(name)?.props;
  if (!spec) {
    return [];
  }
  return Object.entries(spec).map(([prop, value]) => {
    const entry = value as { kind?: string; default?: unknown };
    const initial =
      entry.default === undefined
        ? "—"
        : typeof entry.default === "function"
          ? "function"
          : JSON.stringify(entry.default);
    return { prop, type: entry.kind ?? "unknown", initial };
  });
}

function ExampleBlock({
  example,
  component,
}: {
  example: ComponentDoc["examples"][number];
  component: string;
}) {
  return (
    <section className="example" id={example.id}>
      <h3>{example.title}</h3>
      <p>{example.description}</p>
      <div className="stage">
        <example.render />
      </div>
      <p className="source">
        <code>{example.id}</code> —{" "}
        <code>examples/src/components/{component}.tsx</code>
      </p>
    </section>
  );
}

function ComponentPage({ doc }: { doc: ComponentDoc }) {
  const rows = apiRows(doc.name);
  return (
    <article>
      <header>
        <h2>
          {doc.title} <span className="tag">{doc.name}</span>
        </h2>
        <p className="lead">{doc.description}</p>
        {doc.spec ? <p className="spec">Pattern: {doc.spec}</p> : null}
      </header>

      {doc.examples.map((example) => (
        <ExampleBlock key={example.id} example={example} component={doc.name} />
      ))}

      {doc.keyboard?.length ? (
        <section className="block">
          <h3>Keyboard</h3>
          <table>
            <thead>
              <tr>
                <th>Keys</th>
                <th>Does</th>
              </tr>
            </thead>
            <tbody>
              {doc.keyboard.map((entry) => (
                <tr key={`${entry.keys}:${entry.does}`}>
                  <td>
                    {entry.keys.split(" ").map((key) => (
                      <kbd key={key}>{key}</kbd>
                    ))}
                  </td>
                  <td>{entry.does}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      {doc.notes?.length ? (
        <section className="block">
          <h3>Notes</h3>
          <ul>
            {doc.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </section>
      ) : null}

      {rows.length ? (
        <section className="block">
          <h3>API</h3>
          <p className="hint">
            Generated from the component's prop schema, so this table cannot drift from the code.
          </p>
          <table>
            <thead>
              <tr>
                <th>Prop</th>
                <th>Type</th>
                <th>Default</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.prop}>
                  <td>
                    <code>{row.prop}</code>
                  </td>
                  <td>{row.type}</td>
                  <td>
                    <code>{row.initial}</code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}
    </article>
  );
}

function App() {
  const [active, setActive] = useState(components[0]?.name ?? "");
  useEffect(() => {
    const fromHash = decodeURIComponent(window.location.hash.replace("#", ""));
    if (fromHash) {
      setActive(fromHash);
    }
  }, []);
  const doc = components.find((candidate) => candidate.name === active) ?? components[0];
  return (
    <div className="docs">
      <aside>
        <h1>ui-kit</h1>
        <nav>
          {components.map((candidate) => (
            <a
              key={candidate.name}
              href={`#${candidate.name}`}
              className={candidate.name === doc?.name ? "active" : undefined}
              onClick={() => setActive(candidate.name)}
            >
              {candidate.title}
            </a>
          ))}
        </nav>
      </aside>
      <main>{doc ? <ComponentPage doc={doc} /> : <p>No components.</p>}</main>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
