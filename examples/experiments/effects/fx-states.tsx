import { useEffect, useRef, useState, type JSX } from "react";
import { Progress, Skeleton, Spinner, Toast } from "@ui-kit/react";
import { pointInTriangle } from "./helpers";
import type { Experiment } from "../types";

// The states half: loading honesty, toast-vs-notification discipline, and the
// cascade menu's safe-zone geometry — the three places a design tip became a
// component behaviour rather than a picture.

/* ------------------------------------------------------------------ */
/* Loading states — spinner, skeleton, progress, optimistic.           */
/* ------------------------------------------------------------------ */

function LoadingStates(): JSX.Element {
  const [saved, setSaved] = useState(false);
  const [percent, setPercent] = useState(35);
  return (
    <div data-example="fx-loading" data-slot="fx-col">
      <div data-slot="fx-row">
        <Spinner />
        <span data-slot="fx-hint">Spinner — linear sweep, no rotation easing.</span>
      </div>
      <div data-slot="fx-skeleton-lines" aria-hidden="true">
        <Skeleton style={{ inlineSize: "70%" }} />
        <Skeleton style={{ inlineSize: "92%" }} />
        <Skeleton style={{ inlineSize: "55%" }} />
      </div>
      <div data-slot="fx-row">
        <div style={{ flex: 1 }}>
          <Progress value={percent} label="Upload" />
        </div>
        <button type="button" data-slot="fx-swatch" onClick={() => setPercent((p) => (p + 20) % 101)}>
          +20%
        </button>
      </div>
      <div data-slot="fx-row">
        <button
          type="button"
          data-slot="fx-swatch"
          data-active={saved ? "" : undefined}
          onClick={() => {
            setSaved(true);
            window.setTimeout(() => setSaved(false), 1600);
          }}
        >
          {saved ? "Saved ✓" : "Save (optimistic)"}
        </button>
        <span data-slot="fx-hint">Optimistic: state flips first, pretends the round-trip already landed.</span>
      </div>
    </div>
  );
}

export const loadingStates: Experiment = {
  id: "fx-loading",
  group: "effects",
  title: "Loading states",
  blurb: "Spinner, skeleton, determinate progress and an optimistic action — each state says what kind of wait it is.",
  tryThis: ["Watch the skeleton lines: they stagger in, then the sweep runs at constant speed.", "Press the optimistic button: the check appears before any real work could finish."],
  uses: ["Spinner", "Skeleton", "Progress", "optimistic state pattern"],
  Component: LoadingStates,
};

/* ------------------------------------------------------------------ */
/* Toast vs notification — transient feedback, persistent information. */
/* ------------------------------------------------------------------ */

interface DemoToast {
  readonly id: string;
  readonly title: string;
  readonly description?: string;
  readonly status?: "info" | "success" | "warning" | "error";
  readonly duration?: number;
  readonly action?: { readonly label: string };
  readonly progress?: number;
}

function ToastDemo(): JSX.Element {
  const [messages, setMessages] = useState<readonly DemoToast[]>([]);
  const nextId = useRef(0);
  const push = (message: Omit<DemoToast, "id">): void => {
    const id = `t${++nextId.current}`;
    setMessages((m) => [...m, { ...message, id }]);
  };
  return (
    <div data-example="fx-toast" data-slot="fx-col">
      <div data-slot="fx-row">
        <button
          type="button"
          data-slot="fx-swatch"
          onClick={() => push({ title: "Link copied", status: "success", duration: 4000 })}
        >
          toast: copied
        </button>
        <button
          type="button"
          data-slot="fx-swatch"
          onClick={() => push({ title: "Item deleted", status: "info", duration: 6000, action: { label: "Undo" } })}
        >
          toast: undo
        </button>
        <button
          type="button"
          data-slot="fx-swatch"
          onClick={() => push({ title: "Exporting 3 files", status: "info", duration: 0, progress: 0.4 })}
        >
          notification: progress
        </button>
        <button
          type="button"
          data-slot="fx-swatch"
          onClick={() => push({ title: "Sync failed — check connection", status: "error", duration: 0 })}
        >
          notification: persistent
        </button>
      </div>
      <p data-slot="fx-hint">
        Toasts are transient feedback (auto-dismiss, hover pauses the ring). Notifications persist until dismissed — duration 0 keeps them.
      </p>
      {messages.length > 0 && (
        <Toast
          messages={messages}
          onDismiss={(id) => setMessages((m) => m.filter((v) => v.id !== id))}
          onAction={(id) => {
            setMessages((m) => m.filter((v) => v.id !== id));
            push({ title: "Undone", status: "success", duration: 2500 });
          }}
          position="bottom-right"
        />
      )}
    </div>
  );
}

