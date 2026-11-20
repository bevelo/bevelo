import { useEffect, useRef, useState, type JSX, type PointerEvent as ReactPointerEvent } from "react";
import { rippleDelay, rippleOffset } from "./helpers";
import type { Experiment } from "../types";

// The motion half: gestures and scroll that move pixels, never layout. The drag
// ripple displaces bystanders into the gap with a distance-decaying nudge; the
// scroll cards read scroll position directly and reverse with it; card delete
// offers four ways for a card to leave.

const RIPPLE_ITEMS = ["Alpha", "Bravo", "Charlie", "Delta", "Echo", "Foxtrot", "Golf", "Hotel"];
const RIPPLE_AMPLITUDE = 8;
const RIPPLE_SETTLE_MS = 260;

/* ------------------------------------------------------------------ */
/* Drag ripple — reorder with an insertion line and a dying wave.      */
/* ------------------------------------------------------------------ */

function DragRipple(): JSX.Element {
  const [order, setOrder] = useState<readonly string[]>(RIPPLE_ITEMS);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const rowRefs = useRef(new Map<string, HTMLElement>());
  const slotPx = useRef(44);
  const drag = useRef<{ id: string; dy: number; active: boolean } | null>(null);

  const indexAt = (clientY: number): number | null => {
    // Measure the slot wrappers, not the rows: rows are transformed while a
    // drag is live, so their painted rects no longer mark the slots.
    const slots = [...(listRef.current?.querySelectorAll<HTMLElement>("[data-slot='fx-ripple-slot']") ?? [])];
    for (let i = 0; i < slots.length; i++) {
      const rect = slots[i]!.getBoundingClientRect();
      if (clientY < rect.top + rect.height / 2) return i;
    }
    return slots.length === 0 ? null : slots.length - 1;
  };

  const onPointerDown = (id: string) => (event: ReactPointerEvent<HTMLElement>): void => {
    if (event.button !== 0) return;
    const el = rowRefs.current.get(id);
    if (el !== undefined) slotPx.current = el.offsetHeight + 4;
    drag.current = { id, dy: 0, active: false };

    const move = (e: PointerEvent): void => {
      const d = drag.current;
      if (d === null || d.id !== id) return;
      d.dy = e.clientY - event.clientY;
      if (!d.active && Math.abs(d.dy) > 4) {
        d.active = true;
        setDragIndex(order.indexOf(id));
      }
      if (d.active) {
        setOverIndex(indexAt(e.clientY));
        const node = rowRefs.current.get(id);
        if (node !== undefined) node.style.transform = `translateY(${d.dy}px) scale(0.92)`;
      }
    };
    const finish = (commit: boolean, clientY: number): void => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      window.removeEventListener("keydown", key, true);
      const d = drag.current;
      drag.current = null;
      const node = rowRefs.current.get(id);
      if (node !== undefined) node.style.transform = "";
      if (d !== null && d.active && commit) {
        const target = indexAt(clientY);
        if (target !== null) {
          setOrder((current) => {
            const next = current.filter((v) => v !== id);
            next.splice(Math.min(target, next.length), 0, id);
            return next;
          });
        }
      }
      setDragIndex(null);
      setOverIndex(null);
    };
    const up = (e: PointerEvent): void => finish(true, e.clientY);
    const key = (e: KeyboardEvent): void => {
      if (e.key === "Escape") finish(false, 0);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    window.addEventListener("keydown", key, true);
  };

  return (
    <div data-example="fx-ripple" data-slot="fx-col">
      <p data-slot="fx-hint">Drag a row: the gap opens where it will land and the wave dies at 0.7ⁿ. Escape cancels.</p>
      <div ref={listRef} data-slot="fx-ripple-list">
        {order.map((id, index) => {
          // Rows strictly between the drag origin and the gap compact toward the
          // origin by one slot; the ripple nudge decays with distance from the
          // dragged row. The dragged row itself is positioned by the pointer.
          let shift = 0;
          let stagger = 0;
          if (dragIndex !== null && overIndex !== null && index !== dragIndex) {
            // overIndex is the insert-before slot: dragging down, the rows that
            // compact upward are strictly between origin and gap (the row AT the
            // gap stays put); dragging up, they are the gap through origin-1.
            const inPath = overIndex > dragIndex ? index > dragIndex && index < overIndex : index >= overIndex && index < dragIndex;
            if (inPath) {
              const slot = overIndex > dragIndex ? -slotPx.current : slotPx.current;
              const n = Math.abs(index - dragIndex);
              shift = slot + Math.sign(slot) * rippleOffset(n, RIPPLE_AMPLITUDE);
              stagger = rippleDelay(n);
            }
          }
          return (
            <div key={id} data-slot="fx-ripple-slot">
              {overIndex === index && dragIndex !== null && dragIndex !== overIndex && (
                <div data-slot="fx-insert-line" />
              )}
              <div
                ref={(el) => {
                  if (el !== null) rowRefs.current.set(id, el);
                }}
                data-slot="fx-ripple-row"
                data-dragging={dragIndex === index ? "" : undefined}
                onPointerDown={onPointerDown(id)}
                style={
                  dragIndex !== null && shift !== 0
                    ? {
                        transform: `translateY(${shift}px)`,
                        transitionDelay: `${stagger}ms`,
                        transitionDuration: `${RIPPLE_SETTLE_MS}ms`,
                      }
                    : undefined
                }
              >
                <span data-slot="fx-grip" aria-hidden="true">⠿</span>
                {id}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export const dragRipple: Experiment = {
  id: "fx-ripple",
  group: "effects",
  title: "Drag ripple",
  blurb: "Pointer reorder with an insertion line and a distance-decaying ripple — the dragged row shrinks to 92%, bystanders shift a slot plus A·0.7ⁿ on a 24ms stagger.",
  tryThis: ["Drag slowly through the list: each row shifts aside by less than the one before it.", "Press Escape mid-drag or release outside: the drag cancels cleanly.", "Reduced motion keeps only the insertion line."],
  uses: ["pointer events", "rippleOffset/rippleDelay", "CSS transforms", "prefers-reduced-motion"],
  Component: DragRipple,
};

/* ------------------------------------------------------------------ */
/* Scroll cards — scroll position drives the cards, never the reverse. */
/* ------------------------------------------------------------------ */

const SCROLL_CARDS = [
  { kind: "stack", title: "Stack", body: "Each card settles under the last as you scroll." },
  { kind: "deck", title: "Deck", body: "Cards fan like a hand of cards, progress-driven." },
  { kind: "cover", title: "Cover", body: "The next card slides over the current one." },
  { kind: "picture", title: "Picture", body: "A tall image parallaxes inside its frame." },
] as const;

function ScrollCards(): JSX.Element {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const track = trackRef.current;
    if (track === null) return;
    let raf = 0;
    const update = (): void => {
      const rect = track.getBoundingClientRect();
      const viewport = window.innerHeight;
      const total = rect.height - viewport * 0.4;
      const p = Math.min(1, Math.max(0, (viewport * 0.85 - rect.top) / Math.max(1, total)));
      setProgress(p);
      raf = 0;
    };
    const onScroll = (): void => {
      if (raf === 0) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf !== 0) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div data-example="fx-scroll-cards" data-slot="fx-col">
      <p data-slot="fx-hint">Scroll: the cards follow the scrollbar both ways — nothing is hijacked, snapped or intercepted.</p>
      <div ref={trackRef} data-slot="fx-scroll-track" style={{ height: "560px" }}>
        <div data-slot="fx-scroll-pin" style={{ position: "sticky", top: "14vh" }}>
          {SCROLL_CARDS.map((card, index) => {
            const local = Math.min(1, Math.max(0, progress * SCROLL_CARDS.length - index));
            const enter = Math.min(1, Math.max(0, local * 1.6));
            const style: Record<string, string> = {};
            if (card.kind === "stack") {
              style.transform = `translateY(${(1 - enter) * 46}px) scale(${0.94 + enter * 0.06})`;
              style.opacity = String(0.35 + enter * 0.65);
              style.zIndex = String(10 - index);
            } else if (card.kind === "deck") {
              const fan = (index - 1.5) * 5 * (0.4 + enter * 0.6);
              style.transform = `rotate(${fan}deg) translateY(${(1 - enter) * 30}px)`;
              style.zIndex = String(10 - index);
            } else if (card.kind === "cover") {
              style.transform = `translateY(${(1 - enter) * 110}%)`;
              style.zIndex = String(index === 0 ? 11 : 10 - index);
            } else {
              style.transform = `scale(${0.92 + enter * 0.08})`;
            }
            return (
              <div key={card.kind} data-slot="fx-scroll-card" data-kind={card.kind} style={style}>
                <strong>{card.title}</strong>
                <span>{card.body}</span>
                {card.kind === "picture" && <div data-slot="fx-scroll-img" />}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export const scrollCards: Experiment = {
  id: "fx-scroll-cards",
  group: "effects",
  title: "Scroll cards",
  blurb: "Four scroll-driven presets — stack, deck, cover, picture — computed straight from scroll position and reversed when you scroll back.",
  tryThis: ["Scroll down slowly, then back up: every card follows the scrollbar in both directions.", "Reduced motion falls back to the plain stacked layout."],
  uses: ["scroll progress math", "CSS transforms", "position: sticky", "prefers-reduced-motion"],
  Component: ScrollCards,
};

/* ------------------------------------------------------------------ */
/* Card delete — four ways for a card to leave.                        */
/* ------------------------------------------------------------------ */

const DELETE_MODES = ["collapse", "scale", "burn", "fly"] as const;
type DeleteMode = (typeof DELETE_MODES)[number];

function CardDelete(): JSX.Element {
  const [mode, setMode] = useState<DeleteMode>("collapse");
  const [cards, setCards] = useState<readonly string[]>(["One", "Two", "Three", "Four", "Five", "Six"]);
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(new Set());
  const heights = useRef(new Map<string, number>());

  const remove = (id: string): void => {
    setLeaving((s) => new Set(s).add(id));
    window.setTimeout(() => {
      setCards((c) => c.filter((v) => v !== id));
      setLeaving((s) => {
        const next = new Set(s);
        next.delete(id);
        return next;
      });
    }, 480);
  };

  return (
    <div data-example="fx-card-delete" data-slot="fx-col">
      <div data-slot="fx-row" role="group" aria-label="Delete effect">
        {DELETE_MODES.map((m) => (
          <button key={m} type="button" data-slot="fx-swatch" data-active={mode === m ? "" : undefined} onClick={() => setMode(m)}>
            {m}
          </button>
        ))}
        <button type="button" data-slot="fx-swatch" onClick={() => setCards(["One", "Two", "Three", "Four", "Five", "Six"])}>
          reset
        </button>
      </div>
      <div data-slot="fx-delete-grid" data-mode={mode}>
        {cards.map((id) => (
          <div
            key={id}
            data-slot="fx-delete-card"
            data-leaving={leaving.has(id) ? "" : undefined}
            ref={(el) => {
              if (el !== null) heights.current.set(id, el.offsetHeight);
            }}
            style={
              leaving.has(id) && mode === "collapse"
                ? { height: heights.current.get(id), overflow: "hidden" }
                : undefined
            }
          >
            <span>{id}</span>
            <button type="button" data-slot="fx-delete-btn" aria-label={`Delete card ${id}`} onClick={() => remove(id)}>
              ×
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export const cardDelete: Experiment = {
  id: "fx-card-delete",
  group: "effects",
  title: "Card delete",
  blurb: "Four disappearance effects — collapse, scale-fade, burn and fly — chosen per surface, each ~480ms and transform/opacity-led.",
  tryThis: ["Switch modes and delete a card: collapse squeezes height, burn eats it from the corner, fly throws it off.", "Reduced motion removes every effect except a plain fade."],
  uses: ["CSS keyframes per mode", "clip-path", "measured collapse height", "prefers-reduced-motion"],
  Component: CardDelete,
};
