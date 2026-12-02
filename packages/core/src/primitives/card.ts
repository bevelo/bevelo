// The card primitive: one surface, six roles.
//
// The card owns the surface's name (a titled card is a named group, an untitled
// one carries no role), the id its heading is labelled by, and the hooks a
// stylesheet selects for the header, body and footer. It owns no content: the
// action row, the body and the footer are the host's nodes, so a wrapper places
// them inside the parts this primitive describes.
//
// Ids. The view-based component mints its heading id from the render pass's
// sequence; a primitive has no sequence and no DOM. The adapter hands it a
// document-unique `idSeed` instead (React's useId / Solid's createUniqueId), and
// the heading id is derived from that, so a server render and the hydration pass
// agree. A caller that drives the primitive without an adapter and gives no seed
// still gets a usable id, at the cost of it not being document-unique.
//
// `action`/`footer` are options only so presence can be read; the values
// themselves are the wrapper's nodes and never reach the state.

//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.
import { definePrimitive } from "../primitive";
import { generateId } from "../id";

export type PrimitiveCardOptions = {
  /** The heading. Empty means the card has no title element. */
  title?: string;
  /** A second line under the heading. */
  description?: string;
  /** The two sizes the stylesheet has spacing rules for. */
  size?: "sm" | "default";
  /** The header's trailing controls, as host content. Only presence is read. */
  action?: unknown;
  /** The footer's content, as host content. Only presence is read. */
  footer?: unknown;
  /** The adapter's document-unique seed for the heading id. */
  idSeed?: string;
};

export type PrimitiveCardState = {
  /** Whether the card is a named group: it has a title or an action row. */
  named: boolean;
  /** The id the root is labelled by, when it has a title. */
  headingId: string | undefined;
  size: "sm" | "default";
};

/** Whether the host gave content for one of the node-valued options. */
function given(value: unknown): boolean {
  if (value === null || value === undefined || value === false) {
    return false;
  }
  if (Array.isArray(value)) {
    return value.length > 0;
  }
  if (typeof value === "string") {
    return value !== "";
  }
  return true;
}

function headingIdOf(options: PrimitiveCardOptions): string | undefined {
  if ((options.title ?? "") === "") {
    return undefined;
  }
  // Derived on every render rather than allocated once, so a caller with no
  // adapter and no seed gets the fixed suffix `title`: not unique in a
  // document, which the module header states.
  const seed = options.idSeed ?? "";
  return generateId("card", seed === "" ? "title" : seed);
}

function sizeOf(options: PrimitiveCardOptions): "sm" | "default" {
  return options.size ?? "default";
}

function namedOf(options: PrimitiveCardOptions): boolean {
  // The view-based card names itself from its title or an action row only: a
  // footer alone is not a name, so it does not make the surface a group.
  return (options.title ?? "") !== "" || given(options.action);
}

export const cardPrimitive = definePrimitive<PrimitiveCardOptions, PrimitiveCardState>({
  name: "card",
  defaults: { title: "", description: "", size: "default" },
  options: {
    title: "string",
    description: "string",
    size: "string",
    action: "value",
    footer: "value",
    idSeed: "id",
  },
  state: (options) => ({
    named: namedOf(options),
    headingId: headingIdOf(options),
    size: sizeOf(options),
  }),
  sync: (options) => ({
    named: namedOf(options),
    headingId: headingIdOf(options),
    size: sizeOf(options),
  }),
  slots: (_state, options) => {
    const title = options.title ?? "";
    const description = options.description ?? "";
    const headingId = headingIdOf(options);
    const named = namedOf(options);
    return {
      root: {
        tag: "div",
        state: () => ({
          named,
          headingId,
          size: sizeOf(options),
        }),
        attrs: () => ({
          "data-slot": "card",
          "data-size": sizeOf(options),
          role: named ? "group" : undefined,
          "aria-labelledby": headingId,
        }),
      },
      header: {
        tag: "div",
        when: () => named,
        state: () => ({ named }),
        attrs: () => ({ "data-slot": "card-header" }),
      },
      title: {
        tag: "div",
        when: () => title !== "",
        state: () => ({ title, headingId }),
        attrs: () => ({
          id: headingId,
          "data-slot": "card-title",
          "data-part": "title",
        }),
      },
      description: {
        tag: "div",
        when: () => description !== "",
        state: () => ({ description }),
        attrs: () => ({
          "data-slot": "card-description",
          "data-part": "description",
        }),
      },
      action: {
        tag: "div",
        when: () => given(options.action),
        state: () => ({ present: true }),
        attrs: () => ({ "data-slot": "card-action", "data-part": "action" }),
      },
      content: {
        tag: "div",
        state: () => ({ size: sizeOf(options) }),
        attrs: () => ({ "data-slot": "card-content", "data-part": "content" }),
      },
      footer: {
        tag: "div",
        when: () => given(options.footer),
        state: () => ({ present: true }),
        attrs: () => ({ "data-slot": "card-footer", "data-part": "footer" }),
      },
    };
  },
});
