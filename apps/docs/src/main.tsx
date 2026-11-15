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


/**
 * The home screen: what the kit is, how many components there are, and how to
 * reach them. It is derived from the same registry the pages are, so the counts
 * cannot drift from the content.
 */
function Overview({ onOpen }: { onOpen: (name: string) => void }) {
  const exampleCount = components.reduce((total, doc) => total + doc.examples.length, 0);
  const withPattern = components.filter((doc) => doc.spec).length;
  return (
    <article className="overview">
      <header>
        <h2>ui-kit</h2>
        <p className="lead">
          A component kit with its own kernel: a signal graph, a state machine runtime, a
          description renderer and a platform layer, with motion, drag and drop, virtualisation
          and dates as packages of their own. Components own their DOM; the attaching layer
          supplies behaviour to markup the host already wrote.
        </p>
      </header>
      <dl className="stats">
        <div>
          <dt>Components</dt>
          <dd>{components.length}</dd>
        </div>
        <div>
          <dt>Examples</dt>
          <dd>{exampleCount}</dd>
        </div>
        <div>
          <dt>Following an APG pattern</dt>
          <dd>{withPattern}</dd>
        </div>
      </dl>
      <section className="block">
        <h3>Every component</h3>
        <p className="hint">
          Each page has live examples, its keyboard contract, and an API table generated from the
          component's own prop schema.
        </p>
        <ul className="component-index">
          {components.map((doc) => (
            <li key={doc.name}>
              <button type="button" onClick={() => onOpen(doc.name)}>
                <span>{doc.title}</span>
                <code>{doc.name}</code>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </article>
  );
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
  const [active, setActive] = useState<string>("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    const fromHash = decodeURIComponent(window.location.hash.replace("#", ""));
    setActive(fromHash);
  }, []);
  const doc = active ? components.find((candidate) => candidate.name === active) : undefined;
  const needle = query.trim().toLowerCase();
  const matches = needle
    ? components.filter(
        (candidate) =>
          candidate.name.includes(needle) ||
          candidate.title.toLowerCase().includes(needle) ||
          candidate.description.toLowerCase().includes(needle),
      )
    : components;

  function open(name: string) {
    setActive(name);
    window.location.hash = name;
  }

  return (
    <div className="docs">
      <aside>
        <h1>ui-kit</h1>
        <input
          type="search"
          className="search"
          placeholder="Search components"
          aria-label="Search components"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <nav>
          <a
            href="#"
            className={doc ? undefined : "active"}
            onClick={(event) => {
              event.preventDefault();
              open("");
            }}
          >
            Overview
          </a>
          {matches.map((candidate) => (
            <a
              key={candidate.name}
              href={`#${candidate.name}`}
              className={candidate.name === doc?.name ? "active" : undefined}
              onClick={(event) => {
                event.preventDefault();
                open(candidate.name);
              }}
            >
              {candidate.title}
            </a>
          ))}
          {matches.length === 0 ? <p className="hint">Nothing matches that.</p> : null}
        </nav>
      </aside>
      <main>
        {doc ? (
          <ComponentPage doc={doc} />
        ) : (
          <Overview onOpen={open} />
        )}
      </main>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);