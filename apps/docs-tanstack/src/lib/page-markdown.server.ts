import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { reactExampleSource } from "./frameworks";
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
    .map((doc) => "- [" + doc.title + "](/docs/components/" + doc.name + "): " + doc.description)
    .join("\n");
}

function statsMarkdown(): string {
  const examples = registryComponents.reduce((total, doc) => total + doc.examples.length, 0);
  return String(registryComponents.length) + " components, " + String(examples) + " examples, every one generated from the registry.";
}

function authoredMarkdown(page: AuthoredPage): string {
  const card = /<Card\s+title="([^"]*)"\s+href="([^"]*)"\s*>([\s\S]*?)<\/Card>/g;
  const body = outsideCode(page.body.replace(/\r\n?/g, "\n"), (prose) =>
    prose
      .replace(/<Stats\s*\/>/g, () => statsMarkdown())
      .replace(/<ComponentIndex\s*\/>/g, () => componentIndexMarkdown())
      .replace(/<\/?Cards>/g, "")
      .replace(card, (_match, title: string, href: string, text: string) => {
        const said = text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
        return "- [" + title + "](" + href + ")" + (said === "" ? "" : ": " + said);
      }),
  );
  return heading(page) + body.replace(/^\s*\n/, "").replace(/\s*$/, "") + "\n";
}

function tableCell(value: string): string {
  return value.replaceAll("|", "\\|");
}

function componentMarkdown(doc: RegistryComponent): string {
  const lines: string[] = ["# " + doc.title, "", "> " + doc.description, ""];
  const facts: string[] = ["`@ui-kit/react/" + doc.name + "`"];
  if (doc.spec !== undefined) {
    facts.push(doc.spec);
  }
  facts.push(String(doc.examples.length) + (doc.examples.length === 1 ? " example" : " examples"));
  if (doc.keyboard !== undefined && doc.keyboard.length > 0) {
    facts.push(String(doc.keyboard.length) + " keyboard interactions");
  }
  lines.push(facts.join(" · "), "");

  const code = reactExampleSource(
    doc.name,
    doc.examples.map((example) => example.id),
  );
  const first = doc.examples[0];
  if (first !== undefined) {
    lines.push("## Examples", "");
    if (code === undefined) {
      lines.push("The example source is not available as a single file; read the page for it.", "");
    } else {
      lines.push("### " + first.title, "", first.description, "", "```tsx", ...code.split("\n"), "```", "");
      for (const example of doc.examples.slice(1)) {
        lines.push("### " + example.title, "", example.description, "");
      }
      lines.push(
        "The rest of the examples are on the page: [/docs/components/" + doc.name + "](/docs/components/" + doc.name + ").",
        "",
      );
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
  const [section, name] = slug;
  const component = slug.length === 2 && section === "components" && name !== undefined ? registryComponent(name) : undefined;
  if (component !== undefined) {
    return componentMarkdown(component);
  }
  // A folder's page is its index.mdx, like src/content/docs/components/index.mdx.
  const base = path.join(/* turbopackIgnore: true */ contentDir, ...(slug.length === 0 ? ["index"] : slug));
  const file = [base + ".mdx", path.join(/* turbopackIgnore: true */ base, "index.mdx")].find(
    (candidate) => existsSync(candidate),
  );
  if (file === undefined) {
    return undefined;
  }
  return authoredMarkdown(frontmatter(readFileSync(file, "utf8")));
}
