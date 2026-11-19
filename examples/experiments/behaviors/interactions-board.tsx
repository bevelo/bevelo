import { useEffect, useRef, useState, type JSX } from "react";
import { createLasso, createMove, createRepeat } from "@ui-kit/core";
import type { Experiment } from "../types";

// The interaction behaviours on one board.
//
// Three factories, three gestures, zero framework code between them and the DOM:
// createMove drags a tile by writing --move-dx/--move-dy while the pointer
// travels and reports the total on release; createLasso resolves item rects
// once at the press and selects whatever the rectangle touches; createRepeat
// turns a hold on the stepper into ticks on a clock. The host only keeps the
// committed state — positions, selection, count — exactly the split the
// behaviour seam was built for.

interface Tile {
  readonly id: string;
  x: number;
  y: number;
}

const SEED: readonly Tile[] = [
  { id: "a", x: 24, y: 24 },
  { id: "b", x: 140, y: 60 },
  { id: "c", x: 60, y: 150 },
  { id: "d", x: 200, y: 170 },
];

function Board(): JSX.Element {
  const root = useRef<HTMLDivElement | null>(null);
  const tileRefs = useRef(new Map<string, HTMLElement>());
  const [tiles, setTiles] = useState<Tile[]>(() => SEED.map((t) => ({ ...t })));
  const [selected, setSelected] = useState<readonly string[]>([]);
  const [count, setCount] = useState(0);
  const tilesRef = useRef(tiles);
  tilesRef.current = tiles;

  useEffect(() => {
    const board = root.current;
    if (board === null) {
      return;
    }
    // One factory per tile keeps commit -> tile identity trivial: createMove's
    // commit is factory-wide, so each tile gets its own.
    const factories: Array<() => void> = [];
    for (const tile of tilesRef.current) {
      const factory = createMove({
        commit: (delta) => {
          setTiles((current) =>
            current.map((t) =>
              t.id === tile.id ? { ...t, x: t.x + delta.x, y: t.y + delta.y } : t,
            ),
          );
        },
      });
      const el = tileRefs.current.get(tile.id);
      if (el !== undefined) {
        factories.push(factory.bind(el));
      }
      factories.push(() => factory.dispose());
    }

    const lasso = createLasso({
      items: () =>
        tilesRef.current.flatMap((t) => {
          const el = tileRefs.current.get(t.id);
          if (el === undefined) {
            return [];
          }
          const r = el.getBoundingClientRect();
          return [{ id: t.id, rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom } }];
        }),
      change: (ids) => setSelected(ids),
    });
    const unbindLasso = lasso.bind(board, { ignore: "[data-tile]" });

    const repeat = createRepeat({
      tick: () => setCount((c) => c + 1),
      delay: 350,
      interval: 80,
    });
    const stepper = board.querySelector<HTMLElement>("[data-stepper]");
    const unbindRepeat = stepper === null ? () => {} : repeat.bind(stepper);

    return () => {
      for (const release of factories) {
        release();
      }
      unbindLasso();
      unbindRepeat();
      repeat.dispose();
    };
    // Tiles are seeded once; positions live in state, factories bind once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div data-example="interactions-board">
      <div
        ref={root}
        className="exp-board"
        style={{ position: "relative", height: 260, border: "1px dashed #999", touchAction: "none" }}
      >
        {tiles.map((tile) => (
          <div
            key={tile.id}
            data-tile
            ref={(el) => {
              if (el !== null) {
                tileRefs.current.set(tile.id, el);
              }
            }}
            className="exp-tile"
            style={{
              position: "absolute",
              left: tile.x,
              top: tile.y,
              width: 72,
              height: 48,
              background: selected.includes(tile.id) ? "#7aa2f7" : "#9ece6a",
              transform: "translate(var(--move-dx, 0px), var(--move-dy, 0px))",
              cursor: "grab",
              userSelect: "none",
            }}
          >
            {tile.id}
          </div>
        ))}
        <button
          data-stepper
          className="exp-stepper"
          style={{ position: "absolute", right: 12, bottom: 12 }}
          onClick={(e) => {
            // Keyboard/programmatic clicks step once; pointer presses are
            // the repeat behaviour's job (detail >= 1).
            if (e.detail === 0) {
              setCount((c) => c + 1);
            }
          }}
        >
          hold to repeat
        </button>
      </div>
      <p style={{ fontFamily: "monospace", fontSize: 12 }}>
        count: {count} · selected: {selected.join(", ") || "—"}
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "interactions-board",
  group: "behaviors",
  title: "Behaviours on a board",
  blurb:
    "Drag a tile, lasso the empty board, hold the stepper — three factories, one commit split.",
  tryThis: [
    "Drag a tile: it follows the pointer, commits on release.",
    "Drag the empty board: the lasso selects tiles it touches.",
    "Hold the stepper: one tick on press, repeats while held.",
  ],
  uses: ["createMove", "createLasso", "createRepeat"],
  Component: Board,
};
