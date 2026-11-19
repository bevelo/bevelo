// The composition contract on Svelte: the kit renders every part, the host's
// element borrows the part's attributes and listeners through the projection.

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vite-plus/test";
import Harness from "./parts-harness.svelte";

let app: ReturnType<typeof mount> | undefined;
afterEach(() => {
  if (app !== undefined) {
    unmount(app);
    app = undefined;
  }
  document.body.innerHTML = "";
});

describe("svelte parts", () => {
  it("projects the root contract and resolves named parts", () => {
    const target = document.createElement("div");
    document.body.append(target);
    app = mount(Harness, { target, props: { description: "the desc" } });
    flushSync();
    const el = target.firstElementChild as HTMLElement;
    expect(el.getAttribute("data-slot")).toBe("item");
    expect(el.getAttribute("data-size")).not.toBeNull();
    expect(target.innerHTML).toContain("hello");
    const part = el.querySelector<HTMLElement>('[data-part="description"]');
    expect(part, target.innerHTML).not.toBeNull();
    expect(part!.textContent).toBe("hello");
  });
});
