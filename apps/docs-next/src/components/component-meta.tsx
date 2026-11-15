import { registryComponent } from "@/lib/registry";

/**
 * A component page's header meta: its package subpath, the APG pattern it
 * follows and its example count. Read from the registry, so the numbers and the
 * pattern are the entry's, not a writer's memory of it.
 */
export function ComponentMeta({ component }: { component: string }) {
  const doc = registryComponent(component);
  if (doc === undefined) {
    return null;
  }
  return (
    <p className="docs-component-meta">
      <code>@ui-kit/react/{doc.name}</code>
      {doc.spec === undefined ? null : <span>{doc.spec}</span>}
      <span>
        {doc.examples.length} {doc.examples.length === 1 ? "example" : "examples"}
      </span>
      <span>{doc.keyboard?.length ?? 0} keyboard interactions</span>
    </p>
  );
}
