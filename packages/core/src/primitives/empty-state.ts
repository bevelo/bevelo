// An empty state: the thing shown where content would be, and nothing arrived.
//
// The layout is shared with error-state, which is the same three lines with a
// different tone and one more control, so the parts are built by
// `statusScreenSlots` and each primitive only decides what it says. The rejected
// alternative was one "status" component with a tone prop: "empty" and "error"
// differ in their live region behaviour, and a flag that also changes ARIA is a
// flag doing two jobs.
//
// This one is not a live region. An empty state is usually there when the page
// paints, and a polite region that exists at load announces nothing; the moment
// it is worth speaking is when an action produced it, and the host says that with
// its own announcement region.
//
// The parts are the view-based component's parts, in its reading order:
// icon, title, content (where the adapter puts the host's nodes), description,
// action. Order is not encoded in the slot map — a slot is a name, not a
// position — so the adapter that renders the default chrome places them; the
// composition surface lets the host do it.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.

import { definePrimitive } from "../primitive";
import type { PrimitiveOptions, SlotDefinition } from "../primitive";
import type { AttrValue } from "../description";

/** A heading level a title can take: whole numbers 1..6, clamped rather than
 * refused, because a caller that passed 7 meant "the smallest heading". */
export function statusHeadingTag(level: number): string {
  if (!Number.isFinite(level)) {
    return "h2";
  }
  return "h" + String(Math.min(6, Math.max(1, Math.trunc(level))));
}

/**
 * What a status screen's slots need to know.
 *
 * The icon and the action are arrays only for their length: the nodes belong to
 * the adapter, and the primitive asks whether there are any so an empty region
 * is not rendered. `title` and `description` are the copy the parts carry.
 */
export type PrimitiveStatusScreenOptions = PrimitiveOptions & {
  title?: string;
  description?: string;
  /** 1..6; anything else is clamped into the range. */
  headingLevel?: number;
  /**
   * The icon and the action content, reserved so a composition root does not
   * write them onto the element. The nodes stay with the adapter, and the
   * adapter decides whether to render the part; a composition host renders the
   * part with its content as children.
   */
  icon?: unknown;
  action?: unknown;
};

/**
 * The parts empty-state and error-state share, so the two screens cannot drift.
 *
 * `prefix` is the data-slot prefix ("empty-state" or "error-state"); the heading
 * tag is computed from the level on every call, because the slotted tag may
 * depend on the current options.
 */
export function statusScreenSlots<Options extends PrimitiveStatusScreenOptions, State, Api>(
  prefix: string,
  headingLevel: number,
): Record<string, SlotDefinition<Options, State, Api>> {
  return {
    icon: {
      tag: "div",
      attrs: (): Record<string, AttrValue> => ({
        "data-slot": prefix + "-icon",
        "data-part": "icon",
        "aria-hidden": "true",
      }),
    },
    title: {
      tag: statusHeadingTag(headingLevel),
      attrs: (): Record<string, AttrValue> => ({
        "data-slot": prefix + "-title",
        "data-part": "title",
      }),
    },
    description: {
      tag: "p",
      attrs: (): Record<string, AttrValue> => ({
        "data-slot": prefix + "-description",
        "data-part": "description",
      }),
    },
    /** Where the adapter puts the host's own content, between title and description. */
    content: {
      tag: "div",
      attrs: (): Record<string, AttrValue> => ({ "data-slot": "content" }),
    },
    action: {
      tag: "div",
      attrs: (): Record<string, AttrValue> => ({
        "data-slot": prefix + "-action",
        "data-part": "action",
      }),
    },
  };
}

export type PrimitiveEmptyStateOptions = PrimitiveStatusScreenOptions;

export type PrimitiveEmptyStateState = {
  title: string;
  description: string;
  headingLevel: number;
};

const DEFAULT_TITLE = "Nothing here yet";
const DEFAULT_HEADING_LEVEL = 2;

function screenState(options: PrimitiveEmptyStateOptions): PrimitiveEmptyStateState {
  return {
    title: options.title ?? DEFAULT_TITLE,
    description: options.description ?? "",
    headingLevel: options.headingLevel ?? DEFAULT_HEADING_LEVEL,
  };
}

export const emptyStatePrimitive = definePrimitive<
  PrimitiveEmptyStateOptions,
  PrimitiveEmptyStateState
>({
  name: "empty-state",
  defaults: {
    title: DEFAULT_TITLE,
    description: "",
    headingLevel: DEFAULT_HEADING_LEVEL,
    icon: [],
    action: [],
  },
  options: {
    title: "string",
    description: "string",
    headingLevel: "number",
    icon: "value",
    action: "value",
  },
  state: screenState,
  sync: screenState,
  slots: (state, options) => {
    const screen = statusScreenSlots<PrimitiveEmptyStateOptions, PrimitiveEmptyStateState, Record<string, never>>(
      "empty-state",
      options.headingLevel ?? DEFAULT_HEADING_LEVEL,
    );
    const root = {
      tag: "div",
      state: () => ({
        title: state.title,
        description: state.description,
        headingLevel: state.headingLevel,
      }),
      // No role and no live region: an empty state is not a status that just
      // appeared.
      attrs: (): Record<string, AttrValue> => ({
        "data-slot": "empty-state",
        "data-part": "empty",
      }),
    };
    return {
      root,
      // The generated composition surface's own name for the same element.
      empty: root,
      ...screen,
    };
  },
});
