import { useEffect, useRef, useState, type JSX } from "react";
import { flushSync } from "react-dom";
import { createFrameLoop } from "@bevelo/runtime";
import type { FrameLoop } from "@bevelo/runtime";
import { createScene } from "@bevelo/motion";
import type { Policy, Scene } from "@bevelo/motion";
import type { Experiment } from "../types";

// A position scene: the scene owns each row's transform, so a reorder is measured, applied
// and inverted in one pass. The checkbox is the point of the example — with it off the DOM
// change is the *same* change, but the scene is never told, and the rows jump. Nothing
// about the motion is CSS; it is the presence or absence of the FLIP pass.
//
// The checkbox also has to mean "off now", not "off from the next move", which is what the
// scene's cancel() is for: unchecking mid-flight lands the pass that is running instead of
// letting it finish. The rejected alternative is the one this example shipped with first —
// leave the flight alone — and it reads as the toggle describing the *next* reorder while
// the current one keeps gliding.

interface RowDefinition {
  readonly id: string;
  readonly title: string;
  readonly note: string;
}

const ROWS: readonly RowDefinition[] = [
  { id: "arctic", title: "Arctic", note: "one transform per row" },
  { id: "birch", title: "Birch", note: "the plan is the positions" },
  { id: "cobalt", title: "Cobalt", note: "measured, not guessed" },
  { id: "dune", title: "Dune", note: "the scene writes nothing else" },
  { id: "ember", title: "Ember", note: "text never stretches" },
  { id: "fjord", title: "Fjord", note: "position mode translates only" },
];

const MOVE: Policy = { type: "spring", stiffness: 420, damping: 34 };

