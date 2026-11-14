import type { ReactNode } from "react";

/**
 * One runnable example: a variant of a component. Examples are data, not pages,
 * so the docs site and the playground render the same list — what is documented
 * is what is executed.
 *
 * This file is the shape every component module in ./components fills in. The
 * reference kit keeps one file per variant per framework
 * (components/<name>/<framework>/<variant>.tsx); we co-locate a component's
 * variants in one module because only the React adapter exists so far. Adding a
 * second adapter means adding ./components/<name>/<framework>/ next to it, not
 * rewriting the docs.
 */
export interface Example {
  /** Stable id, `<component>-<variant>`. */
  id: string;
  /** Variant name shown in the UI. */
  title: string;
  /** One or two sentences: what this variant shows. */
  description: string;
  /** The example itself. */
  render(): ReactNode;
}

/** One keyboard interaction the component implements, as the APG table would list it. */
export interface KeyboardEntry {
  /** The key or chord, e.g. "ArrowDown", "Space", "mod+k". */
  keys: string;
  /** What it does, in one sentence. */
  does: string;
}

/**
 * Everything the docs need about one component. Written next to the examples so
 * a component cannot ship an example without saying what it is for and how it is
 * operated.
 */
export interface ComponentDoc {
  /** The component's package subpath, e.g. "select". Also its folder/file name. */
  name: string;
  /** Human title, e.g. "Select". */
  title: string;
  /** What it is and when to use it: two or three sentences, no marketing. */
  description: string;
  /** The APG pattern it follows, when it follows one, e.g. "APG: Listbox". */
  spec?: string;
  /** Keyboard interactions, in the order a user discovers them. */
  keyboard?: KeyboardEntry[];
  /** Behaviour and accessibility notes worth reading before using it. */
  notes?: string[];
  /** At least three variants: the common case, a state (disabled/invalid/…), and an edge. */
  examples: Example[];
}

/** The registry's shape: one doc per component file. */
export type ComponentRegistry = readonly ComponentDoc[];
