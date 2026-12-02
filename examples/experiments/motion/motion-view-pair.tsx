import { useEffect, useRef, useState, type JSX } from "react";
import { flushSync } from "react-dom";
import { animateView } from "@bevelo/motion";
import type { Experiment } from "../types";

// Motion's view-pair demos, on the platform's own mechanism: animateView wraps
// document.startViewTransition, and .add() gives two different elements the
// same view-transition-name so the browser morphs the first into the second.
// This is the native counterpart of motion-layout-morph's scene "shared" mode —
// same visual contract, different engine: the browser captures the snapshots,
// we only pair and retime.
//
// Both elements stay mounted for the whole demo (the card hides with
// visibility, the panel with display:none) because .add() needs a real element
// on each side before the update renders — the same constraint Motion's own
// view-pair pages work around the same way.

interface Project {
  readonly id: string;
  readonly name: string;
  readonly glyph: string;
  readonly hue: string;
  readonly detail: string;
}

const PROJECTS: readonly Project[] = [
  { id: "nova", name: "Nova", glyph: "N", hue: "#7c6cf0", detail: "A launch window scheduler. The morph carries the glyph's colour into the detail header." },
  { id: "atlas", name: "Atlas", glyph: "A", hue: "#3fa7d6", detail: "Offline maps with tile prefetch. Paired elements keep their corner shape through the transition." },
  { id: "ember", name: "Ember", glyph: "E", hue: "#e0704f", detail: "A campfire timer with ember particles. The browser composites this one — no main-thread frames." },
  { id: "quill", name: "Quill", glyph: "Q", hue: "#58b368", detail: "Markdown notes with live preview. The name transfer is what makes it feel like one element." },
  { id: "drift", name: "Drift", glyph: "D", hue: "#d6a13f", detail: "Ambient soundscapes. Six cards, six pairings — each .add() gets its own transition name." },
  { id: "lumen", name: "Lumen", glyph: "L", hue: "#b45fd0", detail: "A flicker-free desk lamp controller. Reduced motion skips the whole thing natively." },
];

const DURATION_MS = 550;
const EASING = "cubic-bezier(0.32, 0.72, 0, 1)";
/**
 * One shared name for every pair: sequential morphs never overlap (the
 * platform skips a running transition when a new one starts, and animateView
 * releases the name when it settles), and a fixed name is what lets the
 * variant CSS below target `::view-transition-*(ui-morph)` at all.
 */
const PAIR_NAME = "ui-morph";

type Variant = "morph" | "slide" | "fade" | "crop";

const VARIANTS: ReadonlyArray<{ id: Variant; label: string }> = [
  { id: "morph", label: "morph" },
  { id: "slide", label: "slide" },
  { id: "fade", label: "fade" },
  { id: "crop", label: "crop" },
];

function projectById(id: string | null): Project | undefined {
  return id === null ? undefined : PROJECTS.find((project) => project.id === id);
}

function Demo(): JSX.Element {
  const [open, setOpen] = useState<string | null>(null);
  const [variant, setVariant] = useState<Variant>("morph");
  const [note, setNote] = useState("the browser owns the snapshots; we only pair and retime");
  const cardRefs = useRef(new Map<string, HTMLButtonElement>());
  const panelRef = useRef<HTMLElement | null>(null);

  // The variant CSS selects ::view-transition-* pseudos off the root element,
  // so the picker writes documentElement[data-vt] rather than a wrapper attr.
  useEffect(() => {
    document.documentElement.dataset.vt = variant;
    return () => {
      delete document.documentElement.dataset.vt;
    };
  }, [variant]);

  const cardRefFor = (id: string) => (element: HTMLButtonElement | null): void => {
    if (element === null) cardRefs.current.delete(id);
    else cardRefs.current.set(id, element);
  };

  /**
   * One morph in either direction. `flushSync` makes React commit the class
   * change inside the transition's update callback — the same reason
   * motion-layout-morph needs it: a deferred commit would land outside the
   * new-state capture.
   */
  const morph = (next: string | null): void => {
    // old element -> new element, exactly Motion's .add(old, new) order:
    // opening pairs the tapped card into the panel; closing pairs the panel
    // back into the card it came from.
    const oldElement = next === null ? panelRef.current : (cardRefs.current.get(next) ?? null);
    const newElement = next === null ? (open === null ? null : (cardRefs.current.get(open) ?? null)) : panelRef.current;

    const view = animateView(
      () => {
        flushSync(() => setOpen(next));
      },
      { duration: DURATION_MS, easing: EASING },
    );
    if (oldElement !== null && newElement !== null) {
      view.add(oldElement, newElement, PAIR_NAME);
      setNote("paired — one view-transition-name on both elements");
    } else {
      setNote("no pair resolved — the platform still crossfades the rest");
    }
    // finished rejects when the browser skips or aborts the transition (a
    // second morph started mid-flight does exactly that) — that is a normal
    // outcome, not an error to surface.
    void view.finished.then(
      () => setNote("landed"),
      () => setNote("superseded — a newer transition took over"),
    );
  };

  const current = projectById(open);

  return (
    <div data-example="motion-view-pair">
      <div data-slot="m-controls">
        <div data-slot="m-segmented" role="group" aria-label="Transition variant">
          {VARIANTS.map((entry) => (
            <button
              key={entry.id}
              type="button"
              data-slot="m-segment"
              aria-pressed={variant === entry.id}
              onClick={() => setVariant(entry.id)}
            >
              {entry.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          data-slot="m-action"
          onClick={() => morph(null)}
          disabled={open === null}
        >
          Close
        </button>
        <output data-slot="m-status" aria-live="polite">
          {open === null ? "closed" : "open: " + open}
        </output>
      </div>
      <ul data-slot="v-grid">
        {PROJECTS.map((project) => (
          <li key={project.id} data-slot="v-cell">
            <button
              ref={cardRefFor(project.id)}
              type="button"
              data-slot="v-card"
              data-open={open === project.id || undefined}
              onClick={() => morph(project.id)}
              aria-label={"Open " + project.name}
            >
              <span data-slot="v-glyph" style={{ background: project.hue }} aria-hidden="true">
                {project.glyph}
              </span>
              <span data-slot="v-name">{project.name}</span>
            </button>
          </li>
        ))}
      </ul>
      <section
        ref={panelRef}
        data-slot="v-panel"
        hidden={current === undefined}
        aria-label={current?.name ?? "detail"}
      >
        {current === undefined ? null : (
          <>
            <span data-slot="v-panel-glyph" style={{ background: current.hue }} aria-hidden="true">
              {current.glyph}
            </span>
            <div data-slot="v-panel-text">
              <h3 data-slot="v-panel-title">{current.name}</h3>
              <p data-slot="v-panel-body">{current.detail}</p>
            </div>
            <button type="button" data-slot="v-close" onClick={() => morph(null)}>
              Close
            </button>
          </>
        )}
      </section>
      <p data-slot="m-note">{note}</p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "motion-view-pair",
  group: "motion",
  title: "Shared element, native view transition",
  blurb: "animateView wraps the platform's startViewTransition: two different elements get one view-transition-name and the browser morphs the card into the panel — Motion's view-pair demos on the real API.",
  tryThis: [
    "Click a card and watch it grow into the panel",
    "Switch the variant picker — slide, fade and crop are pure CSS on the same pair",
    "Close it — the panel shrinks back into the same card",
    "Open a second card mid-flight; the browser retargets the transition",
  ],
  uses: ["animateView", "document.startViewTransition", ".add(old, new, name)", "::view-transition-old/new"],
  Component: Demo,
};
