"use client";

import { useId, useRef, useState } from "react";
import type { KeyboardEvent } from "react";

/** One framework's source for a component's example. */
export interface FrameworkPanelData {
  id: string;
  label: string;
  language: string;
  code: string;
}

export interface FrameworkTabsData {
  /** The component's title, used for the tab list's accessible name. */
  title: string;
  panels: FrameworkPanelData[];
  /** Frameworks with no example file yet, by label. */
  missing?: string[];
  /** The framework a section starts on; React when absent or unknown. */
  initial?: string;
}

function sentenceList(labels: string[]): string {
  return labels.length <= 1 ? (labels[0] ?? "") : labels.slice(0, -1).join(", ") + " or " + labels[labels.length - 1];
}

/**
 * A component's example in each framework, one tab per framework. The panels are
 * the adapter files themselves: the server reads every file that exists and
 * passes its source in, so the tabs never claim a framework the repository has
 * no example for.
 */
export function FrameworkTabs({ title, panels, missing = [], initial }: FrameworkTabsData) {
  const base = useId();
  const list = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(initial ?? panels[0]?.id ?? "");
  if (panels.length === 0) {
    return null;
  }
  const current = panels.find((panel) => panel.id === active) ?? panels[0];
  if (current === undefined) {
    return null;
  }

  function select(id: string, focus: boolean): void {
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

  const note =
    missing.length === 0
      ? undefined
      : "No " + sentenceList(missing) + " example for this component yet, so the React one is shown.";

  return (
    <figure className="docs-framework" data-component={base}>
      <div className="docs-framework-bar">
        <div ref={list} role="tablist" aria-label={title + " example by framework"} className="docs-framework-tablist" onKeyDown={onKeyDown}>
          {panels.map((panel) => (
            <button
              key={panel.id}
              type="button"
              role="tab"
              id={base + "-" + panel.id + "-tab"}
              aria-selected={panel.id === current.id}
              aria-controls={base + "-" + panel.id + "-panel"}
              tabIndex={panel.id === current.id ? 0 : -1}
              className="docs-framework-tab"
              onClick={() => select(panel.id, false)}
            >
              {panel.label}
            </button>
          ))}
        </div>
        <span className="docs-framework-language">{current.language}</span>
      </div>
      <pre
        role="tabpanel"
        id={base + "-" + current.id + "-panel"}
        aria-labelledby={base + "-" + current.id + "-tab"}
        tabIndex={0}
        className="docs-framework-code"
      >
        <code>{current.code}</code>
      </pre>
      {note === undefined ? null : (
        <figcaption className="docs-framework-note">{note}</figcaption>
      )}
    </figure>
  );
}