export const toastDemo: Experiment = {
  id: "fx-toast",
  group: "effects",
  title: "Toast vs notification",
  blurb: "One region, two disciplines: transient toasts auto-dismiss with a remaining-time ring and pause on hover; notifications persist until dismissed.",
  tryThis: ["Fire 'toast: undo', hover it mid-count: the ring freezes and resumes with what was left.", "'notification: persistent' has no timer — only the close button removes it.", "The progress toast carries a determinate bar instead of a ring."],
  uses: ["Toast messages/onDismiss/onAction", "status glyphs", "remaining-time ring", "determinate progress"],
  Component: ToastDemo,
};

/* ------------------------------------------------------------------ */
/* Cascade menu — submenus on a safe-zone triangle.                    */
/* ------------------------------------------------------------------ */

interface MenuEntry {
  readonly label: string;
  readonly children?: readonly MenuEntry[];
}

const CASCADE: readonly MenuEntry[] = [
  { label: "File", children: [{ label: "New" }, { label: "Open…" }, { label: "Save" }, { label: "Export", children: [{ label: "PNG" }, { label: "PDF" }, { label: "SVG" }] }] },
  { label: "Edit", children: [{ label: "Undo" }, { label: "Redo" }, { label: "Find" }] },
  { label: "View", children: [{ label: "Zoom In" }, { label: "Zoom Out" }, { label: "Actual Size" }] },
  { label: "Help", children: [{ label: "Docs" }, { label: "About" }] },
];

const OPEN_DELAY = 220;
const CLOSE_DELAY = 360;
const SAFE_SWITCH_MS = 1200;

