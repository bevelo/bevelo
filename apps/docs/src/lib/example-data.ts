import { loaders } from "@/generated/example-data-index";
import { createContext, useContext } from "react";

// What a generated example-data module holds for one component and framework:
// every variant's resolved bundle URLs, prerendered HTML and highlighted
// sources, keyed by "<component>/<variant>". The shape is emitted by
// scripts/generate-example-data.mjs; this file is the only place that reads it.

export interface ExampleSourceFile {
  name: string;
  lang: string;
  code: string;
  codeHtml: string;
}

export interface ExampleModules {
  src: string;
  mount: string;
  preload: string[];
  styles: string[];
  html?: string | undefined;
}

export interface ExamplePayload {
  modules?: ExampleModules | undefined;
  sources?: ExampleSourceFile[] | undefined;
}

export type ExampleComponentData = Record<string, ExamplePayload>;

/** The docs frameworks a page can be written for, as URL sections. */
export const docsFrameworks = ["react", "vue", "svelte", "solid", "web-components"] as const;
export type DocsFramework = (typeof docsFrameworks)[number];

export function isDocsFramework(value: string | undefined): value is DocsFramework {
  return value !== undefined && (docsFrameworks as readonly string[]).includes(value);
}

/** "web-components" pages read the "web" runtime's built examples. */
export function runtimeFramework(framework: DocsFramework): string {
  return framework === "web-components" ? "web" : framework;
}

/**
 * One component's example data for one framework, or undefined when the build
 * produced none. Called from the docs route's loader, which runs on the server
 * during SSR and in the browser on client-side navigation; either way the
 * generated chunk is a static import() away.
 */
export async function loadExampleData(
  component: string,
  framework: DocsFramework,
): Promise<ExampleComponentData | undefined> {
  const load = loaders[runtimeFramework(framework) + "/" + component];
  if (load === undefined) {
    return undefined;
  }
  return (await load()).data;
}

/**
 * What the page's loader resolved for the examples its MDX marks, provided to
 * the tree so <ComponentExample> reads it synchronously. `data` is keyed
 * "<framework>/<component>" because a page can embed several components (the
 * core guides do), each in the page section's framework or the marker's own
 * framework="..." override; `framework` is the section default a bare marker
 * falls back to. On shared pages a bare marker resolves every framework, and
 * the figure picks the reader's with React as the fallback.
 */
export interface ExamplePageData {
  framework?: DocsFramework | undefined;
  data: Record<string, ExampleComponentData>;
}

export const ExampleDataContext = createContext<ExamplePageData | undefined>(undefined);

export function useExamplePageData(): ExamplePageData | undefined {
  return useContext(ExampleDataContext);
}
