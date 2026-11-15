import {
  frameworkExamples,
  reactExampleSources,
  type FrameworkExampleEntry,
} from "@/generated/framework-examples";
import { frameworks, type FrameworkId } from "./framework-meta";

// The live half of the framework tabs: which examples were compiled (the map
// scripts/generate-framework-examples.mjs wrote), and what to call to mount one.
// Everything here is data plus static dynamic imports, so a client component can
// use it without reading the repository; the server pages keep using
// lib/frameworks.ts, which reads the adapter files themselves.
//
// The map is keyed by (component, framework, variant) because the tab shows the
// same variant the React example shows. When a component's port is a different
// variant (table's "sortable", avatar's "image"), the lookup is exact and the
// other example sections simply have no framework tabs.

/** The variant part of an example id, e.g. "sortable" for table-sortable. */
export function exampleVariantOf(component: string, id: string): string {
  return id.startsWith(component + "-") ? id.slice(component.length + 1) : id;
}

/** One framework's compiled example for a component's exact variant. */
export function liveEntry(
  component: string,
  framework: FrameworkId,
  variant: string,
): FrameworkExampleEntry | undefined {
  return frameworkExamples.find(
    (entry) => entry.component === component && entry.framework === framework && entry.variant === variant,
  );
}

/**
 * Every framework tab for one variant: one per framework in the kit, with the
 * ones that have no compiled example marked so the tab can say so rather than
 * claim a component it cannot run.
 */
export interface FrameworkTabEntry {
  framework: FrameworkId;
  label: string;
  language: string;
  /** The adapter file this tab's example lives in, relative to the repository root. */
  path: string;
  /** The compiled entry, or undefined when this framework has no example for this variant. */
  live: FrameworkExampleEntry | undefined;
}

export function frameworkTabs(component: string, variant: string): FrameworkTabEntry[] {
  // React is the default panel every example already renders, so it is not a tab
  // of its own: including it produced a duplicate tab and a duplicate element id.
  return frameworks.filter((framework) => framework.id !== "react").map((framework) => ({
    framework: framework.id,
    label: framework.label,
    language: framework.language,
    path: "examples/components/" + component + "/" + framework.folder + "/" + variant + "." + framework.extension,
    live: liveEntry(component, framework.id, variant),
  }));
}

/** Whether any framework has a compiled example for this component and variant. */
export function hasLiveFrameworks(component: string, variant: string): boolean {
  return frameworkExamples.some((entry) => entry.component === component && entry.variant === variant);
}

/**
 * The example id a framework's tab should show for a component, given the ids
 * the registry has: the variant some framework ports, as an id. Undefined when
 * no framework ports any variant of this component.
 */
export function portedExampleId(component: string, ids: string[]): string | undefined {
  for (const id of ids) {
    if (hasLiveFrameworks(component, exampleVariantOf(component, id))) {
      return id;
    }
  }
  return undefined;
}

/** React's own source for a ported variant; empty when the map has none. */
export function reactSourceFor(component: string, variant: string): string {
  return reactExampleSources[component + "-" + variant] ?? "";
}