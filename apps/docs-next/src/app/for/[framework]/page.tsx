import { ComponentIndex } from "@/components/component-index";
import { FrameworkTabs } from "@/components/framework-tabs";
import { frameworkExample } from "@/lib/frameworks";
import { curatedComponents, frameworkLabel, frameworks, isFramework } from "@/lib/framework-meta";
import { registryComponent } from "@/lib/registry";
import { ogImageSize } from "@/lib/og";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

// The same docs, sectioned by framework: one page per adapter with the same
// component list, and each component's example as its adapter file, so a
// reader comparing frameworks reads the same variant in each.

export const dynamicParams = false;

const DESCRIPTION =
  "The same components, written for each adapter the kit ships: React, Vue, Solid and Svelte. Every example is the adapter's own file, not a translation of another one.";

interface Example {
  name: string;
  title: string;
  description: string;
  example: NonNullable<ReturnType<typeof frameworkExample>>;
}

function examples(): Example[] {
  return curatedComponents.flatMap((name) => {
    const doc = registryComponent(name);
    if (doc === undefined) {
      return [];
    }
    const example = frameworkExample(
      name,
      doc.examples.map((entry) => entry.id),
    );
    if (example === undefined) {
      return [];
    }
    return [{ name, title: doc.title, description: doc.description, example }];
  });
}

export default async function FrameworkPage({ params }: { params: Promise<{ framework: string }> }) {
  const { framework } = await params;
  if (!isFramework(framework)) {
    notFound();
  }
  const label = frameworkLabel(framework);
  const items = examples();
  const active = items.some((item) => item.example.panels.some((panel) => panel.id === framework))
    ? framework
    : "react";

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
          {items.length} curated components, one example each, read from the adapter files under{" "}
          <code>examples/components/&lt;name&gt;/&lt;framework&gt;/</code>.
        </p>
        <div className="docs-framework-gallery">
          {items.map((item) => (
            <section key={item.name}>
              <h3>
                <Link href={"/docs/components/" + item.name}>{item.title}</Link>
              </h3>
              <p>{item.description}</p>
              <FrameworkTabs
                title={item.title}
                initial={active}
                panels={item.example.panels}
                missing={item.example.missing.map((id) => frameworkLabel(id))}
              />
            </section>
          ))}
        </div>
      </section>

      <section className="docs-home-section">
        <h2>All components</h2>
        <p className="docs-muted">
          The component list is the same in every framework. Selecting a card opens that component's page, which
          starts on React.
        </p>
        <ComponentIndex />
      </section>
    </main>
  );
}

export function generateStaticParams() {
  return frameworks.map((framework) => ({ framework: framework.id }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ framework: string }>;
}): Promise<Metadata> {
  const { framework } = await params;
  if (!isFramework(framework)) {
    return {};
  }
  const label = frameworkLabel(framework);
  const title = "ui-kit for " + label;
  const url = "/og/for/" + framework;
  return {
    title,
    description: DESCRIPTION,
    openGraph: {
      title,
      description: DESCRIPTION,
      images: [{ url, ...ogImageSize, alt: title }],
    },
  };
}
