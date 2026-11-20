import { ComponentIndex } from "@/components/component-index";
import { CopyPrompt } from "@/components/site/copy-prompt";
import { HomeBlueprint } from "@/components/site/home-blueprint";
import { Logo } from "@/components/site/logo";
import { Stats } from "@/components/stats";
import { source } from "@/lib/source";
import { createFileRoute } from "@tanstack/react-router";
// fumadocs' framework adapter: TanStack Router's Link, navigated inside the router.
import { Link } from "fumadocs-core/framework";

const guides = [
  {
    url: "/docs/getting-started",
    title: "Getting started",
    summary: "Install the packages, and choose between a component that owns its DOM and an attaching layer over yours.",
  },
  {
    url: "/docs/react/state-and-events",
    title: "State and events (React)",
    summary: "The barrel or a subpath, event aliases, JSX content, compound overlays, and which grouping component to use.",
  },
  {
    url: "/docs/guides/styling",
    title: "Styling",
    summary: "The attributes are the API; tokens come from @ui-kit/styles by default, theming from data-theme.",
  },
  {
    url: "/docs/guides/keyboard-and-focus",
    title: "Keyboard and focus model",
    summary: "One tab stop per group, roving tabindex, and why Escape is answered by the top layer only.",
  },
  {
    url: "/docs/guides/server-rendering",
    title: "Server rendering",
    summary: "A description renders to a string with no DOM, React server-renders it, and hydration takes over.",
  },
  {
    url: "/docs/guides/accessibility",
    title: "Accessibility",
    summary: "The APG patterns behind the components, what the tests assert, and what the audit documented.",
  },
];

const reference = [
  {
    url: "/docs/tokens",
    title: "Tokens",
    summary: "Every --ui-* custom property in the token file, with both halves of each light-dark() pair.",
  },
  {
    url: "/docs/data-attributes",
    title: "Data attributes",
    summary: "The data-* and aria-* contract per family and per component, and the parts each component names.",
  },
  {
    url: "/docs/web-components/web-elements",
    title: "Web elements",
    summary: "Tags, attributes and properties from the custom-element adapter, derived from each prop schema.",
  },
  {
    url: "/docs/changelog",
    title: "Changelog",
    summary: "CHANGELOG.md rendered as a page: the milestones the git history closed.",
  },
];

function Rule() {
  return <div aria-hidden className="site-rule" />;
}

function SectionLead({ children }: { children: React.ReactNode }) {
  return <p className="site-section-lead">{children}</p>;
}

function Home() {
  return (
    <main className="site-home">
      <h1 className="site-hero-title">
        A component kit with its own kernel, for agents to build interfaces
        nobody has specified yet.
      </h1>

      <div className="site-hero-grid">
        <section aria-labelledby="home-kernel" className="site-poster">
          <p id="home-kernel" className="site-command">/kernel</p>
          <div className="site-essay">
            <p className="site-essay-open">
              Most kits hand an agent a finished component and hope the screen
              matches. Ours hands it the whole stack.
            </p>
            <p>
              The kernel decides what is open, focused and selected; the
              components write that state to{" "}
              <code>aria-*</code>, <code>data-*</code> and <code>data-part</code>;
              and one stylesheet keys off the attributes the behaviour actually
              sets.
            </p>
            <p>
              So an agent that has learned one component has learned the shape
              of every other one — and of the component nobody has written yet.
            </p>
            <p className="site-essay-sig">
              That&rsquo;s <Logo label="ui-kit" className="site-lockup-inline" />.
            </p>
          </div>
          <div className="site-poster-footer">
            <Link href="/docs/getting-started">Start with the kernel</Link>
            <Link href="/docs/react/components">Browse the components</Link>
          </div>
        </section>

        <div className="site-hero-side">
          <div className="site-hero-actions">
            <Link className="site-button site-button-dark" href="/docs">
              <span className="site-button-label">Read the Docs</span>
              <span aria-hidden className="site-button-arrow">→</span>
            </Link>
            <CopyPrompt />
          </div>
          <figure className="site-blueprint">
            <HomeBlueprint />
            <figcaption className="site-blueprint-caption">
              One listbox, three behaviours: the layer that holds it, the focus
              that roves it, the buffer that jumps it.
            </figcaption>
          </figure>
        </div>
      </div>

      <Rule />
      <section aria-labelledby="home-behaviours" className="site-section">
        <h2 id="home-behaviours" className="site-section-title">
          Behaviours? What are those?
        </h2>
        <SectionLead>
          They are the parts a component is made of: one tab stop per group,
          arrow keys that rove, a popup on the top layer, a dismissal order, a
          typeahead buffer, the ARIA a screen reader needs. The kit writes them
          once, and every component is assembled from them.
        </SectionLead>
        <Stats />
      </section>

      <Rule />
      <section aria-labelledby="home-components" className="site-section">
        <h2 id="home-components" className="site-section-title">
          And a component library <br />
          built on top of them.
        </h2>
        <SectionLead>
          Every component is made from the same behaviours and works in React,
          Vue, Solid, Svelte and Web Components. Its page is generated from the
          registry its examples run from, so the count below is the count that
          ships.
        </SectionLead>
        <ComponentIndex />
      </section>

      <Rule />
      <section aria-labelledby="home-guides" className="site-section site-section-two-up">
        <div>
          <h2 id="home-guides" className="site-section-title">
            The decisions
          </h2>
          <SectionLead>
            How the kit is put together, and why it is put together that way.
          </SectionLead>
        </div>
        <ul className="site-index-list">
          {guides.map((guide) => (
            <li key={guide.url}>
              <Link href={guide.url}>
                <span className="site-index-title">{guide.title}</span>
                <span className="site-index-summary">{guide.summary}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <Rule />
      <section aria-labelledby="home-reference" className="site-section site-section-two-up">
        <div>
          <h2 id="home-reference" className="site-section-title">
            The facts
          </h2>
          <SectionLead>
            The generated reference: every token, every attribute, every tag,
            and the changelog the git history closed.
          </SectionLead>
          <p className="site-muted">
            {source.getPages().length} pages are generated from the component
            registry, the token file, the attribute contract and the markdown in{" "}
            <code>src/content/docs</code>.
          </p>
        </div>
        <ul className="site-index-list">
          {reference.map((entry) => (
            <li key={entry.url}>
              <Link href={entry.url}>
                <span className="site-index-title">{entry.title}</span>
                <span className="site-index-summary">{entry.summary}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <div className="site-final-actions">
        <Link className="site-button site-button-dark" href="/docs/react/components">
          <span className="site-button-label">Browse Components</span>
          <span aria-hidden className="site-button-arrow">→</span>
        </Link>
        <CopyPrompt />
      </div>
    </main>
  );
}

/**
 * The home page. What app/page.tsx was: the same sections, in the same order, fed
 * by the same registry. It has no head() of its own - the root's title, of the
 * site's name, is this page's title.
 */
export const Route = createFileRoute("/")({ component: Home });
