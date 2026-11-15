import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import * as core from "@ui-kit/core";
import { components } from "@ui-kit/examples";
import type { ComponentDoc } from "@ui-kit/examples";
import prerendered from "./prerendered.json";
import { guides, guideBySlug } from "./guides";
import type { Guide } from "./guides";
import { ThemeToggle, initTheme } from "./theme";
// The kit's own tokens and base layer first, then this app's chrome on top.
import "@ui-kit/styles/index.css";
// The examples' own layout classes (row, stack, muted) and their demo look.
import "@ui-kit/examples/styles.css";
import "./styles.css";

// The examples' markup, rendered at build time by
// examples/scripts/prerender.mjs (pnpm --filter @ui-kit/examples prerender).
// Generated file: do not edit prerendered.json by hand. An example missing from
// it is one that could not be mounted in Node; those render live immediately.
const prerenderedMarkup: Record<string, string> = prerendered;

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
function Overview({
  onOpen,
  onOpenGuide,
}: {
  onOpen: (name: string) => void;
  onOpenGuide: (slug: string) => void;
}) {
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
        <h3>Guides</h3>
        <p className="hint">
          The parts that are decisions rather than facts about one component: how to install it,
          how the keyboard model works, how to style and theme it, what SSR does and does not
          promise, and what the accessibility contract is.
        </p>
        <ul className="guide-index">
          {guides.map((guide) => (
            <li key={guide.slug}>
              <a
                href={`#guides/${guide.slug}`}
                onClick={(event) => {
                  event.preventDefault();
                  onOpenGuide(guide.slug);
                }}
              >
                <span>{guide.title}</span>
                <span className="hint">{guide.summary}</span>
              </a>
            </li>
          ))}
        </ul>
      </section>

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

/**
 * One example, static by default.
 *
 * The docs' first paint is the markup the prerender script produced, so the page
 * is readable before any of the kit's JavaScript has run — and every example
 * looks the same either way, because both branches put their content straight
 * into the same `.stage` element (no wrapper, no different class).
 *
 * Static markup carries no behaviour: the components patch their own DOM from
 * layout effects, and those effects only run once the example is mounted. So the
 * block offers **Live**, which mounts the real example in place of the HTML. The
 * choice is a click rather than a scroll observer: a page can hold a hundred
 * examples, and mounting them all on scroll would undo what the static first
 * paint bought. An example with no prerendered markup (it could not be mounted
 * in Node) starts live.
 */
function ExampleBlock({
  example,
  component,
}: {
  example: ComponentDoc["examples"][number];
  component: string;
}) {
  const markup = prerenderedMarkup[example.id];
  const [live, setLive] = useState(false);
  const showLive = live || markup === undefined;
  return (
    <section className="example" id={example.id}>
      <h3>{example.title}</h3>
      <p>{example.description}</p>
      {markup === undefined ? null : (
        <p className="example-modes" role="group" aria-label={`${example.title}: static or live`}>
          <button type="button" aria-pressed={!showLive} onClick={() => setLive(false)}>
            Static
          </button>
          <button type="button" aria-pressed={showLive} onClick={() => setLive(true)}>
            Live
          </button>
          <span className="hint">
            {showLive ? "mounted" : "markup from the build"}
          </span>
        </p>
      )}
      {showLive ? (
        <div className="stage">
          <example.render />
        </div>
      ) : (
        <div className="stage" dangerouslySetInnerHTML={{ __html: markup }} />
      )}
      <p className="source">
        <code>{example.id}</code> — <code>examples/src/components/{component}.tsx</code>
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
        <section className="block" id="api">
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

/**
 * A written guide. The body is authored (guides.tsx); the header and the
 * previous/next links are generated from the guide list, so a guide cannot be
 * added without appearing in the sidebar and in the reading order.
 */
function GuidePage({ guide, onOpenGuide }: { guide: Guide; onOpenGuide: (slug: string) => void }) {
  const index = guides.findIndex((candidate) => candidate.slug === guide.slug);
  const previous = index > 0 ? guides[index - 1] : undefined;
  const next = index >= 0 && index < guides.length - 1 ? guides[index + 1] : undefined;
  return (
    <article className="guide">
      <header>
        <p className="eyebrow">Guide</p>
        <h2>{guide.title}</h2>
        <p className="lead">{guide.summary}</p>
      </header>
      {guide.body}
      <nav className="guide-nav" aria-label="Guides">
        {previous ? (
          <a
            href={`#guides/${previous.slug}`}
            onClick={(event) => {
              event.preventDefault();
              onOpenGuide(previous.slug);
            }}
          >
            ← {previous.title}
          </a>
        ) : (
          <span />
        )}
        {next ? (
          <a
            href={`#guides/${next.slug}`}
            onClick={(event) => {
              event.preventDefault();
              onOpenGuide(next.slug);
            }}
          >
            {next.title} →
          </a>
        ) : (
          <span />
        )}
      </nav>
    </article>
  );
}

function App() {
  const [active, setActive] = useState<string>("");
  const [query, setQuery] = useState("");

  // The URL is the route: # is the overview, #<name> a component, #<name>/api
  // the same page at its API table, and #guides/<slug> a written guide. Reading
  // it on hashchange is what makes a deep link survive a reload and the back
  // button work, which a mount-only read does not.
  useEffect(() => {
    const sync = () => {
      setActive(decodeURIComponent(window.location.hash.replace("#", "")));
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  const apiRequested = active.endsWith("/api");
  const route = apiRequested ? active.slice(0, -"/api".length) : active;
  const guide = route.startsWith("guides/") ? guideBySlug(route.slice("guides/".length)) : undefined;
  const doc = !guide && route ? components.find((candidate) => candidate.name === route) : undefined;

  // The API table lives on the component page, so the sidebar's API entry only
  // has to move the viewport to it; a reader arriving with #<name>/api in the
  // URL starts at the table. Every other route starts at the top.
  useEffect(() => {
    if (apiRequested && doc) {
      document.getElementById("api")?.scrollIntoView?.({ block: "start" });
      return;
    }
    window.scrollTo({ top: 0 });
  }, [active, apiRequested, doc]);
  const needle = query.trim().toLowerCase();
  const matches = needle
    ? components.filter(
        (candidate) =>
          candidate.name.includes(needle) ||
          candidate.title.toLowerCase().includes(needle) ||
          candidate.description.toLowerCase().includes(needle),
      )
    : components;

  function open(next: string) {
    setActive(next);
    if (next) {
      window.location.hash = next;
      return;
    }
    // The overview is a route too, but it does not deserve a history entry.
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }

  function openGuide(slug: string) {
    open(`guides/${slug}`);
  }

  return (
    <div className="app">
      <header className="topbar">
        <a
          href="#"
          className="brand"
          onClick={(event) => {
            event.preventDefault();
            open("");
          }}
        >
          ui-kit
        </a>
        <span className="topbar-note">
          {components.length} components · {guides.length} guides
        </span>
        <ThemeToggle />
      </header>
      <div className="docs">
        <aside>
          <input
            type="search"
            className="search"
            placeholder="Search components"
            aria-label="Search components"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <nav aria-label="Documentation">
            <a
              href="#"
              className={!doc && !guide ? "active" : undefined}
              onClick={(event) => {
                event.preventDefault();
                open("");
              }}
            >
              Overview
            </a>
            <p className="nav-label">Guides</p>
            {guides.map((candidate) => (
              <a
                key={candidate.slug}
                href={`#guides/${candidate.slug}`}
                className={candidate.slug === guide?.slug ? "active" : undefined}
                onClick={(event) => {
                  event.preventDefault();
                  openGuide(candidate.slug);
                }}
              >
                {candidate.title}
              </a>
            ))}
            <p className="nav-label">Components</p>
            {matches.map((candidate) => (
              <div className="nav-row" key={candidate.name}>
                <a
                  href={`#${candidate.name}`}
                  className={candidate.name === doc?.name && !apiRequested ? "active" : undefined}
                  onClick={(event) => {
                    event.preventDefault();
                    open(candidate.name);
                  }}
                >
                  {candidate.title}
                </a>
                {candidate.name === doc?.name ? (
                  <a
                    href={`#${candidate.name}/api`}
                    className={apiRequested ? "api-link active" : "api-link"}
                    aria-label={`${candidate.title}: API table`}
                    onClick={(event) => {
                      event.preventDefault();
                      open(`${candidate.name}/api`);
                    }}
                  >
                    API
                  </a>
                ) : null}
              </div>
            ))}
            {matches.length === 0 ? <p className="hint">Nothing matches that.</p> : null}
          </nav>
        </aside>
        <main>
          {guide ? (
            <GuidePage guide={guide} onOpenGuide={openGuide} />
          ) : doc ? (
            <ComponentPage doc={doc} />
          ) : (
            <Overview onOpen={open} onOpenGuide={openGuide} />
          )}
        </main>
      </div>
    </div>
  );
}

// Apply the stored theme before React mounts, so the first paint is not a
// flash of the wrong one.
initTheme();

createRoot(document.getElementById("root")!).render(<App />);