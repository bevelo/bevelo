import { buttonExamples } from "./button";
import { sliderExamples } from "./slider";
import type { Example } from "./types";

export type { Example } from "./types";

/** Every example in the kit, in the order the docs list components. */
export const examples: Example[] = [...buttonExamples, ...sliderExamples];

/** The examples for one component, by its package subpath name. */
export function examplesFor(component: string): Example[] {
  return examples.filter((example) => example.component === component);
}
