import { readFileSync } from "node:fs";
import path from "node:path";
import { docsFrameworks, type DocsFramework } from "./example-data";
import { pageMarkdown } from "./page-markdown.server";
import { registryComponents } from "./registry";
import { SITE_DESCRIPTION } from "./site";

// One framework's llms.txt. The root /llms.txt is the site map; this file is
// the compact briefing an agent reads before building in one adapter: that
// framework's prose pages whole, then every component as a link rather than a
// copy. Component Markdown stays one click away at the page's own .md URL.

const contentDir = path.resolve(/* turbopackIgnore: true */ process.cwd(), "src", "content", "docs");

const labels: Record<DocsFramework, string> = {
  react: "React",
  vue: "Vue",
  svelte: "Svelte",
  solid: "Solid",
  "web-components": "Web Components",
};

const packages: Record<DocsFramework, string> = {
  react: "react",
  vue: "vue",
  svelte: "svelte",
  solid: "solid",
  "web-components": "web",
};

function metaPages(framework: DocsFramework): string[] {
  const file = path.join(/* turbopackIgnore: true */ contentDir, framework, "meta.json");
  const meta = JSON.parse(readFileSync(file, "utf8")) as { pages?: unknown };
  if (!Array.isArray(meta.pages)) {
    return [];
  }
  return meta.pages.filter(
    (page): page is string =>
      typeof page === "string" && page !== "index" && page !== "components" && !page.startsWith("---"),
  );
}

function guideMarkdown(framework: DocsFramework): string[] {
  const sections: string[] = [];
  for (const page of metaPages(framework)) {
    const markdown = pageMarkdown([framework, page]);
    if (markdown !== undefined) {
      sections.push(markdown.trimEnd());
    }
  }
  return sections;
}

export function frameworkLlmsText(framework: DocsFramework): string {
  const label = labels[framework];
  const pkg = packages[framework];
  const home = "/docs/" + framework;
  const componentLines = registryComponents.map(
    (doc) =>
      "- [" + doc.title + "](" + home + "/components/" + doc.name + ".md): `@bevelo/" + pkg + "/" + doc.name + "` — " + doc.description,
  );
  const otherFrameworks = docsFrameworks
    .filter((candidate) => candidate !== framework)
    .map((candidate) => "- [" + labels[candidate] + "](/docs/" + candidate + "/llms.txt)");

  return [
    "# Bevelo " + label,
    "",
    "> " + SITE_DESCRIPTION,
    "",
    "This is the agent briefing for the " + label + " adapter. Component pages are linked as Markdown so",
    "this file stays small enough to read before choosing one; open the component's `.md` URL for its",
    "complete examples, keyboard contract, notes and API rows.",
    "",
    "## Start",
    "",
    "- [" + label + " docs](" + home + ")",
    "- [" + label + " component index](" + home + "/components)",
    "- [Site map](/llms.txt)",
    "",
    "## Guides",
    "",
    ...guideMarkdown(framework),
    "",
    "## Components",
    "",
    ...componentLines,
    "",
    "## Other frameworks",
    "",
    ...otherFrameworks,
    "",
  ].join("\n");
}

export function isFrameworkLlmsSection(value: string): value is DocsFramework {
  return (docsFrameworks as readonly string[]).includes(value);
}
