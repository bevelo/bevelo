// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
  createConfirm,
} from "@bevelo/react/alert-dialog";
import {
  createDialogController,
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogShortcut,
  DialogTitle,
  DialogTrigger,
} from "@bevelo/react/dialog";
import * as React from "react";
import { createRoot } from "react-dom/client";
import {
  alertDialogFixture,
  alertDialogOptions,
  dialogContentOptions,
  dialogFixture,
  dialogOptions,
  dialogParts,
} from "../../../../../e2e/conformance/fixtures/dialog";
import { exposeDialogFixture, recordOpenChange } from "./shared";
import "../menu/styles.css";
import "./styles.css";

const controller = createDialogController();
const confirm = createConfirm();
exposeDialogFixture(controller, confirm);

const parts = dialogParts();

// Bevelo's Dialog takes `initialFocus` on the root. The fixture's "content" is its "panel";
// any other value is a selector looked up inside the panel.
const { initialFocus, ...contentOptions } = dialogContentOptions() as ReturnType<
  typeof dialogContentOptions
> & { initialFocus?: string };
const rootFocus = initialFocus === "content" ? "panel" : initialFocus;

function Fixture() {
  const [action, setAction] = React.useState("");
  const [triggerShown, setTriggerShown] = React.useState(true);
  return (
    <div className="fixture">
      <button>Before</button>
      <Dialog
        controller={controller}
        {...(dialogOptions() as object)}
        {...(rootFocus === undefined ? {} : { initialFocus: rootFocus })}
        onOpenChange={(open, details) => {
          recordOpenChange("dialog", open, details);
          if (!open && details.returnValue) {
            setAction(String(details.returnValue));
          }
        }}
      >
        {triggerShown && <DialogTrigger>{dialogFixture.trigger}</DialogTrigger>}
        {parts.backdrop && <DialogBackdrop className="dialog-backdrop" />}
        <DialogContent className="dialog" {...(contentOptions as object)}>
          {parts.title && <DialogTitle className="title">{dialogFixture.title}</DialogTitle>}
          <DialogDescription className="description">{dialogFixture.description}</DialogDescription>
          <label className="field">
            {dialogFixture.field}
            <input defaultValue={dialogFixture.defaultValue} />
          </label>
          {parts.long && <p className="long">{dialogFixture.long}</p>}
          <div className="actions">
            <button onClick={() => setAction("save")}>{dialogFixture.action}</button>
            <DialogClose>{dialogFixture.close}</DialogClose>
            {parts.removable && (
              <button onClick={() => setTriggerShown(false)}>{dialogFixture.remove}</button>
            )}
          </div>
          {parts.form && (
            <form method="dialog">
              <button value={dialogFixture.form.value}>{dialogFixture.form.label}</button>
            </form>
          )}
          {parts.nested && (
            <Dialog
              defaultOpen={parts.nestedOpen}
              onOpenChange={(open, details) => recordOpenChange("nested", open, details)}
            >
              <DialogTrigger>{dialogFixture.nested.trigger}</DialogTrigger>
              {parts.backdrop && <DialogBackdrop className="dialog-backdrop" />}
              <DialogContent className="dialog">
                <DialogTitle className="title">{dialogFixture.nested.title}</DialogTitle>
                <DialogClose>{dialogFixture.nested.close}</DialogClose>
              </DialogContent>
            </Dialog>
          )}
        </DialogContent>
      </Dialog>
      <AlertDialog controller={confirm.controller} {...(alertDialogOptions() as object)}>
        <AlertDialogTrigger>{alertDialogFixture.trigger}</AlertDialogTrigger>
        {parts.backdrop && <AlertDialogBackdrop className="dialog-backdrop" />}
        <AlertDialogContent className="dialog">
          <AlertDialogTitle className="title">{alertDialogFixture.title}</AlertDialogTitle>
          <AlertDialogDescription className="description">
            {alertDialogFixture.description}
          </AlertDialogDescription>
          <div className="actions">
            <AlertDialogClose>{alertDialogFixture.cancel}</AlertDialogClose>
            <AlertDialogClose value="confirm" onClick={() => setAction("delete")}>
              {alertDialogFixture.action}
            </AlertDialogClose>
          </div>
        </AlertDialogContent>
      </AlertDialog>
      <button>After</button>
      <output role="status" aria-label="Last action">
        {action}
      </output>
      <button onClick={() => controller.open()}>Open with controller</button>
      {parts.shortcut && (
        <DialogTrigger controller={controller} shortcut={dialogFixture.shortcut.keys}>
          {dialogFixture.shortcut.trigger} <DialogShortcut />
        </DialogTrigger>
      )}
    </div>
  );
}

function mount(root: HTMLElement) {
  createRoot(root).render(
    <React.StrictMode>
      <Fixture />
    </React.StrictMode>,
  );
}

export { Fixture, mount };
