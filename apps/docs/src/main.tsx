import { Component, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { ErrorInfo, MouseEvent, ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { components, examples } from "@ui-kit/examples";
import type { ComponentDoc } from "@ui-kit/examples";
import prerendered from "./prerendered.json";
import { guides, guideBySlug, guideBlocks, guideHeadings } from "./content/guides";
import type { Guide } from "./content/guides";
import { authoringPage, contentVersion, subscribe as subscribeContent } from "./hmr";
import { renderMdx } from "./lib/mdx";
import { referenceRows } from "./lib/reference";
import { componentOfUrl, createSearchIndex, searchIndex, siteSearchPages } from "./lib/search";
import type { SearchResult } from "./lib/search";
import { ChangelogPage } from "./pages/Changelog";
import { CoreReferencePage } from "./pages/CoreReference";
import { DataAttributesPage } from "./pages/DataAttributes";
import { TokensPage, jumpTo } from "./pages/Tokens";
import { WebElementsPage } from "./pages/WebElements";
import { ThemeToggle, initTheme } from "./theme";
import { sourceFor, sourceForVariant, sourcePath } from "./sources";
import { Sink } from "./pages/Sink";
import {
  componentApiPath,
  componentPath,
  createRouter,
  guidePath,
  referencePath,
  ROUTE_GLOBAL,
} from "./router";
import type { Route } from "./router";
// The kit's own tokens and base layer first, then this app's chrome on top.
import "@ui-kit/styles/index.css";
// The examples' own layout classes (row, stack, muted) and their demo look.
import "@ui-kit/examples/styles.css";
// The reference kit's example style layer (tokens, base, per-component), scoped
// to [data-example]: the stage is the scope, so the examples get that look and
// this app's chrome keeps its own.
import "@ui-kit/examples/styles/index.css";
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

// The API table moved to lib/reference.ts, which reads the same runtime prop
// schema; the Core reference page and the Web elements page read it from there
// too, so the three cannot disagree about a component's props.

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
                href={guidePath(guide.slug)}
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
 * and a footer with the SOURCE toggle and the file's path. The head row's
 * heading carries the example's own anchor, so a reader can link one variant
 * rather than the whole page.
 *
 * The SOURCE panel opens the variant's own file when the generated tree has one
 * (examples/components/<name>/react/<variant>.tsx), and the component module
 * otherwise. The variant file is a generated reference to code that lives in the
 * module, so it is what a reader looking at one variant wants, and the module is
 * the fallback because it is the code and it is always there. The footer names
 * whichever of the two the panel is showing.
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
  // The variant file first, the module as the fall back (see sources.ts).
  const variant = sourceForVariant(component, example.id);
  const code = variant?.code ?? source;
  const path = variant?.path ?? sourcePath(component);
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
    if (code === undefined) {
      return;
    }
    await copyText(code);
    setCopied(true);
  }

  return (
    <section className="example" id={example.id}>
      <figure className="frame">
        <div className="frame-head">
          <h3>
            <span>{example.title}</span>
            <a
              className="anchor"
              href={componentPath(component) + "#" + example.id}
              aria-label={`Link to ${example.title}`}
            >
              #
            </a>
          </h3>
          <code className="frame-id">{example.id}</code>
        </div>
        <p className="frame-desc">{example.description}</p>
        <ExampleBoundary key={example.id} id={example.id} markup={markup}>
          <div className="stage" data-example={example.id}>
            <div data-example-content>
              <example.render />
            </div>
          </div>
        </ExampleBoundary>
        <div className="frame-foot">
          {code === undefined ? (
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
              <code className="frame-path">{path}</code>
            </>
          )}
        </div>
        {code === undefined ? null : (
          <div className="frame-code" id={codeId} hidden={!sourceOpen}>
            <div className="code-block">
              <button type="button" className="copy" onClick={copy} aria-live="polite">
                {copied ? "Copied" : "Copy"}
              </button>
              <pre tabIndex={0}>
                <code>{code}</code>
              </pre>
            </div>
          </div>
        )}
      </figure>
    </section>
  );
}

