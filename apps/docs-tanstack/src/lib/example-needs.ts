import { isDocsFramework, type DocsFramework } from "./example-data";

// Which (component, framework) pairs a docs page's <ComponentExample> markers
// need, so the route loader can resolve their data before render. The MDX
// source is read as raw text through vite's glob import - one lazy chunk per
// page, fetched only when that page loads - because the compiled page object
// does not carry its markers in an inspectable form.
//
// A marker's framework is its own framework="..." attribute when present,
// else the page section's framework, else every framework: a bare marker on
// a shared page renders the reader's pick, which only the client knows, so
// the loader resolves all of them and ComponentExample chooses at render.

const sources = import.meta.glob("/src/content/docs/**/*.mdx", {
  query: "?raw",
  import: "default",
});

export interface ExampleNeed {
  component: string;
  framework?: DocsFramework | undefined;
}

const MARKER = /<ComponentExample\b[^]*?\/>/g;
const NAME = /\bname="([^"]+)"/;
const FRAMEWORK = /\bframework="([^"]+)"/;

export async function exampleNeeds(slug: string[]): Promise<ExampleNeed[]> {
  const rel = slug.length === 0 ? "index" : slug.join("/");
  const candidates = [`/src/content/docs/${rel}.mdx`, `/src/content/docs/${rel}/index.mdx`];
  const load = candidates.map((candidate) => sources[candidate]).find((entry) => entry !== undefined);
  if (load === undefined) {
    return [];
  }
  const text = await load();
  const needs = new Map<string, ExampleNeed>();
  for (const match of text.matchAll(MARKER)) {
    const tag = match[0];
    const name = NAME.exec(tag)?.[1];
    if (name === undefined || !name.includes("/")) {
      continue;
    }
    const component = name.split("/")[0] ?? "";
    if (component === "") {
      continue;
    }
    const wanted = FRAMEWORK.exec(tag)?.[1];
    const framework = isDocsFramework(wanted) ? wanted : undefined;
    needs.set(`${framework ?? ""}/${component}`, { component, framework });
  }
  return [...needs.values()];
}
