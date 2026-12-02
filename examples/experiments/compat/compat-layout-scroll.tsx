import { useRef, useState, type JSX, type ReactNode } from "react";
import { motion } from "@bevelo/react-compat/motion";
import type { LayoutSnapshot } from "@bevelo/motion";
import type { Experiment } from "../types";

// layout-stress-scroll.tsx from the motion repo, scaled down to a gallery
// panel: the same shape — layoutScroll scroll containers with `layout`
// children measured in content space — plus the two counters the source
// cannot show. A scroll moves pixels the layout hook never reads (it only
// runs on commits), which is exactly why the scroller's offsets are added
// back into the snapshot instead of animated: pure scroll, no phantom flip.
//
// Two honest notes the source cannot carry:
//   - The flip is the bridge's fixed 180ms settle; the source's
//     MotionConfig transition={{ duration: 2 }} would not retime it, so it
//     is left out rather than implied.
//   - The source nests its groups four deep inside a 4000px stress field.
//     Here three panels carry the same shape — outer scroller, doubled
//     canvas, offset tiles — and the first nests one more scroller inside a
//     tile, which is the case the nearest-ancestor context rule exists for.

interface GroupProps {
  /** How far the absolute tiles sit off their flow neighbours — the source's --offset. */
  readonly spread: number;
  /** Scroll-viewport edge in px; the canvas inside is twice it, so both axes scroll. */
  readonly box: number;
  readonly onScroll?: (() => void) | undefined;
  /** Attached to the tile that hosts children — the instrumented measure. */
  readonly onMeasure?: ((snapshot: LayoutSnapshot) => void) | undefined;
  readonly children?: ReactNode;
}

function Group({ spread, box, onScroll, onMeasure, children }: GroupProps): JSX.Element {
  const tile = Math.round(box * 0.45);
  const half = Math.round(tile / 2);
  const canvas = box * 2;
  return (
    <motion.div
      layoutScroll
      data-slot="ls-scroll"
      onScroll={onScroll}
      style={{
        overflow: "scroll",
        width: box,
        height: box,
        borderRadius: 10,
        border: "1px solid #334155",
        background: "#0b1120",
      }}
    >
      <motion.div
        layout
        style={{
          position: "relative",
          width: canvas,
          height: canvas,
          display: "flex",
          background: "hsla(0, 50%, 50%, 0.16)",
        }}
      >
        <motion.div layout style={{ width: tile, height: tile, background: "hsla(20, 50%, 50%, 0.5)" }} />
        <motion.div
          layout
          style={{
            position: "absolute",
            top: spread,
            left: spread,
            width: tile,
            height: tile,
            background: "hsla(60, 50%, 50%, 0.5)",
          }}
        />
        <motion.div
          layout
          {...(onMeasure === undefined ? {} : { onLayoutMeasure: onMeasure })}
          style={{
            width: tile,
            height: tile,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "hsla(90, 50%, 50%, 0.5)",
          }}
        >
          {children}
        </motion.div>
        <motion.div
          layout
          style={{
            position: "absolute",
            top: spread,
            left: spread,
            width: tile,
            height: tile,
            background: "hsla(150, 50%, 50%, 0.5)",
          }}
        >
          <motion.div
            layout
            style={{
              position: "absolute",
              top: spread,
              left: spread,
              width: half,
              height: half,
              background: "hsla(220, 50%, 50%, 0.6)",
            }}
          />
        </motion.div>
        {/* The source's grow tile: its width AND height are the offset var, so
            collapse nearly hides it and expand makes it a full tile. */}
        <motion.div layout style={{ width: spread, height: spread, background: "hsla(280, 50%, 50%, 0.5)" }} />
      </motion.div>
    </motion.div>
  );
}

function Demo(): JSX.Element {
  const [expanded, setExpanded] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const scrollCount = useRef<HTMLSpanElement | null>(null);
  const measureCount = useRef<HTMLSpanElement | null>(null);
  const scrolls = useRef(0);
  const measures = useRef(0);
  const spread = expanded ? 84 : 4;

  // Both counters write the DOM, not state: onLayoutMeasure fires inside the
  // pre-paint layout effect, and a setState there would commit again while
  // the inversion is still on the element — the next measure would read the
  // flipped box. Scroll events are ordinary, but the DOM write keeps the two
  // readouts symmetric and render-free.
  const bumpScroll = (): void => {
    scrolls.current += 1;
    if (scrollCount.current !== null) scrollCount.current.textContent = String(scrolls.current);
  };
  const bumpMeasure = (_snapshot: LayoutSnapshot): void => {
    measures.current += 1;
    if (measureCount.current !== null) measureCount.current.textContent = String(measures.current);
  };
  const scrollAll = (): void => {
    rootRef.current
      ?.querySelectorAll<HTMLElement>("[data-slot='ls-scroll']")
      .forEach((el) => {
        el.scrollTop += 260;
        el.scrollLeft += 260;
      });
  };

  return (
    <div data-example="compat-layout-scroll" ref={rootRef}>
      <div className="row" data-slot="ls-controls" style={{ gap: 8, marginBottom: 14, alignItems: "center" }}>
        <button type="button" onClick={() => setExpanded((v) => !v)}>
          {expanded ? "Collapse" : "Expand"}
        </button>
        <button type="button" onClick={scrollAll}>
          Scroll every panel
        </button>
        <span className="muted" style={{ fontSize: 12 }}>
          scroll events <span ref={scrollCount}>0</span> · layout measures <span ref={measureCount}>0</span>
        </span>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 14 }}>
        <Group spread={spread} box={252} onScroll={bumpScroll} onMeasure={bumpMeasure}>
          <Group spread={spread} box={104} onScroll={bumpScroll} />
        </Group>
        <Group spread={spread} box={252} onScroll={bumpScroll} />
        <Group spread={spread} box={252} onScroll={bumpScroll} />
      </div>
      <p className="muted">
        <code>layoutScroll</code> marks a scroll container; every <code>layout</code> descendant then measures
        in <em>content space</em> — the scroller's offsets are added back into the snapshot, so scrolling alone
        never reads as a layout change. Scroll the panels and watch the counters: scrolls climb, the
        instrumented tile's measures do not. Expand and the commit measures every box, offsets included, and
        the tiles FLIP — including inside the nested scroller, whose children answer to the nearer ancestor.
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "compat-layout-scroll",
  group: "compat",
  title: "Layout inside scroll containers",
  blurb:
    "The layout-stress-scroll shape at gallery scale: layoutScroll panels whose layout children measure in content space, with scroll events and layout measures counted side by side (layout-stress-scroll).",
  tryThis: [
    "Scroll inside any panel — the scroll counter climbs while the measure counter stays put: a pure scroll is not a layout change",
    "Press Scroll every panel, then Expand: the tiles flip from boxes measured with the scroll offsets added back",
    "Expand the first panel: the nested scroller's tiles flip too, measured against their own nearest layoutScroll ancestor",
  ],
  uses: [
    "layoutScroll",
    "layout (canvas + tiles, two nesting depths)",
    "onScroll passthrough",
    "onLayoutMeasure → LayoutSnapshot",
    "nested LayoutScrollContext (nearest ancestor wins)",
  ],
  Component: Demo,
};
