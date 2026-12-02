import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { isDocsFramework } from "./example-data";
import { frameworkVariantSource, reactVariantSource } from "./frameworks";
import { referenceRows } from "./props";
import { registryComponent, registryComponents, type RegistryComponent } from "./registry";

// Every docs page as Markdown, served at its own URL plus ".md" by the route
// under app/md and the rewrite in next.config.mjs. The component pages are
// generated from the registry, so their Markdown expands the same examples,
// keyboard rows, notes and props the page renders instead of printing the JSX
// tags its .mdx file holds. The authored pages are their own Markdown with the
// handful of components they use written out.

const contentDir = path.resolve(/* turbopackIgnore: true */ process.cwd(), "src", "content", "docs");

interface AuthoredPage {
  title: string;
  description: string | undefined;
  body: string;
}

function frontmatter(source: string): AuthoredPage {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(source);
  if (match === null) {
    return { title: "", description: undefined, body: source };
  }
  const fields = new Map<string, string>();
  for (const line of (match[1] ?? "").split(/\r?\n/)) {
    const field = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
    const name = field?.[1];
    const value = field?.[2]?.trim();
    if (name === undefined || value === undefined) {
      continue;
    }
    try {
      fields.set(name, JSON.parse(value));
    } catch {
      fields.set(name, value.replace(/^"(.*)"$/, "$1"));
    }
  }
  return {
    title: fields.get("title") ?? "",
    description: fields.get("description"),
    body: source.slice(match[0].length),
  };
}

function heading(page: AuthoredPage): string {
  const lines = ["# " + page.title, ""];
  if (page.description !== undefined && page.description !== "") {
    lines.push("> " + page.description, "");
  }
  return lines.join("\n") + "\n";
}

/** The prose outside fenced code, so a code sample is never rewritten. */
function outsideCode(text: string, replace: (prose: string) => string): string {
  const parts = text.split(/^(\s*```[\s\S]*?^\s*```)$/m);
  return parts.map((part, index) => (index % 2 === 1 ? part : replace(part))).join("");
}

function componentIndexMarkdown(): string {
  return registryComponents
    .map((doc) => "- [" + doc.title + "](/docs/react/components/" + doc.name + "): " + doc.description)
    .join("\n");
}

function statsMarkdown(): string {
  const examples = registryComponents.reduce((total, doc) => total + doc.examples.length, 0);
  return String(registryComponents.length) + " components, " + String(examples) + " examples, every one generated from the registry.";
}

function attribute(source: string, name: string): string | undefined {
  const match = new RegExp("\\b" + name + "=\\{?[\"']([^\"'}]+)[\"']\\}?").exec(source);
  return match?.[1];
}

function exampleMarkdown(name: string, framework: string | undefined): string | undefined {
  const slash = name.indexOf("/");
  if (slash <= 0) {
    return undefined;
  }
  const component = name.slice(0, slash);
  const variant = name.slice(slash + 1);
  const id = component + "-" + variant;
  const source =
    framework === undefined || framework === "react"
      ? (() => {
          const code = reactVariantSource(component, id);
          return code === undefined ? undefined : { code, lang: "tsx" };
        })()
      : frameworkVariantSource(component, framework, id);
  if (source === undefined) {
    return undefined;
  }
  return "```" + source.lang + "\n" + source.code + "\n```";
}

