import { useEffect, useRef, useState, type JSX } from "react";
import {
  CANVAS_CLIPBOARD_TYPE,
  canvasTools,
  createPresenceLayer,
  frameTool,
  lassoTool,
  parseClipboard,
  serializeClipboard,
  turnedBox,
  withPresence,
} from "@bevelo/canvas";
import type { AccessibleNode, CanvasClipboard, CanvasRotation, ElementTraits, PresenceLayer, PresencePeer } from "@bevelo/canvas";
import type { Point, Rect } from "@bevelo/canvas";
import type { Experiment } from "../types";
import { BoardReadout, BoardStage, ToolBar } from "./support/board-chrome";
import { boardRenderer, TURNABLE } from "./support/board-paint";
import type { BoardHost } from "./support/use-board-session";
import { isConnectorElement, openingRect, shapeFor, KIND_HUE, type BoardElement } from "./support/board-model";
import { useBoardSession } from "./support/use-board-session";

// A board with the session's collaboration-era features turned on: frames and groups, rotation,
// alignment snapping, z-order, and keyboard and accessibility support.
//
// The host decides each of them with a policy, and this file is where they are decided:
//
//  - **Containment.** `parentId` holds an element's container; a frame or group says so in its traits.
//  - **Rotation.** `angle` holds the turn; the unturned size is kept in `w` and `h`, written with it.
//  - **Snapping.** On, at the default threshold.
//  - **Words.** `describe` names an element; `announce` fills the live region under the board.
//  - **Presence.** A presence layer paints other people's cursors, selections and gestures in progress.
//    There is no channel here: "Simulate peer" puts one fake collaborator on the board, with a cursor at
//    a fixed world point and a move of one element in flight, and "Remove peer" takes them off.
//  - **Camera.** "Zoom to fit" frames every element; "Zoom to selection" frames what is selected.
//
// The state readout under the board is the document as JSON, so a test can read what the gestures
// wrote without reading pixels.

const FRAME_HUE = KIND_HUE.frame;

/** A frame with two cards, a group of two shapes, a loose shape to snap to, and one to turn. */
function opening(): BoardElement[] {
  return [
    { id: "frame", order: "1", kind: "frame", hue: FRAME_HUE, text: "Frame", bounds: { x: 40, y: 40, width: 260, height: 200 } },
    { ...openingRect("card-a", "2", 210, { x: 70, y: 90, width: 90, height: 60 }), parentId: "frame" },
    { ...openingRect("card-b", "3", 155, { x: 180, y: 140, width: 90, height: 60 }), parentId: "frame" },
    { id: "group", order: "4", kind: "group", hue: 0, bounds: { x: 0, y: 0, width: 1, height: 1 } },
    { ...openingRect("pair-a", "5", 335, { x: 360, y: 60, width: 80, height: 60 }), parentId: "group" },
    { ...openingRect("pair-b", "6", 30, { x: 470, y: 100, width: 80, height: 60 }), parentId: "group" },
    openingRect("loose", "7", 100, { x: 380, y: 260, width: 100, height: 70 }),
    openingRect("spin", "8", 280, { x: 560, y: 240, width: 100, height: 60 }),
  ];
}

function traits(element: BoardElement): ElementTraits {
  return {
    locked: false,
    editable: element.kind === "text",
    linkable: true,
    container: element.kind === "frame" || element.kind === "group" ? element.kind : undefined,
  };
}

/** The unturned size: the stored one once the element has turned, its box before. */
function natural(element: BoardElement): { readonly w: number; readonly h: number } {
  const turned = (element.angle ?? 0) !== 0;
  return {
    w: turned ? (element.w ?? element.bounds.width) : element.bounds.width,
    h: turned ? (element.h ?? element.bounds.height) : element.bounds.height,
  };
}

function centreOf(bounds: Rect): Point {
  return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
}

