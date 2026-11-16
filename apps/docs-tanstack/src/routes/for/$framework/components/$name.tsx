import { Example } from "@/components/example";
import { frameworkTabs, exampleVariantOf } from "@/lib/framework-live";
import { frameworkLabel, frameworks, isFramework, type FrameworkId } from "@/lib/framework-meta";
import { ogImageSize } from "@/lib/og-image";
import { pageTitle } from "@/lib/site";
import { registryComponent, registryComponents } from "@/lib/registry";
// fumadocs' framework adapter: TanStack Router's Link, navigated inside the router.
import { Link } from "fumadocs-core/framework";
import { createFileRoute, notFound } from "@tanstack/react-router";

// One component, one framework: the page a reader lands on from the framework
// section, and the page that says plainly which of the component's variants the
// adapter ports. It is static: every framework x component pair is generated, so
// the route list is the whole matrix rather than whatever happened to be linked.
//
// Every variant of the component is on the page, in registry order, each with
// the docs' own <Example> tab block: the figures open on the framework this page
// is about where that variant is ported, and on React where it is not, so a
// variant without a port is never hidden and never claimed.

interface PageExample {
  id: string;
  title: string;
  description: string;
  /** The adapter file this framework runs for the variant; undefined when not ported. */
  path: string | undefined;
}

interface PageData {
  component: string;
  framework: FrameworkId;
  label: string;
  title: string;
  description: string;
  /** Every variant of the component, in registry order. */
  examples: PageExample[];
  /** How many of them this framework ports. */
  ported: number;
  /** The adapter file for the ported variant, when one exists. */
  path: string | undefined;
}

function pageData(framework: FrameworkId, component: string): PageData | undefined {
  const doc = registryComponent(component);
  if (doc === undefined) {
    return undefined;
  }
  const examples: PageExample[] = doc.examples.map((example) => {
    const variant = exampleVariantOf(component, example.id);
    const tab = frameworkTabs(component, variant).find((entry) => entry.framework === framework);
    return {
      id: example.id,
      title: example.title,
      description: example.description,
      path: tab?.live === undefined ? undefined : tab.path,
    };
  });
  const firstPorted = examples.find((example) => example.path !== undefined);
  return {
    component,
    framework,
    label: frameworkLabel(framework),
    title: doc.title,
    description: doc.description,
    examples,
    ported: examples.filter((example) => example.path !== undefined).length,
    path: firstPorted?.path,
  };
}

/** A component's page in a framework; React's page is the component page itself. */
function frameworkHref(id: string, component: string): string {
  return id === "react" ? "/docs/components/" + component : "/for/" + id + "/components/" + component;
}

function FrameworkComponentPage() {
  const { framework, name } = Route.useParams();
  if (!isFramework(framework) || framework === "react") {
    throw notFound();
  }
  const data = pageData(framework, name);
  if (data === undefined) {
    throw notFound();
  }
  const siblings = frameworks.filter((entry) => entry.id !== framework);

  return (
    <main className="docs-home">
      <p className="docs-home-eyebrow">
        <Link href={"/for/" + framework}>ui-kit for {data.label}</Link>
      </p>
      <h1>
        {data.title} for {data.label}
      </h1>
      <p className="docs-home-lead">{data.description}</p>

      <p className="docs-component-meta">
        <code>
          @ui-kit/{data.component}
        </code>
        {data.path === undefined ? null : <span>{data.path}</span>}
        <Link href={"/docs/components/" + data.component}>The component page</Link>
      </p>

      <section className="docs-home-section">
        <h2>Examples</h2>
        <p className="docs-muted">
          {data.ported} of {data.examples.length} variants {data.ported === 1 ? "has" : "have"} a {data.label}{" "}
          example. Each figure below opens on the {data.label} tab where the port exists and on React where it
          does not; React&apos;s example runs in every one.
        </p>
        <div className="docs-framework-gallery">
          {data.examples.map((example) => (
            <section key={example.id}>
              <h3>{example.title}</h3>
              <p>{example.description}</p>
              <Example component={data.component} id={example.id} initial={data.framework} />
            </section>
          ))}
        </div>
      </section>

      <section className="docs-home-section">
        <h2>The same component in another framework</h2>
        <nav className="docs-home-actions" aria-label="The same component in another framework">
          {siblings.map((entry) => (
            <Link
              key={entry.id}
              className="docs-home-action"
              href={frameworkHref(entry.id, data.component)}
            >
              {entry.label}
            </Link>
          ))}
          <Link className="docs-home-action" href={"/for/" + framework}>
            All {data.label} components
          </Link>
        </nav>
      </section>

      <section className="docs-home-section">
        <h2>Components in {data.label}</h2>
        <ul className="docs-card-grid">
          {registryComponents.map((doc) => (
            <li key={doc.name}>
              <Link className="docs-card" href={frameworkHref(framework, doc.name)}>
                <span className="docs-card-title">{doc.title}</span>
                <code className="docs-card-path">{doc.name}</code>
                <span className="docs-card-meta">
                  {doc.examples.length} examples
                  {doc.spec === undefined ? null : " · " + doc.spec}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}

export const Route = createFileRoute("/for/$framework/components/$name")({
  // The framework x component matrix, minus React (its page is the component
  // page itself) - the same constraint generateStaticParams encoded.
  loader: ({ params }) => {
    if (!isFramework(params.framework) || params.framework === "react") {
      throw notFound();
    }
    if (pageData(params.framework, params.name) === undefined) {
      throw notFound();
    }
  },
  head: ({ params }) => {
    if (!isFramework(params.framework) || params.framework === "react") {
      return { meta: [] };
    }
    const doc = registryComponent(params.name);
    if (doc === undefined) {
      return { meta: [] };
    }
    const title = pageTitle(doc.title + " for " + frameworkLabel(params.framework));
    return {
      meta: [
        { title },
        { name: "description", content: doc.description },
        { property: "og:type", content: "article" },
        { property: "og:title", content: title },
        { property: "og:description", content: doc.description },
        { property: "og:image", content: "/og/for/" + params.framework },
        { property: "og:image:width", content: String(ogImageSize.width) },
        { property: "og:image:height", content: String(ogImageSize.height) },
        { property: "og:image:alt", content: title },
      ],
    };
  },
  component: FrameworkComponentPage,
});
