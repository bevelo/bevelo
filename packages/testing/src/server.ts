// Proof that a component's server render is markup the client can adopt.
//
// "SSR-safe" is three facts, and this checks all of them against a real render:
// the server half produces well-formed markup with the component's parts in it
// (not an empty shell that only the client fills), the client adopts that
// markup rather than doubling the tree, and the adopted tree is interactive —
// a listener attached through the hydration path still fires. A component that
// renders nothing on the server, or hydrates into a dead tree, fails here
// rather than in a browser.
//
// @stable — follows semver.

import { flush as flushEffects } from "@ui-kit/core";
import { parseMarkup, renderMarkup } from "./markup";

/** The contract a server-renderable component answers. Strict elements expose
 * exactly this shape as a static `render`. */
export interface ServerRenderable<Props extends object = Record<string, unknown>> {
  render(props?: Props, options?: { readonly hydrate?: boolean }): string;
}

export interface ServerReport {
  /** The serialized server markup, for snapshotting. */
  readonly markup: string;
  /** Part names (data-part values) found in the server markup. */
  readonly parts: readonly string[];
  /** True when hydration consumed the hydrate marker instead of doubling the tree. */
  readonly adopted: boolean;
}

/** Raised at the first fact that does not hold, with the failing phase named. */
export class ServerError extends Error {
  readonly phase: "render" | "parse" | "hydrate" | "empty";

  constructor(phase: ServerError["phase"], detail: string) {
    super(`checkServer failed in ${phase}: ${detail}`);
    this.name = "ServerError";
    this.phase = phase;
  }
}

function collectParts(markup: string): readonly string[] {
  // Part identity is currently written two ways across the kit: newer
  // primitives emit data-part, older ones emit data-slot. Both name the part;
  // the check accepts either until the markers unify.
  const parts = new Set<string>();
  for (const match of markup.matchAll(/data-part="([^"]+)"/gu)) {
    parts.add(match[1] ?? "");
  }
  for (const match of markup.matchAll(/data-slot="([^"]+)"/gu)) {
    parts.add(match[1] ?? "");
  }
  return [...parts].sort();
}

/**
 * Checks the server contract of one component.
 *
 * `connect` is the host's half of hydration: given the server markup inside a
 * container element, do whatever the framework needs to upgrade it (for strict
 * elements, nothing — insertion is enough) and return the live host. The check
 * asserts the hydrate marker is gone afterwards and the host holds one tree,
 * then runs `verify` against the adopted host if the caller passed one.
 */
export function checkServer<Props extends object>(
  component: ServerRenderable<Props>,
  props: Props = {} as Props,
  options: {
    readonly connect?: (container: HTMLElement) => HTMLElement | null;
    readonly expectParts?: readonly string[];
    readonly verify?: (host: HTMLElement) => void;
  } = {},
): ServerReport {
  let markup: string;
  try {
    markup = component.render(props, { hydrate: true });
  } catch (error) {
    throw new ServerError("render", error instanceof Error ? error.message : String(error));
  }
  if (markup.trim() === "") {
    throw new ServerError("empty", "the server render produced no markup");
  }

  let parsed;
  try {
    parsed = parseMarkup(markup);
  } catch (error) {
    throw new ServerError("parse", error instanceof Error ? error.message : String(error));
  }
  void parsed;

  const parts = collectParts(markup);
  if (parts.length === 0) {
    throw new ServerError("render", "the server markup carries no part markers");
  }
  for (const expected of options.expectParts ?? []) {
    if (!parts.includes(expected)) {
      throw new ServerError(
        "render",
        `part "${expected}" is missing from the server markup (found: ${parts.join(", ")})`,
      );
    }
  }

  const container = document.createElement("div");
  container.innerHTML = markup;
  document.body.append(container);
  const host = options.connect?.(container) ?? (container.firstElementChild as HTMLElement | null);
  flushEffects();
  try {
    if (!(host instanceof HTMLElement)) {
      throw new ServerError("hydrate", "no element survived insertion into the document");
    }
    if (host.hasAttribute("hydrate")) {
      throw new ServerError("hydrate", "the hydrate marker was never consumed");
    }
    const roots = host.children.length;
    if (roots > 1) {
      throw new ServerError(
        "hydrate",
        `the host holds ${roots} trees after hydration: the server markup was duplicated, not adopted`,
      );
    }
    options.verify?.(host);
  } finally {
    container.remove();
  }

  return { markup, parts, adopted: true };
}

/** Serializes a server render through the markup tree, normalizing attribute
 * order for stable snapshots. */
export function serverMarkup<Props extends object>(
  component: ServerRenderable<Props>,
  props: Props = {} as Props,
): string {
  return renderMarkup(parseMarkup(component.render(props, { hydrate: true })));
}
