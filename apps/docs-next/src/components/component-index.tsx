import { registryComponents } from "@/lib/registry";
import Link from "next/link";

/**
 * Every component, as cards. The grid is the registry's, so a component that
 * exists is on it, with its own description and example count.
 */
export function ComponentIndex() {
  return (
    <ul className="docs-card-grid">
      {registryComponents.map((doc) => (
        <li key={doc.name}>
          <Link className="docs-card" href={"/docs/components/" + doc.name}>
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
