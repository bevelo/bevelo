import type { DocsFramework } from "@/lib/example-data";
import { source } from "@/lib/source";
import { Card } from "./card";

function ComponentGrid({ framework = "react" }: { framework?: DocsFramework }) {
  const pages = source
    .getPages()
    .filter(
      (page) =>
        page.slugs.length === 3 &&
        page.slugs[0] === framework &&
        page.slugs[1] === "components",
    )
    .sort((a, b) => a.data.title.localeCompare(b.data.title));

  return (
    <div className="my-8 grid gap-3 sm:grid-cols-2">
      {pages.map((page) => (
        <Card
          key={page.url}
          title={page.data.title}
          description={page.data.description}
          href={page.url}
        />
      ))}
    </div>
  );
}

// A few components by name, like `names="select dialog"`. Their links name no
// framework, so they go to the one the reader last read.
function ComponentCards({
  names,
  framework = "react",
}: {
  names: string;
  framework?: DocsFramework;
}) {
  return (
    <div className="my-6 grid gap-3 sm:grid-cols-2">
      {names.split(" ").map((name) => {
        const page = source.getPage([framework, "components", name]);
        if (!page) {
          return null;
        }
        return (
          <Card
            key={name}
            title={page.data.title}
            description={page.data.description}
            href={`/docs/components/${name}`}
          />
        );
      })}
    </div>
  );
}

export { ComponentCards, ComponentGrid };
