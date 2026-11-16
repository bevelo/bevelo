import { Example } from "@/components/example";
import { portedExampleId } from "@/lib/framework-live";
import { curatedComponents, frameworkLabel, frameworks, isFramework } from "@/lib/framework-meta";
import { ogImageSize } from "@/lib/og-image";
import { pageTitle } from "@/lib/site";
import { registryComponents, registryComponent } from "@/lib/registry";
// fumadocs' framework adapter: TanStack Router's Link, navigated inside the router.
import { Link } from "fumadocs-core/framework";
import { createFileRoute, notFound } from "@tanstack/react-router";

// The same docs, sectioned by framework: one page per adapter, and each of the
// curated components with its example live in every framework. The tabs are the
// component page's tabs, so a reader who follows the framework pages sees the
// same example, mounted the same way, as the docs' own example section.
//
// Every component also has a page of its own in each framework at
// /for/<framework>/components/<name>, which is what the gallery links to.

/**
 * A component's page in a framework. React's page is the component page itself:
 * the framework pages exist for the adapters whose examples are compiled
 * separately, so React is not given a second copy under /for.
 */
function componentHref(framework: string, component: string): string {
  return framework === "react" ? "/docs/components/" + component : "/for/" + framework + "/components/" + component;
}

const DESCRIPTION =
  "The same components, written for each adapter the kit ships: React, Vue, Solid and Svelte. Every example is the adapter's own file, compiled by that framework's own compiler and mounted in the browser.";

interface Example {
  name: string;
  title: string;
  description: string;
  /** The example the framework ports; undefined when no tab can run live. */
  exampleId: string | undefined;
}

function examples(): Example[] {
  return curatedComponents.flatMap((name) => {
    const doc = registryComponent(name);
    if (doc === undefined) {
      return [];
    }
    return [
      {
        name,
        title: doc.title,
        description: doc.description,
        exampleId: portedExampleId(
          name,
          doc.examples.map((entry) => entry.id),
        ),
      },
    ];
  });
}

function FrameworkPage() {
  const { framework } = Route.useParams();
  // Released: the loader threw for anything else, so this only narrows the type.
  if (!isFramework(framework)) {
    throw notFound();
  }
  const label = frameworkLabel(framework);
  const items = examples();
  const live = items.filter((item) => item.exampleId !== undefined).length;

  return (
    <main className="docs-home">
      <p className="docs-home-eyebrow">Framework sections</p>
      <h1>ui-kit for {label}</h1>
      <p className="docs-home-lead">{DESCRIPTION}</p>

      <nav className="docs-home-actions" aria-label="Framework">
        {frameworks.map((entry) => (
          <Link
            key={entry.id}
            className="docs-home-action"
            data-primary={entry.id === framework}
            href={"/for/" + entry.id}
            aria-current={entry.id === framework ? "page" : undefined}
          >
            {entry.label}
          </Link>
        ))}
        <Link className="docs-home-action" href="/docs">
          Read the docs
        </Link>
      </nav>

      <section className="docs-home-section">
        <h2>Examples</h2>
        <p className="docs-muted">
          {live} of {items.length} curated components run live in all four frameworks. Each tab mounts the
          adapter's own file from <code>examples/components/&lt;name&gt;/&lt;framework&gt;/</code>; the source
          is one toggle away.
        </p>
        <div className="docs-framework-gallery">
          {items.map((item) => (
            <section key={item.name}>
              <h3>
                <Link href={componentHref(framework, item.name)}>
                  {item.title} for {label}
                </Link>
              </h3>
              <p>{item.description}</p>
              {item.exampleId === undefined ? (
                <p className="docs-example-error" role="note">
                  No adapter example for {item.title} yet, so there is nothing to mount here. The component
                  itself ships for {label} in <code>@ui-kit/{item.name}</code>;{" "}
                  <Link href={"/docs/components/" + item.name}>the component page</Link> has the React one.
                </p>
              ) : (
                <Example key={item.exampleId} component={item.name} id={item.exampleId} initial={framework} />
              )}
            </section>
          ))}
        </div>
      </section>

      <section className="docs-home-section">
        <h2>All components in {label}</h2>
        <p className="docs-muted">
          Every component has a page in this framework, whether or not its example has been ported yet.{" "}
          {registryComponents.length} components, {registryComponents.length} pages.
        </p>
        <ul className="docs-card-grid">
          {registryComponents.map((doc) => (
            <li key={doc.name}>
              <Link className="docs-card" href={componentHref(framework, doc.name)}>
                <span className="docs-card-title">{doc.title}</span>
                <code className="docs-card-path">{doc.name}</code>
                <span className="docs-card-description">{doc.description}</span>
                <span className="docs-card-meta">
                  @ui-kit/{doc.name} for {label}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}

export const Route = createFileRoute("/for/$framework/")({
  // Every adapter has a page and nothing else does, which is what
  // `dynamicParams = false` said under Next: the loader is where an unknown
  // framework becomes a 404 instead of an empty page.
  loader: ({ params }) => {
    if (!isFramework(params.framework)) {
      throw notFound();
    }
  },
  head: ({ params }) => {
    if (!isFramework(params.framework)) {
      return { meta: [] };
    }
    const label = frameworkLabel(params.framework);
    const title = pageTitle("ui-kit for " + label);
    return {
      meta: [
        { title },
        { name: "description", content: DESCRIPTION },
        { property: "og:type", content: "article" },
        { property: "og:title", content: title },
        { property: "og:description", content: DESCRIPTION },
        { property: "og:image", content: "/og/for/" + params.framework },
        { property: "og:image:width", content: String(ogImageSize.width) },
        { property: "og:image:height", content: String(ogImageSize.height) },
        { property: "og:image:alt", content: title },
      ],
    };
  },
  component: FrameworkPage,
});
