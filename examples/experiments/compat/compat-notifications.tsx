import { useState, type JSX } from "react";
import { AnimatePresence, motion } from "@bevelo/react-compat/motion";
import type { PanGestureInfo } from "@bevelo/motion";
import type { Experiment } from "../types";

// AnimatePresence-notifications-list from the motion repo: a bottom-anchored
// list where each row is a shared-element FLIP (`layout`), a swipe target
// (`drag="x"` pinned by zero-width constraints — the element never moves, the
// pointer's offset is the signal), and an exit that scales and fades out.
//
// Two bridge notes the demo leans on:
//   - The exit's `transition: { duration: 0.2 }` cannot live inside an exit
//     target object (targets are numbers and CSS text), so the exit is a
//     variant LABEL whose bag entry carries its own transition — the same
//     per-variant transition splitVariantBag lifts out everywhere else.
//   - `layout` and `drag` are both direct style.transform writers here (the
//     FLIP hook and the drag hook each own the property on their own commits).
//     With constraints pinned to zero the drag's transform is the identity
//     translate3d(0,0,0), so the only moment they can contest is a drag that
//     is still moving when the exit's scale starts — a held pointer after the
//     threshold writes identity over the scale for a frame or two, then the
//     stage's next sample wins. framer-motion composes both through one value
//     graph; this bridge has two writers and says so rather than hiding it.

interface Notice {
  readonly id: number;
  readonly label: string;
  readonly tint: string;
}

const TINTS = ["#0e7490", "#7c3aed", "#b45309", "#be123c", "#15803d"] as const;

function NoticeRow(props: {
  readonly notice: Notice;
  readonly onRemove: (id: number) => void;
}): JSX.Element {
  const { notice, onRemove } = props;
  return (
    <motion.li
      layout
      data-slot="nt-item"
      drag="x"
      dragConstraints={{ left: 0, right: 0 }}
      initial={{ opacity: 0, y: 50, scale: 0 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit="exit"
      variants={{
        exit: {
          opacity: 0,
          scale: 0.5,
          transition: { duration: 0.2 },
        },
      }}
      onDrag={(_event: unknown, info?: PanGestureInfo) => {
        // offset is pointer travel from pointerdown — unconstrained, so the
        // pinned drag still reports the swipe the constraints refuse to paint.
        // The second parameter is optional because motion.li's onDrag is also
        // React's HTML5 DragEventHandler type; the pointer path always passes it.
        if ((info?.offset.x ?? 0) > 50) onRemove(notice.id);
      }}
      onClick={() => onRemove(notice.id)}
      style={{
        width: 240,
        minHeight: 64,
        margin: "8px 0",
        borderRadius: 14,
        padding: "12px 14px",
        background: notice.tint,
        color: "#f8fafc",
        cursor: "grab",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        listStyle: "none",
        userSelect: "none",
      }}
    >
      <span style={{ fontWeight: 700 }}>{notice.label}</span>
      <span className="muted" style={{ fontSize: 11, color: "#e2e8f0cc" }}>
        swipe → or click
      </span>
    </motion.li>
  );
}

function Demo(): JSX.Element {
  const [notices, setNotices] = useState<Notice[]>([
    { id: 1, label: "First notice", tint: TINTS[0] },
  ]);
  const [nextId, setNextId] = useState(2);

  const remove = (id: number): void => {
    setNotices((list) => list.filter((entry) => entry.id !== id));
  };
  const add = (): void => {
    setNotices((list) => [
      ...list,
      {
        id: nextId,
        label: "Notice " + String(nextId),
        tint: TINTS[nextId % TINTS.length] ?? "#334155",
      },
    ]);
    setNextId((n) => n + 1);
  };

  return (
    <div data-example="compat-notifications">
      <div
        style={{
          display: "flex",
          gap: 16,
          alignItems: "flex-end",
          border: "1px solid #334155",
          borderRadius: 12,
          padding: 14,
          background: "#020617",
          minHeight: 300,
        }}
      >
        <button type="button" data-slot="nt-add" onClick={add} style={{ alignSelf: "flex-start" }}>
          +
        </button>
        <ul
          data-slot="nt-list"
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            justifyContent: "flex-end",
            margin: 0,
            padding: "0 8px",
            minHeight: 240,
          }}
        >
          <AnimatePresence initial={false}>
            {notices.map((notice) => (
              <NoticeRow key={notice.id} notice={notice} onRemove={remove} />
            ))}
          </AnimatePresence>
        </ul>
      </div>

      <p className="muted">
        Each row is <code>layout</code> + <code>drag=&quot;x&quot;</code> pinned by{" "}
        <code>dragConstraints={"{ left: 0, right: 0 }"}</code>: the box never travels, but{" "}
        <code>onDrag</code>'s <code>info.offset</code> is the raw pointer delta, so a 50px swipe
        removes the row — which exits through the <code>&quot;exit&quot;</code> variant label while
        its siblings FLIP into the gap. Click works too.
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "compat-notifications",
  group: "compat",
  title: "Notifications: layout + drag + presence",
  blurb:
    "A bottom-anchored list where rows FLIP on add/remove, swipe right past a pinned constraint to dismiss, and exit through a variant label — AnimatePresence-notifications-list.",
  tryThis: [
    "Press + to stack notices: each enters with opacity/y/scale while siblings hold",
    "Drag a row right: it never moves, but past ~50px of pointer travel it exits",
    "Remove a middle row by click: it shrinks and fades while the rows below FLIP up",
  ],
  uses: [
    "AnimatePresence initial={false}",
    "exit as a variant label carrying transition.duration",
    'layout + drag="x" on one element',
    "dragConstraints object bounds { left: 0, right: 0 }",
    "onDrag info.offset (unconstrained pointer travel)",
    "initial/animate as inline targets beside a variants bag",
  ],
  Component: Demo,
};
