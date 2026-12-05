// DOM binding for a panel a trigger shows and hides, like a collapsible's or an
// accordion item's: `data-starting-style` and `data-ending-style` around the
// enter and exit, a size variable the panel's height can animate through,
// `hidden="until-found"` for find in page, and focus handed to the trigger when
// the panel closes around it.
//
// The primitive owns the open state and whether the panel is still painted
// while it exits; this binding tells it when the exit has finished.
//
// Internal module: not a public subpath.

import { beginEnter, whenSettled } from "@bevelo/dom";

/** What {@link bindDisclosurePanel} asks of the primitive that owns the panel. */
export interface DisclosurePanelOptions {
  /**
   * The size variables' prefix, like `--collapsible-panel`: `-height` and
   * `-width` hold the measured size while it animates, `auto` once open and
   * `0px` while closed.
   */
  readonly sizeVariable: string;
  /** Whether the panel is open now. */
  readonly isOpen: () => boolean;
  /** Whether a closed panel stays in the page, findable with `hidden="until-found"`. */
  readonly isFindable: () => boolean;
  /** How the panel opens: as it mounts with the page, at once, or animated. */
  readonly opening: () => "mount" | "instant" | "animate";
  /** Find in page matched text in the closed panel. */
  readonly reveal: (event: Event) => void;
  /** Where focus goes when the panel closes with focus inside it. */
  readonly trigger: () => HTMLElement | null | undefined;
  /** Runs `listener` before the renderer hears a state change. */
  readonly subscribe: (listener: () => void) => () => void;
  /** Keeps a closed panel painted while it animates out, or lets it go. */
  readonly setExiting: (exiting: boolean) => void;
  /** The open or close finished, after any animation. Never on mount. */
  readonly settled: (open: boolean) => void;
}

const HIDDEN_STYLE_ID = "bevelo-hidden-disclosure-panels";
const HIDDEN_RULE =
  '@layer bevelo-hidden { :where([data-slot$="-panel"])[hidden]:not([hidden="until-found"]) { display: none !important; } }';

/**
 * Writes, once per document or shadow root, the rule that keeps a closed panel
 * out of the layout when a class sets `display`, which `hidden` alone loses to.
 * `hidden="until-found"` keeps the browser's own findable hiding.
 */
export function keepClosedPanelsHidden(el: Element): void {
  const doc = el.ownerDocument;
  const root = el.getRootNode();
  const shadow = typeof ShadowRoot !== "undefined" && root instanceof ShadowRoot ? root : undefined;
  const scope: Document | ShadowRoot = shadow ?? doc;
  if (scope.getElementById(HIDDEN_STYLE_ID) !== null) {
    return;
  }
  const style = doc.createElement("style");
  style.id = HIDDEN_STYLE_ID;
  style.textContent = HIDDEN_RULE;
  if (shadow !== undefined) {
    shadow.prepend(style);
  } else {
    (doc.head ?? doc.documentElement).prepend(style);
  }
}

/**
 * Keeps a closed, findable panel at `hidden="until-found"`. Renderers write
 * `hidden` as a boolean, and find in page removes it even when the opening is
 * canceled; either way the value goes back. Returns the cleanup and a check to
 * run on every state change.
 */
function bindFindable(
  el: HTMLElement,
  shown: () => boolean,
  findable: () => boolean,
  reveal: (event: Event) => void,
): { readonly check: () => void; readonly dispose: () => void } {
  const check = (): void => {
    if (shown()) {
      return;
    }
    const hidden = el.getAttribute("hidden");
    if (findable()) {
      if (hidden !== "until-found") {
        el.setAttribute("hidden", "until-found");
      }
    } else if (hidden === null || hidden === "until-found") {
      el.setAttribute("hidden", "");
    }
  };
  check();
  const Observer = el.ownerDocument.defaultView?.MutationObserver;
  const observer = Observer === undefined ? undefined : new Observer(check);
  observer?.observe(el, { attributes: true, attributeFilter: ["hidden"] });
  el.addEventListener("beforematch", reveal);
  return {
    check,
    dispose: () => {
      observer?.disconnect();
      el.removeEventListener("beforematch", reveal);
    },
  };
}

