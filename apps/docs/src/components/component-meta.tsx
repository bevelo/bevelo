import type { ReactElement } from "react";
import { registryComponent } from "@/lib/registry";

/**
 * A component page's header and meta, presented the way the reference's
 * component pages do: the title carries the package subpath as a chip, the
 * description sits under it, and the meta line is a row of links - the APG
 * pattern the component follows, its example count and its keyboard count.
 *
 * Every value is read from the registry, so the numbers and the pattern are the
 * entry's, not a writer's memory of it.
 */

/** The package subpath a component is imported from, in the page's framework. */
function packagePath(component: string, framework = "react"): string {
  const pkg = framework === "web-components" ? "web" : framework;
  return "@bevelo/" + pkg + "/" + component;
}

/**
 * The APG pattern a spec label names, as a path under w3.org's pattern index.
 * The registry stores the pattern as a label ("APG: Combobox (select-only)"),
 * because that is what the page shows; only the link target is derived here.
 */
const APG_PATHS: readonly (readonly [RegExp, string])[] = [
  [/^Combobox \(select-only\)/, "combobox/examples/combobox-select-only"],
  [/^Combobox \(list autocomplete\)/, "combobox/examples/combobox-autocomplete-list"],
  [/^Combobox/, "combobox"],
  [/^Alert Dialog/, "alertdialog"],
  [/^Accordion/, "accordion"],
  [/^Button \(pressed state\)/, "button"],
  [/^Button/, "button"],
  [/^Carousel/, "carousel"],
  [/^Checkbox/, "checkbox"],
  [/^Dialog/, "dialog-modal"],
  [/^Disclosure/, "disclosure"],
  [/^Grid pattern \(calendar\)/, "grid"],
  [/^Grid/, "grid"],
  [/^Listbox/, "listbox"],
  [/^List \(windowed\)/, "listbox"],
  [/^Menu and Menubar \(disclosure navigation\)/, "menubar"],
  [/^Menu and Menubar/, "menubar"],
  [/^Menu button/, "menu-button"],
  [/^Radio Group/, "radio"],
  [/^Slider/, "slider"],
  [/^Spinbutton/, "spinbutton"],
  [/^Switch/, "switch"],
  [/^Tabs/, "tabs"],
  [/^Toggle button/, "button"],
  [/^Toolbar/, "toolbar"],
  [/^Tooltip/, "tooltip"],
  [/^Tree grid/, "treegrid"],
  [/^Tree view/, "treeview"],
  [/^Window Splitter/, "windowsplitter"],
];

/** The APG pattern page a spec label names, when one of the listed patterns matches. */
function specHref(spec: string): string | undefined {
  const label = spec.startsWith("APG: ") ? spec.slice("APG: ".length) : undefined;
  if (label === undefined) {
    return undefined;
  }
  for (const [pattern, path] of APG_PATHS) {
    if (pattern.test(label)) {
      return "https://www.w3.org/WAI/ARIA/apg/patterns/" + path + "/";
    }
  }
  return "https://www.w3.org/WAI/ARIA/apg/patterns/";
}

const linkClass =
  "text-muted-foreground underline decoration-muted-foreground/45 underline-offset-[3px] outline-none transition-colors hover:text-foreground hover:decoration-foreground/50 focus-visible:text-foreground";

/**
 * A component page's title, package chip and description. The page renders it
 * instead of DocsTitle/DocsDescription so the chip can sit beside the title, as
 * on the reference's pages.
 */
/**
 * The component page's title block.
 *
 * Split in two because the reference's header rows them differently: the h1 and the package
 * chip sit in a flex row beside the prev/next buttons (docs-page owns that row), and the
 * description hangs under both. Passing one opaque node made the whole block — description
 * included — a flex item against those buttons, so the title column lost 80px to them on
 * every page.
 */
export function ComponentTitle({
  component,
  framework,
}: {
  component: string;
  framework?: string | undefined;
}): ReactElement | null {
  const doc = registryComponent(component);
  if (doc === undefined) return null;
  // A fragment, not a flex wrapper: docs-page owns the title row and puts this beside the
  // prev/next pair. Wrapping here produced `div.flex > div.flex > h1`, which measured 240px
  // tall on pages with a long description against the reference's 71 — a flex box inside a
  // flex box splits the row twice.
  return (
    <>
      <h1 className="min-w-0 text-[28px]! leading-tight! font-medium! tracking-[-0.02em]! text-foreground! text-balance">
        {doc.title}
      </h1>
      <code className="shrink-0 rounded-md border border-border bg-muted/50 px-2 py-[3px] font-mono text-xs text-muted-foreground">
        {packagePath(component, framework)}
      </code>
    </>
  );
}

/** The description under the title row, at the reference's measure. */
export function ComponentDescription({ component }: { component: string }): ReactElement | null {
  const doc = registryComponent(component);
  if (doc === undefined) return null;
  return (
    <p className="mt-3 text-[17px] leading-relaxed text-pretty text-subtle sm:text-[15px]">
      {doc.description}
    </p>
  );
}

export function ComponentHeader({
  component,
  framework,
}: {
  component: string;
  framework?: string | undefined;
}) {
  const doc = registryComponent(component);
  if (doc === undefined) {
    return null;
  }
  return (
    <header data-component-header={component} className="not-prose mb-6">
      <ComponentTitle component={component} framework={framework} />
      <ComponentDescription component={component} />
    </header>
  );
}

/**
 * The meta line under a component's description: its APG pattern, its example
 * count and its keyboard count. Each count is an in-page link, so the line says
 * what is on the page and takes the reader there.
 */
export function ComponentMeta({ component }: { component: string }) {
  const doc = registryComponent(component);
  if (doc === undefined) {
    return null;
  }
  const examples = doc.examples.length;
  const keyboard = doc.keyboard?.length ?? 0;
  const href = doc.spec === undefined ? undefined : specHref(doc.spec);
  return (
    <p className="not-prose !-mt-2 mb-8 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-muted-foreground">
      {doc.spec === undefined ? null : href === undefined ? (
        <span>{doc.spec}</span>
      ) : (
        <a href={href} target="_blank" rel="noreferrer" className={linkClass}>
          {doc.spec}
        </a>
      )}
      <a href="#examples" className={linkClass}>
        {examples} {examples === 1 ? "example" : "examples"}
      </a>
      {keyboard === 0 ? null : (
        <a href="#keyboard" className={linkClass}>
          {keyboard} keyboard {keyboard === 1 ? "interaction" : "interactions"}
        </a>
      )}
    </p>
  );
}
