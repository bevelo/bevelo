import { FrameworkTabs } from "@/components/framework-tabs";
import type { FrameworkPanelData } from "@/components/framework-tabs";
import { exampleVariantOf, frameworkTabs, reactSourceFor, reactSourceHtmlFor } from "@/lib/framework-live";
import { components } from "@ui-kit/examples";
import type { ComponentDoc, Example as ExampleData } from "@ui-kit/examples";
import { Component } from "react";
import type { ErrorInfo, ReactNode } from "react";

// Ported from apps/docs/src/main.tsx (the Vite app): an example is mounted for
// real, because the examples are what the kit is. It is a client component
// because examples hold state; the server pass still renders their markup, so a
// component page is readable before JavaScript arrives.
//
// The registry has one entry per variant, and every one of them is its own
// figure: the page shows all of a component's variants, in registry order, not
// one example standing in for the component. Each figure carries the framework
// tabs, and a tab mounts the same variant from the compiled Vue, Solid or Svelte
// module when the examples tree ports it (see
// scripts/generate-framework-examples.mjs). A variant with no port keeps React's
// live example as the only running tab - the other tabs stay in place and say
// plainly that this variant is not ported, rather than pretending or hiding the
// adapter's existence.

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

/**
 * The framework tab a page opens on: the page's framework when this variant has
 * a compiled port, and React (the first panel) when it does not. A framework
 * page is framework-first per figure; the fallback is stated by the tab itself.
 */
function initialFramework(initial: string | undefined, panels: FrameworkPanelData[]): string | undefined {
  return panels.some((panel) => panel.id === initial && panel.available) ? initial : undefined;
}

/**
 * One variant of one component: its live React example, and the framework tabs
 * that mount the same variant when an adapter ports it. Every variant gets the
 * tabs - the port is a property of the variant, so the lookup is made for this
 * variant and no other.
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
  // A framework without a port keeps its tab and says so (FrameworkTabs); the
  // tabs exist for every variant, and only the ported ones have a live module.
  const frameworkPanels: FrameworkPanelData[] = tabs.map((tab) => ({
    id: tab.framework,
    label: tab.label,
    language: tab.language,
    code: tab.live?.code ?? "",
    codeHtml: tab.live?.codeHtml ?? "",
    available: tab.live !== undefined,
    path: tab.path,
  }));

  const react = (
    <ExampleBoundary id={id}>
      <Stage key={id} render={example.render} />
    </ExampleBoundary>
  );

  const panels: FrameworkPanelData[] = [
    {
      id: "react",
      label: "React",
      language: "tsx",
      code: reactSourceFor(component, variant),
      codeHtml: reactSourceHtmlFor(component, variant),
      available: true,
      path: "examples/src/components/" + component + ".tsx",
    },
    ...frameworkPanels,
  ];

  return (
    <FrameworkTabs
      key={id}
      component={component}
      variant={variant}
      // The variant's own title is part of the tab list's accessible name: a
      // page has one tab list per variant, so "Button example by framework"
      // would name six identical lists.
      title={doc.title + " · " + example.title}
      exampleId={id}
      react={react}
      caption={example.description}
      panels={panels}
      initial={initialFramework(initial, panels)}
    />
  );
}
