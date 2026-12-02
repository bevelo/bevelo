import { registryComponents } from "@/lib/registry";

/** The kit's own counts, read from the registry so the page cannot overstate them. */
export function Stats() {
  const exampleCount = registryComponents.reduce((total, doc) => total + doc.examples.length, 0);
  const withPattern = registryComponents.filter((doc) => doc.spec !== undefined).length;
  return (
    <dl className="docs-stats">
      <div>
        <dt>Components</dt>
        <dd>{registryComponents.length}</dd>
      </div>
      <div>
        <dt>Examples</dt>
        <dd>{exampleCount}</dd>
      </div>
      <div>
        <dt>APG patterns</dt>
        <dd>{withPattern}</dd>
      </div>
    </dl>
  );
}
