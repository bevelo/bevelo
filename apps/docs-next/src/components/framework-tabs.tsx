"use client";

import { FrameworkExample } from "@/components/framework-example";
import type { FrameworkId } from "@/lib/framework-meta";
import { useId, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";

/**
 * A component's example in each framework: one tab per framework, and inside the
 * tab either the live example or the adapter file, behind a toggle.
 *
 * The tab that has a compiled example (generated map) mounts a real Vue, Solid or
 * Svelte component next to the React one; the tab that has none keeps the source
 * panel and says the example does not exist yet, instead of showing React's code
 * under another framework's name. The toggle is the earlier source panel: the
 * tab's own file, no longer the only thing a tab can show.
 *
 * The frame is the reference docs' example frame: a square hairline box, a tab
 * bar across its top with the language on the right, the preview centred under
 * it, and the caption outside the box. The source opens under the preview as a
 * full-width code panel.
 */

/** One framework's tab. */
export interface FrameworkPanelData {
  /** The framework, or "react" for the React tab. */
  id: FrameworkId;
  label: string;
  language: string;
  /** The example's source, as the adapter file has it; empty when there is none. */
  code: string;
  /** Whether this framework has an example for this component at all. */
  available: boolean;
  /** Where the tab lives in the repository, said under the stage. */
  path: string;
}

export interface FrameworkTabsData {
  /** The component the tabs belong to; the live lookup keys on it. */
  component: string;
  /** The example's variant, e.g. "basic" for button-basic. */
  variant: string;
  /** The component's title, for the tab list's accessible name. */
  title: string;
  /** The React example, already rendered: the tab next to the framework ones. */
  react: ReactNode;
  /** The example's sentence, from the registry. */
  caption: string;
  /** Every framework tab, in kit order. */
  panels: FrameworkPanelData[];
  /** The example's id, put on the figure so a test can find the section it belongs to. */
  exampleId?: string;
  /** The framework a page starts on; React when absent or unknown. */
  initial?: string | undefined;
}

function sentenceList(labels: string[]): string {
  return labels.length <= 1 ? (labels[0] ?? "") : labels.slice(0, -1).join(", ") + " or " + labels[labels.length - 1];
}

// The docs page sits inside the kit's own global stylesheet, which styles every
// button and every [role="tab"]; these utilities are marked important so the
// reference's square, mono, compact tab wins over that base layer.
const tabClass =
  "h-auto! justify-start! rounded-none! shadow-none! border! px-2.5! py-1! font-mono! text-[11px]! font-medium! tracking-[0.04em]! uppercase! outline-none transition-colors focus-visible:ring-2 focus-visible:ring-fd-ring/40";
const tabSelected = "border-fd-border! bg-fd-background! text-fd-foreground!";
const tabIdle =
  "border-transparent! bg-transparent! text-fd-muted-foreground! hover:text-fd-foreground! focus-visible:text-fd-foreground!";

export function FrameworkTabs({
  component,
  variant,
  title,
  react,
  caption,
  panels,
  exampleId,
  initial,
}: FrameworkTabsData) {
  const base = useId();
  const list = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(initial ?? panels[0]?.id ?? "");
  const [sourceOpen, setSourceOpen] = useState(false);
  if (panels.length === 0) {
    return null;
  }
  const current = panels.find((panel) => panel.id === active) ?? panels[0];
  if (current === undefined) {
    return null;
  }

  function select(id: FrameworkId, focus: boolean): void {
    setActive(id);
    if (focus) {
      const buttons = list.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
      panels.forEach((panel, index) => {
        if (panel.id === id) {
          buttons?.[index]?.focus();
        }
      });
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    const position = panels.findIndex((panel) => panel.id === active);
    const index = position < 0 ? 0 : position;
    let next = -1;
    if (event.key === "ArrowRight") {
      next = (index + 1) % panels.length;
    } else if (event.key === "ArrowLeft") {
      next = (index - 1 + panels.length) % panels.length;
    } else if (event.key === "Home") {
      next = 0;
    } else if (event.key === "End") {
      next = panels.length - 1;
    }
    if (next < 0) {
      return;
    }
    event.preventDefault();
    const target = panels[next];
    if (target !== undefined) {
      select(target.id, true);
    }
  }

  // The tabs are per variant now (components/example.tsx renders them on every
  // one), so an unavailable tab is about this variant, not the whole component:
  // the basic variant of a component may well be ported while this one is not.
  const missing = panels.filter((panel) => panel.id !== "react" && !panel.available).map((panel) => panel.label);
  const note =
    missing.length === 0
      ? undefined
      : "No " + sentenceList(missing) + " example for this variant yet.";

  return (
    <figure
      className="docs-framework not-prose min-w-0 max-w-full"
      style={{ border: "0", borderRadius: 0, overflow: "visible", background: "transparent", margin: "1.5rem 0" }}
      data-component={component}
      data-variant={variant}
      data-example={exampleId}
    >
      <div className="overflow-hidden border border-fd-border bg-fd-background">
        <div className="flex flex-wrap items-center gap-2 border-b border-fd-border bg-fd-background px-2 py-1.5">
          <div
            ref={list}
            role="tablist"
            aria-label={title + " example by framework"}
            className="flex flex-wrap items-center gap-1"
            onKeyDown={onKeyDown}
          >
            {panels.map((panel) => (
              <button
                key={panel.id}
                type="button"
                role="tab"
                id={base + "-" + panel.id + "-tab"}
                aria-selected={panel.id === current.id}
                aria-controls={base + "-" + panel.id + "-panel"}
                tabIndex={panel.id === current.id ? 0 : -1}
                className={tabClass + " " + (panel.id === current.id ? tabSelected : tabIdle)}
                data-framework-tab={panel.id}
                onClick={() => select(panel.id, false)}
              >
                {panel.label}
              </button>
            ))}
          </div>
          <span className="ms-auto font-mono text-[11px] tracking-[0.04em] text-fd-muted-foreground uppercase">
            {current.language}
          </span>
          {/* React's source is generated for the variants an adapter ports; a
              variant with no port has only its live example here, so a toggle
              with nothing behind it would be a dead control. */}
          {current.code === "" ? null : (
            <button
              type="button"
              className={
                "docs-framework-toggle " +
                tabClass +
                " " +
                (sourceOpen ? tabSelected : tabIdle) +
                " ms-1"
              }
              aria-expanded={sourceOpen}
              aria-controls={base + "-" + current.id + "-source"}
              onClick={() => setSourceOpen((open) => !open)}
            >
              {sourceOpen ? "Hide source" : "Show source"}
            </button>
          )}
        </div>
        <div
          role="tabpanel"
          id={base + "-" + current.id + "-panel"}
          aria-labelledby={base + "-" + current.id + "-tab"}
          tabIndex={0}
          className="flex min-h-56 flex-wrap items-center justify-center gap-3 overflow-x-auto px-6 py-12 text-fd-foreground outline-none focus-visible:ring-2 focus-visible:ring-fd-ring/30 sm:px-10"
          data-framework-panel={current.id}
        >
          {/* The reference's example shape: the preview holds one content column,
              and the example is mounted inside it. The examples' own layer is
              written against [data-example-content] (it is the column the
              reference's frame gets from its layout classes), so an example is
              given the same box here; the stage scrolls sideways when it is
              wider than the frame rather than the frame clipping it. */}
          <div className="docs-example-content" data-example-content>
            {current.id === "react" ? (
              react
            ) : current.available ? (
              <FrameworkExample component={component} framework={current.id} variant={variant} />
            ) : (
              <p className="docs-example-error m-0 text-sm text-fd-muted-foreground" role="note">
                There is no {current.label} example for this variant yet, so this tab only has the note.
              </p>
            )}
          </div>
        </div>
        {sourceOpen && current.code !== "" ? (
          <pre
            id={base + "-" + current.id + "-source"}
            className="m-0 overflow-x-auto border-t border-fd-border bg-fd-muted/30 p-4 font-mono text-xs leading-5 text-fd-foreground/85 outline-none focus-visible:ring-2 focus-visible:ring-fd-ring/30"
            tabIndex={0}
          >
            <code>{current.code}</code>
          </pre>
        ) : null}
      </div>
      <figcaption
        className="mt-3 px-1 text-sm leading-relaxed text-pretty text-fd-muted-foreground"
        style={{ border: 0, background: "transparent", padding: "0 0.25rem", marginTop: "0.75rem" }}
      >
        {current.id === "react"
          ? caption
          : current.available
            ? "The same example, written for " + current.label + ": " + current.path
            : note}
      </figcaption>
    </figure>
  );
}