const rotation: CanvasRotation<BoardElement> = {
  field: "angle",
  rotates: (element) => TURNABLE.has(element.kind),
  bounds: (element, angle) => {
    const { w, h } = natural(element);
    return turnedBox(centreOf(element.bounds), w, h, angle);
  },
  fields: (element) => natural(element),
  frame: (element) => ({ centre: centreOf(element.bounds), ...sizeOf(element) }),
  resize: (element, frame) => ({
    bounds: turnedBox(frame.centre, frame.width, frame.height, element.angle ?? 0),
    fields: { w: frame.width, h: frame.height },
  }),
};

function sizeOf(element: BoardElement): { readonly width: number; readonly height: number } {
  const { w, h } = natural(element);
  return { width: w, height: h };
}

/** A turned shape is hit inside its turned box, not anywhere in its bounds. */
function hitTest(element: BoardElement, world: Point): boolean {
  const angle = element.angle ?? 0;
  if (angle === 0) return true;
  const { w, h } = natural(element);
  const centre = centreOf(element.bounds);
  const dx = world.x - centre.x;
  const dy = world.y - centre.y;
  const localX = dx * Math.cos(-angle) - dy * Math.sin(-angle);
  const localY = dx * Math.sin(-angle) + dy * Math.cos(-angle);
  return Math.abs(localX) <= w / 2 && Math.abs(localY) <= h / 2;
}

const KIND_WORD: Record<BoardElement["kind"], string> = {
  rect: "Rectangle",
  ellipse: "Ellipse",
  line: "Line",
  ink: "Drawing",
  text: "Text",
  sticky: "Sticky note",
  connector: "Connector",
  frame: "Frame",
  group: "Group",
};

function describe(element: BoardElement): string {
  return KIND_WORD[element.kind] + " " + element.id;
}

function Outline({ nodes }: { readonly nodes: readonly AccessibleNode[] }): JSX.Element {
  return (
    <ul>
      {nodes.map((node) => (
        <li key={node.id} data-id={node.id}>
          {node.label}
          {node.children.length > 0 ? <Outline nodes={node.children} /> : null}
        </li>
      ))}
    </ul>
  );
}

/** The fake collaborator: a cursor below the frame, `pair-a` selected and being dragged down and left. */
export const SIMULATED_PEER = {
  id: "peer-1",
  name: "Grace",
  colour: "#ff6b00",
  cursor: { x: 100, y: 300 },
  selection: ["pair-a"],
  pending: { "pair-a": { x: 520, y: 330 } },
} as const;

/** The peers this board shows, and the layer that paints them: one holder for the life of the board. */
interface PresenceHolder {
  peers: readonly PresencePeer[];
  layer: PresenceLayer | undefined;
}

