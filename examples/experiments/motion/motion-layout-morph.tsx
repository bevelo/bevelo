import { useCallback, useEffect, useRef, useState, type JSX } from "react";
import { flushSync } from "react-dom";
import { createFrameLoop } from "@bevelo/runtime";
import { createScene } from "@bevelo/motion";
import type { Policy, Scene } from "@bevelo/motion";
import type { Experiment } from "../types";

// A shared morph: two elements carry the same sharedId in one scene, and the arriving one
// takes the leaving one's box, scales to it, and crossfades in while the layout change is
// already committed. The awkward part for a React host is `commit(run)`: the scene has to
// run the DOM change itself, between its two measurements, so the host flushes a render
// synchronously instead of letting React commit whenever it likes.

interface CardDefinition {
  readonly id: string;
  readonly title: string;
  readonly body: string;
}

const CARDS: readonly CardDefinition[] = [
  { id: "harbour", title: "Harbour", body: "Six boxes share one layout space; the one you pick is replaced in place by the panel." },
  { id: "meadow", title: "Meadow", body: "The grid does not animate because a flag flipped; it animates because the scene measured before and after." },
  { id: "atlas", title: "Atlas", body: "The leaving box is the arrival's start. Nothing here guesses a start position." },
  { id: "signal", title: "Signal", body: "Escape during the flight starts a third projection from the painted box, not from the old layout." },
  { id: "cinder", title: "Cinder", body: "Opacity is the one channel the scene writes besides transform, and only for an arrival." },
  { id: "quiet", title: "Quiet", body: "A sharedId is a contract: register both sides with it, or nothing matches." },
];

const MORPH: Policy = { type: "spring", stiffness: 300, damping: 32 };
const SHARED_ID = "detail";

/** The card the panel is showing, or nothing. */
function cardById(id: string | null): CardDefinition | undefined {
  return id === null ? undefined : CARDS.find((card) => card.id === id);
}

function Demo(): JSX.Element {
  const [open, setOpen] = useState<string | null>(null);
  const [morphs, setMorphs] = useState(0);
  const [interruptions, setInterruptions] = useState(0);
  const [status, setStatus] = useState("closed");

  const sceneRef = useRef<Scene | null>(null);
  const elements = useRef(new Map<string, HTMLButtonElement>());
  const refCache = useRef(new Map<string, (element: HTMLButtonElement | null) => (() => void) | void>());

  useEffect(() => {
    const loop = createFrameLoop();
    const scene = createScene({ frame: loop, policy: MORPH, crossfadeMs: 260, name: "morph" });
    sceneRef.current = scene;
    // The thumbnails were on screen before this effect ran (a ref callback fires during
    // the commit, an effect after it), so their elements are registered here rather than
    // from the ref. Everything that mounts later registers from its own ref, inside run().
    for (const [id, element] of elements.current) {
      scene.register("thumb:" + id, element, { mode: "shared", sharedId: SHARED_ID });
    }
    return () => {
      sceneRef.current = null;
      for (const id of elements.current.keys()) scene.unregister("thumb:" + id);
      scene.unregister("panel");
      scene.dispose();
      loop.dispose();
    };
  }, []);

  /**
   * The whole morph: hide the thumbnail and show the panel (or the other way round) inside
   * one synchronous DOM change, wrapped by the scene's measure/run/measure pass.
   *
   * Why flushSync: React would otherwise commit the state change after this function
   * returns, outside the scene's second measurement, and the scene would measure a layout
   * that has not happened yet. flushSync is the host making React commit now.
   */
  const morph = (next: string | null): void => {
    const scene = sceneRef.current;
    if (scene === null) return;
    const interrupted = scene.projecting;
    setMorphs((count) => count + 1);
    if (interrupted) setInterruptions((count) => count + 1);
    setStatus(interrupted ? "interrupted mid-morph - continuing from the painted box" : "morphing");
    void scene
      .commit(() => {
        flushSync(() => setOpen(next));
      })
      .then(() => setStatus(next === null ? "closed" : "open"));
  };

  // Escape is the interrupt: it runs while the first projection is still travelling, so
  // the scene cancels it and the arriving element starts from where the old one had got to.
  useEffect(() => {
    if (open === null) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      morph(null);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const thumbRefFor = (id: string): ((element: HTMLButtonElement | null) => (() => void) | void) => {
    const cached = refCache.current.get(id);
    if (cached !== undefined) return cached;
    const callback = (element: HTMLButtonElement | null): (() => void) | void => {
      if (element === null) return;
      elements.current.set(id, element);
      sceneRef.current?.register("thumb:" + id, element, { mode: "shared", sharedId: SHARED_ID });
      // Returning the cleanup is what tells React to unregister *this* element; it runs
      // during the commit that removes it, i.e. inside the scene's run() call.
      return () => {
        elements.current.delete(id);
        sceneRef.current?.unregister("thumb:" + id);
      };
    };
    refCache.current.set(id, callback);
    return callback;
  };

  const panelRef = useCallback((element: HTMLDivElement | null): (() => void) | void => {
    if (element === null) return;
    sceneRef.current?.register("panel", element, { mode: "shared", sharedId: SHARED_ID });
    return () => sceneRef.current?.unregister("panel");
  }, []);

  const current = cardById(open);

  return (
    <div data-example="motion-layout-morph">
      <div data-slot="m-controls">
        <button type="button" data-slot="m-action" onClick={() => morph(null)} disabled={open === null}>
          Close
        </button>
        <output data-slot="m-status" aria-live="polite">
          {status}
        </output>
        <output data-slot="m-counter">
          morphs {morphs} · interrupted {interruptions}
        </output>
        <kbd data-slot="m-hint">Esc</kbd>
      </div>
      <ul data-slot="m-grid">
        {CARDS.map((card) => {
          // The picked card leaves the document, because a "shared" partner is defined as
          // the element that actually left during the commit. Hiding it with CSS would
          // leave it connected and there would be nothing to morph from.
          if (open === card.id) return null;
          return (
            <li key={card.id} data-slot="m-cell">
              <button
                ref={thumbRefFor(card.id)}
                type="button"
                data-slot="m-thumb"
                onClick={() => morph(card.id)}
                aria-label={"Open " + card.title}
              >
                <span data-slot="m-thumb-title">{card.title}</span>
                <span data-slot="m-thumb-glyph" aria-hidden="true">
                  {card.title.slice(0, 1)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {current === undefined ? (
        <p data-slot="m-empty">Pick a box. It becomes the panel, and the panel becomes the box.</p>
      ) : (
        <div ref={panelRef} data-slot="m-panel" role="region" aria-label={current.title}>
          <h3 data-slot="m-panel-title">{current.title}</h3>
          <p data-slot="m-panel-body">{current.body}</p>
        </div>
      )}
    </div>
  );
}

export const experiment: Experiment = {
  id: "motion-layout-morph",
  group: "motion",
  title: "A card that becomes a panel",
  blurb: "A thumbnail and the panel are one box in two shapes; Escape during the flight proves the morph is interruptible.",
  tryThis: [
    "Click a thumbnail and watch it grow into the panel",
    "Press Escape while it is still growing",
    "Close, then open another card",
  ],
  uses: ["createScene", "scene.register", "scene.commit", "mode: shared"],
  Component: Demo,
};
