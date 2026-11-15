import { Example } from "@/components/example";
import { frameworkTabs, exampleVariantOf, portedExampleId } from "@/lib/framework-live";
import { frameworkLabel, frameworks, isFramework, type FrameworkId } from "@/lib/framework-meta";
import { ogImageSize } from "@/lib/og";
import { registryComponent, registryComponents } from "@/lib/registry";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

// One component, one framework: the page a reader lands on from the framework
// section, and the page that says plainly when an adapter example has not been
// written yet. It is static: every framework x component pair is generated, so
// the route list is the whole matrix rather than whatever happened to be linked.
//
// The example is the docs' own <Example> tab block, starting on the framework
// the page is about, so the React one is right there next to it and the source
// for every framework is one toggle away.

export const dynamicParams = false;

interface PageData {
  component: string;
  framework: FrameworkId;
  label: string;
  title: string;
  description: string;
  /** The example id this component's framework ports, when one exists. */
  exampleId: string | undefined;
  /** The adapter file, when one exists. */
  path: string | undefined;
}

function pageData(framework: FrameworkId, component: string): PageData | undefined {
  const doc = registryComponent(component);
  if (doc === undefined) {
    return undefined;
  }
  const ids = doc.examples.map((entry) => entry.id);
  const exampleId = portedExampleId(component, ids);
  const variant = exampleId === undefined ? undefined : exampleVariantOf(component, exampleId);
  const tab =
    variant === undefined
      ? undefined
      : frameworkTabs(component, variant).find((entry) => entry.framework === framework);
  return {
    component,
    framework,
    label: frameworkLabel(framework),
    title: doc.title,
    description: doc.description,
    exampleId,
    path: tab?.live === undefined ? undefined : tab.path,
  };
}

/** A component's page in a framework; React's page is the component page itself. */
function frameworkHref(id: string, component: string): string {
  return id === "react" ? "/docs/components/" + component : "/for/" + id + "/components/" + component;
}

export default async function FrameworkComponentPage({
  params,
}: {
  params: Promise<{ framework: string; name: string }>;
}) {
  const { framework, name } = await params;
  if (!isFramework(framework) || framework === "react") {
    notFound();
  }
  const data = pageData(framework, name);
  if (data === undefined) {
    notFound();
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
        <h2>Example</h2>
        {data.exampleId === undefined ? (
          <p className="docs-example-error" role="note">
            There is no {data.label} example for {data.title} yet, so this page has nothing to mount. The
            component ships for {data.label} — the adapter is in <code>@ui-kit/{data.component}</code> — but
            nothing under <code>examples/components/{data.component}/{framework}/</code> is compiled yet.
            <br />
            <Link href={"/docs/components/" + data.component}>The React example</Link> is on the component
            page.
          </p>
        ) : (
          <Example component={data.component} id={data.exampleId} initial={framework} />
        )}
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

export function generateStaticParams() {
  // React keeps the component page itself, so the framework x component matrix
  // only needs the adapters that have their own examples: 3 x 61 = 183 pages.
  return frameworks
    .filter((framework) => framework.id !== "react")
    .flatMap((framework) => registryComponents.map((doc) => ({ framework: framework.id, name: doc.name })));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ framework: string; name: string }>;
}): Promise<Metadata> {
  const { framework, name } = await params;
  if (!isFramework(framework) || framework === "react") {
    return {};
  }
  const doc = registryComponent(name);
  if (doc === undefined) {
    return {};
  }
  const label = frameworkLabel(framework);
  const title = doc.title + " for " + label;
  return {
    title,
    description: doc.description,
    openGraph: {
      title,
      description: doc.description,
      images: [{ url: "/og/for/" + framework, ...ogImageSize, alt: title }],
    },
  };
}
