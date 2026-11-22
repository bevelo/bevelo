// Presence: AnimatePresence over the engine's createPresenceList, plus the
// scope context every motion component reads. Split out of compat.tsx.
//
// The context lives here rather than in compat.tsx so both sides import it
// one-directionally: this module owns the provider and the component, compat
// owns the consumers (useCompatMotion, usePresence).

import {
  Children,
  createContext,
  createElement,
  Fragment,
  isValidElement,
  useContext,
  useRef,
  useState,
} from "react";
import type { Key, ReactElement, ReactNode } from "react";
import type { FrameLoop } from "@ui-kit/runtime";
import { createPresenceList } from "@ui-kit/motion";
import type { PresenceEntryPhase, PresenceList, PresenceMode } from "@ui-kit/motion";
import { useIsomorphicLayoutEffect } from "./use-component";
import { compatFrame, refuse } from "./compat-internal";

interface PresenceScope {
  readonly presence: PresenceList<Key>;
  readonly key: Key;
  readonly phase: PresenceEntryPhase;
  /**
   * True only for the children the FIRST commit rendered while the host wrote
   * initial={false}: they start at their animate values whatever their own
   * initial said (the reference's isInitialAnimationBlocked picks animate over
   * initial). Children added later read false and animate in normally.
   */
  readonly skipEnter: boolean;
  /**
   * True under AnimatePresence mode="popLayout": an exiting child is taken out
   * of the layout flow (absolute at its last measured box) so siblings do not
   * jump while it animates out. The motion component reads this and writes the
   * positioning itself — the scope only carries the instruction.
   */
  readonly popLayout?: boolean;
}
export const MotionPresenceContext = createContext<PresenceScope | null>(null);

/** The presence scope this component sits in, if any. */
export function useContextMotionPresence(): PresenceScope | null {
  return useContext(MotionPresenceContext);
}// ---------------------------------------------------------------------------
// Presence: AnimatePresence over createPresenceList
// ---------------------------------------------------------------------------

/** What AnimatePresence accepts. */
export interface AnimatePresenceProps {
  readonly children?: ReactNode;
  /** The engine's three ordering policies; "popLayout" maps to keep plus out-of-flow exits (GAPS.10). */
  readonly mode?: PresenceMode | "popLayout";
  /**
   * false disables enter animations on the children the first commit renders;
   * children added later still animate in (the reference's rule, GAPS.10).
   * A variant label is refused: naming one child's initial variant is the
   * child's own `initial` prop to write.
   */
  readonly initial?: boolean;
  /** Fires with no argument when the last exiting child has settled (GAPS.10). */
  readonly onExitComplete?: () => void;
  /**
   * Fires when every presence-tracked animation has settled — the entering
   * children reaching present and the exiting ones dropping. The engine's
   * machine reports per-key settles, so this is "no entry is entering or
   * exiting" rather than the reference's per-animation counter; a plain
   * `animate` change on a present child is not presence-tracked and does not
   * hold it open.
   */
  readonly onRest?: () => void;
  /**
   * Refused: `custom` only feeds dynamic variant functions, which the bridge
   * does not express (GAPS.6). `propagate` carries a variant label through the
   * presence boundary to exiting children — variant propagation already flows
   * through context, so what remains is the label hand-off, which has no
   * counterpart until function variants exist.
   */
  readonly custom?: unknown;
  readonly propagate?: boolean;
  /** The loop the presence machine observes settles on. See GAPS.0. */
  readonly frame?: FrameLoop;
}

/** One child found in the host's children: its key, and the element to render while it exits. */
interface KeyedChild {
  readonly key: Key;
  readonly element: ReactElement;
}

/**
 * The host's children as keyed slots.
 *
 * Keys are required (the machine keeps an exiting child mounted by key); an unkeyed child
 * falls back to its position, which is the only stable name React itself has for it. A
 * non-element child is refused: a string has no key and no stage, so "kept mounted while
 * it exits" has no meaning for it.
 */
function keyedChildren(children: ReactNode): readonly KeyedChild[] {
  const found: KeyedChild[] = [];
  let position = 0;
  Children.forEach(children, (child) => {
    const at = position;
    position += 1;
    if (child === null || child === undefined || typeof child === "boolean") return;
    if (!isValidElement(child)) {
      refuse(
        "AnimatePresence children must be elements: a " +
          typeof child +
          " child has no key and no stage (GAPS.11)",
      );
    }
    found.push({ key: child.key ?? "@position:" + at, element: child });
  });
  return found;
}

/**
 * Keeps exiting children mounted until their own stage says the exit is over.
 *
 * The machine is the engine's presence list: membership is the diff of the host's keys,
 * and removal waits for the child's stage to settle, never for a timer (presence.ts).
 * This component owns what the machine cannot: the last rendered element for a key the
 * host has already removed, because a child that is exiting is no longer in the children
 * prop and still has to be rendered.
 */
