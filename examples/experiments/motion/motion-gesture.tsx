import { useCallback, useEffect, useRef, useState, type JSX } from "react";
import { createFrameLoop } from "@ui-kit/runtime";
import type { FrameLoop } from "@ui-kit/runtime";
import { createGestureState, createStage } from "@ui-kit/motion";
import type { GestureSnapshot, Policy } from "@ui-kit/motion";
import type { Experiment } from "../types";

// Gesture state is *state*, not values: hover, press and focus are three booleans the
// intent function reads. The buttons below do not have a whileHover prop because the
// intent already says what a hover means, and a second way to say it is one too many.
//
// The interesting one is focus: createGestureState reports focus-visible, not focus, so a
// mouse click that focuses a button does not lift it, while tabbing to it does.

interface ActionDefinition {
  readonly id: string;
  readonly label: string;
  readonly glyph: string;
}

const ACTIONS: readonly ActionDefinition[] = [
  { id: "play", label: "Play", glyph: ">" },
  { id: "mute", label: "Mute", glyph: "x" },
  { id: "save", label: "Save", glyph: "+" },
  { id: "share", label: "Share", glyph: "^" },
  { id: "edit", label: "Edit", glyph: "/" },
  { id: "delete", label: "Delete", glyph: "!" },
];

const SPRING: Policy = { type: "spring", stiffness: 520, damping: 30 };
const FADE: Policy = { type: "tween", durationMs: 140, ease: "easeOut" };

/** One sentence for the log, so the reader can connect a state to the thing they did. */
function describe(state: GestureSnapshot): string {
  const parts: string[] = [];
  if (state.pressed) parts.push("pressed");
  if (state.hovered) parts.push("hovered");
  if (state.focused) parts.push("focus-visible");
  return parts.length === 0 ? "rest" : parts.join(" + ");
}

function ActionButton(props: {
  readonly action: ActionDefinition;
  readonly loop: FrameLoop;
  readonly onReport: (label: string, state: GestureSnapshot) => void;
}): JSX.Element {
  const { action, loop, onReport } = props;
  const elementRef = useRef<HTMLButtonElement | null>(null);
  const reportRef = useRef(onReport);

  useEffect(() => {
    reportRef.current = onReport;
  }, [onReport]);

  useEffect(() => {
    const element = elementRef.current;
    if (element === null) return;
    const stage = createStage(element, { frame: loop, policy: SPRING, name: "action:" + action.id });
    const gestures = createGestureState({ element });
    // The intent reads state; it never reads an event. Every branch is a place the button
    // can be, so the log line and the pixels cannot disagree.
    stage.track({
      name: "y",
      role: "transform",
      intent: () => (gestures.pressed ? 3 : gestures.hovered || gestures.focused ? -7 : 0),
    });
    stage.track({
      name: "scale",
      role: "scale",
      intent: () => (gestures.pressed ? 0.96 : gestures.hovered ? 1.035 : gestures.focused ? 1.02 : 1),
    });
    stage.track({
      name: "opacity",
      role: "opacity",
      policy: FADE,
      intent: () => (gestures.hovered || gestures.pressed || gestures.focused ? 1 : 0.86),
    });
    // A state change is a host change: the stage cannot see the booleans, so the host asks
    // for the frame that will re-read the intent. One call per change, not per event.
    const stop = gestures.onChange((state) => {
      stage.request();
      reportRef.current(action.label, state);
    });
    return () => {
      stop();
      gestures.dispose();
      stage.dispose();
    };
  }, [action.id, action.label, loop]);

  return (
    <button ref={elementRef} type="button" data-slot="m-action" data-action={action.id}>
      <span data-slot="m-glyph" aria-hidden="true">
        {action.glyph}
      </span>
      <span data-slot="m-label">{action.label}</span>
    </button>
  );
}

function Demo(): JSX.Element {
  const [loop, setLoop] = useState<FrameLoop | null>(null);
  const [log, setLog] = useState("rest - no button has been touched yet");

  useEffect(() => {
    const created = createFrameLoop();
    setLoop(created);
    return () => created.dispose();
  }, []);

  const report = useCallback((label: string, state: GestureSnapshot): void => {
    setLog(label + ": " + describe(state));
  }, []);

  return (
    <div data-example="motion-gesture">
      <div data-slot="m-row">
        {loop === null
          ? null
          : ACTIONS.map((action) => (
              <ActionButton key={action.id} action={action} loop={loop} onReport={report} />
            ))}
      </div>
      <p data-slot="m-log" aria-live="polite">
        {log}
      </p>
      <p data-slot="m-hint">
        Hover and press any button. Then press <kbd>Tab</kbd>: the same lift appears for keyboard focus only.
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "motion-gesture",
  group: "motion",
  title: "Hover, press, focus",
  blurb: "Three booleans from one gesture state drive every track; the keyboard focus lift is the same lift, not a second style.",
  tryThis: [
    "Hover a button and watch it lift",
    "Press and hold one: it dips under the pointer",
    "Tab into the row, then click a button: only the tab lifts it",
  ],
  uses: ["createGestureState", "createStage", "gesture.onChange"],
  Component: Demo,
};