function authoredMarkdown(page: AuthoredPage): string {
  const card = /<Card\s+title="([^"]*)"\s+href="([^"]*)"\s*>([\s\S]*?)<\/Card>/g;
  const example = /<ComponentExample\s+([\s\S]*?)\/>/g;
  const body = outsideCode(page.body.replace(/\r\n?/g, "\n"), (prose) =>
    prose
      .replace(example, (_match, attrs: string) => {
        const name = attribute(attrs, "name");
        const markdown = name === undefined ? undefined : exampleMarkdown(name, attribute(attrs, "framework"));
        const caption = attribute(attrs, "caption");
        return [markdown, caption].filter((part) => part !== undefined && part !== "").join("\n\n");
      })
      .replace(/<Stats\s*\/>/g, () => statsMarkdown())
      .replace(/<ComponentIndex[^>]*\/>/g, () => componentIndexMarkdown())
      .replace(/<\/?Cards>/g, "")
      .replace(card, (_match, title: string, href: string, text: string) => {
        const said = text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
        return "- [" + title + "](" + href + ")" + (said === "" ? "" : ": " + said);
      }),
  );
  return heading(page) + body.replace(/^\s*\n/, "").replace(/\s*$/, "") + "\n";
}

function orderedMdxFiles(dir: string): string[] {
  const entries = readdirSync(dir, { withFileTypes: true });
  const names = entries.map((entry) => entry.name.replace(/\.mdx$/, ""));
  let ordered: string[] = [];
  const metaFile = path.join(/* turbopackIgnore: true */ dir, "meta.json");
  if (existsSync(metaFile)) {
    const meta = JSON.parse(readFileSync(metaFile, "utf8")) as { pages?: unknown };
    if (Array.isArray(meta.pages)) {
      ordered = meta.pages.filter((page): page is string => typeof page === "string" && !page.startsWith("---"));
    }
  }
  for (const name of names) {
    if (name !== "meta.json" && !ordered.includes(name)) {
      ordered.push(name);
    }
  }
  const files: string[] = [];
  for (const name of ordered) {
    const file = path.join(/* turbopackIgnore: true */ dir, name + ".mdx");
    if (entries.some((entry) => entry.isFile() && entry.name === name + ".mdx") && existsSync(file)) {
      files.push(file);
      continue;
    }
    const child = path.join(/* turbopackIgnore: true */ dir, name);
    if (entries.some((entry) => entry.isDirectory() && entry.name === name)) {
      files.push(...orderedMdxFiles(child));
    }
  }
  return files;
}

function sectionMarkdown(section: string): string | undefined {
  const dir = path.join(/* turbopackIgnore: true */ contentDir, section);
  if (!existsSync(dir)) {
    return undefined;
  }
  const pages = orderedMdxFiles(dir).map((file) => authoredMarkdown(frontmatter(readFileSync(file, "utf8"))).trimEnd());
  return pages.length === 0 ? undefined : pages.join("\n\n---\n\n") + "\n";
}

function tableCell(value: string): string {
  return value.replaceAll("|", "\\|");
}

// The package a framework's import specifiers name; "web-components" pages
// document the web adapter's @bevelo/web package.
const markdownPackages: Record<string, string> = {
  react: "react",
  vue: "vue",
  svelte: "svelte",
  solid: "solid",
  "web-components": "web",
};

function componentMarkdown(doc: RegistryComponent, framework?: string): string {
  const pkg = framework === undefined ? "react" : (markdownPackages[framework] ?? "react");
  const lines: string[] = ["# " + doc.title, "", "> " + doc.description, ""];
  const facts: string[] = ["`@bevelo/" + pkg + "/" + doc.name + "`"];
  if (doc.spec !== undefined) {
    facts.push(doc.spec);
  }
  const examples = doc.examples.flatMap((example) => {
    const source =
      framework === undefined || framework === "react"
        ? (() => {
            const code = reactVariantSource(doc.name, example.id);
            return code === undefined ? undefined : { code, lang: "tsx" };
          })()
        : frameworkVariantSource(doc.name, framework, example.id);
    return source === undefined ? [] : [{ example, source }];
  });
  facts.push(String(examples.length) + (examples.length === 1 ? " example" : " examples"));
  if (doc.keyboard !== undefined && doc.keyboard.length > 0) {
    facts.push(String(doc.keyboard.length) + " keyboard interactions");
  }
  lines.push(facts.join(" · "), "");

  if (examples.length > 0) {
    lines.push("## Examples", "");
    for (const { example, source } of examples) {
      lines.push("### " + example.title, "", example.description, "");
      lines.push("```" + source.lang, ...source.code.split("\n"), "```", "");
    }
  }

  if (doc.keyboard !== undefined && doc.keyboard.length > 0) {
    lines.push("## Keyboard", "");
    for (const entry of doc.keyboard) {
      lines.push("- `" + entry.keys + "`: " + entry.does);
    }
    lines.push("");
  }

  if (doc.notes !== undefined && doc.notes.length > 0) {
    lines.push("## Notes", "");
    for (const note of doc.notes) {
      lines.push("- " + note);
    }
    lines.push("");
  }

  const rows = referenceRows(doc.name);
  if (rows.length > 0) {
    lines.push("## API", "", "| Prop | Kind | Default | Choices |", "| --- | --- | --- | --- |");
    for (const row of rows) {
      const choices =
        row.choices === undefined
          ? "—"
          : row.choices.map((choice) => "`" + choice + "`").join(", ");
      lines.push(
        "| " +
          tableCell("`" + row.name + "`") +
          " | " +
          tableCell(row.kind) +
          " | " +
          tableCell(row.initial) +
          " | " +
          tableCell(choices) +
          " |",
      );
    }
    lines.push("");
  }

  return lines.join("\n");
}

/**
 * The page at `slug` as Markdown: the registry's content for a component page,
 * the authored file for everything else.
 */
export function pageMarkdown(slug: string[]): string | undefined {
  // The web adapter's short name appears in agent prompts and package docs as
  // web.md; the site's section is web-components. Both names are the same page.
  const normalized = slug[0] === "web" ? ["web-components", ...slug.slice(1)] : slug;
  const [section, name, componentName] = normalized;
  // Both the shared /docs/components/<name> page and each framework's
  // /docs/<framework>/components/<name> page document the same component; the
  // registry's markdown is the component's, whichever section asked for it.
  const frameworkSlug = normalized.length === 3 && isDocsFramework(section) && name === "components" ? section : undefined;
  const componentNameSlug =
    normalized.length === 2 && section === "components" ? name : frameworkSlug === undefined ? undefined : componentName;
  const component = componentNameSlug === undefined ? undefined : registryComponent(componentNameSlug);
  if (component !== undefined) {
    return componentMarkdown(component, frameworkSlug);
  }
  if (
    normalized.length === 1 &&
    (section === "core" || section === "agents" || section === "guides")
  ) {
    return sectionMarkdown(section);
  }
  // A folder's page is its index.mdx, like src/content/docs/react/components/index.mdx.
  const base = path.join(/* turbopackIgnore: true */ contentDir, ...(normalized.length === 0 ? ["index"] : normalized));
  const file = [base + ".mdx", path.join(/* turbopackIgnore: true */ base, "index.mdx")].find(
    (candidate) => existsSync(candidate),
  );
  if (file === undefined) {
    return undefined;
  }
  return authoredMarkdown(frontmatter(readFileSync(file, "utf8")));
}
