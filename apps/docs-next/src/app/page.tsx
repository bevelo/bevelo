import { ComponentIndex } from "@/components/component-index";
import { Stats } from "@/components/stats";
import { source } from "@/lib/source";
import Link from "next/link";

const guides = [
  {
    url: "/docs/getting-started",
    title: "Getting started",
    summary: "Install the packages, and choose between a component that owns its DOM and an attaching layer over yours.",
  },
  {
    url: "/docs/using-react",
    title: "Using it from React",
    summary: "The barrel or a subpath, event aliases, JSX content, compound overlays, and which grouping component to use.",
  },
  {
    url: "/docs/styling",
    title: "Styling",
    summary: "The attributes are the API; tokens and a base layer come from @ui-kit/styles, theming from data-theme.",
  },
  {
    url: "/docs/keyboard-and-focus",
    title: "Keyboard and focus model",
    summary: "One tab stop per group, roving tabindex, and why Escape is answered by the top layer only.",
  },
  {
    url: "/docs/server-rendering",
    title: "Server rendering",
    summary: "A description renders to a string with no DOM, React server-renders it, and hydration takes over.",
  },
  {
    url: "/docs/accessibility",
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
    url: "/docs/web-elements",
    title: "Web elements",
    summary: "Tags, attributes and properties from the custom-element adapter, derived from each prop schema.",
  },
  {
    url: "/docs/changelog",
    title: "Changelog",
    summary: "CHANGELOG.md rendered as a page: the milestones the git history closed.",
  },
];

export default function Home() {
  return (
    <main className="docs-home">
      <p className="docs-home-eyebrow">Component kit</p>
      <h1>ui-kit</h1>
      <p className="docs-home-lead">
        A component kit with its own kernel: a signal graph, a state machine runtime, a description renderer and a
        platform layer, with motion, drag and drop, virtualisation and dates as packages of their own. Components own
        their DOM; the attaching layer supplies behaviour to markup the host already wrote.
      </p>
      <div className="docs-home-actions">
        <Link className="docs-home-action" data-primary="true" href="/docs">
          Read the docs
        </Link>
        <Link className="docs-home-action" href="/docs/components">
          Browse components
        </Link>
      </div>

      <Stats />

      <section className="docs-home-section">
        <h2>Components</h2>
        <ComponentIndex />
      </section>

      <section className="docs-home-section">
        <h2>Guides</h2>
        <ul className="docs-home-guides">
          {guides.map((guide) => (
            <li key={guide.url}>
              <Link href={guide.url}>
                <span>{guide.title}</span>
                <span>{guide.summary}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="docs-home-section">
        <h2>Reference</h2>
        <ul className="docs-home-guides">
          {reference.map((entry) => (
            <li key={entry.url}>
              <Link href={entry.url}>
                <span>{entry.title}</span>
                <span>{entry.summary}</span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="docs-muted">
          {source.getPages().length} pages are generated from the component registry, the token file,
          the attribute contract and the markdown in <code>src/content/docs</code>.
        </p>
      </section>
    </main>
  );
}
