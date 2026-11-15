import data from "@/generated/registry.json";

/**
 * The registry as data, for Server Components.
 *
 * @ui-kit/examples holds both a component's prose and the render function for
 * every variant. Importing it into a Server Component would drag the React
 * adapter (and useSyncExternalStore) into the server module graph, which Next
 * refuses; the generated file carries the metadata and leaves the render
 * functions to the one client module that needs them (components/example.tsx).
 *
 * scripts/generate-content.mjs writes src/generated/registry.json from the same
 * registry, so the metadata is still the component's own.
 */

/** One keyboard interaction the component implements. */
export interface RegistryKeyboardEntry {
  keys: string;
  does: string;
}

/** One variant's metadata, without its render function. */
export interface RegistryExample {
  id: string;
  title: string;
  description: string;
}

/** Everything the docs pages read about one component. */
export interface RegistryComponent {
  name: string;
  title: string;
  description: string;
  spec?: string;
  keyboard?: RegistryKeyboardEntry[];
  notes?: string[];
  examples: RegistryExample[];
}

/** Every component, in registry order. */
export const registryComponents: RegistryComponent[] = data.components;

/** One component's metadata, or undefined when the registry has none. */
export function registryComponent(name: string): RegistryComponent | undefined {
  return registryComponents.find((component) => component.name === name);
}
