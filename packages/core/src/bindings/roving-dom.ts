// Shared DOM helpers for roving groups (`radio`, `checkbox-group`, `tabs`,
// etc.): reading-direction detection from keyboard events and focusing the item
// control matching `[role=...][data-value=...]` on keyboard/click transitions.
//
// @experimental — internal DOM binding helpers for roving primitives.

import { directionOfKeyEvent } from "@ui-kit/dom";
import type { Direction } from "../primitives/direction-logic";
import type { ReadingDirectionProbe } from "../kernel/input";
import type { PrimitiveBoundContext, PrimitiveOptions } from "../primitive";

/** Default reading-direction probe resolved from the DOM target's computed direction. */

/**
 * The writing direction an element is in: its own dir, the nearest ancestor's,
 * or ltr when the tree says nothing.
 *
 * "auto" answers ltr. A dir=auto subtree resolves per paragraph from its
 * content, and a component that guessed rtl for it would flip the arrow keys of
 * an English paragraph to suit a Hebrew one. Unknown is not a third direction:
 * the caller asked which way the writing goes, and the honest answer for a
 * document that never said is left-to-right.
 */
export function readDirection(element: Element | null): Direction {
  const nearest = element?.closest("[dir]");
  const declared = nearest?.getAttribute("dir")?.toLowerCase();
  return declared === "rtl" ? "rtl" : "ltr";
}

export const readDirectionForKey: ReadingDirectionProbe = (event) =>
  directionOfKeyEvent(event);

interface GroupFocusConfig<State, Api> {
  readonly role?: string;
  readonly selector?: string;
  readonly valueAttr?: string;
  readonly targetValue: (state: State, api: Api) => string | undefined;
  readonly focusRequest: (state: State) => number;
}

/**
 * Binds a roving container so transitions bumping `focusRequest` move focus to
 * `[role="<role>"][data-value="<value>"]` (or custom selector) inside the container.
 */
export function bindRovingGroup<Options extends PrimitiveOptions, State, Api>(
  rootEl: HTMLElement,
  ctx: PrimitiveBoundContext<Options, State, Api>,
  config: GroupFocusConfig<State, Api>,
): () => void {
  let lastRequest = config.focusRequest(ctx.get());
  const selector = config.selector ?? `[role="${config.role ?? ""}"]`;
  const valueAttr = config.valueAttr ?? "data-value";

  const sync = (): void => {
    const state = ctx.get();
    const request = config.focusRequest(state);
    if (request === lastRequest) {
      return;
    }
    const target = config.targetValue(state, ctx.api);
    if (target === undefined || target === "" || !rootEl.isConnected) {
      return;
    }
    for (const candidate of rootEl.querySelectorAll<HTMLElement>(selector)) {
      if (candidate.getAttribute(valueAttr) === target) {
        lastRequest = request;
        candidate.focus();
        return;
      }
    }
  };

  const offSub = ctx.subscribe(sync);
  const offCommit = ctx.onCommit?.(sync);
  return () => {
    offSub();
    offCommit?.();
  };
}