function ComponentPage({ doc, onOpenApi }: { doc: ComponentDoc; onOpenApi: () => void }) {
  const rows = referenceRows(doc.name);
  const source = sourceFor(doc.name);
  // The page is long by design — every example is mounted — so it opens with a
  // table of contents rather than making a reader scroll to find the API table.
  const toc = [
    ...doc.examples.map((example) => ({ id: example.id, label: example.title })),
    ...(doc.keyboard?.length ? [{ id: "keyboard", label: "Keyboard" }] : []),
    ...(doc.notes?.length ? [{ id: "notes", label: "Notes" }] : []),
    ...(rows.length ? [{ id: "api", label: "API" }] : []),
  ];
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
                  href={componentApiPath(doc.name)}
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

      <nav className="toc" aria-label={"On this page: " + doc.title}>
        <p className="section-label">On this page</p>
        <ul>
          {toc.map((entry) => (
            <li key={entry.id}>
              <button type="button" onClick={() => jumpTo(entry.id)}>
                {entry.label}
              </button>
            </li>
          ))}
        </ul>
      </nav>

      {doc.examples.map((example) => (
        <ExampleBlock key={example.id} example={example} component={doc.name} source={source} />
      ))}

      {doc.keyboard?.length ? (
        <section className="block" id="keyboard">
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
        <section className="block" id="notes">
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
            Generated from the component's prop schema, so this table cannot drift from the code. A
            prop whose default is an em dash is required in the only sense the contract has: nothing
            stands in for it, so the component receives undefined unless the host passes it.
          </p>
          <table>
            <thead>
              <tr>
                <th>Prop</th>
                <th>Kind</th>
                <th>Default</th>
                <th>Required</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.name}>
                  <td>
                    <code>{row.name}</code>
                    {row.choices === undefined ? null : (
                      <span className="chip-note">{row.choices.join(" · ")}</span>
                    )}
                  </td>
                  <td>{row.kind}</td>
                  <td>
                    <code>{row.initial}</code>
                  </td>
                  <td>{row.required ? "yes" : "no"}</td>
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
 * A written guide. The body is authored as .mdx (content/<slug>.mdx) and
 * compiled by lib/mdx.ts at build time; the header, the table of contents and
 * the previous/next links come from the same compiled document, so a guide
 * cannot be added without appearing in the sidebar and in the reading order.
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
      <nav className="toc" aria-label={"On this page: " + guide.title}>
        <p className="section-label">On this page</p>
        <ul>
          {guideHeadings(guide).map((heading) => (
            <li key={heading.id}>
              <button type="button" onClick={() => jumpTo(heading.id)}>
                {heading.text}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      {renderMdx(guideBlocks(guide))}
      <nav className="guide-nav" aria-label="Guides">
        {previous ? (
          <a
            href={guidePath(previous.slug)}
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
            href={guidePath(next.slug)}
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

/**
 * One search hit: the kind of thing that matched, the snippet with its terms
 * marked, and where it goes. The snippet is written by lib/search.ts from the
 * page's own text, so the only HTML in it is the mark element it added.
 */
function SearchHit({ result, onOpen }: { result: SearchResult; onOpen: (url: string) => void }) {
  return (
    <a
      className="search-hit"
      href={result.url}
      onClick={(event) => {
        event.preventDefault();
        onOpen(result.url.startsWith("#") ? result.url.slice(1) : result.url);
      }}
    >
      <span className="search-hit-type">{result.type === "page" ? "page" : result.type}</span>
      <span
        className="search-hit-text"
        // The snippet is the page's own text with the matched terms wrapped in
        // mark by lib/search.ts; nothing else in it is markup.
        dangerouslySetInnerHTML={{ __html: result.content }}
      />
    </a>
  );
}

/**
 * The reference pages: the ones that are not a component, a guide or an example.
 * They are data for the same reason the guides are — the sidebar, the routes and
 * the search index all read this list, so a page cannot exist in one and not the
 * others.
 */
const REFERENCE_PAGES = [
  {
    route: "tokens",
    title: "Tokens",
    summary: "Every --ui-* custom property in effect, with its light and dark value and a swatch.",
    render: () => <TokensPage />,
  },
  {
    route: "data-attributes",
    title: "Data attributes",
    summary: "The data-* and aria-* contract per component, grouped by what the attribute is for.",
    render: () => <DataAttributesPage />,
  },
  {
    route: "core-reference",
    title: "Core reference",
    summary: "The packages and the modules each exports, read from the manifests and entry files.",
    render: () => <CoreReferencePage />,
  },
  {
    route: "web-elements",
    title: "Web elements",
    summary: "The custom-element API: tag, attributes, properties and events for every component.",
    render: () => <WebElementsPage />,
  },
  {
    route: "authoring",
    title: "Authoring MDX",
    summary: "The subset the docs compiler accepts, described in the subset and rendered by it live.",
    // The page compiles its own .mdx at module load, so an edit has to reach a
    // fresh copy of the module rather than a new block tree. The boundary
    // re-imports it and bumps; this reads whichever copy is current.
    render: () => {
      const Page = authoringPage();
      return <Page />;
    },
  },
  {
    route: "changelog",
    title: "Changelog",
    summary: "The repo's CHANGELOG.md, parsed and rendered by the same markdown parser as the guides.",
    render: () => <ChangelogPage />,
  },
];

const REFERENCE_SEARCH_PAGES = REFERENCE_PAGES.map((page) => ({
  url: "#" + page.route,
  title: page.title,
  summary: page.summary,
}));

/**
 * The site's routes, as data. The router knows the shapes of routes
 * (/components/<name>, /guides/<slug>, /<reference>); which components, guides
 * and reference pages exist is this site's business, so it is passed in from
 * the registries the pages already render from. siteRoutes is the same answer
 * for the prerenderer, so the build cannot write a page the app does not route
 * to, or miss one it does.
 */
const router = createRouter({
  components: components.map((doc) => doc.name),
  guides: guides.map((guide) => guide.slug),
  reference: REFERENCE_PAGES.map((page) => page.route),
  // Legacy #button-basic links: an example id belongs to its component's page.
  exampleOwner: new Map(examples.map((example) => [example.id, example.component])),
});

/** Every route the build prerenders, in the order a reader meets them. */
export const siteRoutes: readonly string[] = [
  "/",
  "/sink",
  ...REFERENCE_PAGES.map((page) => referencePath(page.route)),
  ...guides.map((guide) => guidePath(guide.slug)),
  ...components.flatMap((doc) => [componentPath(doc.name), componentApiPath(doc.name)]),
];

/**
 * Link props for an in-app path: the real href, and in-page navigation unless
 * the reader asked for a new tab or window (the modifier keys and the middle
 * button stay the browser's).
 */
function navProps(path: string) {
  return {
    href: router.href(path),
    onClick: (event: MouseEvent<HTMLAnchorElement>) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      event.preventDefault();
      router.navigate(path);
    },
  };
}

/** The document title for a route: "<page> · ui-kit docs". */
function titleFor(
  route: Route,
  doc: ComponentDoc | undefined,
  guide: Guide | undefined,
  reference: (typeof REFERENCE_PAGES)[number] | undefined,
): string {
  const suffix = " · ui-kit docs";
  switch (route.kind) {
    case "overview":
      return "ui-kit docs";
    case "not-found":
      return "Page not found" + suffix;
    case "sink":
      return "Sink" + suffix;
    case "guide":
      return (guide?.title ?? "Guide") + suffix;
    case "reference":
      return (reference?.title ?? "Reference") + suffix;
    case "component":
      return (doc?.title ?? "Component") + (route.api ? " API" : "") + suffix;
  }
}

/**
 * The 404 page: a route like any other, rendered for a path the site does not
 * have and written to dist/404.html, so a static host has it before JS runs.
 */
function NotFoundPage() {
  return (
    <article className="overview">
      <header className="overview-intro">
        <p className="eyebrow">404</p>
        <h1>Page not found</h1>
        <p className="lead">
          This address does not name a page on this site. The link may come from an older version
          of the docs, or the page may have moved.
        </p>
        <p>
          <a {...navProps("/")}>← Back to the overview</a>
        </p>
      </header>
    </article>
  );
}

function App() {
  const [query, setQuery] = useState("");
  // The URL is the route (router.ts): a path, not a hash. The router is the one
  // reader of the location - it parses pathname, keeps the back button and the
  // legacy # links working - and its snapshot is what this component renders.
  const route = useSyncExternalStore(router.subscribe, router.current);
  // A content edit recompiles the guide list in place and bumps this version. The
  // route does not change, so the page is patched rather than navigated to: the
  // scroll position and every open panel survive the edit. Reading the version is
  // what makes React render again; the guide page then finds the recompiled guide.
  const contentUpdates = useSyncExternalStore(subscribeContent, contentVersion);

  const doc =
    route.kind === "component"
      ? components.find((candidate) => candidate.name === route.name)
      : undefined;
  const guide = route.kind === "guide" ? guideBySlug(route.slug) : undefined;
  // /sink is the tile page: the same bento the playground renders, embedded.
  const sink = route.kind === "sink";
  const reference =
    route.kind === "reference"
      ? REFERENCE_PAGES.find((page) => page.route === route.route)
      : undefined;

  // The API table lives on the component page, so its URL only has to move the
  // viewport to it; an example anchor does the same for its block. Every other
  // route starts at the top. The fragment is part of the route, so a link to a
  // different example on the same page runs this again.
  useEffect(() => {
    if (route.kind === "component" && route.fragment !== undefined) {
      document.getElementById(route.fragment)?.scrollIntoView?.({ block: "start" });
      return;
    }
    if (route.kind === "component" && route.api) {
      document.getElementById("api")?.scrollIntoView?.({ block: "start" });
      return;
    }
    window.scrollTo({ top: 0 });
  }, [route]);

  // The title follows the route, so a tab, a link preview and the prerendered
  // document all say the same thing. The static build gets it from this effect
  // running during the prerender render.
  const pageTitle = titleFor(route, doc, guide, reference);
  useEffect(() => {
    document.title = pageTitle;
  }, [pageTitle]);
  // Search is one index over the registry, the guides and the reference pages,
  // scored by lib/search.ts. A production build builds it once; while a dev server
  // is running, an edited guide rebuilds it, because a hit must not quote a
  // sentence the page no longer says.
  const searchPages = useMemo(
    () => siteSearchPages(components, REFERENCE_SEARCH_PAGES),
    [contentUpdates],
  );
  const searchIndexEntries = useMemo(() => createSearchIndex(searchPages), [searchPages]);
  const results = useMemo(
    () => (query.trim() === "" ? [] : searchIndex(searchIndexEntries, query, 24)),
    [searchIndexEntries, query],
  );
  // The sidebar shows components in the order the search ranks them, so the
  // best match is the first entry in both places; a query that matches no
  // component falls back to the plain registry order with nothing to offer.
  const ranked = useMemo(() => {
    const names: string[] = [];
    for (const result of results) {
      const name = componentOfUrl(components, result.url);
      if (name !== undefined && !names.includes(name)) {
        names.push(name);
      }
    }
    return names.flatMap((name) => components.filter((candidate) => candidate.name === name));
  }, [results]);
  const matches = query.trim() === "" ? components : ranked;

  // The two ways into a page, named for what the page is rather than for how
  // the URL is spelled: the router owns the spelling.
  function open(name: string) {
    router.navigate(componentPath(name));
  }

  function openGuide(slug: string) {
    router.navigate(guidePath(slug));
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-inner">
          <a {...navProps("/")} className="brand">
            ui-kit
          </a>
          <div className="search-wrap">
            <input
              type="search"
              className="search"
              placeholder="Search the kit"
              aria-label="Search components, guides and reference pages"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  setQuery("");
                }
              }}
            />
            {query.trim() === "" ? null : (
              <div className="search-results" role="region" aria-label="Search results">
                {results.length === 0 ? (
                  <p className="hint">Nothing matches that.</p>
                ) : (
                  results.slice(0, 10).map((result) => (
                    <SearchHit
                      key={result.id}
                      result={result}
                      onOpen={(url) => {
                        setQuery("");
                        // The search index speaks the old hash URLs ("#button");
                        // the router is the one place that has to read them.
                        router.navigate(router.resolve(url) ?? "/");
                      }}
                    />
                  ))
                )}
              </div>
            )}
          </div>
          <ThemeToggle />
        </div>
      </header>
      <div className="docs">
        <aside>
          <nav aria-label="Documentation">
            <a {...navProps("/")} className={route.kind === "overview" ? "active" : undefined}>
              Overview
            </a>
            <a {...navProps("/sink")} className={sink ? "active" : undefined}>
              Sink
            </a>
            <p className="nav-label">Reference</p>
            {REFERENCE_PAGES.map((page) => (
              <a
                key={page.route}
                {...navProps(referencePath(page.route))}
                className={page.route === reference?.route ? "active" : undefined}
              >
                {page.title}
              </a>
            ))}
            <p className="nav-label">Guides</p>
            {guides.map((candidate) => (
              <a
                key={candidate.slug}
                {...navProps(guidePath(candidate.slug))}
                className={candidate.slug === guide?.slug ? "active" : undefined}
              >
                {candidate.title}
              </a>
            ))}
            <p className="nav-label">Components</p>
            {matches.map((candidate) => (
              <div className="nav-row" key={candidate.name}>
                <a
                  {...navProps(componentPath(candidate.name))}
                  className={
                    candidate.name === doc?.name && route.kind === "component" && !route.api
                      ? "active"
                      : undefined
                  }
                >
                  {candidate.title}
                </a>
                {candidate.name === doc?.name ? (
                  <a
                    {...navProps(componentApiPath(candidate.name))}
                    className={
                      route.kind === "component" && route.api ? "api-link active" : "api-link"
                    }
                    aria-label={`${candidate.title}: API table`}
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
          {route.kind === "overview" ? (
            <Overview onOpen={open} onOpenGuide={openGuide} />
          ) : sink ? (
            <Sink />
          ) : reference !== undefined ? (
            reference.render()
          ) : guide ? (
            <GuidePage guide={guide} onOpenGuide={openGuide} />
          ) : doc ? (
            <ComponentPage doc={doc} onOpenApi={() => router.navigate(componentApiPath(doc.name))} />
          ) : (
            <NotFoundPage />
          )}
        </main>
      </div>
    </div>
  );
}

// Apply the stored theme before React mounts, so the first paint is not a
// flash of the wrong one.
initTheme();

export { App };

// The prerenderer (scripts/prerender-pages.mjs) imports this module for App and
// siteRoutes, sets the route global, and renders each route itself; only a
// browser boots the app from here. The prerendered markup is not hydrated:
// React creates the tree again and replaces #root's children, because the
// components create their own DOM on mount (see the prerenderer's header).
const prerendering = typeof (globalThis as Record<string, unknown>)[ROUTE_GLOBAL] === "string";
if (!prerendering) {
  createRoot(document.getElementById("root")!).render(<App />);
}
