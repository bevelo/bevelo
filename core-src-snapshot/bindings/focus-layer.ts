// The DOM half of a panel that holds focus without positioning or an inert page:
// the command palette's. While open it closes on Escape and outside presses,
// keeps Tab inside, and remembers the focus it took; on close it releases the
// trap before handing focus back, since the trap would otherwise pull focus
// straight back into a panel that is closing.
//
// @experimental — the shape may change in any minor release.

import { bindDismissals, rememberFocus, trapFocus } from "@ui-kit/dom";
import type { DismissReason } from "@ui-kit/dom";

export interface FocusLayerApi {
  isOpen(): boolean;
  dismiss(reason: DismissReason, event: Event): boolean | void;
}

export interface FocusLayer {
  /** Applies one commit: the panel as rendered now. */
  sync(panel: HTMLElement | null): void;
  dispose(): void;
}

export function createFocusLayer(api: FocusLayerApi): FocusLayer {
  let held: { readonly dismiss: () => void; readonly trap: () => void; readonly focus: () => void } | undefined;
  const release = (): void => {
    const current = held;
    held = undefined;
    current?.trap();
    current?.dismiss();
    current?.focus();
  };
  return {
    sync(panel) {
      if (panel === null) return;
      if (api.isOpen()) {
        if (held !== undefined) return;
        // Remembered before the trap is armed: the trap may move focus, and the
        // element to give back is the one that had it before the panel opened.
        const focus = rememberFocus();
        held = {
          dismiss: bindDismissals(panel, (reason, event) => api.dismiss(reason, event)),
          trap: trapFocus(panel),
          focus: () => focus(),
        };
      } else if (held !== undefined) {
        release();
      }
    },
    dispose: release,
  };
}
