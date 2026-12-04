// The dialog and popover bindings through the kernel's slot bind, with a host that
// renders synchronously on every state change, the way the web elements do.

import { afterEach, describe, expect, it } from "vite-plus/test";
import { bindPart } from "../src/kernel/bind";
import { dialogPrimitive } from "../src/primitives/dialog";
import { popoverPrimitive } from "../src/primitives/popover";
import type { PrimitiveInstance, PrimitiveOptions } from "../src/primitive";

type Attrs = Record<string, unknown>;

const cleanups: (() => void)[] = [];

afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()?.();
  document.body.innerHTML = "";
});

/** A connected panel element holding one button. */
function panelElement(): { panel: HTMLElement; control: HTMLButtonElement } {
  const panel = document.createElement("div");
  const control = document.createElement("button");
  panel.append(control);
  document.body.append(panel);
  return { panel, control };
}

/** What the host renders first after a close, the panel bound and opened before it. */
function firstRenderAfterClose<Options extends PrimitiveOptions, State>(
  instance: PrimitiveInstance<Options, State, { open(): void; close(): unknown }>,
): Attrs | undefined {
  // The host subscribes before the binding exists, so it hears every change first
  // unless the binding is given an earlier place.
  const rendered: Attrs[] = [];
  cleanups.push(instance.subscribe(() => rendered.push({ ...instance.part("root")?.attrs })));
  const { panel } = panelElement();
  const bound = bindPart(instance, "root", panel);
  cleanups.push(() => bound.dispose(), () => instance.dispose());
  instance.api.open();
  bound.sync();
  rendered.length = 0;
  instance.api.close();
  return rendered[0];
}

describe("an overlay's close", () => {
  it("renders the dialog's exit in the render that closes it, not hidden", () => {
    const first = firstRenderAfterClose(dialogPrimitive({}));
    expect(first).toMatchObject({ "data-state": "closed", "data-ending-style": "" });
    expect(first?.["hidden"]).toBeUndefined();
  });

  it("renders the popover's exit in the render that closes it, not hidden", () => {
    const first = firstRenderAfterClose(popoverPrimitive({}));
    expect(first).toMatchObject({ "data-state": "closed", "data-ending-style": "" });
    expect(first?.["hidden"]).toBeUndefined();
  });
});

describe("a popover that moves focus in", () => {
  it("hands focus back to the element that had it when it closes", () => {
    const trigger = document.createElement("button");
    document.body.append(trigger);
    trigger.focus();
    const instance = popoverPrimitive({ anchor: () => trigger });
    const { panel, control } = panelElement();
    const bound = bindPart(instance, "root", panel);
    cleanups.push(() => bound.dispose(), () => instance.dispose());

    instance.api.open();
    bound.sync();
    expect(document.activeElement).toBe(control);

    instance.api.close();
    bound.sync();
    expect(document.activeElement).toBe(trigger);
  });
});