function Demo(): JSX.Element {
  const [order, setOrder] = useState<readonly string[]>(() => ROWS.map((row) => row.id));
  const [animate, setAnimate] = useState(true);
  const [moves, setMoves] = useState(0);
  const [snapped, setSnapped] = useState(0);

  const sceneRef = useRef<Scene | null>(null);
  const loopRef = useRef<FrameLoop | null>(null);
  const elements = useRef(new Map<string, HTMLLIElement>());
  const refCache = useRef(new Map<string, (element: HTMLLIElement | null) => (() => void) | void>());
  const animateRef = useRef(animate);

  useEffect(() => {
    // The checkbox decides both halves, together: whether the *next* DOM change gets a
    // measuring pass, and whether the pass already in flight survives the toggle. Off means
    // off now — cancel() lands every row at its real position, so the rows do not glide to
    // the end of a motion the host has just declared it does not want. It lives in the
    // effect rather than in the change handler because the checkbox's state is the decision:
    // anything that sets animate false gets the same rule, including the gallery.
    animateRef.current = animate;
    if (!animate) sceneRef.current?.cancel();
  }, [animate]);

  useEffect(() => {
    const loop = createFrameLoop();
    const scene = createScene({ frame: loop, policy: MOVE, name: "rows" });
    loopRef.current = loop;
    sceneRef.current = scene;
    for (const [id, element] of elements.current) scene.register("row:" + id, element, { mode: "position" });
    return () => {
      sceneRef.current = null;
      loopRef.current = null;
      for (const id of elements.current.keys()) scene.unregister("row:" + id);
      scene.dispose();
      loop.dispose();
    };
  }, []);

  /**
   * The DOM change and the scene's pass are the same event. When animate is on, the commit
   * runs the reorder between two measurements; when it is off, the very same flushSync runs
   * with nobody measuring, which is why the rows snap. That difference is the whole
   * example: same state, same DOM, different presence of a measurement.
   */
  const applyOrder = (next: readonly string[]): void => {
    setMoves((count) => count + 1);
    const scene = sceneRef.current;
    const run = (): void => {
      flushSync(() => setOrder(next));
    };
    if (scene === null || !animateRef.current) {
      run();
      setSnapped((count) => count + 1);
      return;
    }
    // A commit's promise resolves when the rows land; the host does not need to await it.
    void scene.commit(run);
  };

  const indexOf = (id: string): number => order.indexOf(id);

  const move = (id: string, delta: number): void => {
    const from = indexOf(id);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= order.length) return;
    const next = [...order];
    const moved = next[from];
    const swapped = next[to];
    if (moved === undefined || swapped === undefined) return;
    next[from] = swapped;
    next[to] = moved;
    applyOrder(next);
  };

  const shuffle = (): void => {
    const next = [...order];
    for (let index = next.length - 1; index > 0; index -= 1) {
      const other = Math.floor(Math.random() * (index + 1));
      const a = next[index];
      const b = next[other];
      if (a === undefined || b === undefined) continue;
      next[index] = b;
      next[other] = a;
    }
    applyOrder(next);
  };

  const reset = (): void => applyOrder(ROWS.map((row) => row.id));

  const rowRefFor = (id: string): ((element: HTMLLIElement | null) => (() => void) | void) => {
    const cached = refCache.current.get(id);
    if (cached !== undefined) return cached;
    const callback = (element: HTMLLIElement | null): (() => void) | void => {
      if (element === null) return;
      elements.current.set(id, element);
      sceneRef.current?.register("row:" + id, element, { mode: "position" });
      return () => {
        elements.current.delete(id);
        sceneRef.current?.unregister("row:" + id);
      };
    };
    refCache.current.set(id, callback);
    return callback;
  };

  const orderText = order
    .map((id, index) => String(index + 1) + ". " + (ROWS.find((row) => row.id === id)?.title ?? id))
    .join("   ");

  return (
    <div data-example="motion-layout-reorder">
      <div data-slot="m-controls">
        <button type="button" data-slot="m-action" onClick={shuffle}>
          Shuffle
        </button>
        <button type="button" data-slot="m-action" onClick={reset}>
          Reset order
        </button>
        <label data-slot="m-toggle">
          <input type="checkbox" checked={animate} onChange={(event) => setAnimate(event.target.checked)} />
          animate the move (otherwise: snap)
        </label>
      </div>
      <ol data-slot="m-list">
        {order.map((id, index) => {
          const row = ROWS.find((candidate) => candidate.id === id);
          if (row === undefined) return null;
          return (
            <li key={id} ref={rowRefFor(id)} data-slot="m-row">
              <span data-slot="m-ordinal">{String(index + 1).padStart(2, "0")}</span>
              <span data-slot="m-row-copy">
                <strong data-slot="m-row-title">{row.title}</strong>
                <span data-slot="m-row-note">{row.note}</span>
              </span>
              <span data-slot="m-row-actions">
                <button
                  type="button"
                  data-slot="m-icon-action"
                  onClick={() => move(id, -1)}
                  disabled={index === 0}
                  aria-label={"Move " + row.title + " up"}
                >
                  Up
                </button>
                <button
                  type="button"
                  data-slot="m-icon-action"
                  onClick={() => move(id, 1)}
                  disabled={index === order.length - 1}
                  aria-label={"Move " + row.title + " down"}
                >
                  Down
                </button>
              </span>
            </li>
          );
        })}
      </ol>
      <div data-slot="m-readout">
        <output data-slot="m-order">{orderText}</output>
        <output data-slot="m-counter">
          moves {moves} · snapped {snapped}
        </output>
      </div>
    </div>
  );
}

export const experiment: Experiment = {
  id: "motion-layout-reorder",
  group: "motion",
  title: "A list that re-draws itself",
  blurb: "The same reorder animates or jumps, and the only difference is whether the scene was given the DOM change.",
  tryThis: [
    "Move a row up and down",
    "Shuffle with the checkbox on",
    "Uncheck it mid-flight: the rows land where they are",
  ],
  uses: ["createScene", "scene.commit", "scene.cancel", "scene.register", "mode: position"],
  Component: Demo,
};
