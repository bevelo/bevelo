// An error state: what the user sees when a read failed, and the one control that
// can help.
//
// It is the empty state's layout with an assertive live region and a retry, and
// it borrows the layout from ../primitives/empty-state rather than repeating it,
// so the two screens cannot drift. The rejected alternative was a tone prop on
// empty-state: a prop that changes the role, the live region and the presence of
// a button is three decisions wearing one name.
//
// role=alert because this is the one status that was not there a moment ago: it
// appeared because something the user did failed, and that is exactly what an
// assertive region is for.
//
// The retry is a part, not a host-supplied button: the primitive owns the
// button's contract (its label, its listener) and the adapter supplies the label
// as content, which is the one thing the kernel cannot render.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.

import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";
import { statusScreenSlots } from "./empty-state";
import type { PrimitiveStatusScreenOptions } from "./empty-state";

export type PrimitiveErrorStateOptions = PrimitiveStatusScreenOptions & {
  /** The retry button's words; it is rendered whenever a handler is given. */
  retryLabel?: string;
  onRetry?: () => void;
};

export type PrimitiveErrorStateState = {
  title: string;
  description: string;
  headingLevel: number;
  retryLabel: string;
};

export type PrimitiveErrorStateApi = {
  retry(): void;
};

const DEFAULT_TITLE = "Something went wrong";
const DEFAULT_RETRY_LABEL = "Try again";
const DEFAULT_HEADING_LEVEL = 2;

function screenState(options: PrimitiveErrorStateOptions): PrimitiveErrorStateState {
  return {
    title: options.title ?? DEFAULT_TITLE,
    description: options.description ?? "",
    headingLevel: options.headingLevel ?? DEFAULT_HEADING_LEVEL,
    retryLabel: options.retryLabel ?? DEFAULT_RETRY_LABEL,
  };
}

export const errorStatePrimitive = definePrimitive<
  PrimitiveErrorStateOptions,
  PrimitiveErrorStateState,
  PrimitiveErrorStateApi
>({
  name: "error-state",
  defaults: {
    title: DEFAULT_TITLE,
    description: "",
    headingLevel: DEFAULT_HEADING_LEVEL,
    icon: [],
    retryLabel: DEFAULT_RETRY_LABEL,
    action: [],
  },
  options: {
    title: "string",
    description: "string",
    headingLevel: "number",
    icon: "value",
    retryLabel: "string",
    onRetry: "callback",
    action: "value",
  },
  state: screenState,
  sync: screenState,
  api: ({ options }) => ({
    retry() {
      // The handler is read from the current options, not captured at setup, so
      // a host that swaps it gets the new one on the next press.
      options().onRetry?.();
    },
  }),
  slots: (state, options) => {
    const headingLevel = options.headingLevel ?? DEFAULT_HEADING_LEVEL;
    const screen = statusScreenSlots<
      PrimitiveErrorStateOptions,
      PrimitiveErrorStateState,
      PrimitiveErrorStateApi
    >("error-state", headingLevel);
    const retryLabel = options.retryLabel ?? DEFAULT_RETRY_LABEL;
    const root = {
      tag: "div",
      role: "alert",
      state: () => ({
        title: state.title,
        description: state.description,
        headingLevel: state.headingLevel,
        retryLabel: state.retryLabel,
      }),
      attrs: (): Record<string, AttrValue> => ({
        role: "alert",
        "aria-live": "assertive",
        "data-slot": "error-state",
        "data-part": "error",
      }),
    };
    return {
      root,
      // The generated composition surface's own name for the same element.
      error: root,
      retry: {
        tag: "button",
        when: (_current, current) => current.onRetry !== undefined,
        state: () => ({ label: retryLabel }),
        attrs: (): Record<string, AttrValue> => ({
          type: "button",
          "data-slot": "error-state-retry",
          "data-part": "retry",
          "aria-label": retryLabel === "" ? undefined : retryLabel,
        }),
        on: (_current, _currentOptions, ctx) => ({
          click: () => ctx.api.retry(),
        }),
      },
      ...screen,
    };
  },
});
