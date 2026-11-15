"use client";

import { components } from "@ui-kit/examples";
import type { ComponentDoc, Example as ExampleData } from "@ui-kit/examples";
import { Component } from "react";
import type { ErrorInfo, ReactNode } from "react";

// Ported from apps/docs/src/main.tsx (the Vite app): an example is mounted for
// real, because the examples are what the kit is. It is a client component
// because examples hold state; the server pass still renders their markup, so a
// component page is readable before JavaScript arrives.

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
 * The live frame: the example, then the sentence that says what it shows. The
 * sentence is the registry's own, so a variant cannot ship without one.
 */
export function Example({ component, id }: { component: string; id: string }) {
  const { doc, example } = exampleIn(component, id);
  if (doc === undefined || example === undefined) {
    return (
      <p className="docs-example-error" role="note">
        The registry has no example named {id}.
      </p>
    );
  }
  return (
    <figure className="docs-example" data-example={id}>
      <div className="docs-example-stage">
        <ExampleBoundary id={id}>
          <Stage key={id} render={example.render} />
        </ExampleBoundary>
      </div>
      <figcaption className="docs-example-caption">{example.description}</figcaption>
    </figure>
  );
}
