import { Component, useEffect, useState } from "react";
import type { ErrorInfo, ReactNode } from "react";
import { createRoot } from "react-dom/client";
import * as core from "@ui-kit/core";
import { components, examples } from "@ui-kit/examples";
import type { ComponentDoc } from "@ui-kit/examples";
import prerendered from "./prerendered.json";
import { guides, guideBySlug } from "./guides";
import type { Guide } from "./guides";
import { ThemeToggle, initTheme } from "./theme";
import { sourceFor, sourcePath } from "./sources";
// The kit's own tokens and base layer first, then this app's chrome on top.
import "@ui-kit/styles/index.css";
// The examples' own layout classes (row, stack, muted) and their demo look.
import "@ui-kit/examples/styles.css";
import "./styles.css";

// The examples' markup, rendered at build time by
// examples/scripts/prerender.mjs (pnpm --filter @ui-kit/examples prerender).
// Generated file: do not edit prerendered.json by hand.
//
// Why it still exists: it is a build artefact of the no-JavaScript story, not a
// UI mode. Every example is mounted for real when its page opens; the snapshot
// is only shown for an example whose mount throws, so a reader sees that
// example's build-time markup instead of a blank stage. Nothing here is
// hydration — the two renders are independent, and the snapshot has no
// behaviour (it was serialised from a jsdom mount, before any interaction).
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
 *
 * The page a reader lands on is deliberate: a short intro, the counts as one
 * quiet meta row, then the component grid — every card is a real destination
 * with its package subpath and its own one-line description, because a list of
 * names is a table of contents, not a front page.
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
      <header className="overview-intro">
        <p className="eyebrow">Component kit</p>
        <h1>ui-kit</h1>
        <p className="lead">
          A component kit with its own kernel: a signal graph, a state machine runtime, a
          description renderer and a platform layer, with motion, drag and drop, virtualisation
          and dates as packages of their own. Components own their DOM; the attaching layer
          supplies behaviour to markup the host already wrote.
        </p>
      </header>

      <dl className="meta-row">
        <div>
          <dt>Components</dt>
          <dd>{components.length}</dd>
        </div>
        <div>
          <dt>Examples</dt>
          <dd>{exampleCount}</dd>
        </div>
        <div>
          <dt>APG patterns</dt>
          <dd>{withPattern}</dd>
        </div>
        <div>
          <dt>Guides</dt>
          <dd>{guides.length}</dd>
        </div>
      </dl>

      <section className="block">
        <h2 className="section-label">Components</h2>
        <ul className="card-grid">
          {components.map((doc) => (
            <li key={doc.name}>
              <button type="button" className="card" onClick={() => onOpen(doc.name)}>
                <span className="card-title">{doc.title}</span>
                <code className="card-path">{doc.name}</code>
                <span className="card-desc">{doc.description}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="block">
        <h2 className="section-label">Guides</h2>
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
    </article>
  );
}

/**
 * A last resort for one example, and the only remaining reader of
 * prerendered.json.
 *
 * The examples are the product, so every one of them is mounted: the first paint
 * of a component page runs each example's real code. That is what makes the page
 * interactive without a click, and it is why the old Static/Live control is
 * gone — there is nothing left to choose between.
 *
 * The build-time markup still earns its place as a failure path. An example that
 * throws while mounting takes its boundary down with it; the boundary then shows
 * that example's snapshot, so the rest of the page and the reader's place in it
 * survive. It is not hydration and not a mode: the live branch and the snapshot
 * are separate renders, and the snapshot has no behaviour at all.
 */
class ExampleBoundary extends Component<
  { id: string; markup: string | undefined; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    // Visible in the console of whoever is writing the example; the page itself
    // only says that the fallback is a fallback.
    console.warn(
      `ui-kit docs: example "${this.props.id}" failed to mount; showing its build-time markup instead.`,
      error,
      info.componentStack,
    );
  }

  render(): ReactNode {
    if (!this.state.failed) {
      return this.props.children;
    }
    if (this.props.markup === undefined) {
      return (
        <div className="stage" role="note">
          <p className="hint">
            This example could not be mounted here, and the build had no markup for it either.
          </p>
        </div>
      );
    }
    return (
      <>
        <div className="stage" dangerouslySetInnerHTML={{ __html: this.props.markup }} />
        <p className="hint">
          This example failed to mount, so its build-time markup is shown instead. It looks right
          and does nothing: the snapshot is a serialisation of the no-JavaScript render, not a
          second renderer.
        </p>
      </>
    );
  }
}

/**
 * The module that produced an example, as text, with a way to take it away.
 *
 * The example frame's footer owns the SOURCE toggle and the module's file path;
 * this is what the toggle reveals, so the code stays supporting evidence rather
 * than a second view of the page. The text is the module itself, loaded at build
 * time by sources.ts — the same file the example came from, so the panel cannot
 * show code that never ran.
 *
 * The copy button sits in the code block's own top-right corner rather than in
 * a head row: it copies the block, so it belongs to the block.
 */
async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // The async clipboard needs a secure context and a permission; the
    // selection copy is the fallback where it is unavailable.
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    document.execCommand("copy");
    area.remove();
  }
}

