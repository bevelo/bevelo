// An empty state: the thing shown where content would be, and nothing arrived.
//
// The layout is shared with error-state, which is the same three lines with a
// different tone and one more control, so the parts are built by statusScreen and
// each component only decides what it says. The rejected alternative was one
// "status" component with a tone prop: "empty" and "error" differ in their live
// region behaviour, and a flag that also changes ARIA is a flag doing two jobs.
//
// This one is not a live region. An empty state is usually there when the page
// paints, and a polite region that exists at load announces nothing; the moment
// it is worth speaking is when an action produced it, and the host says that with
// its own announcement region.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.

import { contentSlot, defineComponent, prop, propSlot } from "../component";
import type { Slots } from "../component";
import type { Child, Description } from "../render";

/** A heading level a title can take: whole numbers 1..6, clamped rather than
 * refused, because a caller that passed 7 meant "the smallest heading". */
export function headingTag(level: number): string {
  if (!Number.isFinite(level)) {
    return "h2";
  }
  return "h" + String(Math.min(6, Math.max(1, Math.trunc(level))));
}

export interface StatusScreenOptions {
  /** The data-slot prefix: "empty-state" or "error-state". */
  readonly prefix: string;
  readonly title: string;
  readonly description: string;
  /** The heading level the title takes. */
  readonly headingLevel: number;
  /** An illustration, hidden from the accessibility tree. */
  readonly icon: readonly Child[];
  /** Buttons and links under the description. */
  readonly action: readonly Child[];
  /** The host's own content, between the description and the actions. */
  readonly children: readonly Child[];
  /** The slot element the adapter fills; omitted by a component with no slot. */
  readonly slot?: Description;
  /** The setup's slot map: with it, the icon and the actions are named slots
   * (`slots.icon`, `slots.action`) an adapter can mount React nodes in. */
  readonly slots?: Slots;
}

/** The icon and action parts are named slots when the caller passes its slot map,
 * so an adapter can mount React nodes in them; without one the description is
 * returned exactly as written. */
function withSlot(slots: Slots | undefined, name: string, description: Description): Description {
  return slots === undefined ? description : propSlot(slots, name, description);
}

/** The children a status screen renders, in reading order. Shared so empty-state
 * and error-state cannot drift apart in their parts or their order. */
export function statusScreen(options: StatusScreenOptions): Child[] {
  const prefix = options.prefix;
  const icon: Description | null =
    options.icon.length === 0
      ? null
      : withSlot(options.slots, "icon", {
          tag: "div",
          attrs: { "data-slot": prefix + "-icon", "data-part": "icon", "aria-hidden": "true" },
          children: [...options.icon],
        });
  const title: Description | null =
    options.title === ""
      ? null
      : {
          tag: headingTag(options.headingLevel),
          attrs: { "data-slot": prefix + "-title", "data-part": "title" },
          children: [options.title],
        };
  const description: Description | null =
    options.description === ""
      ? null
      : {
          tag: "p",
          attrs: { "data-slot": prefix + "-description", "data-part": "description" },
          children: [options.description],
        };
  const action: Description | null =
    options.action.length === 0
      ? null
      : withSlot(options.slots, "action", {
          tag: "div",
          attrs: { "data-slot": prefix + "-action", "data-part": "action" },
          children: [...options.action],
        });
  return [
    icon,
    title,
    options.slot ?? null,
    ...options.children,
    description,
    action,
  ];
}

export const emptyState = defineComponent({
  name: "empty-state",
  props: {
    title: prop.text("Nothing here yet"),
    description: prop.text(""),
    /** 1..6; anything else is clamped into the range. */
    headingLevel: prop.number(2),
    icon: prop.list<Child>([]),
    action: prop.list<Child>([]),
    children: prop.list<Child>([]),
  },
  setup({ props }) {
    const slots: Slots = {};
    return {
      slots,
      view() {
        const p = props();
        return {
          tag: "div",
          attrs: { "data-slot": "empty-state", "data-part": "empty" },
          children: statusScreen({
            prefix: "empty-state",
            title: p.title,
            description: p.description,
            headingLevel: p.headingLevel,
            icon: p.icon,
            action: p.action,
            children: p.children,
            slot: contentSlot(slots, "content", "div"),
            slots,
          }),
        };
      },
    };
  },
});
