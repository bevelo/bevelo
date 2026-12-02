// The imperative toaster and the overlay host: createToaster pushes, updates
// and dismisses toasts that a ToastRegion renders, and OverlayHost renders the
// toasters and confirm dialogs registered with an overlays registry.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createConfirm } from "../src/alert-dialog";
import { OverlayHost, createOverlays } from "../src/overlays";
import { Toast, ToastAction, ToastClose, ToastDescription, ToastRegion, ToastTitle, createToaster } from "../src/toast";

let unmount: (() => void) | undefined;

function render(node: ReactNode) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(node));
  unmount = () => act(() => root.unmount());
  return { container, rerender: (next: ReactNode) => act(() => root.render(next)) };
}

afterEach(() => {
  unmount?.();
  unmount = undefined;
  document.body.innerHTML = "";
});

function click(target: Element): void {
  act(() => {
    target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
}

const toasts = (root: ParentNode) => [...root.querySelectorAll<HTMLElement>('[data-slot="toast"]')];
const titles = (root: ParentNode) => toasts(root).map((el) => el.querySelector('[data-part="title"]')?.textContent);

function Custom() {
  return (
    <Toast>
      <ToastTitle />
      <ToastDescription />
      <ToastAction />
      <ToastClose aria-label="Close" />
    </Toast>
  );
}

describe("createToaster with a custom ToastRegion", () => {
  it("renders pushed toasts with their status, description and index", () => {
    const toaster = createToaster();
    const view = render(<ToastRegion toaster={toaster} side="top" align="start">{() => <Custom />}</ToastRegion>);
    expect(view.container.querySelector('[data-slot="toast-region"]')).toBeNull();
    act(() => {
      toaster("Saved");
      toaster.success("Uploaded", { description: "3 files" });
      toaster.error({ title: "Failed" });
    });
    const region = view.container.querySelector('[data-slot="toast-region"]') as HTMLElement;
    expect(region.getAttribute("role")).toBe("region");
    expect(region.getAttribute("aria-label")).toBe("Notifications");
    expect(region.getAttribute("data-position")).toBe("top-left");
    expect(titles(view.container)).toEqual(["Saved", "Uploaded", "Failed"]);
    const [, uploaded, failed] = toasts(view.container);
    expect(uploaded?.getAttribute("data-status")).toBe("success");
    expect(uploaded?.querySelector('[data-part="description"]')?.textContent).toBe("3 files");
    expect(failed?.getAttribute("data-type")).toBe("error");
    expect(failed?.querySelector('[data-part="description"]')).toBeNull();
  });

  it("keeps only the newest toasts within max and maxVisible", () => {
    const toaster = createToaster({ max: 3 });
    const view = render(<ToastRegion toaster={toaster} maxVisible={2}>{() => <Custom />}</ToastRegion>);
    act(() => {
      for (const title of ["a", "b", "c", "d"]) toaster.info(title);
    });
    expect(toaster.messages().map((m) => m.title)).toEqual(["b", "c", "d"]);
    expect(titles(view.container)).toEqual(["c", "d"]);
  });

  it("closes a toast from its close button and reports the reason", () => {
    const toaster = createToaster();
    const onDismiss = vi.fn();
    const view = render(<ToastRegion toaster={toaster}>{() => <Custom />}</ToastRegion>);
    act(() => {
      toaster.warning("Careful", { onDismiss });
    });
    click(view.container.querySelector('[aria-label="Close"]') as HTMLElement);
    expect(onDismiss).toHaveBeenCalledWith({ reason: "close-press" });
    expect(toasts(view.container)).toEqual([]);
  });

  it("runs a toast action, shows it pending, then dismisses the toast", async () => {
    const toaster = createToaster();
    let finish: (() => void) | undefined;
    const onAction = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const view = render(<ToastRegion toaster={toaster}>{() => <Custom />}</ToastRegion>);
    act(() => {
      toaster.toast({ title: "Deleted", action: { label: "Undo", onAction } });
    });
    const undo = view.container.querySelector('[data-part="action"]') as HTMLElement;
    expect(undo.textContent).toBe("Undo");
    await act(async () => {
      undo.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(undo.hasAttribute("data-pending")).toBe(true);
    await act(async () => {
      finish?.();
    });
    expect(toasts(view.container)).toEqual([]);
  });

  it("marks a failed action and keeps the toast", async () => {
    const toaster = createToaster();
    const view = render(
      <ToastRegion toaster={toaster}>
        {() => (
          <Toast>
            <ToastAction
              action={() => {
                throw new Error("nope");
              }}
            >
              {({ error }) => (error ? "Retry" : "Act")}
            </ToastAction>
          </Toast>
        )}
      </ToastRegion>,
    );
    act(() => {
      toaster("Hello");
    });
    const button = view.container.querySelector('[data-part="action"]') as HTMLElement;
    await act(async () => {
      button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(button.textContent).toBe("Retry");
    expect(button.hasAttribute("data-error")).toBe(true);
    expect(toasts(view.container).length).toBe(1);
  });

  it("updates a toast in place and ignores unknown ids", () => {
    const toaster = createToaster();
    const view = render(<ToastRegion toaster={toaster}>{() => <Custom />}</ToastRegion>);
    let id = "";
    act(() => {
      id = toaster.loading("Uploading");
    });
    expect(toasts(view.container)[0]?.getAttribute("data-status")).toBe("loading");
    act(() => {
      expect(toaster.update(id, { title: "Uploaded", type: "success" })).toBe(true);
    });
    expect(titles(view.container)).toEqual(["Uploaded"]);
    expect(toasts(view.container)[0]?.getAttribute("data-status")).toBe("success");
    expect(toaster.update("missing", { title: "x" })).toBe(false);
  });

  it("follows a promise from loading to success or error", async () => {
    const toaster = createToaster();
    const view = render(<ToastRegion toaster={toaster}>{() => <Custom />}</ToastRegion>);
    await act(async () => {
      await toaster.promise(Promise.resolve(2), {
        loading: "Saving",
        success: (n: number) => `Saved ${n}`,
        error: "Failed",
      });
    });
    expect(titles(view.container)).toEqual(["Saved 2"]);
    await act(async () => {
      await toaster
        .promise(() => Promise.reject(new Error("x")), {
          loading: "Saving",
          success: "Saved",
          error: (err: unknown) => ({ title: `Failed: ${(err as Error).message}` }),
        })
        .catch(() => {});
    });
    expect(titles(view.container)).toEqual(["Saved 2", "Failed: x"]);
    expect(toasts(view.container)[1]?.getAttribute("data-status")).toBe("error");
  });

  it("clears every toast, calling each dismiss handler", () => {
    const toaster = createToaster();
    const first = vi.fn();
    const second = vi.fn();
    const view = render(<ToastRegion toaster={toaster}>{() => <Custom />}</ToastRegion>);
    act(() => {
      toaster("One", { onDismiss: first });
      toaster("Two", { onDismiss: second });
    });
    act(() => toaster.clear());
    expect(first).toHaveBeenCalledWith({ reason: "dismiss" });
    expect(second).toHaveBeenCalledWith({ reason: "dismiss" });
    expect(toasts(view.container)).toEqual([]);
  });
});

describe("createToaster with the default ToastRegion", () => {
  it("renders the built-in toast list and routes action and dismiss to the toaster", () => {
    const toaster = createToaster();
    const onAction = vi.fn();
    const onDismiss = vi.fn();
    render(<ToastRegion toaster={toaster} side="right" onAction={onAction} onDismiss={onDismiss} />);
    const action = vi.fn();
    act(() => {
      toaster.toast({ id: "t1", title: "Archived", action: { label: "Undo", onAction: action } });
    });
    expect(document.body.textContent).toContain("Archived");
    const undo = [...document.querySelectorAll("button")].find((b) => b.textContent === "Undo") as HTMLElement;
    click(undo);
    expect(action).toHaveBeenCalledTimes(1);
    expect(onAction).toHaveBeenCalledWith("t1");
  });
});

describe("OverlayHost", () => {
  it("renders a toaster registered with the overlays", () => {
    const overlays = createOverlays();
    const toaster = createToaster({ overlays });
    expect(overlays.entries().map((entry) => entry.type)).toEqual(["toaster"]);
    const view = render(<OverlayHost overlays={overlays} toast={{ children: () => <Custom /> }} />);
    expect(overlays.hasHost()).toBe(true);
    act(() => {
      toaster.success("Done");
    });
    expect(titles(view.container)).toEqual(["Done"]);
    unmount?.();
    unmount = undefined;
    expect(overlays.hasHost()).toBe(false);
  });

  it("asks a confirm question through a dialog and resolves with the answer", async () => {
    const overlays = createOverlays();
    const confirm = createConfirm(overlays);
    render(<OverlayHost overlays={overlays} />);
    let answer: Promise<boolean> | undefined;
    act(() => {
      answer = confirm({ title: "Delete Acme?", description: "This cannot be undone.", confirmLabel: "Delete", cancelLabel: "Keep" });
    });
    const dialog = document.querySelector('[role="alertdialog"]') as HTMLElement;
    expect(dialog).not.toBeNull();
    expect(dialog.textContent).toContain("Delete Acme?");
    const del = [...document.querySelectorAll("button")].find((b) => b.textContent === "Delete") as HTMLElement;
    click(del);
    await expect(answer).resolves.toBe(true);
    expect(overlays.entries()).toEqual([]);
  });

  it("answers no when there is no host to ask through", async () => {
    const overlays = createOverlays();
    const confirm = createConfirm({ overlays });
    await expect(confirm({ title: "Anyone?" })).resolves.toBe(false);
  });

  it("renders entries through renderEntry and drops removed ones", () => {
    const overlays = createOverlays();
    const view = render(
      <OverlayHost overlays={overlays} renderEntry={(entry) => <p key={entry.id}>{`${entry.type}:${String(entry.data)}`}</p>} />,
    );
    let remove: (() => void) | undefined;
    act(() => {
      remove = overlays.add("custom", "hello");
      overlays.add("custom", "fixed", "fixed-id");
    });
    expect([...view.container.querySelectorAll("p")].map((p) => p.textContent)).toEqual(["custom:hello", "custom:fixed"]);
    act(() => remove?.());
    act(() => overlays.remove("fixed-id"));
    act(() => overlays.remove("not-there"));
    expect(view.container.querySelectorAll("p").length).toBe(0);
  });
});
