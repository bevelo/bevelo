import { createRawSnippet, flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { PrimitiveToastItem } from "@bevelo/core";
import Toast from "../src/toast.svelte";
import type { ToastItemControls } from "../src/toast.svelte";
import { createToaster } from "../src/toaster.js";

const apps: ReturnType<typeof mount>[] = [];

afterEach(() => {
  for (const app of apps.splice(0)) unmount(app);
  flushSync();
  document.body.innerHTML = "";
});

function mountToast(props: Record<string, unknown>): ReturnType<typeof mount> {
  const target = document.createElement("div");
  document.body.append(target);
  const app = mount(Toast, { target, props });
  apps.push(app);
  flushSync();
  return app;
}

function click(selector: string): void {
  const element = document.querySelector<HTMLElement>(selector);
  if (element === null) throw new Error(`no ${selector}`);
  element.click();
  flushSync();
}

describe("createToaster", () => {
  it("pushes, updates and dismisses messages and notifies subscribers", () => {
    const toaster = createToaster({ id: "t", max: 2, duration: 1000 });
    const listener = vi.fn();
    const stop = toaster.subscribe(listener);
    const onDismiss = vi.fn();

    const first = toaster("Saved", { description: "Locally", onDismiss });
    toaster.success("Synced");
    expect(toaster.id).toBe("t");
    expect(toaster.messages()).toEqual([
      { id: first, title: "Saved", description: "Locally", duration: 1000 },
      { id: "toast-2", title: "Synced", status: "success", duration: 1000 },
    ]);

    expect(toaster.update(first, { title: "Saved again", status: "warning" })).toBe(true);
    expect(toaster.update("missing", { title: "x" })).toBe(false);
    expect(toaster.messages().map((m) => [m.title, m.status])).toEqual([
      ["Synced", "success"],
      ["Saved again", "warning"],
    ]);

    toaster.dismiss(first, "close-press");
    expect(onDismiss).toHaveBeenCalledWith({ reason: "close-press" });
    toaster.error("Failed");
    toaster.loading("Working");
    expect(toaster.messages().map((m) => m.title)).toEqual(["Failed", "Working"]);
    expect(toaster.messages()[1]?.status).toBe("info");

    toaster.clear();
    expect(toaster.messages()).toEqual([]);
    expect(listener).toHaveBeenCalled();
    stop();
    listener.mockClear();
    toaster.info("Quiet");
    expect(listener).not.toHaveBeenCalled();
  });

  it("runs actions and settles promises onto one message", async () => {
    const toaster = createToaster();
    const onAction = vi.fn();
    const id = toaster.toast({ title: "Deleted", action: { label: "Undo", onAction } });
    toaster.action(id);
    expect(onAction).toHaveBeenCalledTimes(1);

    await toaster.promise(Promise.resolve(3), {
      loading: "Uploading",
      success: (value) => `Uploaded ${value}`,
      error: "Upload failed",
    });
    const settled = toaster.messages().at(-1);
    expect(settled).toMatchObject({ title: "Uploaded 3", status: "success" });

    await expect(
      toaster.promise(() => Promise.reject(new Error("no")), {
        loading: "Uploading",
        success: "Uploaded",
        error: (error) => ({ title: (error as Error).message }),
      }),
    ).rejects.toThrow("no");
    expect(toaster.messages().at(-1)).toMatchObject({ title: "no", status: "error" });
  });
});

describe("Toast with a toaster", () => {
  it("capability(toast.toaster) renders the toaster's messages and routes close and action back to it", () => {
    const toaster = createToaster();
    const undo = vi.fn();
    const onDismiss = vi.fn();
    const onAction = vi.fn();
    toaster.toast({ id: "a", title: "Archived", action: { label: "Undo", onAction: undo } });
    mountToast({ toaster, onDismiss, onAction, closeIcon: "Close" });
    expect(document.body.textContent).toContain("Archived");

    toaster("Second");
    flushSync();
    expect(document.body.textContent).toContain("Second");

    click('[data-part="action"]');
    expect(undo).toHaveBeenCalledTimes(1);
    expect(onAction).toHaveBeenCalledWith("a");

    const close = document.querySelector<HTMLElement>('[data-part="close"]');
    expect(close?.textContent).toBe("Close");
    click('[data-part="close"]');
    expect(onDismiss).toHaveBeenCalledWith("a");
    expect(toaster.messages().map((m) => m.id)).toEqual(["toast-1"]);
  });

  it("renders custom content through the item snippet", () => {
    const toaster = createToaster();
    toaster.toast({ id: "a", title: "Archived", action: { label: "Undo", onAction: vi.fn() } });
    const onAction = vi.fn();
    const item = createRawSnippet((get: () => PrimitiveToastItem, controls: () => ToastItemControls) => ({
      render: () => `<div class="custom"><b>${get().message.title}</b><button class="act">Act</button><button class="bye">Bye</button></div>`,
      setup(element: Element) {
        element.querySelector<HTMLElement>(".act")!.onclick = () => controls().action();
        element.querySelector<HTMLElement>(".bye")!.onclick = () => controls().dismiss();
      },
    }));
    mountToast({ toaster, item, onAction });

    expect(document.querySelector(".custom b")?.textContent).toBe("Archived");
    expect(document.querySelector('[data-part="close"]')).toBeNull();
    click(".bye");
    expect(toaster.messages()).toEqual([]);
    toaster.toast({ id: "b", title: "Moved", action: { label: "Undo", onAction: vi.fn() } });
    flushSync();
    click(".act");
    expect(onAction).toHaveBeenCalledWith("b");
    expect(toaster.messages()).toEqual([]);
  });

  it("capability(toast.item-parts) hands the item snippet the toaster's data and an async action's pending state", async () => {
    const toaster = createToaster();
    let finish = (): void => {};
    toaster.toast({
      id: "u",
      title: "Upload",
      data: { file: "a.png" },
      action: { label: "Retry", onAction: () => new Promise<void>((done) => (finish = done)) },
    });
    let read = (): ToastItemControls | undefined => undefined;
    const item = createRawSnippet((_get: () => PrimitiveToastItem, controls: () => ToastItemControls) => ({
      render: () => `<button class="act">Retry</button>`,
      setup(element: Element) {
        read = controls;
        (element as HTMLElement).onclick = () => controls().action();
      },
    }));
    mountToast({ toaster, item });
    expect(read()?.entry?.data).toEqual({ file: "a.png" });
    click(".act");
    await Promise.resolve();
    expect(read()?.pending).toBe(true);
    expect(toaster.messages()).toHaveLength(1);
    finish();
    await new Promise((resolve) => setTimeout(resolve, 0));
    flushSync();
    expect(toaster.messages()).toEqual([]);
  });

  it("capability(toast.controller) exposes the primitive api on the instance", () => {
    const onDismiss = vi.fn();
    const app = mountToast({ messages: [{ id: "m", title: "Hello" }], onDismiss }) as {
      api(): { dismiss(id: string): void };
    };
    app.api().dismiss("m");
    expect(onDismiss).toHaveBeenCalledWith("m");
  });
});