function CascadeMenu(): JSX.Element {
  const [openPath, setOpenPath] = useState<readonly number[]>([]);
  const timers = useRef(new Map<string, number>());
  const safeSince = useRef(0);
  const panelRefs = useRef(new Map<string, HTMLElement>());
  const rowRefs = useRef(new Map<string, HTMLElement>());

  useEffect(
    () => () => {
      timers.current.forEach((t) => window.clearTimeout(t));
      timers.current.clear();
    },
    [],
  );

  const later = (key: string, fn: () => void, ms: number): void => {
    const prev = timers.current.get(key);
    if (prev !== undefined) window.clearTimeout(prev);
    timers.current.set(key, window.setTimeout(fn, ms));
  };

  const openAt = (path: readonly number[]): void => setOpenPath(path);

  const onItemEnter = (path: readonly number[]): void => {
    later(`open:${path.join(".")}`, () => openAt(path), OPEN_DELAY);
  };

  // The safe zone: a triangle from the parent row's right edge to the submenu's
  // near edge. Pointer inside it keeps the chain alive even though it is off
  // every row — that is what makes diagonal travel possible.
  useEffect(() => {
    const onMove = (e: PointerEvent): void => {
      if (openPath.length === 0) return;
      const panelKey = openPath.join(".");
      const panel = panelRefs.current.get(panelKey);
      // The row that opened the deepest panel — keyed by its own path, so the
      // triangle anchors to Export's row, not whichever row querySelector finds.
      const parentRow = rowRefs.current.get(panelKey);
      if (panel === undefined || parentRow === undefined) return;
      const pr = panel.getBoundingClientRect();
      const rr = parentRow.getBoundingClientRect();
      const inside = pointInTriangle(
        e.clientX, e.clientY,
        rr.right, rr.top + rr.height / 2,
        pr.left, pr.top,
        pr.left, pr.bottom,
      );
      if (inside) {
        safeSince.current = 0;
        // Re-arm the close timer while inside the zone.
        timers.current.forEach((t, k) => {
          if (k.startsWith("close")) window.clearTimeout(t);
        });
      } else if (safeSince.current === 0) {
        safeSince.current = performance.now();
        later(`close:${panelKey}`, () => setOpenPath([]), CLOSE_DELAY);
      } else if (performance.now() - safeSince.current > SAFE_SWITCH_MS) {
        setOpenPath([]);
      }
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openPath]);

  const renderItems = (entries: readonly MenuEntry[], path: readonly number[], depth: number): JSX.Element => (
    <div
      ref={depth === 0 ? undefined : (el) => { if (el !== null) panelRefs.current.set(path.join("."), el); }}
      data-slot="fx-cascade-panel"
      data-depth={depth}
      role="menu"
    >
      {entries.map((entry, index) => {
        const itemPath = [...path, index];
        const hasChildren = entry.children !== undefined && entry.children.length > 0;
        const isOpen = hasChildren && openPath.length === itemPath.length && itemPath.every((v, i) => openPath[i] === v);
        return (
          <div key={entry.label} data-slot="fx-cascade-row">
            <button
              ref={(el) => {
                if (el !== null) rowRefs.current.set(itemPath.join("."), el);
              }}
              type="button"
              role="menuitem"
              aria-haspopup={hasChildren ? "menu" : undefined}
              aria-expanded={hasChildren ? isOpen : undefined}
              data-open={isOpen ? "" : undefined}
              onPointerEnter={() => onItemEnter(itemPath)}
              onClick={() => hasChildren && openAt(itemPath)}
            >
              {entry.label}
              {hasChildren && <span aria-hidden="true">▸</span>}
            </button>
            {isOpen && hasChildren && (
              <div data-slot="fx-cascade-sub">
                {renderItems(entry.children, itemPath, depth + 1)}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );

  return (
    <div
      data-example="fx-cascade"
      data-slot="fx-cascade"
      onPointerLeave={() => later("close:all", () => setOpenPath([]), CLOSE_DELAY)}
    >
      <div data-slot="fx-cascade-bar" role="menubar" aria-label="Cascade demo">
        {CASCADE.map((entry, index) => (
          <button
            key={entry.label}
            ref={(el) => {
              if (el !== null) rowRefs.current.set(String(index), el);
            }}
            type="button"
            role="menuitem"
            aria-haspopup="menu"
            aria-expanded={openPath[0] === index}
            data-open={openPath[0] === index ? "" : undefined}
            data-cascade-row=""
            onPointerEnter={() => onItemEnter([index])}
            onClick={() => openAt([index])}
          >
            {entry.label}
          </button>
        ))}
      </div>
      {openPath.length > 0 && CASCADE[openPath[0] ?? -1]?.children !== undefined && (
        <div data-slot="fx-cascade-layer">
          {renderItems(CASCADE[openPath[0] ?? -1]!.children!, [openPath[0]!], 1)}
        </div>
      )}
    </div>
  );
}

export const cascadeMenu: Experiment = {
  id: "fx-cascade",
  group: "effects",
  title: "Cascade menu",
  blurb: "Submenus that survive diagonal travel: a safe-zone triangle from parent row to panel, 220ms open, 360ms close, 1200ms safe-switch.",
  tryThis: ["Sweep diagonally from File to Export's submenu: the triangle keeps it open the whole way.",
    "Park the pointer outside the triangle for ~1.2s: the wrong submenu yields.", "Leave the menu entirely: everything closes after 360ms."],
  uses: ["pointInTriangle safe zone", "hover intent delays", "submenu panels"],
  Component: CascadeMenu,
};
