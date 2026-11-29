import { registryComponent } from "@/lib/registry";
import { families } from "@/lib/section-tree";
import { frameworkSections, SITE_DESCRIPTION } from "@/lib/site";
import { source } from "@/lib/source";
import { createFileRoute } from "@tanstack/react-router";

// llms.txt: the site map an agent reads before it opens a page. The component
// part is the content registry, grouped the way the sidebar groups it, so a
// component appears here by existing; the guides are the pages under
// src/content/docs. Known at build time, so it is a server handler over data.
//
// The file name escapes its dot for the router's filename convention
// ("llms[.]txt"), which is how a route whose path has an extension in it is
// written; the URL is /llms.txt.

function line(title: string, url: string, description: string | undefined): string {
  return "- [" + title + "](" + url + ")" + (description === undefined || description === "" ? "" : ": " + description);
}

function llmsText(): string {
  const guides = source
    .getPages()
    .filter((page) => page.slugs.length <= 1 && page.slugs[0] !== "components")
    .map((page) =>
      line(
        page.data.title,
        page.slugs.length === 0 ? "/docs" : "/docs/" + page.slugs[0],
        page.data.description,
      ),
    );

  const sections = families().map((family) => {
    const entries = family.components.flatMap((name) => {
      const doc = registryComponent(name);
      if (doc === undefined) {
        return [];
      }
      const spec = doc.spec === undefined ? "" : " Pattern: " + doc.spec + ".";
      return [line(doc.title, "/docs/react/components/" + doc.name, doc.description + spec)];
    });
    if (entries.length === 0) {
      return "";
    }
    return ["### " + family.label, "", ...entries, ""].join("\n");
  });

  return [
    "# ui-kit",
    "",
    "> " + SITE_DESCRIPTION,
    "",
    "This file is the site map for agents. Every page below is also served as Markdown by appending",
    "`.md` to its URL, for example [/docs/react/components/button.md](/docs/react/components/button.md). The",
    "component pages are generated from the component registry, so this file cannot list a component",
    "the site does not document.",
    "",
    "## Docs",
    "",
    ...guides,
    "",
    "## Components",
    "",
    "Each component is a subpath of `@ui-kit/core`, a subpath of the adapter you render it with, and a",
    "page at `/docs/react/components/<name>` (the other frameworks have the same tree under",
    "`/docs/<framework>/components/<name>`). The families below are the sidebar's.",
    "",
    ...sections,
    "## Framework sections",
    "",
    ...frameworkSections.map((section) => line(section.label + " agent briefing", section.href + "/llms.txt", "Guides whole, then every component as a Markdown link.")),
    "",
  ].join("\n");
}

export const Route = createFileRoute("/llms.txt")({
  server: {
    handlers: {
      GET: () =>
        new Response(llmsText(), {
          headers: {
            "content-type": "text/markdown; charset=utf-8",
            "cache-control": "public, max-age=0, must-revalidate",
          },
        }),
    },
  },
});
