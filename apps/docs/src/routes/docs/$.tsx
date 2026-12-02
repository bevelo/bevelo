import { DocsPageContent, docsHead } from "@/components/docs-page";
import { serializeToc } from "@/components/toc-context";
import { docsFrameworks, isDocsFramework, loadExampleData } from "@/lib/example-data";
import type { DocsFramework, ExampleComponentData, ExamplePageData } from "@/lib/example-data";
import { exampleNeeds } from "@/lib/example-needs";
import { registryComponent } from "@/lib/registry";
import { splatSlug } from "@/lib/slug";
import { source } from "@/lib/source";
import { createFileRoute, notFound, redirect } from "@tanstack/react-router";

/**
 * /docs/<slug>: one route for every docs page, like the [[...slug]] catch-all
 * it replaces. The slug is the page's file path under src/content/docs, so a
 * file is a page and nothing has to be registered.
 *
 * The route is a leaf inside the /docs shell (routes/docs.tsx), not a second
 * layout: the shell renders the sidebar around whatever this renders.
 *
 * A ".md" URL never reaches here - src/server.ts rewrites it to /md before the
 * router sees it, which is what app/md + next.config.mjs's rewrites did.
 *
 * Every page's loader also resolves the example data its <ComponentExample>
 * markers name (lib/example-needs.ts scans the page's MDX source): the
 * generated modules are a static import() away, and the payloads ride the
 * loader into the page so the figures read them synchronously.
 */
export const Route = createFileRoute("/docs/$")({
  loader: async ({ params }) => {
    const slug = splatSlug(params._splat);
    // The shared /docs/components URLs predate the per-framework sections;
    // their pages live under src/content/docs/<framework>/components now, so
    // the redirect is a pattern, not a page lookup. Anything that is not a
    // registry component falls through to the ordinary notFound.
    if (slug[0] === "components" && (slug.length === 1 || slug.length === 2)) {
      const name = slug[1];
      if (slug.length === 1 || (name !== undefined && registryComponent(name) !== undefined)) {
        const rest = slug.length === 2 && name !== undefined ? "/" + name : "";
        throw redirect({ to: "/docs/$", params: { _splat: "react/components" + rest } });
      }
    }
    // The agent pages moved under connect-an-agent/ when the section got its
    // own landing page; the flat URLs predate that.
    if (slug[0] === "agents" && slug.length === 2) {
      const moved: Record<string, string> = {
        observe: "observe-changes",
        "history-and-undo": "history-and-undo",
        webmcp: "webmcp",
        "your-components": "your-components",
        "snapshot-query-act": "reference",
      };
      const next = moved[slug[1] ?? ""];
      if (next !== undefined) {
        throw redirect({
          to: "/docs/$",
          params: { _splat: "agents/connect-an-agent/" + next },
        });
      }
    }
    const page = source.getPage(slug);
    if (page === undefined) {
      throw notFound();
    }
    const framework = isDocsFramework(slug[0]) ? slug[0] : undefined;
    const [[loaded], needs] = await Promise.all([
      Promise.all([page.data.load(), page.data.preload()]),
      exampleNeeds(slug),
    ]);
    const pairs = new Map<string, { component: string; framework: DocsFramework }>();
    for (const need of needs) {
      if (need.framework !== undefined) {
        pairs.set(`${need.framework}/${need.component}`, {
          component: need.component,
          framework: need.framework,
        });
      } else if (framework !== undefined) {
        pairs.set(`${framework}/${need.component}`, {
          component: need.component,
          framework,
        });
      } else {
        // A bare marker on a shared page renders the reader's framework, which
        // only the client knows, so every framework's payload rides along.
        for (const wanted of docsFrameworks) {
          pairs.set(`${wanted}/${need.component}`, {
            component: need.component,
            framework: wanted,
          });
        }
      }
    }
    const data: Record<string, ExampleComponentData> = {};
    await Promise.all(
      [...pairs].map(async ([key, pair]) => {
        const resolved = await loadExampleData(pair.component, pair.framework);
        if (resolved !== undefined) {
          data[key] = resolved;
        }
      }),
    );
    const exampleData: ExamplePageData | undefined =
      Object.keys(data).length === 0 ? undefined : { framework, data };
    return { toc: serializeToc(loaded.toc), exampleData };
  },
  head: ({ params }) => docsHead(splatSlug(params._splat)),
  component: DocsPageRoute,
  errorComponent: DocsPageError,
});

function DocsPageError({ error }: { error: unknown }) {
  const message = error instanceof Error ? error.message : String(error);
  return (
    <div className="min-w-0 flex-1 px-6 py-10 sm:px-8 lg:px-10">
      <div className="mx-auto max-w-2xl">
        <h1 className="text-[28px] leading-tight font-medium tracking-[-0.02em]">
          Unable to render this page
        </h1>
        <p className="mt-3 text-sm text-subtle">{message}</p>
      </div>
    </div>
  );
}

function DocsPageRoute() {
  const { _splat } = Route.useParams();
  const { toc, exampleData } = Route.useLoaderData();
  return <DocsPageContent slug={splatSlug(_splat)} toc={toc} exampleData={exampleData} />;
}
