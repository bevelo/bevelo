"use client";

import { FrameworkTabs } from "@/components/framework-tabs";
import type { FrameworkPanelData } from "@/components/framework-tabs";
import { exampleVariantOf, frameworkTabs, reactSourceFor } from "@/lib/framework-live";
import { components } from "@ui-kit/examples";
import type { ComponentDoc, Example as ExampleData } from "@ui-kit/examples";
import { Component } from "react";
import type { ErrorInfo, ReactNode } from "react";

// Ported from apps/docs/src/main.tsx (the Vite app): an example is mounted for
// real, because the examples are what the kit is. It is a client component
// because examples hold state; the server pass still renders their markup, so a
// component page is readable before JavaScript arrives.
//
// The same example also exists in each other framework, compiled from
// examples/components/<name>/<framework>/ (see scripts/generate-framework-examples.mjs).
// Where that port exists, the figure becomes tabs: React's live example, then
// the same example mounted from the generated module in Vue, Solid or Svelte,
// with the adapter file still one toggle away. Where no framework ports the
// variant this section documents, the figure stays React's alone.

function exampleIn(
  component: string,
  id: string,
): { doc: ComponentDoc | undefined; example: ExampleData | undefined } {
  const doc = components.find((entry) => entry.name === component);
  return { doc, example: doc?.examples.find((entry) => entry.id === id) };
}

/**
 * One example's real code, rendered. render() is called from a component of its
 * own so the hooks it uses belong to it, and keyed by id so a different example
 * remounts rather than reusing the old hook state.
 */
function Stage({ render }: { render: () => ReactNode }) {
  return render();
}

/** A failed mount keeps its page: the rest of the examples still render. */
class ExampleBoundary extends Component<{ id: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.warn("ui-kit docs: example " + this.props.id + " failed to mount.", error, info.componentStack);
  }

  render(): ReactNode {
    if (!this.state.failed) {
      return this.props.children;
    }
    return (
      <p className="docs-example-error" role="note">
        This example could not be mounted here. Its source is in the component's examples module.
      </p>
    );
  }
}

/** The example id a framework code panel starts on, when the page asks for one. */
function initialFramework(initial: string | undefined, panels: FrameworkPanelData[]): string | undefined {
  return panels.some((panel) => panel.id === initial) ? initial : undefined;
}

/**
 * The live frame: the example, then the sentence that says what it shows. The
 * sentence is the registry's own, so a variant cannot ship without one.
 */
export function Example({
  component,
  id,
  initial,
}: {
  component: string;
  id: string;
  /** The framework tab to open first; used by the pages that are about one framework. */
  initial?: string;
}) {
  const { doc, example } = exampleIn(component, id);
  if (doc === undefined || example === undefined) {
    return (
      <p className="docs-example-error" role="note">
        The registry has no example named {id}.
      </p>
    );
  }

  const variant = exampleVariantOf(component, id);
  const tabs = frameworkTabs(component, variant);
  // A framework without an example keeps its tab and says so (FrameworkTabs);
  // the tabs only exist at all when some framework has an example to run.
  const frameworkPanels: FrameworkPanelData[] = tabs.map((tab) => ({
    id: tab.framework,
    label: tab.label,
    language: tab.language,
    code: tab.live?.code ?? "",
    available: tab.live !== undefined,
    path: tab.path,
  }));

  const react = (
    <ExampleBoundary id={id}>
      <Stage key={id} render={example.render} />
    </ExampleBoundary>
  );

  if (!tabs.some((tab) => tab.live !== undefined)) {
    return (
      <figure className="docs-example" data-example={id}>
        <div className="docs-example-stage">{react}</div>
        <figcaption className="docs-example-caption">{example.description}</figcaption>
      </figure>
    );
  }

  const panels: FrameworkPanelData[] = [
    {
      id: "react",
      label: "React",
      language: "tsx",
      code: reactSourceFor(component, variant),
      available: true,
      path: "examples/src/components/" + component + ".tsx",
    },
    ...frameworkPanels,
  ];

  return (
    <FrameworkTabs
      component={component}
      variant={variant}
      title={doc.title}
      exampleId={id}
      react={react}
      caption={example.description}
      panels={panels}
      initial={initialFramework(initial, panels)}
    />
  );
}