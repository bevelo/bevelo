// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import { confirm } from "@bevelo/react/alert-dialog";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@bevelo/react/dialog";
import { OverlayHost, sharedOverlays } from "@bevelo/react/overlays";
import {
  Toast,
  ToastAction,
  ToastClose,
  ToastDescription,
  ToastRegion,
  ToastTitle,
  createToaster,
  type ToastInput,
} from "@bevelo/react/toast";
import * as React from "react";
import { createRoot } from "react-dom/client";
import {
  type FixtureToast,
  toastDuration,
  toastFixture,
  toastOptions,
  usesHost,
} from "../../../../../e2e/conformance/fixtures/toast";
import "../dialog/styles.css";
import "./styles.css";

let record: (action: string) => void = () => {};

// The page's toaster, the buttons' handlers and `window.showToast`. With
// ?host, the toaster registers with the shared overlays, whose host renders it.
const toast = createToaster({
  duration: toastDuration(),
  ...(usesHost() ? { overlays: sharedOverlays } : {}),
});

const fromFixture = ({ title, description, action, pending, ...rest }: FixtureToast): ToastInput => ({
  ...rest,
  title,
  description,
  action: action
    ? {
        label: action,
        onAction: () => {
          record(`action:${action}`);
          if (pending) {
            return new Promise((resolve) => setTimeout(resolve, pending));
          }
          return undefined;
        },
      }
    : undefined,
});

let resolvePromiseToast: (() => void) | undefined;

Object.assign(window, {
  showToast: (options: FixtureToast) => toast(fromFixture(options)),
  toaster: toast,
  resolvePromiseToast: () => resolvePromiseToast?.(),
});

const { basic, success, error, promise } = toastFixture;
const toasts = {
  basic: () => toast(fromFixture({ title: basic.title, description: basic.description, action: basic.action })),
  success: () => toast.success(success.title),
  error: () => toast.error(error.title, { description: error.description }),
  promise: () => {
    const params = new URLSearchParams(location.search);
    const manual = params.get("promise-delay") === "manual";
    const delay = Number(params.get("promise-delay") ?? 1000);
    const fails = params.has("promise-fails");
    const task = manual
      ? new Promise<void>((resolve) => {
          resolvePromiseToast = resolve;
        })
      : new Promise((resolve, reject) => setTimeout(() => (fails ? reject(new Error("failed")) : resolve(undefined)), delay));
    toast
      .promise(task, { loading: promise.loading, success: promise.success, error: promise.error })
      .catch(() => {});
  },
};

function Fixture() {
  const [action, setAction] = React.useState("");
  record = setAction;
  const host = usesHost();
  return (
    <div className="fixture">
      <button>Before</button>
      <button onClick={toasts.basic}>{toastFixture.basic.trigger}</button>
      <button onClick={toasts.success}>{toastFixture.success.trigger}</button>
      <button onClick={toasts.error}>{toastFixture.error.trigger}</button>
      <button onClick={toasts.promise}>{toastFixture.promise.trigger}</button>
      <Dialog>
        <DialogTrigger>{toastFixture.dialog.trigger}</DialogTrigger>
        <DialogContent className="dialog">
          <DialogTitle className="title">{toastFixture.dialog.title}</DialogTitle>
          <button onClick={toasts.basic}>{toastFixture.dialog.toast}</button>
          <DialogClose>{toastFixture.dialog.close}</DialogClose>
        </DialogContent>
      </Dialog>
      {host && (
        <button
          onClick={async () => {
            const { title, confirm: confirmLabel, cancel } = toastFixture.confirm;
            const yes = await confirm({ title, confirmLabel, cancelLabel: cancel });
            setAction(yes ? "confirmed" : "declined");
          }}
        >
          {toastFixture.confirm.trigger}
        </button>
      )}
      <button>After</button>
      <output role="status" aria-label="Last action">
        {action}
      </output>
      {host ? (
        <OverlayHost
          toast={{
            ...toastOptions(),
            className: "toast-region",
            children: (item) => (
              <Toast className="toast">
                <ToastTitle />
                <ToastDescription />
                <ToastAction />
                {item.cancel && <ToastClose action={item.cancel.onCancel}>{item.cancel.label}</ToastClose>}
              </Toast>
            ),
          }}
        />
      ) : (
        <ToastRegion toaster={toast} className="toast-region" {...toastOptions()}>
          {() => (
            <Toast className="toast">
              <ToastTitle className="toast-title" />
              <ToastDescription className="toast-description" />
              <ToastAction className="toast-action" />
              <ToastClose className="toast-close">{toastFixture.dismiss}</ToastClose>
            </Toast>
          )}
        </ToastRegion>
      )}
    </div>
  );
}

export function mount(root: HTMLElement) {
  createRoot(root).render(
    <React.StrictMode>
      <Fixture />
    </React.StrictMode>,
  );
}
