import { StrictMode, useCallback, useEffect, useMemo, useRef, useState, type JSX } from "react";
import { createRoot } from "react-dom/client";
import { EXPERIMENTS, EXPERIMENT_GROUPS, experimentById, type Experiment } from "@ui-kit/examples/experiments";
import { OFFICIAL_ENTRIES } from "@ui-kit/examples/experiments/official";
import { isOfficialMessage, renderOfficial as mountOfficial, type OfficialStatus } from "@ui-kit/examples/experiments/official-boundary";

const BEHAVIOR_CHECKED = new Set([
  "Animation-between-value-types-x",
  "Animation-between-value-types",
  "Animation-boxShadow",
  "Animation-stagger",
  "Animation-keyframes",
  "LazyMotion-sync",
  "transition-arc-playground",
  "Events-whileTap-variants",
  "SVG-path",
  "Drag-draggable",
  "useScroll",
  "Pinch-photo",
  "AnimatePresence-switch",
  "AnimatePresence-variants",
  "Layout-Projection-scale-position",
  "Layout-Projection-scale-size",
]);

const SOURCE_BASE = "https://github.com/motiondivision/motion/blob/main/dev/react/src/examples/";

function Arrow({ direction }: { readonly direction: "left" | "right" }) {
  return <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d={direction === "left" ? "M10 3 5 8l5 5M5 8h8" : "m6 3 5 5-5 5m5-5H3"} stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

interface SidebarProps {
  readonly selected: string;
  readonly entries: readonly Experiment[];
  readonly scope: "official" | "local";
  readonly query: string;
  readonly category: string;
  readonly categories: readonly string[];
  readonly open: boolean;
  readonly searchRef: { readonly current: HTMLInputElement | null };
  readonly onSelect: (id: string) => void;
  readonly onScope: (scope: "official" | "local") => void;
  readonly onQuery: (query: string) => void;
  readonly onCategory: (category: string) => void;
  readonly onClose: () => void;
}

function Sidebar(props: SidebarProps): JSX.Element {
  const { selected, entries, scope, query, category, categories, open, searchRef, onSelect, onScope, onQuery, onCategory, onClose } = props;
  let position = 0;
  return (
    <aside className={"experiments-sidebar" + (open ? " is-open" : "")}>
      <div className="experiments-brand">
        <a href="/?experiments" aria-label="Motion atlas home"><span className="motion-mark" aria-hidden="true"><i /><i /><i /></span><span>Motion<span className="brand-light"> / atlas</span></span></a>
        <button type="button" className="experiments-close" aria-label="关闭目录" onClick={onClose}>×</button>
      </div>
      <div className="experiments-search">
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="7" cy="7" r="4.5" stroke="currentColor" strokeWidth="1.4" /><path d="m10.5 10.5 3 3" stroke="currentColor" strokeWidth="1.4" /></svg>
        <input ref={searchRef} type="search" aria-label="搜索示例" placeholder="Search examples…" value={query} onChange={(event) => onQuery(event.target.value)} />
        <kbd>/</kbd>
      </div>
      <div className="experiments-source-switch" aria-label="示例来源">
        <button type="button" aria-pressed={scope === "official"} onClick={() => onScope("official")}>Official <span>153</span></button>
        <button type="button" aria-pressed={scope === "local"} onClick={() => onScope("local")}>Ours <span>{EXPERIMENTS.filter((entry) => entry.official !== true).length}</span></button>
      </div>
      <nav className="experiments-nav" aria-label="Examples">
        {scope === "official" ? (
          <label className="experiments-category">COLLECTION<select aria-label="筛选分类" value={category} onChange={(event) => onCategory(event.target.value)}><option value="All">All examples</option>{categories.map((name) => <option key={name} value={name}>{name}</option>)}</select></label>
        ) : null}
        <div className="experiments-list-heading"><span>{scope === "official" ? category === "All" ? "All examples" : category : "Engine experiments"}</span><span>{entries.length}</span></div>
        <ul>
          {entries.map((entry) => {
            position += 1;
            return (
              <li key={entry.id}>
                <button type="button" data-experiment={entry.id} aria-current={entry.id === selected ? "page" : undefined} onClick={() => onSelect(entry.id)}>
                  <span className="experiments-item-number">{String(position).padStart(2, "0")}</span>
                  <span>{entry.title}</span>
                  {entry.official === true ? <i className={"example-state" + (BEHAVIOR_CHECKED.has(entry.sourceFile?.replace(/\.tsx$/, "") ?? "") ? " is-checked" : "")} title={BEHAVIOR_CHECKED.has(entry.sourceFile?.replace(/\.tsx$/, "") ?? "") ? "关键行为已对照" : "待行为对照"} />
                    : null}
                </button>
              </li>
            );
          })}
        </ul>
        {entries.length === 0 ? <p className="experiments-empty">没有匹配的示例。<button type="button" onClick={() => { onQuery(""); onCategory("All"); }}>清除筛选</button></p> : null}
      </nav>
      <footer className="experiments-sidebar-footer"><span><kbd>J</kbd><kbd>K</kbd> 切换示例</span><a href="/">Fixtures ↗</a></footer>
    </aside>
  );
}

function Page({ initial }: { initial: Experiment }): JSX.Element {
  const [selected, setSelected] = useState(initial.id);
  const [scope, setScope] = useState<"official" | "local">(initial.official === true ? "official" : "local");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [revision, setRevision] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [runtime, setRuntime] = useState<OfficialStatus>("loading");
  const searchRef = useRef<HTMLInputElement>(null);
  const current = experimentById(selected) ?? initial;
  const { Component } = current;
  const categories = useMemo(() => [...new Set(OFFICIAL_ENTRIES.map((entry) => entry.category))].sort(), []);
  const entries = useMemo(() => EXPERIMENTS.filter((entry) => {
    if (scope === "official" ? entry.official !== true : entry.official === true) return false;
    if (scope === "official" && category !== "All" && entry.category !== category) return false;
    return (entry.title + " " + entry.uses.join(" ") + " " + (entry.category ?? "")).toLowerCase().includes(query.trim().toLowerCase());
  }), [scope, category, query]);
  const groups = useMemo(() => scope === "local" ? EXPERIMENT_GROUPS.map((group) => ({ ...group, entries: entries.filter((entry) => entry.group === group.id) })).filter((group) => group.entries.length > 0) : [], [scope, entries]);

  const choose = useCallback((id: string): void => {
    setSelected(id);
    setRevision(0);
    setRuntime("loading");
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
    const receive = (event: MessageEvent<unknown>): void => {
      if (event.origin === location.origin && isOfficialMessage(event.data) && event.data.id === current.id) setRuntime(event.data.status);
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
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

  const changeScope = (next: "official" | "local"): void => {
    setScope(next);
    setQuery("");
    setCategory("All");
    const first = EXPERIMENTS.find((entry) => next === "official" ? entry.official === true : entry.official !== true);
    if (first !== undefined) choose(first.id);
  };
  const index = entries.findIndex((entry) => entry.id === current.id);
  const previous = entries[index - 1];
  const next = entries[index + 1];
  const checked = current.official === true && BEHAVIOR_CHECKED.has(current.sourceFile?.replace(/\.tsx$/, "") ?? "");
  const sourceUrl = current.sourceFile === undefined ? undefined : SOURCE_BASE + current.sourceFile;

  return (
    <div className="experiments-shell">
      {menuOpen ? <button type="button" className="experiments-scrim" aria-label="关闭目录" onClick={() => setMenuOpen(false)} /> : null}
      <Sidebar selected={current.id} entries={entries} scope={scope} query={query} category={category} categories={categories} open={menuOpen} searchRef={searchRef} onSelect={choose} onScope={changeScope} onQuery={setQuery} onCategory={setCategory} onClose={() => setMenuOpen(false)} />
      <main className="experiments-main">
        <div className="experiments-topbar">
          <button type="button" className="experiments-menu" aria-label="打开示例目录" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}><span /><span /></button>
          <div className="experiments-breadcrumb"><span>{current.official === true ? "Motion official" : EXPERIMENT_GROUPS.find((group) => group.id === current.group)?.label}</span><span>/</span><span>{current.category ?? "Experiment"}</span></div>
          <a className="experiments-reference" href="https://motion.dev/docs" target="_blank" rel="noreferrer">Motion docs <span>↗</span></a>
        </div>
        <div className="experiments-content">
          <header className="experiments-header">
            <div className="experiments-heading-meta"><span className="experiments-eyebrow">{current.official === true ? "OFFICIAL EXAMPLE" : "UI-NEXT EXPERIMENT"}</span><span className="experiments-index">{index < 0 ? "—" : String(index + 1).padStart(2, "0") + " / " + String(entries.length).padStart(2, "0")}</span></div>
            <h1 data-experiment-title={current.id}>{current.title}</h1>
            <p className="experiments-description">{current.official === true ? "Motion 原始示例，在 ui-next 兼容层中运行。保留上游交互与样式，便于逐项比较。" : current.blurb}</p>
            <div className="experiments-details">
              {current.official === true ? <><span className={"status-badge " + (runtime === "error" || current.dependency !== undefined ? "status-error" : checked ? "status-checked" : "status-pending")}>{current.dependency !== undefined ? "缺少外部依赖" : runtime === "error" ? "兼容异常" : checked ? "关键行为已对照" : "待行为对照"}</span><span className="experiments-source-file">{current.sourceFile}</span></> : <span className="status-badge status-local">UI-NEXT</span>}
              {sourceUrl === undefined ? null : <a href={sourceUrl} target="_blank" rel="noreferrer" className="experiments-source-link">Source <span>↗</span></a>}
            </div>
          </header>
          <section className={"experiments-stage" + (current.official === true ? " is-official" : "")} aria-label="Example preview">
            <div className="experiments-stage-toolbar"><span><i />{current.official === true ? runtime === "loading" ? "Loading example" : runtime === "error" ? "Runtime error" : "Live preview" : "Live experiment"}</span><div><button type="button" onClick={() => { setRevision((value) => value + 1); setRuntime("loading"); }}>↻ <span>Replay</span></button>{current.official === true ? <a href={"/?official=" + encodeURIComponent(current.id)} target="_blank" rel="noreferrer" aria-label="在新窗口打开示例">↗</a> : null}</div></div>
            <div className="experiments-canvas"><Component key={current.id + ":" + String(revision)} /></div>
            {current.official === true ? <div className="experiments-stage-caption"><span>motion.dev / examples</span><span>{runtime === "mounted" && !checked ? "已挂载 ≠ 行为已对照" : checked ? "已验证核心动画路径" : "兼容层运行中"}</span></div> : null}
          </section>
          <section className="experiments-notes">
            <div><span className="experiments-note-label">WHAT TO TRY</span><ul>{(current.official === true ? ["与 Motion 官方同名示例比较动画曲线、连续中断和退出过程。"] : current.tryThis ?? []).map((item) => <li key={item}>{item}</li>)}</ul></div>
            <div><span className="experiments-note-label">API SURFACE</span><p className="experiments-uses">{current.uses.map((name) => <code key={name}>{name}</code>)}</p></div>
          </section>
          <footer className="experiments-pagination">
            <button type="button" disabled={previous === undefined} onClick={() => previous !== undefined && choose(previous.id)}><Arrow direction="left" /><span><small>Previous · K</small>{previous?.title ?? "第一个示例"}</span></button>
            <button type="button" disabled={next === undefined} onClick={() => next !== undefined && choose(next.id)}><span><small>Next · J</small>{next?.title ?? "最后一个示例"}</span><Arrow direction="right" /></button>
          </footer>
          {scope === "local" && groups.length > 0 ? <p className="experiments-local-note">正在浏览 {groups.length} 个自有示例分类。Official 提供 Motion 仓库的全部 153 个源文件。</p> : null}
        </div>
      </main>
    </div>
  );
}

export function renderExperiments(root: HTMLElement, id: string | null): void {
  const first = experimentById(id ?? "official-Animation-stagger");
  if (first === undefined) {
    root.textContent = "No experiments are registered yet.";
    return;
  }
  document.documentElement.dataset.view = "experiments";
  createRoot(root).render(<StrictMode><Page initial={first} /></StrictMode>);
}

export function renderOfficial(root: HTMLElement, id: string | null): void {
  mountOfficial(root, id, OFFICIAL_ENTRIES);
}
