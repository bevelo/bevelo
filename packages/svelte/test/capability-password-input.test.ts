// What PasswordInput offers beyond its primitive's options, on Svelte.
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import PasswordInput from "../src/password-input.svelte";

type Api = { reveal(): void; hide(): void; setVisible(next: boolean): void; toggleVisible(): void; isVisible(): boolean; revealed(): boolean; capsLock(): boolean; getValue(): string; setValue(next: string): void; clear(): void; focus(): void };

const apps: Array<Record<string, unknown>> = [];
afterEach(async () => {
  for (const app of apps.splice(0)) await unmount(app as never);
  flushSync();
  document.body.innerHTML = "";
});

function mountField(props: Record<string, unknown>): { view: HTMLDivElement; api: () => Api } {
  const target = document.createElement("div");
  document.body.append(target);
  const app = mount(PasswordInput, { target, props }) as unknown as { api(): Api };
  apps.push(app as never);
  flushSync();
  return { view: target, api: () => app.api() };
}

const click = (element: Element | null): void => {
  (element as HTMLElement).click();
  flushSync();
};

describe("capability parity: Svelte PasswordInput", () => {
  it("capability(password-input.field) puts the form and validity attributes on the native input", () => {
    const { view } = mountField({ name: "pw", form: "signup", autocomplete: "new-password", required: true, readOnly: true, invalid: true });
    const input = view.querySelector("input") as HTMLInputElement;
    expect(input.name).toBe("pw");
    expect(input.getAttribute("form")).toBe("signup");
    expect(input.getAttribute("autocomplete")).toBe("new-password");
    expect(input.required).toBe(true);
    expect(input.readOnly).toBe(true);
    expect(input.getAttribute("aria-invalid")).toBe("true");
  });

  it("capability(password-input.visibleChange) reports each reveal and hide", () => {
    const onVisibleChange = vi.fn();
    const { view } = mountField({ onVisibleChange });
    click(view.querySelector("button"));
    expect(onVisibleChange).toHaveBeenLastCalledWith(true);
    click(view.querySelector("button"));
    expect(onVisibleChange).toHaveBeenLastCalledWith(false);
    expect(onVisibleChange).toHaveBeenCalledTimes(2);
  });

  it("capability(password-input.controller) reveals, reads and clears through the exported api", () => {
    const onChange = vi.fn();
    const { view, api } = mountField({ defaultValue: "secret", onChange });
    expect(api().getValue()).toBe("secret");
    api().setVisible(true);
    flushSync();
    expect(api().isVisible()).toBe(true);
    expect(api().revealed()).toBe(true);
    expect(view.querySelector("input")?.getAttribute("type")).toBe("text");
    api().toggleVisible();
    flushSync();
    expect(api().isVisible()).toBe(false);
    expect(api().capsLock()).toBe(false);
    api().clear();
    expect(onChange).toHaveBeenLastCalledWith("");
    api().focus();
    expect(document.activeElement).toBe(view.querySelector("input"));
  });

  it("capability(password-input.toggleContent) renders the toggle content from the visibility", () => {
    const { view } = mountField({ showLabel: "Peek", hideLabel: "Mask" });
    expect(view.querySelector("button")?.textContent).toBe("Peek");
    click(view.querySelector("button"));
    expect(view.querySelector("button")?.textContent).toBe("Mask");
  });
});
