import { registryComponents } from "@/lib/registry";
import type { DocsFramework } from "@/lib/example-data";
// fumadocs' framework adapter's Link, not Next's: it renders TanStack Router's
// Link, so a card navigates inside the router instead of reloading the document.
import { Link } from "fumadocs-core/framework";

/**
 * Every component, as cards. The grid is the registry's, so a component that
 * exists is on it, with its own description and example count. On a framework
 * section's index the cards stay inside that framework's component pages; the
 * shared /docs/components pages redirect to React's.
 */
export function ComponentIndex({ framework }: { framework?: DocsFramework }) {
  const home = framework === undefined ? "/docs/react/components" : "/docs/" + framework + "/components";
  return (
    <ul className="docs-card-grid">
      {registryComponents.map((doc) => (
        <li key={doc.name}>
          <Link className="docs-card" href={home + "/" + doc.name}>
            <span className="docs-card-title">{doc.title}</span>
            <code className="docs-card-path">{doc.name}</code>
            <span className="docs-card-description">{doc.description}</span>
            <span className="docs-card-meta">
              {doc.examples.length} examples
              {doc.spec === undefined ? null : " · " + doc.spec}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
