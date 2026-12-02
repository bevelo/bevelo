import { StrictMode, useCallback, useEffect, useMemo, useRef, useState, type JSX } from "react";
import { createRoot } from "react-dom/client";
import { EXPERIMENTS, EXPERIMENT_GROUPS, experimentById, type Experiment } from "@bevelo/examples/experiments";

function Arrow({ direction }: { readonly direction: "left" | "right" }) {
  return <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d={direction === "left" ? "M10 3 5 8l5 5M5 8h8" : "m6 3 5 5-5 5m5-5H3"} stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

interface SidebarProps {
  readonly selected: string;
  readonly entries: readonly Experiment[];
  readonly query: string;
  readonly open: boolean;
  readonly searchRef: { readonly current: HTMLInputElement | null };
  readonly onSelect: (id: string) => void;
  readonly onQuery: (query: string) => void;
  readonly onClose: () => void;
}

function Sidebar(props: SidebarProps): JSX.Element {
  const { selected, entries, query, open, searchRef, onSelect, onQuery, onClose } = props;
  let position = 0;
  return (
    <aside className={"experiments-sidebar" + (open ? " is-open" : "")}>
      <div className="experiments-brand">
        <a href="/?experiments" aria-label="Experiments home"><span className="motion-mark" aria-hidden="true"><i /><i /><i /></span><span>Bevelo<span className="brand-light"> / experiments</span></span></a>
        <button type="button" className="experiments-close" aria-label="Close the list" onClick={onClose}>×</button>
      </div>
      <div className="experiments-search">
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="7" cy="7" r="4.5" stroke="currentColor" strokeWidth="1.4" /><path d="m10.5 10.5 3 3" stroke="currentColor" strokeWidth="1.4" /></svg>
        <input ref={searchRef} type="search" aria-label="Search experiments" placeholder="Search experiments…" value={query} onChange={(event) => onQuery(event.target.value)} />
        <kbd>/</kbd>
      </div>
      <nav className="experiments-nav" aria-label="Experiments">
        <div className="experiments-list-heading"><span>Engine experiments</span><span>{entries.length}</span></div>
        <ul>
          {entries.map((entry) => {
            position += 1;
            return (
              <li key={entry.id}>
                <button type="button" data-experiment={entry.id} aria-current={entry.id === selected ? "page" : undefined} onClick={() => onSelect(entry.id)}>
                  <span className="experiments-item-number">{String(position).padStart(2, "0")}</span>
                  <span>{entry.title}</span>
                </button>
              </li>
            );
          })}
        </ul>
        {entries.length === 0 ? <p className="experiments-empty">No experiment matches. <button type="button" onClick={() => onQuery("")}>Clear the search</button></p> : null}
      </nav>
      <footer className="experiments-sidebar-footer"><span><kbd>J</kbd><kbd>K</kbd> next / previous</span><a href="/">Fixtures ↗</a></footer>
    </aside>
  );
}

function Page({ initial }: { initial: Experiment }): JSX.Element {
  const [selected, setSelected] = useState(initial.id);
  const [query, setQuery] = useState("");
  const [revision, setRevision] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const current = experimentById(selected) ?? initial;
  const { Component } = current;
  const entries = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return EXPERIMENTS.filter((entry) => (entry.title + " " + entry.uses.join(" ") + " " + (entry.category ?? "")).toLowerCase().includes(needle));
  }, [query]);

  const choose = useCallback((id: string): void => {
    setSelected(id);
    setRevision(0);
    setMenuOpen(false);
    const url = new URL(location.href);
    url.searchParams.set("experiment", id);
    history.replaceState(null, "", url);
  }, []);

  useEffect(() => {
    const [first] = entries;
    if (first !== undefined && !entries.some((entry) => entry.id === selected)) choose(first.id);
  }, [entries, selected, choose]);

  useEffect(() => {
    document.documentElement.dataset.experiment = current.id;
  }, [current.id]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const target = event.target;
      const editing = target instanceof HTMLElement && (target.matches("input, textarea, select") || target.isContentEditable);
      if (event.key === "/" && !editing) {
        event.preventDefault();
        searchRef.current?.focus();
        return;
      }
      if (event.key === "Escape") {
        setMenuOpen(false);
        if (target === searchRef.current) { setQuery(""); searchRef.current?.blur(); }
        return;
      }
      if (editing || event.metaKey || event.ctrlKey || event.altKey || (event.key !== "j" && event.key !== "k")) return;
      const index = entries.findIndex((entry) => entry.id === current.id);
      const next = event.key === "j" ? entries[index + 1] : entries[index - 1];
      if (next !== undefined) { event.preventDefault(); choose(next.id); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [entries, current.id, choose]);

  const index = entries.findIndex((entry) => entry.id === current.id);
  const previous = entries[index - 1];
  const next = entries[index + 1];

  return (
    <div className="experiments-shell">
      {menuOpen ? <button type="button" className="experiments-scrim" aria-label="Close the list" onClick={() => setMenuOpen(false)} /> : null}
      <Sidebar selected={current.id} entries={entries} query={query} open={menuOpen} searchRef={searchRef} onSelect={choose} onQuery={setQuery} onClose={() => setMenuOpen(false)} />
      <main className="experiments-main">
        <div className="experiments-topbar">
          <button type="button" className="experiments-menu" aria-label="Open the list" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}><span /><span /></button>
          <div className="experiments-breadcrumb"><span>{EXPERIMENT_GROUPS.find((group) => group.id === current.group)?.label}</span><span>/</span><span>{current.category ?? "Experiment"}</span></div>
        </div>
        <div className="experiments-content">
          <header className="experiments-header">
            <div className="experiments-heading-meta"><span className="experiments-eyebrow">EXPERIMENT</span><span className="experiments-index">{index < 0 ? "—" : String(index + 1).padStart(2, "0") + " / " + String(entries.length).padStart(2, "0")}</span></div>
            <h1 data-experiment-title={current.id}>{current.title}</h1>
            <p className="experiments-description">{current.blurb}</p>
          </header>
          <section className="experiments-stage" aria-label="Experiment preview">
            <div className="experiments-stage-toolbar"><span><i />Live experiment</span><div><button type="button" onClick={() => setRevision((value) => value + 1)}>↻ <span>Replay</span></button></div></div>
            <div className="experiments-canvas"><Component key={current.id + ":" + String(revision)} /></div>
          </section>
          <section className="experiments-notes">
            <div><span className="experiments-note-label">WHAT TO TRY</span><ul>{(current.tryThis ?? []).map((item) => <li key={item}>{item}</li>)}</ul></div>
            <div><span className="experiments-note-label">API SURFACE</span><p className="experiments-uses">{current.uses.map((name) => <code key={name}>{name}</code>)}</p></div>
          </section>
          <footer className="experiments-pagination">
            <button type="button" disabled={previous === undefined} onClick={() => previous !== undefined && choose(previous.id)}><Arrow direction="left" /><span><small>Previous · K</small>{previous?.title ?? "First experiment"}</span></button>
            <button type="button" disabled={next === undefined} onClick={() => next !== undefined && choose(next.id)}><span><small>Next · J</small>{next?.title ?? "Last experiment"}</span><Arrow direction="right" /></button>
          </footer>
        </div>
      </main>
    </div>
  );
}

export function renderExperiments(root: HTMLElement, id: string | null): void {
  const first = (id === null ? undefined : experimentById(id)) ?? EXPERIMENTS[0];
  if (first === undefined) {
    root.textContent = "No experiments are registered yet.";
    return;
  }
  document.documentElement.dataset.view = "experiments";
  createRoot(root).render(<StrictMode><Page initial={first} /></StrictMode>);
}