export function AnimatePresence(props: AnimatePresenceProps): ReactNode {
  const { children, mode, initial, onExitComplete, onRest, custom, propagate, frame } = props;
  if (custom !== undefined) {
    refuse("AnimatePresence custom feeds dynamic variants, which the bridge does not express (GAPS.6)");
  }
  if (propagate !== undefined) {
    refuse("AnimatePresence propagate hands a variant label through the presence boundary; variant functions are not expressible (GAPS.6)");
  }
  // popLayout is the engine's keep mode plus one instruction: exiting children
  // leave the flow. The machine keeps them mounted until settle, exactly as
  // keep does; the absolute positioning is the child's own job (PresenceScope).
  const presenceMode = mode === "popLayout" ? "keep" : mode;
  if (initial !== undefined && typeof initial !== "boolean") {
    refuse(
      "AnimatePresence initial accepts only a boolean: a variant label belongs on the child's own initial prop (GAPS.10)",
    );
  }
  const loop = compatFrame(frame);
  const listRef = useRef<PresenceList<Key> | null>(null);
  if (listRef.current === null) {
    // Created once; setMode below updates the ordering policy without losing entries.
    listRef.current = createPresenceList<Key>({
      frame: loop,
      mode: presenceMode ?? "sync",
      name: "compat:AnimatePresence",
    });
  }
  const list = listRef.current;
  const [, forceRender] = useState(0);
  const rendered = useRef(new Map<Key, ReactElement>());
  const exitComplete = useRef(onExitComplete);
  exitComplete.current = onExitComplete;
  const rest = useRef(onRest);
  rest.current = onRest;
  // The reference's rule: initial={false} reaches only the children the first
  // commit renders, so the flag flips after that commit and children added
  // later animate in normally.
  const isInitialRender = useRef(true);
  useIsomorphicLayoutEffect(() => {
    isInitialRender.current = false;
  }, []);
  const skipEnter = initial === false && isInitialRender.current;

  list.setMode(presenceMode ?? "sync");
  const items = keyedChildren(children);
  for (const item of items) rendered.current.set(item.key, item.element);

  // sync() during render is the machine's own instruction ("call it on every render"):
  // it is what turns an appearance into a membership and a disappearance into an exit,
  // and its only side effect is a frame request. An effect would render one empty commit
  // and make every first appearance land a frame late.
  list.sync(items.map((item) => item.key));

  useIsomorphicLayoutEffect(() => {
    const stop = list.onSettled((key) => {
      // The machine has already dropped the key; forget the element so a key that comes
      // back starts from the host's newest element rather than the exiting copy.
      rendered.current.delete(key);
      forceRender((count) => count + 1);
      // The reference fires one callback for the whole group; the engine reports one
      // settle per key, so "the group is over" is read from the machine's own entries.
      if (!list.entries.some((entry) => entry.phase === "exiting")) exitComplete.current?.();
    });
    // onRest: the machine's subscribe fires on every phase change, so "all
    // entries present" is observed directly — entering to present included.
    // Edge detection keeps it to one call per busy-to-rest transition, and the
    // microtask keeps the callback out of render: subscribe can fire inside
    // sync(), which runs during this component's own render.
    let wasBusy = false;
    const stopRest = onRest === undefined
      ? undefined
      : list.subscribe((entries) => {
          const busy = entries.some((entry) => entry.phase !== "present");
          if (wasBusy && !busy) queueMicrotask(() => rest.current?.());
          wasBusy = busy;
        });
    return () => {
      stop();
      stopRest?.();
    };
  }, [list, onRest]);

  // Disposal is deferred one microtask, the adapter's StrictMode rule: StrictMode's
  // cleanup is followed by the same component's setup, which re-arms mounted before the
  // microtask runs, and a real unmount has nothing to cancel it.
  const mounted = useRef(false);
  useIsomorphicLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      queueMicrotask(() => {
        if (mounted.current) return;
        list.dispose();
      });
    };
  }, [list]);

  const renderedEntries: ReactElement[] = [];
  for (const entry of list.entries) {
    const element = rendered.current.get(entry.key);
    // Unreachable in practice: an entry exists only for a key a commit stored. Skipped
    // rather than thrown because a render that cannot name an element must not crash.
    if (element === undefined) continue;
    renderedEntries.push(
      createElement(
        MotionPresenceContext.Provider,
        {
          key: entry.key,
          value: { presence: list, key: entry.key, phase: entry.phase, skipEnter, popLayout: mode === "popLayout" },
        },
        element,
      ),
    );
  }
  // A fragment, so no wrapper element is added to the host's layout: AnimatePresence is a
  // scope over children, never a box around them.
  return createElement(Fragment, null, renderedEntries);
}