export function FeaturesExperiment(): JSX.Element {
  const [announcements, setAnnouncements] = useState<readonly string[]>([]);
  const [presence] = useState<PresenceHolder>(() => ({ peers: [], layer: undefined }));
  const [peerCount, setPeerCount] = useState(0);

  const renderer = (host: BoardHost<BoardElement>) => {
    const layer = createPresenceLayer<BoardElement>({ peers: () => presence.peers, document: host.view, camera: host.camera });
    presence.layer = layer;
    return withPresence(boardRenderer(host), layer);
  };

  const session = useBoardSession<BoardElement>({
    opening,
    renderer,
    shape: shapeFor,
    traits,
    isConnector: isConnectorElement,
    tools: [
      ...canvasTools<BoardElement>(),
      { factory: () => frameTool<BoardElement>(), keys: ["f"] },
      { factory: () => lassoTool<BoardElement>(), keys: ["q"] },
    ],
    history: true,
    idPrefix: "el",
    initialLog: "drag a group or a frame, turn the shape on the right, or press Tab",
    noContextLog: "no 2d context here: the board needs a browser",
    features: {
      parentField: "parentId",
      rotation,
      hitTest,
      snap: true,
      describe,
      announce: (message) => setAnnouncements((list) => [...list, message].slice(-20)),
    },
  });

  const live = session.live();

  /** Replaces the peers, and repaints where they were and where they are now. */
  const setPeers = (peers: readonly PresencePeer[]): void => {
    presence.peers = peers;
    setPeerCount(peers.length);
    const area = presence.layer?.dirtyArea();
    if (area !== undefined && area.width > 0) live?.engine.invalidateRect(area);
    session.sync();
  };

  // A peer that goes quiet is dropped when it expires, so its cursor does not stay on screen forever.
  useEffect(() => {
    const next = presence.layer?.nextExpiry();
    if (next === undefined) return undefined;
    const timer = window.setTimeout(() => setPeers(presence.layer?.live() ?? []), Math.max(0, next - Date.now()) + 1);
    return () => window.clearTimeout(timer);
  });
  // The last copied payload, for the Paste button; the keyboard goes through the system clipboard.
  const copied = useRef<CanvasClipboard<BoardElement> | undefined>(undefined);
  const liveRef = useRef(live);
  liveRef.current = live;

  useEffect(() => {
    const canvas = session.canvasRef.current;
    if (canvas === null) return undefined;
    const onCopy = (event: ClipboardEvent, cut: boolean): void => {
      if (window.document.activeElement !== canvas) return;
      const current = liveRef.current;
      const payload = cut ? current?.cut() : current?.copy();
      if (payload === undefined || event.clipboardData === null) return;
      copied.current = payload;
      const text = serializeClipboard(payload);
      event.clipboardData.setData(CANVAS_CLIPBOARD_TYPE, text);
      event.clipboardData.setData("text/plain", text);
      event.preventDefault();
    };
    const onPaste = (event: ClipboardEvent): void => {
      if (window.document.activeElement !== canvas || event.clipboardData === null) return;
      const text = event.clipboardData.getData(CANVAS_CLIPBOARD_TYPE) || event.clipboardData.getData("text/plain");
      const payload = parseClipboard<BoardElement>(text);
      if (payload === undefined) return;
      liveRef.current?.paste(payload);
      event.preventDefault();
    };
    const copy = (event: ClipboardEvent) => onCopy(event, false);
    const cut = (event: ClipboardEvent) => onCopy(event, true);
    window.document.addEventListener("copy", copy);
    window.document.addEventListener("cut", cut);
    window.document.addEventListener("paste", onPaste);
    return () => {
      window.document.removeEventListener("copy", copy);
      window.document.removeEventListener("cut", cut);
      window.document.removeEventListener("paste", onPaste);
    };
  }, [session.canvasRef]);
  const act = (run: () => boolean, word: string): void => {
    session.setLog(run() ? word : word + ": nothing to do");
    session.invalidate();
  };

  // The document as written, for a reader that wants facts rather than pixels.
  const state = session.document.ids().map((id) => {
    const element = session.document.get(id);
    if (element === undefined) return { id };
    return {
      id,
      order: element.order,
      bounds: element.bounds,
      ...(element.parentId === undefined ? {} : { parentId: element.parentId }),
      ...(element.angle === undefined ? {} : { angle: element.angle }),
      ...(element.w === undefined ? {} : { w: element.w, h: element.h }),
    };
  });

  return (
    <div data-example="canvas-features" className="board-root">
      <ToolBar session={session}>
        <div className="board-tools">
          <button type="button" className="board-tool" onClick={() => act(() => live?.group() ?? false, "grouped")}>
            Group
          </button>
          <button type="button" className="board-tool" onClick={() => act(() => live?.ungroup() ?? false, "ungrouped")}>
            Ungroup
          </button>
          <button type="button" className="board-tool" onClick={() => act(() => live?.arrange("front") ?? false, "to front")}>
            To front
          </button>
          <button type="button" className="board-tool" onClick={() => act(() => live?.arrange("back") ?? false, "to back")}>
            To back
          </button>
          <button type="button" className="board-tool" onClick={() => act(() => (copied.current = live?.copy()) !== undefined, "copied")}>
            Copy
          </button>
          <button
            type="button"
            className="board-tool"
            onClick={() => act(() => copied.current !== undefined && (live?.paste(copied.current).length ?? 0) > 0, "pasted")}
          >
            Paste
          </button>
          <button type="button" className="board-tool" onClick={() => act(() => (live?.duplicate().length ?? 0) > 0, "duplicated")}>
            Duplicate
          </button>
          <button type="button" className="board-tool" onClick={() => act(() => live?.align("left") ?? false, "aligned left")}>
            Align left
          </button>
          <button type="button" className="board-tool" onClick={() => act(() => live?.distribute("x") ?? false, "distributed")}>
            Distribute
          </button>
          <button type="button" className="board-tool" onClick={() => act(session.undo, "undone")}>
            Undo
          </button>
          <button type="button" className="board-tool" onClick={() => act(session.redo, "redone")}>
            Redo
          </button>
          <button type="button" className="board-tool" onClick={session.reset}>
            Reset
          </button>
        </div>
        <div className="board-tools" role="group" aria-label="Camera and presence">
          <button type="button" className="board-tool" onClick={() => session.setLog(session.zoomToFit() ? "fitted" : "fit: nothing to show")}>
            Zoom to fit
          </button>
          <button
            type="button"
            className="board-tool"
            onClick={() => session.setLog(session.zoomToSelection() ? "fitted the selection" : "fit: nothing selected")}
          >
            Zoom to selection
          </button>
          <button type="button" className="board-tool" onClick={() => setPeers([{ ...SIMULATED_PEER, seen: Date.now() }])}>
            Simulate peer
          </button>
          <button type="button" className="board-tool" onClick={() => setPeers([])}>
            Remove peer
          </button>
        </div>
      </ToolBar>

      <BoardStage session={session} label="A board with frames, groups, rotation and snapping. Tab moves through its elements." />
      <BoardReadout session={session} />
      <div className="board-hint" role="status" aria-live="polite" data-example="features-announce">
        {announcements[announcements.length - 1] ?? ""}
      </div>
      <details className="board-hint">
        <summary>Elements, in reading order</summary>
        <div data-example="features-outline">
          <Outline nodes={live?.outline() ?? []} />
        </div>
      </details>
      <pre hidden data-example="features-state" data-version={session.version}>
        {JSON.stringify({ selected: session.selectedIds, elements: state, announcements, camera: session.camera, peers: peerCount })}
      </pre>
      <p className="board-hint">
        Press a pair member to select the group (Ctrl/⌘ for the member) · drag the frame and its cards come along ·
        drag the loose shape near another to see a guide (Alt turns it off) · select the shape on the right and
        drag the round handle above it to turn it (Shift snaps to 15°) · F draws a frame · Ctrl/⌘+G groups,
        Ctrl/⌘+Shift+G ungroups · Ctrl/⌘+] and [ move forward and back · arrows nudge · Tab moves the selection
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "canvas-features",
  group: "canvas",
  title: "Frames, groups, rotation and snapping",
  blurb: "The session's containment, rotation, z-order, snapping and keyboard support over one board.",
  tryThis: [
    "Press one of the pair: the whole group is selected; Ctrl/⌘+press selects just that shape.",
    "Drag the frame: its two cards move with it. Drag a card out and it leaves the frame.",
    "Select the shape on the right and drag the round handle: it turns, and Shift snaps to 15°.",
    "Drag the loose shape near another edge: a pink guide shows the alignment it snapped to.",
    "Click the board and press Tab: the selection walks the board in reading order, and the live region says where it is.",
    "Press Simulate peer: an orange cursor appears with a ghost of the shape they are dragging. Zoom to fit frames everything.",
  ],
  uses: [
    "canvasTools",
    "frameTool",
    "lassoTool",
    "turnedBox",
    "createPresenceLayer",
    "withPresence",
    "fitCamera",
    "serializeClipboard",
    "parseClipboard",
    "useBoardSession",
  ],
  Component: FeaturesExperiment,
};
