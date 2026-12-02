import { useState } from "react";
import {
  Button,
  Dialog,
  DialogActions,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@bevelo/react";
import type { ComponentDoc } from "../types";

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
    "Controlled or not: a present open prop is the truth the panel renders; without it the machine keeps its own state. onOpenChange reports every request as (open, details), with the cause in details.reason — a controlled host must write the prop back or the dialog will not move.",
    "Dismissal reasons are \"escape-key\", \"outside-press\", \"close-press\" and \"imperative\" (an api request, not a dismissal).",
    "dismissible=false defers rather than blocks: Escape is left unprevented and an outside press is not swallowed, so a page shortcut or the page beneath still sees the gesture. Nothing closes and nothing is reported.",
    "initialFocus is \"first\" (the first tabbable inside, or the panel when there is none), \"panel\" (the panel itself) or \"none\" (focus stays where the host left it).",
    "The panel is portalled into the shared layer root, so the React container stays an empty div; a backdrop is rendered as a sibling for modal dialogs.",
    "The panel renders a content slot, and the React adapter portals DialogContent's children into it, so JSX (including kit components) mounts inside the panel with its own state and handlers.",
    "Dialog is the compound API: DialogTrigger clones the host's element and writes aria-haspopup/aria-expanded onto it, while DialogContent and its parts render inside the panel's slot as ordinary React content, so a kit Button can sit in the actions row. DialogTitle and DialogDescription get ids and the panel's aria-labelledby/aria-describedby point at them.",
    "DialogTrigger is optional: a host that owns the open value can open the dialog from any control and leave the trigger out. A DialogClose is a real React button and closes with reason close-press.",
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
              <Dialog
                open={open}
                onOpenChange={(next, details) => {
                  setOpen(next);
                  setLog(`onOpenChange(${next}, "${details.reason}")`);
                }}
              >
                <DialogTrigger>
                  <button type="button">Open settings</button>
                </DialogTrigger>
                <DialogContent>
                  <DialogTitle>Settings</DialogTitle>
                  <DialogDescription>These changes apply to this document only.</DialogDescription>
                  <p>
                    A dialog is a real modal: the page behind it is inert, Tab stays inside, and
                    focus goes back to the trigger on close.
                  </p>
                  <DialogActions>
                    <DialogClose>Done</DialogClose>
                  </DialogActions>
                </DialogContent>
              </Dialog>
            </div>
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
        "The host owns the open value, so buttons outside the dialog can open and toggle it without a DialogTrigger. Escape still asks to close through onOpenChange, and the host applies the request.",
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
                  setLog("open from the host");
                }}
              >
                Open dialog
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = !open;
                  setOpen(next);
                  setLog(`${next ? "open" : "closed"} from the host`);
                }}
              >
                Toggle
              </button>
            </div>
            <Dialog
              open={open}
              onOpenChange={(next, details) => {
                setOpen(next);
                setLog(`${next ? "open" : "closed"} after "${details.reason}"`);
              }}
            >
              <DialogContent>
                <DialogTitle>Release notes</DialogTitle>
                <DialogDescription>The host owns the open value here.</DialogDescription>
                <p>Escape, an outside press or the button below each ask the host to close.</p>
                <DialogActions>
                  <DialogClose>Done</DialogClose>
                </DialogActions>
              </DialogContent>
            </Dialog>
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
              <Dialog
                open={open}
                dismissible={false}
                onOpenChange={(next, details) => {
                  setOpen(next);
                  setLog(`onOpenChange(${next}, "${details.reason}")`);
                }}
              >
                <DialogTrigger>
                  <button type="button">Open non-dismissible dialog</button>
                </DialogTrigger>
                <DialogContent>
                  <DialogTitle>Unsaved changes</DialogTitle>
                  <DialogDescription>
                    Escape and outside presses are deferred, so the page keeps them.
                  </DialogDescription>
                  <p>
                    Press Escape: nothing happens and nothing is reported. The button below closes
                    it from the host, which is not a dismissal and closes anyway.
                  </p>
                  <DialogActions>
                    <button type="button" onClick={() => setOpen(false)}>
                      Discard and close
                    </button>
                  </DialogActions>
                </DialogContent>
              </Dialog>
            </div>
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
        return (
          <div className="row">
            <Dialog initialFocus="panel">
              <DialogTrigger>
                <button type="button">initialFocus="panel"</button>
              </DialogTrigger>
              <DialogContent>
                <DialogTitle>Focus on the panel</DialogTitle>
                <DialogDescription>
                  No control is tabbable, so focus goes to the panel itself.
                </DialogDescription>
                <p>Tab from here reaches the browser's own UI, then wraps back to the panel.</p>
              </DialogContent>
            </Dialog>
            <Dialog initialFocus="none">
              <DialogTrigger>
                <button type="button">initialFocus="none"</button>
              </DialogTrigger>
              <DialogContent>
                <DialogTitle>Focus left alone</DialogTitle>
                <DialogDescription>
                  Focus never moves, which is only right when the host has already put it where it
                  belongs.
                </DialogDescription>
                <p>
                  The trigger keeps focus while the panel is open, which a screen reader may not
                  announce.
                </p>
              </DialogContent>
            </Dialog>
          </div>
        );
      },
    },
    {
      id: "dialog-compound",
      title: "The compound parts",
      description:
        "DialogTrigger is the host's own button. DialogTitle, DialogDescription and DialogActions render inside the panel, and the panel's aria-labelledby and aria-describedby point at the title and description; either DialogClose closes it.",
      render() {
        const [log, setLog] = useState("closed");
        return (
          <div className="stack">
            <div className="row">
              <Dialog
                onOpenChange={(open, details) =>
                  setLog((open ? "open" : "closed") + ' after "' + details.reason + '"')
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
                    renders as written.
                  </p>
                  <DialogActions>
                    <DialogClose>Cancel</DialogClose>
                    <DialogClose>Save</DialogClose>
                  </DialogActions>
                </DialogContent>
              </Dialog>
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
        "The panel renders a content slot, and the React adapter portals DialogContent's children into it, so a kit <Button> can live inside a dialog, keep its own behaviour, and be reached by the focus trap.",
      render() {
        const [open, setOpen] = useState(false);
        const [log, setLog] = useState("no decision");
        return (
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger>
              <button type="button">Archive project…</button>
            </DialogTrigger>
            <DialogContent label="Archive project">
              <p>Archiving hides the project from the workspace. You can restore it later.</p>
              <div className="row">
                <Button onClick={() => { setLog("kept"); setOpen(false); }}>Keep it</Button>
                <Button onClick={() => { setLog("archived"); setOpen(false); }}>Archive</Button>
              </div>
              <p data-log>{log}</p>
            </DialogContent>
          </Dialog>
        );
      },
    },
  ],
};