/** Binds one panel element. Returns the cleanup. */
export function bindDisclosurePanel(el: HTMLElement, panel: DisclosurePanelOptions): () => void {
  keepClosedPanelsHidden(el);
  const view = el.ownerDocument.defaultView;
  let exiting = false;
  const size = (height: string, width = height): void => {
    el.style.setProperty(`${panel.sizeVariable}-height`, height);
    el.style.setProperty(`${panel.sizeVariable}-width`, width);
  };
  const findable = bindFindable(el, () => panel.isOpen() || exiting, panel.isFindable, panel.reveal);

  let stop: (() => void) | undefined;
  const halt = (): void => {
    stop?.();
    stop = undefined;
  };

  const opening = (): void => {
    halt();
    if (exiting) {
      exiting = false;
      panel.setExiting(false);
    }
    const how = panel.opening();
    if (how !== "animate") {
      // Nothing animates on the first paint or for a find in page match,
      // keyframes included.
      const finish = (): void => {
        for (const animation of el.getAnimations?.() ?? []) {
          animation.finish();
        }
      };
      if (how === "mount" && view !== null) {
        const frame = view.requestAnimationFrame(finish);
        stop = () => view.cancelAnimationFrame(frame);
      } else {
        finish();
      }
      size("auto");
      if (how === "instant") {
        panel.settled(true);
      }
      return;
    }
    // The render that shows the panel comes after this change, and measuring
    // needs it shown now.
    el.removeAttribute("hidden");
    el.removeAttribute("data-closed");
    el.setAttribute("data-open", "");
    const endEnter = beginEnter(el);
    size(`${el.scrollHeight}px`, `${el.scrollWidth}px`);
    const endWait = whenSettled(el, () => {
      stop = undefined;
      size("auto");
      panel.settled(true);
    });
    stop = () => {
      endEnter();
      endWait();
    };
  };

  const closing = (): void => {
    halt();
    if (el.contains(el.ownerDocument.activeElement)) {
      panel.trigger()?.focus({ preventScroll: true });
    }
    // From the size it has now, so an interrupted opening animates back from
    // where it is.
    const style = view?.getComputedStyle(el);
    size(style?.height ?? "0px", style?.width ?? "0px");
    void el.offsetHeight;
    el.removeAttribute("data-open");
    el.removeAttribute("data-starting-style");
    el.setAttribute("data-closed", "");
    el.setAttribute("data-ending-style", "");
    size("0px");
    // An owner that writes `inert` during the exit, like `inert` on a panel
    // kept mounted, keeps what it wrote.
    const ownInert = !el.hasAttribute("inert");
    if (ownInert) {
      el.setAttribute("inert", "");
    }
    const Observer = view?.MutationObserver;
    let written = false;
    const owner = Observer === undefined ? undefined : new Observer(() => (written = true));
    owner?.observe(el, { attributeFilter: ["inert"] });
    exiting = true;
    panel.setExiting(true);
    const reset = (): void => {
      written ||= (owner?.takeRecords().length ?? 0) > 0;
      owner?.disconnect();
      el.removeAttribute("data-ending-style");
      if (ownInert && !written) {
        el.removeAttribute("inert");
      }
    };
    const endWait = whenSettled(el, () => {
      stop = undefined;
      reset();
      exiting = false;
      findable.check();
      panel.setExiting(false);
      panel.settled(false);
    });
    stop = () => {
      endWait();
      reset();
    };
  };

  let open = panel.isOpen();
  if (open) {
    opening();
  } else {
    size("0px");
  }
  const unsubscribe = panel.subscribe(() => {
    // The change first: a closing panel counts as shown while it exits, which
    // the check below must see.
    if (panel.isOpen() !== open) {
      open = !open;
      if (open) {
        opening();
      } else {
        closing();
      }
    }
    findable.check();
  });
  return () => {
    unsubscribe();
    halt();
    findable.dispose();
    if (exiting) {
      exiting = false;
      panel.setExiting(false);
    }
  };
}