/**
 * One example, mounted.
 *
 * An example is a frame, and the frame has three parts: a head row with the
 * title and the example's own id in mono, the stage the real code renders into,
 * and a footer with the SOURCE toggle and the module's file path. The head row's
 * heading carries the example's own anchor, so a reader can link one variant
 * rather than the whole page.
 *
 * The stage renders the example's real code; the error boundary above catches a
 * mount failure and swaps in the prerendered snapshot for that id. The boundary
 * is keyed by the example so a failure cannot outlive its example when the route
 * changes.
 */
function ExampleBlock({
  example,
  component,
  source,
}: {
  example: ComponentDoc["examples"][number];
  component: string;
  source: string | undefined;
}) {
  const markup = prerenderedMarkup[example.id];
  const [sourceOpen, setSourceOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const codeId = `${example.id}-source`;

  // "Copied" is feedback, not state the page keeps: it reverts on its own.
  useEffect(() => {
    if (!copied) {
      return;
    }
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function copy() {
    if (source === undefined) {
      return;
    }
    await copyText(source);
    setCopied(true);
  }

  return (
    <section className="example" id={example.id}>
      <figure className="frame">
        <div className="frame-head">
          <h3>
            <span>{example.title}</span>
            <a className="anchor" href={`#${example.id}`} aria-label={`Link to ${example.title}`}>
              #
            </a>
          </h3>
          <code className="frame-id">{example.id}</code>
        </div>
        <p className="frame-desc">{example.description}</p>
        <ExampleBoundary key={example.id} id={example.id} markup={markup}>
          <div className="stage">
            <example.render />
          </div>
        </ExampleBoundary>
        <div className="frame-foot">
          {source === undefined ? (
            <span className="frame-path" />
          ) : (
            <>
              <button
                type="button"
                className="source-toggle"
                aria-expanded={sourceOpen}
                aria-controls={codeId}
                onClick={() => setSourceOpen((open) => !open)}
              >
                Source
              </button>
              <code className="frame-path">{sourcePath(component)}</code>
            </>
          )}
        </div>
        {source === undefined ? null : (
          <div className="frame-code" id={codeId} hidden={!sourceOpen}>
            <div className="code-block">
              <button type="button" className="copy" onClick={copy} aria-live="polite">
                {copied ? "Copied" : "Copy"}
              </button>
              <pre tabIndex={0}>
                <code>{source}</code>
              </pre>
            </div>
          </div>
        )}
      </figure>
    </section>
  );
}

function ComponentPage({ doc, onOpenApi }: { doc: ComponentDoc; onOpenApi: () => void }) {
  const rows = apiRows(doc.name);
  const source = sourceFor(doc.name);
  return (
    <article>
      <header className="hero">
        <p className="eyebrow">Component</p>
        <h1>
          {doc.title}
          <span className="tag">{doc.name}</span>
        </h1>
        <p className="lead">{doc.description}</p>
        <dl className="meta">
          {doc.spec ? (
            <div>
              <dt>Pattern</dt>
              <dd>{doc.spec}</dd>
            </div>
          ) : null}
          <div>
            <dt>Examples</dt>
            <dd>{doc.examples.length}</dd>
          </div>
          {rows.length ? (
            <div>
              <dt>Reference</dt>
              <dd>
                <a
                  href={`#${doc.name}/api`}
                  onClick={(event) => {
                    event.preventDefault();
                    onOpenApi();
                  }}
                >
                  API table
                </a>
              </dd>
            </div>
          ) : null}
        </dl>
      </header>

      {doc.examples.map((example) => (
        <ExampleBlock key={example.id} example={example} component={doc.name} source={source} />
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
        <h1>{guide.title}</h1>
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
  const base = apiRequested ? active.slice(0, -"/api".length) : active;
  // An example has an id of its own and is a route of its own: #button-basic
  // opens the button page with that example at the top. It keeps one page per
  // component while making a single variant linkable.
  const exampleAnchor = base
    ? examples.find((candidate) => candidate.id === base)
    : undefined;
  const route = exampleAnchor ? exampleAnchor.component : base;
  const guide = route.startsWith("guides/") ? guideBySlug(route.slice("guides/".length)) : undefined;
  const doc = !guide && route ? components.find((candidate) => candidate.name === route) : undefined;

  // The API table lives on the component page, so the sidebar's API entry only
  // has to move the viewport to it; a reader arriving with #<name>/api in the
  // URL starts at the table. An example anchor does the same for its block.
  // Every other route starts at the top.
  useEffect(() => {
    if (apiRequested && doc) {
      document.getElementById("api")?.scrollIntoView?.({ block: "start" });
      return;
    }
    if (exampleAnchor && doc) {
      document.getElementById(exampleAnchor.id)?.scrollIntoView?.({ block: "start" });
      return;
    }
    window.scrollTo({ top: 0 });
  }, [active, apiRequested, doc, exampleAnchor]);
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
        <div className="topbar-inner">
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
          <input
            type="search"
            className="search"
            placeholder="Search components"
            aria-label="Search components"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <ThemeToggle />
        </div>
      </header>
      <div className="docs">
        <aside>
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
            <ComponentPage doc={doc} onOpenApi={() => open(`${doc.name}/api`)} />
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