// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import { ScrollArea, ScrollAreaScrollbar, ScrollAreaThumb, ScrollAreaViewport } from "@bevelo/react/scroll-area";
import * as React from "react";
import { createRoot } from "react-dom/client";
import "../scroll-area/styles.css";

const notes = Array.from({ length: 40 }, (_, index) => `Note ${String(index + 1)}`);
const renders = ((window as unknown as { renders: { root: number } }).renders = { root: 0 });

// The root rendered as a section, whose content is a function of its state.
// It counts its renders, which only an edge flipping should cause.
function Fixture() {
  return (
    <div className="fixture">
      <button>Before</button>
      <ScrollArea render={<section />} className="scroll-area">
        {(state) => {
          renders.root++;
          return (
            <>
              <p className="render-status">{state.atEnd ? "At end" : "Reading"}</p>
              <ScrollAreaViewport
                render={<article />}
                className="scroll-area-viewport"
                role="region"
                aria-label="Notes"
              >
                {notes.map((note) => (
                  <p key={note} className="scroll-area-item">
                    {note}
                  </p>
                ))}
              </ScrollAreaViewport>
              <ScrollAreaScrollbar className="scroll-area-scrollbar">
                <ScrollAreaThumb className="scroll-area-thumb" />
              </ScrollAreaScrollbar>
            </>
          );
        }}
      </ScrollArea>
      <button>After</button>
      <output role="status" aria-label="Last action" />
    </div>
  );
}

export function mount(root: HTMLElement): void {
  createRoot(root).render(
    <React.StrictMode>
      <Fixture />
    </React.StrictMode>,
  );
}
