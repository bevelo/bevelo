import { StrictMode, useState, type JSX } from "react";
import { createRoot } from "react-dom/client";
import { EXPERIMENTS, EXPERIMENT_GROUPS, experimentById, type Experiment } from "@ui-kit/examples/experiments";

// A gallery of the engine's own examples, inside the harness that already exists.
//
// The fixture pages next door answer "what does this component look like in four frameworks".
// This one answers a different question: "what does the engine look like in use" — a board, a
// handle, a morph, a spring lab. It lives in the playground because that is the one app that
// already depends on motion and dnd and can mount them without dragging the docs generator
// into it. Rejected alternative: a separate app, which would be a second build, a second dev
// server and a second place for the examples to go stale.

function Sidebar({ selected, onSelect }: { selected: string; onSelect: (id: string) => void }): JSX.Element {
  return (
    <nav className="experiments-nav" aria-label="Examples">
      <a className="experiments-home" href="/">
        ← Playground fixtures
      </a>
      {EXPERIMENT_GROUPS.map((group) => {
        const entries = EXPERIMENTS.filter((entry) => entry.group === group.id);
        if (entries.length === 0) return null;
        return (
          <section key={group.id}>
            <h2 title={group.blurb}>{group.label}</h2>
            <ul>
              {entries.map((entry) => (
                <li key={entry.id}>
                  <button
                    type="button"
                    data-experiment={entry.id}
                    aria-current={entry.id === selected ? "page" : undefined}
                    onClick={() => onSelect(entry.id)}
                  >
                    {entry.title}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </nav>
  );
}

function Page({ initial }: { initial: Experiment }): JSX.Element {
  const [selected, setSelected] = useState(initial.id);
  const current = experimentById(selected) ?? initial;
  const { Component } = current;

  const choose = (id: string): void => {
    setSelected(id);
    // replaceState, so a click does not push a history entry per example: the back button
    // should leave the gallery, not walk its sidebar.
    const url = new URL(location.href);
    url.searchParams.set("experiment", id);
    history.replaceState(null, "", url);
  };

  return (
    <div className="experiments-shell">
      <Sidebar selected={current.id} onSelect={choose} />
      <main className="experiments-main">
        <header>
          <h1 data-experiment-title={current.id}>{current.title}</h1>
          <p>{current.blurb}</p>
          {current.tryThis === undefined ? null : (
            <ul className="experiments-try">
              {current.tryThis.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          )}
          <p className="experiments-uses">
            {current.uses.map((name) => (
              <code key={name}>{name}</code>
            ))}
          </p>
        </header>
        <div className="experiments-stage">
          <Component key={current.id} />
        </div>
      </main>
    </div>
  );
}

/** Mount the gallery, selected by ?experiment=<id>. */
export function renderExperiments(root: HTMLElement, id: string | null): void {
  const first = experimentById(id);
  if (first === undefined) {
    root.textContent = "No experiments are registered yet.";
    return;
  }
  document.documentElement.dataset.view = "experiments";
  createRoot(root).render(
    <StrictMode>
      <Page initial={first} />
    </StrictMode>,
  );
}
