// The presence of a control's checked mark: mounted while checked, with
// `data-starting-style` for its first painted frame, and kept mounted with
// `data-ending-style` after unchecking until its exit animation has finished.
//
// Internal: not exported from any public subpath.

import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { beginEnter, whenSettled } from "@bevelo/dom";

export interface MarkPresence {
  /** Whether the mark renders now. */
  readonly mounted: boolean;
  /** Whether the mark is playing its exit. */
  readonly exiting: boolean;
  /** Put on the mark's element. */
  readonly ref: (el: HTMLElement | null) => void;
}

export function useMarkPresence(shown: boolean, keepMounted = false): MarkPresence {
  const [exiting, setExiting] = useState(false);
  const [previous, setPrevious] = useState(shown);
  // The render that unchecks already carries the exit, so the mark never
  // leaves the page before it plays.
  if (shown !== previous) {
    setPrevious(shown);
    setExiting(!shown && !keepMounted);
  }
  const element = useRef<HTMLElement | null>(null);
  const entering = useRef(false);
  const last = useRef(shown);

  useLayoutEffect(() => {
    const was = last.current;
    last.current = shown;
    if (!shown || was) {
      return undefined;
    }
    const el = element.current;
    if (el !== null) {
      return beginEnter(el);
    }
    // The mark mounts in this commit's ref; it starts its entry there.
    entering.current = true;
    return undefined;
  }, [shown]);

  useLayoutEffect(() => {
    const el = element.current;
    if (!exiting || el === null) {
      return undefined;
    }
    return whenSettled(el, () => setExiting(false));
  }, [exiting]);

  const ref = useCallback((el: HTMLElement | null) => {
    element.current = el;
    if (el !== null && entering.current) {
      entering.current = false;
      beginEnter(el);
    }
  }, []);

  return { mounted: shown || exiting || keepMounted, exiting, ref };
}
