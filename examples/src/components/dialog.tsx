import { useState } from "react";
// `Dialog` with its parts is the compound React API; `DialogData` is the
// data-driven wrapper whose children are a description tree.
import {
  Button,
  Dialog as DialogCompound,
  DialogActions,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogData as Dialog,
  DialogTitle,
  DialogTrigger,
} from "@ui-kit/react";
import type { Child } from "@ui-kit/core";
import type { ComponentDoc } from "../types";

// The panel's content can be written two ways, and both are the same thing at
// runtime: a description tree (a Child[] the renderer owns), or JSX that the
// React adapter converts into one. JSX is what a host will reach for; the
// description form is what an adapter without React would hand over.
function describedBody(close: () => void): Child[] {
  return [
    {
      tag: "p",
      children: [
        "A dialog is a real modal: the page behind it is inert, Tab stays inside, and focus goes back to the trigger on close.",
      ],
    },
    {
      tag: "button",
      attrs: { type: "button" },
      on: { click: close },
      children: ["Done"],
    },
  ];
}

export const doc: ComponentDoc = {
  name: "dialog",
  title: "Dialog",
  description:
    "One modal panel over the page, for a decision or a short form that must be finished before the page is usable again. The component owns the markup and the open/closed machine; the document-level policy — the layer stack, Escape, outside presses, inertness and scroll locking — lives in the platform layer, so nested dialogs close innermost first.",
  spec: "APG: Dialog (Modal Dialog)",
  keyboard: [
    { keys: "Escape", does: "Asks to close (unless dismissible is false); only the top layer answers." },
    { keys: "Tab", does: "Moves to the next focusable inside the panel; from the last one it wraps to the first." },
    { keys: "Shift+Tab", does: "Moves backwards, wrapping from the first focusable to the last." },
  ],
  notes: [
    "Controlled or not: a present open prop is the truth the panel renders; without it the machine keeps its own state. onOpenChange reports every request as (open, reason) — a controlled host must write the prop back or the dialog will not move.",
    "Dismissal reasons are \"escape-key\", \"outside-press\", \"close-press\" and \"imperative\" (an api request, not a dismissal).",
    "dismissible=false defers rather than blocks: Escape is left unprevented and an outside press is not swallowed, so a page shortcut or the page beneath still sees the gesture. Nothing closes and nothing is reported.",
    "initialFocus is \"first\" (the first tabbable inside, or the panel when there is none), \"panel\" (the panel itself) or \"none\" (focus stays where the host left it).",
    "The panel is portalled into the shared layer root, so the React container stays an empty div; a backdrop is rendered as a sibling for modal dialogs.",
    "The panel renders a content slot, and the React adapter portals children into it — so JSX (including kit components) works in both the data-driven Dialog and the compound DialogContent. A description tree (Child[]) still works as the other channel.",
    "Dialog is the compound API: DialogTrigger clones the host's element and writes aria-haspopup/aria-expanded onto it, while DialogContent and its parts render inside the panel's slot as ordinary React content, so a kit Button can sit in the actions row. DialogTitle and DialogDescription get ids and the panel's aria-labelledby/aria-describedby point at them.",
    "A DialogClose is a real React button in both positions and closes with reason close-press; DialogData keeps the data-driven anchor/api shape and the same reasons.",
  ],
  examples: [
    {
      id: "dialog-basic",
      title: "Controlled",
      description:
        "The host owns the open value and the dialog reports each request with the reason it happened. The panel stays mounted while closed and is hidden with the hidden attribute.",
      render() {
        const [open, setOpen] = useState(false);
        const [log, setLog] = useState("nothing has happened yet");
        return (
          <div className="stack">
            <div className="row">
              <button type="button" onClick={() => setOpen(true)}>
                Open settings
              </button>
            </div>
            <Dialog
              open={open}
              label="Settings"
              description="These changes apply to this document only."
              onOpenChange={(next, reason) => {
                setOpen(next);
                setLog(`onOpenChange(${next}, "${reason}")`);
              }}
              children={describedBody(() => setOpen(false))}
            />
            <p className="muted" data-log>
              {log}
            </p>
          </div>
        );
      },
    },
    {
      id: "dialog-uncontrolled",
      title: "Opened from outside the panel",
      description:
        "The host owns the open value, so buttons outside the panel can open and toggle it. Escape still asks to close through onOpenChange, and the host applies the request.",
      render() {
        const [open, setOpen] = useState(false);
        const [log, setLog] = useState("closed");
        return (
          <div className="stack">
            <div className="row">
              <button
                type="button"
                onClick={() => {
                  setOpen(true);
                  setLog('open after "imperative"');
                }}
              >
                Open dialog
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = !open;
                  setOpen(next);
                  setLog(`${next ? "open" : "closed"} after "imperative"`);
                }}
              >
                Toggle
              </button>
            </div>
            <Dialog
              open={open}
              label="Release notes"
              description="The host owns the open value here."
              onOpenChange={(next, reason) => {
                setOpen(next);
                setLog(`${next ? "open" : "closed"} after "${reason}"`);
              }}
              children={describedBody(() => setOpen(false))}
            />
            <p className="muted" data-log>
              {log}
            </p>
          </div>
        );
      },
    },
    {
      id: "dialog-deferred-dismissal",
      title: "Dismissal deferred to the page",
      description:
        "With dismissible=false, Escape and outside presses are not handled at all: the layer leaves them to the page, nothing is reported, and only the host's own control closes the panel.",
      render() {
        const [open, setOpen] = useState(false);
        const [log, setLog] = useState("nothing has happened yet");
        return (
          <div className="stack">
            <div className="row">
              <button type="button" onClick={() => setOpen(true)}>
                Open non-dismissible dialog
              </button>
            </div>
            <Dialog
              open={open}
              dismissible={false}
              label="Unsaved changes"
              description="Escape and outside presses are deferred, so the page keeps them."
              onOpenChange={(next, reason) => {
                setOpen(next);
                setLog(`onOpenChange(${next}, "${reason}")`);
              }}
              children={[
                {
                  tag: "p",
                  children: [
                    "Press Escape: nothing happens and nothing is reported. The button below closes it from the host, which is not a dismissal and closes anyway.",
                  ],
                },
                {
                  tag: "button",
                  attrs: { type: "button" },
                  on: { click: () => setOpen(false) },
                  children: ["Discard and close"],
                },
              ]}
            />
            <p className="muted" data-log>
              {log}
            </p>
          </div>
        );
      },
    },
    {
      id: "dialog-initial-focus",
      title: "Where focus lands",
      description:
        "initialFocus decides what receives focus when the panel opens: the first tabbable inside, the panel itself, or nothing at all. A panel with no tabbable content still takes focus with tabindex=-1, so it is never a tab stop.",
      render() {
        const [panelOpen, setPanelOpen] = useState(false);
        const [noneOpen, setNoneOpen] = useState(false);
        return (
          <div className="stack">
            <div className="row">
              <button type="button" onClick={() => setPanelOpen(true)}>
                initialFocus="panel"
              </button>
              <button type="button" onClick={() => setNoneOpen(true)}>
                initialFocus="none"
              </button>
            </div>
            <Dialog
              open={panelOpen}
              initialFocus="panel"
              label="Focus on the panel"
              description="No control is tabbable, so focus goes to the panel itself."
              onOpenChange={setPanelOpen}
              children={[{ tag: "p", children: ["Tab from here reaches the browser's own UI, then wraps back to the panel."] }]}
            />
            <Dialog
              open={noneOpen}
              initialFocus="none"
              label="Focus left alone"
              description="Focus never moves, which is only right when the host has already put it where it belongs."
              onOpenChange={setNoneOpen}
              children={[
                {
                  tag: "p",
                  children: ["The trigger keeps focus while the panel is open, which a screen reader may not announce."],
                },
              ]}
            />
          </div>
        );
      },
    },
    {
      id: "dialog-compound",
      title: "The compound parts",
      description:
        "DialogTrigger is the host's own button. DialogTitle, DialogDescription and DialogActions are read into the panel, and the panel's aria-labelledby and aria-describedby point at the title and description; either DialogClose closes it.",
      render() {
        const [log, setLog] = useState("closed");
        return (
          <div className="stack">
            <div className="row">
              <DialogCompound
                onOpenChange={(open, reason) =>
                  setLog((open ? "open" : "closed") + ' after "' + reason + '"')
                }
              >
                <DialogTrigger>
                  <button type="button">Open settings</button>
                </DialogTrigger>
                <DialogContent label="Settings">
                  <DialogTitle>Settings</DialogTitle>
                  <DialogDescription>These changes apply to this document only.</DialogDescription>
                  <p>
                    The title is the panel's accessible name through a generated id, and the
                    description is its description. A <strong>strong</strong> element in the body
                    survives the conversion too.
                  </p>
                  <DialogActions>
                    <DialogClose>Cancel</DialogClose>
                    <DialogClose>Save</DialogClose>
                  </DialogActions>
                </DialogContent>
              </DialogCompound>
            </div>
            <p className="muted" data-log>
              {log}
            </p>
          </div>
        );
      },
    },
    {
      id: "dialog-react-content",
      title: "React content in the panel",
      description:
        "The panel renders a content slot, and the React adapter portals children into it — so a kit <Button> can live inside a dialog, keep its own behaviour, and be reached by the focus trap. Before slots existed, panel content had to be description children.",
      render() {
        const [open, setOpen] = useState(false);
        const [log, setLog] = useState("no decision");
        return (
          <>
            <button type="button" onClick={() => setOpen(true)}>
              Archive project…
            </button>
            <Dialog open={open} onOpenChange={setOpen} label="Archive project">
              <p>Archiving hides the project from the workspace. You can restore it later.</p>
              <div className="row">
                <Button onClick={() => { setLog("kept"); setOpen(false); }}>Keep it</Button>
                <Button onClick={() => { setLog("archived"); setOpen(false); }}>Archive</Button>
              </div>
              <p data-log>{log}</p>
            </Dialog>
          </>
        );
      },
    },
  ],
};